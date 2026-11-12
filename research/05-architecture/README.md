# App nên build như thế nào?

## Hình thức sản phẩm

Một ứng dụng web chạy **localhost**, backend và worker tại máy người dùng; có thể đưa nguyên stack lên private server. Không bắt đăng nhập cloud, không sync mặc định. Trên server nhiều người dùng phải thêm auth/RBAC và tenant isolation trước khi mở truy cập; localhost MVP là single-user.

Đây là kiến trúc do research đề xuất. Repo chưa có stack cần kế thừa. Chọn TypeScript vì core, process adapters và UI dùng chung types; [React](https://react.dev/learn) cho màn hình dữ liệu; [Fastify](https://fastify.dev/docs/latest/) cho service schema/lifecycle; SQLite cho metadata single-node. [Node SQLite docs](https://nodejs.org/api/sqlite.html) chỉ xác nhận có API, chưa chốt binding/version. Pin Node LTS tương thích ở P0, không chọn “latest” theo trang docs.

Không cần Redis, Kubernetes, vector database hoặc distributed scheduler trong MVP. SQLite transaction + worker lease đủ cho queue một máy; artifacts lớn để filesystem. Nếu nhiều worker/máy hoặc concurrent writers vượt thiết kế, chuyển metadata/queue sang Postgres/job infrastructure bằng ADR riêng.

## Thành phần

| Thành phần | Trách nhiệm | Không được làm |
| --- | --- | --- |
| UI localhost | Import skill, sửa/duyệt case, chọn route, dry-run, xem run/diff/evidence | Giữ key trong localStorage hoặc gọi provider trực tiếp |
| Skill registry | Snapshot immutable, tree hash, static findings, compatibility metadata | Chạy script khi import |
| Suite registry | Cases/fixtures/labels/rubrics/projection policy, versions, holdout | Đổi expected output trong run đang chạy |
| Provider & secret manager | Named profiles, secret refs, role routing, endpoint policy | Trả secret về UI/report |
| Planner / scheduler | Arm matrix, repeats, deterministic schedule, budget estimate, queue/lease | Silent fallback model hoặc skip case rồi báo đủ coverage |
| Worker supervisor | Spawn trial container/process group, limits, cancel/timeout, cleanup | Mount HOME, Docker socket hoặc original private repo tùy tiện vào trial |
| Host adapters | Prepare discovery, invoke CLI, normalize events, usage, capabilities | Giả activation thành true khi parser không hiểu |
| Credential relay | Real key bên ngoài agent sandbox, fixed upstream/model, per-trial token/quota | Cho suite sửa endpoint hoặc chuyển auth header sang host tùy ý |
| Grading service | Trusted outcome checks, process constraints, optional judge, human review | Tin test/grader code do candidate tự sửa |
| Artifact store | Logs đã redact, manifests, diffs, content hashes, retention | Serve active HTML/script cùng origin UI |
| Aggregator / report | Metrics/coverage/CI, comparisons, case failures, export | Dùng unscored như pass hoặc tính lại kết quả khác giữa HTML/JSON |

## Luồng thực thi

```mermaid
flowchart TD
    A[Nhập skill và fixture tại máy riêng] --> B[Snapshot và static checks]
    B --> C[Duyệt suite, route và budget]
    C --> D[Freeze manifest và lập lịch paired trials]
    D --> E[Worker tạo sandbox mới]
    E --> F[Adapter chạy agent CLI thật]
    F --> G[Relay riêng cho trial]
    G --> H[Provider đã chọn hoặc endpoint nội bộ]
    F --> I[Trace và output artifacts]
    I --> J[Grader độc lập và judge tùy chọn]
    J --> K[Metrics, coverage và comparison]
    K --> L[Báo cáo local có evidence]
```

## Cấu trúc module đề xuất cho implementation sau này

```text
apps/web/                 React UI
apps/service/             Local control service
apps/worker/              Job and process supervisor
packages/contracts/      Suite, run, event, score schemas
packages/core/           Planning, comparison, release policy
packages/adapters/       codex, claude-code, pi
packages/graders/         Deterministic and rubric graders
packages/providers/      Profiles, relay, usage normalization
packages/storage/        SQLite repositories, artifact manifests
packages/importers/      Optional existing eval formats/results
containers/              Pinned agent and grader environments
fixtures/conformance/    Public synthetic adapter controls
```

Danh sách này là thiết kế, không phải thư mục app đã được tạo.

## Worker và sandbox

Một container mỗi trial, user không root, drop capabilities, read-only base filesystem, work volume riêng, giới hạn PID/CPU/RAM/disk/time/output, không privileged/host network/Docker socket. Deny outbound network trừ relay và mock services được case cho phép. Docker network mặc định không tự thực hiện allowlist; cần worker-managed network/firewall hoặc proxy enforcement, kiểm bằng egress probe.

Control host giữ original skill/fixtures, expected outputs, real credentials và DB. Agent nhận projection nhỏ nhất; grader chạy riêng sau khi agent dừng. External dependency tests dùng fixture/mock server local có version trước; live integration phải là suite riêng có nhãn dữ liệu/side effects rõ.

[Docker security](https://docs.docker.com/engine/security/) (S30) và [Inspect sandboxing](https://inspect.aisi.org.uk/sandboxing.html) (S23) hỗ trợ lý do phải xem cả cấu hình và nơi tool thực thi. Docker local không đủ làm hostile public multi-tenant boundary. Không mở upload skill từ Internet vào worker production này; deployment đó cần threat model và isolation mạnh hơn.

## Screens cần có

1. **Skills:** import local folder, version/hash, static issues và compatibility.
2. **Test suites:** xem/sửa case, fixtures, criteria, positives/negatives, dev/holdout; AI draft optional và phải duyệt.
3. **Providers:** profile name, provider, model capabilities, masked key status, role binding, endpoint/data policy.
4. **Run setup:** host/model × arm × trials, estimated trial count/cost, network policy, run budget; dry-run không inference.
5. **Run detail:** tiến trình, cancel, errors và limits; case outcomes kèm evidence.
6. **Comparison:** candidate/no-skill/previous, per-host metrics, paired deltas, coverage/uncertainty, artifact diff.
7. **Settings/export:** retention, data root, local sanitized JSON/Markdown/HTML export; không public share mặc định.

Mỗi lỗi cần action cụ thể: thiếu CLI → setup prerequisite; unsupported route → đổi route; unknown activation → xem adapter limitation; inconclusive lift → tăng coverage/cases theo kế hoạch, không tự chạy thêm vô hạn.

## Boundary với backend reuse

Một `ExecutionBackend` nhận normalized plan và xuất trial artifacts/events theo contract. Native adapter backend là default proposal. NVIDIA/Promptfoo integration nếu được chọn phải đi qua contract này; preserve provenance/unsupported signals, không chuyển score thô thành kết luận core một cách mù quáng.

Không bọc UI quanh CLI rồi nhận mọi setting từ skill bundle. Operator control settings (credentials, endpoint, mounts, grader, network) tách khỏi skill-owned data. Xem [contracts](contracts.md) và [privacy](privacy-and-providers.md).
