-- Pages, the board, reports and the class totals.

-- A page and its pins are saved in one step. pins is a list of
-- {"note_id": ..., "text": ...}, in order. The text is readable: pinning is the
-- one time a note leaves the browser unsealed.
create function public.save_page(quote text, photo text, published boolean, pins jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.phase_reached('reveal') then
    raise exception 'pages open when notes unlock';
  end if;
  if exists (
    select 1 from jsonb_array_elements(save_page.pins) p
     where not exists (select 1 from public.notes n
       where n.id = (p ->> 'note_id')::uuid and n.recipient_id = auth.uid())
  ) then
    raise exception 'you can only pin notes written to you';
  end if;

  insert into public.pages as g (user_id, quote, photo, published)
  values (auth.uid(), save_page.quote, save_page.photo, save_page.published)
  on conflict (user_id) do update
    set quote = excluded.quote, photo = excluded.photo, published = excluded.published;

  delete from public.pins where user_id = auth.uid();
  insert into public.pins (user_id, position, note_id, plaintext)
  select auth.uid(), i, (p ->> 'note_id')::uuid, p ->> 'text'
    from jsonb_array_elements(save_page.pins) with ordinality as t(p, i);
end $$;

-- The caller's own page, including the quote.
create function public.my_page()
returns table (quote text, photo text, published boolean)
language sql stable security definer set search_path = '' as $$
  select p.quote, p.photo, p.published from public.pages p
   where p.user_id = auth.uid()
$$;

-- Which notes the caller has pinned.
create function public.my_pins()
returns table (note_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.note_id from public.pins p where p.user_id = auth.uid()
$$;

-- Every page the caller may see, in all divisions. photo_item and quote_item
-- are what report() takes; anything with three reports is left out.
create function public.board()
returns table (user_id uuid, display_name text, division text, photo text, photo_item text,
               quote text, quote_item text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, u.display_name, u.division,
         case when not public.is_reported(p.user_id, 'p:' || md5(p.photo)) then p.photo end,
         'p:' || md5(p.photo),
         case when not public.is_reported(p.user_id, 'q:' || md5(p.quote)) then p.quote end,
         'q:' || md5(p.quote)
    from public.pages p join public.users u on u.id = p.user_id
   where public.can_see_page(p.user_id)
   order by u.display_name
$$;

-- Members only, at most 20 each, so one person cannot flood the table.
create function public.report(page uuid, item text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_division() is null then
    raise exception 'only members can report';
  end if;
  if not public.can_see_page(page) or not exists (
    select 1 from public.pins p
     where p.user_id = page and p.note_id::text = report.item
    union all
    select 1 from public.pages g
     where g.user_id = page and (
       'q:' || md5(g.quote) = report.item or 'p:' || md5(g.photo) = report.item)
  ) then
    raise exception 'nothing to report';
  end if;
  if (select count(*) from public.reports r where r.reporter_id = auth.uid()) >= 20 then
    raise exception 'report limit reached';
  end if;
  insert into public.reports values (auth.uid(), page, report.item)
  on conflict do nothing;
end $$;

-- Tells a page's owner which of their items are hidden, so they can replace them.
create function public.my_hidden_items() returns setof text
language sql stable security definer set search_path = '' as $$
  select r.item from public.reports r
   where r.page_user_id = auth.uid() group by r.item having count(*) >= 3
$$;

-- One class-wide set of totals, only once the board is live, and only for
-- members. Never a number for one person, and nothing per division.
create function public.final_stats()
returns table (notes_written bigint, members bigint, pages_published bigint, notes_pinned bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_division() is null then
    raise exception 'only members can see this';
  end if;
  if not public.phase_reached('board') then
    raise exception 'not yet';
  end if;
  return query select
    (select coalesce(sum(w.written), 0)::bigint from public.write_counts w),
    (select count(*) from public.users u where u.public_key is not null),
    (select count(*) from public.pages p where p.published),
    (select count(*) from public.pins);
end $$;

grant execute on function public.save_page(text, text, boolean, jsonb), public.my_page(),
  public.my_pins(), public.board(), public.report(uuid, text), public.my_hidden_items(),
  public.final_stats() to authenticated;
