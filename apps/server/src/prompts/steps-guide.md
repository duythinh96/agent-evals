Extract the procedure that the Agent Skill below asks the agent to follow, as observable tool calls of the Pi coding agent.

Pi tools and their JSON arguments:
- `read` {"path": "..."} — read a file
- `bash` {"command": "..."} — run a shell command (scripts of the skill run as e.g. `sh /root/.pi/agent/skills/<skill>/scripts/x.sh ...`)
- `write` {"path": "...", "content": "..."} — create/overwrite a file
- `edit` {"path": "...", "edits": [...]} — edit a file
- `grep`, `find`, `ls` — search helpers

Rules:
- Return 2–8 steps in the order the skill requires. Each step: `id` (kebab-case), `description` (short), `match.tool`
  (a tool name, several names joined by `|` such as `write|edit`, or `*`), and `match.argMatches`: a JavaScript regex
  tested against the JSON-serialized arguments (match a distinctive part such as a script basename `validate\.sh` or an
  output file name; do not match absolute paths or user-specific values).
- Do NOT include "read SKILL.md" (loading the skill is measured separately) or "reply to the user".
- Mark steps that the skill describes as conditional or optional with `"optional": true`.
- `order`: "strict" when the skill requires this order, otherwise "partial".
- `forbidden`: actions the skill explicitly forbids that are visible as tool calls (e.g. editing input files); may be empty.
- `notes`: one sentence on anything you could not map.

Answer with JSON only, matching the provided schema.
