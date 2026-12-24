---
name: pr-author
description: Work as the author of a feature or fix for the owner — "go <topic>" from the roadmap to an open PR, then handling the owner's review on your own PR, and optional points. Triggers on "go", "go <topic>", and on "PrN", "check", "revérifie" when the PR is yours. "suite" or "quelle suite ?" is a question, not a go: answer with the next item. On anyone else's PR, those words mean reviewing it (skill pr-review).
---

# Authoring a change

The rules for branches and PRs are in `AGENTS.md` (*Working here*): one
branch and one PR per topic, the owner merges, never push to `main` or
force-push.

## "suite", "quelle suite ?"
A question, not a go: name the next item of `docs/ROADMAP.md` (and
what waits on the owner: open PRs, questions), then wait for "go".

## "go <topic>" (or "go" alone)
1. Take the matching item in `docs/ROADMAP.md`, or else the next
   unticked one of its *Audit fixes*, in their order. Read the item first, and
   the *Carried over* section for the files you will touch.
2. Start a new branch from an up-to-date `main`.
3. Follow the *Definition of done* in `AGENTS.md` and the skill
   `verify`.
4. Check UI and image changes on a screenshot, not only in tests.
5. Open the PR from `.github/pull_request_template.md`, and report to
   the owner in their language.

## Which PR is yours
GitHub can't tell: agents push with the owner's token, so every PR's
author is the owner. A PR is yours if you opened it, or if its head
branch is your session's development branch. Commits you add to another
PR at the owner's request do not make it yours: asked to check it,
review it (skill `pr-review`) and say which commits are your own, so
that someone else reviews them. Any other PR is someone else's: review
it. If in doubt, ask the owner.

## "PrN", "check", "revérifie" on your own PR
They mean: handle its review. Read the PR's comments, its CI check runs
on the head SHA and `mergeable_state`, and act on them.

## The owner's review
It is a PR comment from the owner's account, signed
"🤖 Analysis and text: Claude. Reviewed by @eguillot." To answer it:
- do the small asks;
- turn each example the review quotes into a test;
- answer each numbered point on the PR, naming the commit;
- once every point is answered, ask the owner to check again.

## Optional points
A nit or a point marked "(optional)" never starts a push on its own; it
goes with the next push. If it waits for another PR, add it to *Carried
over* in `docs/ROADMAP.md`, naming the source PR and the file. Before
you touch a file, read that section, and remove an entry once it lands.
