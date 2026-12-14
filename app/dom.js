// Те же помощники для DOM, что есть в Obsidian (createDiv, createEl, empty…),
// чтобы общий код «Моих списков» работал без изменений.
(function () {
  const P = HTMLElement.prototype;
  const make = (parent, tag, o) => {
    if (typeof o === 'string') o = { cls: o };
    o = o || {};
    const el = document.createElement(tag);
    if (o.cls) el.className = [].concat(o.cls).join(' ');
    if (o.text != null) el.textContent = o.text;
    if (o.type) el.type = o.type;
    if (o.placeholder) el.placeholder = o.placeholder;
    if (o.value != null) el.value = o.value;
    if (o.title) el.title = o.title;
    parent.appendChild(el);
    return el;
  };
  P.createEl = function (tag, o) { return make(this, tag, o); };
  P.createDiv = function (o) { return make(this, 'div', o); };
  P.createSpan = function (o) { return make(this, 'span', o); };
  P.empty = function () { this.textContent = ''; };
  P.addClass = function (c) { this.classList.add(c); };
  P.removeClass = function (c) { this.classList.remove(c); };
  P.toggleClass = function (c, on) { this.classList.toggle(c, on); };
})();
