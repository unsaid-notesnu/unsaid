# Audit

Covers the database, sign-in, encryption and every screen.

![Architecture diagram](architecture.svg)

## Rules every change must keep

1. Note text is readable only in the recipient's browser. The server, the
   database and the Organizer Team only ever see ciphertext. The one exception:
   notes a recipient chooses to pin are uploaded as readable text.
2. No sender is stored with a note. The `notes` table has no sender column,
   and nothing links a note to the person who sent it.
3. The passphrase and the unlocked private key never leave the browser. Only
   the passphrase-locked private key is uploaded.
4. Notes cannot be fetched before `reveal_at`. The database enforces this, not
   the front end.
5. One note per sender per recipient, final. Enforced in the database. No
   update or delete on notes except the recipient's `hidden` flag.
6. Received counts are never computed for display or shown. Written counts are
   never shown to anyone. There are no totals: in a small group they would give
   too much away.
7. No send date or time is stored with a note. Note IDs are random.
8. No analytics, tracking, third-party scripts or logging of IP addresses in
   this code.
9. Values from the database or users are always rendered as text, never HTML.
10. The Organizer Team gets no extra powers beyond those listed in
    [PRIVACY.md](PRIVACY.md).

## Claims

| Claim | Code | Test |
| --- | --- | --- |
| Notes are stored with no sender, date or time | `supabase/migrations/0001_tables.sql:60` | `tests/anonymity.test.js:18` |
| Row stamps do not link a note to its sender once it leaves the queue | `supabase/migrations/0004_send_note.sql:55`, `:65`; `supabase/migrations/0004_send_note.sql:93` | `tests/anonymity.test.js:29`, `:102`, `:111` |
| The queue is flushed every 10 seconds and keeps 10 notes back across the whole queue | `supabase/migrations/0007_jobs.sql:38`; `supabase/migrations/0004_send_note.sql:65` | `tests/anonymity.test.js:111`, `:133` |
| A send rewrites the whole queue, so every waiting note shares one stamp | `supabase/migrations/0004_send_note.sql:55` | `tests/audit-fixes.test.js:22` |
| Only students on the class list can join, look at the board or make any signed-in request, and there is no name search | `supabase/migrations/0002_access.sql:37` | `tests/guest.test.js:34`; `tests/class-list.test.js:7`, `:16` |
| The sent list and the count of notes each person wrote are deleted when writing closes | `supabase/migrations/0004_send_note.sql:99`, `:100` | `tests/anonymity.test.js:29` |
| One note per pair, only while writing is open | `supabase/migrations/0004_send_note.sql:29`, `:39` | `tests/anonymity.test.js:68` |
| Sending a note and leaving feedback work through the API: every DELETE or UPDATE in a function a student can call has a WHERE clause (Supabase's API refuses one without) | `supabase/migrations/0004_send_note.sql:55`; `supabase/migrations/0006_feedback_and_problems.sql:30` | `tests/api-safe-writes.test.js:30` |
| Members cannot read the queue or change notes directly | `supabase/migrations/0002_access.sql:99` | `tests/anonymity.test.js:79` |
| Only the recipient can fetch a note, and not before reveal | `supabase/migrations/0002_access.sql:101` | `tests/access.test.js:71` |
| Classmates cannot read email or locked keys. In their own division only, they can read each other's name, roll number (the writing screen lists people by it), public key and key code, but not the day they joined | `supabase/migrations/0002_access.sql:90`, `:95` | `tests/access.test.js:45`, `:136` |
| Keys freeze when writing opens | `supabase/migrations/0003_join_and_keys.sql:51` | `tests/access.test.js:61` |
| Only verified college accounts in a division can join | `supabase/migrations/0003_join_and_keys.sql:5` | `tests/access.test.js:9`, `:24` |
| Every API request is checked first: a signed-in account that is not a verified college one with a roll number on the class list is refused, whatever it asks for | `supabase/migrations/0002_access.sql:37`, `:50`, `:60` | `tests/guest.test.js:64` |
| A member who never made keys can look at the board | `supabase/migrations/0002_access.sql:65` | `tests/guest.test.js:82` |
| Only members can read feedback: students on the class list who did not join, and all other Google accounts, are refused by the database | `supabase/migrations/0006_feedback_and_problems.sql:41` | `tests/guest.test.js:50` |
| No student sees how much anyone wrote: there are no badges, students cannot read the counts table, and there are no class totals | `supabase/migrations/0001_tables.sql:83`, `:153` | `tests/access.test.js:89`; `tests/audit-fixes.test.js:51` |
| Someone who has not joined cannot list who has: there is no list function, only one rough total. Members still get the names of joined people in their own division (needed to write), in an order that is not the order they joined | `supabase/migrations/0002_access.sql:96`; `supabase/migrations/0007_jobs.sql:53` | `tests/signups.test.js:10`; `tests/class-list.test.js:23` |
| The public can see ONE number, how many people have joined (`signup_total()`, rounded down to a multiple of 10, so 13 joined shows "10+" and under 10 shows nothing); an anonymous caller can otherwise read only the dates, the database's clock and the published public keys, and is refused everything else, and the landing page fetches it once, with no sign-in, and shows it as text only once signups are open | `supabase/migrations/0003_join_and_keys.sql:123`; `web/total.js:9` | `tests/signups.test.js:50`; `tests/preview.test.js:34` |
| Someone who has not joined yet sees the same tabs with locked, clearly marked sample screens (made-up people, inert, no requests) plus the rough signup total | `web/preview.js:1`; `web/guest.js:32` | `tests/preview.test.js:11`, `:17`, `:28` |
| The site loads no third-party code and renders values as text | `web/index.html:8`, `web/dom.js:2` | `tests/web.test.js:29`, `:185` |
| Only the passphrase-locked private key is returned for upload | `web/crypto/crypto.js:58` | `tests/crypto.test.js:37` |
| A sealed note opens only with the recipient's private key, and not if altered | `web/crypto/crypto.js:106` | `tests/crypto.test.js:64` |
| A key that differs from the published one is refused | `web/crypto/crypto.js:106` | `tests/crypto.test.js:70` |
| Text typed into the landing page demo is not sent anywhere | `web/landing.js:143` | `tests/web.test.js:237` |
| Signup uploads no passphrase or unlocked private key | `web/signup.js:23` | `tests/signup.test.js:10` |
| Testing your passphrase after signup happens in your browser: nothing is sent, and the opened private key is wiped at once | `web/signup.js:38` | `tests/signup.test.js:41` |
| The device keeps only your public key and member ID (`localStorage`, filed under your sign-in ID) and the sign-in and refresh tokens (`sessionStorage`, this tab only); a change of key or member ID is flagged. A choice of dark mode is kept as the single word "dark" (`localStorage`) and removed when you choose light. The tab's browser history holds the name of the screen you were on (such as "Write"), nothing else | `web/remember.js:13`, `:22`; `web/app.js:19`, `:20`; `web/api.js:56`, `:57`; `web/theme.js:13`; `web/nav.js:24` | `tests/member-autoswitch.test.js:22`; `tests/web.test.js:29`, `:39`, `:73`; `tests/landing.test.js:77` |
| Your key and member ID are checked on every signed-in visit, at every stage, against this device and (once published) `keys.json`, including the member ID this device remembers | `web/member.js:71`, `:159` | `tests/web.test.js:73`, `:115` |
| After writing opens a changed key or member ID is a warning with no way to dismiss it; before then you may accept it | `web/member.js:88`; `web/index.html:244`, `:246` | none (see below) |
| Every member sees their own key code, and the note card and its last look show the recipient's key code from `keys.json` | `web/member.js:104` (the key this device remembers, else the database's); `web/write.js:98`, `:234` | none (see below) |
| Stage comes from the database clock (`server_now`), not the device clock | `supabase/migrations/0002_access.sql:4`; `web/api.js:94`; `web/member.js:115` | `tests/audit-fixes.test.js:90`; `tests/web.test.js:178` |
| An expired sign-in is refreshed once, and the new tokens stay in this tab | `web/api.js:39`, `:44`, `:77` (parallel requests share one refresh) | `tests/web.test.js:146`, `:243` |
| The landing page lists the same limits as PRIVACY.md, including matching a note to its sender, a swapped key, and unchecked signatures and pins | `web/index.html:217`, `:218`, `:219`, `:223` | `tests/web.test.js:135` |
| A note is sealed in the browser, to the published key, before upload | `web/write.js:25` | `tests/screens.test.js:27` |
| The writing deck asks only for name, roll number and keys (never email), shows only notes you have written, and orders and swipes as documented | `web/write.js:76`; `web/deck.js` | `tests/deck.test.js` |
| The published key list is never overwritten | `tools/keys.js:9` | `tests/screens.test.js:67` |
| Only pinned notes are uploaded as readable text | `web/page.js:36` | `tests/screens.test.js:45` |
| Signatures are labelled "not checked" in the inbox, downloads and pins. The writing screen signs only with your own account name, by a slider, so it is never typed or accidental (a modified page could still put any name in a note) | `web/page.js:25`; `web/inbox.js:162` | `tests/screens.test.js:53` |
| The page picture (1080x1920 PNG: your name, photo, quote, pinned notes, the site's name) is drawn in the browser and saved from your click; nothing is uploaded | `web/story.js:1`; `web/page.js:170` | `tests/mypage.test.js:39` |
| The PDF download (your page with pinned notes, then all your notes; hidden notes left out unless you tick the box to include them) is drawn in the browser from notes already opened and uploads nothing | `web/pdf.js:1`; `web/pdf.js:167`; `web/page.js:166` | `tests/pdf.test.js:9`; `tests/mypage.test.js:46` |
| Photos are cropped by you on a canvas and redrawn at no more than 400 pixels, so EXIF is dropped and the original is never uploaded | `web/crop.js:1`; `web/page.js:16` | `tests/mypage.test.js:26`, `:35`; `tests/screens.test.js:61` |
| Pages and pins are written only through `save_page`, never directly; you can pin only your own notes; a page is visible only after `board_at`, only if published, and only to members or students on the class list who did not join (view only, no reports) | `supabase/migrations/0005_board.sql:6`; `supabase/migrations/0002_access.sql:112`, `:113`, `:65` | `tests/pages.test.js:6`; `tests/audit-fixes.test.js:32`; `tests/guest.test.js:7`, `:34` |
| Three reports hide a pinned note, quote or photo; a member can file at most 20 reports; report counts are visible only for pages the caller can see | `supabase/migrations/0005_board.sql:64`, `:80`; `supabase/migrations/0002_access.sql:74`; `supabase/migrations/0005_board.sql:49`; `supabase/migrations/0002_access.sql:126` | `tests/pages.test.js:6`, `:49`; `tests/access.test.js:97`; `tests/audit-fixes.test.js:57` |
| Classmates cannot read a photo or quote from the table, only through `board()` | `supabase/migrations/0002_access.sql:112`; `supabase/migrations/0005_board.sql:49` | `tests/pages.test.js:49` |
| The board (cork wall, coverflow, page modal) draws every name, quote, photo and pinned note as text, remembers the chosen view in memory only (nothing in browser storage), and loads nothing from outside the site | `web/board.js:27`; `web/board-views/kit.js:29`; `web/board-views/cork.js`; `web/board-views/coverflow.js` | `tests/board-views.test.js:71` |
| Feedback has no author or time, opens at `board_at`, is limited to 30 words and one per person, and cannot be read from the tables; every submit rewrites the table so rows share one stamp | `supabase/migrations/0001_tables.sql:119`; `supabase/migrations/0006_feedback_and_problems.sql:8` | `tests/feedback.test.js:18`, `:32` |
| Three reports hide feedback; at most 20 reports each; shutdown deletes feedback and its reports | `supabase/migrations/0006_feedback_and_problems.sql:56`, `:60`; `supabase/migrations/0007_jobs.sql:6` | `tests/feedback.test.js:49`, `:60` |
| Problem reports are opt-in (sent only from the button), hold no author and no time, are unreadable by students, limited to 5 per member and 300 characters, and deleted at shutdown | `supabase/migrations/0001_tables.sql:135`; `supabase/migrations/0006_feedback_and_problems.sql:82`; `supabase/migrations/0007_jobs.sql:12`; `web/report.js:15` | `tests/problem-reports.test.js:12`, `:23`, `:36`, `:49`, `:59` |
| The Organizer Team can see who reported what on the board and feedback, and the landing page and FAQ say so | `docs/PRIVACY.md:23`; `web/index.html:220`; `web/faq.html:102` | `tests/finale.test.js:23` |
| The limits under "Not protected" are written out on the landing page, never only in a pop-up, and every file a pop-up names as proof exists | `web/index.html:215`; `web/tips.js:5` | `tests/tips.test.js:27`, `:34` |
| Reading notes one at a time shows no total, so no received count appears. The inbox shows only "Note 3" (position, no total, no bar, no dots) and the pile is titled "Hidden pile", not "Hidden pile (3)". Hiding changes only the `hidden` flag | `web/screen.js:93`; `web/inbox.js:193`, `:196` | `tests/tips.test.js:41` |
| Filtering the writing list stays in the browser; what you type there is never sent | `web/write.js:134` | none |
| The FAQ page is static: no connections, no scripts but the theme switch | `web/faq.html:7` | `tests/finale.test.js:15` |
| Feedback is drawn as text, with the 30-word limit also checked in the browser | `web/finale.js:13`, `:27` | `tests/finale.test.js:9`; `tests/web.test.js:29` |
| The feedback wall shows messages in the random order the database returns them, with no time, author or division, and reports use the existing 3-reporter rule; styles are in `web/feedback.css` | `web/finale.js:110`; `web/finale.js:99` | `tests/finale.test.js:36`, `:45` |
| Shutdown deletes the data and also tries to delete Supabase's sign-in audit log; if that is not allowed, the rest still runs | `supabase/migrations/0007_jobs.sql:6`, `:31` | `tests/access.test.js:124`; `tests/audit-fixes.test.js:96` |

## Not yet true or not yet checked

**Your project**
- The tests run the migrations on an in-memory Postgres (PGlite), not on Supabase. Check your own project by hand: sign in with a personal Google account and with a college account that is not on the class list (both must be refused), and check that the `pg_cron` jobs run.
- The 10-second flush needs `pg_cron` 1.5 or later.
- Shutdown clears `auth.audit_log_entries` only if the database role may delete from it.

**Browser**
- Only the EXIF stripping was checked in a real browser (by hand, in Chrome; no automated test). Key warnings, key codes on screen and the stage screens have no automated test beyond the logic they call.

**Known limits**
- Photo reports are keyed by a hash of the stored JPEG, so choosing the same file again may give a fresh count. A quote edited after being hidden starts a fresh count too.
- Key codes are three words (about 39 bits). A determined organizer could craft a second key with the same code, so compare whole keys. A swapped key is caught only by comparing codes in person, or on a device that has seen the key before (the key-change warning).
- Pinned text and signatures cannot be verified; the site only labels them "not checked".
- The number of people who sign up limits anonymity: with 10 members, each note has 9 possible senders, whatever the code does. Early in writing, when few notes are waiting, a sender is narrowed more ([PRIVACY.md](PRIVACY.md), "Limits on anonymity"). Feedback has the same weakness: a short list early on could be matched by someone watching live.
- Members see the name and roll number of everyone in the division who joined. A roll number plus the college domain is an email address, so this is a deliberate disclosure.
