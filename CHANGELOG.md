# Changelog

## 1.0.0 — 2026-11-26

Bản đầu tiên của app kiểm thử skill cho Pi (plan 00002–00012).

- Settings Pi lưu local (`data/config/pi/`), build image `agent-evals/pi-runner` có Pi 1.6.1 + pi-ext, kiểm tra cấu hình, che secret trên UI.
- Upload skill (thư mục/zip); trích bước process từ `SKILL.md` bằng parser hoặc Claude/Codex.
- Tạo test suite bằng Claude Code/Codex chạy nền; sửa `index.json` có validate.
- Sinh prompt theo 10 loại mỗi lần TEST; mỗi trial một container; dọn dẹp tự động.
- Chấm 5 tiêu chí (success 35, process 25, trigger 20, robustness 10, hiệu quả 10), xếp loại A–F, khoảng tin cậy Wilson.
- Report theo skill, run, trial; xuất CSV/JSON.
