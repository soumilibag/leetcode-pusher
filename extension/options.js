import { ask } from './lib/ask.js';

const $ = (id) => document.getElementById(id);

function say(text, isError = false) {
  $('message').textContent = text;
  $('message').className = isError ? 'error' : 'muted';
}

function render({ connected, prefs }) {
  $('connected').hidden = !connected;
  $('disconnect').hidden = !connected;
  $('connect').textContent = connected ? 'Update connection' : 'Connect';
  $('token').placeholder = connected ? 'Saved. Paste a new one to replace it.' : 'github_pat_...';
  if (connected) {
    const name = `${connected.owner}/${connected.repo}`;
    $('repo-link').textContent = name;
    $('repo-link').href = `https://github.com/${name}`;
    $('visibility').textContent = connected.isPrivate ? '(private)' : '(public)';
    $('repo').value = name;
  }
  for (const box of document.querySelectorAll('[data-pref]')) box.checked = prefs[box.dataset.pref];
}

$('create').addEventListener('change', () => { $('private-row').hidden = !$('create').checked; });

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('connect').disabled = true;
  say('Checking the token and repo...');
  try {
    render(await ask('connect', {
      token: $('token').value.trim(),
      repoInput: $('repo').value,
      createIfMissing: $('create').checked,
      isPrivate: $('private').checked,
    }));
    $('token').value = '';
    say('Connected. Refresh any open LeetCode tabs, then submit a solution.');
  } catch (error) {
    say(error.missing ? `${error.message} Create it in step 1 and make sure the token includes it.` : error.message, true);
  } finally {
    $('connect').disabled = false;
  }
});

$('disconnect').addEventListener('click', async () => {
  render(await ask('disconnect'));
  say('Disconnected. The token was removed from this browser. You can also delete it on GitHub.');
});

for (const box of document.querySelectorAll('[data-pref]')) {
  box.addEventListener('change', () => ask('setPrefs', { prefs: { [box.dataset.pref]: box.checked } }));
}

render(await ask('status'));
