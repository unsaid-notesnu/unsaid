// Everything you change to run your own copy is here, plus the class list in
// config/. All of it is public. Access is controlled by the database rules.
// After editing, run `node supabase/config-sql.js` and run what it prints in
// your database.
export const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co'; // also in index.html
export const SUPABASE_KEY = 'YOUR-PUBLISHABLE-KEY';
export const REPO_URL = 'https://github.com/YOUR-NAME/YOUR-REPO';

// Only Google Workspace accounts on this domain, whose address is a roll
// number of this shape (a regular expression, lowercase), can sign in.
export const EMAIL_DOMAIN = 'example.edu';
export const ROLL_PATTERN = '[0-9]{2}[a-z]{3}[0-9]{3}';

// The stages, in order. Example dates: set your own. Write them with your
// time zone's offset, and name the zone in TIME_ZONE.
export const TIME_ZONE = 'IST';
export const SCHEDULE = [
  ['Signups open', '2030-01-01T10:00+05:30'],
  ['Writing opens', '2030-01-10T12:00+05:30'], // signups close, keys freeze
  ['Writing closes', '2030-01-12T09:00+05:30'], // the sent list is deleted
  ['Notes unlock', '2030-01-12T12:00+05:30'],
  ['The board goes live', '2030-01-14T12:00+05:30'],
  ['Everything is deleted', '2030-01-30T00:00+05:30'],
];

// Sent only if a member presses "Report a problem", so a report says which
// version of the site it came from. Change it when the site changes.
export const BUILD = '1';
