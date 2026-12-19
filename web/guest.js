// What a student sees when they are not taking part: not on the class list, too
// late for signup, not yet able to join (signups not open), or joined without
// making keys (member.js). Once the board is live they can look at it, without
// the report buttons. The database decides this
// (supabase/migrations/0002_access.sql, 0003_join_and_keys.sql);
// this only draws it.
import { request, serverNow } from './api.js';
import { SCHEDULE, istLabel } from './landing.js';
import { h } from './dom.js';
import { showBoard } from './board.js';
import { addMemberTab, addPanel, fill, openAtLoad } from './nav.js';
import { addLockedTabs, lockedBody } from './locked.js';
import { showJoined } from './signups.js';
import { previewBody } from './preview.js';

// What someone who cannot take part can still do.
export const boardLine = (live) => (live
  ? 'You can still look at the board.'
  : `You can look at the board here from ${istLabel(SCHEDULE[4][1])}.`);

// The board to look at, or a locked tab until it is live.
export async function addGuestBoard(token, live) {
  if (!live) return addLockedTabs([['Board', 4]], true);
  const { panel, tab } = addPanel('Board', [], { open: false });
  openAtLoad(tab); // it is all they can use here
  await fill(panel, (where) => showBoard(token, where, { guest: true }));
}

// Someone who could still join sees the member tabs; anyone else, one screen.
const canJoin = (token) => request(token, 'rest/v1/rpc/eligible_to_join', {}).catch(() => false);

export async function showGuest(token) {
  const [settings] = await request(token, 'rest/v1/settings?select=writing_opens,board_at,shutdown_at');
  const now = await serverNow(token);
  const root = document.getElementById('stage');
  const live = now >= Date.parse(settings.board_at) && now < Date.parse(settings.shutdown_at);
  // The foot of a member's screen is empty for them, so it gets the links from Home.
  document.querySelector('#member .foot').prepend(...[...document.querySelectorAll('#landing .foot a')]
    .map((a) => h('span', {}, a.cloneNode(true))));
  const eligible = await canJoin(token);
  showJoined(token);

  if (!eligible) {
    const why = now < Date.parse(settings.writing_opens)
      ? 'Your roll number is not on the class list, so you cannot write or receive notes this round.'
      : 'Signups have closed, so you cannot write or receive notes this round.';
    const over = now >= Date.parse(settings.shutdown_at);
    root.replaceChildren(h('p', { className: 'say', textContent: over
      ? 'This round is over and everything has been deleted.' : `${why} ${boardLine(live)}` }));
    addMemberTab('Not taking part', root);
    return addGuestBoard(token, live);
  }

  // Eligible but not joined yet: the same tabs a member sees. Join is the
  // first tab; the others are samples until they join.
  root.replaceChildren(lockedBody(0, true));
  addMemberTab('Sign up', root);
  const preview = (label) => addPanel(label, [previewBody(label)], { open: false });
  for (const label of ['Write', 'Notes', 'My page']) preview(label);
  await addGuestBoard(token, live);
  preview('Feedback');
}
