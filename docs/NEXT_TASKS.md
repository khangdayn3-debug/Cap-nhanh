# Việc tiếp theo

1. Thử trên iPhone 15 Pro Max với video Apple Log 4K thật: độ mượt khi kéo, màu, nhiệt, xuất LUT sang Blackmagic Camera.
2. Khử nhiễu theo thời gian: `Painter` hiện chỉ có một khung hình mỗi lần; cần xin AVFoundation đưa thêm khung trước.
3. Keyframe cho thanh Pro.
4. Halation và glow trên ánh sáng tuyến tính, trước tone mapping.
5. Dithering khi xuất 8-bit; zebra dạng sọc.
6. Chế độ PERFORMANCE / BALANCED / ULTRA và theo dõi nhiệt, sau khi có số đo thật ở việc 1.
7. Xuất HDR (HLG).

Khi làm tiếp: đọc `ARCHITECTURE.md`, `COLOR_PIPELINE.md`, `IMPLEMENTATION_PROGRESS.md` trước. Sửa công thức thì sửa ở `engine.js`, chạy `npm test`, rồi đẩy một commit có `[paint]` để so bộ vẽ Swift.
