---
name: setup
description: Connect the user's browser bookmarks to recall for the first time, or change what agents may see.
disable-model-invocation: true
---

Set up recall with the user. The command is `node "${CLAUDE_PLUGIN_ROOT}/dist/recall.js"`, written `recall` below.

1. Run `recall sync --profiles`. It lists browser profiles without reading them.
   - Ask which profile to use, even if there is only one. A work profile may hold company links.
   - If none is listed, ask for an exported bookmarks HTML file.
2. Before syncing, tell the user that whatever you read goes to the model provider, and that other
   running sessions can search as soon as the sync is done. Notes and intranet hosts are already
   excluded. Ask which folders or domains to hide, and mention "anyone with the link" documents. Then run
   `recall hide folder "<name>"` or `recall hide domain <name>`. A warning about no match is expected here.
3. Run `recall sync --profile "<name>"`, or `recall sync <file>`. Repeat each `hide` command: it must now
   report a match. If one does not, stop and check the name with the user.
4. Run `recall stats --shared` and show the totals.
5. Run `recall enrich`, which only explains the download. If the user agrees, run
   `recall enrich --yes` in the background. Without it, search covers titles only.
6. Explain that each new Claude Code session now lists up to five matching bookmark titles and URLs for
   the current project, and that disabling the plugin stops this.
7. Suggest one search based on the top topics, and mention `/recall:brief <topic>`.

Never print the full library or read the browser's files directly.
