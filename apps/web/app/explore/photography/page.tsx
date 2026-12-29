import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import Photography from "@/components/home/Photography";
import PortfolioUpload from "@/components/travel/PortfolioUpload";
import { currentUser } from "@/lib/session";
import { placeOptions } from "@/lib/destinations";
import s from "@/components/home/home.module.css";

export const metadata = { title: "Photography · Yunlong Liu" };

export default async function Portfolio() {
  const [user, locale, t, nav] = await Promise.all([
    currentUser(), getLocale(), getTranslations("Home"), getTranslations("Navbar"),
  ]);
  return <main className={s.shell}>
    <div className={s.collection}>
      <header className={s.sectionHead}>
        <h1>{nav("photography")}</h1>
        <Link href="/explore/map">{nav("map")} →</Link>
      </header>
      {user === "owner" && <details className={s.manage}>
        <summary>＋ {t("upload")}</summary>
        <p>{t("featureHelp")}</p>
        <PortfolioUpload places={placeOptions(locale)} />
      </details>}
      <Photography />
    </div>
  </main>;
}
