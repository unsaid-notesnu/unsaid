// The class board, in two views the member can switch between: a cork wall
// and a 3D coverflow. Clicking a page opens it in a modal (board-views/kit.js).
// The database decides what each member may see.
import { request } from './api.js';
import { h, button, attempt, icon, iconButton, DICE } from './dom.js';
import { explain } from './tips.js';
import { openPage } from './board-views/kit.js';
import { photoElement, pageCard } from './page.js';
import { lockedBody } from './locked.js';
import { corkWall } from './board-views/cork.js';
import { coverflow } from './board-views/coverflow.js';
import { day } from './when.js';

const REPORT = 'Three reports from different people hide it for everyone. Classmates never see who reported it. The team can.';

export function reportButton(work) {
  const problem = h('span', { role: 'alert' });
  const link = button('Report', attempt(problem, async () => {
    await work();
    link.replaceWith('Reported. Three reports hide it.');
  }));
  link.className = 'text small';
  return h('p', { className: 'report' }, explain(link, REPORT, `Your report, linked to your account, until ${day(5)}.`), problem);
}

// The view last chosen, kept only in memory: gone when the tab closes.
let lastView = 'cork';

// The toggle shows the view you would switch to.
const VIEW_ICONS = {
  cork: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  flow: ['M8 4h8v16H8z', 'M5 7L3 8v8l2 1', 'M19 7l2 1v8l-2 1'],
};

const SEARCH = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M16 16l5 5'];
const FILTER = ['M4 6h16', 'M7 12h10', 'M10 18h4'];

// What the views draw, from the database rows (see board-views/kit.js).
export function toCards(pages, pins) {
  return pages.map((page) => ({
    id: page.user_id, name: page.display_name, division: page.division,
    quote: page.quote, photo: page.photo, photoItem: page.photo_item, quoteItem: page.quote_item,
    notes: pins.filter((p) => p.user_id === page.user_id).map((p) => ({ text: p.plaintext, item: p.note_id })),
  }));
}

// Draws the board into `root`. `report(card, item)` gives a Report control
// for one item, or nothing when the member may not report.
export function drawBoard(root, cards, report, myDivision) {
  let current = lastView;
  let shown = cards; // after the search and the division filter
  const drawn = new Map(); // view name -> the list that view last drew
  const open = (card) => openPage(card, {
    list: () => views[current].order(),
    report,
    onShow: (c) => views[current].follow?.(c),
    focusFor: (c) => views[current].buttonFor(c),
  });
  const views = { cork: corkWall({ open }), flow: coverflow({ open }) };
  const labels = { cork: 'Cork wall', flow: 'Coverflow' };

  const count = h('span', { className: 'small', role: 'status' });
  const toggle = iconButton(VIEW_ICONS.flow, '', () => switchTo(current === 'cork' ? 'flow' : 'cork'));
  // A different person each press, from those the search and filter leave.
  let lucky;
  const random = iconButton(DICE, 'Random page', () => {
    const list = shown.filter((c) => c !== lucky);
    lucky = list[Math.floor(Math.random() * list.length)] ?? shown[0];
    if (!lucky) return;
    if (current === 'cork') open(lucky);
    else views.flow.follow(lucky);
  });
  // Only the view on screen draws; the other catches up when it is chosen.
  function switchTo(name) {
    current = lastView = name;
    for (const [key, view] of Object.entries(views)) view.root.hidden = key !== name;
    const other = name === 'cork' ? 'flow' : 'cork';
    toggle.ariaLabel = `Switch to ${labels[other]}`;
    toggle.setAttribute('data-hint', toggle.ariaLabel);
    toggle.querySelector('svg').replaceWith(icon(...VIEW_ICONS[other]));
    if (drawn.get(name) !== shown) { drawn.set(name, shown); views[name].show(shown); }
    views[name].resize();
  }

  let division = ''; // '' is everyone
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    shown = cards.filter((c) => c.name.toLowerCase().includes(query) && (!division || c.division === division));
    count.textContent = `${shown.length} of ${cards.length}`;
    switchTo(current);
  };
  const search = h('input', { type: 'search', placeholder: 'Search', ariaLabel: 'Search by name', oninput: filter });
  // Your own division comes first, and says so.
  const divisions = [...new Set(cards.map((c) => c.division).sort())]
    .sort((a, b) => (b === myDivision) - (a === myDivision));
  const name = (d) => (!d ? 'All divisions' : d === myDivision ? 'My division' : `Division ${d}`);
  // With one division there is nothing to choose between.
  const chips = (divisions.length > 1 ? ['', ...divisions] : []).map((d) => h('button', {
    type: 'button', className: 'chip', ariaPressed: String(d === ''), textContent: name(d),
    onclick: (event) => {
      division = d;
      for (const chip of chips) chip.ariaPressed = String(chip === event.currentTarget);
      filterButton.classList.toggle('active', Boolean(d));
      unfold(filterButton, 'show-filter', false); // chosen: give the room back to the board
      filter();
    } }));

  // On a phone the search box and the divisions are folded behind two buttons
  // (board.css), which a wide screen does not show.
  const tools = h('div', { className: 'bv-tools' });
  function unfold(button, className, on = !tools.classList.contains(className)) {
    tools.classList.toggle(className, on);
    button.ariaExpanded = String(on);
    return on;
  }
  const searchButton = iconButton(SEARCH, 'Search by name', () => {
    if (unfold(searchButton, 'show-search')) return search.focus();
    search.value = ''; // folded away, it must not go on hiding pages
    filter();
  }, 'quiet bv-fold');
  const filterButton = iconButton(FILTER, 'Choose a division', () => unfold(filterButton, 'show-filter'), 'quiet bv-fold');
  searchButton.ariaExpanded = filterButton.ariaExpanded = 'false';
  tools.append(toggle, random, ...(chips.length ? [filterButton] : []), searchButton,
    h('div', { className: 'row bv-chips' }, ...chips), search, count);

  root.replaceChildren(h('div', { className: 'bv-board' }, tools,
    h('div', { className: 'bv-area' }, views.cork.root, views.flow.root)));
  filter();
}

