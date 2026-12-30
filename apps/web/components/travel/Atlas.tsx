"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import { label, validPoint, type Place } from "@/lib/places";
import "leaflet/dist/leaflet.css";
import styles from "./travel.module.css";

export type Pin = { lat: number; lng: number; focus?: boolean };
type Props = {
  points: Place[]; highlight?: string; detail?: boolean;
  onPick?: (pin: Pin) => void; pin?: Pin;
};

export default function Atlas({ points, highlight, detail = false, onPick, pin }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const fit = useRef<() => void>(() => {});
  const toggle = useRef<() => void>(() => {});
  const [streets, setStreets] = useState(detail);
  const [failed, setFailed] = useState(false);
  const streetMode = useRef(detail);
  const placePin = useRef<(point?: Pin) => void>(() => {});
  const syncPin = useEffectEvent(() => placePin.current(pin));
  const pick = useEffectEvent((point: Leaflet.LatLng) => {
    if (!onPick) return false;
    if (!validPoint(point.lat, point.lng)) return true;
    onPick({ lat: +point.lat.toFixed(6), lng: +point.lng.toFixed(6) });
    return true;
  });
  const locale = useLocale();
  const t = useTranslations("Travel");
  const router = useRouter();

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;

    async function init() {
      const [L, topo, { default: world }] = await Promise.all([
        import("leaflet"), import("topojson-client"), import("world-atlas/countries-50m.json"),
      ]);
      if (!box.current || cancelled) return;
      const map = L.map(box.current, {
        minZoom: 0, maxZoom: 18, zoomSnap: 0.25, zoomControl: false, preferCanvas: true, trackResize: false,
        scrollWheelZoom: !detail, attributionControl: false, maxBounds: [[-85,-180],[85,180]],
      });
      map.on("click", event => pick(event.latlng));
      const credits = L.control.attribution({ prefix: false }).addTo(map);
      credits.addAttribution('<a href="https://www.naturalearthdata.com/">Natural Earth</a>');
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

      const topology = world as unknown as Parameters<typeof topo.feature>[0];
      const coast = topo.feature(topology, topology.objects.countries);
      // The atlas encodes some eastern polygon edges at -180. Keep each ring
      // on its own side of the date line so Leaflet won't draw across Europe.
      if ("features" in coast) for (const { geometry } of coast.features) {
        if (geometry.type !== "MultiPolygon") continue;
        for (const polygon of geometry.coordinates) for (const ring of polygon) {
          if (ring.some(([lng]) => lng > 179) && ring.every(([lng]) => Math.abs(lng) > 5)) {
            for (const point of ring) if (point[0] < 0) point[0] += 360;
          }
        }
      }
      const land = L.geoJSON(coast, {
        interactive: false, style: { color: "#486373", weight: 0.8, fillColor: "#223f50", fillOpacity: 1 },
      }).addTo(map);
      const grid = L.layerGroup().addTo(map);
      const line = { interactive: false, weight: 0.6, color: "#abccdd", opacity: 0.13 };
      for (let x = -180; x <= 180; x += 10) L.polyline([[-85,x],[85,x]],line).addTo(grid);
      for (let y = -80; y <= 80; y += 10) L.polyline([[y,-180],[y,180]],line).addTo(grid);

      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 18, noWrap: true,
      });
      function layer(useStreets: boolean) {
        streetMode.current = useStreets;
        setStreets(useStreets);
        if (useStreets) {
          land.remove();
          grid.remove();
          tiles.addTo(map);
        } else {
          tiles.remove();
          land.addTo(map);
          grid.addTo(map);
          if (map.getZoom() > 8) map.setZoom(detail ? 5 : 8, { animate: false });
        }
        draw();
      }
      tiles.on("tileerror", () => {
        if (cancelled || !map.hasLayer(tiles)) return;
        setFailed(true);
        layer(false);
      });
      toggle.current = () => {
        setFailed(false);
        layer(!streetMode.current);
        if (detail && streetMode.current) frame();
      };

      function frame() {
        if (!points.length) map.setView([58, 4], 4);
        else if (points.length === 1) map.setView(points[0], detail ? (streetMode.current ? 12 : 5) : 7, {animate: false});
        else map.fitBounds(L.latLngBounds(points), {
          padding: [Math.min(75, map.getSize().x * 0.16), 65], maxZoom: 9, animate: false,
        });
      }
      fit.current = frame;
      const markers = L.layerGroup().addTo(map);

      function draw() {
        markers.clearLayers();
        const groups: { center: Leaflet.Point; members: Place[] }[] = [];
        for (const p of points) {
          const pixel = map.latLngToContainerPoint(p);
          const group = groups.find(g => g.center.distanceTo(pixel) < 20);
          if (!group) groups.push({ center: pixel, members: [p] });
          else {
            group.members.push(p);
            group.center = group.center.add(pixel.subtract(group.center).divideBy(group.members.length));
          }
        }
        const occupied = groups.map(g => L.bounds(g.center.subtract([15,15]), g.center.add([15,15])));
        for (const { members, center } of groups) {
          const first = members[0];
          const count = members.length;
          const multiple = count > 1;
          const name = multiple ? t("zoom", { count }) : label(first, locale);
          const icon = L.divIcon({
            className: styles.beacon, iconSize: [28, 28],
            html: multiple ? `<strong>${count}</strong>` : "<span></span>",
          });
          const marker = L.marker(multiple ? map.containerPointToLatLng(center) : first, {
            icon, title: members.map(p => label(p,locale)).join(" · "), alt: name,
            keyboard: !detail, interactive: !detail, riseOnHover: true,
          }).addTo(markers);
          const element = marker.getElement()!;
          element.dataset.places = members.map(p => p.slug).join(" ");
          element.setAttribute("aria-label", name);
          marker.on("keydown", event => {
            if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
              event.originalEvent.preventDefault();
              marker.fire("click");
            }
          });
          marker.on("click", () => {
            if (!multiple && pick(marker.getLatLng())) return;
            if (multiple) map.fitBounds(L.latLngBounds(members), {padding: [60,60], maxZoom: 13});
            else router.push("/explore/map/" + first.slug);
          });

          if (map.hasLayer(tiles)) continue;
          const caption = label(first, locale);
          const width = caption.length * (locale === "cn" ? 14 : 7.6) + 10;
          const size = map.getSize();
          for (const right of [true, false]) {
            const x = center.x + (right ? 18 : -18 - width);
            const rect = L.bounds([x, center.y - 12], [x + width, center.y + 12]);
            if (center.y < 15 || center.y > size.y - 20 || x < 6 || x + width > size.x - 6 || occupied.some(b => b.intersects(rect))) continue;
            const text = document.createElement("span");
            text.textContent = caption;
            L.marker(marker.getLatLng(), {
              icon: L.divIcon({ className: styles.caption, html: text, iconSize: [width,24],
                iconAnchor: [right ? -18 : width + 18, 12] }),
              interactive: false, keyboard: false,
            }).addTo(markers);
            if (!right) text.style.float = "right";
            occupied.push(rect);
            break;
          }
        }
      }
      frame();
      layer(streetMode.current);
      map.on("moveend", draw);
      let preview: Leaflet.Marker | undefined;
      placePin.current = point => {
        preview?.remove();
        if (!point) return;
        preview = L.marker(point, {
          interactive: false, keyboard: false, zIndexOffset: 1500,
          icon: L.divIcon({
            className: styles.pin, iconSize: [30,36], iconAnchor: [15,36],
            html: '<svg width="30" height="36" viewBox="0 0 30 36" aria-hidden="true">' +
              '<path fill="#08786f" stroke="white" stroke-width="2.5" d="M15 34Q2 21 2 14a13 13 0 1 1 26 0Q28 21 15 34Z"/>' +
              '<circle cx="15" cy="14" r="5" fill="white"/></svg>',
          }),
        }).addTo(map);
        if (point.focus) map.setView(point, streetMode.current ? 13 : 7, { animate: false });
      };
      syncPin();
      const observer = new ResizeObserver(() => {
        map.invalidateSize();
        frame();
        syncPin();
      });
      observer.observe(box.current);
      dispose = () => { placePin.current = () => {}; observer.disconnect(); map.remove(); };
    }
    void init();
    return () => { cancelled = true; dispose?.(); };
  }, [points, detail, locale, router, t]);

  useEffect(() => { placePin.current(pin); }, [pin]);

  useEffect(() => {
    const node = box.current;
    if (!node || !highlight) return;
    const mark = () => node.querySelector(`[data-places~="${highlight}"]`)?.classList.add(styles.highlight);
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(node, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      node.querySelectorAll("." + styles.highlight).forEach(el => el.classList.remove(styles.highlight));
    };
  }, [highlight]);

  return <div className={styles.frame}>
    <div ref={box} className={styles.map} data-picking={!!onPick} />
    <div className={styles.tools}>
      <button onClick={() => toggle.current()}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>
        </svg>
        {streets && !failed ? t("atlas") : t("streets")}
      </button>
      <button title={t("reset")} aria-label={t("reset")} onClick={() => fit.current()}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>
        </svg>
      </button>
    </div>
    {failed && <small className={styles.offline}>{t("fallback")}</small>}
  </div>;
}
