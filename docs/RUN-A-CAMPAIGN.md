# Run your own campaign

Every step from a fresh copy to shutting it down. Setting up takes an evening.
Use a **new** Supabase project for each campaign.

## What you need

- A college or company **Google Workspace** domain (personal `gmail.com`
  accounts cannot be used), where each email address is a roll or ID number,
  such as `00aaa001@example.edu`.
- Free accounts on GitHub, Supabase and Google Cloud.
- git and Node 24 on your computer.

You will be the person who runs the database. Read [PRIVACY.md](PRIVACY.md)
first: it lists what you will be able to see.

Menu names in Supabase, Google Cloud and GitHub change now and then.

## 1. Copy the code

1. On GitHub, create your own repository from this one (fork it, or download it
   and push it to a new repository). GitHub Pages on a free account needs the
   repository to be public.
2. Clone your copy, then:

   ```
   npm ci
   npm test
   ```

Your site will be at `https://YOUR-NAME.github.io/YOUR-REPO/`.

## 2. Create the Supabase project

1. At supabase.com, create a project. Choose a region near your people.
2. **Database → Extensions**: turn on `pg_cron` (version 1.5 or later).
3. Note two values from the project settings: the **Project URL**
   (`https://xxxx.supabase.co`) and the **publishable** key. Both are public.
   Never put the secret or `service_role` key in the code.

## 3. Set up Google sign-in

1. At console.cloud.google.com, create a project.
2. Set up the **OAuth consent screen** (Google Auth Platform): app name and
   support email. People see the support email, so use one you are happy to
   share. Only the basic `email` and `profile` scopes are needed. Publish the
   app, or only listed test users can sign in.
3. Create an **OAuth client ID** of type *Web application*. Under *Authorised
   redirect URIs* add `https://xxxx.supabase.co/auth/v1/callback`.
4. In Supabase, **Authentication → Sign In / Providers → Google**: turn it on
   and paste the client ID and client secret. Turn the other providers off.
5. In Supabase, **Authentication → URL Configuration**: set the Site URL and add
   a redirect URL, both `https://YOUR-NAME.github.io/YOUR-REPO/` (keep the last
   slash).

## 4. Fill in your values

1. `web/config.js`:
   - `SUPABASE_URL`, `SUPABASE_KEY`: from step 2.
   - `REPO_URL`: your repository, so "Read the code" shows the code you run.
   - `EMAIL_DOMAIN`: your Workspace domain, lowercase.
   - `ROLL_PATTERN`: the shape of the part before `@`, as a lowercase regular
     expression.
   - `TIME_ZONE` and `SCHEDULE`: your dates, see step 5.
2. `web/index.html`: in the `Content-Security-Policy` line near the top, replace
   `https://YOUR-PROJECT.supabase.co` with your Project URL.
3. `config/divisions.json`: the ranges of numbers that may join, for example
   `{ "id": "A", "rollFrom": "00AAA001", "rollTo": "00AAA080" }`. Numbers are
   compared as text, so they need the same length. With several divisions, each
   sees and writes only to its own, and all share the board.
4. `config/exceptions.json`: anyone allowed in whose number is outside those
   ranges: `{ "roll": "00AAB007", "division": "A" }`.

Never commit a list of names or emails.

## 5. Choose the dates

Write each as `2031-03-05T12:00+05:30`, ending in your offset from UTC. They
must be in this order.

| Stage | What happens | Allow |
| --- | --- | --- |
| Signups open | People join and save a passphrase | a week or more |
| Writing opens | **Signups close for good**, keys freeze | 2 to 3 days |
| Writing closes | The record of who wrote to whom is deleted | a few hours before reveal |
| Notes unlock | Everyone reads at once, builds their page | 1 to 3 days |
| The board goes live | Pages and feedback | 1 to 2 weeks |
| Everything is deleted | All data goes | |

The more people sign up, the better each sender is hidden. Below about 10,
think again.

## 6. Set up the database

1. In Supabase's **SQL Editor**, run each file in `supabase/migrations/`, one at
   a time, in number order.
2. On your computer:

   ```
   node supabase/config-sql.js
   ```

   Copy what it prints into the SQL Editor and run it. This loads your dates,
   domain and class list.
3. Check the jobs are there:

   ```sql
   select jobname, schedule from cron.job;
   ```

Change a date or the class list later by editing the files and running step 2
again, then redeploying. It adds and updates divisions but never removes one:
delete a removed one from `public.divisions` yourself. Change nothing once
writing has opened.

## 7. Publish the site

1. Run `npm test` again. It fails if, for example, the address in `index.html`
   does not match `config.js`.
2. Commit and push.
3. On GitHub, **Settings → Pages → Source**: *GitHub Actions*.
4. **Actions**: enable workflows if asked, then **Deploy → Run workflow**.

Run **Deploy** again after any later change.

## 8. Check before you invite anyone

On the live site:

- A personal Google account is refused.
- A college account that is not on the class list is refused.
- A listed account can sign in once signups are open.

To rehearse the whole thing, use a second Supabase project with dates minutes
apart and a few friends. `npm run dev` shows every stage with made-up people
without any accounts.

## 9. Run it

| When | What you do |
| --- | --- |
| Signups | Share the link. Open the site now and then: a free Supabase project is paused after a week without requests. |
| As soon as writing opens | **Actions → Publish keys → Run workflow.** Nobody can send until this succeeds. Do not skip it. |
| While writing | Nothing. Please do not look at who wrote to whom. |
| Writing closes, reveal, board | Nothing. The database does it. |
| After the board opens | Reports hide items by themselves after three. Read problem reports in the `problem_reports` table. |

Check that `https://YOUR-NAME.github.io/YOUR-REPO/keys.json` loads after
running Publish keys. Never edit or delete `keys.json` during a campaign.

## 10. End it

1. Tell people to download their notes before the deletion date.
2. At that time a job deletes the data. Check with
   `select count(*) from public.users;` (it should be 0).
3. Delete the Supabase project (project settings → *Delete project*). This also
   removes its logs and scheduled jobs.
4. Delete the Google Cloud project, or at least the OAuth client.
5. On GitHub, **Settings → Pages**: unpublish the site.

For another round, start again with a new Supabase project and delete
`keys.json` first.
