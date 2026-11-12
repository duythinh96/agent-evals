# Lộ trình build và acceptance criteria

Đây là kế hoạch đề xuất cho giai đoạn implementation, không phải các mốc đã hoàn thành. Không ước tính tuần/ngày trước spike; số case/trials là workload cấu hình được, không cam kết thời gian hoặc chi phí provider.

Task cụ thể, file paths, interfaces, test commands và gates được triển khai thành [implementation plan](../09-implementation-plan/README.md). Offline/mock foundation được làm trước để có vòng phát triển không inference; reuse/native protocol spike vẫn phải qua trước live engine. Đây là sự chi tiết hóa roadmap, không phải bằng chứng đã thực hiện các mốc.

## P0 — Giải rủi ro bằng spike có giới hạn

**Đầu vào:** public synthetic skill/fixtures trong [examples](../04-evaluation/examples/README.md), provider profiles do operator cấu hình sau này, budget nhỏ do operator chọn. Không cần private skill thật để kiểm adapter.

| Spike | Câu hỏi phải trả lời | Evidence đầu ra | Điều kiện qua / hành động khi không qua |
| --- | --- | --- | --- |
| Version/protocol | CLI release nào chạy được mỗi route? | Version/help/model/config, connectivity result, exit | Pin release/model/image; route không chạy không ghi supported |
| Activation | Auto/explicit activation có quan sát được trên mỗi host? | Positive/negative traces, source-event refs, coverage | Không đủ evidence → capability unknown; outcome tests vẫn dùng được, activation feature chưa accepted |
| Baseline isolation | Target/global skills, memory, hooks có rò không? | Staged tree, config audit, canary negative | No-skill arm không thấy target; nếu rò phải sửa trước lift |
| Credential relay | CLI có chạy qua fixed route mà không lộ real key? | Dummy token trial, upstream audit, invalid route/redirect tests | Real key không trong env/files/tool output; nếu fail, đổi backend hoặc block route |
| Egress | Tool có tới Internet/host service ngoài policy không? | Allowed/denied network probes cho pinned setup | Chỉ relay/mock được phép; không suy từ env flags |
| Grading | Grader có bắt wrong/missing output và pass reference? | Control outputs và verdicts | Có positive/negative controls cho required criteria |
| Cancel/budget | Dừng có dọn process và khóa request mới không? | PID/container lifecycle, relay/quota log | Không orphan, no post-cancel dispatch; ghi in-flight limitations |
| Reuse | NVIDIA/Promptfoo có giảm phần build và giữ contract? | Cùng fixture, outputs, unsupported fields, dependency/network inventory | Mở D07 theo kết quả, không chọn vì marketing matrix |

Chỉ cài/chạy tool trong implementation phase với version pin và dependency policy rõ. Các command trong upstream docs có thể tải scanner, tạo case hoặc gọi model; không dùng default “validate everything” trong offline mode mà không kiểm flags.

## P1 — Một vertical slice dùng được: Codex + OpenAI API

Đầu ra: nhập skill → static scan → chọn suite/profile/model → dry-run plan → candidate/no-skill isolated execution → deterministic grading → local comparison report.

Acceptance:

- Không cần public repo hoặc cloud evaluator account.
- Không key thật trong browser persistence, suite/export, worker tool env hoặc logs.
- Dry-run cho biết số trial, roles, estimated/unknown cost và policy; không inference.
- Frozen manifest/hash có thể export; mỗi verdict có artifact/event ref thật.
- Phân biệt wrong output, missing prerequisite, 429, timeout budget, invalid judge, cancel.
- Outcome controls phát hiện intentionally broken skill và grader không đọc output tự khai.
- Service restart đánh dấu interrupted trials, không chạy lại âm thầm; cancel dừng process tree và token relay.
- Report tổng hợp từ canonical JSON, có coverage và paired results.

P1 là milestone khả dụng đầu tiên, **chưa phải full three-host MVP**.

## P2 — MVP đầu tiên đáp ứng yêu cầu đa host/provider

Bổ sung Claude Code + Anthropic; Pi + OpenAI và Pi + Anthropic. Lưu nhiều credential profiles kể cả nhiều key cùng provider; user chọn profile theo agent/judge. Rubric judge optional hỗ trợ OpenAI/Anthropic theo role; deterministic-only suite không cần judge credential.

Acceptance:

- Bốn live routes nêu trên có smoke logs với pinned CLI/model; không quảng cáo combinations chưa test.
- Cả ba host có auto/explicit conformance tests, và negative control xác nhận không auto-load sai khi quan sát đủ. Route thiếu activation observability chỉ được preview và ghi giới hạn, không coi activation feature complete.
- Native behavior được giữ; không thay bằng prompt-only simulation.
- So candidate/no-skill/previous theo từng host; critical failures, budget và unknowns không bị average che.
- Có 20–40 case thực tế đầu tiên được người quản lý skill duyệt, dev/holdout tách; con số này là starting target, đánh giá coverage theo requirements.
- Optional judge calibration report, blind labels và disagreement review; chưa calibrate thì advisory.
- UI có evidence drill-down, artifact diff, sanitized export và retention controls.
- Không third-party analytics/public share mặc định; network observation phù hợp policy đã khai báo.

## P3 — Mở rộng theo nhu cầu có bằng chứng

Internal endpoint/local inference; extra providers và custom protocol; reusable grader packs; mock MCP/service environments; CI local runner; suite import/export cho framework existing; skill-library overlap; automated robustness generation có review; organizational auth/RBAC; worker fleet/DB khác khi cần.

Không đưa marketplace, billing SaaS, public leaderboard hoặc auto-publish skill vào V1. Tự sửa skill có thể là tính năng sau: luôn tạo candidate version riêng, không tự đổi holdout hoặc acceptance labels để tăng điểm.

## Rủi ro còn mở

| Rủi ro | Mức ảnh hưởng | Cách giải quyết đầu tiên |
| --- | --- | --- |
| Relay không tương thích một CLI | Chặn privacy boundary của route | P0 spike, không fallback key trực tiếp |
| Activation trace thiếu/read qua bash khó xác định | Metric trigger có thể sai | Preserve unknown + native controls/monitoring |
| Baseline nhiễm global context hoặc hidden fixture | Lift vô nghĩa | Fresh config roots, projection audit, canary |
| Grader quá cứng hoặc judge bị injection | False pass/fail | Reference/wrong controls; independent sandbox; calibration |
| Remote model alias đổi | Drift khó quy cho skill | Pin snapshot nếu có; lưu alias/config/date |
| Cost/latency của matrix tăng | Trải nghiệm kém/tốn tiền | Dry-run, progressive run, quotas và retries hữu hạn |
| Docker/macOS path/network differences | Kết quả khác OS | Pin image, OS-specific probes; report environment |
| Không có case/domain expert nội bộ | Không kết luận quality đáng tin | Template + AI draft optional + owner review; không giả ground truth |

## Definition of done cho app V1

Một người giữ private skill có thể tự cài/chạy app, thêm credential profile hợp lệ, nhập local skill và bộ case đã duyệt, chạy native trials trên host được hỗ trợ, xem skill được nạp thế nào và output đúng/sai ở đâu, so với baseline, biết uncertainty/cost và export báo cáo mà không công khai skill. Thiếu một trong privacy boundary, outcome evidence hoặc baseline isolation thì chưa đạt định nghĩa này.
