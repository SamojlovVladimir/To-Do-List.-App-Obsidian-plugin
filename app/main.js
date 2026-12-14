// To Do — настольное приложение для «Моих списков».
// Работает с той же папкой, что и плагин Obsidian To Do Lists (по умолчанию папка ToDo в хранилище):
// один .md файл = один список, порядок, группы, цвета и значки — lists.json. Между устройствами папку переносит Syncthing.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const CONFIG = path.join(app.getPath('userData'), 'config.json');
let config = { folder: '', listName: null, bounds: null };
try { Object.assign(config, JSON.parse(fs.readFileSync(CONFIG, 'utf8'))); } catch (e) { /* первый запуск */ }
const saveConfig = () => fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2));

let win = null, watcher = null, quitting = false;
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

ipcMain.handle('config:get', () => ({ folder: config.folder, listName: config.listName }));
ipcMain.handle('config:set', (e, patch) => { Object.assign(config, patch); saveConfig(); });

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
ipcMain.handle('flushed', () => { quitting = true; if (win) win.close(); });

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

function createWindow() {
  const b = config.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1200, height: b.height || 800, x: b.x, y: b.y,
    minWidth: 520, minHeight: 400,
    title: 'To Do',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#1e1e1e',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: true }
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
    setTimeout(() => { quitting = true; if (win) win.close(); }, 2000); // на случай ошибки
  });
  win.on('closed', () => { win = null; });
}

// Второй запуск .exe просто показывает уже открытое окно
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { createWindow(); watch(); });
  app.on('window-all-closed', () => app.quit());
}
