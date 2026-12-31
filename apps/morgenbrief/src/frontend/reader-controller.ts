import type { EditionResponse, Level } from "../shared/edition.js";
import { EditionLoadError, fetchEdition, fetchNewEdition } from "./edition-client.js";
import { ReaderView } from "./reader-view.js";
import { isReadingLevel } from "./reading-levels.js";

const levelKey = "morgenbrief-level";
const view = new ReaderView();
let level: Level = "B2";
try {
  const savedLevel = localStorage.getItem(levelKey);
  if (isReadingLevel(savedLevel)) level = savedLevel;
} catch {
  // Reading mode still works without browser storage.
}

let current: EditionResponse | undefined;
let pending = false;
let failedId: string | undefined;
let failures = 0;
const recentlyRead = new Map<string, EditionResponse>();

function showEdition(edition: EditionResponse) {
  view.renderEdition(edition, level);
  failures = 0;
  recentlyRead.delete(edition.edition.id);
  recentlyRead.set(edition.edition.id, edition);
  if (recentlyRead.size > 4) {
    const oldest = recentlyRead.keys().next();
    if (!oldest.done) recentlyRead.delete(oldest.value);
  }
  current = edition;
}

let refreshing = false;
async function refreshDailyEdition() {
  if (!current || pending || refreshing || document.hidden) return;
  refreshing = true;
  try {
    const edition = await fetchNewEdition(current.edition.date);
    if (!pending && edition && edition.edition.date > current.edition.date) {
      showEdition(edition);
      view.setLoading(false);
    }
  } catch {
    // Keep the current article available and try again on the next refresh.
  } finally {
    refreshing = false;
  }
}

async function loadEdition(id?: string) {
  if (pending) return;
  pending = true;
  view.setLoading(true);
  let message: string | undefined;
  try {
    const edition = (id ? recentlyRead.get(id) : undefined) ?? await fetchEdition(id);
    showEdition(edition);
    if (id) view.focusEdition();
  } catch (error) {
    failures = failedId === id ? failures + 1 : 1;
    failedId = id;
    if (error instanceof EditionLoadError) message = error.message;
    else if (error instanceof DOMException && error.name === "TimeoutError") message = "读取超时，请重试。";
    else message = "暂时无法读取简报，请重试。";
  } finally {
    pending = false;
    view.setLoading(false);
    if (message) view.showError(message, failures);
  }
}

view.bind({
  levelChanged(selected) {
    if (level === selected) return;
    level = selected;
    try {
      localStorage.setItem(levelKey, level);
    } catch {
      // A storage failure should not interrupt the current view.
    }
    view.renderLevel(level);
  },
  next() {
    const id = current?.navigation.nextId;
    if (id) void loadEdition(id);
  },
  previous() {
    const id = current?.navigation.previousId;
    if (id) void loadEdition(id);
  },
  retry() {
    void loadEdition(failedId);
  }
});
view.renderLevel(level);
void loadEdition();

window.setInterval(() => void refreshDailyEdition(), 20_000);
window.addEventListener("focus", () => void refreshDailyEdition());
