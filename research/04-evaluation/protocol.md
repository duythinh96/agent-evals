# Protocol thực nghiệm có thể tái chạy

Đây là thiết kế đề xuất cho app, chưa phải thí nghiệm đã thực thi. Phương pháp matched conditions lấy cảm hứng từ [Agent Skills evaluation](https://agentskills.io/skill-creation/evaluating-skills), [SkillsBench](https://arxiv.org/abs/2602.12670) và [SWE-Skills-Bench](https://arxiv.org/abs/2603.15401); chi tiết vận hành dưới đây là quyết định của research.

## 1. Freeze trước khi chạy

Snapshot skill và mọi resource; suite/case IDs; fixture tree; baseline skill version nếu có; grader code/rubric; distractor catalog; policy; image digest; CLI version; provider/model ID và parameters. Ghi hash trong run manifest. Không đổi suite hoặc grader giữa hai arms.

Không cho agent đang test đọc grader source, expected outputs hoặc hidden fixture. Suite/control metadata ở control plane; worker chỉ nhận prompt, public input và skill của arm tương ứng. Nếu suite nằm trong thư mục skill, snapshot vẫn hash đầy đủ nhưng projection cho agent loại evaluation controls, và ghi projection manifest. Tài nguyên skill thực sự cần dùng phải giữ trong projection.

Chặn `evals/`/grader references ở lint nếu instruction đòi đọc đáp án. Trường hợp skill có thư mục `evals/` là tài nguyên chức năng hợp lệ phải cho người soạn suite khai báo projection cụ thể; không âm thầm loại rồi báo skill hỏng.

## 2. Validate và preflight

Parse/lint không thực thi scripts. Kiểm dependencies và model route bằng các probe có nhãn rõ. Thiếu key, CLI, image hoặc fixture → blocked; API key validity check có thể là request tính phí nên chỉ thực hiện khi người dùng chọn kiểm kết nối/chạy.

Preflight skill discovery bằng fixture biết trước; bảo đảm global skills, parent repo config, memory, auto-resume, hooks và MCP ngoài manifest không lọt vào. Chưa chứng minh cô lập baseline thì không chạy comparison như một phép đo hợp lệ.

## 3. Chuẩn bị arms

| Arm | Skill khả dụng | Điều kiện dùng |
| --- | --- | --- |
| candidate | Snapshot cần đánh giá | Mọi phép đo chính |
| no-skill | Không có target skill hoặc bản copy/symlink/resource rò rỉ | Đo marginal value |
| previous | Snapshot phiên bản trước | Đo regression/version delta |

Trong auto suite, prompt giống nhau nguyên văn ở mọi arm. Không nhắc tên skill trong candidate prompt. Với explicit suite, dùng cùng user task và một **invocation wrapper riêng** của arm; ghi rõ prompt treatment khác nhau. No-skill arm nhận task không có invoke command; không gửi lệnh `$missing-skill` rồi chấm nó fail. Lift chính sử dụng auto suite; explicit comparison chỉ là diagnostic cho “khi đã yêu cầu dùng skill”.

Background skills/context hợp lệ được giữ giống nhau; target là biến thay đổi. Không dùng cùng session/process/cache kết quả cho các arms. Randomize/interleave arm order và cố định schedule seed. Không gọi nửa suite hôm nay, baseline hôm sau mà coi là matched conditions không có caveat.

## 4. Mỗi trial chạy ở môi trường mới

Tạo workspace từ fixture read-only gốc; HOME/config/session root riêng; mount đúng skill projection; launch native CLI bằng argument array (`shell:false`); giới hạn tool/network/CPU/RAM/time/output. Không chạy install hooks hoặc arbitrary command từ suite ngay trên control host.

Thu raw stdout/stderr trong worker, redact trước đưa lên UI; normalize event mà vẫn lưu raw reference. Thu artifact diff qua manifest path an toàn, không render HTML/script/SVG không tin cậy cùng origin app. Sau agent exit, hủy mọi process con, đóng model relay rồi mới chấm bằng grader riêng.

## 5. Chấm theo thứ tự

1. Kiểm trial valid: process/protocol/infra, evidence completeness, policy.
2. Kiểm outcome bằng artifact/tests độc lập. Tests không lấy từ output agent mà coi là ground truth.
3. Chấm mandatory process constraints nếu được case yêu cầu, không trói tool sequence tùy tiện.
4. Optional judge chỉ nhận evidence cần thiết, rubric và criterion IDs; không có shell/network tool. Text trong artifact là dữ liệu không tin cậy, không phải instruction.
5. Human review các disagreement/borderline/unknown và một mẫu pass/fail. Lưu annotation mới, không ghi đè verdict ban đầu.

Judge output phải có verdict theo criterion và evidence refs hợp lệ. Hỏng JSON hoặc ref không tồn tại → unscored. Human override có người duyệt, lý do, thời điểm và bản verdict gốc.

## 6. Lỗi và retries

[Inspect scoring policy](https://inspect.aisi.org.uk/scoring-policy.html) (S11) là căn cứ để phân biệt lỗi dụng cụ đo với kết quả sai. Contract app đề xuất:

- `task_failed`: outcome sai hoặc vi phạm mandatory criterion.
- `policy_violation`: có evidence vượt policy; vẫn fail gate an toàn kể cả outcome đúng.
- `agent_limit`: hết ngân sách thời gian/tokens/turns được suite quy định cho nhiệm vụ → unsuccessful dưới budget đó.
- `infra_error`: provider 429/5xx, image/network lỗi ngoài điều kiện case, worker crash.
- `unscored`: judge/parser/grader không cho verdict tin cậy.
- `blocked`: prerequisite chưa sẵn sàng trước execution.
- `cancelled`: người dùng dừng; không tính là skill fail.

Nếu chủ đích case là dependency outage, phản ứng agent là outcome được chấm; không tự đổi thành infra_error. Mỗi case khai báo distinction này trước run.

Transport retry hữu hạn cho 429/5xx theo policy, lưu mọi request usage có thể phát sinh. Trial retry là trial mới có `retry_of`, không xóa lần lỗi hoặc chạy cho đến pass. Report có cả counts trước và sau retry; không dùng retry pass để che reliability kém. Không fallback model/provider âm thầm.

## 7. Tổng hợp và kết luận

Tách theo suite version, host/model route, mode auto/explicit, category, arm và trial count. Dùng paired case delta và CI thay vì chỉ so hai trung bình không matched. Báo missing pair, error rate, coverage và N thực.

Kết luận “improves” chỉ khi baseline đủ sạch, mandatory checks qua, dữ liệu đủ coverage, và hiệu ứng vượt practical threshold đã khai báo với uncertainty phù hợp. Ít case hoặc CI cắt 0 → inconclusive; vẫn hiển thị observed delta và case failures để sửa skill.

Không hứa exact reproducibility của provider từ xa; hash/config tái tạo setup và audit được điều kiện. Với alias model thay đổi backend, gắn nhãn alias và ngày chạy. Nếu có snapshot model ID thì ưu tiên pin.
