# Nguồn, evidence và cách diễn giải

[sources.json](sources.json) là registry: ID, URL gốc, ngày truy cập, loại nguồn, trích đoạn ngắn có thể tìm trên trang, finding và limitation. [search-log.json](search-log.json) ghi truy vấn và các lần truy cập lỗi. [Evidence map](evidence/README.md) nối phát hiện với quyết định.

## Thứ bậc bằng chứng

1. Specification và host docs: xác nhận format/interface được công bố.
2. Maintainer source/README/design: xác nhận tính năng được mô tả, chưa chứng minh runtime trong môi trường này.
3. Paper: trong phiên này chỉ đọc abstract/metadata; dùng phương pháp và giới hạn, không sao chép kết quả làm dự báo.
4. Execution evidence: **chưa có**; dành cho spike sau research.
5. Đề xuất app: suy luận của research, phải phân biệt với tuyên bố của nguồn.

Mỗi link source trong phần phân tích trỏ primary page. Registry có trích đoạn để đối chiếu khi trang đổi; không lưu bản sao toàn văn. `evidence-integrity.json` chứa hash của từng record đã lưu, **không phải** hash của toàn bộ trang web hoặc Git commit upstream.

## Ghi nhận truy cập và freshness

- Web tool đã mở source, không chỉ đọc snippet tìm kiếm. `main` và docs online có thể thay đổi sau 2026-11-11. Trước build phải pin tool release/image/model config rồi chạy probes.
- Paper SkillsBench quan sát v4, SWE-Skills-Bench v2. Không trộn số phiên bản cũ với abstract hiện hành.
- Một số link tự chuyển hướng: OpenAI Codex docs sang Learn; Pi repo sang `earendil-works/pi`. Nguồn được ghi theo trang thực đọc.
- Tìm nguồn không hoàn toàn exhaustive; đây không phải systematic literature review hoặc kiểm toán toàn bộ source code các tool.
- Không dùng bảng stars/downloads để khẳng định tool tốt hoặc host phổ biến nhất.

## Community evidence còn thiếu

Đã đọc Community Wisdom và Navigator skill, tìm tools theo `devrelay`, `dev.to`, `semantic`, `challenges`, `mlh`. Không có DevRelay gateway trong danh sách công cụ khả dụng. Không có bài DEV nào được công cụ đó trả về, nên hồ sơ không gán “community consensus”, không bịa link bài viết, không thay bằng comment tìm kiếm để chứng minh technical facts.

Khi có gateway: tìm cả “private agent skill evaluation baseline reproducibility” và “skill evaluator false positives LLM judge pitfalls”; đọc 2–3 bài có nội dung thực cùng comments; thêm findings thứ cấp và chỉ mở ADR nếu phát hiện tác động có thể tái lập. Đây là bổ sung community context, không là điều kiện ngăn research hiện tại hoàn thành.
