-- Tables. Nothing here records who sent a note.
--
-- Apply the files in this folder once each, in order, to a new project.

-- Supabase gives the API roles full access to new objects by default.
-- Take that away first, so every access is granted on purpose.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- One row: the schedule, and which accounts are college accounts. The values
-- here are examples; `node supabase/config-sql.js` prints yours.
create table public.settings (
  id boolean primary key default true check (id),
  signups_open   timestamptz not null,
  writing_opens  timestamptz not null,
  writing_closes timestamptz not null,
  reveal_at      timestamptz not null,
  board_at       timestamptz not null,
  shutdown_at    timestamptz not null,
  email_domain text not null default 'example.edu',
  roll_pattern text not null default '[0-9]{2}[a-z]{3}[0-9]{3}',  -- lowercase
  writing_sealed boolean not null default false  -- set once by close_writing()
);
insert into public.settings
  (signups_open, writing_opens, writing_closes, reveal_at, board_at, shutdown_at)
values
  ('2030-01-01 10:00+05:30', '2030-01-10 12:00+05:30', '2030-01-12 09:00+05:30',
   '2030-01-12 12:00+05:30', '2030-01-14 12:00+05:30', '2030-01-30 00:00+05:30');

-- Copies of config/divisions.json and config/exceptions.json (config-sql.js).
create table public.divisions (
  id text primary key,
  roll_from text not null,
  roll_to text not null
);
create table public.exceptions (
  roll_number text primary key,
  division text not null references public.divisions
);

create table public.users (
  id uuid primary key references auth.users on delete cascade,
  member_id uuid not null unique default gen_random_uuid(),  -- used in keys.json
  email text not null unique,
  roll_number text not null unique,
  division text not null references public.divisions,
  display_name text not null,
  public_key bytea check (octet_length(public_key) = 32),
  kdf_salt bytea check (octet_length(kdf_salt) = 16),
  key_nonce bytea check (octet_length(key_nonce) = 24),
  locked_private_key bytea check (octet_length(locked_private_key) = 48),
  key_code text check (length(key_code) <= 40),
  joined_on date not null
);

-- No sender column, and no date or time of any kind. The sizes are the three
-- padding lengths (512, 1024, 2048) plus the 48 bytes sealing adds.
create table public.notes (
  id uuid primary key,
  recipient_id uuid not null references public.users on delete cascade,
  ciphertext bytea not null check (octet_length(ciphertext) in (560, 1072, 2096)),
  hidden boolean not null default false
);

-- Notes wait here so they cannot be matched to the send that created them
-- (0004_send_note.sql). No index on recipient_id: every send rewrites these
-- rows, and dead index entries made sends about ten times slower.
create table public.note_queue (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.users on delete cascade,
  ciphertext bytea not null check (octet_length(ciphertext) in (560, 1072, 2096))
);

-- One row per sender, not per note, so rows cannot be lined up with notes.
create table public.sent (
  sender_id uuid primary key references public.users on delete cascade,
  recipient_ids uuid[] not null
);

-- Only ever added up into the class-wide total. Students cannot read it.
create table public.write_counts (
  user_id uuid primary key references public.users on delete cascade,
  written int not null
);

-- Photos are small JPEGs made in the browser and kept in the row, so shutting
-- down deletes them with everything else.
create table public.pages (
  user_id uuid primary key references public.users on delete cascade,
  quote text check (length(quote) <= 300),
  published boolean not null default false,
  photo text check (photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and length(photo) <= 200000)
);

-- Readable text, uploaded only when the recipient chooses to pin.
create table public.pins (
  user_id uuid not null references public.users on delete cascade,
  position int not null check (position between 1 and 5),
  note_id uuid not null references public.notes on delete cascade,
  plaintext text not null check (length(plaintext) <= 2000),
  primary key (user_id, position),
  unique (user_id, note_id)
);

-- item is a pinned note's ID, or 'q:' or 'p:' plus a hash of the quote or
-- photo. Keying on the content means putting a reported item back does not
-- reset its reports.
create table public.reports (
  reporter_id uuid not null references public.users on delete cascade,
  page_user_id uuid not null references public.users on delete cascade,
  item text not null,
  primary key (reporter_id, page_user_id, item)
);

-- Feedback, like notes, holds no author and no time. feedback_sent only says
-- that someone has sent one.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 300)
);
create table public.feedback_sent (
  user_id uuid primary key references public.users on delete cascade
);
-- No foreign key to feedback: each submit deletes and re-adds its rows.
create table public.feedback_reports (
  reporter_id uuid not null references public.users on delete cascade,
  feedback_id uuid not null,
  primary key (reporter_id, feedback_id)
);

-- "Report a problem": no author and no time. problem_sent only counts how many
-- a member has sent, for the limit.
create table public.problem_reports (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 300),
  route text check (char_length(route) <= 40),
  build text check (char_length(build) <= 40)
);
create table public.problem_sent (
  user_id uuid primary key references public.users on delete cascade,
  n int not null
);

alter table public.settings         enable row level security;
alter table public.divisions        enable row level security;
alter table public.exceptions       enable row level security;
alter table public.users            enable row level security;
alter table public.notes            enable row level security;
alter table public.note_queue       enable row level security;
alter table public.sent             enable row level security;
alter table public.write_counts     enable row level security;
alter table public.pages            enable row level security;
alter table public.pins             enable row level security;
alter table public.reports          enable row level security;
alter table public.feedback         enable row level security;
alter table public.feedback_sent    enable row level security;
alter table public.feedback_reports enable row level security;
alter table public.problem_reports  enable row level security;
alter table public.problem_sent     enable row level security;
-- No policies on the last two: only the organizer's database access reads them.
revoke all on public.problem_reports, public.problem_sent from anon, authenticated;
