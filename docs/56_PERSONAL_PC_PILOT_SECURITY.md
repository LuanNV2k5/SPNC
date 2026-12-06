# Personal PC pilot — security plan

> **Status:** Planning only. No public tunnel or student access has been enabled.

## Suitability

The checked Windows 11 PC has 16 GB RAM, 16 logical CPU threads, and Docker Desktop currently
reports an 8 GB Linux VM limit. That is enough to try a small supervised pilot, subject to the
actual Internet upload speed and the laptop staying powered and awake. It is not a reliable
always-on server and has no availability guarantee.

The machine reports the Windows Home Single Language edition. Microsoft does not include the
Hyper-V role in Windows Home. A separate Linux judge VM therefore needs another supported
hypervisor path (for example, VirtualBox, which must be validated on this machine) or a separate
judge host. Docker Desktop's WSL2 engine alone is not the isolated judge VM required by this
project.

## Required layout

1. **Windows host:** keep Windows Defender Firewall enabled, install security updates, use a
   strong Windows sign-in and screen lock, enable device encryption if supported, and keep the
   laptop on power with sleep disabled only while the supervised pilot is running.
2. **Core stack:** run the web, API, database, Redis, object storage and schedulers in a fresh
   Compose project with new secrets and empty volumes. Do not import `.env`, database volumes,
   backups or accounts from the local demo.
3. **Judge VM:** run only the worker on a separate disposable Linux VM with its own Docker daemon
   and gVisor (`runsc`). Do not mount the Windows filesystem or core Docker socket into it. Keep
   shared folders, clipboard, drag/drop and USB integration disabled. Give the worker only its
   restricted database identity, read-only snapshot storage credentials, and private-network
   access to the core services it requires.
4. **Public route:** use Cloudflare Tunnel from the core to the local web service. Do not create
   router port-forwarding rules. Do not publish Docker, SSH, RDP, API, Postgres, Redis, MinIO,
   metrics or development-server ports to the Internet. A Quick Tunnel is temporary: its hostname
   changes when recreated, it has no uptime guarantee, and anyone with its URL can reach the
   login page.
5. **Accounts:** bootstrap a fresh administrator, change its bootstrap password immediately, and
   create individual teacher/student test accounts. Never share the admin account or reuse the
   local demo credentials.

The local `docker-compose.yml` worker mounts `/var/run/docker.sock`; the project runbook warns
that this is effectively host-root access. Never expose that all-in-one worker publicly. Docker
also warns that anyone controlling a Docker daemon can obtain root-level control of its host.

## Required checks before inviting real students

- Validate the separate VM and gVisor on this exact machine. Run Python and C++ Run/Submit smoke
  tests and confirm the worker uses `runsc`, code containers have no network, and memory/CPU/time
  limits apply. Stop if the VM path or gVisor cannot be verified.
- Restrict the VM-to-core path to the worker's database, Redis and snapshot-storage needs. Keep
  the public app and the worker's administration interfaces separate.
- Complete the project's hard G1 gates: automatic encrypted backup off the PC with a successful
  restore drill, and tested alerts for backup failure/staleness, `/ready`, stale daemons, judge
  queue and disk thresholds. See `docs/ROADMAP.md` §3.
- Test from a device outside the home network, inspect firewall/router rules, verify login and
  role permissions, and confirm no hidden testcase data or credentials are returned to students.
- Agree on what trace/code data may be collected and who can view it. The teacher observation
  feature stores sensitive student work and activity traces; keep the first run synthetic until
  the data owner approves the real-data boundary.

## Operational limits

- The PC must remain on, connected to the Internet and not asleep. A power cut, Windows update,
  Docker Desktop restart, Wi-Fi/router outage or tunnel restart interrupts access.
- A Cloudflare Quick Tunnel is suitable only for a temporary test URL. Its link changes on
  restart; anyone who receives it can reach the SPNC login page. SPNC credentials remain required.
- Ten student accounts do not imply ten simultaneous code runs. One judge worker processes jobs
  serially; expect a queue. Do not use this laptop setup for a timed exam or a reliability promise.
- This plan has not enabled the tunnel, created the VM, configured backups/alerts, opened router
  ports, deployed a release or invited users.

## References

- [Microsoft: Hyper-V requirements](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/install-hyper-v)
- [Docker: Engine security](https://docs.docker.com/engine/security/)
- [gVisor: security overview](https://gvisor.dev/docs/architecture_guide/intro/)
- [Cloudflare: Tunnel fundamentals](https://developers.cloudflare.com/tunnel/concepts/)
- [Cloudflare: Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
