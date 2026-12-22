# Architecture

Two local surfaces share one set of rules about what a bookmark is.

```text
Browser file, HTML export, Memory Desk backup
        |
        v
recall/   library.json   one snapshot per source, plus annotations
          pages.db       saved page text by passage (SQLite full-text index)
          inbox.jsonl    proposals and decisions, append-only
          usage.jsonl    local usage record
        |
        +-- CLI                     sees everything
        +-- MCP server, plugin      sees the filtered agent view

frontend/ Memory Desk: IndexedDB in the browser, for review and notes
```

## Rules

- **Shared identity.** `frontend/src/bookmarkUrl.js` and `bookmarkSignals.js`
  define canonical URLs and topics. `recall` imports them.
- **Sources are snapshots.** The merged library is computed on load. Re-syncing a
  source cannot lose descriptions or another source's records.
- **Filter first, then index.** The agent view removes hidden records and notes
  before search, so nothing about them can be inferred.
- **Agents propose, people decide.** The MCP server never writes the library.
- **Two scores, added.** Metadata and page text are each ranked with BM25. A
  record without saved text gets a higher metadata weight. The weights come from
  `recall/bench/`; change them only with a new measurement.
- **The bundle is a build product.** `recall/dist/recall.js` is committed so the
  plugin needs no install step. CI fails if it differs from the source.

## Decided Against

| Idea | Reason |
| --- | --- |
| Hosted backend, PostgreSQL, Qdrant, Valkey | About 900 rows; removed in December 2026 |
| Embeddings | No gain over page text in the benchmark |
| Suggesting bookmarks on every prompt | Agents already search when it helps; constant suggestions are noise |

The earlier design is in `archive/2025-10-27-architecture-v1.md`. The removed code
is in Git at commit `9a4726f`.
