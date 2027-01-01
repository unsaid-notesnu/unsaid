// Builds elements. Strings become text, never HTML (rule 9).
export function h(tag, props = {}, ...children) {
  const { 'data-hint': hint, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (hint) node.setAttribute('data-hint', hint);
  node.append(...children.filter((c) => c || c === 0));
  return node;
}

export const button = (label, onclick, quiet) =>
  h('button', { type: 'button', textContent: label, onclick, className: quiet ? 'quiet' : '' });

// A ‹ or › button. The label is for people who cannot see the symbol.
export const arrow = (symbol, label, onclick) =>
  Object.assign(button(symbol, onclick, true), { ariaLabel: label });

export const sayOk = (where, text) =>
  where.replaceChildren(h('span', { className: 'ok', textContent: text }));

// A small drawn icon: `d` is one or more SVG paths on a 24x24 grid.
export function icon(...d) {
  const svg = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  };
  const picture = svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  picture.append(...d.map((path) => svg('path', { d: path })));
  return picture;
}

// The small tick beside something done (style.css draws it).
export const tick = () => h('span', { className: 'tick', ariaHidden: 'true' });

// A button that shows only an icon. `hint` appears on hover and keyboard
// focus, and is what a screen reader says.
export function iconButton(paths, hint, onclick, className = 'quiet', word) { // word: shown beside the icon
  return h('button', { type: 'button', className: `icon-button ${className}${word ? ' labelled' : ''}`, onclick, ariaLabel: hint,
    'data-hint': hint }, icon(...paths), word && h('span', { textContent: word }));
}

export const DICE = ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  'M8 8h.01', 'M16 8h.01', 'M12 12h.01', 'M8 16h.01', 'M16 16h.01'];

// Saves a file made in this browser. Nothing is uploaded.
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

// A click handler that shows what went wrong in `where`.
export const attempt = (where, work) => async () => {
  where.textContent = '';
  try {
    await work();
  } catch (error) {
    where.textContent = error.message;
  }
};
