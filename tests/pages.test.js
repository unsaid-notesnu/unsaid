// Pages, pins and reports in the database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, setPhase, as, member, send } from './db.js';

test('only your own notes can be pinned; three reports hide them', async () => {
  const db = await freshDb();
  const asha = await member(db);
  const others = [await member(db), await member(db), await member(db)];
  const outsider = await member(db, { email: '00aaa600@nirmauni.ac.in' });
  await setPhase(db, 'writing_opens');
  await send(db, others[0], asha, 1);

  const save = (who, pins) => as(db, who, 'select public.save_page($1, $2, true, $3)',
    ['a quote', 'data:image/jpeg;base64,AAAA', JSON.stringify(pins)]);
  await assert.rejects(save(asha, []), /unlock/);

  await setPhase(db, 'reveal_at');
  await db.exec('select public.close_writing()');
  const [{ id }] = await as(db, asha, 'select id from public.notes');
  await assert.rejects(save(others[1], [{ note_id: id, text: 'stolen' }]), /only pin/);
  await save(asha, [{ note_id: id, text: 'pinned' }]);

  const board = (who) => as(db, who, 'select * from public.board()');
  const pins = (who) => as(db, who, 'select plaintext from public.pins');
  assert.deepEqual(await pins(others[0]), []);
  await setPhase(db, 'board_at');
  const [page] = await board(others[0]);
  assert.equal(page.quote, 'a quote');
  assert.deepEqual(await pins(others[0]), [{ plaintext: 'pinned' }]);
  // The board is class-wide: another division sees the page and the pin too.
  assert.equal((await board(outsider))[0].quote, 'a quote');
  assert.equal((await board(outsider))[0].division, 'A');
  assert.deepEqual(await pins(outsider), [{ plaintext: 'pinned' }]);
  // Someone who is not a member sees nothing.
  const stranger = '00000000-0000-4000-8000-000000000000';
  assert.deepEqual(await board(stranger), []);
  assert.deepEqual(await pins(stranger), []);

  for (const who of others) {
    for (const item of [id, page.quote_item]) {
      await as(db, who, 'select public.report($1, $2)', [asha, item]);
    }
  }
  assert.equal((await board(others[0]))[0].quote, null);
  assert.deepEqual(await pins(others[0]), []);
});

test('three reports hide a photo from every query a classmate can make', async () => {
  const db = await freshDb();
  const asha = await member(db);
  const others = [await member(db), await member(db), await member(db)];
  const photo = 'data:image/jpeg;base64,BBBB';
  await setPhase(db, 'board_at');
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['a quote', photo, '[]']);

  // The photo column cannot be read from the table at all, only via board().
  await assert.rejects(as(db, others[0], 'select photo from public.pages'), /permission denied/);
  await assert.rejects(as(db, others[0], 'select * from public.pages'), /permission denied/);
  const board = async (who) => (await as(db, who, 'select * from public.board()'))[0];
  const page = await board(others[0]);
  assert.equal(page.photo, photo);
  assert.notEqual(page.photo_item, page.quote_item);
  await assert.rejects(as(db, others[0], 'select public.report($1, $2)', [asha, 'p:nonsense']),
    /nothing to report/);

  for (const who of others.slice(0, 2)) {
    await as(db, who, 'select public.report($1, $2)', [asha, page.photo_item]);
  }
  assert.equal((await board(others[0])).photo, photo);
  await as(db, others[2], 'select public.report($1, $2)', [asha, page.photo_item]);
  for (const who of others) {
    const hidden = await board(who);
    assert.equal(hidden.photo, null);
    assert.equal(hidden.quote, 'a quote');
  }

  // The owner still sees it and is told it is hidden.
  assert.equal((await as(db, asha, 'select photo from public.my_page()'))[0].photo, photo);
  assert.deepEqual(await as(db, asha, 'select * from public.my_hidden_items()'),
    [{ my_hidden_items: page.photo_item }]);
  // Putting the same photo back does not reset its reports.
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['new quote', photo, '[]']);
  assert.equal((await board(others[0])).photo, null);
});
