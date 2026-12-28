<div align="center">

<img src="extension/icons/icon-128.png" width="88" alt="">

# LeetCode Pusher

**Solve it on LeetCode. Find it on GitHub.**

A Chrome extension that commits each accepted LeetCode submission to a GitHub repo you own.

![Chrome extension](https://img.shields.io/badge/Chrome-extension-1a7f37)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-1a7f37)
![No dependencies](https://img.shields.io/badge/dependencies-none-1a7f37)

<img src="docs/demo.gif" width="800" alt="A solution is submitted and accepted, a panel says it was pushed to GitHub, remarks are typed and saved, and the finished problem page is shown.">

<sub>Recorded with the real extension on a demo page with sample data.</sub>

</div>

## What you get

Each problem gets one page with:

- the problem number, title, difficulty, topics and statement
- your solution, with its runtime and memory
- a top-voted community solution in the same language, with a link and credit to its author
- your remarks

| A page for each problem | Your own repo, your own token |
| :---: | :---: |
| <img src="docs/problem-page.png" width="400" alt="A problem page with the statement, my solution, a community solution and remarks"> | <img src="docs/settings.png" width="400" alt="The settings page, connected to a GitHub repo"> |

The repo's main README becomes an index of everything you have solved.

```
README.md                            index table
problems/0001-two-sum/README.md      the problem page
problems/0001-two-sum/solution.py    your code (one file per language)
```

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder. The settings page opens.
3. Follow the first link there to create a repo. The suggested name is `my-leetcode-solutions`, since GitHub does not allow spaces.
4. Follow the second link to create a GitHub token. Under "Repository access", choose **Only select repositories** and pick that repo. The "Contents: Read and write" permission is already filled in.
5. Paste the token, then click **Connect**.
6. Refresh any LeetCode tabs that were already open.

## Use

Submit on LeetCode as usual. When a submission is accepted, it is pushed and a small panel opens where you can write remarks. Saving them makes a second commit. You can also edit the remarks on GitHub; keep them between the `remarks:start` and `remarks:end` comments and they survive later submissions.

If a push fails, the submission is kept. Click the extension icon to push it again. The same popup can push your latest accepted solution for the problem you have open.

Contest submissions are not pushed. After the contest, open the problem and push it from the popup.

## Privacy

- Nothing personal is in the code. Each user connects their own repo and token.
- The token is kept in this browser's extension storage and sent only to `api.github.com`. It is not encrypted on disk, so give it access to one repo only. LeetCode pages cannot read it.
- The extension uses the LeetCode session you are already logged in to. It never sees your password.
- Problem statements and community posts belong to LeetCode and their authors. If your repo is public, consider turning them off in settings.

## Limits

- It works on `leetcode.com` only, not `leetcode.cn`.
- LeetCode has no official public API, so a change on their side can break the extension. The LeetCode requests are all in `extension/content.js`.

## Develop

No build step and no dependencies. Edit the files, then click reload on `chrome://extensions`. Run the tests with `npm test` (Node 22 or newer).

---

Not affiliated with LeetCode or GitHub.
