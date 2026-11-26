---
title: "Tích hợp skill-harness (tùy chọn)"
description: "Mở rộng sau MVP: chạy baseline không skill để đo lift, LLM judge và độ ổn định, tham khảo hoặc gọi skill-harness trong container."
state: idea
status: idle
modules: [runner, evaluator]
depends_on: ["00012"]
---

# Tích hợp skill-harness (tùy chọn)

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Không nằm trong MVP; chỉ làm khi người dùng yêu cầu sau khi 00012 `done`.

## Yêu cầu

Bổ sung ba khả năng mà [`skill-harness`](https://github.com/mojomanyana/skill-harness) có còn MVP chưa có:

1. **Lift**: chạy cùng prompt ở chế độ tắt skill (`--no-skills`, giống mode `red`) để biết skill có thực sự giúp hay model tự làm được.
2. **LLM judge** cho check `judge` trong `index.json` (model judge khác model được test).
3. **Stability**: báo các ô (case × loại prompt) lật kết quả giữa các run.

Cần khảo sát lại trước khi viết plan: phiên bản Pi mà skill-harness chứng nhận có khớp `piVersion` trong `runner.json` không; nên gọi CLI `skill-harness` trong container (chuyển `index.json` sang `specification.yaml`) hay tự làm ba tính năng trên trong evaluator.

## Khảo sát

- 2026-11-26: `skill-harness` 1.0.4 (MIT), lệnh `run`, `grade`, `stability`, `harvest`; mode `green` / `force` / `red`; judge chạy qua Pi; spec tại `<skill>/tests/specification.yaml`.

## Liên quan

- Plan tổng mục Khảo sát, bảng extension eval skill.

## Thiết kế & quyết định

Chưa chốt (state `idea`).

## Steps

Chưa có.

## Tests

Chưa có.

## Checklist implement

- [ ] Khảo sát lại và viết Steps.
- [ ] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Có làm sau MVP hay không.

## Kết quả kiểm tra của agent

## Feedback

## Checklist kiểm thử

- [ ] Report hiển thị lift (có skill so với không skill) cho cùng bộ prompt.
