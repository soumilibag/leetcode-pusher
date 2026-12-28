// Runs on leetcode.com. Waits for an accepted submission, collects its details with the user's own
// LeetCode session, and hands them to the background worker, which does the GitHub part.
(() => {
  const ACCEPTED = 10;
  const seen = new Set();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const slugFromPage = () => location.pathname.match(/^\/problems\/([\w-]+)/)?.[1];

  // --- LeetCode -------------------------------------------------------------------------------

  async function graphql(query, variables) {
    const csrf = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] ?? '';
    const response = await fetch('/graphql/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrftoken': csrf },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => null);
    if (!body?.data) throw new Error(`LeetCode did not return the data (${response.status}). Try again.`);
    return body.data;
  }

  async function waitForVerdict(id) {
    for (let i = 0; i < 60; i++) {
      const response = await fetch(`/submissions/detail/${id}/check/`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
      const result = response?.ok ? await response.json().catch(() => null) : null;
      if (result && !['PENDING', 'STARTED'].includes(result.state)) return result.status_code;
      await sleep(1500);
    }
    return null;
  }

  async function getSubmission(id) {
    // The verdict can arrive a moment before the details are queryable.
    for (let i = 0; i < 6; i++) {
      const { submissionDetails: s } = await graphql(
        `query($id: Int!) { submissionDetails(submissionId: $id) {
          code timestamp statusCode runtimeDisplay memoryDisplay runtimePercentile memoryPercentile notes
          lang { name verboseName } question { titleSlug } } }`,
        { id: Number(id) },
      );
      if (s?.code) {
        const solved = new Date(s.timestamp * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        return {
          slug: s.question.titleSlug,
          submission: {
            id: String(id),
            code: s.code,
            lang: s.lang.name,
            langLabel: s.lang.verboseName,
            runtime: s.runtimeDisplay ?? 'N/A',
            runtimeBeats: s.runtimePercentile,
            memory: s.memoryDisplay ?? 'N/A',
            memoryBeats: s.memoryPercentile,
            notes: s.notes ?? '',
            date: `${solved.getFullYear()}-${pad(solved.getMonth() + 1)}-${pad(solved.getDate())}`,
          },
        };
      }
      await sleep(1500);
    }
    throw new Error('LeetCode did not return your submission. Check that you are logged in, then retry.');
  }

  async function getProblem(slug) {
    const { question: q } = await graphql(
      'query($slug: String!) { question(titleSlug: $slug) { questionFrontendId title titleSlug difficulty content topicTags { name } } }',
      { slug },
    );
    return {
      number: q.questionFrontendId,
      title: q.title,
      slug: q.titleSlug,
      difficulty: q.difficulty,
      topics: q.topicTags.map((tag) => tag.name),
      statement: q.content ?? '',
    };
  }

  // Extra, so any failure here is swallowed: it must never block pushing the user's own solution.
  async function getArticles(slug, lang) {
    try {
      const list = async (tagSlugs) => {
        const data = await graphql(
          `query($slug: String!, $tagSlugs: [String!]) {
            ugcArticleSolutionArticles(questionSlug: $slug, skip: 0, first: 8, orderBy: MOST_VOTES, tagSlugs: $tagSlugs) {
              edges { node { title slug topicId canSee isLeetcode author { userName } reactions { count reactionType } } } } }`,
          { slug, tagSlugs },
        );
        return data.ugcArticleSolutionArticles.edges.map((edge) => edge.node).filter((node) => node.canSee && !node.isLeetcode);
      };
      let nodes = await list([lang]);
      if (!nodes.length) nodes = await list([]);
      const articles = await Promise.all(nodes.slice(0, 5).map(async (node) => {
        try {
          const data = await graphql(
            'query($id: ID) { ugcArticleSolutionArticle(topicId: $id) { content } }',
            { id: String(node.topicId) },
          );
          return {
            title: node.title,
            slug: node.slug,
            topicId: node.topicId,
            author: node.author?.userName ?? 'unknown',
            votes: node.reactions.find((r) => r.reactionType === 'UPVOTE')?.count ?? 0,
            content: data.ugcArticleSolutionArticle.content,
          };
        } catch {
          return null;
        }
      }));
      return articles.filter(Boolean);
    } catch {
      return [];
    }
  }

  async function collect(id) {
    const { slug, submission } = await getSubmission(id);
    const [problem, articles] = await Promise.all([getProblem(slug), getArticles(slug, submission.lang)]);
    return { problem, submission, articles };
  }

  async function latestAccepted(slug) {
    const { questionSubmissionList: list } = await graphql(
      'query($slug: String!) { questionSubmissionList(offset: 0, limit: 20, questionSlug: $slug, status: 10) { submissions { id } } }',
      { slug },
    );
    if (!list?.submissions) throw new Error('Log in to LeetCode first.');
    if (!list.submissions.length) throw new Error('No accepted submission for this problem yet.');
    return list.submissions[0].id;
  }

  // --- Background worker ----------------------------------------------------------------------

  async function ask(message) {
    let reply;
    try {
      reply = await chrome.runtime.sendMessage(message);
    } catch {
      throw new Error('The extension was updated. Refresh this page and try again.');
    }
    if (!reply) throw new Error('The extension did not answer. Refresh this page and try again.');
    if (!reply.ok) throw Object.assign(new Error(reply.error), { needsSetup: reply.needsSetup });
    return reply.value;
  }

  // --- Panel ----------------------------------------------------------------------------------

  const STYLE = `
    :host { all: initial; }
    section { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; width: 320px; box-sizing: border-box;
      padding: 16px; border-radius: 10px; background: #fff; color: #1f2328; border: 1px solid #d1d9e0;
      box-shadow: 0 8px 28px rgb(0 0 0 / .22); font: 14px/1.45 system-ui, sans-serif; }
    header { display: flex; justify-content: space-between; align-items: start; gap: 8px; }
    h2 { margin: 0; font-size: 15px; font-weight: 600; }
    p { margin: 4px 0 12px; color: #59636e; overflow-wrap: anywhere; }
    p.error { color: #b42318; }
    a { color: #0969da; }
    label { display: block; margin-bottom: 4px; font-weight: 500; }
    textarea { width: 100%; box-sizing: border-box; min-height: 84px; resize: vertical; padding: 8px; font: inherit;
      color: inherit; background: transparent; border: 1px solid #818b98; border-radius: 6px; }
    .actions { display: flex; gap: 8px; margin-top: 12px; }
    button { font: inherit; font-weight: 500; padding: 6px 12px; border-radius: 6px; cursor: pointer;
      border: 1px solid #818b98; background: transparent; color: inherit; }
    button.primary { background: #1a7f37; border-color: #1a7f37; color: #fff; }
    button:disabled { opacity: .55; cursor: default; }
    button.close { border: 0; padding: 0 4px; font-size: 18px; line-height: 1.2; }
    :focus-visible { outline: 2px solid #0969da; outline-offset: 2px; }
    [hidden] { display: none !important; }
    @media (prefers-color-scheme: dark) {
      section { background: #1c2128; color: #e6edf3; border-color: #3d444d; }
      p { color: #9198a1; } p.error { color: #ff8f85; } a { color: #58a6ff; }
    }`;

  let host;

  function openPanel() {
    host?.remove();
    host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const make = (tag, props = {}, ...children) => {
      const node = Object.assign(document.createElement(tag), props);
      node.append(...children);
      return node;
    };
    const panelHost = host;
    const title = make('h2');
    const text = make('p');
    text.setAttribute('role', 'status');
    const close = make('button', { className: 'close', textContent: '×', title: 'Close' });
    close.setAttribute('aria-label', 'Close');
    const remarks = make('textarea', { id: 'remarks', placeholder: 'Approach, complexity, what tripped you up...' });
    const form = make('div', {}, make('label', { htmlFor: 'remarks', textContent: 'Remarks' }), remarks);
    const primary = make('button', { className: 'primary' });
    const actions = make('div', { className: 'actions' }, primary);
    root.append(make('style', { textContent: STYLE }), make('section', {}, make('header', {}, title, close), text, form, actions));
    // Keep typing here from triggering LeetCode's keyboard shortcuts.
    for (const type of ['keydown', 'keyup', 'keypress']) panelHost.addEventListener(type, (event) => event.stopPropagation());
    close.addEventListener('click', () => panelHost.remove());
    primary.addEventListener('click', () => primary.action?.());
    document.body.append(panelHost);

    return {
      remarks,
      show({ heading, message = '', link, error = false, canRemark = false, button, action, busy = false }) {
        title.textContent = heading;
        text.className = error ? 'error' : '';
        text.replaceChildren(message);
        if (link) text.append(' ', make('a', { href: link, target: '_blank', rel: 'noopener', textContent: 'View on GitHub' }));
        form.hidden = !canRemark;
        actions.hidden = !button;
        primary.textContent = button ?? '';
        primary.disabled = busy;
        primary.action = action;
      },
    };
  }

  async function run(getId, { confirmFirst = false } = {}) {
    const panel = openPanel();
    let data;

    const saveRemarks = async (link) => {
      const again = () => saveRemarks(link);
      panel.show({ heading: 'Saving remarks...', canRemark: true, button: 'Saving...', busy: true });
      try {
        await ask({ type: 'remarks', problem: data.problem, remarks: panel.remarks.value });
        panel.show({ heading: 'Remarks saved', message: 'They are in the problem page.', link, canRemark: true, button: 'Update remarks', action: again });
      } catch (error) {
        panel.show({ heading: 'Remarks not saved', message: error.message, error: true, canRemark: true, button: 'Try again', action: again });
      }
    };

    const push = async () => {
      panel.show({ heading: 'Pushing to GitHub...', message: 'You can write remarks while this runs.', canRemark: true, button: 'Save remarks', busy: true });
      try {
        data ??= await collect(await getId());
        const { url, remarks } = await ask({ type: 'push', data });
        if (!panel.remarks.value) panel.remarks.value = remarks;
        panel.show({
          heading: 'Pushed to GitHub',
          message: `${data.problem.number}. ${data.problem.title}`,
          link: url,
          canRemark: true,
          button: 'Save remarks',
          action: () => saveRemarks(url),
        });
      } catch (error) {
        panel.show({
          heading: 'Not pushed',
          message: error.message,
          error: true,
          canRemark: !!panel.remarks.value,
          button: error.needsSetup ? 'Open settings' : 'Try again',
          action: error.needsSetup
            ? async () => {
              await ask({ type: 'openSettings' });
              panel.show({ heading: 'Finish setup, then push', message: 'Your solution is saved and waiting.', button: 'Push now', action: push });
            }
            : push,
        });
      }
    };

    if (confirmFirst) panel.show({ heading: 'Accepted', message: 'Automatic push is off.', button: 'Push to GitHub', action: push });
    else await push();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'submission') {
      // LeetCode polls repeatedly. Contests are skipped so nothing is shared while one is running.
      if (seen.has(message.id) || location.pathname.startsWith('/contest/')) return;
      seen.add(message.id);
      (async () => {
        if ((await waitForVerdict(message.id)) !== ACCEPTED) return;
        const prefs = await ask({ type: 'prefs' });
        await run(() => message.id, { confirmFirst: !prefs.autoPush });
      })();
    }
    if (message.type === 'pushCurrent') {
      const slug = slugFromPage();
      sendResponse({ ok: !!slug });
      if (slug) run(() => latestAccepted(slug));
    }
  });
})();
