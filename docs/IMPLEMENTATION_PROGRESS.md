# Tiến độ engine màu

Cập nhật: 02/01/2027. "Xong" nghĩa là đã có mã chạy thật và đã kiểm tra bằng số hoặc bằng ảnh; chưa phần nào được thử trên iPhone thật.

| Phase | Trạng thái | Đã có | Chưa có |
|---|---|---|---|
| 0 Đánh giá mã nguồn | Xong | `ARCHITECTURE.md`, `Research/` | |
| 1 Quản lý màu, render graph | Xong phần chính | 8 hệ màu vào, chọn tay, ACEScg, lớp làm nút | Xuất HDR, P3; OpenColorIO trong app (không cần) |
| 2 Chỉnh màu chính | Xong | EV, CAT16, tương phản có điểm tựa và cuộn, vùng sáng/tối, trắng/đen, Lift/Gamma/Gain/Offset | |
| 3 Chỉnh màu phụ | Xong phần chính | OKLCH: xoay màu, bão hoà, tươi, 8 dải màu, giữ da | Kéo lưới màu (hue warping) hai chiều |
| 4 Curves, bánh xe | Xong phần chính | RGB, từng kênh, Luma, Sáng→Bão hoà, Bão hoà→Bão hoà, 8 bánh xe | Đường Hue vs X dạng vẽ (đang là 8 dải) |
| 5 LUT | Xong phần chính | Đọc 1D/3D tới 129 điểm, nhiều lớp LUT, xuất `.cube` cho Blackmagic Camera | LUT lớn hơn 33 được thu về 33; nội suy tứ diện trên GPU |
| 6 Tone mapping | Xong | ACES 2.0, AgX, Hable, Reinhard, Film | |
| 7 Mask | Xong phần chính | Chữ nhật, theo độ sáng, độ đậm, cộng/trừ/giao/loại trừ | Optical flow, làm mịn theo thời gian, bezier có tay cầm |
| 8 Film | Một phần | Đậm màu kiểu phim, cỡ hạt; glow, halation, sương, viền, fade có từ trước | Halation và bloom trong ánh sáng tuyến tính |
| 9 Chi tiết, khử nhiễu | Một phần | Khử nhiễu sáng và màu | Khử nhiễu theo thời gian, wavelet, bù chuyển động, dithering |
| 10 Biểu đồ | Xong phần chính | Histogram, waveform, parade, vectorscope có đường da, màu giả, báo cháy/bệt, trước/sau | Zebra dạng sọc |
| 11 Tối ưu GPU | Một phần | Thanh ở 0 không chạy, bảng có nhớ đệm, bảng thô khi kéo | Theo dõi nhiệt, 3 chế độ chất lượng |
| 12 Kiểm định | Một phần | So với OpenColorIO, colour-science; màu biết trước qua bộ vẽ Swift | Đo trên iPhone 15 Pro Max; so với DaVinci Resolve |

Keyframe cho thanh màu: chưa có (có lớp theo thời gian thay thế).
