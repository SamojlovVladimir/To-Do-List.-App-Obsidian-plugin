// Окно приложения: шапка, выбор папки и общий интерфейс «Моих списков» (TodoView из todo-core.js)
const root = document.getElementById('root');

// ----- Уведомления и окна ввода (в плагине это Notice и окна Obsidian) -----
function notice(text) {
  let box = document.querySelector('.app-toasts');
  if (!box) box = document.body.createDiv({ cls: 'app-toasts' });
  const t = box.createDiv({ cls: 'app-toast', text });
  t.addEventListener('click', () => t.remove());
  setTimeout(() => t.remove(), 6000);
}

function dialog(build) {
  return new Promise(resolve => {
    const bg = document.body.createDiv({ cls: 'app-dialog-bg ohd-root' });
    const box = bg.createDiv({ cls: 'app-dialog' });
    const close = v => { bg.remove(); document.removeEventListener('keydown', esc); resolve(v); };
    const esc = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', esc);
    bg.addEventListener('mousedown', e => { if (e.target === bg) close(null); });
    build(box, close);
  });
}

const prompt = (title, value) => dialog((box, close) => {
  box.createEl('h2', { text: title });
  const inp = box.createEl('input', { type: 'text', value });
  const ok = () => { if (inp.value.trim()) close(inp.value.trim()); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  const bar = box.createDiv({ cls: 'ohd-td-buttons' });
  bar.createEl('button', { text: 'Отмена' }).addEventListener('click', () => close(null));
  bar.createEl('button', { text: 'Сохранить', cls: 'mod-cta' }).addEventListener('click', ok);
  inp.focus();
  inp.select();
});

const confirmBox = text => dialog((box, close) => {
  box.createEl('p', { text });
  const bar = box.createDiv({ cls: 'ohd-td-buttons' });
  bar.createEl('button', { text: 'Отмена' }).addEventListener('click', () => close(false));
  const del = bar.createEl('button', { text: 'Удалить', cls: 'mod-warning' });
  del.addEventListener('click', () => close(true));
  del.focus();
}).then(v => !!v);

// ----- Запуск -----
let view = null;

// Окно «Параметры»: папка со списками (путь показывается только здесь)
async function settings() {
  const cfg = await api.getConfig();
  const version = await api.version();
  await dialog((box, close) => {
    box.createEl('h2', { text: 'Параметры' });
    const row = box.createDiv({ cls: 'app-setting' });
    const info = row.createDiv({ cls: 'app-setting-info' });
    info.createDiv({ cls: 'app-setting-name', text: 'Папка со списками' });
    info.createDiv({ cls: 'app-setting-desc', text: 'Папка «Моих списков» в хранилище Obsidian — та же, что в настройках плагина.' });
    info.createDiv({ cls: 'app-setting-path', text: cfg.folder || 'не выбрана' });
    const b = row.createEl('button', { text: 'Изменить…' });
    b.addEventListener('click', async () => { if (await api.chooseFolder()) { close(true); start(); } });
    box.createDiv({ cls: 'app-setting-desc app-version', text: `To Do ${version}` });
    const bar = box.createDiv({ cls: 'ohd-td-buttons' });
    bar.createEl('button', { text: 'Готово', cls: 'mod-cta' }).addEventListener('click', () => close(null));
  });
}

async function start() {
  const cfg = await api.getConfig();
  root.empty();

  const top = root.createDiv({ cls: 'ohd-top app-top' });
  top.createDiv({ cls: 'ohd-todo-brand' }).createEl('h1', { text: 'Мои списки' });
  const tools = top.createDiv({ cls: 'ohd-heat-right' });
  const button = (names, text, onClick) => {
    const b = tools.createEl('button', { cls: 'ohd-refresh' });
    icon(b.createSpan(), names, '');
    b.createSpan({ text });
    b.addEventListener('click', onClick);
  };
  if (cfg.folder) button(['refresh-cw'], 'Обновить', () => view && view.reload());
  button(['settings'], 'Параметры', settings);

  const body = root.createDiv();
  if (!cfg.folder) {
    const w = body.createDiv({ cls: 'ohd-panel app-welcome' });
    w.createEl('h2', { text: 'Выберите папку со списками' });
    w.createEl('p', { text: 'Это папка «Моих списков» в хранилище Obsidian — та же, что указана в настройках плагина To Do Lists. Приложение и плагин работают с одними файлами, а Syncthing переносит их между устройствами. Позже папку можно сменить в «Параметрах».' });
    const b = w.createEl('button', { text: 'Выбрать папку', cls: 'mod-cta' });
    b.addEventListener('click', async () => { if (await api.chooseFolder()) start(); });
    return;
  }

  const store = {
    load: api.load, write: api.write, create: api.create, rename: api.rename, remove: api.remove,
    writeMeta: api.writeMeta,
    openList: name => api.open(name + '.md'),
    openConflict: name => api.open(name),
    onChange: cb => { store.listener = cb; }
  };
  const env = { icon, notice, prompt, confirm: confirmBox, scroller: () => document.scrollingElement };
  const state = { listName: cfg.listName, onState: s => api.setConfig({ listName: s.listName }) };
  view = new TodoView(store, env, state);
  window.todoStore = store;
  try { await view.mount(body); }
  catch (e) {
    body.empty();
    body.createDiv({ cls: 'ohd-panel app-welcome', text: 'Не удалось открыть папку со списками: ' + e.message + '. Выберите её заново в «Параметрах».' });
  }
}

// Изменения файлов от Obsidian и Syncthing (приходят из основного процесса)
api.onChange((key, text) => { if (window.todoStore && window.todoStore.listener) window.todoStore.listener(key, text); });
// Перед закрытием окна — дописать набранный текст
api.onFlush(async () => { try { if (view) await view.flush(); } finally { api.flushed(); } });

start();
