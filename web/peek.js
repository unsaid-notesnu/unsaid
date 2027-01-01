// An eye button beside a passphrase box, to look at what you typed. Nothing is
// stored here (rule 3).
import { h, icon } from './dom.js';

// Drawn, not a character: phones show the eye character as a colour emoji.
export const EYE = ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'];
const SLASH = 'M4 20L20 4'; // the words are showing: press to hide them

export function peek(input) {
  const eye = h('button', { type: 'button', className: 'eye' });
  const set = (hidden) => {
    input.type = hidden ? 'password' : 'text';
    eye.replaceChildren(icon(...EYE, ...(hidden ? [] : [SLASH])));
    eye.setAttribute('aria-pressed', String(!hidden));
    eye.setAttribute('aria-label', hidden ? 'Show what you typed' : 'Hide what you typed');
  };
  eye.onclick = () => set(input.type !== 'password');
  const wrap = h('span', { className: 'peek' });
  input.replaceWith(wrap);
  wrap.append(input, eye);
  set(true);
  return wrap;
}
