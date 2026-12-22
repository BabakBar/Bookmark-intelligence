---
name: curate
description: Improve the user's bookmark library by proposing descriptions and tags for them to review.
disable-model-invocation: true
argument-hint: [folder, topic or number]
---

Improve up to 10 bookmarks. Scope, if given: $ARGUMENTS

1. Find candidates with `search_bookmarks` and `missing_description: true`. If there are none, look for
   descriptions that say nothing useful, such as a site slogan.
2. Read each page with `read_bookmark`, or fetch it. Skip a page you cannot read. Never describe a page
   from its title alone.
3. Call `propose_bookmark` with one factual sentence: what it is, and what it is good for. Add at most
   three tags, and reuse existing ones from `bookmark_overview`.
4. Show the proposals as a short table. Nothing is saved until the user decides. They run
   `node "${CLAUDE_PLUGIN_ROOT}/dist/recall.js" inbox`, then `accept <id>`, `reject <id>`, or `accept --all`.
   Run accept or reject yourself only if the user tells you which.
