// Мост между окном и файлами: окну доступны только эти действия с папкой списков
const { contextBridge, ipcRenderer } = require('electron');

// Ошибки из основного процесса — без технической приставки Electron
const call = (ch, ...args) => ipcRenderer.invoke(ch, ...args).catch(e => {
  throw new Error(String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
});

contextBridge.exposeInMainWorld('api', {
  getConfig: () => call('config:get'),
  setConfig: patch => call('config:set', patch),
  chooseFolder: () => call('folder:choose'),
  load: () => call('lists:load'),
  write: (name, text) => call('lists:write', name, text),
  create: name => call('lists:create', name),
  rename: (from, to) => call('lists:rename', from, to),
  remove: name => call('lists:remove', name),
  writeMeta: text => call('meta:write', text),
  version: () => call('app:version'),
  open: name => call('open', name),
  onChange: cb => ipcRenderer.on('changed', (e, key, text) => cb(key, text)),
  onFlush: cb => ipcRenderer.on('flush', cb),
  notify: (title, body, target) => call('notify', title, body, target),
  onFocusTask: cb => ipcRenderer.on('focus-task', (e, t) => cb(t)),
  flushed: () => call('flushed')
});
