# Evidence bổ sung cho implementation plan

Ngày kiểm tra: 2026-11-11. Chỉ đọc tài liệu/source metadata, chưa cài hoặc chạy package. Registry 38 nguồn gốc vẫn giữ nguyên; phần này ghi những trang/API surface được kiểm thêm khi người dùng hỏi về thư viện và yêu cầu plan chi tiết.

| Nguồn | Điều kiểm được từ tài liệu | Tác động đến plan |
| --- | --- | --- |
| [Promptfoo Node package](https://www.promptfoo.dev/docs/usage/node-package/) | Có npm package, programmatic evaluate và result summary | Có thể nhúng thư viện trong TypeScript worker; không bắt gọi CLI |
| [Promptfoo Node API reference](https://www.promptfoo.dev/docs/usage/node-api-reference/) | Public evaluate/provider/assertion APIs; runAssertion nhận assertion, test, providerResponse; documentation phân biệt stable và experimental API | B1 thử public assertion boundary, không deep-import internals; preserve own score contract |
| [NVIDIA pyproject.toml](https://github.com/NVIDIA/SkillEvaluator/blob/main/pyproject.toml) | Distribution Python với console-script entry point và extras | B1 thử CLI/JSON qua process riêng; pin extras thay vì mặc định full dependency stack |
| [NVIDIA package init](https://github.com/NVIDIA/SkillEvaluator/blob/main/src/skillevaluator/__init__.py) | Top-level exports đọc được chỉ có version metadata | Chưa có căn cứ coi top-level package là full stable SDK; không suy không thể import submodule |
| [NVIDIA developer guide](https://docs.nvidia.com/skills/skillevaluator/developer-guide) | Test/dev workflow có phần integration/live riêng và runtime prerequisites | Tách default offline tests khỏi opt-in live evidence |

Giới hạn: docs/main mutable, không có runtime pin ở thời điểm lập plan. Những source trên chỉ chứng minh interface được công bố, không chứng minh dependency egress, cancellation, isolation hoặc native route hoạt động trong app. B1 phải tạo evidence đo thực tế trước khi chốt reuse.

Decision bổ sung từ hội thoại: xây test suite riêng chạy logic native thật, kiểm app bằng mock; không chấm inline mọi production session. Chi phí inference được kiểm qua preview/presets/budget/roles; không có benchmark trả phí nào được chạy trong giai đoạn lập kế hoạch.
