# Decision log — đề xuất chốt từ research

Trạng thái các quyết định: **recommended for implementation**, chưa phải thiết kế đã được người dùng duyệt hoặc runtime đã kiểm chứng. Quyền tự chốt research được người dùng giao; mọi chỗ cần thực nghiệm được ghi điều kiện mở lại.

## D01 — Chạy localhost/self-host và không cần public skill

**Chọn:** suite/results nằm trong data root do người dùng kiểm soát; chỉ provider route được chọn nhận inference payload. Offline static là một mode riêng.

**Bỏ:** SaaS-only hoặc upload skill để bắt đầu, vì trái yêu cầu private. Cân nhắc desktop native sau nhưng chưa cần packaging phức tạp cho V1.

**Căn cứ:** các tool local trong [bảng công cụ](../03-tools/README.md), S21/S24/S28/S29. **Tradeoff:** người dùng phải chuẩn bị runtime/Docker. **Mở lại:** nhu cầu nhóm remote có policy cho hosted control plane và self-host worker.

## D02 — Skill snapshot là đơn vị artifact

**Chọn:** hash cả tree, resources và projection chạy thử; support Agent Skills directory trước. **Bỏ:** chỉ chấm text SKILL.md. **Căn cứ:** S01/S34. **Tradeoff:** snapshot storage và path validation. **Mở lại:** format skill khác cần importer riêng, không làm lỏng schema chung.

## D03 — Native host adapters, tách model/provider

**Chọn:** Codex, Claude Code, Pi adapter riêng; mỗi route khai báo host/model/protocol/capability. **Bỏ:** một chat API runner giả ba host. **Căn cứ:** S06–S10/S12/S13/S20. **Tradeoff:** cần maintenance và parser contract tests. **Mở lại:** một SDK/backend khác chứng minh fidelity và đủ trace bằng conformance suite.

## D04 — Baseline bắt buộc cho claim giá trị

**Chọn:** candidate vs no-skill để đo lift, candidate vs previous để đo regression; frozen cases, matched conditions, repeated fresh trials. Auto và explicit reports tách. **Bỏ:** chấm vài câu trả lời đẹp hoặc chỉ candidate run rồi nói skill tốt hơn.

**Căn cứ:** S02/S16/S17 và [protocol](../04-evaluation/protocol.md). **Tradeoff:** inference cost gần tăng theo số arms; cần fixtures sạch. **Mở lại:** không bỏ baseline, chỉ thay experimental design khi task có external state không reset được.

## D05 — Evidence và hard gates trước điểm tổng

**Chọn:** outcome artifacts/tests, process events, activation certainty; critical gates tách khỏi soft dimensions. **Bỏ:** universal score /100 và self-report success. **Căn cứ:** S04/S05/S11/S20. **Tradeoff:** người dùng phải định nghĩa acceptance criteria; nhiều cột hơn một số duy nhất. **Mở lại:** có thể thêm overview score có version/weights nhưng không bù critical fail.

## D06 — Judge tùy chọn, hiệu chuẩn trước release gate

**Chọn:** deterministic checks khi có thể; model/human rubric cho semantic quality, unscored khi dụng cụ đo lỗi. **Bỏ:** gửi skill cho một model chấm tự do rồi coi là verdict khách quan. **Căn cứ:** S05/S11/S18. **Tradeoff:** cần gold labels/review. **Mở lại:** domain-specific judge có calibration và error distribution được kiểm chứng.

## D07 — Core app riêng, reuse qua backend contract

**Chọn ban đầu:** core TypeScript nhẹ và native adapters; P0 spike NVIDIA trước, Promptfoo sau; tiếp nhận backend thay vì fork lớn. **Alternatives thực sự:**

