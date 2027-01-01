-- Sending notes without leaving a trail back to the sender.
--
-- Postgres stamps every row with the ID of the transaction that wrote it
-- (the hidden xmin column) and tends to store rows in the order written. A
-- note saved straight into `notes` could be matched to its sender that way.
-- So:
--   1. send_note puts the note in note_queue and rewrites the whole queue in
--      random order, giving every waiting note the same stamp.
--   2. flush_queue (a scheduled job) moves random notes into `notes`, always
--      leaving 10 behind.
--   3. close_writing moves the rest, rewrites all notes in random order and
--      deletes the sent list.
--
-- Supabase's API refuses a DELETE or UPDATE with no WHERE clause, even inside
-- a function. `where id is not null` is true for every row, so it still
-- rewrites the whole table.

create function public.send_note(recipient_id uuid, ciphertext bytea) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.users;
  them public.users;
  s public.settings;
begin
  -- One send or move at a time, so no row escapes a rewrite.
  perform pg_catalog.pg_advisory_xact_lock(1);

  select * into s from public.settings;
  if clock_timestamp() < s.writing_opens or clock_timestamp() >= s.writing_closes
     or s.writing_sealed then
    raise exception 'writing is closed';
  end if;

  select * into me from public.users u where u.id = auth.uid();
  select * into them from public.users u where u.id = send_note.recipient_id;
  if me.public_key is null or them.public_key is null or me.id = them.id then
    raise exception 'you cannot write to this person';
  end if;
  if exists (select 1 from public.sent t
              where t.sender_id = me.id and them.id = any (t.recipient_ids)) then
    raise exception 'already written';
  end if;

  -- The list is kept sorted so its order says nothing about send order.
  insert into public.sent as t (sender_id, recipient_ids)
  values (me.id, array[them.id])
  on conflict (sender_id) do update set recipient_ids =
    array(select x from unnest(t.recipient_ids || them.id) x order by x);

  insert into public.write_counts as w (user_id, written)
  values (me.id, 1)
  on conflict (user_id) do update set written = w.written + 1;

  -- The whole queue is rewritten, whoever the note is for.
  with old as (delete from public.note_queue where id is not null returning *)
  insert into public.note_queue (id, recipient_id, ciphertext)
  select q.id, q.recipient_id, q.ciphertext
    from (select old.id, old.recipient_id, old.ciphertext from old
          union all
          select gen_random_uuid(), them.id, send_note.ciphertext) q
   order by random();
end $$;

-- Moves all but `keep` randomly chosen notes from the queue to `notes`.
create function public.flush_queue(keep int default 10) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(1);
  with moved as (
    delete from public.note_queue
     where id in (select id from public.note_queue order by random() offset keep)
    returning *
  )
  insert into public.notes (id, recipient_id, ciphertext)
  select id, recipient_id, ciphertext from moved order by random();
end $$;

-- Runs once, at writing_closes. Only the scheduled job calls it, as the
-- database owner, so it may clear whole tables.
create function public.close_writing() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(1);
  if not exists (select 1 from public.settings
                  where not writing_sealed and clock_timestamp() >= writing_closes) then
    return;
  end if;

  perform public.flush_queue(0);

  -- Rewrite every note, erasing which batch each came from.
  -- Nothing references notes yet: pinning opens later, at reveal.
  with old as (delete from public.notes returning *)
  insert into public.notes select * from old order by random();

  -- How many notes each person wrote goes with the sent list: in a small
  -- group, whoever wrote to everyone must have written to each person who got
  -- a single note.
  delete from public.write_counts;
  delete from public.sent;
  update public.settings set writing_sealed = true;
end $$;

grant execute on function public.send_note(uuid, bytea) to authenticated;
