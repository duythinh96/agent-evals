# Research: app đánh giá private agent skills

Ngày khảo sát: **2026-11-11**. Ngôn ngữ: tiếng Việt. Trạng thái: **đã hoàn thành desk research và đề xuất thiết kế; chưa benchmark hoặc triển khai app**.

## Chốt hướng sản phẩm

Xây một app **chạy tại máy người dùng hoặc máy chủ riêng**, nhập thư mục skill và bộ tình huống, chọn agent CLI + model + API credential, chạy thử trong workspace cô lập, rồi trả báo cáo có evidence. Mục tiêu là trả lời: **skill có được dùng đúng lúc, thực hiện đúng việc, và cải thiện gì so với không có skill hoặc phiên bản cũ?**

Phiên bản đầu nhắm đến thư mục `SKILL.md` theo Agent Skills, bao gồm scripts/references/assets; hỗ trợ adapter riêng cho **Codex CLI, Claude Code và Pi**. Không giả định ba agent có cùng cơ chế nạp skill hoặc dùng được mọi API key.

**Kiến trúc đề xuất:** TypeScript cho core/worker/API, React cho giao diện localhost, SQLite cho metadata, filesystem cho artifacts, Docker cho mỗi trial. Gọi CLI thật qua adapter; không chỉ nhét nội dung skill vào một request chat rồi gọi đó là test agent CLI. Chi tiết và giới hạn ở [kiến trúc](05-architecture/README.md).

**Build hay reuse:** app sở hữu suite, run manifest, policy riêng tư, vòng đời job và báo cáo. Tái sử dụng runtime CLI và container; khảo sát NVIDIA SkillEvaluator/Promptfoo bằng spike trước khi quyết định tích hợp backend, thay vì viết lại framework lớn. Chốt ban đầu dùng adapter CLI trực tiếp để kiểm soát ba host; chưa chọn framework bên ngoài làm dependency bắt buộc. [Lý do và điều kiện đổi quyết định](06-decisions/README.md).

## App nên đánh giá gì?

| Nhóm | Cách đo | Vai trò trong MVP |
| --- | --- | --- |
| Cấu trúc và tính sẵn sàng | Frontmatter, file tham chiếu, dependencies, host-specific fields | Bắt buộc, không cần LLM |
| Chọn và nạp skill | Prompt nên/không nên kích hoạt, distractor skills, trace đọc/gọi skill | Bắt buộc; không đủ evidence thì unknown |
| Kết quả công việc | File thực tạo, nội dung, schema, test độc lập, trạng thái môi trường | Bắt buộc; deterministic grader ưu tiên |
| Tuân thủ quy trình | Bước bắt buộc/cấm, phạm vi sửa file, tham số tool | Bắt buộc với skill có quy trình |
| Giá trị gia tăng và regression | Cùng case chạy candidate vs no-skill/previous | Bắt buộc trước kết luận skill có ích |
| Độ ổn định và hiệu suất | Trials lặp lại, tokens, chi phí, độ trễ, timeout | Bắt buộc; chi phí thiếu dữ liệu ghi unknown |
| An toàn và riêng tư | Static findings, policy violations, canary, egress | Bắt buộc ở phạm vi cơ bản; không chứng nhận an toàn tuyệt đối |
| Chất lượng ngữ nghĩa và portability | Rubric do người duyệt, judge tùy chọn, so sánh từng host/model | Judge tùy chọn; portability chỉ công bố trên cấu hình đã test |

Không gộp thành một “điểm skill” duy nhất che khuất lỗi nghiêm trọng. Report có các trục riêng, denominator/coverage, và kết luận `pass / fail / inconclusive / blocked`. Ngưỡng do suite cấu hình, không tự nhận là chuẩn cộng đồng. [Phương pháp và rubric](04-evaluation/README.md).

## “Private” được hiểu thế nào?

