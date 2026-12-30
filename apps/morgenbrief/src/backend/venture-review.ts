import type { Signal } from "../shared/venture.js";

// Always marked as a retrospective, even when the daily feed is unavailable.
export const review: readonly Signal[] = [
  {
    sources: [
      { name: "Sequoia · Sail", period: "2026-10-02", url: "https://sequoiacap.com/article/partnering-with-sail-agents-without-limits" },
      { name: "YC · Superserve", period: "F26", url: "https://www.ycombinator.com/companies/superserve" }
    ],
    copy: {
      DE: {
        topic: "Cloud-Infrastruktur",
        title: "Was kostet ein Agent, der auf eine Antwort wartet?",
        evidence: "Sequoia beschreibt, wie Sail bei Wartezeiten CPU und Speicher anpasst. Superserve erklärt im YC-Profil, dass seine virtuellen Maschinen im Ruhezustand Arbeitsspeicher und Festplatteninhalt behalten.",
        analysis: "Ein Programmieragent wartet über Nacht auf eine Freigabe. Am Morgen braucht er dieselbe Testdatenbank und dieselben offenen Prozesse. Ob sich die Pause lohnt, hängt auch davon ab, wie schnell er weiterarbeiten kann.",
        watch: "Denselben Testlauf zweimal messen, einmal mit laufender Maschine und einmal mit Pause. Wie hoch sind Gesamtkosten und Wartezeit bis zum nächsten erfolgreichen Test?"
      },
      CN: {
        topic: "云基础设施",
        title: "Agent 等待回复时，算力开销有多大？",
        evidence: "红杉介绍了 Sail 如何在等待期间调整 CPU 和内存。Superserve 在 YC 的公司介绍中称，其虚拟机休眠时能保留内存和磁盘状态。",
        analysis: "假设编程 Agent 等了一夜才收到审批，第二天还得接着用原来的测试数据库和进程。暂停是否划算，还取决于它多久能恢复工作。",
        watch: "让同一套测试分别在持续运行和中途休眠的机器上执行，比较总费用，以及从收到审批到下一次测试通过的时间。"
      },
      EN: {
        topic: "Cloud infrastructure",
        title: "What does an agent cost while it waits for a reply?",
        evidence: "Sequoia describes how Sail adjusts CPU and memory during idle time. In its YC profile, Superserve says its virtual machines preserve memory and disk state while asleep.",
        analysis: "A coding agent waits overnight for approval. In the morning it still needs the same test database and running processes. Whether a pause pays off also depends on how quickly the agent can resume work.",
        watch: "Run the same test twice, once on an always-on machine and once with a pause. Compare total cost and time from approval to the next passing test."
      }
    }
  },
  {
    sources: [
      { name: "a16z · David Haber", period: "2026-10-14", url: "https://a16z.com/winning-the-relay-race-long-running-agents-in-high-value-customer-journeys/" },
      { name: "YC · Roark", period: "W25", url: "https://www.ycombinator.com/companies/roark" }
    ],
    copy: {
      DE: {
        topic: "Sprachagenten",
        title: "Der Anruf lief gut. Kam der Fall beim richtigen Team an?",
        evidence: "David Haber von a16z beschreibt, wie Kanzleien bei der Übergabe einer Anfrage Mandanten verlieren können. Roark stellt bei YC ein Werkzeug vor, das fehlgeschlagene Anrufe in wiederholbare Tests überführt.",
        analysis: "Ein Sprachagent kann alle Fragen korrekt stellen und trotzdem einen Vorgang verlieren. Das passiert etwa, wenn nach dem Auflegen niemand den versprochenen Rückruf übernimmt.",
        watch: "Bei einem simulierten Versicherungsfall die Verbindung während der Übergabe trennen. Liegt danach genau ein Auftrag mit Frist und Zuständigkeit vor?"
      },
      CN: {
        topic: "语音 Agent",
        title: "电话接得很顺，工单真的转过去了吗？",
        evidence: "a16z 的 David Haber 用律所接待咨询的例子说明，交接延误可能让客户流失。Roark 在 YC 上介绍了将失败通话转成可重复测试的工具。",
        analysis: "语音 Agent 即使问对了每个问题，业务也可能中断。比如挂断后，系统里始终没人接手承诺给客户的回电。",
        watch: "模拟一次保险理赔，在转接时断线。恢复后检查系统是否恰好生成一张工单，并且写明了负责人和截止时间。"
      },
      EN: {
        topic: "Voice agents",
        title: "The call went well. Did the case reach the right team?",
        evidence: "At a16z, David Haber describes how law firms can lose prospective clients during intake handoffs. On YC, Roark describes turning failed calls into repeatable tests.",
        analysis: "A voice agent can ask every question correctly and still lose the case. For example, the caller may hang up with a promise of a callback that nobody owns.",
        watch: "Drop the connection during a simulated insurance claim handoff. After recovery, is there exactly one ticket with an owner and a deadline?"
      }
    }
  }
];
