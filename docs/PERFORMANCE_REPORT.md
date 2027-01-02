# Số đo hiệu năng

**Chưa có số đo nào trên iPhone thật.** Các số dưới đo trên máy tính và máy Mac ảo của GitHub, chỉ dùng để so các bước với nhau, không suy ra FPS trên iPhone.

## Vẽ một khung hình 1080×1920 (máy Mac ảo của GitHub, ảnh tĩnh, 02/01/2027)

| Bước | ms |
|---|---|
| Ảnh gốc, không chỉnh | 18 |
| Pro: một bảng màu | 16 |
| ACES 2.0 / AgX | 19 / 18 |
| Khử nhiễu sáng và màu | 21 |
| Mask ghép hai vùng | 19 |
| Pro trong mask | 22 |
| Glow | 33 |
| Nền nhoè (tách người) | 187 |

Một lớp Pro không làm chậm thấy rõ vì chỉ là một lần tra bảng.

## Tạo bảng màu (Node trên máy tính Windows, trung vị 5 lần)

| Cài đặt | 17 điểm, khi đang kéo | 33 điểm, khi thả tay |
|---|---|---|
| Chỉ phơi sáng | 10 ms | 38 ms |
| Mọi thanh cùng lúc | 22 ms | 171 ms |
| ACES 2.0 | 7 ms | 40 ms |
| AgX | 9 ms | 59 ms |

Mỗi loại file trong dự án (thường, log, HLG) cần một bảng riêng. "Giữ chi tiết sáng tối" cần ba bảng. Bảng được nhớ lại nên chỉ tính khi thanh đổi.
