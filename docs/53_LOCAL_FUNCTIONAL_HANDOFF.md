# Local functional handoff after consolidation (2026-12-06)

> **State:** Consolidated into local `main` by merge `b60c700`; phases retain their existing lock status and this does not authorize a new phase lock or go-live. Pre-merge inventory and backup notes are in [57_PREMERGE_REVIEW.md](57_PREMERGE_REVIEW.md).

## Scope in the worktree

| Area | Consolidated functionality | Main files |
|---|---|---|
| Accounts | Admin account actions and role/status management; password-change route available to every role | `apps/api/app/{api/endpoints,repositories,schemas,services}/admin.py`, `apps/web/src/features/admin/`, `apps/web/src/features/auth/ChangePasswordPage.tsx`, `apps/web/src/ui/Layout.tsx` |
| Teacher | Edit class, remove member, paginate class/exam/member/session/signal lists, class/exam statistics | `apps/web/src/features/teacher/`, generated API client |
| Student | Progress, submission detail and grading result with result visibility enforced by the server; cross-device recovery from snapshots and accepted trace diffs in practice and active exams; paginated class/exam lists | `apps/web/src/features/practice/`, `apps/web/src/features/studentExam/`, `apps/api/app/{api/endpoints,schemas,services}/trace.py` |
| Admin observation | System-wide sessions, timeline, signal filters, trace JSON export, aggregate class/exam statistics | `apps/api/app/{repositories,schemas,services}/admin_observation.py`, `admin_statistics.py`, admin endpoints and UI |
| Judge | C++ sandbox/adapter correction alongside Python demo paths | `apps/api/app/services/judge/{adapters,sandbox}.py` |
| Trace/signal follow-ups | `FAST_FIRST_CODE` on quick finalization; server validation of `EDITOR_CHANGED` diff payloads; own active-session latest snapshot API | `apps/api/app/services/{session_lifecycle,trace}.py`, `apps/api/app/api/endpoints/trace.py`, `apps/api/app/schemas/trace.py` |

## API and data

- New student-only `GET /api/v1/my/coding-sessions/{session_id}/latest-snapshot` returns the latest saved source only for an owned ACTIVE session. It returns 404 when no usable saved snapshot exists and 409 for a closed session.
- New student-only `GET /api/v1/my/coding-sessions/{session_id}/recovery` returns the latest safe source from a saved checkpoint plus subsequent server-accepted `EDITOR_CHANGED` diffs. A trace-only session replays from empty; a genuinely untouched session returns `source=EMPTY`. Missing blobs return 503; gaps or unanchored changes that cannot be linked safely return 409 `RECOVERY_TRACE_INCOMPLETE` and the editor stays blocked. Monaco UTF-16 offsets are respected. Raw trace is not exposed to the student.
- New teacher-only `GET /api/v1/classes/{class_id}/members/{student_id}` resolves a student profile directly with class ownership enforced by the backend.
- `POST /api/v1/my/coding-sessions/{session_id}/trace-events/batch` now rejects malformed `EDITOR_CHANGED` payloads with 422 `EDITOR_PAYLOAD_INVALID`. It accepts the documented one-diff shape and still deduplicates exact retries.
- Quick session finalization materializes `FAST_FIRST_CODE` in the same transaction as `SESSION_ENDED`, using the existing dedup key.
- The pending admin account, observation and statistics endpoints are represented in the generated OpenAPI client. No new database migration is part of this worktree.

## Functional limits

- Cross-device recovery includes accepted trace diffs after the latest referenced snapshot. Edits that never reached the server or a saved snapshot remain local to the old device; the UI states this. A trace-only exam or practice session recovers its accepted edits. Any server trace sequence gap blocks recovery even when a newer snapshot exists, because the new device cannot append safely into the gap. If neither draft, snapshot nor editor trace exists, the empty editor represents an untouched session.
- The exam problem picker and teacher problem bank now search titles on the server and show 20 items per page. Attached exam problem names are fetched by ID, so a name stays visible when the picker is on another page. This worktree change is verified on an isolated stack and is not yet on the running demo. Student class/exam lists and teacher annotations page through all results; active practice-session search checks every page.
- A lost snapshot blob returns 503 `SNAPSHOT_CONTENT_MISSING`; unavailable object storage returns 503 `STORAGE_UNAVAILABLE`. The UI keeps the active session in an error state rather than silently overwriting it.
- The local demo and isolated test stack are separate. No production deployment or go-live work is included.

## Verification

