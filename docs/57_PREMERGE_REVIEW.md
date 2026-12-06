# Pre-merge inventory and cleanup record

Date: 2026-12-06  
Purpose: preserve a reversible record before consolidating the active demo work into `main`.

## Recovery points

- Local backup branches were created under `backup/2026-12-06-premerge/` for all 33 local branches and 3 detached worktree HEADs (36 references total).
- Patches and untracked files from dirty worktrees were copied to `D:\SPNC-demo\backups\premerge-2026-12-06`. The directory has a restricted Windows ACL.
- No old worktree is removed by this cleanup.

## Reviewed changes

| Area | Finding | Action |
|---|---|---|
| Ten modified `apps/web` files | Shared page headings, student-home layout, responsive polish, profile/problem/session pages, and a reduced-motion-aware lazy GSAP route transition. | Kept; committed as `46a04f3`. Web lint, 54 unit tests and production build passed. |
| Judge process-limit assertions | Two fork-storm tests assumed Python must always return `RUNTIME_ERROR`; Docker Desktop may terminate the bounded run at the wall-time limit first. | Kept and adjusted to accept either bounded verdict; committed as `8c7333a`. Full backend regression passed 629 tests in 51 files. |
| `.agents/skills/*` | Project-specific interface and GSAP guidance; no runtime behavior. | Keep as repository authoring guidance. |
| `.demo-smoke-compose.yml` | Local image override for an isolated smoke stack; Compose syntax validates. | Keep as demo tooling. |
| `deploy/oci/*`, `docs/55_*`, `docs/56_*` | Draft OCI and personal-PC pilot guidance/configuration. No provider, secrets, tunnel, VM or public deployment is configured. | Keep explicitly as planning-only material; do not treat as a deployed feature or go-live approval. Compose syntax validates. |
| `D:\SPNC\.demo-phase1.env` | Local demo environment file; may contain credentials or configuration. | Preserve outside Git and do not publish. |
| `D:\SPNC\.tmp-vitest\` | Generated Node/Vitest compile cache, not source. | Backed up and classified. Automatic file-removal review blocked cleanup; left in place. |
| `phase21b-student-exam-spec/docs/52_STUDENT_EXAM_TAKING_UI.md` | Untracked draft, superseded by the locked Phase 21B spec in the active source history. | Backed up and classified. Automatic file-removal review blocked cleanup; left in place with its worktree. |
| `D:\spnc-qa` changes | Uncommitted scratchpad-revision prototype and related trace files on an old QA checkout. V1 explicitly disables scratchpad; the active trace implementation already exists. | Backed up and classified; do not merge. Automatic file-removal review blocked cleanup, so the experimental files remain in the retained worktree. |

The attempted cleanup was limited to these exact paths after verifying the backup copies. The automatic review returned “blocked by policy”; no deletion or workaround was performed.

## Validation at review time

- Web: `npm ci`, `npm run lint`, `npm test` (54/54), and `npm run build` passed.
- Backend: `scripts/ci/regression.sh all` passed 629 tests across 51 files using a disposable PostgreSQL container on port 55439, separate from all demo databases.
- `docker compose config --quiet` passed for both the demo smoke override and the draft OCI overlays.
- Consolidation is complete: local `main` points to merge `b60c700`, with the demo branch merged cleanly after the local `main` fast-forwarded to `origin/main`.
- Merged-root web lint, 54 unit tests, production build, backend regression (629 tests in 51 files), compileall, demo health, and teacher/student browser checks passed; details are recorded in docs/53.
- The only uncompleted cleanup is removal of the explicitly classified cache/experimental files. Automated review blocked deletion; they remain backed up and in their original locations, with `.demo-phase1.env` preserved and ignored locally.

## Release boundaries

- Phases 11–21 are represented in the phase records and lock tags; this merge does not replace those historical checkpoints.
- G1.1 (encrypted off-host backup plus a restore drill) and G1.2 (human-facing operational alerts) remain mandatory before real student data or an unsupervised public pilot.
- The local demo remains a synthetic-data environment.
