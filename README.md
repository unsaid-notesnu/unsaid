# Unsaid Notes

Anonymous, end-to-end encrypted notes between classmates, opened by everyone at
the same moment. Plain JavaScript and SQL, free to host, MIT licensed. Copy it
and run it for your own batch, club or college.

Everyone who signs up is on one list and can write one note to each of the
others. Later each person can pin a few notes to a page, and the pages make a
class board.

## Preview

Every name, note and number in these pictures is made up.

| Read your notes | The class board |
| --- | --- |
| ![A note on screen](web/demo/note.jpg) | ![The board: pictures, names, quotes and pinned notes](web/demo/board.jpg) |
| **One person's page** | **Feedback** |
| ![A page with a picture, a quote and three pinned notes](web/demo/page.jpg) | ![A feedback box above short anonymous messages](web/demo/totals.jpg) |
| **Write a note** | |
| ![A list of classmates beside a note being written](web/demo/write.jpg) | |

## How it works

![Architecture: screens, crypto vault, database, jobs](docs/architecture.svg)

Source: `docs/architecture.drawio` (open in draw.io). Regenerate the image with `node tools/drawio-to-svg.js`.

You choose the dates. The stages are:

1. **Sign up** with a college Google account and save a 4-word passphrase.
2. **Write.** Signups close. One final note per classmate.
3. **Writing closes.** The record of who wrote to whom is deleted.
4. **Read** your notes, and pin up to 5 to your page with a photo and quote.
5. **Board** goes live: everyone's pages, and feedback.
6. **Everything is deleted.**

## What it protects

- **Only the recipient can read a note.** It is locked in the browser. The
  server and whoever runs it see scrambled text.
- **No sender is stored** with a note.
- **Nothing opens early.** The database refuses reads before reveal day.
- **No tracking.** No analytics, ads, third-party scripts or IP logging.

It does not protect everything: whoever runs the database can see who wrote to
whom while writing is open, and could swap someone's key. Read
[PRIVACY.md](docs/PRIVACY.md) before you run it, and tell your people what you
can see.

## Try it on your computer

You need Node 24.

```
npm ci
npm test         # the migrations in an in-memory Postgres (PGlite)
npm run vendor   # copy libsodium and the font into web/vendor/
npm run dev      # practice site at http://127.0.0.1:3000; /dev moves the stages
```

The practice site uses made-up students and an in-memory database, and never
contacts Supabase or Google. Open `http://127.0.0.1:3000/dev`, jump to a stage,
then sign in as a student. The passphrase is `river lamp stone cloud`. If port
3000 is taken: `npm run dev -- 3001`.

## Run one for your own group

Follow **[RUN-A-CAMPAIGN.md](docs/RUN-A-CAMPAIGN.md)**: every step from copying
the code to shutting it down. You need a free Supabase project, a Google OAuth
client, GitHub Pages and a Google Workspace domain whose email addresses are
roll or ID numbers. The settings are in `web/config.js` and `config/`.

## Check the code

| Read | Why |
| --- | --- |
| [AUDIT.md](docs/AUDIT.md) | Each claim, the code behind it and its test |
| [HOW-TO-VERIFY.md](docs/HOW-TO-VERIFY.md) | Checks you can run in minutes |
| [UNDERSTANDING.md](docs/UNDERSTANDING.md) | A tour of the code, in the order a note travels |

MIT license.
