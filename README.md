# agent-evals

App chạy local để kiểm thử **Agent Skill của Pi** (`pi` coding agent) trong Docker, môi trường có cài **pi-ext**. Test suite được tạo bằng Claude Code hoặc Codex, prompt được sinh mới mỗi lần TEST theo 10 loại, mỗi trial chạy trong một container riêng, kết quả được chấm theo 5 tiêu chí và tổng hợp thành report theo skill.

| Tiêu chí | Trọng số | Đo bằng |
| --- | --- | --- |
| Thành công | 35% | Check tất định trong `index.json` (tệp, lệnh, câu trả lời) |
| Process | 25% | Thứ tự tool call so với các bước trích từ `SKILL.md` |
| Trigger | 20% | Model có đọc `SKILL.md` khi cần, và không đọc khi không cần |
| Robustness | 10% | Prompt mơ hồ, sai chính tả, input lạ, ép bỏ bước |
| Hiệu quả | 10% | Token, chi phí, thời gian, số tool call so với budget |

## Yêu cầu

- Node.js 24 trở lên, Docker (Docker Desktop trên macOS).
- `claude` (Claude Code) và/hoặc `codex` đã đăng nhập, để tạo test suite và sinh prompt.
- Cấu hình Pi chạy được (provider/model). App copy cấu hình vào container, không mount `~/.pi/agent`.

## Chạy

```sh
npm install        # .npmrc đặt legacy-peer-deps để không kéo promptfoo (peer của agent-skill-evals)
npm run build && npm start      # http://127.0.0.1:4317
# hoặc khi phát triển:
npm run dev                     # UI http://localhost:5317, API :4317
```

Cấu hình qua biến môi trường: xem `.env.example`.

## Quy trình

1. **Settings**: "Nhập từ ~/.pi/agent" (hoặc nhập tay) → Lưu → **Build image** (Pi + pi-ext) → **Kiểm tra**.
2. **Skills**: upload thư mục hoặc `.zip` có `SKILL.md`. Các bước process được tách tự động (parser), có thể trích lại bằng Claude/Codex hoặc sửa tay.
3. **Test suites**: chọn skill, CLI, mô tả case → Submit. Job chạy nền và tạo `data/testsuites/<skill>-<case>/index.json` + `workspace/`.
4. **Test**: chọn case, số prompt mỗi loại, số lần lặp, **giới hạn tốc độ** và mức thinking của Pi → **TEST**.
5. **Reports**: điểm theo skill (run gần nhất, gộp mọi run, xu hướng), từng run (lưới case × loại prompt, ngăn chi tiết trial), so sánh hai run, chạy lại riêng các trial lỗi.

**Giới hạn tốc độ**: sau mỗi test xong app nghỉ 10, 20, 30 hoặc 60 giây (mặc định 10s, đặt ở Settings, ghi đè được ở trang Test) rồi mới chạy test tiếp. Lỗi tạm thời 429, 502, 503 không bị tính là fail: app chờ đúng số giây đó rồi chạy lại cùng trial (tối đa 5 lần). Hết lượt thì trial ghi "lỗi hạ tầng" và bị loại khỏi điểm; run không còn trial chấm được hiện "không đủ dữ liệu". Chọn thinking `off` để dùng ít token nhất.

**Kiểm tra skill**: trang chi tiết skill có nút "Kiểm tra skill" chạy `agent-skill-evals check` (lint tĩnh, không gọi model).

Dữ liệu người dùng nằm ở `data/` (SQLite, cấu hình Pi, skill, test suite), log tạm ở `.tmp/`. Cả hai không được commit. Container và log quá hạn được janitor dọn tự động.

## Cấu trúc

| Thư mục | Nội dung | Tài liệu |
| --- | --- | --- |
| `apps/server` | API Hono, SQLite, job nền, điều phối run | [docs/server](docs/server/README.md) |
| `apps/web` | UI React | [docs/web](docs/web/README.md) |
| `packages/contracts` | Schema dữ liệu, loại prompt, trọng số | [docs/contracts](docs/contracts/README.md) |
| `packages/runner` | Image Docker, chạy trial, dọn dẹp | [docs/runner](docs/runner/README.md) |
| `packages/evaluator` | Đọc JSON event của Pi, chấm điểm | [docs/evaluator](docs/evaluator/README.md) |

Mục lục tài liệu: [docs/README.md](docs/README.md). Quy trình làm việc cho agent: [AGENTS.md](AGENTS.md).

## Kiểm thử

```sh
npm test             # unit, không cần mạng/Docker/LLM
npm run typecheck
npm run test:live    # Docker + Pi + Claude/Codex thật, tốn token
```
