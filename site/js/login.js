/* Login portal behaviour (UI only).
   Discord is a plain link to the existing /auth/login route and is never intercepted here.
   Google and Facebook are placeholders until their OAuth2 flows exist:
     Phase 1: create google_login.js, import its start function here and set PROVIDERS.google.start
     Phase 2: create facebook_login.js, import its start function here and set PROVIDERS.facebook.start
   While `start` is null, clicking shows a restrained status message and nothing else happens. */
const PROVIDERS = {
  google:   { name: 'Google',   phase: 'Phase 1', start: null },
  facebook: { name: 'Facebook', phase: 'Phase 2', start: null }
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
