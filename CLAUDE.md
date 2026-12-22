# Bookmark Intelligence Project

Trusted personal bookmark memory with reviewable organization and later
context-aware resurfacing.

Read `PROGRESS.md` before acting. It is the canonical current status.

## Current Phase: Phase 1 - Recall Where Work Happens

`recall/` is a local CLI and MCP server over the same bookmarks:

- it imports canonical URL and signal rules from `frontend/src/`, so changes to
  `bookmarkUrl.js` or `bookmarkSignals.js` need both test suites;
- agents read a filtered view (`privacy.js`) and may only append proposals;
- its data directory stays outside the repository;
- `dist/recall.js` is what the plugin runs: rebuild and commit it with every
  source change (`bun run build`);
- change ranking only with a before and after from `recall/bench/`.

The curation surface is the browser-local Memory Desk under `frontend/`:

- browser HTML import;
- canonical retained records in IndexedDB;
- finite daily flight over All Memory;
- Library, bounded bulk review, mind map, duplicate review, and review queue;
- notes, tags, status, sessions, activity, saved views, and backup/restore.

There is no backend. Do not add a server, deployment or cost-bearing job without
a new reviewed plan.

Raw bookmark exports and workspace backups are private local data. Never put
them in Git, chat, Obsidian, OpenClaw sessions, or coding worktrees. The only
exception is `recall` search results, for agents the user connected themselves.

## Development Workflow

Use Research -> Plan → Spec → Build → Test → Deploy for all features.

### `/research <question>`

Investigate codebase and document findings.

**Output:** `docs/dev/research/YYYY-MM-DD-topic.md`

**Process:**

1. Read the mentioned files first
2. Read identified files completely
3. Document what EXISTS (not what should be)

### `/plan <what to build>`

Create phased implementation plan.

**Output:** `docs/dev/plans/YYYY-MM-DD-description.md`

**Process:**

1. Research current state, including current libraries and patterns
2. Get alignment on approach
3. Define phases with success criteria (automated + manual)
4. Resolve ALL open questions before finalizing
5. Create Spec for each phase

**Critical:** No placeholders or "TBD" in final plan.

### `/implement <plan-file>`

Execute plan phase by phase with verification.

**Process:**

1. Read plan completely
2. Implement one phase at a time
3. Run automated verification (pytest, mypy, ruff)
4. Record manual verification when interaction quality needs it
5. Update checkboxes in the plan file
6. Continue safe local phases without an approval pause; stop for destructive,
   external, paid, privacy-expanding, or deployment decisions

## Testing Commands

```bash
# Current supported checks
uv run --extra dev pytest -q
cd frontend && bun run lint
cd frontend && bun run build
cd frontend && bun run test:unit
cd frontend && bun run test:e2e
cd recall && npm test
```

## Key Patterns

**Code Style:**

- `recall/` and `frontend/`: modern JavaScript modules, few dependencies
- Python: uv and pyproject.toml, type hints on all function signatures

## Important Principles

- **One phase at a time** - verify before continuing
- **Document decisions** - capture research and plans
- **Adapt intelligently** - communicate mismatches

## Project Docs

- `docs/architecture.md` - how the two surfaces fit together
- `docs/roadmap.md` - active gate and decisions
- `docs/run.md` - running and testing
- `docs/archive/` - earlier plans, not current
