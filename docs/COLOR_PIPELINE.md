# Đường xử lý màu

Không gian làm việc: ACEScg (AP1, D60), ánh sáng tuyến tính, 0,18 là thẻ xám, khoảng 1 là giấy trắng. Không cắt giá trị ở giữa đường.

1. **Đọc file** (`toLight`): giải mã, đổi hệ màu về ACEScg, thích nghi trắng D65→D60 bằng Bradford.
2. **Một lớp** (`layer`), theo thứ tự:
   1. Vùng sáng, Vùng tối: nhân cả ba kênh như nhau theo độ sáng tính bằng stop, nên không lệch màu.
   2. Phơi sáng (×2^EV) và cân bằng trắng (CAT16), gộp vào một ma trận. Giữ nguyên độ sáng của màu xám.
   3. Tương phản: luỹ thừa quanh điểm tựa, có cuộn vùng tối và vùng sáng.
   4. Trắng, Đen.
   5. Lift, Gamma, Gain, Offset trên ACEScct.
   6. Curves RGB, từng kênh, Luma trên ACEScct (Fritsch–Carlson, không vọt quá).
   7. Bánh xe Tối, Giữa, Sáng: trọng số luôn cộng lại bằng 1.
   8. OKLCH: xoay màu, bão hoà, tươi màu, tám dải màu, Sáng→Bão hoà, Bão hoà→Bão hoà, giữ da, đậm màu. Dùng tỉ số chroma/L nên đúng cả với ánh sáng trên mức trắng; độ sáng được giữ lại sau đó.
3. **Ra màn hình**, chỉ một trong hai:
   - Mặc định: trả ánh sáng về đúng mã của file rồi đi đường cũ của app (giữ màu gốc hoặc Delog). Video log không tự bị đổi màu.
   - Chọn tone mapping hoặc hệ màu: `shown()` đưa thẳng ra Rec.709, **thay** cho Delog, nên không bao giờ nén hai lần. Các thanh của Delog vẫn có tác dụng.
4. Sau đó là các thanh kiểu CapCut, LUT, hiệu ứng, phụ đề.

## Hệ màu đọc được

Rec.709 (BT.1886), sRGB, Display P3, Apple Log, HLG, PQ, ACEScct, DaVinci Wide Gamut/Intermediate. App tự nhận Rec.709, Apple Log, HLG. Sai thì chọn tay ở Pro → Hệ màu.

## Lưu ý

- "Ánh sáng" của video Rec.709 là ánh sáng trên màn hình, vì máy quay đã nén rồi. Phơi sáng trên file này không lấy lại được vùng đã cháy.
- PQ: app nhận nhầm thành HLG (có từ trước). Chọn PQ bằng tay thì đúng công thức. iPhone không quay PQ.
- Đầu ra luôn là Rec.709. Chưa có xuất HDR.
