import { commitFiles, connect } from './lib/github.js';
import { getRemarks, langInfo, pickCommunity, problemDir, problemPage, setRemarks, updateIndex } from './lib/format.js';

const DEFAULT_PREFS = { autoPush: true, includeStatement: true, includeCommunity: true };

// Content scripts can read storage by default. Keep the GitHub token out of web page processes.
const locked = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function load() {
  await locked;
  const { config = null, prefs, pending = {} } = await chrome.storage.local.get(['config', 'prefs', 'pending']);
  return { config, prefs: { ...DEFAULT_PREFS, ...prefs }, pending };
}

async function setPending(id, payload) {
  const { pending } = await load();
  if (payload) pending[id] = payload;
  else delete pending[id];
  await chrome.storage.local.set({ pending });
  await showBadge(pending);
}

async function showBadge(pending) {
  const count = Object.keys(pending).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#c2410c' });
  await chrome.action.setBadgeText({ text: count ? String(count) : '' });
}

async function requireConfig() {
  const { config } = await load();
  if (!config) throw Object.assign(new Error('Connect your GitHub repo in settings first.'), { needsSetup: true });
  return config;
}

// One write at a time. If the worker restarts, commitFiles still detects a moved branch and retries.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

const repoUrl = (config, path) => `https://github.com/${config.owner}/${config.repo}/blob/${config.branch}/${path}`;

async function push(data) {
  // Saved first, so a failed push (offline, expired token, not set up yet) can be retried from the popup.
  await setPending(data.submission.id, data);
  const config = await requireConfig();
  const { prefs } = await load();
  const { problem, submission } = data;
  const page = `${problemDir(problem)}/README.md`;
  const community = prefs.includeCommunity ? pickCommunity(data.articles, submission.lang) : null;

  const { remarks } = await commitFiles(config, async (read) => {
    const [oldPage, index] = await Promise.all([read(page), read('README.md')]);
    const remarks = getRemarks(oldPage) || submission.notes || '';
    return {
      remarks,
      message: `${oldPage === null ? 'Add' : 'Update'} ${problem.number}. ${problem.title} (${submission.langLabel})`,
      files: {
        [page]: problemPage(data, { community, remarks, includeStatement: prefs.includeStatement }),
        [`${problemDir(problem)}/solution.${langInfo(submission.lang).ext}`]: `${submission.code.trimEnd()}\n`,
        'README.md': updateIndex(index, data),
      },
    };
  });
  await setPending(submission.id, null);
  return { url: repoUrl(config, page), remarks };
}

async function saveRemarks({ problem, remarks }) {
  const config = await requireConfig();
  const page = `${problemDir(problem)}/README.md`;
  await commitFiles(config, async (read) => {
    const current = await read(page);
    if (current === null) throw new Error('The solution is not in the repo yet. Push it first.');
    return { message: `Add remarks to ${problem.number}. ${problem.title}`, files: { [page]: setRemarks(current, remarks) } };
  });
  return { url: repoUrl(config, page) };
}

async function status() {
  const { config, prefs, pending } = await load();
  return {
    prefs,
    connected: config && { owner: config.owner, repo: config.repo, isPrivate: config.isPrivate },
    pending: Object.values(pending).map((data) => ({ id: data.submission.id, title: `${data.problem.number}. ${data.problem.title}` })),
  };
}

const extensionHandlers = {
  status,
  async connect(message) {
    // An empty token field means "keep the saved one".
    const token = message.token || (await load()).config?.token;
    if (!token) throw new Error('Paste your GitHub token first.');
    const config = await connect({ ...message, token });
    await chrome.storage.local.set({ config });
    return status();
  },
  async disconnect() {
    await chrome.storage.local.remove('config');
    return status();
  },
  async setPrefs({ prefs }) {
    await chrome.storage.local.set({ prefs: { ...(await load()).prefs, ...prefs } });
    return status();
  },
  async retry({ id }) {
    const data = (await load()).pending[id];
    if (!data) throw new Error('That submission is no longer waiting.');
    return enqueue(() => push(data));
  },
  async discard({ id }) {
    await enqueue(() => setPending(id, null));
    return status();
  },
};

// The only things a LeetCode tab may ask for. It can never read or change the GitHub connection.
const pageHandlers = {
  prefs: async () => (await load()).prefs,
  push: ({ data }) => enqueue(() => push(data)),
  remarks: (message) => enqueue(() => saveRemarks(message)),
  openSettings: () => chrome.runtime.openOptionsPage(),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const fromExtension = sender.url?.startsWith(chrome.runtime.getURL(''));
  const handler = (fromExtension ? extensionHandlers : pageHandlers)[message.type];
  if (!handler) return false;
  (async () => {
    try {
      sendResponse({ ok: true, value: await handler(message) });
    } catch (error) {
      sendResponse({ ok: false, error: error.message, needsSetup: !!error.needsSetup, missing: !!error.missing });
    }
  })();
  return true;
});

// LeetCode polls this URL after Submit. "Run" uses non-numeric ids (runcode_...), so it never matches.
const CHECK_URL = /\/submissions\/detail\/(\d+)\/(?:v\d+\/)?check\/?(?:\?|$)/;

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    const id = details.url.match(CHECK_URL)?.[1];
    if (!id || details.tabId < 0) return;
    (async () => {
      try {
        await chrome.tabs.sendMessage(details.tabId, { type: 'submission', id });
      } catch { /* tab was open before the extension was installed; it needs a refresh */ }
    })();
  },
  { urls: ['https://leetcode.com/submissions/detail/*'] },
);

// Chrome clears the badge on restart, but unpushed submissions are still waiting.
chrome.runtime.onStartup.addListener(async () => showBadge((await load()).pending));

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
