const $ = selector => document.querySelector(selector);
const state = document.body.dataset;
const dialog = $('dialog');
const statusLine = $('#status');
const update = $('#update');
let action;
let timer;

async function post(route, data = {}) {
  const response = await fetch('/research/' + route, {
    method: 'POST',
    headers: {'Content-Type':'application/json','X-Research':'1'},
    body: JSON.stringify(data)
  });
  if (!response.ok) throw response.status;
}

function authorize(callback) {
  action = callback;
  $('#login p').textContent = '';
  dialog.showModal();
  $('#login input').focus();
}

$('#cancel').onclick = () => dialog.close();
dialog.onclose = () => $('#login').reset();
$('#login').onsubmit = async event => {
  event.preventDefault();
  const button = $('#login [type=submit]');
  button.disabled = true;
  try {
    await post('login', {password: $('#login input').value});
    state.owner = '1';
    dialog.close();
    action();
  } catch (code) {
    $('#login p').textContent = code === 429 ? state.limit : code === 401 ? state.invalid : state.failed;
  } finally {
    button.disabled = false;
  }
};
if ($('#logout')) $('#logout').onclick = async () => {
  try { await post('logout'); location.reload(); }
  catch { statusLine.textContent = state.failed; }
};
document.querySelectorAll('.pdf').forEach(link => {
  link.onclick = event => {
    if (state.owner === '1') return;
    event.preventDefault();
    authorize(() => {
      // The session cookie is HTTP-only, including on the download request.
      location.assign(link.href);
      $('#logout').hidden = false;
    });
  };
});
async function check() {
  clearTimeout(timer);
  try {
    const response = await fetch('/research/health', {cache:'no-store'});
    if (!response.ok) throw response.status;
    const data = await response.json();
    if (data.running) {
      state.running = '1';
      update.disabled = true;
      statusLine.textContent = state.loading + ' · ' + (data.last?.phase || '…');
    } else if (data.failed) {
      state.running = '0';
      update.disabled = false;
      statusLine.textContent = state.failed;
    } else if (state.running === '1' || (data.last?.finished && data.last.id !== Number(state.last))) {
      location.reload();
      return;
    }
  } catch {
    statusLine.textContent = state.failed;
  }
  timer = setTimeout(check, state.running === '1' ? 2500 : 60000);
}
async function refresh() {
  if (state.owner !== '1') return authorize(refresh);
  update.disabled = true;
  try {
    await post('update');
  } catch (code) {
    if (code !== 409) {
      update.disabled = false;
      if (code === 401) return authorize(refresh);
      statusLine.textContent = state.failed;
      return;
    }
  }
  state.running = '1';
  check();
}
update.onclick = refresh;
document.querySelectorAll('.tools select,.tools [type=checkbox]').forEach(node => {
  node.onchange = () => node.form.requestSubmit();
});
if (state.running === '1') check();
else timer = setTimeout(check, 60000);
try { document.documentElement.dataset.theme = localStorage.getItem('theme') || 'system'; }
catch { /* System theme still works. */ }
