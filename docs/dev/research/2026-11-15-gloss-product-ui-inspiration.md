# Gloss: product and UI research for Memory Desk

Date: 2026-11-15  
Status: research and recommendations, not an approved implementation plan  
Parked 2026-12-23: `recall` comes first
([direction](2026-12-22-project-review-and-recall-direction.md)). Use this only if
Memory Desk design work resumes. Its notes on `docs/architecture.md` predate the
December rewrite.

## Recommendation

Borrow Gloss's calm library hierarchy, topic browsing, and deterministic visual
identity. Keep Memory Desk's differentiators: private local retention, explainable
Today cards, personal context, and safe high-volume review.

Start with a presentation-only Library experiment: prominent search, topic chips,
readable cards, and a Table / Cards / Topics switch. Explore a literal bookshelf
as an optional view of a bounded collection, not the only way to navigate all
records. Do not make a reader, hosted sync, paid enrichment, or agent integration
prerequisites for this work.

## Evidence and limits

- Inspected Sia's supplied screenshot locally. It shows a dark library, eleven
  texts, topic chips, Shelf / Topics views, arrangement controls, and book spines.
  The screenshot was not copied into the repository.
- Retrieved the public home page at <https://www.usegloss.io/>. Its public copy
  describes selecting a line and asking questions answered in the margin, with
  paragraph citations; the landing surface offers a link, PDF, or pasted text.
- Inspected the canonical repository supplied by Sia:
  <https://github.com/Nutlope/gloss>.
- Pinned source inspection to revision
  `c146ae66bf70fed948d7687077ee542f365c5464`. Repository metadata reports its last
  push on 2026-10-29. The deployed site's revision was not established.
- Read our current `PROGRESS.md`, `frontend/package.json`, `docs/architecture.md`,
  and the local implementation files listed below. Current-state comparisons
  describe source, not a new execution of the app or its tests.
- Did not sign in, connect an agent, import private data, make model calls, or
  exercise Gloss's live interactions. Animation and interaction observations
  beyond the screenshot are source-backed, not browser acceptance results.
- This is not a security audit or an assessment of model answer quality.

## What Gloss actually is

Gloss is an article/PDF reader with a library, not simply a bookmark manager.
Its core interaction is passage selection followed by a question, with an answer
beside the passage rather than in a detached chat window.

The source supports:

| Capability | Evidence | Important qualification |
| --- | --- | --- |
| Shelf and topic browsing | `components/library/Library.tsx`, `Shelf.tsx`, `Topics.tsx` | Topics are a fixed taxonomy; each text has one primary topic. |
| Search and filters | `Library.tsx`, `lib/library.ts` | Library search is word matching over metadata, not semantic retrieval. |
| Topic, recent, colour, length arrangement | `lib/library.ts` | Length and time estimates use retained text word counts. |
| Highlights, notes, passage questions | `components/reader/Reader.tsx`, `lib/store.ts` | Source anchors use block IDs, offsets, and quoted text. Citation UI does not itself prove an answer is correct. |
| Resume position and progress | `Reader.tsx` | Progress derives from scroll/block position; reaching the end is not proof of comprehension. |
| Manual link capture and export-file link extraction | `components/library/AddPanel.tsx` | Extracting links from an export is not equivalent to preserving browser folders, dates, and provenance. |
| Agent capture and library search through MCP | `lib/mcp.ts` | Agent access requires a hosted account/token; tools write directly into that account's library. |
| Local persistence and optional account sync | `lib/store.ts`, `lib/sync.ts` | Local UI/annotation state uses localStorage; article documents use IndexedDB. Signed-in sync transfers documents and other entities to the account. |
| Markdown notes export | `lib/export.ts` | Notes/highlights/questions export is not evidence of a complete restorable workspace backup. |

The README describes Next.js/Tailwind, Together AI inference, Exa web search,
LiteParse PDF parsing with optional scanned-page processing, Clerk auth, and
Neon sync. These are Gloss's choices, not requirements for borrowing its UI.

## Why the UI works

### 1. A collection feels owned, not administered

The screenshot leads with “Your library,” a large serif heading and a short
inline count summary. Controls sit below; content occupies most of the page.
Warm near-black surfaces, cream type, muted borders, and restrained colour make
it feel like a personal reading environment rather than a monitoring dashboard.

Our source instead puts six stat cards and four import/backup/clear controls
above the workspace. In Library, a large filter panel and an always-rendered
detail panel flank a wide table. Today already hides those side panels.

