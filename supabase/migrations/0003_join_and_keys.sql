-- Joining, keys, leaving, and who can find or count whom.

-- Creates the caller's user row from the Google sign-in. Claims are read from
-- auth.identities, which users cannot edit (user metadata can be edited).
create function public.join_class() returns void
language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb;
  s public.settings;
  mail text;
  roll text := public.my_roll();
  div text;
  name text;
begin
  select * into s from public.settings;
  if clock_timestamp() < s.signups_open or clock_timestamp() >= s.writing_opens then
    raise exception 'signups are closed';
  end if;

  select identity_data into claims from auth.identities
   where user_id = auth.uid() and provider = 'google';
  if claims is null
     or (claims ->> 'email_verified') is distinct from 'true'
     or (claims -> 'custom_claims' ->> 'hd') is distinct from s.email_domain then
    raise exception 'a verified college Google account is required';
  end if;

  mail := lower(claims ->> 'email');
  name := coalesce(claims ->> 'name', claims ->> 'full_name');
  if roll is null or name is null then
    raise exception 'this account cannot join';
  end if;

  select e.division into div from public.exceptions e where e.roll_number = roll;
  if div is null then
    select d.id into div from public.divisions d
     where roll collate "C" between d.roll_from and d.roll_to;
  end if;
  if div is null then
    raise exception 'roll number is not in a division';
  end if;

  insert into public.users (id, email, roll_number, division, display_name, joined_on)
  values (auth.uid(), mail, roll, div, name,
          (clock_timestamp() at time zone 'Asia/Kolkata')::date)
  on conflict (id) do nothing;
end $$;

-- Uploads the public key and the passphrase-locked private key. Allowed only
-- before writing opens; after that keys are frozen.
create function public.set_keys(
  public_key bytea, kdf_salt bytea, key_nonce bytea,
  locked_private_key bytea, key_code text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if clock_timestamp() >= (select writing_opens from public.settings) then
    raise exception 'keys are frozen';
  end if;
  if set_keys.public_key is null or set_keys.kdf_salt is null
     or set_keys.key_nonce is null or set_keys.locked_private_key is null
     or set_keys.key_code is null then
    raise exception 'missing key material';
  end if;
  update public.users u set
    public_key = set_keys.public_key,
    kdf_salt = set_keys.kdf_salt,
    key_nonce = set_keys.key_nonce,
    locked_private_key = set_keys.locked_private_key,
    key_code = set_keys.key_code
  where u.id = auth.uid();
  if not found then
    raise exception 'join first';
  end if;
end $$;

-- The caller's own locked key. Classmates can never read these columns, so
-- they cannot try guessing each other's passphrases.
create function public.my_key()
returns table (member_id uuid, public_key bytea, kdf_salt bytea,
               key_nonce bytea, locked_private_key bytea, key_code text)
language sql stable security definer set search_path = '' as $$
  select u.member_id, u.public_key, u.kdf_salt, u.key_nonce,
         u.locked_private_key, u.key_code
    from public.users u where u.id = auth.uid()
$$;

-- For the keys.json workflow. No names, so it is safe to call without signing in.
create function public.public_keys()
returns table (member_id uuid, public_key bytea, key_code text)
language sql stable security definer set search_path = '' as $$
  select u.member_id, u.public_key, u.key_code
    from public.users u
   where u.public_key is not null
     and clock_timestamp() >= (select writing_opens from public.settings)
   order by u.member_id
$$;

-- Leaving deletes the account and every note addressed to it.
create function public.leave() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if clock_timestamp() >= (select reveal_at from public.settings) then
    raise exception 'too late to leave';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- A student account on the class list that is not too late to join. False for
-- everyone else, including no sign-in.
create function public.eligible_to_join() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_college_account()
     and clock_timestamp() < (select writing_opens from public.settings)
$$;

-- There is no list of who has joined, and counts are rough: with few people, a
-- list of names tells a reader who could have written to them. Each number is
-- rounded DOWN to a multiple of 10 here, so the exact count never leaves the
-- database. "Joined" means has a public key.

-- Anyone, signed in or not: one number, for the landing page.
create function public.signup_total() returns integer
language sql stable security definer set search_path = '' as $$
  select (count(*) / 10 * 10)::integer from public.users where public_key is not null
$$;

revoke execute on function public.eligible_to_join() from public, anon;
grant execute on function public.join_class(), public.set_keys(bytea, bytea, bytea, bytea, text),
  public.my_key(), public.leave(), public.eligible_to_join() to authenticated;
grant execute on function public.public_keys(), public.signup_total() to anon, authenticated;
