# Step 03 — Khảo sát công cụ đã có

Đã đọc nguồn cho NVIDIA SkillEvaluator, Anthropic skill-creator, Promptfoo skill testing, OpenAI plugin-eval, Inspect AI, DeepEval, fede0089/skill-eval và Alibaba skill-up. [Bảng so sánh](03-tools/README.md).

Phát hiện thay đổi hướng: có nhiều đường đánh giá chạy local; không cần bắt người dùng public skill. Framework “local” vẫn có thể gọi model, tải scanner, telemetry hoặc publisher.

Quyết định: app kiểm soát data policy và evidence contract; làm spike reuse trước khi đầu tư backend lớn. Không lấy điểm static của một tool làm kết luận performance. Không cài hoặc chạy công cụ trong phiên research này.
