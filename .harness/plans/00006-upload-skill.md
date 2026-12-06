---
title: "Upload skill"
description: "Trang Skills: upload thư mục hoặc zip skill vào data/skills/<name>/, kiểm tra SKILL.md, xem và xóa."
state: direct
status: idle
modules: [server, web]
depends_on: ["00004"]
review: "1/2"
approve: false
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

- Nhóm C (2026-12-01): `npx vitest run apps/server/src/routes/skills` đạt 7/7. Sửa: từ chối đường dẫn đích trùng (hai manifest), chỉ bỏ thư mục bọc khi mọi tệp cùng thư mục (zip thiếu SKILL.md trả "Không thấy SKILL.md"), chặn symlink và zip bomb (số entry, tổng dung lượng) trong `unzipSkill`, kiểm `Content-Length` trước khi parse multipart, ghi đè giữ bản cũ ở `.backup-*` và khôi phục khi rename lỗi. Web: bảng Skills có cột Test case và Lần chạy gần nhất (gộp từ `/api/suites`, `/api/runs`), kéo thả thư mục đọc cây qua `webkitGetAsEntry`. Typecheck phần web/skills sạch.
- Chốt hành vi: upload chạy parser đồng bộ (miễn phí), job `steps-extract` chỉ tạo khi gọi endpoint extract (theo 00010); không thêm job tự động khi upload.
- Chưa xác minh: kéo thả thư mục và upload thật trên trình duyệt; kiểm tra giới hạn kích thước với request chunked không có `Content-Length` (vẫn bị chặn sau khi parse bởi `install`).

2026-11-26:

- `apps/server/src/routes/skills.test.ts`: upload thư mục (bỏ thư mục bọc ngoài), zip (bỏ `__MACOSX`), trùng tên 409 / `overwrite=1`, thiếu SKILL.md, name sai, zip chứa `../`, cảnh báo `disable-model-invocation`, xóa. Typecheck và build web OK.
- Dùng `fflate` (giải nén zip; Node không có sẵn). Front matter đọc bằng parser nhỏ (`services/frontmatter.ts`) thay vì thêm thư viện YAML.
- Job trích bước sau khi upload sẽ nối ở 00010 (route nhận hook `onInstalled`).
- Chưa xác minh kéo thả thư mục trên trình duyệt thật.

## Feedback

### Code review (2026-12-01)

Kết luận: cần xử lý các mục dưới đây và chạy lại `npm test -- apps/server/src/routes/skills.test.ts` đến khi tất cả test đạt.

- **A. Thay đổi code**
  - **Nghiêm trọng** — `apps/server/src/services/skills.ts:162`: Service chỉ kiểm tra manifest đầu tiên nhưng vòng ghi tệp chấp nhận đường dẫn trùng. Upload hai manifest ở cùng vị trí trả 201. Từ chối đường dẫn đích trùng sau khi chuẩn hóa và kiểm tra đúng một manifest trước khi ghi staging.
  - **Nên sửa** — `apps/server/src/routes/skills.ts:65`, `apps/server/src/services/skills.ts:54`: Giới hạn 20 MB được kiểm tra sau khi đã đọc multipart và giải nén ZIP vào bộ nhớ. Kiểm tra giới hạn request trước khi parse, đồng thời giới hạn số entry và tổng dung lượng giải nén trước và trong khi đọc ZIP. Kiểm tra và từ chối entry symlink như thiết kế, hiện chưa có bước kiểm tra loại entry.
  - **Nên sửa** — `apps/server/src/services/skills.ts:176`: Ghi đè xóa bản đang dùng trước khi chuyển staging. Nếu rename lỗi, bản cũ bị mất. Giữ bản cũ đến khi xác nhận bản mới đã được chuyển thành công và có đường khôi phục nếu thao tác lỗi.
- **B. Logic theo yêu cầu**
  - **Nên sửa** — `apps/server/src/services/skills.ts:45`: ZIP chỉ có một tệp ở gốc và thiếu manifest trả 400 với “Không có tệp nào”. Chỉ bỏ lớp bọc khi mọi tệp thực sự nằm dưới cùng một thư mục và trả lỗi thiếu `SKILL.md` rõ ràng.
  - **Nên sửa** — `apps/web/src/pages/Skills.tsx:112`: Bảng thiếu số test case và lần chạy gần nhất. Lấy dữ liệu từ suite và run theo tên skill, kiểm tra cả skill mới chưa có lịch sử.
  - **Nên sửa** — `apps/web/src/pages/Skills.tsx:72`: Handler thả chỉ đọc danh sách File và không duyệt nội dung thư mục. Bổ sung đọc cây thư mục với đường dẫn tương đối, rồi kiểm thử kéo thả trên trình duyệt. Kết quả review hiện dựa trên code, chưa xác minh thao tác trình duyệt.
  - **Lệch yêu cầu giữa các plan** — `apps/server/src/routes/skills.ts:15`: Upload gọi parser đồng bộ. Job trích bước chỉ được tạo khi gọi endpoint extract theo hành vi được tài liệu hóa sau 00010. Cần đồng bộ yêu cầu 00006 với hành vi đã chốt hoặc bổ sung job nếu yêu cầu upload tự tạo job vẫn áp dụng.
- **C. Tests** — Lệnh trong plan `npm test -w apps/server` thiếu script test ở workspace. Lệnh thay thế `npm test -- apps/server` có 55 đạt, 5 lỗi. Hai test mới trong `routes/skills.test.ts` xác nhận lỗi ZIP thiếu manifest và manifest trùng. Ba lỗi còn lại thuộc test pool, cách ly trial giữa các run và hủy run đang chờ trong `runOrchestrator.test.ts` đã có thay đổi từ trước lượt review và nằm ngoài phạm vi 00006. Typecheck và build web đạt.
- **D. Trùng lặp** — `suites.ts` đã dùng chung `safeRelPath` và `walkFiles` từ service skill. Giữ hợp đồng của helper dùng chung khi sửa validate upload.
- **E. Tương đồng và tài liệu** — Đã đối chiếu [Agent Skills spec](https://agentskills.io/specification) về manifest và metadata bắt buộc. README server mô tả multipart, staging, ghi đè và luồng parser sau upload. Cập nhật lệnh test trong plan về script tại repo root.
- **F. Checklist kiểm thử** — 1/2. Upload multipart thư mục và GET danh sách xác nhận đúng description. ZIP thiếu manifest trả 400 nhưng nội dung báo lỗi sai. Giữ nguyên checkbox chờ người dùng xác nhận.


## Checklist kiểm thử

- [ ] Upload thư mục skill → xuất hiện trong danh sách với đúng description.
- [ ] Upload zip không có `SKILL.md` → báo lỗi rõ.
