# Free public pilot on OCI

This is a **temporary public demo** setup for synthetic accounts and data. It runs the real
SPNC API, login, editor, trace, teacher observation and judge. It does not make the current
local development Compose stack production-safe. Do not invite real students or store real
student data until the two G1 gates in `docs/ROADMAP.md` are complete.

## Free-tier layout

Use two Ubuntu ARM64 OCI Ampere A1 VMs in the tenancy's home region:

| VM | Allocation | Services |
|---|---:|---|
| Core | 1 OCPU, 6 GB RAM | Web, API, PostgreSQL, Redis, MinIO, schedulers, backup |
| Judge | 1 OCPU, 6 GB RAM | Judge worker only; gVisor (`runsc`) for student code |

OCI documents up to 2 OCPUs and 12 GB RAM total for Always Free A1, plus 200 GB combined block
storage and 20 GB object storage. This is a constrained pilot: one judge worker processes jobs
one at a time, so ten students can have accounts but simultaneous Run/Submit requests queue.
Free capacity is not guaranteed in every home region; idle free compute may be reclaimed.
Choose the home region carefully (Singapore is closest to Vietnam when available).

Official limits: <https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm>

## Network layout

- Put both VMs in the same VCN. Give the core a private IP; record it as `CORE_PRIVATE_IP`.
- Allow SSH only from the operator's IP. Allow TCP 5432, 6379 and 9000 to the core private IP
  **only from the judge VM's private IP**. Do not expose those services to a public subnet.
- The quick tunnel connects outward from the core VM, so no public HTTP or HTTPS ingress rule is
  needed. The generated URL is public and anyone with it can reach the SPNC login page; only
  accounts created in SPNC can sign in.
- Keep the judge VM separate. Its Docker socket is local to that disposable VM; never enable the
  `local-only-unisolated-judge` Compose profile on the core VM.

## Prepare the core VM

1. Install Docker Engine and Compose v2 on the Ubuntu ARM64 VM. Clone the approved release
   checkout, not a moving working branch.
2. Copy `.env.example` to `.env`. Replace every `CHANGE_ME` entry with fresh random values and
   set `CORE_PRIVATE_IP` to the core's private IP and `SPNC_API_IMAGE=spnc-api:pilot`. Do not
   copy the local `.env`, local database volume, local backup directory or local demo accounts.
3. Build the API image on the core VM:

   ```bash
   docker compose -f docker-compose.yml -f deploy/oci/docker-compose.core.yml build api migrate
   ```

4. Start the core and temporary public HTTPS tunnel:

   ```bash
   docker compose \
     -f docker-compose.yml \
     -f deploy/oci/docker-compose.core.yml \
     -f deploy/oci/docker-compose.quick-tunnel.yml \
     up -d
   docker compose \
     -f docker-compose.yml \
     -f deploy/oci/docker-compose.core.yml \
     -f deploy/oci/docker-compose.quick-tunnel.yml \
     logs -f cloudflared
   ```

   Copy the `https://…trycloudflare.com` URL from the tunnel log. It changes if the tunnel is
   recreated and has no uptime guarantee. Cloudflare documents quick tunnels as testing and
   development only: <https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/>.

5. Create the first administrator using the password in `.env`:

   ```bash
   docker compose -f docker-compose.yml -f deploy/oci/docker-compose.core.yml \
     exec api python -m app.cli create-admin --username pilot-admin --email pilot-admin@example.org
   ```

   Sign in through the public URL and change the bootstrap password immediately. Create one
   teacher and ten distinct synthetic student accounts from the admin UI. Do not share the
   administrator account with testers.

## Prepare the judge VM

1. Install Docker Engine and verify `runsc` is registered as the `runsc` runtime. Follow
   `docs/RUNBOOK.md` §8 and confirm `docker run --rm --runtime=runsc python:3.10-slim ...` works.
2. Create the least-privilege `spnc_judge` database role using `deploy/sql/judge_worker_role.sql`.
   Create a MinIO identity with read-only access to the snapshot bucket.
3. Build the exact same approved source revision's API image on the judge VM and tag it
   `spnc-api:pilot`. Create a private `.env` with:

   ```bash
   docker build -t spnc-api:pilot ./apps/api
   ```

   ```dotenv
   SPNC_API_IMAGE=spnc-api:pilot
   JUDGE_DATABASE_URL=postgresql://spnc_judge:<secret>@<CORE_PRIVATE_IP>:5432/<POSTGRES_DB>
   JUDGE_REDIS_URL=redis://<CORE_PRIVATE_IP>:6379/0
   JUDGE_S3_ENDPOINT=<CORE_PRIVATE_IP>:9000
   JUDGE_S3_ACCESS_KEY=<readonly_minio_user>
   JUDGE_S3_SECRET_KEY=<readonly_minio_secret>
   S3_BUCKET=spnc-snapshots
   JUDGE_S3_SECURE=false
   ```

4. Start only the isolated judge worker:

   ```bash
   docker compose -f deploy/judge-host/docker-compose.yml up -d
   ```

5. Verify Python and C++ Run and Submit on the public demo. Confirm containers use `runsc`,
   student code has no network, and hidden tests/results remain server-side.

## Boundary before real students

This temporary setup is for **synthetic users and test content**. Before real students use it,
complete and record both hard go-live gates in `docs/ROADMAP.md`: encrypted off-host backup with
a restore drill, and tested alerts for backup, service readiness, daemon freshness, judge queue
and disk thresholds. Also review the release candidate, run the full test suite and name an
operator who can respond during the pilot.

The two free VMs are not high availability, the quick tunnel URL is temporary, and the single
worker queues code runs. This layout is not suitable for a scheduled exam or a reliability
commitment.