- Skill, fixture và báo cáo không phải public hoặc upload lên SaaS evaluator.
- Nếu dùng API key bên ngoài, nội dung agent/judge cần đọc **có thể đi tới provider đã chọn**. Local evaluator không đồng nghĩa offline.
- Nếu nội dung không được ra khỏi tổ chức, phải dùng endpoint nội bộ/model local tương thích; cần kiểm chứng runtime và chất lượng tương ứng. Không hứa Claude/Codex native chạy được mọi model local.
- API key lưu phía backend qua secret reference; sandbox không nhận toàn bộ key của người dùng. Báo cáo riêng tư mặc định. [Ranh giới dữ liệu và credentials](05-architecture/privacy-and-providers.md).

## Đọc theo thứ tự

Các `step-*.md` ở cùng cấp README là nhật ký điều tra; thư mục con chứa phân tích chi tiết và artifacts liên quan.

| Bước | Kết quả | Đi sâu |
| --- | --- | --- |
| [00: phạm vi và câu hỏi](step-00-scope.md) | Yêu cầu, giả định, định nghĩa hoàn thành | [Brief](00-brief/README.md) |
| [01: nguồn và evidence](step-01-sources.md) | Cách tìm, độ tin cậy, giới hạn truy cập | [Sources](01-sources/README.md), [search log](01-sources/search-log.json), [manifest](01-sources/sources.json) |
| [02: chuẩn skill và agent](step-02-ecosystem.md) | Portable format và khác biệt Claude/Codex/Pi | [Ma trận host](02-ecosystem/README.md) |
| [03: tools và prior art](step-03-tools.md) | Tool nào đo gì, chạy riêng được đến đâu | [So sánh công cụ](03-tools/README.md) |
| [04: thiết kế phép đánh giá](step-04-evaluation.md) | Dataset, graders, baseline, thống kê | [Protocol](04-evaluation/protocol.md), [metrics](04-evaluation/metrics-and-rubrics.md) |
| [05: thiết kế app](step-05-architecture.md) | Thành phần, dữ liệu, provider, sandbox | [Architecture](05-architecture/README.md), [contracts](05-architecture/contracts.md) |
| [06: quyết định và lộ trình](step-06-decisions.md) | ADR, MVP, acceptance criteria | [Decisions](06-decisions/README.md), [roadmap](07-roadmap/README.md) |
| [07: kiểm chứng hồ sơ](step-07-validation.md) | Cái gì đã kiểm tra, cái gì chưa | [Review](08-validation/README.md) |

Mẫu cụ thể: [skill giả lập và fixtures](04-evaluation/examples/README.md), [suite JSON](04-evaluation/examples/suite.json), [judge rubric](04-evaluation/examples/judge-rubric.md). Đây là tài liệu thiết kế, chưa phải cú pháp chạy được của một app đã tồn tại.

**Bước tiếp theo đã lập chi tiết:** [Implementation plan](09-implementation-plan/README.md), gồm 16 task theo ba giai đoạn: mock/offline, Codex live + reuse spike, rồi Claude/Pi + UI. Plan bổ sung hai chế độ Quick Check/Benchmark và kiểm app bằng mock tách khỏi đánh giá skill bằng model thật.

## Điểm được nguồn hỗ trợ và điểm còn mở

OpenAI hướng dẫn ghi trace và kiểm tra hành vi bằng `codex exec --json`; Agent Skills hướng dẫn đối chiếu có/không skill; Promptfoo đã có guide so sánh skill; NVIDIA đã có framework nhiều tầng và live evaluation. Vì thế “phải dùng tool online để đánh giá skill” không phải ràng buộc kỹ thuật. Xem [evidence theo nguồn](01-sources/evidence/README.md).

Chưa xác minh bằng chạy thật: version CLI cụ thể, độ đầy đủ trace activation ở mỗi host, credential relay tương thích, dependency/network thực của backend, thời gian/chi phí test. Các điểm này có spike và tiêu chí dừng trong [roadmap](07-roadmap/README.md). Không dùng số benchmark công khai để dự đoán chất lượng private skills.
