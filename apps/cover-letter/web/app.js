const $ = (id) => document.getElementById(id);
const form = $("letter-form");
const profile = $("profile");
const vacancy = $("vacancy");
const letter = $("letter");
const generate = $("generate");
const copy = $("copy");
const status = $("status");
const maxChars = 100_000;
const mib = 1024 * 1024;

function message(text, error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}

function updateCounter() {
  const length = Array.from(vacancy.value).length;
  $("counter").textContent = length.toLocaleString() + " / 100,000 字符";
  $("counter").dataset.over = String(length > maxChars);
  vacancy.setCustomValidity(length > maxChars ? "岗位描述最多 100,000 个字符。" : "");
}

vacancy.addEventListener("input", updateCounter);
updateCounter();
profile.addEventListener("change", () => {
  const files = Array.from(profile.files);
  const error = files.length > 15 ? "最多上传 15 份文件。" :
    files.some((file) => file.size > 2 * mib) || files.reduce((sum, file) => sum + file.size, 0) > 15 * mib
      ? "每份文件最多 2 MiB，合计最多 15 MiB。" : "";
  profile.setCustomValidity(error);
  const items = files.map((file) => {
    const item = document.createElement("li");
    item.textContent = file.name;
    return item;
  });
  $("files").replaceChildren(...items);
  if (error) profile.reportValidity();
});

function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: reader.result.split(",", 2)[1] });
    reader.onerror = () => reject(new Error("读取文件失败：" + file.name));
    reader.readAsDataURL(file);
  });
}

function showSources(sources, suggestions = "") {
  const frame = $("search-suggestions");
  frame.hidden = !suggestions;
  if (suggestions) frame.srcdoc = suggestions;
  else frame.removeAttribute("srcdoc");
  $("sources").replaceChildren(...sources.map(({ url, title }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = url;
    link.textContent = title;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
    return item;
  }));
  $("research").hidden = !sources.length;
}

async function readEvents(response) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let done = false;
  let researched = false;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const lines = (pending + chunk.value).split("\n");
      pending = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "research") message("正在查询公司和岗位信息…");
        if (event.type === "draft") {
          researched = event.researched;
          showSources(event.sources, event.suggestions);
          const draft = researched ? "正在撰写求职信…" : "未能核实外部资料，正在根据你提供的信息撰写…";
          message(event.scanning ? "正在识别 PDF 扫描页。 " + draft : draft);
        }
        if (event.type === "text") letter.value += event.text;
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "done") done = true;
      }
    }
  } finally {
    await reader.cancel();
  }
  if (!done || !letter.value.trim()) throw new Error("生成中断，请重试。");
  message(researched ? "求职信已生成。" : "求职信已生成。本次使用了你提供的资料。");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (generate.disabled) return;
  generate.disabled = true;
  copy.disabled = true;
  letter.value = "";
  $("copy-status").textContent = "";
  showSources([]);
  message("正在读取背景文件…");
  try {
    const files = await Promise.all(Array.from(profile.files, encode));
    const response = await fetch("./api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cover-Letter": "1" },
      body: JSON.stringify({ job: vacancy.value, files }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error || "生成失败，请稍后重试。");
    }
    await readEvents(response);
    copy.disabled = false;
  } catch (error) {
    message(error.message, true);
  } finally {
    generate.disabled = false;
  }
});

copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(letter.value);
    $("copy-status").textContent = "已复制。";
  } catch {
    letter.focus();
    letter.select();
    $("copy-status").textContent = "已选中文本，可手动复制。";
  }
});
