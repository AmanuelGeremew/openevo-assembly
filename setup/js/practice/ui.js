// NiceGUI 3.4.1 / Quasar look-alike UI kit for the OpenEvo V1.1 interface mock (iface.js) and its dialogs
// (iface_dialogs.js). Plain DOM, no dependencies. Every element it makes sits under the `.pm-if` root and is styled
// only by iface.css, so nothing here restyles the host page.
//
// Colours are NiceGUI's default theme (the V1.1 interface sets no theme: no ui.colors call in the source). The hex
// values are the NiceGUI defaults; the manual screenshots match them (main_page.md §1.1).

export const COLORS = {
  primary: '#5898d4', secondary: '#26a69a', accent: '#9c27b0', dark: '#1d1d1d',
  positive: '#21ba45', negative: '#c10015', info: '#31ccec', warning: '#f2c037',
  // Quasar palette colours used by the interface source
  red: '#f44336', green: '#4caf50', blue: '#2196f3', grey: '#9e9e9e', white: '#ffffff', black: '#000000',
};
const colorOf = c => (c && (COLORS[c] || (/^#|^rgb/.test(c) ? c : null))) || COLORS.primary;

// Material icon paths (Material Design icons, as drawn by Quasar's default "material-icons" icon set).
const ICONS = {
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  play_arrow: 'M8 5v14l11-7z',
  schedule: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  check_circle: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  warning: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  priority_high: 'M12 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10 3h4v12h-4z',
  arrow_drop_down: 'M7 10l5 5 5-5z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  done: 'M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  check_box: 'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.11 0 2-.9 2-2V5c0-1.1-.89-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  check_box_outline_blank: 'M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z',
  cloud_upload: 'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z',
};
const SVG_NS = 'http://www.w3.org/2000/svg';

export function icon(name, { size = 24, cls = '' } = {}) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', ('q-icon ' + cls).trim());
  s.style.width = s.style.height = size + 'px';
  const p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', ICONS[name] || ''); p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

// ------------------------------------------------------------------ host (where dialogs, menus and toasts render)
// iface.js calls ui.setHost({ layer, toastLayer, onToast, onDialog, dispatch }).
//   layer: absolutely positioned element covering the browser page area (dialogs, menus, alerts go here)
//   dispatch(fn): runs a user event handler (lets the interface queue clicks while its event loop is "blocked")
let host = null;
let pendingDialogName = null;

function el(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
const addCls = (e, cls) => { if (cls) for (const c of String(cls).split(/\s+/)) if (c) e.classList.add(c); };
const addStyle = (e, style) => { if (style) e.style.cssText += ';' + style; };
const run = (fn, ...a) => { if (typeof fn !== 'function') return; if (host?.dispatch) host.dispatch(() => fn(...a)); else fn(...a); };

// Position of `e` inside `layer` in layout pixels (walks offsetParents, so it is correct even when the whole page is
// drawn through a CSS 3D transform, as on the practice laptop screen).
function posIn(layer, e) {
  let x = 0, y = 0, n = e;
  while (n && n !== layer) {
    x += n.offsetLeft; y += n.offsetTop;
    const op = n.offsetParent;
    for (let p = n.parentElement; p && p !== op; p = p.parentElement) { x -= p.scrollLeft; y -= p.scrollTop; }
    if (op && op !== layer) { x -= op.scrollLeft; y -= op.scrollTop; }
    n = op;
  }
  return { x, y, w: e.offsetWidth, h: e.offsetHeight };
}

function ripple(btn, ev) {
  if (btn.classList.contains('q-btn--disabled')) return;
  const r = el('span', 'q-ripple', btn);
  const w = btn.offsetWidth, h = btn.offsetHeight, d = Math.hypot(w, h) * 2;
  let ox = w / 2, oy = h / 2;
  if (ev && ev.offsetX != null && ev.target === btn) { ox = ev.offsetX; oy = ev.offsetY; }
  r.style.width = r.style.height = d + 'px'; r.style.left = (ox - d / 2) + 'px'; r.style.top = (oy - d / 2) + 'px';
  setTimeout(() => r.remove(), 600);
}

// ------------------------------------------------------------------ text helpers
function setBtnContent(b) {
  const c = b._content; c.textContent = '';
  if (b._icon) c.appendChild(icon(b._icon, { size: 24, cls: 'q-btn__icon on-left' }));
  if (b._text != null && b._text !== '') el('span', 'q-btn__label', c, b._text);
}

export const ui = {
  COLORS, icon,

  setHost(h) { host = h; },
  getHost() { return host; },
  // iface.js names the next dialog a dialog function opens (for the 'if:dialog' bus event)
  nameNextDialog(name) { pendingDialogName = name; },

  el(parent, tag = 'div', { cls, style, text } = {}) { const e = el(tag, '', parent, text); addCls(e, cls); addStyle(e, style); return e; },

  card(parent, { cls, style } = {}) {
    const e = el('div', 'q-card nicegui-card', parent); addCls(e, cls); addStyle(e, style); return e;
  },
  row(parent, { cls, gap, style } = {}) {
    const e = el('div', 'nicegui-row', parent); addCls(e, cls); addStyle(e, style);
    if (gap != null) e.style.gap = typeof gap === 'number' ? gap + 'px' : gap;
    return e;
  },
  col(parent, { cls, style, gap } = {}) {
    const e = el('div', 'nicegui-column', parent); addCls(e, cls); addStyle(e, style);
    if (gap != null) e.style.gap = typeof gap === 'number' ? gap + 'px' : gap;
    return e;
  },
  label(parent, text, { cls, style } = {}) {
    const e = el('div', 'nicegui-label', parent, text == null ? '' : String(text)); addCls(e, cls); addStyle(e, style); return e;
  },

  // Quasar QBtn. Labels keep their source text (mixed case); CSS upper-cases them like Quasar does.
  // Returns the <button>; extra helpers on it: setText, setColor, setIcon, setLoading, setDisabled, text (getter).
  button(parent, text, { color = 'primary', flat = false, icon: ic = null, onClick, disabled = false, cls, style, size, textColor } = {}) {
    const b = el('button', 'q-btn', parent);
    b.type = 'button';
    b._text = text; b._icon = ic;
    b.classList.add(flat ? 'q-btn--flat' : 'q-btn--standard');
    if (size) b.style.fontSize = ({ xs: '8px', sm: '10px', md: '14px', lg: '20px', xl: '24px' })[size] || size;
    addCls(b, cls); addStyle(b, style);
    el('span', 'q-focus-helper', b);
    b._content = el('span', 'q-btn__content', b);
    const spin = el('span', 'q-btn__spinner', b);
    spin.innerHTML = '<svg viewBox="25 25 50 50" aria-hidden="true"><circle cx="50" cy="50" r="20" fill="none" stroke="currentColor" stroke-width="5" stroke-miterlimit="10"/></svg>';
    b.setColor = c => { b._color = c; b.style.setProperty('--qc', colorOf(c)); b.style.setProperty('--qtc', textColor ? colorOf(textColor) : (flat ? colorOf(c) : '#fff')); };
    b.setText = t => { b._text = t; setBtnContent(b); };
    b.setIcon = n => { b._icon = n; setBtnContent(b); };
    b.setLoading = on => { b.classList.toggle('q-btn--loading', !!on); };
    b.setDisabled = on => { b.classList.toggle('q-btn--disabled', !!on); b.disabled = !!on; };
    Object.defineProperty(b, 'text', { get: () => b._text, set: t => b.setText(t) });
    b.setColor(color); setBtnContent(b); b.setDisabled(disabled);
    b.addEventListener('pointerdown', ev => ripple(b, ev));
    b.addEventListener('click', ev => { if (b.disabled || b.classList.contains('q-btn--loading')) return; run(onClick, ev); });
    return b;
  },

  // Quasar QInput type=number as NiceGUI ui.number makes it. value is a Number or null (empty field).
  // On blur the value is clamped to min/max (NiceGUI ui.number sanitize).
  number(parent, { label, value = null, min = null, max = null, step = null, dense = false, width, onChange, cls, style } = {}) {
    const f = makeField(parent, { label, dense, cls, style });
    const inp = el('input', 'q-field__native', f.control); inp.type = 'number';
    if (step != null) inp.step = String(step);
    if (width) f.root.style.width = typeof width === 'number' ? width + 'px' : width;
    let v = value == null || value === '' ? null : Number(value);
    const show = () => { inp.value = v == null ? '' : String(v); f.setFilled(v != null); };
    inp.addEventListener('focus', () => f.setFocus(true));
    inp.addEventListener('blur', () => {
      f.setFocus(false);
      if (v != null) { let c = v; if (min != null) c = Math.max(c, min); if (max != null) c = Math.min(c, max); if (c !== v) { v = c; show(); run(onChange, v); } }
    });
    inp.addEventListener('input', () => { const t = inp.value; const nv = t === '' ? null : Number(t); if (t !== '' && !Number.isFinite(nv)) return; f.setFilled(t !== ''); if (nv !== v) { v = nv; run(onChange, v); } });
    show();
    return { el: f.root, input: inp, get value() { return v; }, set value(x) { v = x == null || x === '' ? null : Number(x); show(); } };
  },

  // Quasar QInput (text).
  input(parent, { label, value = '', placeholder = '', readonly = false, onChange, cls, style, dense = false } = {}) {
    const f = makeField(parent, { label, dense, cls, style });
    if (readonly) f.root.classList.add('q-field--readonly');
    const inp = el('input', 'q-field__native', f.control); inp.type = 'text';
    if (placeholder) inp.placeholder = placeholder;
    if (readonly) inp.readOnly = true;
    const show = () => f.setFilled(inp.value !== '' || !!placeholder);
    inp.value = value ?? '';
    inp.addEventListener('focus', () => f.setFocus(true));
    inp.addEventListener('blur', () => f.setFocus(false));
    inp.addEventListener('input', () => { show(); run(onChange, inp.value); });
    show();
    return { el: f.root, input: inp, get value() { return inp.value; }, set value(x) { inp.value = x ?? ''; show(); } };
  },

  // Quasar QSelect. options: [[value, text], ...] or { value: text }.
  select(parent, { label, options = [], value = null, onChange, cls, style, dense = false } = {}) {
    const opts = Array.isArray(options) ? options.map(o => Array.isArray(o) ? o : [o, String(o)]) : Object.entries(options);
    const f = makeField(parent, { label, dense, cls, style });
    f.root.classList.add('q-select');
    const shown = el('div', 'q-field__native q-select__value', f.control);
    const arrow = icon('arrow_drop_down', { size: 24, cls: 'q-select__dropdown-icon' }); f.control.appendChild(arrow);
    let v = value;
    const textOf = x => { const o = opts.find(o => String(o[0]) === String(x)); return o ? o[1] : ''; };
    const show = () => { shown.textContent = textOf(v); f.setFilled(v != null && textOf(v) !== ''); };
    let menu = null;
    const closeMenu = () => { if (menu) { menu.remove(); menu = null; f.setFocus(false); document.removeEventListener('pointerdown', outside, true); } };
    const outside = e => { if (menu && !menu.contains(e.target) && !f.root.contains(e.target)) closeMenu(); };
    f.root.tabIndex = 0;
    f.root.addEventListener('click', () => {
      if (menu) { closeMenu(); return; }
      const layer = host?.layer || f.root.parentElement;
      const p = posIn(layer, f.root);
      menu = el('div', 'q-menu', layer);
      menu.style.left = p.x + 'px'; menu.style.top = (p.y + p.h) + 'px'; menu.style.minWidth = p.w + 'px';
      for (const [ov, ot] of opts) {
        const it = el('div', 'q-item' + (String(ov) === String(v) ? ' q-item--active' : ''), menu, ot);
        it.addEventListener('click', ev => { ev.stopPropagation(); const changed = String(ov) !== String(v); v = ov; show(); closeMenu(); if (changed) run(onChange, v); });
      }
      f.setFocus(true);
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    });
    show();
    return { el: f.root, get value() { return v; }, set value(x) { v = x; show(); }, close: closeMenu };
  },

  checkbox(parent, { label, value = false, onChange, cls, style } = {}) {
    const root = el('div', 'q-checkbox', parent); addCls(root, cls); addStyle(root, style);
    root.tabIndex = 0;
    const box = el('span', 'q-checkbox__box', root);
    el('span', 'q-checkbox__label', root, label || '');
    let v = !!value;
    const show = () => { box.textContent = ''; box.appendChild(icon(v ? 'check_box' : 'check_box_outline_blank', { size: 24 })); root.classList.toggle('q-checkbox--on', v); };
    root.addEventListener('click', () => { v = !v; show(); run(onChange, v); });
    show();
    return { el: root, get value() { return v; }, set value(x) { v = !!x; show(); } };
  },

  separator(parent, { cls, vertical = false } = {}) { const e = el('hr', 'q-separator' + (vertical ? ' q-separator--vertical' : ''), parent); addCls(e, cls); return e; },
  spacer(parent) { return el('div', 'q-space', parent); },

  tooltip(target, text) {
    let tip = null;
    target.addEventListener('mouseenter', () => {
      const layer = host?.layer; if (!layer || !text) return;
      const p = posIn(layer, target);
      tip = el('div', 'q-tooltip', layer, text);
      tip.style.left = (p.x + p.w / 2) + 'px'; tip.style.top = (p.y + p.h + 10) + 'px';
    });
    target.addEventListener('mouseleave', () => { tip?.remove(); tip = null; });
    return target;
  },

  // ui.dialog() + ui.card(): a Quasar QDialog over the page area with a dimmed backdrop.
  // Non-persistent dialogs close on Esc or a click outside the card (Quasar default; the V1.1 source never sets
  // `persistent`). Persistent ones give Quasar's short "shake" instead.
  dialog({ persistent = false, onClose, name, cls, style } = {}) {
    const dname = name || pendingDialogName || null; pendingDialogName = null;
    const root = el('div', 'q-dialog');
    const backdrop = el('div', 'q-dialog__backdrop', root);
    const inner = el('div', 'q-dialog__inner', root);
    const card = el('div', 'q-card nicegui-card q-dialog__card', inner); addCls(card, cls); addStyle(card, style);
    let open = false;
    const onKey = e => {
      if (!open || e.key !== 'Escape') return;
      const layer = host?.layer; const all = layer ? [...layer.querySelectorAll(':scope > .q-dialog')] : [];
      if (all.length && all[all.length - 1] !== root) return;           // only the top-most dialog reacts
      e.stopPropagation(); dismiss('escape');
    };
    const shake = () => { card.classList.remove('q-animate--scale'); void card.offsetWidth; card.classList.add('q-animate--scale'); };
    const dismiss = why => { if (persistent) { shake(); return; } api.close(why); };
    inner.addEventListener('pointerdown', e => { if (e.target === inner) dismiss('backdrop'); });
    const api = {
      el: card, root, name: dname,
      get isOpen() { return open; },
      open() {
        if (open) return api;
        const layer = host?.layer || document.body;
        layer.appendChild(root); open = true;
        root.classList.remove('q-dialog--leave'); void root.offsetWidth; root.classList.add('q-dialog--enter');
        document.addEventListener('keydown', onKey, true);
        if (dname) host?.onDialog?.(dname, true);
        return api;
      },
      close(why = 'close') {
        if (!open) return;
        open = false; document.removeEventListener('keydown', onKey, true);
        root.classList.remove('q-dialog--enter'); root.classList.add('q-dialog--leave');
        setTimeout(() => { if (!open) root.remove(); }, 160);
        if (dname) host?.onDialog?.(dname, false);
        try { onClose?.(why); } catch (e) { console.error(e); }
      },
    };
    return api;
  },

  // ui.notify(): a Quasar Notify toast. Position 'bottom' (NiceGUI default) unless given. `timeout` is passed through as
  // milliseconds, as Quasar takes it (the V1.1 source passes timeout=2, 5, 10 and 3000).
  toast(text, { type = null, timeout = 5000, position = 'bottom', multiLine = false, color, textColor } = {}) {
    host?.onToast?.(String(text), type);
    const layer = host?.toastLayer || host?.layer; if (!layer) return null;
    const pos = String(position || 'bottom');
    let list = layer.querySelector(`:scope > .q-notifications__list[data-pos="${pos}"]`);
    if (!list) { list = el('div', 'q-notifications__list', layer); list.dataset.pos = pos; list.classList.add('q-notifications__list--' + (pos.startsWith('top') ? 'top' : pos.startsWith('bottom') ? 'bottom' : 'center')); list.classList.add('q-notifications__list--' + (pos.endsWith('left') ? 'left' : pos.endsWith('right') ? 'right' : 'mid')); }
    const T = {
      positive: { icon: 'check_circle', bg: COLORS.positive, fg: '#fff' },
      negative: { icon: 'warning', bg: COLORS.negative, fg: '#fff' },
      warning: { icon: 'priority_high', bg: COLORS.warning, fg: COLORS.dark },
      info: { icon: 'info', bg: COLORS.info, fg: '#fff' },
      ongoing: { icon: null, spinner: true, bg: '#616161', fg: '#fff' },
    }[type] || { icon: null, bg: '#323232', fg: '#fff' };
    const n = el('div', 'q-notification' + (multiLine ? ' q-notification--multi-line' : ''));
    n.style.background = color ? colorOf(color) : T.bg; n.style.color = textColor ? colorOf(textColor) : T.fg;
    const row = el('div', 'q-notification__wrapper', n);
    if (T.icon) row.appendChild(icon(T.icon, { size: 24, cls: 'q-notification__icon' }));
    if (T.spinner) el('span', 'q-notification__spinner', row);
    el('div', 'q-notification__message', row, String(text));
    if (pos.startsWith('top')) list.prepend(n); else list.appendChild(n);
    requestAnimationFrame(() => n.classList.add('q-notification--in'));
    // Quasar dismisses after `timeout` ms; with the source's timeout=2 / 5 / 10 the toast only flashes (enter and leave
    // transitions back to back). A floor of about 250 ms on screen reproduces that flash.
    const t = Number(timeout);
    if (t > 0 && type !== 'ongoing') setTimeout(() => { n.classList.remove('q-notification--in'); n.classList.add('q-notification--out'); setTimeout(() => n.remove(), 300); }, Math.max(t, 250));
    return { el: n, dismiss() { n.remove(); } };
  },
};

// Quasar QField (standard, not filled/outlined): floating label, underline, focus colour.
function makeField(parent, { label, dense, cls, style }) {
  const root = el('label', 'q-field q-field--standard', parent);
  if (dense) root.classList.add('q-field--dense');
  if (label) root.classList.add('q-field--labeled');
  addCls(root, cls); addStyle(root, style);
  const inner = el('div', 'q-field__inner', root);
  const control = el('div', 'q-field__control', inner);
  if (label) el('div', 'q-field__label', control, label);
  let filled = false, focused = false;
  const upd = () => root.classList.toggle('q-field--float', filled || focused);
  return {
    root, control,
    setFocus(on) { focused = !!on; root.classList.toggle('q-field--focused', focused); upd(); },
    setFilled(on) { filled = !!on; upd(); },
  };
}
