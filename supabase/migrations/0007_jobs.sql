-- Scheduled jobs. Each checks `settings` itself, so test dates work and a
-- missed run is picked up by the next one.
create extension if not exists pg_cron;

-- Deletes all data at shutdown_at.
create function public.shut_down() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if clock_timestamp() < (select shutdown_at from public.settings) then
    return;
  end if;
  delete from public.problem_reports;
  delete from public.problem_sent;
  delete from public.feedback_reports;
  delete from public.feedback;
  delete from public.feedback_sent;
  delete from public.reports;
  delete from public.pins;
  delete from public.pages;
  delete from public.notes;
  delete from public.note_queue;
  delete from public.sent;
  delete from public.write_counts;
  delete from public.users;
  delete from auth.users;  -- sign-in records hold emails and names
  delete from public.exceptions;

  -- The sign-in log holds emails and IPs. Best effort: a missing table or
  -- permission must never stop the rest.
  begin
    delete from auth.audit_log_entries;
  exception when others then
    raise warning 'could not clear auth.audit_log_entries: %', sqlerrm;
  end;
end $$;

-- Often, so the queue stays small. Needs pg_cron 1.5 or later for seconds.
select cron.schedule('flush-queue', '10 seconds', 'select public.flush_queue()');
select cron.schedule('close-writing', '* * * * *', 'select public.close_writing()');
select cron.schedule('shut-down', '*/5 * * * *', 'select public.shut_down()');

-- Clears old row versions, which still carry their original stamps.
select cron.schedule('vacuum-queue', '* * * * *', 'vacuum public.note_queue');
select cron.schedule('vacuum-sent', '* * * * *', 'vacuum public.sent');
select cron.schedule('vacuum-counts', '* * * * *', 'vacuum public.write_counts');
select cron.schedule('vacuum-notes', '*/5 * * * *', 'vacuum public.notes');
select cron.schedule('vacuum-feedback', '*/5 * * * *', 'vacuum public.feedback');
select cron.schedule('vacuum-problems', '*/5 * * * *', 'vacuum public.problem_reports');

-- A list read without asking for an order comes back in the order people joined.
-- This puts the rows in order of member_id, which is random. Every minute, as
-- new rows are added at the end.
select cron.schedule('shuffle-users', '* * * * *',
  'cluster public.users using users_member_id_key');
