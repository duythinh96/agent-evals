# Skill Lab — Private Skill Evaluator

App local để đánh giá private agent skills bằng **Codex CLI, Claude Code và Pi**. Quản lý skill snapshots, test suites, provider profiles, Quick Check/Benchmark, baseline, evidence và chi phí. Promptfoo chạy text assertions qua public Node API; không có evaluator SaaS bắt buộc.

## Chạy app

Yêu cầu **Node 24.13+**, npm. Native trials cần Docker Desktop/Engine đang chạy.

```sh
npm ci
npm run build
npm start
```

Mở **http://127.0.0.1:4310**. Development: `npm run dev`.

**Thử không tốn inference:** chọn **Mở bộ test mẫu → Đánh giá skill → Mock → Xem kế hoạch chạy → Bắt đầu chạy**. Mock chỉ kiểm luồng app, không chứng minh chất lượng skill/model.

## Chạy skill bằng CLI thật

```sh
npm run setup:runtime
```

Trong app, thêm provider profile và API key, model ID, giá input/output hiện tại. Tạo hoặc duyệt test suite, chọn native backend, đặt budget rồi preview và Run. **Import, sửa test và preview không gọi model.** Không cần cài CLI agents trên host: các version đã pin nằm trong Docker image.

| Agent | Provider route |
| --- | --- |
| Codex | OpenAI Responses |
| Claude Code | Anthropic Messages |
| Pi | OpenAI Responses hoặc Anthropic Messages |

Chỉ key được nhập trong app mới được dùng; app không lấy subscription/auth files của CLI cá nhân. Keys giữ trong memory của service; sau restart cần thêm lại profile có key. Metadata profile đã lưu vẫn hiển thị trạng thái cần nạp lại. Agent sandbox chỉ nhận token relay theo trial, không nhận upstream key thật.

## Các kiểu đánh giá

- **Static:** frontmatter, resources và các cảnh báo compatibility khi import.
- **Quick Check:** tối đa 3 case, candidate only, 1 trial — tìm lỗi nhanh, không kết luận lift.
- **Benchmark:** candidate/no-skill và optional previous version, mặc định 3 trials mỗi case/arm.
- **Outcome:** exact JSON, text assertions `contains`/`equals`/`regex` qua Promptfoo, hoặc command grader chạy trong container riêng.
- **Activation:** native event hoặc successful-read proxy. Không đủ evidence → unknown, không tự coi là không trigger.
- **Semantic judge:** tùy chọn, có profile/budget riêng trong cùng run; luôn advisory khi chưa calibrate.
- **Report:** candidate pass rate, coverage/errors, per-arm results, paired lift, exploratory CI khi đủ case, trace/artifacts, human annotations và JSON/Markdown/HTML exports.

## Dữ liệu và cấu hình

Mặc định `.data/` chứa SQLite, immutable skill snapshots và artifacts; đã git-ignore. Đổi bằng `EVAL_DATA_DIR`. HTTP service bind loopback và có per-launch token/Host/Origin checks. Đổi port bằng `EVAL_PORT`.

Folder import mặc định chỉ trong project. Muốn nhập skill ở nơi khác:

```sh
SKILL_IMPORT_ROOT="$HOME/.agents/skills" npm start
```

Nhập đường dẫn trên **máy chạy service**. Symlinks/hardlinks bị từ chối; `.git`, `node_modules`, `.env` và `.data` không được snapshot. Các evaluation controls `evals/`, `evals.json` được loại khỏi agent projection, còn snapshot gốc vẫn được giữ. Đáp án/graders của app không được đưa vào sandbox agent.

Native trial: fresh container/config/home, read-only inputs, output tmpfs giới hạn 16 MiB, không host HOME hoặc Docker socket, network chỉ qua relay cố định. Artifacts vượt policy không được chấm thành pass. Docker ở đây dành cho local single-user, không phải dịch vụ thực thi hostile public uploads.

**Local không đồng nghĩa offline:** khi chọn native provider/judge, nội dung cần thiết được gửi đến provider đó. Báo cáo/exports có thể chứa private content; không public hoặc share mặc định. Giá và usage là dữ liệu ước tính ghi nhận, không là bảo đảm invoice tuyệt đối. Khi thiếu usage, report giữ cost unknown.

## Test và bằng chứng

```sh
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:docker
npm run test:e2e
npm run build
```

`test:unit`/`integration` không inference; `test:docker` chạy **CLI thật với HTTP provider giả lập**, gồm native tool execution và isolation controls. `test:e2e` dùng Chrome local; nếu chưa có Chrome, cài Chromium bằng Playwright và đặt `EVAL_BROWSER_CHANNEL=chromium`.

Provider-live acceptance chỉ chạy khi operator chủ động cung cấp key/model/rates và budget. Xem [hướng dẫn kiểm chứng](docs/verification.md). Không đánh đồng các kiểm tra giả lập với chất lượng private skill thật.

## Tài liệu

- [Cách viết test case](docs/writing-test-cases.md)
- [Kiến trúc, security boundaries và giới hạn](docs/architecture.md)
- [Kiểm chứng và native route evidence](docs/verification.md)
- [API contract](docs/openapi.json)
- [Implementation ledger](docs/implementation-ledger.md)
- [Research và plan gốc](research/README.md)
