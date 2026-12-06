# ROADMAP — next phases and go-live gate

> **Status:** Updated for the local functional handoff, 2026-10-31. The Phase 19 ordering and go-live gate below remain historical decisions.
> **Locked UI baseline:** `phase-21b-student-exam-taking-ui-locked`, followed by the merged practice-route correction `c8907c1`.
> **Current handoff:** [53_LOCAL_FUNCTIONAL_HANDOFF.md](53_LOCAL_FUNCTIONAL_HANDOFF.md). Working changes are uncommitted and not locked.

This file records **ordering decisions and gates** between phases. It is not a specification: every phase listed here still goes spec → Project Owner approval → implementation with tests → regression → lock (PROJECT_RULES).

---

## 1. Done (risk-ordered plan)
| Step | Phase | Tag |
|---|---|---|
| 1 CI and branch protection | 16 (docs/42) | `phase-16-ci-locked` |
| 2 Observability | 17 (docs/43) | `phase-17-observability-locked` |
| 2 Backup and restore | 18 (docs/44) | `phase-18-backup-locked` |
| 3 Retention purge | 19 (docs/45) | `phase-19-retention-locked` |

## 2. Functional UI state and next handoff

Phases 20A and 20B are locked. Teacher problem authoring (20C) and its UI polish (20D) are marked implemented and verified in docs/48–49; Phase 20E, teacher exam management (21A), and student exam-taking (21B) have lock tags. See the provenance log for each lock. The running local demo is the deployment target for now; there is no go-live decision.

The current worktree adds account management, teacher class edit and member removal, real pagination, student submission details, password-change navigation, admin observation/trace export/filtering, admin aggregate statistics, teacher statistics, judge C++ corrections, and the three trace/snapshot follow-ups. These changes are **uncommitted**; verification and handoff status are in docs/53. They must pass the relevant backend/frontend/Compose checks before any lock decision.

After this handoff, the remaining functional work is ordered by concrete user impact:

1. The local three-role functional acceptance is complete: admin, teacher and student flows passed on the running demo at desktop/mobile widths; Python/C++ Run and Submit passed; admin permission checks, trace export and hidden-result policy passed. The full 23-test Playwright suite also passed on an isolated Compose stack.
2. Review the recovery boundary for a future change only if needed: accepted trace diffs after referenced snapshots now replay, including trace-only sessions. Unsent browser changes remain on the old device; trace gaps (even with a newer snapshot) and unanchored post-snapshot changes block recovery with a clear error instead of showing possibly wrong code.
3. Server-side title search and 20-item pagination are now implemented for the teacher problem bank and exam picker in the uncommitted worktree. API regression 9/9, web lint/typecheck, unit 50/50, and focused Playwright 2/2 passed on an isolated Compose stack. The running demo has not been updated while the owner checks it. See docs/54 for the remaining release and production sequence.

## 3. Go-live gate G1 (hard)
**Before the first real user** (any real student or teacher account, or real student data on a deployment), both items below are done, each through its own locked phase. Until then the system runs only with test or demo data.

| Item | Done means |
|---|---|
| **G1.1 Off-host backup copy** | Every backup set (docs/44) is copied off the host **encrypted**, automatically or by a scheduled documented job. Its success or failure is visible. A restore **from the off-host copy** has been performed once and recorded (RUNBOOK §9.3–9.5). The decryption key is stored apart from the copies. |
| **G1.2 Minimal alerting** | Someone is notified, not just a metric exposed, when: the last backup failed or is older than 26 h (`backups/last-backup.json`); a daemon's `spnc_daemon_last_success_timestamp_seconds` is stale; `/ready` returns 503; `judge_queue_depth` stays high; disk usage passes 70 % / 80 % (docs/11). |

G1 is checked when the go-live decision is taken: the lock entries of the two phases are cited in PROJECT_PROVENANCE_LOG next to that decision.

## 4. Deferred (no fixed order)
Load test with real browser trace and checkpoint rhythm; compose `healthcheck:` for `api` using `/ready`; the metrics deferred in docs/43 §7.4; dashboards; enabling the daily retention purge (`RETENTION_PURGE_ENABLED`, after a backup, RUNBOOK §10); trace partitioning (docs/17 §4); trace export to cold storage and audit-log expiry (docs/45 §3.9). Order and acceptance gates: [54_PRODUCTION_READINESS_PLAN.md](54_PRODUCTION_READINESS_PLAN.md).