// `guest`: someone in the division who is not taking part. It may look, not report.
export async function showBoard(token, root, { guest = false, myId } = {}) {
  const [pages, pins, me] = await Promise.all([
    request(token, 'rest/v1/rpc/board', {}),
    request(token, 'rest/v1/pins?select=user_id,note_id,plaintext&order=position'),
    myId ? request(token, `rest/v1/users?select=division&id=eq.${myId}`) : [],
  ]);
  if (!pages.length) return root.replaceChildren(h('p', { className: 'say', textContent: 'No pages yet.' }));
  drawBoard(root, toCards(pages, pins), (card, item) => !guest && item
    && reportButton(() => request(token, 'rest/v1/rpc/report', { page: card.id, item })), me[0]?.division);
}

// Before the board is live: your own saved page, and locked places for the
// rest. The placeholders stand for nobody, so they say nothing about who has a
// page. The database gives out other pages only once the board is live.
export async function showWaitingBoard(token, root, { myId, name }) {
  const [[page], pins] = await Promise.all([
    request(token, 'rest/v1/rpc/my_page', {}),
    request(token, `rest/v1/pins?select=plaintext&user_id=eq.${myId}&order=position`),
  ]);
  const own = page
    ? pageCard({ name, quote: page.quote, photo: photoElement(page.photo) && page.photo, pinned: pins.map((p) => p.plaintext) })
    : h('p', { className: 'say', textContent: 'Save your page under My page and it shows here.' });
  // A padlock, so the places do not look like pages that are still loading.
  const locked = () => h('div', { className: 'bv-locked', ariaHidden: 'true' },
    h('span', {}, icon('M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3')), h('span'), h('span'));
  root.replaceChildren(h('div', { className: 'bv-waiting' },
    page && h('p', { className: 'small', textContent: page.published ? 'Only you can see this until the board opens.' : 'Your page is not shown on the board. Change that under My page.' }),
    own,
    lockedBody(4, true, 'Board'), // the countdown sits with the locked places it is about
    h('div', { className: 'bv-locked-row' }, ...Array.from({ length: 4 }, locked))));
}
