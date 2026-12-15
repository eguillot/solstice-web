---
name: audit
description: Audit the repository for the owner — code health, architecture, performance, tests, build and CI, documentation for humans and agents, state of the work — measured on a clean clone, written as a dated report with AUD-nn findings in docs/audits/, then mirrored by GitHub issues. Triggers on "audit", "audite", "nouvel audit", "audit du code", "audit de la doc". For ergonomics and vocabulary, use the skill ux-audit.
---

# Auditing the repository

An audit says where the project stands and what to do next, with
evidence. It changes no code: fixes come later, one PR per finding
(skill `pr-author`). The UX audit has its own skill, `ux-audit`; it
shares the IDs and the publishing steps below.

## Before starting
1. **Ask the owner for the context**, unless they gave it: scope (all
   axes, or code only, or docs only), the stage and the intended users
   of the project, the next priorities, how much to rely on GitHub. Write
   their answer in the report header.
2. Read `docs/audits/README.md`, the previous audits and their
   *Follow-up* table, `docs/OPEN_QUESTIONS.md`, `docs/ROADMAP.md` and its
   *Carried over* section. An audit reviews the open findings of the
   earlier ones (still open, closed, obsolete) instead of renumbering
   them.
3. Work on a **fresh clone of `origin/main`**, and name the revision.

## Measured baseline
Run everything and write the figures in a table; a claim without a
measure is an opinion. Redo the previous audit's table, so trends show.
- `./wasm/build.sh` **from scratch** (empty `wasm/.work`), its time, the
  duplicate symbol check; `solstice.wasm` size raw and `gzip -9`;
- `./tests/reference.sh`;
- `cd web && npm ci && npm audit`, `npm run lint`, `npm test` with
  `node --test --experimental-test-coverage`, `npm run build` (chunk
  sizes), `npm run test:e2e` (time, steps);
- `git ls-files -z '*.sh' | xargs -0 shellcheck`;
- GitHub through `gh api`: PRs (size, review, merge), issues,
  milestones, releases and tags, branch protection, CI durations per
  job and step (`actions/runs`, `actions/runs/{id}/jobs`); say what the
  proxy did not let you read;
- performance where the app claims or needs it (e.g. per-invocation
  cost in the production build, wall time against Solstice's own time).

## What to look at
- **Documentation for humans** (README, `docs/USER_GUIDE.md`,
  `docs/*.md`): check every figure, path, command and option against
  the code and a run, not against another doc.
- **Documentation for agents**: every file has its row in the
  `docs/ARCHITECTURE.md` module map; every path in `AGENTS.md` and the
  skills exists; `AGENTS.md` stays short (50 to 80 lines) and points to
  the detail; skills describe what is done today.
- **Architecture**: module boundaries against `ARCHITECTURE.md` and the
  ADRs; what concentrates state; rule 4 (Solstice is a CLI).
- **Code health**: silent failures (a `catch` that drops the error, a
  write whose result is ignored), untrusted input (share links, zips,
  imported files), duplication, dead code. Reproduce each problem.
- **Tests**: what is not covered, what is covered only by e2e, flaky
  steps (a race shows as a CI-only failure).
- **Build and CI**: pinning (rule 2), caches, durations, what CI does
  not check.
- **Security** of a static site: cross-origin isolation, service worker,
  bounds on decoded sizes, no third-party origin (rule 7).
- **State of the work**: history, branch and PR size, issues, the order
  of the roadmap, releases and provenance of results.
- **Rules of `AGENTS.md`**: each one, against the code.

## Findings
Each finding has:
- an ID, continuing the series (`docs/audits/README.md` says where it
  starts); one ID names one finding for good;
- a title, then `· Severity · Area · Effort` in its heading:
  - **High**: wrong or lost results, or blocks the intended use;
  - **Medium**: a cost, risk or debt that will grow;
  - **Low**: polish;
  - effort S (hours), M (a day or two), L (more);
- the evidence: `file:line`, a measure, or a minimal repro (input,
  output, expected);
- a recommendation precise enough to start a PR, and the test that
  will prove the fix.

## Report
`docs/audits/YYYY-MM-DD-audit.md`, in English, lines wrapped by hand
near 76 columns, with these sections:
1. header: date, audited revision, scope, context given by the owner;
   then two lines on the file being the source of truth;
2. *Summary*: a table axis / verdict / main findings, then the top three
   actions;
3. *Method and measured baseline*: the machine, the tables;
4. *Findings*, grouped by severity;
5. *Strengths to keep*: what a later change must not lose;
6. *Follow-up*: ID, severity, roadmap slot, issue.

Add the audit's row to the table of `docs/audits/README.md`, and the
first free ID of the next audit.

## Publishing
1. Open a docs-only PR with the report and the README row. Show the
   owner the summary in their language. Wait for their go-ahead before
   creating anything on GitHub.
2. Milestone *Audit YYYY-MM-DD* (*UX audit YYYY-MM-DD* for a UX audit).
3. One issue per finding, in the milestone: title `[AUD-nn] <title>`,
   a label (`bug`, `enhancement`, `documentation`…), and a body that
   starts with "Mirror of **AUD-nn** in `docs/audits/<file>`
   (severity …). The file is the source of truth: close this issue from
   a commit or PR that names AUD-nn." (the path a link to the file on
   `main`, as in the existing issues), then the finding's text.
4. Fill the *Follow-up* table with the issue numbers and the roadmap
   slot agreed with the owner; add the slots to `docs/ROADMAP.md`.
   Push these to the **same** report PR before it is merged, so the
   file and its issues land together.
5. Report to the owner: the findings by urgency, and what only they can
   do (repository settings, releases, contacts upstream).
