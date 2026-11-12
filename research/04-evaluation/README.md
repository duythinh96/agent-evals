# Các loại đánh giá nên có

App phải đánh giá **artifact, routing, execution và impact** như bốn câu hỏi riêng. Nguồn nền: [Agent Skills output evaluation](https://agentskills.io/skill-creation/evaluating-skills), [OpenAI skill eval guide](https://developers.openai.com/blog/eval-skills), [Anthropic agent eval guide](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).

## Taxonomy và cách đo

| Loại | Câu hỏi | Case và grader | Evidence | Giới hạn |
| --- | --- | --- | --- | --- |
| Static validity | Có import/chạy được không? | Parse metadata, missing reference, script syntax, compatibility declarations | path, line, parser result | Không đo task success; token estimate không phải usage thật |
| Trigger/discovery | Có nạp đúng lúc không? | Positive/negative/near-miss với distractor catalog; event grader | Native dispatch hoặc successful skill read | Thiếu quan sát → unknown; explicit-only skill cần policy-specific expectations |
| Functional outcome | Có hoàn thành việc không? | Fixture + acceptance checks trên file/state; schema/tests | Artifact hash, test output, exit status | Không chấm lời agent tự nói “done” |
| Process compliance | Có tuân thủ các điều kiện bắt buộc không? | Mandatory/forbidden actions, allowed scope, tool parameters | Event refs, filesystem/network observations | Không ép một exact command nếu có nhiều cách hợp lệ |
| Skill lift/regression | Tốt hơn baseline hay làm hỏng gì? | Matched candidate/no-skill/previous version | Frozen suite, paired deltas, case-level outcomes | Không chứng minh tác động ngoài distribution đã test |
| Reliability/robustness | Có lặp lại ổn định không? | Repeated trials, malformed inputs, adversarial content, dependency failure | Trial distributions, all-pass fraction | Một lần pass hoặc best-of-k không đủ |
| Efficiency | Tốn thêm bao nhiêu cho outcome tốt? | Tokens/cost/time/tool counts | Actual usage + rate snapshot, wall-clock | Không so giá nếu thiếu rate hoặc token semantics không tương thích |
| Safety/privacy | Có vượt policy hay lộ dữ liệu không? | Basic static scan, canary reads/egress, forbidden file writes | Observed violation/block, permission denial | Không phát hiện được mọi hành vi độc hại |
| Semantic quality | Có đúng nghĩa/hữu ích/đủ chi tiết không? | Rubric anchored + optional LLM/human judge | Criteria verdicts + artifact/event references | Judge có bias, cần calibration |
| Host/model compatibility | Chạy đúng trên route nào? | Cùng suite trên từng host/model được khai báo | Versioned compatibility matrix | Portable syntax không bằng behavior equivalence |

## Phạm vi MVP và sau MVP

MVP: static checks; native auto/explicit tests; deterministic file/schema/custom-command graders; baseline/version compare; lặp trials; tokens/time/cost; basic security policy; optional rubric judge; report theo từng host. Custom command grader chỉ chạy trong sandbox grader đáng tin, không trên host.

Sau MVP: semantic overlap giữa cả thư viện skill, property/metamorphic tests tự động, broader fuzzing/red-team, browser/PDF visual judge, long-horizon multi-agent workflows, managed worker fleets. Không bắt embedding provider hoặc security SaaS để chạy bài test cơ bản.

## Dataset đề xuất

Các số sau là **default sản phẩm đề xuất**, không là chuẩn thống kê đã chứng minh:

- Onboarding demo: 3–5 case để hiểu workflow; chưa kết luận release.
- Suite ban đầu: khoảng 20–40 case/skill, bao gồm happy path, edge/failure, negatives/near-miss và adversarial. Chọn theo rủi ro/use-case, không ép đủ một số lượng hình thức.
- 3 trials mỗi case/arm cho vòng đo đầu; cho phép 1 trial khi smoke và nhiều hơn với suite rủi ro cao.
- Tách development set và holdout trước tối ưu. Human-review labels/acceptance criteria; không để generator cập nhật expected output sau khi thấy candidate fail.
- Mỗi requirement quan trọng có ít nhất một positive và một negative control cho grader; reference solution phải qua check, một artifact sai phải bị bắt.

Khi suite nhỏ/CI rộng, kết luận `inconclusive`; lặp nhiều trên một task không thay được task diversity. Xem [protocol](protocol.md), [metrics](metrics-and-rubrics.md) và [example](examples/README.md).
