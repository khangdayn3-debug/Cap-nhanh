# Kiến trúc phần màu

App là trang web thuần (Vite) chạy trong WKWebView, phần video và âm thanh là Swift. Giữ nguyên nền này: không chuyển sang framework khác, không viết lại.

## Đường đi của một khung hình

```
AVFoundation → khung hình gốc (mã của file, 10-bit nếu file có)
  → filled()            phóng vừa khung
  → lights              engine ánh sáng: khử nhiễu, pro, near (mỗi lớp một nút, có mask riêng)
  → shown hoặc Log.swift  đưa lên màn hình (tone mapping, delog, hoặc giữ màu gốc)
  → chuyển cảnh
  → spans               các thanh kiểu CapCut, LUT, glow, hạt… (như trước)
  → phụ đề
  → màn hình hoặc HEVC 10-bit
```

Xem trước và xuất dùng chung `Painter.frame()` trong `ios/Look.swift`, nên cùng một thuật toán.

## Render graph

Mỗi lớp chỉnh màu (`edit.adjust`) là một nút. Lớp đã có sẵn: bật/tắt, sắp xếp, mask, khoảng thời gian, hoàn tác, lưu dự án, preset, chép/dán. Engine mới dùng lại hết, chỉ thêm hai ô dữ liệu vào `color`:

- `pro`: các thanh của engine. Thanh ở 0 không được lưu, nút không có gì thì không chạy.
- `space`: `{ in, tone }`, cách đọc file và cách nén sáng.

| Khối trong yêu cầu | Ở đâu |
|---|---|
| ColorManagement, ColorTransform | `engine.js`: `PRIMARIES`, `between`, `CODES`, `toLight`, `fromLight` |
| PrimaryCorrection, SecondaryCorrection | `engine.js`: `layer` |
| ToneMapping | `engine.js`: `toned`, `aces` |
| LUT | `color.js`: `parseCube`, `cubeText`; `grade.js`: `wholeLook` |
| Masking, LocalAdjustment | `ios/Look.swift`: `region`, `together`; `grade.js`: `windowDials`, `joined` |
| FilmSimulation, Detail | `ios/Look.swift`: `graded` (có từ trước), `den` trong `engine.js` |
| NoiseReduction | `ios/Look.swift`: `quieted` |
| Scope | `scopes.js`, `WATCH` trong `grade.js` |
| RenderGraph | `gradePlan` (trang) và `Painter` (Swift) |
| Preview, Export | `ios/Stage.swift`, `ios/Film.swift` |

## Vì sao dùng bảng màu thay cho một kernel Metal lớn

Mọi phép chỉ nhìn một màu (phơi sáng, cân bằng trắng, tương phản, bánh xe, OKLCH, curves, tone mapping) được tính bằng số thực 64-bit trên trang rồi ghi vào bảng 33×33×33 trên **giá trị của file**. Giá trị của file chứa trọn dải sáng (Apple Log tới khoảng 12 lần giấy trắng), nên không mất vùng sáng. Core Image áp bảng trên GPU.

- Được: một bộ công thức duy nhất cho xem trước, xuất, file `.cube` và kiểm tra tự động.
- Mất: sai số nội suy, đo được ở `VALIDATION_REPORT.md`.
- Phép cần nhìn xung quanh (khử nhiễu, giữ chi tiết vùng sáng/tối, mask, glow) vẫn chạy bằng bộ lọc GPU của Core Image.
