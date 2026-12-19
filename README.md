# Unsaid Notes

A short campaign to get classmates to say the good things they usually keep to
themselves. Anonymous notes at Nirma University, end-to-end encrypted.
Open source, so you can check every claim.

**[Open the site](https://unsaid-notesnu.github.io/unsaid/)** and sign in with your college account.

Five divisions (A to E) share one site and one board. You see the roster of your
own division and can write to anyone: your division is listed first and a name
search finds friends in the others.

## Preview

Every name, note and number in these pictures is made up.

| Read your notes | The class board |
| --- | --- |
| ![A note on screen](web/demo/note.jpg) | ![The board: pictures, names, quotes and pinned notes](web/demo/board.jpg) |
| **One person's page** | **Class totals and feedback** |
| ![A page with a picture, a quote and three pinned notes](web/demo/page.jpg) | ![Class totals and short anonymous feedback](web/demo/totals.jpg) |
| **Write a note** | |
| ![A list of classmates beside a note being written](web/demo/write.jpg) | |

## How it works

![Architecture: screens, crypto vault, database, jobs](docs/architecture.svg)

Source: `docs/architecture.drawio` (open in draw.io). Regenerate the image with `node tools/drawio-to-svg.js`.

| When | What |
| --- | --- |
| Now to 27 Dec | **Sign up** with your college Google account, before 27 Dec, 12:00 IST. Save your 4-word passphrase. |
| 27 to 31 Dec | **Write.** One final note per classmate. |
| 31 Dec, 11:45 IST | **Read** your notes with your passphrase, and pin up to 5 to your page with a photo and quote. |
| 1 Jan, 11:45 IST | **Board** goes live: everyone's pages, class totals and feedback. |
| 15 Jan | **Everything is deleted.** Download your notes before then. |

## What we promise

- **Only the recipient can read a note.** It is locked in your browser. The
  server and the team see scrambled text.
- **No sender is stored** with a note. The record of who wrote to whom is
  deleted when writing closes.
- **Nothing opens early.** The database refuses reads before reveal day.
- **No tracking.** No analytics, ads, third-party scripts or IP logging.
- **Lose your passphrase and your notes are gone.** Nobody can reset it.

## What we cannot promise

- While writing is open, whoever runs the database can see who wrote to whom,
  not what. Someone watching it as notes arrive could match a note to its sender.
- Whoever runs the database could swap a classmate's key while writing is
  open. Compare the key code next to their name with the one they wrote down.
- Pinned notes are public to the whole class, and view-only to any student account not taking part. Your own words can give you away.

Full list: [PRIVACY.md](docs/PRIVACY.md).

## Check it yourself

| Read | Why |
| --- | --- |
| [AUDIT.md](docs/AUDIT.md) | Each claim, the code behind it and its test |
| [HOW-TO-VERIFY.md](docs/HOW-TO-VERIFY.md) | Checks you can run in minutes |
| [UNDERSTANDING.md](docs/UNDERSTANDING.md) | A tour of the code, in the order a note travels |

## Run it yourself

You need Node 24.

```
npm ci
npm test         # the migrations in an in-memory Postgres (PGlite)
npm run vendor   # copy libsodium and the font into web/vendor/
npm run dev      # practice site at http://127.0.0.1:3000; /dev moves the schedule
```

The practice site uses made-up students and an in-memory database, and never
contacts Supabase or Google. To try every screen:

1. Open `http://127.0.0.1:3000/dev`. Jump to a stage, then sign in as a
   student. Classmates, notes, board pages and feedback are already there.
2. The passphrase is `river lamp stone cloud`. Dummy Bilal has not signed up:
   use that account during signups.
3. Going back to signups or writing starts over with fresh students.

If port 3000 is taken: `npm run dev -- 3001`.

## Run one for your own group

The code is open under the MIT license: take it, change it and run it for your
own batch, club or college. You are then the one who runs it, so read
[PRIVACY.md](docs/PRIVACY.md) first and tell your people what you can see.

You need a free Supabase project (with `pg_cron` and Google sign-in) and GitHub
Pages. Change these:

| What | Where |
| --- | --- |
| Who can join: roll ranges and exceptions | `config/`, then `node supabase/config-sql.js` |
| College email domain and roll number pattern | `supabase/migrations/0002_access.sql`, `0003_join_and_keys.sql`, `web/api.js` |
| Dates | `supabase/migrations/0001_tables.sql`, `web/landing.js`, `.github/workflows/keys.yml` |
| Your Supabase project | `web/config.js`, and the security policy line in `web/index.html` |
| Names, links and contacts | `web/` (including `thanks.js`), this file, `.github/workflows/keys.yml` |

Delete `keys.json` if the copy has one, apply the migrations in order to the new
project, and run `npm test`.

## Help

Contact the Organizer Team on Instagram:
[@unsaid.notesnu](https://www.instagram.com/unsaid.notesnu/). A message there shows the team your
account. Or [report a problem or idea](../../issues/new/choose) on GitHub, which
is public. Either way, never send your roll number, email, passphrase or a note.
Pull requests are not accepted during this
run, so that what you audit is what runs. For security issues see
[SECURITY.md](SECURITY.md).

MIT license. Run by the Organizer Team, who stay unnamed on purpose.
