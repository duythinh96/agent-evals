# Step 04 — Chốt phép đánh giá

Căn cứ: Agent Skills evaluation, OpenAI skill eval guide, Anthropic agent eval guide, Inspect scoring policy, các paper SkillsBench/SWE-Skills-Bench/LLM-as-Judge. Source IDs S02–S05, S11, S16–S18, S25 tại [manifest](01-sources/sources.json).

Kết quả: [taxonomy](04-evaluation/README.md), [protocol](04-evaluation/protocol.md), [metrics/rubric](04-evaluation/metrics-and-rubrics.md), [mẫu suite](04-evaluation/examples/README.md).

Chốt deterministic outcome trước, model judge cho tiêu chí ngữ nghĩa; frozen holdout và paired comparisons; tách infra error khỏi skill failure. Điểm số thiếu coverage không được biến thành pass.
