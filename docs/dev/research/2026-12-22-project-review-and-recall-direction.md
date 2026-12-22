# Review: Why the Project Stalled, and Where It Goes

**Date:** 2026-12-22

**Status:** Complete. The recommended first slice is implemented in `recall/`.

> **Outcome update, same day:** The backend was deleted. `recall` now also saves
> and searches page text, which raised top-five accuracy from 57% to 92% on a
> 394-page benchmark. Page-level embeddings were measured and added nothing, so
> they were left out. Usage and missed searches are recorded automatically, and it
> installs as a Claude Code plugin. Where the text below differs, see
> [`recall/README.md`](../../../recall/README.md).

## Verdict

The engineering is sound. The product is in the wrong place.

Everything built so far waits for you to open a web page and look after your
bookmarks. You do not need them then. You need them while choosing a Terraform
module, debugging a cluster, or starting a repository, and those moments happen
in a terminal, an editor, or an agent session.

So the next step is not another screen. It is making the collection answer
where the work happens. An MCP server and CLI is the right idea. It should be
the main product, with the Memory Desk as the place to curate.

## Why It Stalled

1. **It asks for upkeep before it gives value.** The Daily Flight shows at most
   six cards. With 912 records, one pass takes 152 completed days, before any
   "Later" or repeat. Every reward sits behind that work.
2. **The data cannot leave the browser.** IndexedDB belongs to one browser
   profile and one origin. No other tool can read it, so the collection cannot
   be useful anywhere else.
3. **It goes stale.** New bookmarks arrive only by exporting HTML and importing
   it again by hand.
4. **Records say too little.** There is a title, a URL and a folder, but no
   description anywhere in the data model. Search can only find words you
   already remember.
5. **Architecture came before use.** In fourteen months the plan moved from a
   pipeline, to a hosted backend with four services, to a local app. The
   repository holds about 10,900 lines of Markdown against 3,400 lines of
   working frontend. About 3,300 lines of backend and AI code have never run as
   a product.
6. **The exit test depends on discipline.** Gate 3 needs one to two weeks of
   daily use. All six of its boxes are still open five months later. That is an
   answer: the daily habit did not form.

## What Is Worth Keeping

- Canonical URLs, deterministic signals and validated backups. `recall` imports
  the first two directly, so both surfaces agree on what a bookmark is.
- "AI proposes, you decide." This became the `recall` inbox.
- The privacy boundary, with one deliberate change described below.

## Bugs Found and Fixed

| Problem | Effect | Fix |
| --- | --- | --- |
| Restoring a backup over a fresh browser import kept the import's empty defaults | Notes, tags, keep reasons and review states were lost on the obvious path to a new machine, with a success message | Real local decisions still win; empty ones no longer do. Open history is merged too |
| URL fragments were always dropped | Every Azure portal bookmark became one record, and AWS console views of the same service merged | Fragments that act as routes are kept |
| Site rules matched substrings | `dropbox.com` and `netflix.com` contain `x.com`, so they were "discussion"; "Laws of UX" was AWS | Whole-host and whole-word matching |
| The `go` topic could not match "Learn Go" | Go bookmarks had no topic | Explicit phrases that do not match the verb |
| One malformed `ADD_DATE` threw an exception | The entire import failed | A bad date becomes "unknown" |
| Library search matched one exact phrase and ignored keep reasons | "lambda aws" missed "AWS Lambda" | Every word must match, in any order, in all context fields |

The app recomputes signals on the next load. Portal bookmarks that were already
merged separate at the next HTML import. The old merged record stays, with its
notes, and can be archived.

Also removed: a committed Vite cache (about 21,500 lines), a server log, and an
npm lockfile that predated Dexie and conflicted with `bun.lock`.

No bookmark export, backup or credential was found in the file names of the
public Git history.

## Options Considered

| Option | For | Against | Decision |
| --- | --- | --- | --- |
| **Local MCP server and CLI** | Works where you work; no hosting, account or cost; reuses tested code | Only on your own machines | **Built** |
| Move to Raindrop.io | It has an official MCP server with semantic search; no maintenance | Search through MCP needs the paid plan; the collection leaves your machine | The honest alternative. Choose it if `recall` proves useful but you do not want to maintain it |
| Self-host Karakeep or similar | Full archiving and mobile apps | A service to run, for a problem not yet proven | Not now |
| Finish the FastAPI, PostgreSQL and Qdrant backend | Multi-device | Four services for about 900 rows; search over 5,000 records takes under half a second in memory | **Drop it** |
| Embeddings | Finds related meaning without shared words | The missing text matters more than the algorithm | Only if the misses below show the need |
| Browser extension | One-click capture | The browser's own star button already works, and `recall` reads it live | Drop it |

## What Was Built

```text
Chrome, Brave, Edge, Vivaldi, Arc (live file)  \
Any browser HTML export                         >  recall  ->  CLI
Memory Desk backup (notes, tags, reviews)      /           ->  MCP server
                                                           ->  session-start context
```

- **No more exports.** It reads the browser's bookmark file and notices changes.
- **Short descriptions** come from each page's own summary, fetched from your
  machine, with no AI cost. An agent can propose better ones.
- **Project context.** `recall context` reads the manifests in a repository and
  names the few bookmarks that fit. As a Claude Code session hook, bookmarks
  resurface without anyone searching. This is the "context-aware resurfacing"
  from the original goal.
- **Agents cannot change the library.** They append to an inbox. You accept or
  reject from the CLI.

Usage is in [`recall/README.md`](../../../recall/README.md).

## The Privacy Decision

The existing rule keeps private bookmark data out of provider prompts. An MCP
server exists to put search results into prompts, so the two conflict. The
new boundary is narrower and explicit:

- Nothing is shared until you connect a client yourself.
- An agent receives the results of its searches, at most 25 at a time. Repeated
  searches could still read most of the visible collection.
- Notes, keep reasons, intranet hosts and hidden folders are removed before
  indexing, so they cannot be inferred from a match.
- Values of secret-looking URL parameters are redacted. Secrets inside a URL
  *path*, such as private share links and webhooks, cannot be detected. Hide
  those domains or folders.
- `recall search` without `--shared` shows you everything. An agent allowed to
  run shell commands could run it too, or read the browser file directly.

If your employer's links are in the same browser profile, check
`recall stats --shared` before connecting anything.

## Limits

- Tested with synthetic profiles and a few live pages, not your 912 records.
  Ranking quality on the real collection is unknown.
- Matching is by words. Agents can retry with synonyms; people will notice.
- Sites that block automated requests give no description.
- Firefox and Safari need an HTML export.
- Descriptions do not flow back into the Memory Desk yet.
- A local server cannot serve Claude on the web or on a phone.

## Next Steps

1. **Use it for two weeks.** The test needs no discipline: did an agent or
   `recall context` show you something you saved and then used? Note every
   miss with the words you tried.
2. **Fix what the misses show.** Missing text means more enrichment. Missing
   synonyms means local embeddings, run on your machine.
3. **Then delete the experimental backend**, its specs and its dependencies.
   They remain in Git history. This was left alone because it is your call.
4. **Then choose one:** a private remote MCP endpoint, so that phone and web
   sessions can search too, or publishing `recall` as an open-source tool.
   Remote access puts the collection on a server, so it needs authentication
   and a hosting decision first.

**Stop rule:** if two weeks of normal work bring back nothing useful, archive
the repository. The collection was then an archive of past interests, and
that is a good answer too.
