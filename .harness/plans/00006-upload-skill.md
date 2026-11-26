---
title: "Upload skill"
description: "Trang Skills: upload thư mục hoặc zip skill vào data/skills/<name>/, kiểm tra SKILL.md, xem và xóa."
state: reviewable
status: idle
modules: [server, web]
depends_on: ["00004"]
---

# Upload skill

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Tính năng 2.

## Yêu cầu

Upload một skill (thư mục hoặc `.zip`) vào `data/skills/<name>/`. Sau khi upload, tạo job trích bước process (00010) cho skill. Danh sách skill hiển thị name, description, số test case, lần chạy gần nhất.

## Khảo sát

- Pi theo [Agent Skills spec](https://agentskills.io/specification): thư mục chứa `SKILL.md` có frontmatter `name`, `description` (thiếu description thì Pi không nạp). Tùy chọn `disable-model-invocation`.

## Liên quan

- Test case tham chiếu skill qua `index.json.skill` ([00004](00004-hop-dong-du-lieu-va-cham-diem.md)).

## Thiết kế & quyết định

- Upload qua `multipart/form-data`: nhiều tệp với `webkitRelativePath` (chọn thư mục) hoặc một `.zip`. Giải nén zip bằng thư viện nhỏ (`fflate`, lý do: không có zip built-in trong Node).
- Kiểm tra: có đúng một `SKILL.md` ở gốc (hoặc trong một thư mục con duy nhất), frontmatter có `name` khớp `^[a-z0-9-]+$` và `description`; chặn path traversal (`..`, đường dẫn tuyệt đối, symlink); giới hạn kích thước mặc định 20 MB.
- Ghi vào thư mục tạm rồi `rename` để không có skill dở dang. Trùng tên: hỏi ghi đè (`?overwrite=1`).
- Cảnh báo (không chặn) khi `disable-model-invocation: true` vì trigger tự động sẽ luôn fail.

## Steps

### Step 1: Service + API

- **Files:** `apps/server/src/services/skills.ts` (`listSkills`, `readSkill`, `installSkill`, `deleteSkill`), `apps/server/src/routes/skills.ts`.
- **Xong khi:** Test: upload hợp lệ, thiếu `SKILL.md`, zip có `../`, tên trùng.

### Step 2: UI

- **Files:** `apps/web/src/pages/Skills.tsx`, `SkillDetail.tsx` (xem `SKILL.md`, cây tệp, danh sách case).
- **Xong khi:** Kéo thả thư mục hoặc zip → thấy skill mới.

### Step 3: Tài liệu

- **Files:** `docs/server/README.md` mục Skills.

## Tests

```sh
npm test -w apps/server
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có.

## Kết quả kiểm tra của agent

2026-11-26:

- `apps/server/src/routes/skills.test.ts`: upload thư mục (bỏ thư mục bọc ngoài), zip (bỏ `__MACOSX`), trùng tên 409 / `overwrite=1`, thiếu SKILL.md, name sai, zip chứa `../`, cảnh báo `disable-model-invocation`, xóa. Typecheck và build web OK.
- Dùng `fflate` (giải nén zip; Node không có sẵn). Front matter đọc bằng parser nhỏ (`services/frontmatter.ts`) thay vì thêm thư viện YAML.
- Job trích bước sau khi upload sẽ nối ở 00010 (route nhận hook `onInstalled`).
- Chưa xác minh kéo thả thư mục trên trình duyệt thật.

## Feedback

## Checklist kiểm thử

- [ ] Upload thư mục skill → xuất hiện trong danh sách với đúng description.
- [ ] Upload zip không có `SKILL.md` → báo lỗi rõ.
