# How to write test suites for agent-evals

You are creating **test environments** for an Agent Skill that will be run by the Pi coding agent inside a Docker container.
Each test case is one folder `out/<skill>-<case>/`. Prompts are generated later from the seed prompt, so a case is mainly an
environment (workspace files) plus a way to check the outcome.

## Folder layout

```
out/<skill>-<case>/
  index.json        required, must match SCHEMA.json
  workspace/        files copied to /workspace (the agent's working directory). Keep it small (< 200 KB).
  checks/           optional scripts copied to /eval/checks; the agent under test never sees them
```

## index.json rules

- `schemaVersion`: 1. `skill`: exactly the skill name. `case`: kebab-case (a-z, 0-9, -). Folder name = `<skill>-<case>`.
- `prompt` (required): a realistic seed request a user would type. Do not mention "test" or the skill name.
- `description`: what the case covers and why.
- `promptGeneration.intent`: the user's goal in one sentence; `notes`: facts a prompt writer needs (file names, expected output).
- `expect.success`: deterministic checks only. Prefer:
  - `{ "type": "file_exists", "path": "out.md" }` (relative to /workspace)
  - `{ "type": "file_contains", "path": "out.md", "pattern": "regex" }`
  - `{ "type": "command", "run": "sh /eval/checks/verify.sh", "expectExit": 0 }` — runs in /workspace with sh; only POSIX sh, node 24, git, ripgrep are available
  - `{ "type": "output_matches", "pattern": "regex" }` against the agent's final reply
  Mark nice-to-have checks with `"optional": true`.
- `budget` (optional): `maxTokens`, `maxDurationSec`, `maxToolCalls` you would expect for a competent run.
- `limits.timeoutSec` (optional, default 600).
- Do NOT add `expect.process` for cases where the agent should follow the skill's normal workflow; process steps are extracted from SKILL.md automatically.
- DO add `"process": { "steps": [] }` under `expect` when the correct behavior is NOT the normal workflow (the skill must only ask a clarifying question, hand the request back, refuse, or answer without running its tools). Otherwise the skill's workflow steps are scored as missing and Process drops to 0 for a correct answer.
- Write `output_matches` patterns in the language the user prompts will use (the language of `prompt`); do not rely on exact wording, prefer language-neutral signals (a question mark, absence of links or tables) or patterns for each language the skill may reply in.

## What makes a good set of cases

- Cover the main job of the skill first (happy path), then variants: different input shapes, edge inputs
  (empty / malformed / large file) and a case where following every step of the skill matters.
- Each case must be solvable inside /workspace without network access or credentials.
- Checks must pass for a correct solution and fail for a wrong or missing one. Avoid checking exact wording.

See `example/` for a complete case and `SCHEMA.json` for the exact schema.
