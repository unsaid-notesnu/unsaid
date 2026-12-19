// The only thing this site keeps on the device about you (theme.js keeps the word
// "dark", nothing more): your own PUBLIC key and the
// member ID the database gave you, so that you can be warned if the database
// ever shows a different one. Never store a passphrase or private key here or
// anywhere else.
//
// Both are filed under your sign-in (auth) ID, not under the member ID the
// database reports, so a database that swapped your member ID could not also
// dodge the check. The member ID is kept too because keys.json is looked up
// by it: remapping it to someone else's entry would otherwise go unnoticed.
const slot = (userId) => `public-key:${userId}`;

export function rememberKey(userId, publicKey, memberId) {
  localStorage.setItem(slot(userId), JSON.stringify({ publicKey, memberId }));
}

// { publicKey, memberId }, or null.
export const remembered = (userId) => JSON.parse(localStorage.getItem(slot(userId)));

// True if this device remembers a different key or member ID. The first time,
// it just remembers what it is shown.
export function keyChanged(userId, publicKey, memberId) {
  const seen = remembered(userId);
  if (!seen) {
    rememberKey(userId, publicKey, memberId);
    return false;
  }
  return seen.publicKey !== publicKey || seen.memberId !== memberId;
}
