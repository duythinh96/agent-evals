# Review và giới hạn kiểm chứng

## Kiểm theo yêu cầu

| Yêu cầu | Hồ sơ đáp ứng |
| --- | --- |
| Có thư mục research, README tổng hợp | research/README.md |
| Steps điều tra cùng cấp, nội dung con rõ ràng | step-00 đến step-07; thư mục 00 đến 08 |
| Nguồn/search/evidence được lưu | Registry 38 sources, search log, evidence mapping và integrity manifest |
| Công cụ nào đánh giá, đánh giá thế nào | 03-tools và 04-evaluation |
| Tiêu chí, rubric, baseline, kết luận | Protocol, metrics, release policy |
| Private skill cho Claude/Codex/Pi | Ecosystem matrix, native adapter requirements |
| Gắn API keys provider | Profiles/roles, route matrix, relay, budget và data flow |
| Chốt app nên build ra sao/cần gì | Architecture/components/contracts, D01–D11 |
| Hướng phát triển và quyết định rõ | ADR alternatives/reopen triggers, P0–P3 acceptance |
| Mẫu để builder bắt đầu | Synthetic skill, 5-case suite, fixtures và expected outputs |

## Đã kiểm chứng trong phiên research

- Đọc primary sources bằng web tools; lưu source locator và giới hạn của mỗi nguồn.
- Rà soát mâu thuẫn: local ≠ offline; static score ≠ impact; loaded ≠ followed; key ≠ universal model route; completed job ≠ pass.
- Kiểm bằng script local: JSON parse, source-ID uniqueness/references, relative links, example files và expected totals, source-record integrity. Kết quả command được lưu tại [checks.json](checks.json) sau khi chạy.
- Kiểm fixture totals chỉ xác nhận ví dụ dữ liệu/expected nhất quán; không thực thi agent skill.

## Chưa được kiểm chứng

Không cài/chạy NVIDIA/Promptfoo/agent CLIs, không gọi inference API, không đo chi phí thực, không chạy Docker/credential relay hoặc network probes. Chưa có private skill và gold labels nội bộ. Không benchmark hay khẳng định framework nào tốt nhất theo thực nghiệm.

Các sample JSON dùng schema proposal; JSON parse thành công không đồng nghĩa app đã hỗ trợ schema này. Source-record hashes chỉ bảo vệ nội dung evidence trong repo, không xác minh toàn trang upstream, authenticity hoặc immutable source commit.

Không live-check lại mọi URL tại bước cuối; source URLs đã được mở trong research, một số redirect/lỗi được lưu search log. Trang mutable có thể đổi. Paper chỉ abstract, tool chủ yếu docs/README, không source-code audit.

## Cách tiếp tục mà không mất traceability

Khi triển khai, tạo hồ sơ spike mới bên dưới `research/experiments/` với ngày/version/command/redacted artifacts và link về question/ADR tương ứng; không chỉnh research này thành “đã test” nếu chưa có evidence. Khi đổi quyết định, append lý do và kết quả đo; giữ nguyên suite/manifest các run cũ.
