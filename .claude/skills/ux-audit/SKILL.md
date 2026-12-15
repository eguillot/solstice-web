---
name: ux-audit
description: Audit the user experience for the owner — ergonomics, vocabulary, consistency, simplicity, accessibility, and documentation fitted to the intended users — by walking through their tasks in the production build, written as a dated report with AUD-nn findings in docs/audits/. Triggers on "audit UX", "audit ergonomie", "audit de l'interface", "UX". For code, architecture and docs accuracy, use the skill audit.
---

# Auditing the user experience

A UX audit looks at the app as its users meet it: can they do their
tasks, do they understand what they see, and does the documentation
speak at their level? It changes no code. It shares the IDs, the report
layout and the publishing steps of the skill `audit`; read that skill
first.

## Before starting
1. **Ask the owner who the users are**, unless the context says so, and
   write it in the report header. The default, from
   `docs/USER_GUIDE.md` and the 2026-12-07 audit: people in research
   laboratories, engineers and students in concentrated solar power. They
   know the physics. Some know Solstice's command line and YAML, others
   only its results. Ask which tasks matter most.
2. Read `docs/USER_GUIDE.md`, the README, `docs/ROADMAP.md` and the
   previous UX audits; keep Solstice's manual pages at hand
   (`solstice(1)`, `solstice-input(5)`, `solstice-receiver(5)`,
   `solstice-output(5)`), whose words are the reference.
3. Build the production app (`cd web && npm run build && npm run
   preview`), as users get it; nothing else.

## Walk through the tasks
Drive the app with a throwaway Playwright script
(`web/tests/.x.tmp.mjs`, git-ignored, deleted afterwards). Take
screenshots at 1440×900 and on a phone (375×812, `isMobile`). Use
`deviceScaleFactor: 2` for those that go in the report. Count the steps,
note each hesitation, wrong turn or unclear message, and time the waits.
Core tasks, adapted to the owner's answer:
1. open an example and understand what is shown;
2. bring one's own scene with its STL files, fix a YAML or Solstice
   error;
3. set the sun: directions, or a site and times (SPA, time zones);
4. run, follow the progress, stop;
5. read the results: global table, receivers, flux maps, paths; export
   CSV, PNG and provenance;
6. render an image;
7. keep, share and reopen a project (zip, link, browser storage);
8. recover from what goes wrong: invalid YAML, no receiver, sun below
   the horizon, a large project, a failed save.

Also do each task with the keyboard only, and read the accessibility
tree (`await page.locator('body').ariaSnapshot()`).

## What to look at
- **Ergonomics**: steps per task, discoverability, defaults, feedback
  and progress, whether every error says what to do next.
- **Vocabulary**: one word for one thing across the UI, the guide, the
  exports and Solstice's manual pages. Prefer Solstice's own terms
  (rule 1 covers the meaning too: never relabel a Solstice quantity as
  something it is not). Every quantity has its unit. No jargon of the
  app's own without an explanation.
- **Consistency**: button labels and their order, verbs, number formats
  and units, colours and scales, the style of status messages,
  desktop against phone.
- **Simplicity**: what a first-time user needs on screen, what can
  move behind *Options*, what is shown twice.
- **Accessibility**: labels and names, focus order, contrast, targets
  on touch screens, motion.
- **Documentation for the intended users**: the guide follows the
  tasks in the order users meet them; each UI term it uses exists in the
  UI under the same name; its screenshots match the current build; it
  explains what users of that level do not know, and no more. Help in
  the app (tooltips, links to manual pages) agrees with the guide.

## Findings and report
Findings follow the skill `audit` (ID series, heading, evidence,
recommendation), with severities read for users:
- **High**: a user gets a wrong result or misreads one, or cannot finish
  a core task;
- **Medium**: a core task is slowed or confusing, or a term is
  inconsistent where it matters;
- **Low**: polish.

The evidence is the task, its steps and a screenshot, or the exact
text. For a vocabulary finding, give the current words and the one you
propose.

Report: `docs/audits/YYYY-MM-DD-ux-audit.md`, sections as in the skill
`audit`, plus a *Tasks* table (task, steps, time, blockers) after the
summary, and a *Vocabulary* table (UI / guide / Solstice / proposed)
before *Strengths to keep*. Report screenshots go in
`docs/audits/images/`, few and cropped to what they show. Publish as in
the skill `audit`, in the milestone *UX audit YYYY-MM-DD*.
