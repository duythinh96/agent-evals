---
title: "Nâng cấp hiển thị, mức rate limit và dùng extension eval"
description: "Giữ logic app hiện tại; cải thiện hiển thị kết quả, thêm các mức rate limit, lint skill bằng agent-skill-evals và cài pi-coding-agent-eval vào image Pi."
state: direct
status: idle
modules: [harness, contracts, server, web, runner, evaluator]
depends_on: []
---

# Nâng cấp hiển thị, mức rate limit và dùng extension eval

Thay cho hướng "thay hẳn app bằng promptfoo" (đã bỏ vì không đúng ý người dùng, 2026-12-02). Người dùng muốn: dựng lại app dùng hai gói eval, để Pi cài và test ngay trong app; logic chấm giữ như cũ; hiển thị tốt hơn; có nhiều mức rate limit.

## Yêu cầu

1. Logic chạy trial (Docker + Pi) và chấm 5 tiêu chí giữ nguyên.
2. Hiển thị kết quả tốt hơn, học từ giao diện `promptfoo view`.
3. Thêm các mức rate limit chọn nhanh.
4. Dùng [`agent-skill-evals`](https://github.com/akshay5995/agent-skill-evals) và [`pi-coding-agent-eval`](https://github.com/alexshpunt/pi-coding-agent-eval) ở phần phù hợp.

## Khảo sát

- 2026-12-02: `agent-skill-evals@0.1.2` **không phải Pi package** (không có trường `pi`); nó là plugin của `promptfoo`, xuất `./agent`, `./assertions`, `./test-generator`. Pi không `pi install` được. Phần dùng được: lệnh `check` (lint skill tĩnh, đã thử, bắt lỗi tham chiếu thiếu và `SKILL.md` quá dài).
- `pi-coding-agent-eval@0.1.1` **là Pi package** (`pi.skills = ./skills`, từ khóa `pi-package`): cài bằng `pi install npm:pi-coding-agent-eval`, cho 3 skill hướng dẫn viết/xem eval và extension `disable-thinking` (ép tắt thinking đúng cách theo provider, giảm token và số request). Lõi so sánh profile chạy bên ngoài Pi nên không chạy "trong" Pi. Peer: Pi `^0.84.0`, trong khi image đang ghim Pi `1.6.1`; chưa kiểm chứng tương thích.
- Rate limit hiện có: `concurrency`, `trialDelaySec`, `rateLimitRetries` (plan 00011 Feedback).

## Liên quan

- [00011](00011-trang-test-va-dieu-phoi-run.md), [00012](00012-report-theo-skill.md), [00009](00009-phan-tich-event-va-cham-diem.md): sửa tiếp hạng F khi toàn lỗi hạ tầng.

## Thiết kế & quyết định

- Giữ app hiện tại; không xóa code.
- **Mức rate limit** (người dùng chốt 2026-12-02): 4 mốc **10 / 20 / 30 / 60 giây**, mặc định **10s**. Đó là thời gian nghỉ sau mỗi test xong rồi mới chạy test tiếp. Chọn ở Settings (mặc định) và ghi đè ở trang Test; hiển thị trên trang tiến độ khi test, kèm đồng hồ đếm ngược khi đang nghỉ. Không thêm Retry-After hay circuit breaker.
- **Lỗi tạm thời** 502, 503, 429 (và thông báo rate limit / Bad Gateway / Service Unavailable): không coi là fail; chờ đúng số giây của mức đã chọn rồi chạy lại cùng trial, tối đa `transientRetries` lần (mặc định 5). Hết lượt thì ghi `error` (lỗi hạ tầng), loại khỏi điểm Success/Robustness/Consistency như các điểm khác; run không còn trial chấm được thì không có hạng.
- **Hiển thị**: bảng lưới case × loại prompt có lọc đạt/trượt/lỗi; ngăn kéo chi tiết trial (output, lý do chấm, log); so sánh hai run cạnh nhau; tiến độ live có trạng thái rate limit (đang chờ, đang thử lại, đã tạm dừng); run toàn lỗi hạ tầng ra "không đủ dữ liệu", không hạng F; chạy lại riêng các trial lỗi.
- **Lint skill**: nút trên trang Skill gọi `agent-skill-evals check`; phải kiểm chứng gói chạy được khi không cài `promptfoo` (peer).
- **Extension**: thêm `pi install npm:pi-coding-agent-eval` vào image và tùy chọn "tắt thinking" cho mỗi run; thêm vào image chỉ sau khi xác nhận chạy với Pi 1.6.1.

## Steps

### Step 1: Mức rate limit và retry lỗi tạm thời
- **Files:** `packages/contracts/src/{piSettings,runReport,job}.ts`, `packages/evaluator/src/scoreRun.ts`, `apps/server/src/services/runOrchestrator.ts`, `apps/server/src/jobs/jobManager.ts`, Settings, Test và RunProgress ở `apps/web`.
- **Xong khi:** test cho 4 mốc, retry 502/503/429 chờ đúng số giây, hết lượt thì `error` không tính điểm; UI hiện mức và đếm ngược.

### Step 2: Hiển thị
- **Files:** `apps/web/src/pages/Reports.tsx`, `RunProgress.tsx`, components mới.
- **Xong khi:** các mục hiển thị ở Thiết kế hoạt động trên dữ liệu run thật.

### Step 3: Lint skill bằng `agent-skill-evals`
- **Files:** `apps/server/src/services/skillLint.ts`, route và nút ở `apps/web`.
- **Xong khi:** `check` chạy qua API và hiện lỗi/cảnh báo.

### Step 4: Extension `pi-coding-agent-eval` trong image
- **Files:** `packages/runner/src/defaults.ts`, `docs/runner`.
- **Xong khi:** image build, `pi list` thấy gói, verify thinking off chạy được với Pi 1.6.1.

## Tests

- `npm test`, `npm run typecheck`, `npm run build`, kiểm tra link và secret của Harness.

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4 (theo kết luận khảo sát: dùng `--thinking`, không thêm gói vào image)
- [ ] Cập nhật tài liệu liên quan.
- [ ] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Ý "Pi sẽ cài nó": chỉ `pi-coding-agent-eval` cài được bằng `pi install`, và chỉ cho skill hướng dẫn cùng extension `disable-thinking`. `agent-skill-evals` không cài vào Pi được, nên dùng như thư viện/CLI của server (lint). Mặc định trên đây làm đúng như vậy. Xác nhận bảng mức rate limit và thứ tự Step 1 → 4 rồi chuyển `direct`.

## Kết quả kiểm tra của agent

- Step 1 (2026-12-02): `npm run typecheck` sạch; `npm test` 155/155 (thêm test cho mức nghỉ mặc định 10s, từ chối mức ngoài 10/20/30/60, retry 429/502/503 chờ đúng số giây, không retry lỗi thật, hết lượt thì `error` không tính điểm và không có hạng). Đã đổi kỳ vọng ở `evaluator.test.ts` (Success 40 → 50) vì trial lỗi hạ tầng không còn tính là trượt.
- Chưa xác minh: giao diện trên trình duyệt (chọn mức, đồng hồ đếm ngược) và chạy thật với proxy.
- **Step 4 (2026-12-02), kết luận: không thêm `pi-coding-agent-eval` vào image mặc định.** Thử trong container tạm từ image hiện có (không gọi model): (1) `pi install npm:pi-coding-agent-eval@0.1.1` lỗi `node-pty` (gyp, không có công cụ build); (2) `pi` manifest của gói chỉ có `skills`, không tự nạp extension; (3) `npm install --ignore-scripts` ra 254 gói, `pi -e .../disable-thinking.js --thinking off` nạp không lỗi trên Pi 1.6.1 nhưng peer là Pi `^0.84.0` và chưa kiểm chứng tác dụng. Thay bằng trường `thinking` trong `runner.json` (cờ `--thinking` của Pi 1.6.1, Settings có ô chọn; `off` giảm token/request). Test: `trial.test.ts` (piCommand với `thinking`). Chưa xác minh: tác dụng của `off` với proxy `local-proxy` (cần gọi model). Chưa nối theo từng run: cần thêm `thinking` vào `startRunBody` và `RunConfig` rồi truyền `{ ...cfg, thinking }` cho `runTrial` ở orchestrator, cùng ô chọn ở Test.tsx.

### Step 3 (2026-12-02)

- Thêm `agent-skill-evals@0.1.2` vào `apps/server` bằng `npm install --legacy-peer-deps`: `check` chạy được **không cần `promptfoo`** (không có `node_modules/promptfoo`).
- `services/skillLint.ts`: spawn `node dist/cli/init.mjs check <dir> --json` (không qua shell, timeout 20s, `cwd` là thư mục skill, `env` chỉ có PATH); route `GET|POST /api/skills/:name/lint`; chỉ giữ chẩn đoán `skill.*` vì `test_pack.*`, `budget.*`, `routing.*` kiểm Test Pack của promptfoo (CLI luôn báo lỗi `test_pack.read` khi thiếu `tests/<skill>.yaml`).
- UI: khung "Kiểm tra skill" ở trang chi tiết skill (`SkillLintPanel`). Không làm tóm tắt trong bảng Skills (mỗi dòng một tiến trình).
- Kiểm tra: `skillLint.test.ts` 5/5 (skill mẫu không lỗi, skill thiếu tệp tham chiếu báo `skill.reference.missing`, lọc `test_pack.*`, route GET/POST/404); `npm test` 160/160, `npm run build` đạt. Trên server dev đang chạy, `POST /api/skills/file-finder/lint` trả lỗi `skill.reference.missing` cho `{download_url}`.
- `npm run typecheck` lúc cuối báo 2 lỗi ở `runOrchestrator.ts` (`RunnerConfig`, `ImageMeta` chưa import) do thay đổi đang làm dở ngoài phạm vi Step 3, không thuộc phần này.
- Chưa xác minh: bấm nút trên trình duyệt; `import.meta.resolve('agent-skill-evals/agent')` chỉ chạy dưới `tsx`/vitest, chưa thử bản build khác.

### Step 2 (hiển thị)

- Đã làm: lưới case × loại prompt có lọc (`ResultGrid`), ngăn chi tiết trial (`TrialDrawer`), so sánh hai run (`RunCompare`), nhãn "lỗi hạ tầng" và "không đủ dữ liệu" (`RunScoreBadge`, `ScoreBoard`), `POST /api/runs/:id/rerun-errors` + nút trên trang run. Tách `prepareEnvironment`/`runPlanned` trong `runOrchestrator.ts` để run mới và chạy lại dùng chung logic retry/chấm.
- Kiểm tra: `npm run typecheck` sạch; `npm test` 170/170 (thêm `reportLogic.test.ts` cho lưới, lọc, không đủ dữ liệu, so sánh; 3 test `rerun error trials` ở `runOrchestrator.test.ts`); `npm run build` đạt; kiểm tra link và secret của Harness đạt.
- Chưa xác minh: thao tác trên trình duyệt (bấm ô, ngăn chi tiết, so sánh, nút chạy lại), chạy lại với proxy thật. Trang Test (`Test.tsx`, danh sách run gần đây) chưa dùng nhãn "không đủ dữ liệu" vì ngoài phạm vi Step 2.

### Tổng hợp (2026-12-02)

`npm run typecheck` sạch, `npm test` 171/171, `npm run build` đạt, kiểm tra link (docs, harness) và secret đạt. Đã nối tùy chọn `thinking` theo từng run (contracts, `startRunBody`, orchestrator, ô chọn ở Test) kèm test. Chưa xác minh: thao tác trên trình duyệt (lưới, ngăn chi tiết, so sánh, chạy lại trial lỗi, đồng hồ đếm ngược, nút lint), chạy thật qua proxy, tác dụng của `--thinking off` với `local-proxy`. `pi-coding-agent-eval` không cài được vào image (`node-pty`), chỉ dùng cờ `--thinking` của Pi.

## Feedback

## Checklist kiểm thử

- [ ] Chọn từng mức rate limit ở trang Test và thấy hành vi nghỉ/thử lại tương ứng trong log run.
- [ ] Run gặp 429 liên tiếp tự tạm dừng rồi chạy tiếp, trial lỗi không làm hạ điểm.
- [ ] Trang Reports có lưới, lọc, ngăn chi tiết và so sánh hai run.
- [ ] Nút lint skill hiện kết quả `check`.
