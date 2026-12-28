import { ask } from './lib/ask.js';

const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

function say(text, isError = false) {
  $('message').hidden = !text;
  $('message').textContent = text;
  $('message').className = isError ? 'error' : 'muted';
}

function pendingItem({ id, title }) {
  const item = document.createElement('li');
  const name = Object.assign(document.createElement('p'), { textContent: title });
  const retry = Object.assign(document.createElement('button'), { textContent: 'Push now' });
  const discard = Object.assign(document.createElement('button'), { textContent: 'Remove' });
  const row = Object.assign(document.createElement('div'), { className: 'row' });
  const act = async (type) => {
    retry.disabled = discard.disabled = true;
    say(type === 'retry' ? 'Pushing...' : '');
    try {
      await ask(type, { id });
      say(type === 'retry' ? `Pushed ${title}.` : '');
    } catch (error) {
      say(error.message, true);
    }
    render(await ask('status'));
  };
  retry.addEventListener('click', () => act('retry'));
  discard.addEventListener('click', () => act('discard'));
  row.append(retry, discard);
  item.append(name, row);
  return item;
}

function render({ connected, prefs, pending }) {
  $('summary').textContent = connected ? `Pushing to ${connected.owner}/${connected.repo}` : 'Not connected to GitHub yet. Open settings to connect.';
  $('settings').className = connected ? '' : 'primary';
  $('auto-row').hidden = !connected;
  $('auto').checked = prefs.autoPush;
  $('push').hidden = !connected || !/^https:\/\/leetcode\.com\/problems\//.test(tab?.url ?? '');
  $('waiting').hidden = !pending.length;
  $('pending').replaceChildren(...pending.map(pendingItem));
}

$('auto').addEventListener('change', () => ask('setPrefs', { prefs: { autoPush: $('auto').checked } }));
$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('push').addEventListener('click', async () => {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'pushCurrent' });
    window.close();
  } catch {
    say('Refresh the LeetCode tab, then try again.', true);
  }
});

render(await ask('status'));
