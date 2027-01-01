// The light / dark switch in the header: one toggle. Pages open light, whatever
// the device prefers, until someone presses it. A choice of dark is kept on
// this device, as the single word "dark", and choosing light removes it again.
// It is never sent anywhere (docs/PRIVACY.md).
export const flip = (current) => (current === 'dark' ? 'light' : 'dark');

// A browser set to block storage throws here; the switch still works, unkept.
export function savedTheme() {
  try { return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
export function saveTheme(choice) {
  try {
    if (choice === 'dark') localStorage.setItem('theme', 'dark');
    else localStorage.removeItem('theme');
  } catch { /* not kept */ }
}

function apply(button, choice) {
  document.documentElement.dataset.theme = choice;
  button.setAttribute('aria-checked', String(choice === 'dark'));
}

if (globalThis.document) {
  const button = document.getElementById('theme');
  if (button) {
    let choice = savedTheme();
    apply(button, choice);
    button.addEventListener('click', () => {
      choice = flip(choice);
      apply(button, choice);
      saveTheme(choice);
    });
  }
}