The visual check covered admin accounts/statistics/observation, teacher class/statistics, and student progress/submission detail at 1440×900 and 390×844. The cramped mobile admin filters and teacher class form were corrected. This is a functional layout check, not a visual redesign.

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | PASS |
| `npm test` | 50/50 pass in 12 files, including pages beyond the earlier 20/100 limits. |
| Teacher problem search follow-up | API academic suite 9/9, web lint/typecheck, unit 50/50, focused Playwright exam management 2/2 on a separate Compose project. First Playwright run used a wrong pagination button label; corrected to the rendered label and rerun passed. |
| Isolated Compose API and web build | PASS. Existing Vite warning: main JS chunk is about 4.13 MB. |
| Playwright against isolated Compose | 23/23 full pass, including trace-only and post-snapshot recovery, admin/teacher/student flows, result visibility and mobile layout assertions. |
| Playwright against running demo | Existing teacher/student test accounts: Python/C++ practice Run and Submit both `ACCEPTED`; mobile exam result deferred and hidden testcase I/O absent. After user-approved local admin password reset: 6/6 admin tests passed on the running demo (accounts, retention reason, reset, observation/trace export, statistics, filters). Teacher and student requests to admin statistics returned 403. Seven admin tabs were visually checked at desktop/mobile sizes without page-level horizontal overflow. |
| API/worker Compose E2E | 7/7 pass via API port; Python 3 and C++17 Run/Submit included. A prior run used the web port for `/health`, which serves HTML; rerun on the API port passed. |
| Backend regression | Previous full baseline: 614/614. Current run: 587 passed initially; 5 files failed because the runner defaulted to non-test Redis/MinIO ports. All 5 were rerun against isolated services: queue 6/6, remaining four files 57/57. Latest academic/trace rerun: **115/115**, including a snapshot plus trace gap and invalid UTF-16 split. No unresolved test failure. |

The isolated Compose projects `codex-full-regression` and `codex-acceptance` were stopped with `docker compose down` (without `-v`); their test volumes remain. Temporary acceptance configs and specs were removed. The demo project remains running.

## Consolidation verification (2026-12-06)

- `D:\SPNC` is checked out on `main`, fast-forwarded from `origin/main`, then merged with `codex/student-home-route-fix` without conflicts at `b60c700`. The local branch is 12 commits ahead of `origin/main` pending remote synchronization.
- Root web dependencies were installed with `npm ci`; `npm run lint`, `npm test -- --reporter=dot` (54/54), and `npm run build` passed from this merged checkout. The main JavaScript chunk remains about 3.99 MB (1.05 MB gzip), near the configured warning limit.
- A disposable PostgreSQL service, separate from demo data, was used for `scripts/ci/regression.sh all`: 629 tests in 51 files passed. Python `compileall` and regression mapping passed. The repository has no configured backend lint command in its CI workflow.
- The merged-root Vite server is serving `http://127.0.0.1:5173`; API `/health` and `/ready` report healthy/ready. Browser checks on teacher and three student tabs confirmed teacher reload recovery, live session observation, V1 signals, optional input/output descriptions and edit logging, and student Python practice Run/Submit with a hidden testcase result withheld.
- The observed idle alerts are expected windowed signals: one distinct dedup key per five-minute interval (W1…W14) in a long idle episode, as specified in docs/33 §4.1; they are not duplicate rows for the same window.
- The admin path was not re-authenticated in this final browser pass; earlier admin acceptance is recorded above. No production/public deployment was performed. G1.1 and G1.2 remain hard go-live gates.

## Local demo

The existing `spncpythondemo20261031` project now runs the current API image on API/worker/reconciler/signal-scheduler/exam-scheduler and the current web image. PostgreSQL, MinIO, Redis and backup containers remained running; no data volume was removed or recreated. The pre-recovery images are preserved as `spnc-api:demo-before-recovery-20261031` and `spnc-web:demo-before-recovery-20261031`; the immediately previous API image is `spnc-api:demo-before-gap-fix-20261031`. After the gap fix, `http://127.0.0.1:32777/` returned HTTP 200; `http://127.0.0.1:32776/health` and `/ready` returned `ok`/`ready`. Live OpenAPI includes both new routes. Direct demo acceptance with the existing teacher/student test accounts covered desktop/mobile navigation, Python/C++ Run and Submit (both `ACCEPTED`), a published mobile exam with deferred result visibility, and absence of hidden-test data in the student view. Five representative teacher/student pages and seven admin tabs were visually inspected at 1440×900 and 390×844; page-level horizontal overflow was absent. Acceptance runs added clearly labeled demo test data and removed nothing. The existing admin password was reset with explicit user approval because the bootstrap value in `.env` was no longer valid; its old refresh sessions were revoked and the maintenance action audited. The new credential is delivered directly to the user, not stored in this document.

## Release boundary

Local three-role functional acceptance is complete. Before a lock: review the uncommitted diff and decide whether this recovery boundary is sufficient. Do not commit, open a PR, merge, or tag from this task.
