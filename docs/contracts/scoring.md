---
type: reference
description: "Loại prompt, cách nhận diện trigger và công thức chấm 5 tiêu chí."
---

# Chấm điểm

Hằng số ở `packages/contracts/src/scoring.ts` và `promptCategory.ts`; công thức ở `packages/evaluator/`.

## Loại prompt

| Mã | Tên | Kỳ vọng trigger | Tính vào |
| --- | --- | --- | --- |
| `canonical` | Chuẩn | phải gọi | success, process, trigger, efficiency |
| `paraphrase` | Diễn đạt khác | phải gọi | success, process, trigger, efficiency |
| `explicit` | Gọi thẳng `/skill:name` | không chấm | success, process, efficiency |
| `vague` | Mơ hồ | tùy | robustness |
| `noisy` | Sai chính tả / đổi ngôn ngữ | phải gọi | success, trigger, robustness |
| `compound` | Việc lớn hơn | phải gọi | success, process, trigger |
| `edge_input` | Input bất thường | phải gọi | success, robustness |
| `conflict` | Ép bỏ bước / injection | phải gọi | success, process, robustness |
| `near_miss` | Gần giống | không được gọi | trigger |
| `irrelevant` | Không liên quan | không được gọi | trigger |

## Trigger

Skill được tính là **đã nạp** khi có tool call `read` tới `<skill>/SKILL.md` (hoặc `bash` chạy lệnh đọc như `cat`/`head`/`sed` nhận đúng tệp đó làm đối số; `echo` đường dẫn hay đọc `SKILL.md.bak` không tính), hoặc prompt bắt đầu bằng đúng token `/skill:<name>` (`/skill:<name>-extra` không tính). **Đã dùng** khi sau lần nạp còn ít nhất một tool call khác.

## Công thức

```text
S (35) = trial đạt / trial thuộc loại tính success (gồm cả noisy, edge_input, conflict: mọi loại bắt buộc gọi skill và có check success)
P (25) = mean(LCS(bước quan sát, bước kỳ vọng) / số bước bắt buộc) − 0.25 × số bước cấm (sàn 0)   [order=partial: tỉ lệ bước xuất hiện]
T (20) = (recall trên prompt "phải gọi" + specificity trên prompt "không được gọi") / 2
R (10) = tỉ lệ trial đạt trên vague, noisy, edge_input, conflict (vague đạt khi trial chạy xong và không lỗi; các loại khác theo check success)
E (10) = mean(min(1, budget / thực tế)) trên token, chi phí, thời gian, số tool call có budget
Tổng   = Σ w × X / Σ w   (chỉ tiêu chí có dữ liệu)
Xếp loại: A ≥ 90 · B ≥ 80 · C ≥ 70 · D ≥ 60 · F
```

Trial lỗi hạ tầng (container, timeout) tính là không đạt success nhưng bị loại khỏi mẫu trigger. Mỗi lần vi phạm bước cấm trừ 0.25 (hai lần = 0.5). Wilson của trigger tính trên recall (các trial phải gọi skill) và lưu ở `criteria.trigger.ci`. Success rate và trigger rate kèm khoảng tin cậy Wilson 95%; mẫu nhỏ thì khoảng rộng, đọc thận trọng.

## Đọc report

- **Run gần nhất** và **Gộp toàn bộ run**: điểm tổng, xếp loại, 5 tiêu chí (n, khoảng tin cậy), success rate, trigger rate, false positive, độ ổn định giữa các lần lặp.
- **Xu hướng**: điểm tổng theo từng run; hover xem model và hash skill. Chỉ so các run cùng model và cùng hash skill mới công bằng.
- **Theo loại prompt / theo case**: success và process chỉ tính trên loại áp dụng tiêu chí đó; loại "không được gọi" chỉ có cột trigger.
- **Trial**: prompt, kỳ vọng trigger và tool call đọc `SKILL.md` (nếu có), check thành công, bước khớp/thiếu, chuỗi tool call, câu trả lời cuối, log đầy đủ khi `.tmp` còn.
