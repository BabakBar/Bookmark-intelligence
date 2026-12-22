# recall

Your bookmarks, where you work: a local CLI and MCP server. No account, no
database, no AI cost.

## Start

Needs Node 22 or newer. Bun works too.

```bash
cd recall && bun install        # or: npm install
alias recall="node $PWD/src/cli.js"

recall sync                     # finds Chrome, Chromium, Brave, Edge, Vivaldi, Arc
recall search terraform state
```

With several browser profiles, `sync` lists them and asks you to choose, so a
work profile is never read by accident. Firefox and Safari: export to HTML and
run `recall sync bookmarks.html`. To bring in notes, tags and reviews from the
Memory Desk, sync its exported backup the same way.

After the first sync, browser changes are picked up automatically.

## Add short descriptions

```bash
recall enrich                   # says what it would do, fetches nothing
recall enrich --yes --limit 20
recall enrich --yes
```

This requests each page from your machine and keeps the summary the page gives
about itself. Those sites see your IP address. Hidden and intranet links, and
links that carry a secret, are skipped. Only a 404 or 410 counts as a dead link.

Behind a corporate proxy, set `NODE_USE_ENV_PROXY=1`.

## Connect an agent

Look at what would be shared first. What an agent reads goes to its model
provider.

```bash
recall stats --shared
recall hide folder "Private"
recall hide domain mycompany.com
recall setup                    # prints the commands for Claude Code and others
```

| Tool | Purpose |
| --- | --- |
| `search_bookmarks` | Ranked search with topic, folder, domain, tag and type filters |
| `get_bookmark` | One record and similar ones |
| `bookmark_overview` | Counts, to learn valid filters |
| `propose_bookmark` | Queue a new link or a better description for you to review |

Try: *"Check my bookmarks for Kubernetes cost tooling before searching the web."*
Or let an agent write descriptions: *"Find 10 bookmarks without a description,
read each page, and propose one sentence for each."* Then review them:

```bash
recall inbox
recall accept 1a2b3c4d          # or --all
recall reject 5e6f7a8b
```

## Bookmarks that find you

```bash
recall context ~/code/my-infra
```

This reads file names and manifests (Terraform, Docker, Helm, `package.json`,
`pyproject.toml`) and prints the few bookmarks that fit, or nothing.
`recall setup` prints a hook that runs it whenever Claude Code starts.

## What agents can see

| Data | Shared |
| --- | --- |
| Title, URL, description, folder, topics, tags | Yes |
| Notes and keep reasons | Only after `recall notes share` |
| Hidden folders and domains | No |
| `localhost`, private IPs, `.internal`, `.corp` and similar | No |
| Secret-looking URL parameters | Redacted |
| Secrets inside a URL path | **Not detected.** Hide the domain or folder |

These rules cover the MCP server, `recall context` and `--shared`. They are not
a sandbox: an agent that may run shell commands can run plain `recall search`.

## Data

Files are in `~/.local/share/bookmark-recall`, readable only by you. Set
`BOOKMARK_RECALL_HOME` to move them, but keep them out of Git. Delete the
directory to remove everything. The browser's own bookmarks are never changed.

## Test

```bash
npm test
```
