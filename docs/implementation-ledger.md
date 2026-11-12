# Execution ledger — research/09-implementation-plan/README.md

Implementation started 2026-11-11 on feat/private-skill-evaluator.

Ruling: keep this checkout and create a feature branch rather than relocate untracked research to a new worktree — preserves the user's shared workspace and research — costs less isolation if another editor works concurrently.
Ruling: use focused package modules under packages/ and a single npm project rather than many empty package manifests — same contracts and boundaries, simpler local installation — may require workspace extraction at larger scale.
Preflight: A1 schemas feed planner/import/storage/adapters; use one runtime schema and shared types. A4 states and B2 quota must be atomic. A6 HostAdapter runner owns trial lifecycle; Promptfoo grades only, never schedules duplicate trials. C1 consumes same grant/usage contract. A5 report is canonical for UI and exports.
Environment: Node 24.22.1, npm 11.19.1; installed CLIs Codex 0.167.1, Claude 2.1.322, Pi 1.1.0. Docker CLI installed; daemon initially unavailable. Postman 1.83.1 status crashes with OS keychain error; use local HTTP simulation tests without shared-cloud setup.
Ruling: single local service owns one run and two trials, rather than a distributed lease-based worker — matches the first single-user product and avoids duplicate scheduling — multiple app processes must not share a data directory.
Ruling: use Promptfoo public assertions in a restricted child process and keep native execution in core; NVIDIA remains optional — actual assertion API and four native protocol routes are exercised — NVIDIA-specific metrics are not provided.
Ruling: keep keys session-memory only — explicit secure fallback permitted by plan, no plaintext persistence — operator must re-enter keys after restart.
Ruling: Codex internal sandbox is bypassed only inside the externally restricted Docker container — nested bwrap failed on this Docker kernel; real tool execution then passed — never reuse that launcher on the host.
Ruling: runtime defaults to Node/shell, pinned agents, read-only inputs and 16 MiB output tmpfs — optional Python/Git installation hit a full pre-existing Docker store; no unrelated images/volumes/cache were deleted — skills requiring extra dependencies need a custom image after capacity is available.
Ruling: implementation commits group coherent application code rather than one commit per original task — preserves a buildable shared contract while keeping research separate — less granular initial bisect history.

## Implementation mapping

- A1: runtime Zod contracts and package/test setup; invalid/duplicate/unsafe input controls red→green.
- A2: immutable skill snapshot and bounded projection; symlink ancestor escape and container readability controls red→green; eval controls excluded from agent projection.
- A3: quick/benchmark/previous plans, seeded schedule, hashes; 3 vs 60 trial controls red→green.
- A4: SQLite records, restart interrupted status, transactional writes; local process serialization replaces distributed leases.
- A5: artifact/activation/Promptfoo/command graders, canonical metrics; candidate success separated from baseline failure by regression test.
- A6: authenticated localhost API, mock execution, local HTTP integration; no model calls for import/preview.
- B1: Promptfoo 0.125.1 public assertion API actually used; dependency audit overrides produce zero reported vulnerabilities. NVIDIA not installed or claimed measured.
- B2: memory profiles, canonical route relay, shared run budget, request quota and revoke; HTTP tests cover routing, auth, versioned hosted-tool denial, SDK beta query and retry quota.
- B3: disposable Docker networks/containers; output tmpfs and bounded frozen-process collection; real egress controls verified.
- B4: Codex native execution, successful tool call + skill read + output artifact using fake HTTP provider; internal sandbox incompatibility diagnosed and fixed inside Docker boundary.
- B5: text assertions in keyless/no-network child process, command grader in no-network container, optional advisory semantic judge. Human calibration and real-model judge acceptance pending operator data.
- B6: Codex end-to-end simulated-provider gate passes. Explicit paid-live command fails closed with missing inputs; no paid smoke claimed.
- C1: Claude, Pi OpenAI and Pi Anthropic native routes exercised with tool calls and independently graded artifacts. Pi error event is failure even if CLI process exits zero.
- C2: paired comparison/CI, private exports, append-only human review; small samples remain exploratory.
- C3: React UI skill/suite/provider/run/result/settings workflows; Playwright checks full mock run, evidence and credential browser storage; desktop/mobile screenshots inspected.
- C4: setup/run docs, OpenAPI export and offline/default CI; manual Docker job has no provider credentials. Provider-live and private-domain acceptance require operator-supplied keys/skills and are not marked verified.

## Verification record

Latest authoritative machine evidence: `docs/docker-verification.json`, test commands recorded in `docs/verification.md`. Full branch review pending until the final pass. No upstream API key or private domain fixture was supplied or used; simulated providers are labeled explicitly.
