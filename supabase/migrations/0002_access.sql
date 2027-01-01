-- Who may do what. Anything not granted in these files is refused.

-- The database's clock, so the site need not trust the device clock.
create function public.server_now() returns timestamptz
language sql volatile set search_path = '' as $$ select clock_timestamp() $$;
grant execute on function public.server_now() to anon, authenticated;

-- Helpers run as the owner so that policies can use them without recursion.
create function public.my_division() returns text
language sql stable security definer set search_path = '' as $$
  select division from public.users where id = auth.uid()
$$;

create function public.phase_reached(phase text) returns boolean
language sql stable security definer set search_path = '' as $$
  select clock_timestamp() >= case phase
    when 'reveal' then reveal_at
    when 'board' then board_at
  end from public.settings
$$;

-- The caller's roll number, if they signed in with a verified college Google
-- account whose email has the roll-number shape (so staff and other addresses
-- get null). Read from auth.identities, which users cannot edit (they can edit
-- their own user metadata).
create function public.my_roll() returns text
language sql stable security definer set search_path = '' as $$
  select substring(lower(i.identity_data ->> 'email')
                   from '^(' || s.roll_pattern || ')@' || replace(s.email_domain, '.', '[.]') || '$')
    from auth.identities i, public.settings s
   where i.user_id = auth.uid() and i.provider = 'google'
     and (i.identity_data ->> 'email_verified') = 'true'
     and (i.identity_data -> 'custom_claims' ->> 'hd') = s.email_domain
$$;

-- A student on the class list (config/).
create function public.is_college_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exceptions e where e.roll_number = public.my_roll())
      or exists (select 1 from public.divisions d
                  where public.my_roll() collate "C" between d.roll_from and d.roll_to)
$$;

-- One gate in front of the whole database: Google lets anyone sign in, so this
-- runs before EVERY request to the API, whatever table or function it is for,
-- and a forgotten rule cannot let an outsider in. The rules on each table stay
-- as a second layer.
-- A request with no sign-in passes. It can reach only the schedule, the clock,
-- the public keys (the same list as keys.json) and signup_total().
create function public.college_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_college_account() then
    raise exception 'This site is only for students on its class list. If that is you, sign in again with your college account.'
      using errcode = 'insufficient_privilege';
  end if;
end $$;

-- Tells Supabase's API (PostgREST) to call it first on every request.
alter role authenticator set pgrst.db_pre_request = 'public.college_only';
notify pgrst, 'reload config';

-- True when the caller may see a page: the board is live, the page is
-- published, and the caller is a member or a student visitor.
create function public.can_see_page(page uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.phase_reached('board')
     and (public.my_division() is not null or public.is_college_account())
     and exists (select 1 from public.pages p
                  where p.user_id = page and p.published)
$$;

-- Three different members reporting an item hides it.
create function public.is_reported(page uuid, item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (page = auth.uid() or public.can_see_page(page))
     and (select count(*) from public.reports r
           where r.page_user_id = page and r.item = is_reported.item) >= 3
$$;

grant execute on function public.my_division(), public.phase_reached(text),
  public.is_college_account(), public.can_see_page(uuid),
  public.is_reported(uuid, text) to authenticated;
grant execute on function public.college_only() to anon, authenticated;

grant select on public.settings to anon, authenticated;
create policy read on public.settings for select using (true);

-- Column grant: email and the locked key are never readable here.
grant select (id, member_id, display_name, public_key, key_code, division)
  on public.users to authenticated;
-- Roll numbers, so the writing screen can list classmates in order. A roll
-- number plus the college domain is an email address: a deliberate disclosure,
-- and the policy below limits it to your own division (docs/PRIVACY.md).
grant select (roll_number) on public.users to authenticated;
create policy read on public.users for select to authenticated
  using (division = public.my_division());

grant select on public.notes to authenticated;
grant update (hidden) on public.notes to authenticated;
create policy read on public.notes for select to authenticated
  using (recipient_id = auth.uid() and public.phase_reached('reveal'));
create policy hide on public.notes for update to authenticated
  using (recipient_id = auth.uid() and public.phase_reached('reveal'));

grant select on public.sent to authenticated;
create policy read on public.sent for select to authenticated
  using (sender_id = auth.uid());

-- Pages and pins are written only through save_page. Quotes and photos are not
-- readable from the table, or a hidden one could still be fetched.
grant select (user_id, published) on public.pages to authenticated;
grant select on public.pins to authenticated;

create policy own on public.pages for all to authenticated
  using (user_id = auth.uid() and public.phase_reached('reveal'))
  with check (user_id = auth.uid() and public.phase_reached('reveal'));
create policy board on public.pages for select to authenticated
  using (public.can_see_page(user_id));

create policy own on public.pins for all to authenticated
  using (user_id = auth.uid() and public.phase_reached('reveal'))
  with check (user_id = auth.uid() and public.phase_reached('reveal')
    and exists (select 1 from public.notes n
                 where n.id = note_id and n.recipient_id = auth.uid()));
create policy board on public.pins for select to authenticated
  using (public.can_see_page(user_id)
    and not public.is_reported(user_id, note_id::text));
