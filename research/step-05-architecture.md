# Step 05 — Đề xuất app

Đánh giá ba hướng: bọc framework existing, core nhẹ với CLI adapters, và SaaS evaluator. SaaS không phù hợp điều kiện private; framework wrapper tốt nếu spike chứng minh coverage và kiểm soát được egress.

Chọn core độc lập cùng adapter CLI trực tiếp cho MVP, có chỗ import/integrate backend existing. [Architecture](05-architecture/README.md) mô tả thành phần và flow; [privacy/provider](05-architecture/privacy-and-providers.md) mô tả ranh giới dữ liệu; [contracts](05-architecture/contracts.md) mô tả state và dữ liệu.

Đây là đề xuất của research, không ghi như lựa chọn đã được người dùng duyệt về ngôn ngữ/framework. Không scaffold app trong bước này.
