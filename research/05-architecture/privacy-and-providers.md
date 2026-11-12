# Privacy, provider API keys và chi phí

## Ba chế độ dữ liệu

| Mode | Dữ liệu rời máy/tổ chức? | Use case |
| --- | --- | --- |
| Static offline | Không, nếu toolchain đã cài và network bị chặn | Import/lint, static estimates, không inference |
| Local execution + external provider | Skill/prompt/tool results cần cho agent và rubric judge có thể gửi đến provider được chọn | Private skill không public nhưng được phép xử lý bởi provider |
| Internal inference | Chỉ endpoint/mạng nội bộ đã khai báo | Skill không được gửi ra ngoài tổ chức; phải verify native runtime/protocol |

Static scanner có thể tải binary/audit dependencies; vì vậy offline mode cần dependencies preinstalled và network enforcement. Không tự bật embeddings, external judge, cloud tracing, hosted generation hoặc feedback publishing.

Trang provider phải trình bày ai nhận dữ liệu, role nào gửi, endpoint nào, policy label và thời điểm kiểm policy. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) và [Claude API retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) (S28/S29) có điều kiện endpoint/feature/account. `store=false` không phải bằng chứng zero retention; key không tự bật ZDR. Không suy subscription auth có cùng policy với API route.

## Ma trận route đề xuất

Mọi dòng dưới là **target support cần kiểm live**, không phải đã hỗ trợ trong repo hiện tại.

| Role / host | OpenAI key | Anthropic key | Endpoint compatible/internal |
| --- | --- | --- | --- |
| Codex native agent | Route đầu tiên; chọn model Codex hỗ trợ | Không hứa native | Chỉ khi protocol/runtime thực sự tương thích; chat-only endpoint không đủ |
| Claude Code native agent | Không hứa native | Route đầu tiên | Chỉ gateway/route được host hỗ trợ và đã probe |
| Pi native agent | Route MVP | Route MVP | Mở rộng sau probe provider/model config |
| Rubric judge | Có thể adapter riêng | Có thể adapter riêng | Cần structured output hoặc parser có validation |
| Case generator optional | Có thể | Có thể | Nội dung skill được gửi theo profile riêng |

[Pi providers](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/providers.md) (S13) cung cấp mapping provider; [NVIDIA configuration](https://raw.githubusercontent.com/NVIDIA/SkillEvaluator/main/docs/configuration.mdx) (S35) cho thấy credentials của evaluator, live agent và embeddings là các concern khác nhau. Không chọn provider chỉ theo key prefix.

Một người dùng có thể lưu OpenAI-key-A, OpenAI-key-B và Anthropic-key-C, rồi chọn một key cho agent, một key cho judge. Không cần nhiều provider để chạy; một route hợp lệ đã đủ cho vertical slice. Không rotate/failover key âm thầm khi rate limit vì sẽ đổi experimental condition và budget.

## Credential lifecycle

- UI gửi key một lần qua local service được bảo vệ; service chỉ trả ID, masked suffix/status. Không key trong URL, suite, argv, DB plaintext, browser storage, trace hay export.
- Persistence tùy chọn qua OS keychain; server dùng secret store hoặc encrypted store với master key ngoài DB. Nếu secure storage chưa có, session-memory only và UI báo rõ không lưu sau restart.
- Profile có `id`, provider/protocol, canonical base URL, secret ref, model allowlist/capabilities, policy label, created/rotated time. User input base URL được validate, chặn credentials trong URL/redirect tùy ý/SSRF; custom internal endpoint do operator cấu hình được review riêng.
- Model relay ở trusted service giữ real credential. Agent container nhận ephemeral per-trial token trỏ đúng relay route, không có key upstream hay quyền đổi URL/provider. Relay validate auth, model/path/schema, quota, strip foreign auth và cấm redirect làm rò header.
- Ephemeral token vẫn có thể bị tool code trong cùng sandbox đọc; nó chỉ có quyền của trial, TTL ngắn, model cố định và quota thấp. Không tuyên bố token này là secret bất khả truy cập trong container.
- Judge/generator có token/role riêng. Kết thúc/cancel/revoke trial thì relay token hết hiệu lực và requests mới bị chặn.

Native CLI có thể yêu cầu endpoint/auth behavior không tương thích relay. **Đây là blocker cho route**, cần P0 probe; không fallback real key vào untrusted sandbox cho qua acceptance. Có thể đổi backend execution nếu framework có credential boundary đạt yêu cầu và được kiểm lại.

## Chống egress và log leakage

Không có provider key thật trong tool subprocess; không mount credential files của máy người dùng. Tool network mặc định deny. Tránh remote MCP, web tools và dependencies live trong baseline suite. Cho phép mock/local service qua policy riêng. Provider request vẫn có thể mang nội dung task/skill theo thiết kế — không gọi đó là offline.

Mọi log, crash, screenshot, artifact và report đều được coi có thể chứa private data. Redact known secrets trước persist/stream; không quảng cáo regex redaction ngăn mọi encoded secret. Local data root có quyền truy cập hạn chế, retention/disk quota và purge workflow. Export sanitized manifest chỉ là giảm dữ liệu, không tự public-safe.

Localhost service cần loopback binding, per-launch token/session, Origin/Host checks và CSRF protection để website khác không gọi localhost chạy job hoặc đọc artifacts. File chooser/import path không nhận arbitrary path từ unauthenticated requests. Server deployment bắt buộc auth/TLS và authorization theo project.

## Budget và chi phí

Dry-run tính `case × arm × repetitions × routes`, yêu cầu provider roles, max input/context/output, judge/generator/retry overhead và giá cấu hình. Không dùng giá/model ID cố định từ research; pin model và rate snapshot ở thời điểm run.

Worker giới hạn concurrency; relay đặt max requests/tokens và reserve worst-case request cost trước dispatch. Stop scheduling khi vượt soft threshold; hủy run khi hết hard operational quota. Với billing không đo được đầy đủ hoặc token usage trễ, **không hứa hard cap đúng invoice tuyệt đối**: ghi overshoot allowance, outstanding reservations và unknown cost; fail closed với route không ước lượng được khi user chọn strict spend policy.

Lưu actual usage per request kể cả retry, cached input, background usage nếu thu được. [Pi settings](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/settings.md) (S38) có cache warming; baseline/candidate phải khóa cùng cấu hình và tắt các hoạt động refresh không cần thiết khi có thể. Provider cache không hoàn toàn tắt được thì ghi nhận và cân bằng order, không reuse eval result cache cho reliability trials.
