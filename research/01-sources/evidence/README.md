# Evidence → finding → quyết định

Các trích đoạn gốc ngắn và URL nằm trong [registry](../sources.json). Bảng này là diễn giải, không phải kết quả chạy tool.

| Evidence | Finding có thể bảo vệ | Suy luận cho app | Quyết định |
| --- | --- | --- | --- |
| S01, S34: format và lifecycle | Format portable có metadata và resources; loading là công việc của host | Lint chung, execution adapter riêng | D02, D03 |
| S06–S10, S12: host docs | Discovery, invoke và traces khác nhau | Không chuẩn hóa mất semantic host | D03 |
| S02, S16, S17: paired eval | Có/không skill giúp đo thay đổi trên cùng task | Freeze case và so sánh matched pairs | D04 |
| S04, S20: trace-based checking | Có thể dùng event/skill-read làm evidence | Gắn source event, phân biệt proxy/confirmation | D05 |
| S05, S11, S18 | Grader có sai số; infra/grader lỗi khác outcome sai | Tách trạng thái, calibration và coverage | D05, D06 |
| S14, S15, S35 | Framework live eval đã có, nhưng prerequisites và routes riêng | Spike reuse; không quảng cáo Pi support chưa xác minh | D07 |
| S20–S24, S26, S27 | Có tool local; có paths gọi dịch vụ ngoài | Local-first chưa đủ; cần chính sách egress | D01, D08 |
| S28, S29 | API usage có điều kiện retention/processor riêng | Provider profiles có data-policy label | D08 |
| S30 và S23 | Isolation phụ thuộc cách thực thi và cấu hình | Disposable trials, no host secrets, trusted graders | D09 |
| S31–S33 | Stack đề xuất có APIs/docs phù hợp | Một app local, không cần distributed infra ngay | D10 |
| S38 | Background behavior ảnh hưởng usage/latency | Pin cache/session/compaction config | D04, D11 |

## Điều chưa suy ra được từ bằng chứng

- Không suy “skill lint tốt” thành “task success cao”.
- Không suy “có tool gọi Skill/đọc SKILL.md” thành “đã làm đúng quy trình”.
- Không suy “không thấy event” thành “không kích hoạt” nếu adapter thiếu quan sát.
- Không suy “có API key” thành “agent nào cũng dùng được”.
- Không suy “có Docker” thành “không rò dữ liệu” hoặc “không thể thoát sandbox”.
- Không suy “framework có nhiều backend” thành “mọi backend đã kiểm chứng”.
- Không suy “paper cho thấy lift” thành “private skill này chắc chắn có ích”.

## Phương án phát triển cần thêm evidence

Xem P0 trong [roadmap](../../07-roadmap/README.md): đo trace completeness, baseline contamination, egress và cancellation trên pinned versions. Kết quả spike cần lưu `command`, version, stdout/stderr đã redact, exit status, network observations, artifact hashes và kết luận theo từng câu hỏi. Research hiện tại không tự tạo các log execution đó.
