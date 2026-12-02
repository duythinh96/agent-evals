# Changelog

## 1.1.1 — 2026-12-02

Sửa test fail do cấu hình test, không do skill (plan 00016).

- `output_matches` chạy với cờ `ms`: `.` khớp cả xuống dòng, `^`/`$` theo dòng. Trước đó câu trả lời đúng liệt kê nhiều dòng vẫn bị chấm trượt.
- Prompt sinh ra cùng ngôn ngữ với prompt gốc (trước đây hướng dẫn cho phép tiếng Việt/Anh nên check tiếng Nhật trượt).
- Case chỉ cần hỏi lại/chuyển giao khai `expect.process: { steps: [] }` để Process là N/A; hướng dẫn tạo suite cập nhật theo.

## 1.1.0 — 2026-12-02

Sửa feedback review của plan 00004–00012 và nâng cấp hiển thị, giới hạn tốc độ (plan 00014, 00015).

- **Giới hạn tốc độ**: nghỉ 10/20/30/60 giây sau mỗi test (mặc định 10s), chọn ở Settings và trang Test, hiện đồng hồ đếm ngược khi chạy. Lỗi 429/502/503 không bị tính fail: chờ rồi chạy lại cùng trial (tối đa 5 lần); hết lượt thì ghi lỗi hạ tầng và loại khỏi điểm.
- **Chấm điểm**: thống nhất công thức Success, nhận diện trigger chặt hơn (`/skill:<tên>` khớp nguyên token, bash phải đọc đúng `SKILL.md`), timeout không tính vào mẫu trigger, phạt mỗi lần lặp bước cấm, Wilson CI cho trigger. Trial lỗi hạ tầng không còn tính là trượt; run toàn lỗi hạ tầng hiện "không đủ dữ liệu", không còn hạng F.
- **Run và report**: trial khóa theo `(run_id, id)` nên chạy lại cùng case không ghi đè; job hủy khi còn chờ kết thúc run đúng cách; report không cắt ở 500 run; xu hướng tách theo model và hash skill; dùng lại bộ prompt đã lưu.
- **Hiển thị**: lưới case × loại prompt có lọc, ngăn chi tiết trial (prompt, lý do chấm, tool call, câu trả lời, log), so sánh hai run, nút chạy lại các trial lỗi.
- **Upload skill**: chặn manifest trùng, zip chứa symlink và zip bomb, ghi đè giữ bản cũ để khôi phục, kéo thả cả thư mục; trang Skills có số case và lần chạy gần nhất.
- **Sinh prompt**: giữ prompt hợp lệ khi lần gọi bổ sung lỗi quota; parser đọc heading `Step N` / `Bước N` kèm lệnh trong code fence.
- **Runner và Settings**: verify báo lỗi khi thiếu pi-ext, kiểm tra model qua `pi --list-models`, che secret trong log, tùy chọn `thinking` (`--thinking`) cho Pi.
- **Kiểm tra skill**: nút "Kiểm tra skill" chạy `agent-skill-evals check`.

Không làm trong bản này: cờ `--keep` của runner và giữ thêm một tag image cũ; số lỗi lint trong bảng Skills; `pi-coding-agent-eval` trong image (không cài được vì `node-pty`); tích hợp skill-harness (plan 00013).

## 1.0.0 — 2026-11-26

Bản đầu tiên của app kiểm thử skill cho Pi (plan 00002–00012).

- Settings Pi lưu local (`data/config/pi/`), build image `agent-evals/pi-runner` có Pi 1.6.1 + pi-ext, kiểm tra cấu hình, che secret trên UI.
- Upload skill (thư mục/zip); trích bước process từ `SKILL.md` bằng parser hoặc Claude/Codex.
- Tạo test suite bằng Claude Code/Codex chạy nền; sửa `index.json` có validate.
- Sinh prompt theo 10 loại mỗi lần TEST; mỗi trial một container; dọn dẹp tự động.
- Chấm 5 tiêu chí (success 35, process 25, trigger 20, robustness 10, hiệu quả 10), xếp loại A–F, khoảng tin cậy Wilson.
- Report theo skill, run, trial; xuất CSV/JSON.
