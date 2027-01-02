(async () => {
  const match = location.hash.match(/^#capture=([a-f0-9-]{36})$/);
  if (!match) return;
  const draft = await chrome.runtime.sendMessage({key:match[1]});
  history.replaceState(null, "", location.pathname);
  if (!draft) return;
  document.body.dataset.draft = JSON.stringify(draft);
  document.dispatchEvent(new Event("study-draft"));
})();
