# Implementation handoff

App implementation is now in the repository. The original plan's checkboxes are retained as a planning artifact rather than automatically marking every proposed command/path complete.

See [implementation ledger](../../docs/implementation-ledger.md) for A1–C4 mapping, decisions and verification limits; [root README](../../README.md) for running the application; [native test evidence](../../docs/docker-verification.json) for real CLI execution against simulated upstream providers.

Material choices: compact single-project modules, single-user/single-process scheduling, memory-only keys, native CLI Docker execution and Promptfoo assertion reuse. NVIDIA integration is optional, not claimed complete. Paid provider and private-domain quality acceptance remain separate from implementation and offline/simulated testing.
