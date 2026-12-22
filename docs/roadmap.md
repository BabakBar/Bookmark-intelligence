# Current Roadmap

**Updated:** 2026-12-22

**Current phase:** Phase 1 - Recall Where Work Happens

This roadmap uses evidence gates rather than week-number promises. The original
hosted-product roadmap is preserved at
`archive/2025-10-27-roadmap-v1.md`.

## Active Gate: Recall Where Work Happens

- [x] Read live browser bookmarks without an export.
- [x] Add descriptions from the pages themselves.
- [x] Serve search through a CLI and an MCP server.
- [x] Surface bookmarks that fit the current project.
- [x] Accept agent suggestions only through a reviewed inbox.
- [x] Search the text of saved pages, with a benchmark.
- [x] Install as a Claude Code plugin, tested in CI.
- [x] Record useful and missed searches automatically (`recall report`).
- [x] Delete the experimental backend.
- [ ] Sync and enrich the real collection.
- [ ] Use it for two weeks, then read `recall report`.
- [ ] Revisit embeddings only if the missed searches call for them.
- [ ] Decide between private remote access and open-source release.

**Done when:** normal work brought back saved material that was then used. If
it did not, archive the project. Reasoning:
[`dev/research/2026-12-22-project-review-and-recall-direction.md`](dev/research/2026-12-22-project-review-and-recall-direction.md).

The gates below belong to the Memory Desk. Gate 3 no longer blocks other work,
and the `recall` inbox covers the app-owned inbox in Gate 4.

## Gate 1: Data Integrity

- [x] Prevent bookmark detail values from leaking across selection changes.
- [x] Use a sanitized committed browser fixture.
- [x] Make the browser test self-starting and repeatable.
- [x] Validate backup records, references, and safe merge behavior.
- [x] Make imports atomic.
- [x] Restrict imported URLs to credential-free HTTP(S).
- [x] Persist sessions and activity in portable version 3 backups.

**Done when:** repeated imports, edits, backup, restore, and failure paths cannot
silently corrupt retained state.

## Gate 2: Daily Workflow

- [x] Default to All Memory instead of hiding records outside Dev/Cld.
- [x] Add a finite, persisted, explainable daily flight.
- [x] Add review/context/merge/learning collection pulse.
- [x] Add transactional bulk review and one-step undo.
- [x] Fix the over-broad local networking classification.
- [x] Code-split the graph from the initial experience.

**Done when:** the product offers both a small daily practice and a safe
high-volume library workflow. This gate is complete.

## Gate 3: Real-Use Validation

- [ ] Use the workspace for one to two weeks.
- [ ] Measure time to find five known bookmarks.
- [ ] Record useful rediscoveries and review decisions.
- [ ] Verify a fresh browser export re-import preserves retention state.
- [ ] Complete a backup and restore drill.
- [ ] Record repeated capture and connection friction before automating it.

**Done when:** the workspace is trustworthy and materially improves Sia's
bookmark retrieval and review workflow.

## Gate 4: Candidate Inbox and Connections

- [x] Design an app-owned append-only candidate inbox (`recall inbox`).
- [x] Add local review before any external orchestration.
- [ ] Derive relationship evidence from shared retained fields.
- [ ] Do not claim semantic similarity without evaluated embeddings.

**Done when:** capture and connection suggestions remain transparent,
reviewable, private, and reversible.

## Gate 5: Controlled AI Experiment

- [ ] Select approximately 20 manually reviewed bookmarks.
- [ ] Compare local heuristics with proposed AI tags, summaries, and projects.
- [ ] Record model, prompt, data sent, tokens, cost, failures, and corrections.
- [ ] Keep all AI output suggest-only until explicitly accepted.

**Done when:** enrichment demonstrates measurable workflow value at an
understood privacy and cost boundary.

## Gate 6: Architecture Decision

- [ ] Decide from evidence whether multi-device synchronization is needed.
- [ ] If needed, design canonical IDs, conflicts, ownership, backup, and
      migration from IndexedDB.
- [x] Remove the backend scaffold.

**Done when:** architecture expansion answers a demonstrated need and passes
data-ownership, integration-test, security, and rollback gates.

## Optional Gate 7: OpenClaw Onboarding

- [ ] Complete the existing `openclaw-ops` coder canaries.
- [ ] Obtain separate approval for Bookmark Intelligence repository authority.
- [ ] Run a documentation or test-only worktree canary.
- [ ] Design append-only bookmark candidate capture.
- [ ] Keep private exports, backups, provider keys, and retained notes outside
      OpenClaw workspaces.

**Done when:** OpenClaw can help from the phone without becoming the datastore,
receiving the private collection, or gaining unreviewed mutation authority.

OpenClaw is optional and does not block any prior gate.
