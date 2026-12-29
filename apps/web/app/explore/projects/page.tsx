import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { profile, projects } from "./github";
import Repositories from "./Repositories";
import Cover from "./Cover";
import Arrow from "./Arrow";
import s from "./projects.module.css";

const picks = [
  { name: "MyVoice", art: "voice", title: "MyVoice" },
  { name: "Morgenbrief", art: "morning", title: "Morgenbrief" },
  { name: "agent-learning-lab", art: "lab", title: "Agent Learning Lab" },
] as const;

export default async function ProjectsPage() {
  // Start the public API cache at runtime, even when building Docker offline.
  await connection();
  const [repos, t, nav] = await Promise.all([
    projects(), getTranslations("Projects"), getTranslations("Navbar"),
  ]);
  const featured = picks.filter(pick => repos === null || repos.some(repo => repo.name === pick.name));
  return <main className={s.shell}>
    <header className={s.header}>
      <h1>{nav("projects")}</h1>
      <div className={s.links}>
        <a href={profile + "?tab=projects"} target="_blank" rel="noopener noreferrer">GitHub Projects <Arrow /></a>
        <a className={s.account} href={profile + "?tab=repositories"} target="_blank" rel="noopener noreferrer">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 19V5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1 0-4h12M9 3v9l2.5-2 2.5 2V3"/>
          </svg>
          @yunlongliu9 <Arrow />
        </a>
      </div>
    </header>
    {featured.length > 0 && <section>
      <h2>{t("featured")}</h2>
      <div className={s.cards}>
        {featured.map(({ name, art, title }) =>
          <a className={s.card} key={name} href={profile + "/" + name} target="_blank" rel="noopener noreferrer">
            <Cover art={art} />
            <div className={s.caption}>
              <h3>{title}<span aria-hidden="true"><Arrow /></span></h3>
              <p>{t(art)}</p>
            </div>
          </a>)}
      </div>
    </section>}
    {repos === null ?
      <p className={s.notice}>{t("offline")} <a href={profile + "?tab=repositories"}>{t("all")} <Arrow /></a></p> :
      <Repositories repos={repos} profile={profile} />}
  </main>;
}
