# Verification và cách tái chạy

## Không inference

```sh
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npm run test:e2e
```

33 tests Vitest kiểm schemas/planning, immutable snapshots, grading, candidate/baseline metrics, API auth/workflows, profile secrecy, quotas, routing và Promptfoo public assertions. HTTP tests dùng server thật trên loopback và fake upstream. E2E dùng service/UI thật, mock execution.

Máy này dùng Chrome đã cài. Trên CI/máy chưa có Chrome:

```sh
npx playwright install --with-deps chromium
EVAL_BROWSER_CHANNEL=chromium npm run test:e2e
```

## Native CLI + simulated provider

```sh
npm run setup:runtime
npm run test:docker
```

Script chạy Codex/OpenAI, Claude/Anthropic, Pi/OpenAI và Pi/Anthropic trong container với fake HTTP Responses/Messages. Nó đòi request thật đi qua relay và kiểm native tool execution/read/write artifact, không chỉ tìm user prompt trong trace. Nó còn kiểm deny Internet và deny host service. Kết quả ở [docker-verification.json](docker-verification.json).

Đây là **test app/native transport bằng upstream giả lập**, không benchmark năng lực model thật hoặc chất lượng private skill. Một route chỉ được coi provider-live verified sau khi chạy smoke bằng model/account thật.

## Provider-live opt-in

Không truyền key bằng argv hoặc commit `.env`. Operator cung cấp các biến qua môi trường bảo mật của họ: `EVAL_LIVE_API_KEY`, `EVAL_LIVE_MODEL`, `EVAL_LIVE_INPUT_RATE`, `EVAL_LIVE_OUTPUT_RATE`. Giá theo USD/1M tokens. Sau đó chủ động chạy:

```sh
npm run test:live -- --route codex-openai --budget-usd 1
```

Routes khác: `claude-anthropic`, `pi-openai`, `pi-anthropic`. 1 USD chỉ là budget ví dụ, có thể không đủ model/task đã chọn. Không tự tăng budget hoặc fallback model. Thiếu key/model/rate/budget → exit 2, không inference; assertion fail → exit 1; verified pass → exit 0.

Chưa có provider-live credential do người dùng cung cấp trong phiên xây app nên **chưa chạy paid model smoke**. Chưa có private domain skill/gold labels để kết luận chất lượng thật. Không dùng mock/native-simulated result thay cho các bằng chứng này.

## Report interpretation

Outcome pass rate là candidate quality; baseline failures không làm candidate bị kết luận fail. Coverage bao gồm scheduled trials và có counts infra/cancelled/unscored. Lift chỉ dùng paired case data; CI trên sample nhỏ không được biến thành chứng minh cải thiện. Cost missing giữ unknown. Candidate không có scored outcome → success rate unknown và inconclusive; activation không có nhãn không tham gia confusion matrix. Nhận xét human trong lúc chạy được giữ sau khi hoàn tất.

Thêm những failure thực tế đã làm sạch dữ liệu thành cases; duyệt expectations trước khi dùng. Không gắn một model judge trả phí vào mọi phiên agent làm việc thực tế.

## Final branch review

Independent read-only review found five Important issues; all received regression coverage and fixes. Details and retained limitations are recorded in [implementation-ledger.md](implementation-ledger.md#final-review-and-rulings). Relay accepts only supported text API fields, one completion and standard pricing; remote MCP/media/server compaction are rejected before upstream dispatch. Native simulated-provider checks were rerun after this policy change.
