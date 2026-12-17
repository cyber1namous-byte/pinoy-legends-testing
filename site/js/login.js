/* Login portal behaviour (UI only).
   Discord is a plain link to the existing /auth/login route and is never intercepted here.
   Google (Phase 1) is live: it hands over to the Worker route /auth/google/login (worker/google_login.js).
   Facebook works the same way through /auth/facebook/login (worker/facebook_login.js). */
const PROVIDERS = {
  google:   { name: 'Google',   phase: 'Phase 1', start: () => location.assign('/auth/google/login') },
  facebook: { name: 'Facebook', phase: 'Phase 2', start: () => location.assign('/auth/facebook/login') }
};

const status = document.getElementById('login-status');

function show(message) {
  if (!status) return;
  const note = document.createElement('p');
  note.className = 'login-note';
  note.textContent = message;
  status.replaceChildren(note);
}

document.addEventListener('click', e => {
  const button = e.target.closest('[data-provider]');
  const provider = button && PROVIDERS[button.dataset.provider];
  if (!provider) return; // Discord (and anything unknown) behaves as a normal link
  e.preventDefault();
  if (typeof provider.start === 'function') { provider.start(); return; }
  show(`${provider.name} login is coming soon (${provider.phase}). Please use Discord for now.`);
});

/* Friendly feedback when Google or Facebook sign-in was cancelled or failed (the Worker redirects here with ?auth_error=code). */
const AUTH_ERRORS = {
  google_unavailable: 'Google login is not available right now. Please use Discord for now.',
  google_cancelled: 'Google sign-in was cancelled. You can try again whenever you like.',
  google_state: 'The Google sign-in expired or could not be verified. Please start again.',
  google_failed: 'Google could not complete the sign-in. Please try again.',
  google_session: 'Please log in first, then try again.',
  facebook_unavailable: 'Facebook login is not available right now. Please use Discord for now.',
  facebook_cancelled: 'Facebook sign-in was cancelled. You can try again whenever you like.',
  facebook_state: 'The Facebook sign-in expired or could not be verified. Please start again.',
  facebook_failed: 'Facebook could not complete the sign-in. Please try again.',
  facebook_session: 'Please log in first, then try again.',
  rate_limited: 'Too many attempts. Please wait a little and try again.'
};
const params = new URLSearchParams(location.search);
if (params.has('auth_error')) {
  show(AUTH_ERRORS[params.get('auth_error')] || 'Sign-in could not be completed. Please try again.');
  history.replaceState(null, '', location.pathname);
}
