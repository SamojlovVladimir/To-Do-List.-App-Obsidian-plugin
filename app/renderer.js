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
    // Уведомления Windows
    const check = (name, desc, key) => {
      const r = box.createEl('label', { cls: 'app-setting app-setting-check' });
      const i = r.createDiv({ cls: 'app-setting-info' });
      i.createDiv({ cls: 'app-setting-name', text: name });
      i.createDiv({ cls: 'app-setting-desc', text: desc });
      const c = r.createEl('input', { type: 'checkbox' });
      c.checked = !!cfg[key];
      c.addEventListener('change', () => api.setConfig({ [key]: c.checked }));
      return r;
    };
    const daily = check('Уведомление о задачах на сегодня',
      'Раз в день — уведомлением Windows: задачи со сроком на сегодня и число просроченных. Свои напоминания задач приходят в заданное время всегда.', 'notify');
    // Время — списками, без прокрутки
    const tw = daily.querySelector('.app-setting-info').createDiv({ cls: 'app-time' });
    const [h0, m0] = String(cfg.notifyTime || '09:00').split(':');
    const sel = (n, stepN, val, unit) => {
      const x = tw.createEl('select', { cls: 'dropdown' });
      const vals = [];
      for (let i = 0; i < n; i += stepN) vals.push(String(i).padStart(2, '0'));
      if (!vals.includes(val)) vals.push(val), vals.sort();
      for (const v of vals) x.createEl('option', { text: v + ' ' + unit, value: v });
      x.value = val;
      return x;
    };
    tw.createSpan({ text: 'не раньше' });
    const hs = sel(24, 1, h0, 'ч'), ms = sel(60, 5, m0 || '00', 'мин');
    const saveTime = () => api.setConfig({ notifyTime: hs.value + ':' + ms.value, notified: '' });
    hs.addEventListener('change', saveTime);
    ms.addEventListener('change', saveTime);
    check('Сворачивать в область уведомлений', 'Крестик прячет окно к часам, и напоминания продолжают приходить. Выйти — правый клик по значку → «Выход».', 'toTray');
    check('Запускать вместе с Windows', 'Программа стартует скрытой в области уведомлений, чтобы напоминания приходили, даже если её не открывали.', 'autostart');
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

// ----- Уведомления Windows: свои напоминания задач и ежедневный список на сегодня -----
async function tick() {
  const cfg = await api.getConfig();
  if (!cfg.folder) return;
  let data;
  try { data = await api.load(); } catch (e) { return; }
  const lists = data.lists.map(l => Object.assign(tdParse(l.text), { name: l.name }));
  // Напоминания (⏰) — каждое отдельным уведомлением
  const items = tdDueReminders(lists, cfg.fired || {});
  if (items.length) {
    await api.setConfig({ fired: tdMarkFired(cfg.fired || {}, items) });
    for (const r of items) {
      const meta = [r.list];
      if (r.due) meta.push('срок ' + tdShowDate(r.due));
      api.notify('⏰ ' + r.title, meta.join(' · '), { list: r.list, id: r.id });
    }
  }
  // Ежедневное — один раз в день, не раньше заданного времени
  const today = tdToday(), [h, m] = String(cfg.notifyTime || '09:00').split(':').map(Number), now = new Date();
  if (!cfg.notify || cfg.notified === today || now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  await api.setConfig({ notified: today });
  const d = tdDueDigest(lists);
  if (!d.today.length && !d.overdue.length) return;
  const lines = d.today.slice(0, 4).map(t => '• ' + t.title);
  if (d.today.length > 4) lines.push(`и ещё ${d.today.length - 4}`);
  if (d.overdue.length) lines.push(`Просрочено: ${d.overdue.length}`);
  api.notify(d.today.length ? `Сегодня ${d.today.length} ${tdPlural(d.today.length, 'задача', 'задачи', 'задач')}` : 'Есть просроченные задачи', lines.join('\n'), null);
}
let ticking = false;
const runTick = () => { if (ticking) return; ticking = true; tick().catch(() => {}).finally(() => { ticking = false; }); };
setTimeout(runTick, 3000);
setInterval(runTick, 20000);
// Нажатие на уведомление — открыть задачу
api.onFocusTask(t => { if (view && t) view.focus(t.list, t.id); });

// Изменения файлов от Obsidian и Syncthing (приходят из основного процесса)
api.onChange((key, text) => { if (window.todoStore && window.todoStore.listener) window.todoStore.listener(key, text); });
// Перед закрытием окна — дописать набранный текст
api.onFlush(async () => { try { if (view) await view.flush(); } finally { api.flushed(); } });

start();
