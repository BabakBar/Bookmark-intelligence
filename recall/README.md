# recall

Search and read your own bookmarks from Claude Code, any MCP client, or the
terminal. It searches what the saved pages *say*, not only their titles. It runs
locally, with no account, no database server and no AI cost.

## Start

### Claude Code plugin

```text
/plugin install recall --marketplace BabakBar/Bookmark-intelligence
/recall:setup
```

Setup asks which browser profile to use and what to hide. Afterwards:

- *"What did I save about Kubernetes autoscaling?"*
- `/recall:brief should we split state per environment in Terraform?` answers
  from your saved pages, with citations and the gaps.
- `/recall:curate` proposes better descriptions for you to review.
- New sessions list up to five bookmarks that fit the project you opened.

Until this branch is merged, add the marketplace from a local clone instead:
`/plugin marketplace add /path/to/Bookmark-intelligence`.

### Terminal or another MCP client

Needs Node 22.13 or newer. The bundle is committed, so nothing is installed.

```bash
alias recall="node /path/to/Bookmark-intelligence/recall/dist/recall.js"

recall sync                     # finds Chrome, Chromium, Brave, Edge, Vivaldi, Arc
recall enrich --yes --limit 20  # saves the text of 20 pages; drop the limit for all
recall search attacker makes the server fetch an internal url
recall setup                    # configuration for other MCP clients
```

With several browser profiles, `sync` asks you to choose, so a work profile is
never read by accident. Firefox and Safari: export to HTML and run
`recall sync bookmarks.html`. The Memory Desk backup works the same way and
brings your notes, tags and reviews. After the first sync, changes in the
browser are picked up automatically.

## How well it finds things

`bench/` holds 51 questions and 394 public pages, 325 of them near neighbours
from the same documentation sites. The questions were written before any result
was measured.

| Searching | Right page first | In the top five |
| --- | --- | --- |
| Titles only | 29% | 37% |
| Titles and descriptions | 49% | 57% |
| **With saved page text** | **84%** | **92%** |
| With a third of the pages unavailable | 67% | 76% |

A page-level multilingual embedding model was tried as well. Adding it did not
improve on page text, so there is no model to download. The ranking weights were
chosen on these same questions, so expect somewhat lower results on your own.

```bash
node bench/fetch.js /tmp/bench && node bench/run.js /tmp/bench
```

## Is it worth keeping?

```bash
recall report
```

This shows which saved pages were used and which searches found nothing good. It
comes from a local record that never leaves your machine; `recall log off` stops
it.

## What agents can see

What an agent reads goes to its model provider. Check with
`recall stats --shared` first.

| Data | Shared |
| --- | --- |
| Title, URL, description, folder, topics, tags | Yes |
| Dates added and last used, review state | Yes |
| Saved page text | Yes, in search results and when a page is read |
| Notes, keep reasons, and descriptions from an HTML export | Only after `recall notes share` |
| Folders and domains hidden with `recall hide` | No |
| `localhost`, private IPs, `.ts.net`, and names with `corp`, `internal` or `intranet` | No |
| Secret-looking URL parameters and fragments, and known token formats | Redacted |
| Other secrets inside a URL path, such as "anyone with the link" documents | **Not detected.** Hide the domain or folder |
| Private sites on an ordinary public name | **Not detected.** Hide the domain |

- Agents cannot change your library. `propose_bookmark` adds to an inbox that you
  review with `recall inbox`, `accept` and `reject`.
- These rules are not a sandbox. An agent that may run shell commands can run
  plain `recall search`, which shows everything.
- Page text is written by third parties and could try to instruct an agent. The
  server labels it as data, as with any fetched page. That lowers the risk; it does
  not remove it.

## MCP tools

| Tool | Purpose |
| --- | --- |
| `search_bookmarks` | Ranked search with the best passage and filters |
| `read_bookmark` | Saved text of a page, starting at a passage |
| `get_bookmark` | One record and similar ones |
| `bookmark_overview` | Counts, to learn valid filters |
| `propose_bookmark` | Queue a new link or better description for review |

## Data

Everything is in `~/.local/share/bookmark-recall`, readable only by you. Set
`BOOKMARK_RECALL_HOME` to move it, but keep it out of Git. Delete the directory to
remove everything. The browser's own bookmarks are never changed.

`enrich` requests pages from your machine without your browser's sign-ins, so
pages behind a login are not saved. YouTube, X and Reddit pages give no text
either, so those are found by title only. Hidden and intranet links, and links that
carry a secret, are skipped, and so are redirects to them. A document shared by link
needs no sign-in, so its text is saved: hide those domains first if that matters. Only a 404 or 410 counts as a dead link. Behind a
corporate proxy, set `NODE_USE_ENV_PROXY=1`; this needs Node 22.21 or 24.5 or newer.

When a bookmark is gone from every source, the next `sync` or `enrich` deletes its
saved text.

## Develop

```bash
bun install
npm test
bun run build    # commit dist/ with the source; CI checks that they match
```
