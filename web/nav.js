// The top bar. Home is always first; member.js adds the screens for the stage.
import { h } from './dom.js';
import { tabs, fadeEdges } from './screen.js';

// Set up on first use, so tests can load member.js without a page.
let bar, member, screens;
let members = 0;
let wantHome;
let fades;
let watcher = () => {};

// The phone's Back button moves between tabs, and a reload stays on the same
// one. Only the tab's label is kept, in this browser's history.
let shown = 'Home';   // the tab on screen
let acted = false;    // the person has pressed something, so a change is theirs
let going = false;    // Back or Forward is moving us: do not record it again
let wanted;           // the tab to return to after a reload
let settled = false;  // a reload has put the person back where they were

function remember(label) {
  if (label === shown) return;
  if (acted && !going) {
    history.replaceState({ tab: shown }, '');
    history.pushState({ tab: label }, '');
  }
  shown = label;
}

// Called for each new tab: opens it if it is the one to return to.
function returnTo(tab) {
  if (acted || tab.textContent !== wanted) return;
  settled = true;
  tab.onclick();
}

// Opens a tab by itself once loaded, unless the person is already somewhere.
export function openAtLoad(tab) {
  if (!acted && !settled && !wantHome) tab.onclick();
}

// Runs `fn(label)` now and each time another tab is shown.
export function onTab(fn) {
  watcher = fn;
  fn(shown);
}
let lastTab; // the tab that stays at the end (Thank you); later tabs go before it

export function startNav() {
  if (screens) return;
  bar = document.getElementById('nav');
  member = document.getElementById('member');
  // `#home` in the address (the link from the FAQ page) asks for Home even
  // when signed in. app.js clears the address after this runs.
  wanted = history.state?.tab;
  wantHome = location.hash === '#home' || wanted === 'Home';
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, () => { acted = true; }, { capture: true });
  }
  window.addEventListener('popstate', ({ state }) => {
    const tab = [...bar.children].find((b) => b.textContent === state?.tab);
    going = true;
    tab?.onclick();
    going = false;
  });
  fades = fadeEdges(bar);
  screens = tabs(bar, {
    numbers: false,
    onShow: (at) => {
      member.hidden = at === 0;
      member.scrollTop = 0; // on a phone the last screen may be scrolled to its foot
      const tab = bar.querySelector('[aria-selected=true]');
      tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      fades();
      if (!tab) return;
      remember(tab.textContent);
      watcher(shown);
    },
  });
  const home = h('button', { type: 'button', textContent: 'Home' });
  bar.append(home);
  screens.add(home, document.getElementById('landing'));
}

// Adds a tab for a member screen. The first one is opened straight away,
// because a member came here to use it, not to read the landing page.
// `open: false` is for screens that are not usable yet (locked.js).
export function addMemberTab(label, panel, { open = true } = {}) {
  startNav();
  const tab = h('button', { type: 'button', textContent: label });
  if (lastTab) {
    lastTab.before(tab);
    screens.add(tab, panel, screens.count() - 1);
  } else {
    bar.append(tab);
    screens.add(tab, panel);
  }
  if (open && ++members === 1 && !wantHome) screens.show(1);
  returnTo(tab);
  return tab;
}

export function addPanel(label, parts, options = {}) {
  const panel = h('div', { className: 'panel' }, ...parts);
  document.querySelector('#member .foot').before(panel);
  const tab = addMemberTab(label, panel, options);
  tab.hidden = Boolean(options.hidden); // a screen with no button in the bar
  if (options.last) lastTab = tab;
  return { panel, tab };
}

// Draws a screen into `where`. A failure is shown there, so it does not hide
// the other screens.
export const fill = (where, draw) => draw(where).catch((error) =>
  where.replaceChildren(h('p', { role: 'alert', textContent: error.message })));
