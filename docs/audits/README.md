# Audits

Periodic audits of the repository: documentation, architecture, code health
and performance, state of the work. Each audit is a dated file, `YYYY-MM-DD-audit.md`; its findings
have IDs (`AUD-nn`), are mirrored by GitHub issues in a milestone of the same
name, and are closed by the commits or PRs that name them. The files stay
the source of truth if the project leaves GitHub.

IDs continue from one audit to the next (the audit after 2026-12-07 starts at
`AUD-16`), so that an ID names one finding for good. A later audit reviews
the open findings of the earlier ones rather than renumbering them.

| Audit | Revision | Findings |
| --- | --- | --- |
| [2026-12-07](2026-12-07-audit.md) | `ebe3fbb` | 2 high, 7 medium, 6 low; milestone [Audit 2026-12-07](https://github.com/eguillot/solstice-web/milestone/1) |
