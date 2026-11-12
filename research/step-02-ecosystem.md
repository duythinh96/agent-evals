# Step 02 — So sánh chuẩn và agent host

Đã đọc Agent Skills specification/integration và tài liệu skill/headless của Codex, Claude Code, Pi. [Ma trận chi tiết](02-ecosystem/README.md).

Phát hiện: cấu trúc `SKILL.md` dùng chung không khiến runtime semantics giống nhau. Cơ chế invoke, frontmatter mở rộng, discovery scope và trace khác nhau.

Quyết định: adapter riêng cho từng host; có portable lint và compatibility warnings riêng. Không tự chuyển đổi frontmatter rồi âm thầm tuyên bố tương thích. Tách auto-discovery test khỏi forced execution test.
