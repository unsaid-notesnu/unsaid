// Made-up students and notes for the practice site (tests/dev-server.js), so
// that every screen has something to show. Nothing here is a real person.
import { createRequire } from 'node:module';
import * as c from '../web/crypto/crypto.js';
import { freshDb, setPhase, as, signIn, PHASES } from './db.js';

globalThis.sodium = createRequire(import.meta.url)('libsodium-wrappers-sumo');

// Opens the notes of every practice student marked `ready`.
export const PASSPHRASE = 'river lamp stone cloud';

// The people you can sign in as.
const ACCOUNTS = [
  { name: 'Dummy Asha', hint: 'has keys', ready: true, claims: { email: '00aaa001@example.edu' } },
  { name: 'Dummy Bilal', hint: 'not signed up yet; try the stage before signups', claims: { email: '00aaa002@example.edu' } },
  { name: 'Dummy Chitra', hint: 'has keys', ready: true, claims: { email: '00aaa003@example.edu' } },
  { name: 'Dummy Dev', hint: 'has keys', ready: true, claims: { email: '00aaa004@example.edu' } },
  { name: 'Outside every division', hint: 'not on the class list, is refused', claims: { email: '99zzz999@example.edu' } },
  { name: 'Not a college account', hint: 'is refused', claims: { email: 'dummy@example.com', custom_claims: {} } },
];

// Everyone else: 40 more in the same division. You cannot sign in as
// them, so their private keys are thrown away.
const FIRST = ['Esha', 'Farhan', 'Gauri', 'Harsh', 'Isha', 'Jay', 'Kiran', 'Leela', 'Mohan', 'Nila'];
const LAST = ['Sample', 'Madeup', 'Example', 'Placeholder-Longname'];
const CLASSMATES = Array.from({ length: 40 }, (_, i) => ({
  name: `${FIRST[i % 10]} ${LAST[Math.floor(i / 10)]}`,
  email: `00aaa0${10 + i}@example.edu`,
}));

const TEXT = [
  'You explained that lab to me twice and never once made me feel slow.',
  'Thank you for saving me a seat every Monday morning.',
  'You laughed at my terrible joke in the library and I have been proud of it ever since.',
  'What I admire about you is that you never pretend to know something you do not. '.repeat(14),
  'We have barely spoken, but I have always noticed how kind you are.',
];

let lockedKeys; // locking a key is slow on purpose, so it is done once per run
const uploaded = (k) => [k.publicKey, k.kdfSalt, k.keyNonce, k.lockedPrivateKey, k.keyCode];

async function join(db, id, keys) {
  await as(db, id, 'select public.join_class()');
  await as(db, id, 'select public.set_keys($1, $2, $3, $4, $5)', keys);
}

export async function createPractice() {
  await c.ready();
  lockedKeys ??= ACCOUNTS.map((a) => a.ready && c.createKeys(PASSPHRASE));

  const practice = { stage: 'signups_open' };

  async function start() {
    const db = await freshDb();
    // One division, as on the real site.
    await db.exec("delete from public.divisions; insert into public.divisions values ('B', '00aaa001', '00aaa999')");
    const accounts = [];
    for (const [i, { name, hint, claims }] of ACCOUNTS.entries()) {
      const id = await signIn(db, { name, ...claims });
      if (lockedKeys[i]) await join(db, id, uploaded(lockedKeys[i]));
      accounts.push({ id, name, hint });
    }
    const classmates = [];
    for (const person of CLASSMATES) {
      const id = await signIn(db, person);
      const { publicKey } = c.throwawayKeys();
      await join(db, id, [publicKey, new Uint8Array(16), new Uint8Array(24), new Uint8Array(48), c.keyCode(publicKey)]);
      classmates.push(id);
    }
    Object.assign(practice, { db, accounts, classmates, notesAdded: false, boardAdded: false });
  }

  // Twelve notes to everyone you can sign in as, and to the first classmate,
  // who pins some.
  async function addNotes() {
    const { db, accounts, classmates } = practice;
    const { rows } = await db.query('select id, public_key from public.users where public_key is not null');
    const keyOf = new Map(rows.map((r) => [r.id, r.public_key]));
    const write = (from, to, i) => as(db, from, 'select public.send_note($1, $2)', [to,
      c.sealNote({ text: TEXT[i % TEXT.length], signedAs: i % 4 ? '' : 'A friend' }, keyOf.get(to), keyOf.get(to))]);
    const readers = [...accounts.map((a) => a.id).filter((id) => keyOf.has(id)), classmates[0]];
    for (const to of readers) for (let i = 0; i < 12; i++) await write(classmates[i + 1], to, i);
    for (let i = 0; i < 10; i++) await write(classmates[1], classmates[15 + i], i);
  }

  async function addBoard() {
    const { db, classmates } = practice;
    const save = (id, quote, pins) => as(db, id,
      'select public.save_page(quote => $1, photo => null, published => true, pins => $2)', [quote, JSON.stringify(pins)]);
    const notes = await as(db, classmates[0], 'select id from public.notes');
    await save(classmates[0], 'Ask me about trains.',
      notes.slice(0, 5).map((n, i) => ({ note_id: n.id, text: TEXT[i] })));
    for (const id of classmates.slice(1, 15)) await save(id, 'Still waiting for the lab printer to work.', []);
    for (const id of classmates.slice(0, 6)) {
      await as(db, id, 'select public.submit_feedback($1)', ['Loved the reveal. Writing could have lasted one more day.']);
    }
  }

  // Moves the schedule. Going back to signups or writing starts over with a
  // new database, because closing writing cannot be undone.
  practice.move = async (stage) => {
    if (stage === 'before_signups') {
      // Fresh students, then signups pushed half a day into the future.
      const old = practice.db;
      await start();
      await old.close();
      await practice.db.query("update public.settings set signups_open = now() + interval '12 hours'");
      practice.stage = stage;
      return;
    }
    const to = PHASES.indexOf(stage);
    if (to < PHASES.indexOf(practice.stage) && to < PHASES.indexOf('writing_closes')) {
      const old = practice.db;
      await start();
      await old.close();
    }
    const enter = async (phase) => {
      await setPhase(practice.db, phase);
      await practice.db.query('select public.close_writing()');
    };
    if (to >= PHASES.indexOf('writing_opens') && !practice.notesAdded) {
      await enter('writing_opens');
      await addNotes();
      practice.notesAdded = true;
    }
    if (to >= PHASES.indexOf('board_at') && !practice.boardAdded) {
      await enter('board_at');
      await addBoard();
      practice.boardAdded = true;
    }
    await enter(stage);
    practice.stage = stage;
  };

  await start();
  return practice;
}
