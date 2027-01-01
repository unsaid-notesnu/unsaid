# Understanding Unsaid Notes

A guided tour of the code, in the order a note travels. Under 5,000 lines, comments included, and excluding `web/crypto/wordlist.js`, so you can read all of it.

## 1. The idea

Classmates write one anonymous, encrypted note to each other. Nobody can read them until a set time, then every inbox opens at once. Three promises, which the rest of the code exists to keep:

1. **Only the recipient can read a note.** It is locked in the sender's browser and unlocked only in the recipient's. The server never holds a readable note, except notes a recipient chooses to pin.
2. **No sender is stored with it.** Whoever runs the database can see who wrote to whom, but not what, until writing closes; then that list is deleted. [PRIVACY.md](PRIVACY.md) lists the limits.
3. **Nothing opens early.** The database refuses to hand out notes before reveal time; the page does not decide that.

The full rules are at the top of [AUDIT.md](AUDIT.md), which ties each claim to code and a test.

## 2. The map

```
web/                 browser code (plain JavaScript, no framework)
  crypto/crypto.js     the ONLY file that touches encryption
  api.js               talks to the server (total.js also fetches one number, signed out)
  app.js, member.js    sign-in, then pick the screen for the date
  guest.js             the board, for students not taking part
  landing.js           the home page: countdown, stages, try-it demo
  demo.html            pictures of every screen, with made-up people
  signup.js            passphrase and keys
  write.js, deck.js    write and send: swipeable deck, list, name search
  inbox.js             unlock and read
  page.js, board.js    your page; the class board (cork wall and coverflow in board-views/)
  finale.js            anonymous feedback
supabase/migrations/ tables, rules, functions, database jobs
config/              the roll-number ranges that may join
tools/keys.js        publishes keys.json (GitHub workflow)
.github/workflows/   deploy and publish keys (both started by hand)
tests/               one test per privacy claim
```

There is no server code of our own. The browser talks straight to Supabase (hosted Postgres with login); all server logic is SQL.

## 3. The timeline

Dates live in `web/config.js` and, copied from there by `supabase/config-sql.js`, in one `settings` row; `stage()` in `web/member.js` turns them into a screen. The database clock decides (`serverNow` in `web/api.js`), so changing your phone's clock gets you nothing.

## 4. Life of a note

### Step 1: Sign in and join
*`web/app.js`, `web/api.js` (`loadMember`), `0003_join_and_keys.sql` (`join_class`)*

Google sign-in via Supabase returns a token kept in `sessionStorage` (gone when the tab closes). An account outside the class list is refused on its first request. `loadMember` calls `join_class()`, which re-checks everything server-side: verified email on your college domain, roll-number pattern, roll number in a configured range or on the exceptions list. Your name comes from Google and cannot be edited.

### Step 2: Make your keys
*`web/signup.js`, `crypto.js` (`newPassphrase`, `createKeys`), `set_keys` in `0003_join_and_keys.sql`*

1. The browser picks 4 random words: your **passphrase**.
2. It makes a **keypair**. Anyone can lock a note with the public key; only the private key unlocks it.
3. The private key is locked with the passphrase using Argon2id, which is deliberately slow so guessing is expensive.
4. Only the public key, locked private key, salt and nonce are uploaded (`saveKeys`).

The passphrase and unlocked key never leave the browser. Forget it and your notes are gone. Each public key also has a three-word **key code** for in-person checks against a swapped key.

### Step 3: Keys are frozen
*`tools/keys.js`, `.github/workflows/keys.yml`*

When writing opens, the person running the site starts a workflow that commits every public key to `keys.json` by random member ID. A hacked database could otherwise swap your key for an attacker's. Before sealing, the browser compares the database key with `keys.json` and refuses on mismatch (`sealNote`); `member.js` warns if your own key changed.

### Step 4: Write a note
*`web/write.js`, `web/deck.js`, `crypto.js` (`sealNote`), `0004_send_note.sql`*

