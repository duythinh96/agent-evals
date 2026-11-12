# Hệ sinh thái skill và host compatibility

## Artifact đầu vào

Theo [Agent Skills specification](https://agentskills.io/specification) (S01), đầu vào portable là một thư mục có `SKILL.md`, frontmatter bắt buộc và tài nguyên đi kèm. App snapshot **cả thư mục**, không chỉ copy body vào prompt. File script hoặc template có thể quyết định outcome.

App nên nhận local folder trước, zip ở vòng sau. Tree manifest có relative path, size, SHA-256; cấm path escape, symlink thoát root, file quá lớn và archive bomb khi hỗ trợ zip. Không thực thi script trong lúc import. Các giới hạn kích thước là policy app, không gán cho specification.

## So sánh host

| Đặc điểm | Codex CLI | Claude Code | Pi |
| --- | --- | --- | --- |
| Nguồn đọc | [Build skills](https://learn.chatgpt.com/docs/build-skills), [non-interactive](https://learn.chatgpt.com/docs/non-interactive-mode) | [Skills](https://code.claude.com/docs/en/skills), [headless](https://code.claude.com/docs/en/headless) | [Skills](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/skills.md), [CLI](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/cli.md) |
| Staging đề xuất | Repo `.agents/skills/<name>/` | Repo `.claude/skills/<name>/` | Explicit isolated skill path, tắt discovery ngoài suite |
| Invoke rõ ràng | `$skill-name` trong prompt | `/skill-name` | `/skill:name` |
| Headless được tài liệu mô tả | `codex exec --json` | `claude -p`, structured output | `pi --mode json` |
| Auto selection | Dựa catalog/description và host policy | Dựa skill metadata và host policy | Metadata được advertise, đọc body khi phù hợp |
| Evidence nên tìm | Successful read của đúng skill path/host event | Skill invocation event nếu stream cung cấp | Successful read path/host activation evidence |
| Độ chắc chắn | Read là proxy cho load | Native invocation là evidence mạnh về dispatch | Cần spike cách đọc qua read/bash/extension |
| API route đầu tiên đề xuất | OpenAI API với model hỗ trợ Codex | Anthropic API với model hỗ trợ Claude Code | OpenAI và Anthropic theo provider config |

Các lệnh là hình dạng interface đã đọc, chưa phải launcher đã test. Adapter phải lưu version thực, sanitize flags và phân biệt process thành công với task thành công. Một exit code 0 không đủ.

## Metadata và dependencies không portable hoàn toàn

- Claude có các trường/cách xử lý host riêng như invocation controls, tool permissions và dynamic context. Codex có `agents/openai.yaml`. Pi có configuration/extensions riêng. Giữ nguyên snapshot; compatibility analyzer báo field nào chưa được chứng minh tương đương.
- Skill tham chiếu browser/MCP/plugin/subagent có thể không chạy chỉ bằng một API key. Dependencies được khai báo và preflight theo từng suite; thiếu dependency là blocked, không phải skill kém.
- Repo/user/system discovery và ancestor directories gây contamination. Worker cần HOME/config root riêng, không mount cấu hình cá nhân, không inherit plugin/MCP ngẫu nhiên.
- Không loại bỏ toàn bộ context repo nếu đó là điều kiện hợp lệ của case. Freeze context đó cho cả hai arms và chỉ thay skill đang test.

## Ba chế độ phải tách

1. **Auto-discovery:** prompt tự nhiên, không chứa tên/path skill; có cả positives, negatives, near misses và distractors.
2. **Explicit execution:** dùng native invoke để kiểm tra workflow sau khi đã yêu cầu nạp. Không báo metric này như activation recall tự nhiên.
3. **Prompt-only approximation:** nếu chỉ gửi nội dung skill tới API trực tiếp, label rõ là instruction evaluation; không dùng làm bằng chứng native compatibility. Để sau MVP.

Host docs là nguồn ưu tiên khi khác hướng dẫn tích hợp chung S34. Trường hợp name collision, budget truncate hoặc version mới thay parsing phải có adapter conformance fixture; không lấy một quy tắc precedence áp cho tất cả host.
