---
name: review
description: Review a pull request for the owner (commands "PrN", "Check prN", "check"): what to read, what to verify against Solstice, how to post the review. Not for answering reviews on your own PR (see AGENTS.md, Working here).
---

# Reviewing a pull request

## Conventions (set by the owner)
- Never approve, merge or push to a PR under review: comments only.
  Fixes are the author's.
- No question for the owner → post the review directly as a PR comment
  (`gh api repos/{owner}/{repo}/issues/{n}/comments`), in English, ending
  with "🤖 Analysis and text: Claude. Reviewed by @eguillot." and the
  generated-by footer. A question for the owner → ask them first, in their
  language, and post nothing.
- Report to the owner in their language: verdict first, then what was
  found, then what is left to them.
- Commands: "PrN" reviews PR N, or reads what changed since the last
  review. "check" / "Check prN" gives the state: CI, mergeability, new
  commits or comments.
- Classify every point: a bug or a lost rule (fix before merging), worth
  knowing (owner decides), nit (can wait for the next push). Say which one
  you would fix before merging.

## What to read
- The PR body, its commits and the **net diff** against `main`
  (`git diff origin/main...<branch>`). A commit reverted inside the PR
  is not part of it.
- In a shallow clone, fetch the branch explicitly:
  `git fetch --depth=30 origin +refs/heads/<b>:refs/remotes/origin/<b>`.
- CI check runs on the head SHA, and `mergeable_state`.
- On a re-review, only the new commits, plus a check that each earlier point
  was answered.

## What to verify (each has found real problems)
- **Claims about Solstice**: read the upstream source at the commit pinned
  in `wasm/build.sh` (e.g. `src/solstice_args.c` for an option), never from
  memory. The wasm build is wasm32: `long` and `unsigned long` are 32 bits.
- **Docs that move or shrink**: diff the old and new text rule by rule and
  row by row (tables, Definition of done). Name what was lost, not just
  what moved.
- **Every path a doc points to exists** on the branch.
- **Order between open PRs**: a doc that describes behaviour from an
  unmerged PR should be merged after it.
- The repository's rules (`AGENTS.md`): ADR for a dependency, ROADMAP box,
  CHANGELOG *Unreleased*, tests for new behaviour.

## Before posting
Check what each point relies on (run the test, grep the file, read the
source); write "I did not run X" when something was not run.