1. Pick a classmate from the deck, type, "Send", check, "Send for good". Ordering and swipe rules are in `deck.js`.
2. `sealNote` packs the text as JSON, pads it to 512, 1024 or 2048 bytes so its length shows only one of three sizes, and locks it to the recipient's public key.
3. Only the sealed bytes go up, via `send_note(recipient_id, ciphertext)`.

`send_note` checks that writing is open and you have not written to this person, then records it in `sent` (one row per sender with a recipient list), bumps your written count (never shown to anyone, deleted when writing closes), and puts the note in `note_queue` with no sender.

### Step 5: Why there is a queue
*`0004_send_note.sql`, `0007_jobs.sql`*

**Problem.** Postgres stamps each row with its transaction ID and tends to keep write order. A note inserted straight into `notes` could be matched to the `sent` entry from the same transaction, revealing the sender though no sender column exists.

**Fix.**
1. `send_note` queues the note and rewrites the whole queue in random order, so every waiting note shares a fresh stamp.
2. `flush_queue` runs every 10 seconds, moving random notes into `notes` and always keeping 10 back.
3. At `writing_closes`, `close_writing` moves everything out, shuffles, and deletes the `sent` rows and the written counts.

`pg_cron` `VACUUM` jobs clear old row versions with the original stamps. If you read one file closely, read `0004_send_note.sql`; its comments explain the reasoning. Feedback uses the same trick: `feedback_sent` only says you sent one, and each submit rewrites the whole `feedback` table in random order.

### Step 6: Who can see what (RLS)
*`0002_access.sql`*

Before any of these rules, Supabase's API calls `college_only()` on every request and refuses accounts from outside the class list.

Row Level Security is the set of rules Postgres applies to every query. These rules, not the front end, protect the data, even against someone calling the API directly.

- **Notes:** readable only if `recipient_id = you` and reveal time has passed. You may change only `hidden`.
- **Users:** within your division you see name, roll number, public key and key code. Never email, locked keys or the day someone joined.
- **Queue and sent:** no access to `note_queue`; you can read your own `sent` row.
- **Pages and pins:** written only through `save_page`; the board shows after `board_at` to the class list only, including anyone who did not join (view only), reported items hidden.

Functions marked `security definer` run with the owner's rights, which is how members use `send_note` or `my_key` without table access.

### Step 7: Read your notes
*`web/inbox.js`, `crypto.js` (`unlock`, `openNote`)*

You type your passphrase; the browser unlocks the private key (a few seconds, by design), fetches your rows (nothing before reveal) and opens each with `openNote`. The key lives in memory only. You can hide a note. From your page you can download your page and notes as a PDF, made in the browser (`web/pdf.js`).

### Step 8: Pins, photo and board
*`web/page.js`, `web/board.js`, `0005_board.sql`*

- Pinning (up to 5) is the **one time** a note leaves the browser unencrypted, by your choice.
- The photo is redrawn at 400 px max, dropping location, camera and time data, and stored as a small JPEG in the database.
- Three different reporters hide a pinned note, quote or photo (`is_reported`).

### Step 9: Feedback
*`web/finale.js`, `0006_feedback_and_problems.sql`*

After `board_at`, members may leave one anonymous feedback message. There are no class totals.

### Step 10: The end
*`0007_jobs.sql` (`shut_down`)*

At `shutdown_at` a scheduled job deletes everyone's data and the sign-in records. Supabase's own logs and backups are outside it.

## 5. How we know it is true

- `docs/AUDIT.md`: each claim, its file and line, and its test.
- `tests/` run a real Postgres in memory (PGlite): `npm test`.
- `npm run dev` runs the site with made-up students; `/dev` jumps between stages.

A good way to learn it is to break a rule on purpose (add a `sender_id` column to `notes`, or loosen the reveal check in `0002_access.sql`) and see which test fails.

## 6. Reference

Each table, function and rule is written in the file for its topic.
