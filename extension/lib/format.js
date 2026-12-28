// Pure functions that turn LeetCode data into the files we commit. No chrome.* or network here.

// ext: file extension, fence: markdown language, aliases: labels people use on code blocks in posts.
const LANGS = {
  cpp: { ext: 'cpp', fence: 'cpp', aliases: ['c++', 'cpp'] },
  java: { ext: 'java', fence: 'java', aliases: ['java'] },
  python3: { ext: 'py', fence: 'python', aliases: ['python3', 'python', 'py'] },
  python: { ext: 'py', fence: 'python', aliases: ['python', 'python2', 'py', 'python3'] },
  pythondata: { ext: 'py', fence: 'python', aliases: ['pandas', 'pythondata', 'python3', 'python'] },
  javascript: { ext: 'js', fence: 'javascript', aliases: ['javascript', 'js'] },
  typescript: { ext: 'ts', fence: 'typescript', aliases: ['typescript', 'ts'] },
  csharp: { ext: 'cs', fence: 'csharp', aliases: ['c#', 'csharp', 'cs'] },
  c: { ext: 'c', fence: 'c', aliases: ['c'] },
  golang: { ext: 'go', fence: 'go', aliases: ['go', 'golang'] },
  kotlin: { ext: 'kt', fence: 'kotlin', aliases: ['kotlin', 'kt'] },
  swift: { ext: 'swift', fence: 'swift', aliases: ['swift'] },
  rust: { ext: 'rs', fence: 'rust', aliases: ['rust', 'rs'] },
  ruby: { ext: 'rb', fence: 'ruby', aliases: ['ruby', 'rb'] },
  php: { ext: 'php', fence: 'php', aliases: ['php'] },
  dart: { ext: 'dart', fence: 'dart', aliases: ['dart'] },
  scala: { ext: 'scala', fence: 'scala', aliases: ['scala'] },
  elixir: { ext: 'ex', fence: 'elixir', aliases: ['elixir'] },
  erlang: { ext: 'erl', fence: 'erlang', aliases: ['erlang'] },
  racket: { ext: 'rkt', fence: 'racket', aliases: ['racket'] },
  bash: { ext: 'sh', fence: 'bash', aliases: ['bash', 'sh', 'shell'] },
  mysql: { ext: 'sql', fence: 'sql', aliases: ['mysql', 'sql'] },
  mssql: { ext: 'sql', fence: 'sql', aliases: ['mssql', 'ms sql server', 'tsql', 'sql'] },
  postgresql: { ext: 'sql', fence: 'sql', aliases: ['postgresql', 'postgres', 'sql'] },
  oraclesql: { ext: 'sql', fence: 'sql', aliases: ['oracle', 'oraclesql', 'sql'] },
};

export const langInfo = (name) => LANGS[name] ?? { ext: 'txt', fence: '', aliases: [name] };

const REMARKS = ['<!-- remarks:start -->', '<!-- remarks:end -->'];
const INDEX = ['<!-- leetcode-index:start -->', '<!-- leetcode-index:end -->'];
const NO_REMARKS = '_No remarks yet._';

function readSection(text, [start, end]) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  return from < 0 || to < 0 ? null : text.slice(from + start.length, to).trim();
}

function writeSection(text, [start, end], body) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  if (from < 0 || to < 0) return null;
  return `${text.slice(0, from + start.length)}\n${body}\n${text.slice(to)}`;
}

// A fence longer than any backtick run inside, so code can never break out of its block.
export function codeBlock(code, lang) {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${code.replace(/\s+$/, '')}\n${fence}`;
}

const escapeText = (text) => String(text).replace(/[\\`*_[\]<>|]/g, '\\$&').replace(/\s+/g, ' ').trim();

export function problemDir({ number, slug }) {
  return `problems/${String(number).padStart(4, '0')}-${slug}`;
}

// --- Community solution -----------------------------------------------------------------------

