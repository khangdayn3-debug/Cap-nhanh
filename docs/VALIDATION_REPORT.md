# Kiểm định

Chạy lại: `npm test` (công thức) và commit có `[paint]` (bộ vẽ Swift, xem dòng `known` trong `paint.log`). Chưa so với DaVinci Resolve và chưa thử trên iPhone thật, nên **không** kết luận gì về chất lượng so với Resolve.

## Công thức so với bộ tham chiếu (OpenColorIO 2.6.0, colour-science 0.4.7)

| Phép | Sai lệch lớn nhất |
|---|---|
| Ma trận Rec.709, Rec.2020, P3, DaVinci WG sang ACEScg | dưới 1e-15 |
| Apple Log, sRGB, Rec.709, ACEScct sang ACEScg, 10 màu | dưới 0,005% |
| PQ, HLG | dưới 1e-8 |
| OKLab | 0,00006 |
| ACES 2.0, 10 màu | 0,23/255 |
| ACES 2.0, 20 000 màu ngẫu nhiên | trung bình 0,11/255, 99% dưới 0,91, lớn nhất 7,3 |
| DaVinci Intermediate | xám khớp; màu đậm lệch tới 8% vì OpenColorIO dùng cách thích nghi trắng khác (app dùng Bradford) |

## Tính chất được kiểm tra tự động

- Mọi thanh ở 0: không đổi màu (dưới 1e-6) với cả 8 hệ màu.
- Xám vẫn là xám dưới mọi thanh trừ nhiệt độ, tint và bánh xe.
- +1 EV đúng bằng gấp đôi ánh sáng, cả trên mức trắng.
- Vùng sáng/tối và bão hoà không làm lệch sắc màu; bão hoà giữ nguyên độ sáng.
- Dải xám luôn tăng dần: không đảo sáng tối, curves không vọt quá.
- Không sinh NaN hay vô cực với màu âm, màu cực đậm, ánh sáng gấp 50 lần trắng.
- Mọi kiểu tone mapping tăng đều và giữ xám trung tính.

## Sai số của bảng màu 33 điểm

| | Trung bình | Lớn nhất |
|---|---|---|
| Một lớp Pro trên Apple Log, nội suy tuyến tính | 0,23/255 | 4,2/255 |
| Cùng lớp đó, nội suy tứ diện | 0,15/255 | |
| Cả look xuất thành `.cube`, trên Apple Log | 0,56/255 | 7,6/255 |

Tứ diện chính xác hơn khoảng một phần ba, nhưng GPU đang dùng bộ lọc có sẵn của iOS (tuyến tính). Chênh lệch này mắt khó thấy nên chưa viết kernel riêng.

## Bộ vẽ Swift so với công thức (máy Mac của GitHub, 7 màu mỗi dòng)

| Trường hợp | Trung bình | Lớn nhất (trên 255) |
|---|---|---|
| Rec.709: EV, tương phản, bão hoà, nhiệt độ | 0,11 | 0,37 |
| Rec.709: bánh xe, curves, thanh CapCut | 0,18 | 0,45 |
| Apple Log: EV, vùng sáng/tối, tươi màu | 0,26 | 0,71 |
| Apple Log: EV rồi Delog | 0,25 | 0,70 |
| Apple Log: ACES 2.0 và bão hoà | 0,23 | 0,72 |
| Apple Log: AgX | 0,13 | 0,64 |
| HLG: Film | 0,18 | 0,34 |
| Rec.709: giữ chi tiết sáng tối | 0,62 | 1,56 |
| Apple Log: giữ chi tiết sáng tối, EV, bão hoà | 0,38 | 0,87 |

"Giữ chi tiết sáng tối" từng sai hai lần (không có tác dụng, rồi lệch tới 32/255 ở vùng tối); đã đổi sang cộng theo stop, số trên là sau khi sửa. Giá trị dưới mức đen tuyệt đối được đưa về đen.

## Trên iPhone giả lập (bản 3.3)

Kéo Phơi sáng thì hình đổi, kéo về 0 thì hình y như cũ; ACES 2.0 đổi hình; biểu đồ đọc được khung hình thật. Chưa thử việc lưu file LUT qua bảng chia sẻ.
