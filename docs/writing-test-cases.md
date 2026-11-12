# Viết test cho private skill

Một case nên có prompt thực tế, fixtures được kiểm soát và expected outcome được định nghĩa trước. Owner cần duyệt suite trước native run. Không sửa đáp án chỉ để làm một candidate pass; dùng development/holdout để giảm overfit.

Trong Test suites, tạo case bằng form. Input CSV đơn giản được mount tại `/workspace/input/data.csv`. Mọi output yêu cầu agent viết dưới `/workspace/output/`. Đặt Output path tương đối, ví dụ `result.json` hoặc `src/report.txt`.

Expected JSON so sánh chính xác nội dung và fields; không dùng lời agent tự khai. Để Expected JSON trống có nghĩa **không được tạo output file**, trừ khi bạn cấu hình text assertions hoặc command grader.

## Fixtures và assertions nâng cao

Mở **Advanced checks & fixtures** trong editor. Ví dụ cho skill review code:

```json
{
  "fixtures": [
    {"path":"src/auth.ts","content":"export const token = 'hardcoded-example';"}
  ],
  "assertions": [
    {"type":"contains","value":"hardcoded"},
    {"type":"regex","value":"[Tt]oken"}
  ]
}
```

Fixture nằm tại `/workspace/input/src/auth.ts`. Agent cần ghi report text vào output path đã chọn. Regex dùng cú pháp JavaScript. Pattern sai hoặc grader timeout → unscored, không tự pass. Không nhận arbitrary JS/file assertions từ skill. Worker assertion không có keys và bị chặn network.

## Command grader

Để kiểm code/file phức tạp bằng verifier độc lập:

```json
{
  "commandGrader": {
    "command": ["node", "-e", "const fs=require('fs'); const v=JSON.parse(fs.readFileSync('/artifacts/result.json','utf8')); process.exit(v.total_cents===1350?0:1)"],
    "timeoutSeconds": 10
  }
}
```

Command chỉ chạy trong grader container có `/artifacts` read-only, network none, không provider key, không host shell interpolation. Exit 0 → pass, exit 1 → fail, lỗi setup/timeout hoặc exit code khác → unscored. Command là cấu hình trusted của suite owner, không đọc từ output agent. Mock không thay verifier thật: command grader trong mock được ghi unscored.

## Activation và baseline

- Auto case không nhắc tên/path skill; explicit case dùng native invoke wrapper cho arm có skill.
- Nhãn nên trigger phải phù hợp use case, không chỉ trùng keyword. Thêm negatives và near-misses.
- No-skill arm có cùng task/fixtures, không có target skill. Không gửi command invoke một skill không tồn tại vào baseline.
- Activation proxy chỉ chứng minh load/read, không chứng minh tuân thủ. Nếu chưa quan sát đủ, report unknown.
- Tiêu chí outcome và required process constraints phải là điều task thực sự cần, không ép exact command tùy tiện.

## Phạm vi V1

Fixtures dạng text, output files và các CLI workflow. Không tự tạo browser/MCP services, không tự cài dependency do skill yêu cầu. Runtime mặc định có Node, shell và các agents đã pin; Python/Git hoặc dependency riêng cần được thêm vào Dockerfile rồi build lại. Mock CSV chỉ là onboarding simulator, không thực thi arbitrary skill instruction.
