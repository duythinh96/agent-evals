---
type: reference
description: "Hệ thống Harness: plan, role, module và script kiểm tra cho agent làm việc trong repo."
---

# Harness

Harness là bộ quy tắc giúp agent (Claude, Codex, …) và người dùng phối hợp qua các tệp plan trong repo. Điểm vào cho agent là [AGENTS.md](../../AGENTS.md) (`CLAUDE.md` chỉ import tệp này), sau đó là [hướng dẫn Harness](../../.harness/README.md).

## Thành phần

| Thành phần | Vai trò |
| --- | --- |
| [Quy tắc plan](../../.harness/rules/plans.md) | Luôn có plan trước khi sửa repo, tên tệp, metadata, checklist |
| [Module](../../.harness/rules/modules.md) | Khóa phạm vi tệp để nhiều agent không sửa chồng lên nhau |
| [Vòng đời plan](../../.harness/workflows/plan-lifecycle.md) | Các `state` từ `idea` đến `done`, luồng `direct` và `ask_user` |
| [Role](../../.harness/roles/README.md) | Planner, Implement, Code review |
| [Mẫu plan](../../.harness/guides/plan-template.md) | Khung nội dung của một plan |
| [Checker](../../.harness/guides/checker.md) | Rà soát rộng và tạo plan bù |
| `.harness/plans/`, `.harness/timeline/` | Plan đang mở và plan đã `done` |

## Quyết định

- Plan là nguồn sự thật duy nhất về việc đang làm: trạng thái nằm trong front matter, không có server hay database đi kèm.
- `status: doing` + `modules` là cơ chế khóa đơn giản giữa các phiên agent chạy song song.
- Script kiểm tra chỉ dùng Node built-in, chạy trực tiếp bằng `node`, không phụ thuộc mã nguồn app.

## Kiểm tra

Chạy từ gốc repo.

```sh
# Link Markdown: tệp đích, heading và neo dòng #L<n>. Link hỏng → mã thoát 1.
node .harness/checks/check-links.mjs AGENTS.md .harness docs

# Secret trong tệp Git theo dõi và chưa ignore. Thêm --history để quét lịch sử commit.
node .harness/checks/check-secrets.mjs
```

Link trong code block, inline code hoặc comment HTML được bỏ qua. `check-secrets` luôn che giá trị khi in và trả mã thoát 1 khi có ứng viên.