| Phương án | Lợi ích | Chi phí/rủi ro | Kết luận |
| --- | --- | --- | --- |
| Bọc NVIDIA/Harbor | Có nhiều lớp đánh giá và sandbox; giảm phần tự xây | Python stack, experimental, Pi và privacy boundary cần xác minh | Ứng viên reuse mạnh nhất, chưa dependency bắt buộc |
| Bọc Promptfoo | Có Claude/Codex guides và assertion ecosystem | Cần kiểm isolation/egress/Pi; ownership run lifecycle có thể chồng nhau | Spike assertion/backend nếu đáp ứng contract |
| Core nhẹ + CLI adapters | Chủ động ba host, privacy policy, evidence schema | Tự duy trì queue/parser/worker và grader primitives | Default proposal sau desk research |
| Viết toàn bộ agent/model harness | Kiểm soát rộng | Mất fidelity CLI và nhiều code không cần thiết | Không chọn |

**Căn cứ:** S14/S15/S20/S22/S26/S27/S35. **Trigger thay đổi:** backend existing đáp ứng native modes/observability, baseline sạch, strict egress, cancellation/budget, stable JSON, license/dependency policy và giảm đáng kể implementation surface. Nếu chưa đáp ứng đủ, dùng optional importer; không che unsupported fields. P0 phải ghi comparison results trước bắt đầu live engine lớn.

**Bổ sung sau trao đổi về thư viện và chi phí, 2026-11-11:** ưu tiên probe Promptfoo public Node assertion API cho boundary chấm output, giữ scheduler/native execution trong core; NVIDIA vẫn là execution-backend candidate ở spike. Không dùng `evaluate()` để chạy lại trial đã chạy xong. Chi tiết [plan B](../09-implementation-plan/02-live-codex-and-promptfoo.md); đây là hướng tích hợp được đề xuất, chưa chốt dependency trước đo spike.

## D08 — API keys theo profile và role, không qua skill-owned config

**Chọn:** agent/judge/generator profile refs riêng, endpoint do operator chọn, relay giữ real key. **Bỏ:** để user paste mọi key vào env của tool sandbox hoặc để skill chọn base URL. **Căn cứ:** S07/S13/S28/S29/S35. **Tradeoff:** relay protocol compatibility là rủi ro lớn cần spike. **Mở lại:** secret boundary khác chỉ khi có evidence mạnh tương đương; không fallback kém an toàn âm thầm.

## D09 — Disposable Docker trials cho V1

**Chọn:** mỗi trial có container và config/workspace mới; tool egress deny, trusted graders riêng. **Bỏ:** chạy skill scripts ngay trong repo/máy người dùng mặc định. **Căn cứ:** S23/S30. **Tradeoff:** Docker dependency, startup overhead, macOS resource cost. **Mở lại:** trusted lightweight mode hoặc VM/Kata khi có use case và test isolation tương ứng; public hostile uploads chưa thuộc V1.

## D10 — Stack một máy và storage dễ audit

**Chọn:** TypeScript/Node + Fastify + React; SQLite metadata/queue, JSONL events và local artifacts; secret store riêng. **Bỏ:** distributed microservices, vector DB bắt buộc hoặc managed tracing mặc định. **Căn cứ:** nhu cầu local/private, chưa có code kế thừa; APIs nền S31–S33. Không có benchmark chứng minh stack này nhanh nhất. **Tradeoff:** SQLite single-node giới hạn scale, binding phải probe. **Mở lại:** multiple workers/users, write contention hoặc organization có stack chuẩn khác.

## D11 — Measurement truth: unknown/error/uncertainty được hiển thị

**Chọn:** giữ N/coverage/errors/limits, paired deltas, reliability và cost provenance; không silent retries hoặc model fallback. **Bỏ:** green badge từ thiếu dữ liệu, 0 cost khi không có usage/rate, pass@k như ổn định. **Căn cứ:** S05/S11/S18/S38. **Tradeoff:** report có thể inconclusive dù một vài output tốt. **Mở lại:** cải thiện instrumentation/calibration để giảm unknown, không đổi unknown thành pass.
