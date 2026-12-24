# Audits

Periodic audits of the repository, of two kinds:

- **audit** (skill `audit`): documentation, architecture, code health and
  performance, tests, build and CI, state of the work;
  `YYYY-MM-DD-audit.md`;
- **UX audit** (skill `ux-audit`): ergonomics, vocabulary, consistency,
  simplicity, accessibility, and documentation fitted to the intended
  users; `YYYY-MM-DD-ux-audit.md`, screenshots in `images/`.

Each audit is a dated file whose findings have IDs (`AUD-nn`), are
mirrored by GitHub issues in a milestone of the same name, and are closed
by the commits or PRs that name them. The files stay the source of truth
if the project leaves GitHub.

IDs continue from one audit to the next, whatever its kind (the audit
after 2026-12-24 starts at `AUD-34`), so that an ID names one finding for
good. A later audit reviews the open findings of the earlier ones rather
than renumbering them.

| Audit | Revision | Findings |
| --- | --- | --- |
| [2026-12-07](2026-12-07-audit.md) | `ebe3fbb` | 2 high, 7 medium, 6 low; milestone [Audit 2026-12-07](https://github.com/eguillot/solstice-web/milestone/1) |
| [2026-12-24](2026-12-24-audit.md) | `6083c94` | 1 high, 4 medium, 1 low; milestone [Audit 2026-12-24](https://github.com/eguillot/solstice-web/milestone/2) |
| [2026-12-24, UX](2026-12-24-ux-audit.md) | `6083c94` | 2 high, 7 medium, 3 low; milestone [UX audit 2026-12-24](https://github.com/eguillot/solstice-web/milestone/3) |
