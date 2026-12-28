// Minimal GitHub REST client. The caller always supplies the token; nothing is stored here.

const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function explain(status, detail) {
  if (status === 401) return 'GitHub rejected the token. It may be expired or revoked. Add a new one in settings.';
  if (status === 403 && /rate limit/i.test(detail)) return 'GitHub rate limit reached. Try again in a few minutes.';
  if (status === 403) return 'The token is not allowed to do this. It needs "Contents: Read and write" on the repo.';
  if (status === 404) return 'Repo not found, or the token has no access to it.';
  return `GitHub error ${status}: ${detail || 'unknown error'}`;
}

export async function api(token, method, path, body, accept = 'application/vnd.github+json') {
  let response;
  try {
    response = await fetch(API + path, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      headers: { Accept: accept, Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new GitHubError(0, 'Could not reach GitHub. Check your connection and try again.');
  }
  const text = await response.text();
  if (!response.ok) {
    let detail = '';
    try {
      detail = JSON.parse(text).message;
    } catch { /* not JSON */ }
    throw new GitHubError(response.status, explain(response.status, detail));
  }
  return accept.includes('raw') ? text : text && JSON.parse(text);
}

const repoPath = ({ owner, repo }) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

async function readFile(config, path, ref) {
  try {
    return await api(config.token, 'GET', `${repoPath(config)}/contents/${path}?ref=${ref}`, undefined, 'application/vnd.github.raw+json');
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Commits several files at once. `build(read)` gets a reader for the current repo state and returns
 * { files: { path: content }, message, ...anything }. It is called again if the branch moved meanwhile.
 */
export async function commitFiles(config, build) {
  const base = repoPath(config);
  const branch = config.branch.split('/').map(encodeURIComponent).join('/');
  for (let attempt = 1; ; attempt++) {
    try {
      const ref = await api(config.token, 'GET', `${base}/git/ref/heads/${branch}`);
      const parent = ref.object.sha;
      const commit = await api(config.token, 'GET', `${base}/git/commits/${parent}`);
      const result = await build((path) => readFile(config, path, parent));
      const tree = await api(config.token, 'POST', `${base}/git/trees`, {
        base_tree: commit.tree.sha,
        tree: Object.entries(result.files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
      });
      if (tree.sha !== commit.tree.sha) {
        const next = await api(config.token, 'POST', `${base}/git/commits`, { message: result.message, tree: tree.sha, parents: [parent] });
        await api(config.token, 'PATCH', `${base}/git/refs/heads/${branch}`, { sha: next.sha });
      }
      return result;
    } catch (error) {
      // 409/422: someone else pushed in between. Start over from the new head.
      if (![409, 422].includes(error.status) || attempt === 4) throw error;
      await sleep(400 * attempt);
    }
  }
}

/** Checks the token and repo, and proves write access. Returns the config to save. */
export async function connect({ token, repoInput, createIfMissing, isPrivate }) {
  const user = await api(token, 'GET', '/user');
  const cleaned = repoInput.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, '');
  const [owner, repo] = cleaned.includes('/') ? cleaned.split('/') : [user.login, cleaned];
  if (!/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(repo ?? '')) {
    throw new Error('Use a repo name like my-leetcode-solutions (letters, numbers, dashes, dots), or owner/repo.');
  }
  const config = { token, owner, repo };
  let info;
  try {
    info = await api(token, 'GET', repoPath(config));
  } catch (error) {
    if (error.status !== 404) throw error;
    if (!createIfMissing || owner.toLowerCase() !== user.login.toLowerCase()) {
      throw Object.assign(new Error(`${owner}/${repo} does not exist, or this token has no access to it.`), { missing: true });
    }
    try {
      info = await api(token, 'POST', '/user/repos', {
        name: repo,
        private: isPrivate,
        auto_init: true,
        description: 'My LeetCode solutions, pushed automatically',
      });
    } catch (createError) {
      if (![403, 404, 422].includes(createError.status)) throw createError;
      throw new Error('This token cannot create the repo, or the repo exists but the token has no access to it. Create it with the link in step 1, then make sure the token includes it.');
    }
  }
  config.branch = info.default_branch;
  config.isPrivate = info.private;
  // An unreferenced blob changes nothing in the repo, but fails if the token is read-only.
  try {
    await api(token, 'POST', `${repoPath(config)}/git/blobs`, { content: 'access check', encoding: 'utf-8' });
  } catch (error) {
    if (error.status !== 409) throw error;
    // 409 means the repo has no commits yet. Give it a first one.
    await api(token, 'PUT', `${repoPath(config)}/contents/README.md`, { message: 'Initial commit', content: btoa('# My LeetCode Solutions\n') });
  }
  return config;
}
