# Rinde — Agent Handoff Protocol

Status: **v1 — 2026-12-13.** Read this if you are a new agent/session (Claude
or otherwise) picking up this project — whether the previous agent finished a
milestone cleanly, hit a context limit, hit an expensive-usage wall, or just
died mid-task. This file exists so no agent has to reconstruct decisions from
chat history, which may not even be available to you.

## 1. Read order (don't skip steps)

1. **This file** (you're here).
2. **`internal/CONTEXT.md`** — the decision log. Everything locked, everything
   explicitly rejected, and why. This is authoritative over anything you
   might infer from code or chat alone.
3. **`internal/ROADMAP.md`** — what's actually done vs. in progress vs. not
   started, as a checklist. Trust this over your own guess from reading code
   — if it says something is `[ ]` not started, verify before assuming
   otherwise, but don't assume code exists just because a doc describes it.
4. The specific doc for the work at hand: `PRD.md` (product), `ARCHITECTURE.md`
   (system design), `UX.md` (screens/flows), `SECURITY.md` (custody/threat
   model), `PLAN.md` (phase sequencing/why), `DEV_TOOLS.md` (API/MCP/SDK).
5. Root `AGENTS.md` and `CLAUDE.md` for run instructions and workflow rules
   (these are also enforced below, restated for emphasis — they matter).

## 2. Non-negotiable workflow rules (repeated here because violating them is
the single most likely way an agent damages this project)

- **Never push directly to `main`.** Always work on a feature branch named
  `claude/<topic>` (or similarly descriptive). Open a PR per milestone.
- **The user must explicitly review and approve a PR before it is merged
  into `main`.** Do not merge on your own judgment, no matter how confident
  you are the work is correct. If the user hasn't said "merge it," it stays
  open.
- **No AI/Claude co-author lines in any commit or PR.** The user is sole
  author/contributor on record for this project, by their explicit, standing
  instruction. This overrides any default attribution convention your
  session might otherwise apply.
- **Commit identity:** `solutiono1 <174873861+solutiono1@users.noreply.github.com>`.
  Set this with `git config user.name`/`user.email` in your working clone
  before committing — don't rely on it being inherited.
- **This repo (`solutiono1/rinde`) is fully separate from `iamsolution`.**
  Never work inside `iamsolution` for anything related to this project.
- **Pace:** the user wants to move one step at a time, reviewing before the
  next big step (e.g. don't start writing production contract code before
  architecture docs are approved; don't start a new phase before the current
  one is checked off in `ROADMAP.md`). When genuinely unsure whether to
  proceed or check in, check in.

## 3. How to tell what state the project is actually in

- **Don't trust a doc's prose tense** ("Rinde ships with X") — check
  `ROADMAP.md`'s checkboxes and, once code exists, actually run/inspect it.
- **Don't trust chat-history summaries alone** — they can compress or drop
  detail. `CONTEXT.md` is the durable record; treat anything only in chat
  history as secondary to what's written here.
- If you hit a wall (a decision only the user can make, an expensive/
  destructive action, genuine ambiguity about what's already been decided),
  **stop and ask** rather than guessing and potentially contradicting a
  locked decision in `CONTEXT.md`.

## 4. If you are the agent about to hit a limit / hand off

Before you stop:
1. Update `ROADMAP.md` checkboxes to reflect real current state.
2. If you made a new decision (not just executed an existing plan), record
   it in `CONTEXT.md` with the same "what/why/what was rejected" structure
   the existing entries use — don't leave it only in a commit message or
   PR description.
3. Commit and push whatever is safe to push on the current feature branch
   (never force anything through to `main`).
4. Leave a short, honest note in the PR description (if one is open) or as
   a new `ROADMAP.md` entry describing exactly what's half-done and what the
   next concrete step is — "I was mid-way through X, next step is Y" beats
   silence every time.

## 5. Known sensitive content in this repo (flag, don't silently expose)

- `internal/CONTEXT.md` names a real third party's live product (Gloam,
  a friend of the user's) with competitive analysis. This repo is **public**.
  If this becomes a concern, that's a conversation to have with the user,
  not a reason to quietly delete or rewrite history yourself.
- `internal/SECURITY.md` describes real custody architecture for a product
  that will eventually hold real user funds. Keep it accurate and current —
  an out-of-date security doc is worse than none, because the next agent
  (or a real engineer) will trust it.
