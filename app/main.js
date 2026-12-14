// To Do — настольное приложение для «Моих списков».
// Работает с той же папкой, что и плагин Obsidian To Do Lists (по умолчанию папка ToDo в хранилище):
// Напоминания приходят системными уведомлениями Windows, в том числе когда окно спрятано в область уведомлений.
// один .md файл = один список, порядок, группы, цвета и значки — lists.json.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, Notification } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const CONFIG = path.join(app.getPath('userData'), 'config.json');
let config = {
  folder: '', listName: null, bounds: null,
  notify: true, notifyTime: '09:00', notified: '', fired: {}, // уведомления (см. renderer.js)
  toTray: true,     // крестик прячет окно в область уведомлений — напоминания продолжают приходить
  autostart: false  // запускать вместе с Windows (окно скрыто)
};
try { Object.assign(config, JSON.parse(fs.readFileSync(CONFIG, 'utf8'))); } catch (e) { /* первый запуск */ }
const saveConfig = () => fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2));

let win = null, watcher = null, quitting = false, exiting = false, tray = null;
const AUMID = 'ToDo.Lists'; // идентификатор для уведомлений Windows
const ownText = new Map();  // имя файла → текст, который приложение само записало
const ownTime = new Map();  // имя файла → когда приложение его создало, переименовало или удалило

// Файл внутри папки списков. Имена с разделителями пути не принимаются.
function fileIn(name) {
  if (!config.folder) throw new Error('папка списков не выбрана');
  if (!name || name !== path.basename(name) || name.startsWith('.')) throw new Error('недопустимое имя: ' + name);
  return path.join(config.folder, name);
}
const listFile = name => fileIn(name + '.md');
const mark = file => ownTime.set(path.basename(file), Date.now());
const exists = p => fsp.access(p).then(() => true, () => false);

async function writeOwn(file, text) {
  if (!(await exists(file))) mark(file); // создание файла даёт событие 'rename'
  ownText.set(path.basename(file), text);
  await fsp.writeFile(file, text, 'utf8');
}

// Есть ли уже файл с таким именем без учёта регистра (Windows их не различает)
async function taken(fileName) {
  const names = await fsp.readdir(config.folder);
  return names.some(n => n.toLowerCase() === fileName.toLowerCase());
}

ipcMain.handle('config:get', () => {
  const { bounds, ...rest } = config;
  return rest;
});
ipcMain.handle('config:set', (e, patch) => {
  Object.assign(config, patch);
  saveConfig();
  if ('autostart' in patch) applyAutostart();
});

// Системное уведомление Windows. Нажатие открывает окно на нужной задаче.
ipcMain.handle('notify', (e, title, body, target) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'icon.png') });
  n.on('click', () => {
    showWindow();
    if (target && win) win.webContents.send('focus-task', target);
  });
  n.show();
});

ipcMain.handle('folder:choose', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Папка «Моих списков» — например, C:\\Users\\Имя\\Хранилище\\ToDo',
    defaultPath: config.folder || undefined,
    properties: ['openDirectory', 'createDirectory']
  });
  if (r.canceled || !r.filePaths[0]) return null;
  config.folder = r.filePaths[0];
  saveConfig();
  watch();
  return config.folder;
});

ipcMain.handle('lists:load', async () => {
  const lists = [], conflicts = [];
  for (const n of await fsp.readdir(config.folder)) {
    if (!n.toLowerCase().endsWith('.md')) continue;
    if (/\.sync-conflict-/i.test(n)) { conflicts.push({ name: n }); continue; }
    lists.push({ name: n.slice(0, -3), text: await fsp.readFile(fileIn(n), 'utf8') });
  }
  // lists.json — порядок, группы, цвета и значки; order.json — из первой версии
  let metaText = '';
  for (const n of ['lists.json', 'order.json']) {
    if (await exists(fileIn(n))) { metaText = await fsp.readFile(fileIn(n), 'utf8'); break; }
  }
  return { lists, conflicts, metaText };
});

