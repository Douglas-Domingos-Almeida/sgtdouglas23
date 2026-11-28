---
name: brandkit
description: Xác định định hướng thương hiệu và cách áp dụng vào UI dựa trên brief, tài sản và ràng buộc hiện có.
---

# Brandkit

Dùng khi brief yêu cầu định hình hoặc làm rõ định hướng thương hiệu trước khi thiết kế UI. Skill này bổ sung, không thay thế Taste Gate trong [AGENTS.md](../../AGENTS.md) và [DMCTN Taste Gate](../../.cursor/rules/dmctn-taste-gate.mdc).

## Phạm vi và nguyên tắc

- Dùng brief, người dùng, bối cảnh sử dụng và tài sản hiện có làm căn cứ; không suy đoán nhân khẩu học hay lời hứa thương hiệu.
- Kiểm kê logo, màu sắc, font, ảnh, component và quy tắc đã có trước khi đề xuất thay đổi.
- Nếu bản sắc thương hiệu đã được xác định, hãy giữ nguyên; chỉ đề xuất rebrand khi người dùng yêu cầu.
- Không vẽ lại, chỉnh sửa hoặc thay logo chính thức nếu chưa được yêu cầu.
- Không tự tạo số liệu, chứng nhận, lịch sử thương hiệu hoặc tuyên bố về publisher/license.
- Không chọn màu, hiệu ứng hay mockup chỉ vì đang là xu hướng.

## Quy trình

1. Tóm tắt loại sản phẩm, người dùng, mục tiêu và ràng buộc trong brief.
2. Kiểm kê tài sản thương hiệu và giao diện hiện có; ghi rõ những gì cần giữ.
3. Chọn một hướng cảm xúc dựa trên brief và giải thích điều gì tạo niềm tin với người dùng.
4. Định nghĩa màu theo vai trò, typography, icon và phong cách hình ảnh. Ghi giá trị/token khi có đủ căn cứ.
5. Khi áp dụng vào UI, kiểm tra contrast, khả năng đọc, responsive, states và reduced motion.
6. Hoàn thành Taste Gate hiện hành; chỉ bắt đầu code khi verdict là `PASS_TO_CODE`.

## Output trước khi code

Xuất một bản tổng hợp duy nhất. Không lặp lại các template output khác nhau.

```text
DESIGN_READ: loại sản phẩm / người dùng mục tiêu / ý định / ràng buộc
PRIMARY_ACTION: hành động chính cần nổi bật
CONTENT_HIERARCHY: thứ tự ưu tiên nội dung
BRAND_READ: hiện trạng, bằng chứng, hướng cảm xúc và lý do
KEEP: logo, màu, font, component hoặc quy tắc phải giữ
COLOR_SYSTEM: vai trò và giá trị màu; contrast cần xác minh
TYPE_SYSTEM: font hiện có, phân cấp và cách sử dụng
IMAGE_STYLE: phong cách ảnh/minh họa/icon; nguồn tài sản được phép
UI_APPLICATION: bố cục, component, responsive, a11y và trạng thái
DIALS: DESIGN_VARIANCE / MOTION_INTENSITY / VISUAL_DENSITY (1–10)
DO_NOT_USE: lựa chọn không phù hợp với brief hoặc bản sắc thương hiệu
ANTI_SLOP_RISKS: rủi ro cụ thể và cách tránh
VERDICT: PASS_TO_CODE | NEEDS_MORE_BRIEF
```

Ba dials phải nhất quán với [Taste Skill](../taste-skill/SKILL.md); không mặc định tăng motion hoặc variance khi brief không yêu cầu.

## Marketplace / devtool

Ưu tiên sự rõ ràng, đáng tin và thực tế. Dùng screenshot thật và changelog khi có; bằng chứng về repo, license hoặc publisher có giá trị hơn mockup bóng bẩy. Không tạo bằng chứng hay thông tin còn thiếu.

## Anti-slop mặc định

Tránh các lựa chọn sau nếu brief không đưa ra lý do rõ ràng:

- gradient tím/xanh kiểu AI SaaS
- hero căn giữa, hai CTA và mockup lơ lửng
- hàng ba feature card giống nhau
- glassmorphism toàn trang
- font Inter/slate mặc định khi không có căn cứ
- icon hoặc emoji không nhất quán
- animation lặp gây phân tâm hoặc không giúp thao tác

## Sau khi implement

Đánh giá UI bằng [UI Review Skill](../ui-review-skill/SKILL.md). Chỉ đưa ra điểm số dựa trên kiểm tra có bằng chứng; ghi rõ các mục chưa thể xác minh.