**Adaptation:** reduce permanent Library chrome; put maintenance actions in a
clearly labelled workspace menu, advanced filters behind an explicit control,
and show details on selection. Keep backup discoverable and destructive actions
clearly separated. Do not merely recolour the existing dense layout.

### 2. Stable visual identity helps recognition

`lib/library.ts` derives a repeatable look from the text ID. Topic palettes
supply colour; reading duration affects spine width; seeded variation supplies
height and one of four styles. `Book.tsx` and `library.css` render cloth texture,
foil, bands, and paper labels with CSS. No generated image is needed for a spine.

Covers are separate: they can use bundled artwork, a page image, or an optional
painted cover. These should not be conflated with the inexpensive spine treatment.

**Adaptation:** use canonical URL as stable identity and an original local
palette. Do not hash the title, which can change. Start with readable card titles
and a restrained visual marker; no remote favicon/image requests by default.
Decorative dimensions must not imply unknown article length or importance.

### 3. Topics are a destination

Gloss's topic grid has names, counts, artwork, and miniature shelves. Opening a
topic produces a face-out collection rather than another long filter form.

We already retain `topics[]`, user tags, content types, folders, and saved views.
Topic browsing can project those records without introducing an AI classifier.
However, our inferred taxonomy is predominantly technical; a new view will not
by itself improve classification of nontechnical bookmarks.

**Adaptation:** build from existing topic signals, provide an explicit
uncategorized path, distinguish inferred topics from personal tags, and preserve
multi-topic membership. Counts across topics can overlap: never sum them as
unique collection totals. Avoid inventing a primary topic just to fit a shelf.

### 4. Interaction reinforces the metaphor

The source includes spine lift on hover/focus, book-to-detail transitions,
animated rearrangement, arrival feedback, arrow-key shelf navigation, `/` search,
and reduced-motion treatments. The shelf uses measured absolute positions and
ResizeObserver rather than a simple grid; this is real implementation cost.

**Adaptation:** use small focus/selection transitions first. Keep full titles
available to keyboard and touch users, visible focus, Escape dismissal, and
focus return. Treat fancy movement as optional progressive enhancement, not a
reason to change React versions or copy the layout engine.

## Fit with the current project

| Existing Memory Desk behavior | Gloss-inspired opportunity | Constraint to preserve |
| --- | --- | --- |
| Full retained collection, All Memory default | A more inviting browsing entry point | Never silently hide non-Dev/Cld records. |
| Search and faceted filtering in `App.jsx` | Prominent search plus topic chips | Same result set across presentation modes; keep advanced filters available. |
| TanStack table and bulk review | Add readable Cards and Topics modes | Keep the table for dense comparison, selection, transactional actions, and undo. |
| Selection-keyed detail editor | A focused contextual detail surface | Preserve editor isolation and local note/tag/keep-reason writes. |
| Deterministic daily flight in `Briefing.jsx` | Quieter editorial typography | Preserve finite sessions, reasons, actions, and completion persistence. |
| Dexie canonical records and version 3 backup | Presentation-only view projections | Do not create a second library store or replace Dexie with Gloss's persistence. |
| HTML import, no manual URL capture UI | A future “Add links” affordance | First validate capture friction; URL retention must work without fetching article content. |
| Optional future OpenClaw helper | Clear provenance and arrival receipts | Candidates require review before canonical retention; no direct agent edits. |

Our `db.js` retained-record/backup normalization has no article body, word
count, author, highlights, or reading-position model. A full reader is therefore
a distinct data feature, not a small styling change. Adding persistent fields
would require import/backup/restore validation and migration decisions.

## What to borrow, adapt, and defer

### Borrow first: low-risk UI ideas

1. Editorial hierarchy: serif headings, legible sans-serif controls, quieter
   summaries, more space around actual content.
2. Library-level search, visible topic chips/counts, and a clear presentation
   switch. Retain existing table access.
3. Topic overview and readable cards using already-retained metadata.
4. Deterministic local visual accents. Use original artwork or basic local
   shapes, not copied assets or automatic AI cover generation.
5. A coherent light/dark token system if this visual direction is selected;
   assess contrast rather than copying the screenshot's faint secondary text.

### Adapt after validating the first slice

- A literal shelf for Learning, a saved view, or another user-selected bounded
  set. Always offer a readable list/card alternative on small screens.
