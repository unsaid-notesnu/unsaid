-- Anonymous feedback and "Report a problem".
--
-- Both store no author and no time, and every submit rewrites the whole table
-- in random order, so all rows share one stamp and none can be matched to the
-- "sent" row changed in the same transaction. `where id is not null` is there
-- because Supabase's API refuses a DELETE with no WHERE (0004_send_note.sql).

create function public.submit_feedback(body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  text_ text := btrim(submit_feedback.body);
begin
  perform pg_catalog.pg_advisory_xact_lock(2);
  if auth.uid() is null or not exists (select 1 from public.users u where u.id = auth.uid())
     or not public.phase_reached('board')
     or clock_timestamp() >= (select shutdown_at from public.settings) then
    raise exception 'feedback is not open';
  end if;
  if text_ is null or text_ = '' then
    raise exception 'write something first';
  end if;
  if cardinality(regexp_split_to_array(text_, '\s+')) > 30 or char_length(text_) > 300 then
    raise exception 'feedback is limited to 30 words';
  end if;
  if exists (select 1 from public.feedback_sent f where f.user_id = auth.uid()) then
    raise exception 'you have already sent feedback';
  end if;
  insert into public.feedback_sent values (auth.uid());

  with old as (delete from public.feedback where id is not null returning *)
  insert into public.feedback (id, body)
  select q.id, q.body
    from (select old.id, old.body from old
          union all
          select gen_random_uuid(), text_) q
   order by random();
end $$;

-- Every member's feedback, minus anything three members have reported.
-- `reported_by_me` only says whether YOU reported it.
create function public.feedback_list()
returns table (id uuid, body text, reported_by_me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_division() is null then
    raise exception 'only members can see this';
  end if;
  if not public.phase_reached('board') then
    raise exception 'not yet';
  end if;
  return query
    select f.id, f.body,
           exists (select 1 from public.feedback_reports r
                    where r.feedback_id = f.id and r.reporter_id = auth.uid())
      from public.feedback f
     where (select count(*) from public.feedback_reports r where r.feedback_id = f.id) < 3
     order by f.id;
end $$;

create function public.report_feedback(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.phase_reached('board')
     or not exists (select 1 from public.feedback f where f.id = report_feedback.item) then
    raise exception 'nothing to report';
  end if;
  if (select count(*) from public.feedback_reports r where r.reporter_id = auth.uid()) >= 20 then
    raise exception 'report limit reached';
  end if;
  insert into public.feedback_reports values (auth.uid(), report_feedback.item)
  on conflict do nothing;
end $$;

-- Does this member still have feedback to give? (Only about themselves.)
create function public.i_sent_feedback() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.feedback_sent f where f.user_id = auth.uid())
$$;

-- Sent only when a member presses the button: the text they typed, the screen
-- they were on and the site build. Nothing is collected on its own (rule 8).
create function public.report_problem(body text, route text, build text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  text_ text := btrim(report_problem.body);
begin
  perform pg_catalog.pg_advisory_xact_lock(3);
  if auth.uid() is null or not exists (select 1 from public.users u where u.id = auth.uid())
     or clock_timestamp() >= (select shutdown_at from public.settings) then
    raise exception 'reports are not open';
  end if;
  if text_ is null or text_ = '' or char_length(text_) > 300 then
    raise exception 'write 1 to 300 characters';
  end if;
  if coalesce((select p.n from public.problem_sent p where p.user_id = auth.uid()), 0) >= 5 then
    raise exception 'report limit reached';
  end if;
  insert into public.problem_sent values (auth.uid(), 1)
  on conflict (user_id) do update set n = public.problem_sent.n + 1;

  with old as (delete from public.problem_reports where id is not null returning *)
  insert into public.problem_reports (id, body, route, build)
  select q.id, q.body, q.route, q.build
    from (select old.id, old.body, old.route, old.build from old
          union all
          select gen_random_uuid(), text_, left(report_problem.route, 40),
                 left(report_problem.build, 40)) q
   order by random();
end $$;

grant execute on function public.submit_feedback(text), public.feedback_list(),
  public.report_feedback(uuid), public.i_sent_feedback(),
  public.report_problem(text, text, text) to authenticated;
