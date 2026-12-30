export const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ");
export type Country = string;

export function validPoint(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180;
}

export type Place = {
  slug: string;
  country: Country;
  lat: number;
  lng: number;
  local: string;
  cn: string;
  en?: string;
  de?: string;
  photo?: string;
};

function place(country: Country, slug: string, lat: number, lng: number,
  local: string, cn: string, options: Partial<Pick<Place, "en" | "de" | "photo">> = {}): Place {
  return { country, slug, lat, lng, local, cn, ...options };
}

export const places = [
  place("IS", "vik", 63.4186, -19.006, "Vík", "维克", { photo: "/images/travel/church.jpeg" }),
  place("IS", "jokulsarlon", 64.0484, -16.179, "Jökulsárlón", "杰古沙龙冰河湖"),
  place("IS", "myvatn", 65.603, -16.996, "Mývatn", "米湖"),
  place("IS", "akureyri", 65.6835, -18.0878, "Akureyri", "阿克雷里"),
  place("IS", "snaefellsnes", 64.86, -23.11, "Snæfellsnes", "斯奈山半岛"),
  place("SE", "kiruna", 67.8558, 20.2253, "Kiruna", "基律纳"),
  place("SE", "abisko", 68.349, 18.831, "Abisko", "阿比斯库"),
  place("NL", "amsterdam", 52.3676, 4.9041, "Amsterdam", "阿姆斯特丹"),
  place("NL", "zaanse-schans", 52.473, 4.817, "Zaanse Schans", "赞丹风车小镇"),
  place("BE", "brussels", 50.8467, 4.3525, "Bruxelles", "布鲁塞尔", { en: "Brussels", de: "Brüssel" }),
  place("BE", "ghent", 51.0543, 3.7174, "Gent", "根特", { en: "Ghent" }),
  place("LU", "luxembourg", 49.6116, 6.1319, "Luxembourg", "卢森堡", { de: "Luxemburg" }),
  place("DE", "berlin", 52.52, 13.405, "Berlin", "柏林"),
  place("DE", "munich", 48.137, 11.575, "München", "慕尼黑", { en: "Munich" }),
  place("DE", "duesseldorf", 51.2277, 6.7735, "Düsseldorf", "杜塞尔多夫"),
  place("DE", "cologne", 50.938, 6.96, "Köln", "科隆", { en: "Cologne" }),
  place("DE", "frankfurt", 50.11, 8.682, "Frankfurt am Main", "法兰克福", { en: "Frankfurt" }),
  place("DE", "freiburg", 47.999, 7.8421, "Freiburg im Breisgau", "弗莱堡", { en: "Freiburg" }),
  place("DE", "nuremberg", 49.4521, 11.0767, "Nürnberg", "纽伦堡", { en: "Nuremberg" }),
  place("DE", "dresden", 51.0504, 13.7373, "Dresden", "德累斯顿"),
  place("DE", "leipzig", 51.3397, 12.3731, "Leipzig", "莱比锡"),
  place("DE", "erfurt", 50.9848, 11.0299, "Erfurt", "埃尔福特"),
  place("DE", "magdeburg", 52.1205, 11.6276, "Magdeburg", "马格德堡"),
  place("DE", "hamburg", 53.55, 9.9937, "Hamburg", "汉堡"),
  place("DE", "koenigssee", 47.559, 12.975, "Königssee", "国王湖"),
  place("DE", "garmisch", 47.491, 11.095, "Garmisch-Partenkirchen", "加米施-帕滕基兴"),
  place("DE", "mittenwald", 47.442, 11.261, "Mittenwald", "米滕瓦尔德"),
  place("CH", "interlaken", 46.6863, 7.8632, "Interlaken", "因特拉肯"),
  place("CH", "zermatt", 46.0207, 7.7491, "Zermatt", "采尔马特"),
];

export function label(p: Place, locale: string) {
  return (locale === "cn" ? p.cn : locale === "de" ? p.de : p.en) || p.local;
}

export function countryName(code: Country, locale: string) {
  return new Intl.DisplayNames([locale === "cn" ? "zh-CN" : locale], { type: "region" }).of(code)!;
}

export function coordinates(p: Place) {
  return `${Math.abs(p.lat).toFixed(3)}° ${p.lat < 0 ? "S" : "N"}   ${Math.abs(p.lng).toFixed(3)}° ${p.lng < 0 ? "W" : "E"}`;
}
