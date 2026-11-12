# Công cụ hiện có: đo gì và có phù hợp private skills không?

Mức xác minh của bảng: **đã đọc tài liệu/README/design; chưa cài, chạy hoặc audit source implementation**. “Chạy local” là khả năng được mô tả, không cam kết mọi cấu hình không có egress.

| Tool / nguồn | Đối tượng và phép đo | Private/local | Điểm cần xác minh | Vai trò đề xuất |
| --- | --- | --- | --- | --- |
| [NVIDIA SkillEvaluator](https://docs.nvidia.com/skills/skillevaluator/) S14/S15/S35 | Quality, overlap, dataset generation, live with/without; Harbor sandbox | Có runtime local/container và model credentials | Experimental; Pi chưa được xác nhận; scanners/audits có thể gọi mạng | Spike backend ưu tiên số 1; không fork ngay |
| [Anthropic skill-creator](https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/SKILL.md) S19 | Tạo case, with/without/old version, review, cải thiện description | Workflow chạy qua agent; không đòi public skill | Host-specific workflow, data vẫn tới model | Học UX vòng lặp, import eval format có version |
| [Promptfoo Test Agent Skills](https://www.promptfoo.dev/docs/guides/test-agent-skills/) S20 | Claude/Codex version comparisons, skill-use assertion, deterministic checks, cost/latency | Có local execution; [data handling](https://www.promptfoo.dev/docs/red-team/troubleshooting/data-handling/) S21 nêu các đường remote | Telemetry/cloud helpers/generation cần kiểm soát; Pi adapter chưa xác nhận | Spike số 2 nếu cần assertion engine/export |
| [OpenAI plugin-eval design](https://raw.githubusercontent.com/openai/plugins/main/plugins/plugin-eval/references/technical-design.md) S22 | Static structure, budgets, code metrics, JSON result; có observed usage và benchmark extensions | Local-first; mode đo live cần credentials | Design gồm nhiều giai đoạn, không lẫn estimated-static và measured usage | Tham khảo schema; optional import static findings |
| [Inspect AI](https://inspect.aisi.org.uk/) / [sandbox](https://inspect.aisi.org.uk/sandboxing.html) S11/S23 | Dataset, solver/agent, tools, scorer, sandbox | Có cấu hình local/self-controlled | Cần bridge native CLI; Python runtime và integration effort | Tham khảo scoring/error model; backend nghiên cứu nâng cao |
| [DeepEval](https://deepeval.com/docs/data-privacy) S24 | LLM evaluation framework, có local storage và cloud riêng | Có telemetry mặc định/opt-out được tài liệu nêu | Chưa khảo sát từng metric hoặc native CLI support | Chưa chọn làm core; scope hẹp hơn nhu cầu orchestration |
| [fede0089/skill-eval](https://raw.githubusercontent.com/fede0089/skill-eval/main/README.md) S26 | Trigger, functional, repeated trials, optional baselines/history, judge | Local agent CLI execution | Host support và isolation cần chạy thử; pass@k dễ bị đọc sai | Học frozen-suite và comparison UX |
| [Alibaba skill-up](https://raw.githubusercontent.com/alibaba/skill-up/main/README.md) S27 | YAML cases, response/workspace checks, environments, custom engines | Local/CI, có Docker/runtime options | Custom Pi integration, egress, output/version contracts | Spike dự phòng khi custom engine giảm đáng kể chi phí build |
| [SkillsBench](https://arxiv.org/abs/2602.12670), [SWE-Skills-Bench](https://arxiv.org/abs/2603.15401), [ACES](https://arxiv.org/abs/2608.20614) S16/S17/S25 | Methodology/benchmarks: verifier và matched conditions | Có giá trị phương pháp; không cần đưa private skill vào leaderboard | Chỉ đọc abstracts, chưa audit harness hoặc reproduce | Học experimental design; tự viết case nội bộ |

## Những kết luận không nên bỏ qua

“Không dùng evaluator online” không đồng nghĩa phải xây evaluator từ số 0. Nhiều tool cho phép giữ suite và results tại máy riêng. Khác biệt sản phẩm có thể là **private-by-default workflow, evidence rõ, quản lý provider/key và native multi-host comparisons**, không phải thêm một rubric chấm Markdown.

NVIDIA gần nhu cầu nhất ở độ sâu live eval. [Tier 3 docs](https://docs.nvidia.com/skills/skillevaluator/tier3-live-evaluation) mô tả các host cụ thể và yêu cầu model protocol; đây là lý do phải probe route trước khi quảng cáo support. Chưa có cơ sở nói NVIDIA hỗ trợ Pi trực tiếp trong cấu hình đọc được.

Promptfoo đã có skill-specific guide, nên không xếp nó đơn thuần là prompt string evaluator. Tuy nhiên, evidence Codex load vẫn là proxy; app cần giữ nguyên mức chắc chắn này trong report.

OpenAI plugin-eval có cả static V1 và additions trong cùng design; không diễn đạt “hoàn toàn không có live mode”. Điều chưa được design đó chứng minh là full native end-to-end quality cho ba host mục tiêu.

## Build/reuse bằng quyết định có điều kiện

Các tiêu chí trong từng tool không nên bị nhập nhằng:

- NVIDIA Tier 3 mô tả `security`, `accuracy`, `skill_execution`, `goal_accuracy`, `behavior_check`, `skill_efficiency`; có phần deterministic trajectory và phần LLM judge. Các dimension/weights là thiết kế của tool, không là universal rubric. Security trace score không thay network enforcement. Tài liệu cũng mô tả judge fallback/retry policies; backend reuse phải khóa behavior này theo run manifest, không để model grading đổi âm thầm. [Tier 3](https://docs.nvidia.com/skills/skillevaluator/tier3-live-evaluation).
- Promptfoo guide dùng activation assertion, custom outcome assertions, cost/latency và version comparison. Skill-used, output correctness và efficiency là ba tín hiệu khác nhau. [Guide](https://www.promptfoo.dev/docs/guides/test-agent-skills/).
- Skill-creator đánh giá assertions theo case, baseline/old version, tokens/time và qualitative review; description optimization là vòng riêng. Không dùng description score thay functional outcome. [Source](https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/SKILL.md).
- Plugin-eval có structure/frontmatter/path/code checks và ba budget buckets trigger/invoke/deferred; static estimates cần đứng riêng actual observed usage. [Design](https://raw.githubusercontent.com/openai/plugins/main/plugins/plugin-eval/references/technical-design.md).
- Inspect cung cấp scorer primitives; người viết task vẫn phải định nghĩa expected outcome và quy tắc xử lý unscored. Không có “skill quality score” mặc định giải quyết domain correctness. [Scoring policy](https://inspect.aisi.org.uk/scoring-policy.html).

Chọn **app core riêng + native adapters**, chỉ xây orchestration tối thiểu cần thiết. Không viết model harness/terminal framework mới, không tự viết container runtime, không fork cả framework trước spike.

Trong P0, dùng cùng fixture để thử NVIDIA và Promptfoo: output reproducible, activation evidence, no-skill isolation, policy egress, cancel và import JSON. Nếu một backend đáp ứng contract và giảm phạm vi adapter/sandbox đáng kể, chuyển D07 sang bọc backend ấy. Nếu không, lưu lý do fail và tiếp tục direct adapter. Không vận hành hai orchestrator cho cùng một trial nếu không có boundary rõ.

## License và maintenance

[NVIDIA LICENSE](https://raw.githubusercontent.com/NVIDIA/SkillEvaluator/main/LICENSE) và [skill-creator LICENSE](https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/LICENSE.txt) công bố Apache-2.0 (S36/S37). Đây chỉ là kiểm tra nhận diện license ở artifact đó; trước reuse phải inventory dependencies, notices và file-specific licenses. Chưa làm legal assessment hoặc license audit cho tất cả tool.
