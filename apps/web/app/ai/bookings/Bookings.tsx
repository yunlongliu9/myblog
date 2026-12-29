"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type Listing, type Config } from "@/lib/conversations/model";
import { Badge, Cost, languageNames, Schedule, When } from "../shared";
import s from "../chat.module.css";

export default function Bookings({ items, options, now }: {
  items: Listing[]; options: Config | null; now: number;
}) {
  const t = useTranslations("Chat");
  const nav = useTranslations("Navbar");
  const [past, setPast] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  const active = (item: Listing) => ["pending", "payment", "confirmed"].includes(item.status);
  const needsReview = (item: Listing) => item.attention || item.refund === "failed";
  const visible = items.filter(item => active(item) !== past || (!past && needsReview(item)));
  return <main className={s.shell}>
    <Link href="/ai" prefetch={false} className={s.link}>← {nav("ai")}</Link>
    <header className={s.top}>
      <h1>{t(options ? "manage" : "mine")}</h1>
      {!options && <Link href="/ai" prefetch={false} className={s.primary}>＋ {t("request")}</Link>}
    </header>
    <div className={options ? s.grid : undefined}>
      <section>
        <div className={s.segment}>
          {[false, true].map(history => <button key={String(history)} className={s.choice}
            aria-pressed={past === history} onClick={() => setPast(history)}>
            {t(history ? "history" : "active")} · {items.filter(item => active(item) !== history || (!history && needsReview(item))).length}
          </button>)}
        </div>
        {!visible.length && <p className={s.foot}>{t("empty")}</p>}
        {visible.map(item => <Link className={s.entry} key={item.id} href={"/ai/bookings/" + item.id} prefetch={false}>
          <div className={s.row}><strong>{t("topicsList." + item.topic)}</strong><Badge status={item.status} /></div>
          <When starts={item.starts} />
          {item.attention && <span className={s.alert}>{t("issue")}</span>}
          <small className={s.muted}>{languageNames[item.language]} · <Cost cents={item.cents} />
            {item.refund && " · " + t("refund." + item.refund)}</small>
        </Link>)}
        <p className={s.foot}>{t("retention")}</p>
      </section>
      {options && <Schedule options={options} now={now} />}
    </div>
  </main>;
}
