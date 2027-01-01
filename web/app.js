import { signIn, readRedirect, request, loadMember, forgetTokens } from './api.js';
import { showMember } from './member.js';
import { startNav } from './nav.js';
import { addLockedTabs, SCREENS } from './locked.js';
import { showGuest } from './guest.js';
import { addReportButton } from './report.js';

const status = document.querySelector('#status');
const reportLink = document.querySelector('#report-link');
const signInButton = document.querySelector('#sign-in');
const signOut = document.querySelector('#sign-out');
const landing = document.querySelector('#landing');
const hero = document.querySelector('#hero');

startNav(); // reads `#home` from the address, so it must run before that is cleared

// The token lasts for this tab only.
const redirect = readRedirect(location.hash);
if (location.hash) history.replaceState(null, '', location.pathname);
if (redirect.token) sessionStorage.setItem('token', redirect.token);
if (redirect.refreshToken) sessionStorage.setItem('refresh_token', redirect.refreshToken);
const token = sessionStorage.getItem('token');

// Home is for everyone. Members open on their own screen (nav.js picks it
// once it is drawn) and have no use for the sign-in button.
function show(signedIn) {
  hero.hidden = signedIn;
  if (!signedIn) landing.hidden = false;
  signInButton.hidden = signedIn;
  signOut.hidden = !signedIn;
}

function showSignedOut(message = '') {
  forgetTokens();
  status.textContent = message;
  reportLink.hidden = !message; // a sign-in error says where to report it
  show(false);
  // Every screen has a tab so visitors can see what is coming; each says
  // that an account is needed. The signed-in area has nothing else to show.
  document.getElementById('stage').hidden = true;
  addLockedTabs(SCREENS, false);
}

signInButton.addEventListener('click', signIn);
document.querySelector('#sign-in-hero').addEventListener('click', signIn);

signOut.addEventListener('click', async () => {
  await request(token, 'auth/v1/logout', {}).catch(() => {});
  forgetTokens();
  window.onbeforeunload = null;
  history.replaceState(null, ''); // start again at Home
  location.reload(); // also forgets anything typed on this page
});

if (!token) {
  showSignedOut(redirect.error ?? '');
} else {
  landing.hidden = true;
  status.textContent = 'Signing in…';
  try {
    const member = await loadMember(token);
    document.querySelector('#welcome').textContent = member.display_name;
    show(true);
    status.textContent = '';
    // Signed in, say that this one is public: members also have a private button.
    document.querySelector('#landing .foot a[href$="/issues/new/choose"]').textContent = 'Report on GitHub (public)';
    if (!member.guest) addReportButton(token); // visitors cannot report
    await (member.guest ? showGuest(token) : showMember(token, member.id))
      .catch((error) => { status.textContent = error.message; });
  } catch (error) {
    showSignedOut(error.message);
  }
}
