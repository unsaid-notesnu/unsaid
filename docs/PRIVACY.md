# Privacy

**In short:** only the recipient can read a note, and no sender is stored. The Organizer Team runs the database and could do the things listed under "What the Organizer Team can do". Comparing key codes and checking the code ([HOW-TO-VERIFY.md](HOW-TO-VERIFY.md)) catch most of them.

## What is stored, and who can read it

A roll number plus your college's domain is an email address, so people in your group who signed up can work out your email. That is a deliberate choice.

| What | In the site | In the database |
| --- | --- | --- |
| Your name | People in your group who joined, and everyone who can see the board if you publish a page | The Organizer Team |
| That you have joined | By name: every member (signing in is enough; keys are not needed). Anyone else, even without signing in, sees only a rounded-down total (a multiple of 10, so 13 joined shows "10+" and under 10 shows nothing). Once `keys.json` is published, anyone can count its entries | The Organizer Team |
| Email | Nobody | The Organizer Team |
| Roll number | People in your group who joined (the writing list shows it) | The Organizer Team |
| Your public key and key code | People in your group who joined, then everyone once `keys.json` is published (by random ID, no name) | The Organizer Team |
| The day you joined | Nobody | The Organizer Team |
| Your locked private key | You | The Organizer Team |
| A note | Its recipient, after notes unlock | Ciphertext only |
| Who you have written to (until writing closes) | You | The Organizer Team |
| How many notes you wrote (until writing closes) | Nobody else (there are no badges) | The Organizer Team, exactly |
| Your page: photo and quote (the "show my page on the board" box is ticked by default, but nothing is uploaded until you press Save) | Your group only: every member, and anyone on the class list who did not join (view only), once the board is live, if you publish it | The Organizer Team |
| Notes you pin | Your group only, as for your page, once the board is live, if you publish | The Organizer Team, as readable text |
| Reports (max 20 on the board and 20 on feedback per member) | Nobody (an item is hidden after three) | The Organizer Team, including who reported |
| Feedback you leave (30 words, optional) | Every member, with no name and no time | The Organizer Team, with no name and no time, and separately that you have sent one |
| A problem report you send (300 characters, optional, only when you click Report a problem; max 5 per member) | Nobody | The Organizer Team: only the text you typed, the screen you were on and the site build. No author, no time. Separately, how many you have sent. |
| A note's length (coarse) | Nobody | A database admin can see one of three padding sizes (512, 1024 or 2048 bytes) per note: a coarse length bucket, not who sent it |

Your passphrase and unlocked private key are never uploaded. The site keeps these things on your device: your public key and member ID (`localStorage`, to warn you if either changes), your sign-in and refresh tokens (`sessionStorage`, this tab only), and the word "dark" if you switched to dark mode (`localStorage`, removed when you switch back).

The passphrase can still leave your device by routes the site does not control: clipboard sync may copy it after "Copy", and a browser may offer to save it as a password. Decline.

You can delete your account until notes unlock. That removes your name, keys and every note addressed to you. Notes you already sent stay with the people you wrote to.

Within a few minutes of `shutdown_at`, a scheduled job deletes the database data and tries to delete Supabase's sign-in audit log (only if permissions allow). Supabase's own logs and backups are outside that job. `keys.json` (random IDs and public keys) stays in the code history. Anything downloaded or copied stays with whoever has it.

## People outside the class list

Before every request, the database checks that the sign-in is a verified college account whose roll number is on the class list and refuses anyone else, whatever they ask for (`supabase/migrations/0002_access.sql`). The rules on each table are a second layer behind it. Without signing in, only the dates, the database's clock, the rounded total of people who have joined and the published public keys (random IDs, no names) can be read. A refused Google account still leaves its name and email in Supabase's sign-in records until shutdown.

The gate cannot stop someone in the group from sharing what they can see, such as a screenshot of the board, or the picture of your own page that you can download. A copy saved or posted elsewhere is not deleted at shutdown. The code is public, including the roll number ranges if you commit them in `config/divisions.json`.

## What the Organizer Team can do

The Organizer Team runs the database and publishes the site. The site has no admin screen and gives the Organizer Team's account nothing extra. With database and code access, the Organizer Team can:

- read everything in the database column above, and count the notes waiting for each person;
- try guessing passphrases against locked keys (four random words make this very slow; a phrase you made up may be much weaker);
- change, add or delete any row, including the schedule and reported items;
- swap a classmate's key while writing is open, read the notes sealed to it, then seal them again to the real key before reveal (caught by comparing key codes, below);
- change the site's code to capture your passphrase or note before it is sealed ([HOW-TO-VERIFY.md](HOW-TO-VERIFY.md) shows how to check).

## Limits on anonymity

- While writing is open, whoever runs the database can see who has written to whom.
- Someone who watches the database as notes are sent, or compares copies taken between sends, can match a note to its sender.
- A note waiting in the queue is stamped with the latest send. When only a few notes are waiting, as at the very start, that narrows its sender a lot.
- The database's internal logs and backups may keep the order of writes.
- Supabase keeps its own records of sign-ins and requests, including IP addresses and times. GitHub, which hosts the pages, keeps its own too.
- The fewer people sign up, the fewer people could have written each note, and members can see who signed up. With 10 members, each note has 9 possible senders.
- Feedback and problem reports have the same weakness: when there are only a few, someone watching the database or the list as they arrive could match one to its writer.
- What you write can identify you.
- Signatures and pinned text are not checked: a determined person could fake either.
- Whoever runs the database could swap a classmate's key while writing is open and read the notes sealed to it. Comparing the key code next to their name with the code they wrote down at signup catches this.
