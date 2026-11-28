# Decisions

The assignment requires this file at the repo root. It records the important decisions and
trade-offs, what we would do with more time, and a short note on how AI tools were used.
Add an entry whenever real options were weighed or an assumption was made. Keep each entry to
5–10 lines. Newest at the bottom.

<!--
### D-001 Title (YYYY-MM-DD)
**Options:** A · B · C
**Chose:** B — the main reason.
**Rejected:** A because … ; C because …
**Consequence / revisit when:** …
-->

### D-001 Milestone order: stabilise, reschedule, notifications, waitlist (2026-11-28)
**Options:** build features first · stabilise first · notifications after waitlist
**Chose:** stabilise first, then reschedule, notifications, waitlist, write-up — reschedule and the waitlist must obey the booking rules, which are currently buggy, and a waitlist promotion creates a notification.
**Rejected:** features first, because new code would sit on broken rules; waitlist before notifications, because it would need a throwaway notification stub.
**Consequence / revisit when:** time runs short; M5 (collection and write-up) is the first thing to start early.

### D-002 Workflow rules live in AGENTS.md; the personal skills are the base (2026-11-28)
**Options:** edit the `coding-rules` skill to match this project now · record this project's stack in `AGENTS.md` and fix the skill later
**Chose:** record the stack and conventions in `AGENTS.md` (Express 4, CommonJS, Jest, Angular 19, Karma, the `{ error }` shape) because the skills say `AGENTS.md` wins on conflict; the `coding-rules` skill (written for Angular 22 and Express 5) will be updated separately, and each such change is logged here.
**Rejected:** editing the skill first, because the project files had to exist before we knew what the skill should say.
**Consequence / revisit when:** the `coding-rules` skill is updated; then drop the version warning in `AGENTS.md`.

## With more time
To be filled in at the end of the work.

## How AI tools were used
Claude Code with a personal set of workflow skills (`start-project`, `new-task`, `bug-fix`, `check-milestone`, `commit-message`). Each task stops at approval gates, tests are written before fixes and committed separately, and the developer is quizzed on every diff before approving it. To be completed with specifics at the end of the work.
