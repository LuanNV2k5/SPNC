# From local demo to production — work breakdown

Status: planning inventory, 2026-10-31. This file does not authorize a production release. The running demo is for test data. The uncommitted handoff is documented in [53_LOCAL_FUNCTIONAL_HANDOFF.md](53_LOCAL_FUNCTIONAL_HANDOFF.md); phase ordering and the hard G1 gate are in [ROADMAP.md](ROADMAP.md).

## 0. Close the current local release candidate

1. Owner finishes checking admin, teacher and student functions on the current demo; record defects with route, role, steps and request ID. Fix any confirmed defect and rerun its regression. The new teacher problem search is currently on an isolated stack, not on the demo.
2. Review the entire uncommitted diff, including C++ judge, account/observation/statistics, trace recovery and problem search. Remove only temporary test artifacts; keep user work. Decide the recovery boundary for trace gaps and unsent edits. Run the full backend, web, API/worker and browser suites once against the final candidate.
3. Update the local demo only after the owner finishes this check. Rebuild API/web and any affected worker, verify `/health`, `/ready`, all three roles, Python/C++ Run and Submit, result visibility and hidden-test redaction. Keep a rollback image and preserve volumes.
4. With release authorization, commit the reviewed changes, open PR, run CI and branch protection, merge and lock a version tag. Until authorized, keep this worktree uncommitted. Produce a changelog and schema/API compatibility note. No migration was added by the problem-search follow-up.

## 1. Decide the real environment

1. Owner chooses hosting provider/region, public domain, expected simultaneous students/classes/exams, budget, availability target, support contact and who can approve releases. Confirm the existing recovery targets (RPO 24 h, RTO 4 h in RUNBOOK §9) are acceptable.
2. Choose the production topology: core web/API/PostgreSQL/Redis/object storage plus a separate judge VM or VMs. Document CPU, RAM, disk, storage growth, network paths and scaling thresholds. The local `docker-compose.yml` is demo/development only: its worker mounts the Docker socket.
3. Establish dev/staging/production configuration and distinct accounts, databases, buckets, keys and domains. Keep real data out of staging unless it is anonymized and approved.

## 2. Build the production runtime

1. Provision hosts, persistent storage, private network and firewall. Expose only the public HTTPS endpoint; keep PostgreSQL, Redis, object storage, metrics and Docker management private. Set DNS, TLS certificate renewal, UTC time synchronization and a same-origin reverse proxy for web plus `/api` and WebSocket.
2. Create versioned API/web/backup images from a pinned release, a production Compose override or equivalent service definitions, restart policy and `/ready` healthcheck. Run Alembic as a controlled one-shot step before the API; verify upgrades and a rollback plan for application and schema compatibility.
3. Place secrets outside source control; issue unique production signing, database, Redis, object-storage, admin bootstrap and judge credentials. Grant each service only the secrets it needs, rotate demo/default values, restrict access to configuration and document rotation and emergency revocation.
4. On dedicated judge hosts, install and verify gVisor `runsc`, apply `deploy/sql/judge_worker_role.sql`, use a read-only snapshot bucket identity, restrict outbound network, and run `deploy/judge-host/docker-compose.yml`. Never mount the host Docker socket into the core stack. Verify sandbox CPU/RAM/time/filesystem/network limits, Python/C++ results and worker fencing under retry.

## 3. Data protection — hard gate G1.1

1. Choose backup destination, encryption key custody and retention. Automate encrypted off-host copying of each PostgreSQL plus snapshot-blob backup set, verify checksums and record copy success/failure. A backup on the same host alone is insufficient.
2. Restore from the off-host encrypted copy into an empty staging environment. Check alembic revision, row counts, snapshot hashes, login and re-judging; record actual recovery time against the RTO. Repeat after schema, storage or backup-tool changes. Practice key-loss and restore-operator access.
3. Decide and configure production data retention. After a verified backup, enable the scheduled purge, test exam retention holds, and audit deletion. Specify lifecycle for backups, exported traces and audit logs; document what can be recovered after purge.

## 4. Monitoring and response — hard gate G1.2

1. Collect API `/ready`, daemon freshness metrics, queue depth, worker outcomes, backup status and disk capacity. Route alerts to a named human for failed/stale backups (>26 h), stale daemon ticks, unavailable dependencies, sustained queue growth and disk 70%/80%. Test an alert by causing a controlled failure and acknowledging the notification.
2. Centralize structured logs using `request_id`, limit access, redact secrets and set log retention. Build dashboards for latency, errors, judge duration/failure, queue depth, storage and backup freshness. Write operational runbooks for outage, stuck jobs, storage failure, restore, secret compromise and judge isolation.

## 5. Security and capacity acceptance

1. Review backend authorization for ADMIN/TEACHER/STUDENT on every sensitive route, ID ownership, result visibility and hidden test data. Check auth throttling, refresh rotation, password reset, admin audit, CSRF/CORS assumptions, security headers, TLS and dependency/image vulnerabilities. Run a manual abuse review around trace ingestion and code execution.
2. Load test realistic concurrent exam starts, typing traces/checkpoints, WebSocket observation, Run/Submit in both languages, storage and scheduler load. Measure p95 latency, judge wait time, CPU/RAM/disk and database growth; set capacity limits and add judge workers or indexes where evidence requires. Test queue and storage interruption, worker crash, retry/idempotency, and recovery without lost or duplicated scores.
3. Run full CI and staging E2E with desktop/mobile, all roles, error cases, recovery across devices, permissions, result policy and hidden-test redaction. Include a staging restore drill and a production-shaped smoke test. Fix all release-blocking findings, then freeze the release candidate.

## 6. Deploy and cut over

1. Record release version, artifacts, environment checklist and approved maintenance window. Back up before deployment. Provision production with no demo users/data, run migration, create the first admin and force password change. Configure TLS/DNS and start the core stack, then isolated judge workers.
2. Check probes, storage, queue, scheduler freshness, backup job and alerts. Perform limited smoke tests with test accounts: admin account management, teacher class/problem/exam, student enrollment and practice/exam, Python/C++ Run and Submit, trace/snapshot recovery, hidden-result policy and trace export. Remove only designated smoke data according to the data policy.
3. Enable real accounts in stages. Monitor errors, queue, resource use and alerts during the first exam; keep a rollback decision point and on-call operator. If migration makes code rollback unsafe, restore a compatible backup or use a forward fix according to the runbook. Record the go-live decision with the G1.1/G1.2 lock evidence.

## 7. Operate after first users

1. Review alerts and backups daily; rehearse restores periodically; patch OS/dependencies/images; rotate credentials; review access and audit logs. Recheck capacity before large exams.
2. Plan later scale work from measurements: trace partitioning, cold trace export, audit expiry, richer metrics/dashboards and additional judge VMs. Revisit retention and privacy obligations with the real deployment location and data policy.

The exact cloud commands, cost and legal/privacy obligations depend on the provider, region and data owner choices in §1. This plan defines the work and acceptance evidence before those choices are made. Reference architecture and operation details: [RUNBOOK.md](RUNBOOK.md) §§8–11, [ROADMAP.md](ROADMAP.md) G1, [PROJECT_RULES.md](PROJECT_RULES.md).
