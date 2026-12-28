import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeBlock, codeBlocks, decodeArticle, getRemarks, pickCommunity, problemPage, setRemarks, updateIndex } from '../extension/lib/format.js';

const data = (over = {}, sub = {}) => ({
  problem: { number: '1', title: 'Two Sum', slug: 'two-sum', difficulty: 'Easy', topics: ['Array', 'Hash Table'], statement: '<p>Find <code>two</code></p>\n\n<ul>\n\t<li>a</li>\n</ul>\n<pre>\n\tkeep\n</pre>', ...over },
  submission: { id: '9', code: 'class Solution: pass\n', lang: 'python3', langLabel: 'Python3', runtime: '1 ms', runtimeBeats: 99.123, memory: '17 MB', memoryBeats: null, notes: '', date: '2026-12-28', ...sub },
});
const options = { community: null, remarks: '', includeStatement: true };

test('decodes posts stored with escaped newlines and leaves normal posts alone', () => {
  assert.equal(decodeArticle('a\\n```py\\nx\\n```'), 'a\n```py\nx\n```');
  const normal = 'a\nprint("\\n")';
  assert.equal(decodeArticle(normal), normal);
});

test('reads LeetCode tabbed code blocks', () => {
  assert.deepEqual(codeBlocks('hi\n```C++ []\nint a;\n```\n```Python3 []\nx = 1\n```\n'), [
    { label: 'c++', code: 'int a;' },
    { label: 'python3', code: 'x = 1' },
  ]);
});

test('picks the last block in the user language from the most-voted post that has one', () => {
  const articles = [
    { title: 'A', content: '```java []\njava code\n```' },
    { title: 'B', content: '```python []\nbrute\n```\n```python []\nbest\n```\n```java\nj\n```' },
  ];
  assert.equal(pickCommunity(articles, 'python3').code, 'best');
  assert.equal(pickCommunity(articles, 'java').title, 'A');
  assert.equal(pickCommunity(articles, 'rust').code, null);
  assert.equal(pickCommunity([], 'java'), null);
});

test('unlabelled blocks count only when they look like code', () => {
  assert.equal(pickCommunity([{ content: '```\n1 2 3\n```' }, { content: '```\ndef f(): return 1\n```' }], 'python3').code, 'def f(): return 1');
});

test('code containing fences cannot break out of its block', () => {
  assert.match(codeBlock('a\n```\nb', 'python'), /^````python\n[\s\S]*\n````$/);
});

test('remarks survive a page rebuild and cannot corrupt the markers', () => {
  let page = problemPage(data(), options);
  assert.equal(getRemarks(page), '');
  page = setRemarks(page, 'Use a map. $& $1 <!-- remarks:end --> done');
  assert.equal(getRemarks(page), 'Use a map. $& $1  done');
  const rebuilt = problemPage(data({}, { code: 'new' }), { ...options, remarks: getRemarks(page) });
  assert.equal(getRemarks(rebuilt), 'Use a map. $& $1  done');
  assert.equal(getRemarks(setRemarks(rebuilt, '')), '');
  assert.equal(getRemarks(setRemarks('# Page without markers', 'hi')), 'hi');
});

test('statement is unindented outside pre, and can be left out', () => {
  const page = problemPage(data(), options);
  assert.match(page, /\n<li>a<\/li>/);
  assert.match(page, /\n\tkeep/);
  assert.match(page, /beats 99\.1%/);
  assert.doesNotMatch(problemPage(data(), { ...options, includeStatement: false }), /Find <code>/);
});

test('index sorts by number, keeps custom text, and merges languages', () => {
  let index = updateIndex('# Mine\n\nHello\n', data({ number: '20', title: 'Valid Parentheses', slug: 'valid-parentheses' }));
  index = updateIndex(index, data());
  index = updateIndex(index, data({}, { lang: 'java', langLabel: 'Java' }));
  index = updateIndex(index, data({}, { lang: 'java', langLabel: 'Java' }));
  assert.match(index, /^# Mine\n\nHello\n/);
  assert.match(index, /Solved: 2\*\*/);
  const rows = index.split('\n').filter((line) => /^\| \d/.test(line));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /^\| 1 \| \[Two Sum\]\(problems\/0001-two-sum\/README\.md\)/);
  assert.match(rows[0], /\[Python3\]\([^)]+solution\.py\), \[Java\]\([^)]+solution\.java\)/);
});

test('index survives a pipe in a title', () => {
  let index = updateIndex(null, data({ title: 'A | B' }));
  index = updateIndex(index, data({ title: 'A | B' }));
  assert.equal(index.split('\n').filter((line) => /^\| \d/.test(line)).length, 1);
});
