# Architecture và các giới hạn đã chọn

## Module boundaries

`apps/web` là React UI; `apps/service` là Fastify loopback API. `packages/contracts` sở hữu runtime schemas; `core` freeze plans và chạy hai trials đồng thời; `skills` snapshot/projection; `storage` SQLite và artifacts; `providers` memory secrets + HTTP relay + quotas; `runner` Docker supervision; `adapters` native launch/trace normalization; `graders` deterministic, Promptfoo và isolated commands.

Một service process cho một operator. Các run được nhận tuần tự, hai trials mỗi run. Sau restart, job đang chạy được đánh dấu interrupted và không tự replay. Không có Redis/distributed worker lease trong V1; đây là thay đổi có chủ đích so với kiến trúc worker nhiều process trong plan. Không chạy hai app cùng data root.

## Execution

1. Import giữ snapshot và manifest hash; không chạy code.
2. Suite parser kiểm case IDs, fixture paths, limits và supported graders.
3. Preview đóng băng skill/suite/model/rates/seed và tính matrix, không inference.
4. Run kiểm profile, budget, approved suite và Docker. Image digest thực được ghi vào manifest và dùng cho agent container.
5. Trial dùng workspace/config mới; expected outputs chỉ ở control service. Input/skill projection read-only, output tmpfs 16 MiB. Sau CLI kết thúc, collector dừng các process còn lại, đọc manifest bounded từ tmpfs rồi dọn container/network. Codex bỏ sandbox nội bộ chỉ khi đã chạy trong container có boundary này; không chạy bypass trên host.
6. Outcome chấm trên artifact; proxy activation ghi certainty riêng. Native error events được xét ngay cả khi CLI exit 0.
7. Trusted command grader chạy container riêng, network none, artifact read-only. Promptfoo chỉ chấm allowlisted text assertions ở process riêng, deadline và network disabled.
8. JSON report là dữ liệu gốc; UI và exports đọc cùng kết quả. Human review append annotation, không ghi đè verdict ban đầu.

## Secrets và network

UI chỉ nhận masked metadata. Upstream key không vào agent container. Relay token là opaque grant theo trial với TTL/model/request quota và run spend reservations. Token này có thể được tools trong trial đọc; quyền của nó bị giới hạn và bị revoke sau trial/cancel.

Agent nằm trong Docker internal network. Một sidecar chỉ forward TCP tới trusted relay trên host. Relay chỉ cho canonical OpenAI/Anthropic routes, không arbitrary endpoint/model; hosted tools ngoài policy bị chặn. Sidecar/agent không mount Docker socket hoặc HOME của operator. Network controls đã kiểm trong [Docker evidence](docker-verification.json); chúng không phải chứng nhận chống mọi container/kernel exploit.

Provider usage/price rules không giống nhau. Giá profile do operator nhập, snapshot tại run. Reservation dùng upper bound của request text/output, không hứa khớp invoice tuyệt đối; thiếu usage giữ unknown và không release reservation một cách giả tạo. Cached/extended/special pricing có thể cần rate phù hợp hơn trong tổ chức của bạn.

## Privacy

App local không public skill/report, không hosted evaluation hoặc analytics mặc định. Live inference/judge vẫn gửi task, skill hoặc output cần thiết tới provider. Không dùng app public multi-tenant hoặc nhận hostile uploads từ Internet.

Report, trace và exports là private data. Export không có upstream keys nhưng có thể chứa nội dung skill/fixtures. Snapshot nguồn từ local folder phải được operator kiểm tra; app không thực hiện security audit hoàn chỉnh cho skill.

## Giới hạn thực tế

- Session-memory key storage; key persistence qua OS keychain/server secret manager chưa có.
- Local single-user; không RBAC, multi-tenant hosting hay public sharing.
- Native launch versions được pin; provider/model thật cần live verification riêng theo account/model được chọn.
- Activation không đủ evidence là unknown; không chấm fake FN/TN hoặc coi read là followed.
- Judge chưa calibrated luôn advisory, không override deterministic checks.
- Fixtures text; chưa browser automation, MCP/service provisioning hoặc binary document fixtures.
- NVIDIA không là runtime dependency. Public Promptfoo assertions đã được tích hợp; core không có scheduler trùng với framework.