// Older posts are stored with literal "\n" sequences in place of line breaks.
export function decodeArticle(content) {
  if (content.includes('\n') || !content.includes('\\n')) return content;
  const map = { n: '\n', t: '\t', r: '', '"': '"', '\\': '\\' };
  return content.replace(/\\([ntr"\\])/g, (_, char) => map[char]);
}

export function codeBlocks(markdown) {
  const blocks = [];
  const pattern = /^[ \t]*(`{3,})([^\n`]*)\n([\s\S]*?)\n?^[ \t]*\1`*[ \t]*$/gm;
  for (const [, , info, code] of markdown.matchAll(pattern)) {
    const label = info.replace(/\[.*$/, '').trim().toLowerCase();
    if (code.trim()) blocks.push({ label, code });
  }
  return blocks;
}

const LOOKS_LIKE_CODE = /\b(class|def|return|function|func|fn|public|select|impl)\b/i;

// Articles arrive most-voted first. Prefer one with a block labelled in the user's language. Within a
// post the last matching block wins, since posts usually build from brute force up to the best answer.
export function pickCommunity(articles, langName) {
  const { aliases } = langInfo(langName);
  const parsed = (articles ?? []).map((article) => ({
    article,
    blocks: codeBlocks(decodeArticle(article.content ?? '')),
  }));
  for (const matches of [
    (block) => aliases.includes(block.label),
    (block) => !block.label && LOOKS_LIKE_CODE.test(block.code),
  ]) {
    for (const { article, blocks } of parsed) {
      const block = blocks.filter(matches).at(-1);
      if (block) return { ...article, code: block.code };
    }
  }
  return parsed[0] ? { ...parsed[0].article, code: null } : null;
}

// --- Problem page -----------------------------------------------------------------------------

// Problem statements are HTML, which GitHub renders. Indented lines would turn into code blocks.
function cleanStatement(html) {
  return html
    .split(/(<pre[\s\S]*?<\/pre>)/i)
    .map((part, i) => (i % 2 ? part : part.replace(/^[ \t]+/gm, '').replace(/<p>(&nbsp;|\s)*<\/p>/g, '')))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanRemarks(remarks) {
  let text = (remarks ?? '').trim();
  for (const marker of REMARKS) text = text.replaceAll(marker, '');
  return text || NO_REMARKS;
}

export function getRemarks(page) {
  const remarks = page && readSection(page, REMARKS);
  return !remarks || remarks === NO_REMARKS ? '' : remarks;
}

export function setRemarks(page, remarks) {
  const updated = writeSection(page, REMARKS, cleanRemarks(remarks));
  return updated ?? `${page.trimEnd()}\n\n## Remarks\n\n${REMARKS[0]}\n${cleanRemarks(remarks)}\n${REMARKS[1]}\n`;
}

export function problemPage(data, { community, remarks, includeStatement }) {
  const { problem, submission } = data;
  const url = `https://leetcode.com/problems/${problem.slug}/`;
  const { fence } = langInfo(submission.lang);
  const beats = (value) => (typeof value === 'number' ? ` (beats ${value.toFixed(1)}%)` : '');
  const parts = [
    `# ${problem.number}. ${escapeText(problem.title)}`,
    [
      `**Difficulty:** ${problem.difficulty}  `,
      `**Topics:** ${problem.topics.map(escapeText).join(', ') || 'None'}  `,
      `**Link:** ${url}`,
    ].join('\n'),
    '## Problem',
    includeStatement && problem.statement
      ? cleanStatement(problem.statement)
      : `Read the problem on [LeetCode](${url}).`,
    '## My solution',
    [
      `**Language:** ${submission.langLabel}  `,
      `**Runtime:** ${submission.runtime}${beats(submission.runtimeBeats)}  `,
      `**Memory:** ${submission.memory}${beats(submission.memoryBeats)}  `,
      `**Submitted:** ${submission.date}`,
    ].join('\n'),
    codeBlock(submission.code, fence),
  ];
  if (community) {
    const link = `${url}solutions/${community.topicId}/${community.slug}/`;
    parts.push(
      '## Popular community solution',
      `[${escapeText(community.title)}](${link}) by **${escapeText(community.author)}** (${community.votes} upvotes)`,
      community.code ? codeBlock(community.code, fence) : `No ${submission.langLabel} code found in this post. Follow the link to read it.`,
    );
  }
  parts.push('## Remarks', `${REMARKS[0]}\n${cleanRemarks(remarks)}\n${REMARKS[1]}`);
  return `${parts.join('\n\n')}\n`;
}

// --- Repo index -------------------------------------------------------------------------------

const INDEX_HEAD = '| # | Problem | Difficulty | Topics | Solutions | Last solved |\n| --: | --- | --- | --- | --- | --- |';
const rowNumber = (row) => Number(row.match(/^\|\s*(\d+)\s*\|/)?.[1] ?? NaN);

export function updateIndex(readme, data) {
  const { problem, submission } = data;
  const dir = problemDir(problem);
  const text = readme ?? '# My LeetCode Solutions\n';
  const rows = (readSection(text, INDEX) ?? '').split('\n').filter((row) => !Number.isNaN(rowNumber(row)));

  // Keep links to solutions already pushed in other languages.
  const old = rows.find((row) => rowNumber(row) === Number(problem.number));
  const file = `${dir}/solution.${langInfo(submission.lang).ext}`;
  const links = new Map([...(old ?? '').matchAll(/\[([^\]]+)\]\(([^)]+\/solution\.[^)]+)\)/g)].map(([, label, path]) => [path, label]));
  links.set(file, submission.langLabel);

  const row = `| ${[
    problem.number,
    `[${escapeText(problem.title)}](${dir}/README.md)`,
    problem.difficulty,
    problem.topics.map(escapeText).join(', '),
    [...links].map(([path, label]) => `[${label}](${path})`).join(', '),
    submission.date,
  ].join(' | ')} |`;
  const sorted = [...rows.filter((r) => r !== old), row].sort((a, b) => rowNumber(a) - rowNumber(b));
  const body = `**Solved: ${sorted.length}**\n\n${INDEX_HEAD}\n${sorted.join('\n')}`;
  return writeSection(text, INDEX, body) ?? `${text.trimEnd()}\n\n${INDEX[0]}\n${body}\n${INDEX[1]}\n`;
}