ipcMain.handle('lists:write', (e, name, text) => writeOwn(listFile(name), text));
ipcMain.handle('lists:create', async (e, name) => {
  if (await taken(name + '.md')) throw new Error(`список «${name}» уже есть`);
  await writeOwn(listFile(name), '');
});
ipcMain.handle('lists:rename', async (e, from, to) => {
  if (from.toLowerCase() !== to.toLowerCase() && await taken(to + '.md')) throw new Error(`список «${to}» уже есть`);
  mark(listFile(from)); mark(listFile(to));
  await fsp.rename(listFile(from), listFile(to));
});
ipcMain.handle('lists:remove', async (e, name) => {
  mark(listFile(name));
  await shell.trashItem(listFile(name)); // в корзину Windows
});
ipcMain.handle('meta:write', (e, text) => writeOwn(fileIn('lists.json'), text));
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('open', (e, name) => shell.openPath(fileIn(name)));
// Окно дописало текст: закрыть совсем или спрятать в область уведомлений
ipcMain.handle('flushed', () => {
  if (!win) return;
  if (exiting || !config.toTray) { quitting = true; win.close(); }
  else win.hide();
});

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function quitApp() { exiting = true; if (win) win.close(); else app.quit(); }

// Значок в области уведомлений (у часов)
function createTray() {
  tray = new Tray(path.join(__dirname, 'icon.png'));
  tray.setToolTip('To Do');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть To Do', click: showWindow },
    { type: 'separator' },
    { label: 'Выход', click: quitApp }
  ]));
  tray.on('click', showWindow);
}

// Автозапуск с Windows: окно не показывается, программа ждёт в области уведомлений
function applyAutostart() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!config.autostart, path: process.execPath, args: ['--hidden'] });
}

// Windows показывает уведомления программы, у которой есть ярлык в меню «Пуск» с тем же идентификатором
function ensureShortcut() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'To Do.lnk');
  try {
    shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create',
      { target: process.execPath, appUserModelId: AUMID, description: 'To Do — мои списки дел' });
  } catch (e) { /* без ярлыка уведомления могут не показываться, но программа работает */ }
}

// Слежение за папкой: изменения от Obsidian или Syncthing сразу видны в приложении
function watch() {
  if (watcher) watcher.close();
  watcher = null;
  if (!config.folder || !fs.existsSync(config.folder)) return;
  const timers = new Map();
  const send = (key, text) => { if (win) win.webContents.send('changed', key, text); };
  watcher = fs.watch(config.folder, (type, file) => {
    if (!file) return send('*');
    clearTimeout(timers.get(file));
    // Пауза: Syncthing и Obsidian пишут файл не мгновенно
    timers.set(file, setTimeout(async () => {
      if (file !== 'lists.json' && !file.toLowerCase().endsWith('.md')) return;
      if (type === 'rename' || /\.sync-conflict-/i.test(file)) {
        // появился, удалён или переименован; свои такие действия пропускаем
        if (Date.now() - (ownTime.get(file) || 0) > 1500) send('*');
        return;
      }
      try {
        const text = await fsp.readFile(fileIn(file), 'utf8');
        if (text === ownText.get(file)) return; // своё сохранение
        send(file === 'lists.json' ? 'meta' : file.slice(0, -3), text);
      } catch (e) { send('*'); }
    }, 300));
  });
  watcher.on('error', () => {});
}

function createWindow(hidden) {
  const b = config.bounds || {};
  win = new BrowserWindow({
    show: !hidden,
    width: b.width || 1200, height: b.height || 800, x: b.x, y: b.y,
    minWidth: 520, minHeight: 400,
    title: 'To Do',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#1e1e1e',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));
  // Ссылки — во внешнем браузере
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // F5 — перечитать, Ctrl+Shift+I — инструменты разработчика
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5') { e.preventDefault(); win.webContents.send('changed', '*'); }
    if (input.key === 'I' && input.control && input.shift) win.webContents.toggleDevTools();
  });
  // Перед закрытием окно дописывает несохранённый текст
  win.on('close', e => {
    config.bounds = win.getBounds();
    saveConfig();
    if (quitting) return;
    e.preventDefault();
    win.webContents.send('flush');
    setTimeout(() => { if (exiting || !config.toTray) { quitting = true; if (win) win.close(); } }, 2000); // на случай ошибки
  });
  win.on('closed', () => { win = null; });
}

// Второй запуск .exe просто показывает уже открытое окно
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  if (process.platform === 'win32') app.setAppUserModelId(AUMID);
  app.whenReady().then(() => {
    ensureShortcut();
    applyAutostart();
    createTray();
    createWindow(process.argv.includes('--hidden'));
    watch();
  });
  app.on('window-all-closed', () => app.quit());
}