- Explicit paste-to-save capture with a deduplicated preview and result receipt;
  do not intercept arbitrary clipboard contents or auto-fetch pasted links.
- A reading list based on explicit user decisions. “Opened” and “Learning” must
  not be renamed to “Read” or “Finished.”
- Local selected-note Markdown export, if requested. Our privacy boundary does
  not permit automatic export to the Obsidian vault or external services.

### Defer behind a separate reviewed plan

- Full-text extraction, PDFs, passage anchors/highlights, and reading progress.
- Source-cited AI assistance. Require scoped consent, clear payload visibility,
  provider/cost decisions, and separation of model output from personal notes.
- Hosted sync, account infrastructure, and remotely accessible MCP.
- Agent proposals: retain the append-only candidate inbox boundary in
  `PROGRESS.md`; Gloss's direct-to-library write path is not our trust model.

Article extraction also needs an acquisition design: browser-local URL fetching
is restricted by CORS, and repositories, videos, discussions, tools, and
login-gated pages do not all become useful reader documents. Avoid implying that
adding a URL field solves content acquisition.

## What not to copy

- A shelf as the only navigation for a collection of hundreds of mixed records.
  Vertical, truncated titles trade scanning efficiency for atmosphere.
- Reading-time totals without extracted text. Our metadata cannot justify them.
- Gloss's single-topic taxonomy at the expense of our existing multi-label data.
- Remote images or model calls triggered merely by opening a local library.
- A Next.js/Clerk/Neon migration to achieve a visual refresh.
- Automatic AI classification or content replacement that overwrites personal
  decisions or loses source provenance.

## License and reuse boundary

At the inspected revision, the recursive repository tree has no LICENSE/COPYING
file, the package has no license declaration, and GitHub's repository metadata
returns `license: null`. The README calls the project open source, but that is
not a verified permission grant for copying its code or artwork.

Use it as a product/design reference and implement original components/assets.
Check for an explicit applicable license or obtain permission before reusing
source, icons, covers, or other artwork. This is a practical reuse constraint,
not a legal opinion or an allegation about the project.

## Suggested next experiment (not a finalized plan)

Create a local Library-only prototype using synthetic bookmarks, existing Dexie
records, and shared filtering. Preserve Today and all retention behavior. Compare
Table, Cards, and Topics before deciding whether a literal shelf earns its cost.

Success checks for a subsequent plan:

- Every retained record remains reachable, including unclassified and
  nontechnical records; changing display mode cannot change filter membership.
- Existing bulk review/undo, editor isolation, import, and backup/restore E2E
  coverage remains intact.
- Search, topic navigation, detail editing, and returning to results work with
  keyboard and at 390 px width; reduced motion does not obscure state changes.
- Browsing sends no bookmark metadata to external services and requires no
  provider credentials.
- Use a roughly 1,000-record synthetic set for layout/performance checks; do not
  assume an eleven-text demo proves scalability.
- Compare five known-item retrievals and a short browsing session against the
  current interface. Prefer the design only if it improves the experience
  without making retrieval or cleanup materially harder.

Before implementation, align on this scope and produce the normal plan/spec.
No application code was changed and no application tests were run for this
research-only document.

## Source index

Gloss links below are pinned to the inspected revision:

- [README](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/README.md)
- [Library composition](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/library/Library.tsx)
- [Topic model, deterministic looks, sort/filter helpers](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/lib/library.ts)
- [Shelf layout and navigation](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/library/Shelf.tsx)
- [Spine and cover rendering](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/library/Book.tsx)
- [Topic views](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/library/Topics.tsx)
- [Library styles and motion](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/app/library/library.css)
- [Capture and agent setup](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/library/AddPanel.tsx)
- [Reader](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/components/reader/Reader.tsx)
- [Local store](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/lib/store.ts)
- [Account sync](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/lib/sync.ts)
- [MCP implementation](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/lib/mcp.ts)
- [Markdown notes export](https://github.com/Nutlope/gloss/blob/c146ae66bf70fed948d7687077ee542f365c5464/lib/export.ts)

Local implementation inspected: `frontend/src/App.jsx`, `App.css`, `index.css`,
`BookmarkTable.jsx`, `Briefing.jsx`, `bookmarkSignals.js`, and `db.js`.
`PROGRESS.md` is canonical; `docs/architecture.md` explicitly includes future and
historical sections that must not be treated as the current runtime.
