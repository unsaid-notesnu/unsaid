# How to verify

**In short:** (1) check the site serves the code in this repo, (2) run the tests,
(3) watch the network tab, (4) compare key codes with classmates.

These checks cover only the static files of the site: that the pages you
receive match the code in this repository. They cannot check the database's
live functions and rules. You can read those in `supabase/`, but you have to
trust that the database runs them.
You need git, Node 24, curl and a Unix-style shell (Git Bash works).

## 1. The published files match the code

```sh
git clone -c core.autocrlf=false https://github.com/unsaid-notesnu/unsaid
cd unsaid
npm ci
npm run vendor
if [ -f keys.json ]; then cp keys.json web/; fi

SITE=https://unsaid-notesnu.github.io/unsaid   # no slash at the end
curl -s "$SITE/hashes.txt" > published.txt

# The repository produces the listed files:
(cd web && sha256sum -c ../published.txt)

# The site serves the listed files:
while read -r sum file; do
  got=$(curl -s "$SITE/${file#./}" | sha256sum | cut -d' ' -f1)
  [ "$got" = "${sum}" ] || echo "DIFFERENT: $file"
done < published.txt
```

Every line of the first check should say `OK`, and the second should print
nothing. This checks what the server gave you at that moment; it could give
someone else something different.

## 2. The code does what it says

[AUDIT.md](AUDIT.md) lists each claim with the line that makes it true.
`npm test` runs the tests for them.

## 3. In your browser

Open the developer tools, then the Network tab, and use the site. Requests go
only to the site itself and to Supabase. When you send a note, the request
holds a recipient ID and unreadable `ciphertext`. It also carries your sign-in
token, so the server sees who sent which ciphertext at that moment.

## 4. Your key

Your key code should never change unless you make a new passphrase. The keys
that notes are sealed to are in `keys.json`, committed when writing opens.

- Compare key codes in person. Write down your own code at signup. Ask a
  classmate to read the code they wrote down at signup, and compare it with
  the code next to their name on your writing screen.
- Run `git log -p keys.json`. It should show exactly one commit, the one that
  adds the file.
