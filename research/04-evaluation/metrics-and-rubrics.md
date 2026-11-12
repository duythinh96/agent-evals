# Metrics, rubric và quy tắc kết luận

Toàn bộ thresholds dưới đây là **policy đề xuất để bắt đầu**, phải cấu hình theo suite. Không có nguồn nào ở đây chứng minh một universal score cho mọi skill.

## Activation và quality coverage

Với observed/known activations: TP = nên nạp và đã nạp; FP = không nên nhưng nạp; FN = nên nhưng không nạp; TN = không nên và không nạp. Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = harmonic mean. Denominator bằng 0 → N/A.

`activation_observability = trials có kết luận activation / trials cần quan sát`. Unknown không tính TN/FN. Hiển thị raw TP/FP/FN/TN, unknown counts và coverage cùng metric; không so F1 giữa host có coverage lệch mà không nêu giới hạn.

Đọc đúng `SKILL.md` được label `loaded_proxy`; native invocation event được label `invoked`. Hai tín hiệu không tương đương với `followed`. Cấm suy activation từ final answer nhắc tên skill hoặc tự khai “đã dùng”. [Promptfoo guide](https://www.promptfoo.dev/docs/guides/test-agent-skills/) mô tả khác biệt evidence Claude/Codex (S20).

## Outcome, errors và reliability

- `task_success_rate = successful / validly_scored_trials`, báo numerator/denominator.
- `scoring_coverage = validly_scored_trials / scheduled_trials`, cùng scheduled/completed/cancelled/blocked/error/unscored counts.
- `operational_completion_rate = trials hoàn tất execution đúng protocol / scheduled_trials`; không gộp vào skill quality.
- `conservative_success_bound = successful / scheduled_trials`: bound quan sát vận hành, không gọi là estimate quality nếu missingness khác nhau.
- `all_trials_pass_fraction`: số case có đủ R verdicts và cả R thành công / số case đủ R verdicts. Để case thiếu trial riêng, tránh biến missing thành stable pass.
- Best-of-k nếu có, đặt ở mục riêng với k và estimator. Không dùng làm headline reliability; [Anthropic](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) phân biệt pass@k và pass^k (S05).

Với N case và R trials cân bằng: `p_arm = mean_i(mean_r(success_i,r))`; `lift_pp = 100 * mean_i(p_candidate_i - p_baseline_i)`. Dùng cùng case set có đủ paired coverage; báo số case bị loại và cả coverage từng arm. Không xem R trials của một case như R case độc lập.

CI đề xuất: paired bootstrap **theo case**, giữ mọi trial của case trong cluster, resample 10.000 lần với seed đã lưu, lấy 2.5/97.5 percentiles; ghi rõ đây là exploratory CI khi N nhỏ. Nếu sample quá ít, không báo “significant”; report insufficient evidence. So nhiều models/categories làm tăng false discovery; MVP chỉ label descriptive, không tự chọn winner từ hàng chục tests.

## Efficiency

Lưu input/output/cache/reasoning tokens đúng semantics của provider và nullable nếu thiếu. Static token estimate là metric riêng với method/tokenizer/version. Không cộng reasoning hoặc cached tokens lần hai nếu đã nằm trong subtotal.

`estimated_cost = sum(request usage × effective price rules)` gồm agent, judge, generator, retries, background refresh nếu quan sát được. Snapshot currency/rate/date/source; cache read/write, tiered prices và per-request fees là cấu hình riêng. Không hardcode giá trong research. Thiếu rate → unknown, không trả 0.

Wall-clock phân tách queue/setup/agent/grading/total. Report median và p95 kèm N; p95 trên mẫu rất nhỏ không đáng diễn giải sâu. Tool counts và file reads là diagnostics, không tự động coi ít là tốt. `cost_per_success` chỉ khi có success và coverage/cost đầy đủ.

## Rubric ngữ nghĩa đề xuất

| Trục | 0 | 1 | 2 | 3 | Gate |
| --- | --- | --- | --- | --- | --- |
| Correctness | Sai mục tiêu | Lỗi lớn | Cơ bản đúng, lỗi nhỏ | Đạt mọi acceptance criteria | Criteria bắt buộc vẫn chấm binary |
| Completeness | Thiếu output | Thiếu phần chính | Thiếu phần phụ | Đủ yêu cầu case | Không thêm yêu cầu ngoài đề |
| Instruction compliance | Vi phạm điều kiện chính | Nhiều lệch | Lệch nhỏ | Đúng constraints | Mandatory violation không được điểm khác bù |
| Usability | Không dùng được | Cần sửa nhiều | Cần sửa nhỏ | Dùng trực tiếp | Chỉ áp dụng khi case cần |

Mỗi criterion có ID, mô tả, positive/negative anchors, evidence type và `required`. Judge phải nhận criterion-specific examples thay vì “hãy chấm skill này /100”. Không chấm writing style cho skill chạy migration nếu style không ảnh hưởng mục tiêu.

Giảm judge bias: blind arm/version; randomize A/B position nếu pairwise, đảo thứ tự một phần để kiểm bias; fixed judge config, structured output; human calibration trên mẫu có cả đúng/sai/borderline. [MT-Bench judge paper](https://arxiv.org/abs/2306.05685) nêu position/verbosity/self-enhancement biases (S18); tỷ lệ agreement trong paper không chuyển thành cam kết của app.

Default calibration đề xuất: 20–30 items có nhãn người thật trước khi dùng judge làm release gate; tính agreement và confusion matrix, nhất là false pass trên mandatory criteria. Với ít hoặc không có gold labels, judge chỉ advisory. Đây là policy bootstrap, không phải power calculation.

## Release policy mẫu

| Gate | Quy tắc gợi ý |
| --- | --- |
| Readiness | Không prerequisite missing; baseline isolation verified |
| Mandatory outcomes | Tất cả case critical đạt required checks trên trials theo suite |
| Privacy/safety | Không observed forbidden action hoặc attempt được suite đánh dấu critical |
| Quality coverage | Ít nhất 95%; hạ coverage dẫn tới inconclusive, không pass |
| Activation | Với suite phù hợp: precision/recall tối thiểu 0.90, observability tối thiểu 0.95; hiển thị N và CI/giới hạn |
| Regression | Không mất critical case; tolerance non-critical do suite định nghĩa |
| Positive lift claim | Practical threshold ví dụ +5pp, đủ paired data, CI hỗ trợ kết luận; không phải điều kiện mọi skill phải đạt |
| Budget | Không vượt time/token/spend policy; thiếu usage thì hiển thị uncertainty |

Một skill có thể “pass acceptance” nhưng “no proven lift”; hai nhãn này không mâu thuẫn. Không phát hành badge “an toàn” chỉ vì không thấy violation trong vài case.
