# Pilot deployment spec — 10 students

> **Status:** Draft, not deployed. Intended for a small, supervised pilot. This does not
> approve a production launch or bypass the project go-live gate in `ROADMAP.md`.

> If the core is hosted on the operator's Windows PC instead of OCI, see
> [56_PERSONAL_PC_PILOT_SECURITY.md](56_PERSONAL_PC_PILOT_SECURITY.md) for the separate-judge,
> Windows Home and temporary-tunnel requirements.

## Goal

Put the current SPNC learning workflow on a public HTTPS address for a supervised pilot
with up to ten student accounts, one teacher and one administrator. Assume all ten students
may be active at the same time until a lower concurrency target is agreed. Use a clean,
separate environment and synthetic pilot data; do not copy the local demo database or its
test credentials.

## Required topology

- Public web/API entry point with TLS, one origin for the SPA, REST API and WebSocket.
- Private persistent PostgreSQL, Redis and object storage. Do not publish their ports or
  metrics to the internet.
- Code judging on a separate disposable VM with gVisor (`runsc`), restricted network access,
  and the least-privilege judge database/storage identities in `RUNBOOK.md` §8. The local
  `docker-compose.yml` worker mounts the host Docker socket and must not be exposed as the
  public judge service.
- Secrets supplied by the host's secret store or protected server environment, never committed.
- Fresh admin, teacher and student pilot accounts, distinct from all local demo accounts.

## Go-live gates for real students

Both G1 gates in `ROADMAP.md` §3 are mandatory before inviting real students:

1. Automatically copy every backup set off-host with encryption, keep the decryption key
   separately, and record a successful restore from that off-host copy.
2. Deliver and acknowledge alerts for stale/failed backup, unavailable `/ready`, stale daemon,
   sustained judge queue and disk thresholds.

Also complete the release-candidate review and CI described in `docs/54_PRODUCTION_READINESS_PLAN.md`:
authorization and hidden-test checks, HTTPS and security headers, restore drill, and Python/C++
Run/Submit smoke tests. Keep the pilot supervised and have a named operator available.

## Rollout sequence

1. Agree on provider/region, monthly budget, domain, concurrency and pilot operator.
2. Review and verify the current uncommitted worktree; produce a versioned release candidate.
3. Provision an isolated staging/pilot environment and judge VM; deploy with an empty database.
4. Run migrations, configure secrets, create fresh pilot roles, and run the three-role smoke test.
5. Complete G1.1/G1.2 and record the evidence before real student data is entered.
6. Invite up to ten students, monitor the first session, and retain a rollback point.

## Decisions needed before generating provider-specific deployment files

- Hosting provider and region (Singapore is a reasonable latency target for Vietnam, subject to
  provider availability and data-location requirements).
- Monthly spend limit. A no-cost static host is not sufficient for persistent PostgreSQL/object
  data plus isolated code execution and verified off-host backups.
- Domain name or approval to use a provider-assigned HTTPS hostname.
- Whether the ten students may run code simultaneously (assume yes for sizing).
- Name/contact of the person who will receive operational alerts and respond during the pilot.

## Current release boundary

The existing compose stack and local demo database are for development/demo use. The current
worktree has uncommitted changes; see `docs/53_LOCAL_FUNCTIONAL_HANDOFF.md`. No cloud provider,
production secrets, off-host backup destination, alert recipient, domain, or public pilot
database has been configured by this draft.
