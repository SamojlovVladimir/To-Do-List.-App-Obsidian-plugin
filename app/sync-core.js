// Берёт общий код «Моих списков» из плагина (папка рядом с app), чтобы приложение и плагин не расходились:
//   - блок между TODO-CORE START и TODO-CORE END из main.js плагина → todo-core.js
//   - styles.css плагина → plugin-styles.css
// Запускается сам перед `npm start` и `npm run build`. Если плагина рядом нет — оставляет готовые копии.
const fs = require('fs');
const path = require('path');

// Плагин To Do Lists рядом с папкой app
const plugin = ['obsidian-todo-lists'].map(n => path.join(__dirname, '..', n))
  .find(d => fs.existsSync(path.join(d, 'main.js')));
if (!plugin) {
  console.log('Плагин рядом не найден — используются готовые todo-core.js и plugin-styles.css');
  process.exit(0);
}
const main = path.join(plugin, 'main.js');
const src = fs.readFileSync(main, 'utf8');
const a = src.indexOf('// ===== TODO-CORE START =====');
const b = src.indexOf('// ===== TODO-CORE END =====');
if (a < 0 || b < 0) throw new Error('В main.js плагина нет меток TODO-CORE START / END');
const core = src.slice(a, b + '// ===== TODO-CORE END ====='.length);
fs.writeFileSync(path.join(__dirname, 'todo-core.js'),
  '// Сгенерировано sync-core.js из main.js плагина — не правьте вручную.\n' + core + '\n');
fs.copyFileSync(path.join(plugin, 'styles.css'), path.join(__dirname, 'plugin-styles.css'));
console.log('Общий код и стили взяты из плагина');
