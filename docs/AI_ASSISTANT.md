# Trợ lý chỉnh màu AI

Nằm ở Điều chỉnh → Trợ lý AI. Không có API, không có khoá, app không gửi gì lên mạng: ảnh và prompt đi qua Ảnh hoặc bộ nhớ tạm, JSON dán trở lại.

## Ảnh gửi cho AI

Lệnh `grab` của Swift, chiều ngang 1080, JPEG: đúng hình đang hiện trong app, gồm Delog và mọi tinh chỉnh, không có phụ đề của trang. Không thêm phép chuyển màu nào. `grab` có `t` chỉ trả ảnh khi hình trên máy đã đúng thời điểm đó (`settled` trong `ios/Stage.swift`), nếu chưa thì trang hỏi lại. Mỗi ảnh nhớ màu lúc chụp; màu đổi thì ảnh mang dấu "cũ" và prompt không cho chép.

Trạng thái màu (`stateOf`) đi theo đúng luật của `Painter.frame()`:

| Trạng thái | Khi nào |
|---|---|
| Đã ở Rec.709 | Delog đang bật, có tone mapping, hoặc file HLG |
| Apple Log chưa chuyển đổi | File mang nhãn log, chưa bật gì. Có nút bật Delog, app không tự bật |
| Chưa xác định | File log đi thẳng vào một LUT |
| Màu thường, chưa xác minh | File không mang nhãn. Log mất nhãn cũng rơi vào đây, nên có ô chọn tay |

## Ảnh mẫu và trao đổi nhiều lượt (3.5)

- Ảnh mẫu không bắt buộc. Có ảnh mẫu thì app gửi một ảnh ghép (`drawn` trong `assist.js`): ô MẪU và các ô KHUNG cạnh nhau, tên ở dải dưới mỗi ô, dài nhất 2000 điểm. Không có ảnh mẫu thì gửi từng ảnh như cũ.
- Prompt kèm số đo của mẫu và từng khung (`measured` trong `advice.js`): độ sáng, RGB trung bình ba phần tối, giữa, sáng, độ đậm, các màu chính. Đo cùng cách cho cả hai để AI so được.
- "Cho AI xem kết quả" hoặc "Chụp lại" quay về đúng các thời điểm cũ, chụp lại rồi tăng lượt. Từ lượt 2 app chép prompt ngắn (`nextText`): kết quả, thông số đang có, lời nhắn của người dùng. Đổi ảnh mẫu, bật tắt Delog hoặc bắt đầu lại thì chép prompt đầy đủ.
- AI hỏi hoặc báo đã đạt qua `note`. Ảnh mẫu và lượt chỉ nằm trong bộ nhớ: iOS tắt app thì bắt đầu lại, thông số đã áp dụng vẫn còn trong dự án.

## JSON `capnhanh-color/1`

Nhóm `pro`, `pro_hsl`, `wheels`, `delog` (chỉ khi Delog bật), `basic`, `hsl`, `effects`, cùng `schema` và `note`. Tên, giới hạn và bước lấy từ `CONTROLS`, `LIGHT`, `BALANCE`, `COLOURS`, `WHEELS`, là con số hiện trên thanh (thanh hai chiều kiểu CapCut -50…50, lưu gấp đôi). Giá trị là số mới của thanh, không phải phần cộng thêm.

Sai cú pháp hoặc sai mẫu: không dùng gì. Sai tên, kiểu, giới hạn: báo từng mục, chỉ các mục đúng được áp dụng sau khi người dùng bấm. Số lẻ hơn bước của thanh được làm tròn và có báo.

Áp dụng bằng `set` và `done` của bảng màu, nên xem trước, lưu dự án, hoàn tác và xuất đi đường cũ. Không đụng mask, tách người, LUT, đường cong, khử nhiễu, hệ màu. Lớp có mask, tách người hoặc hút màu thì từ chối.

## Kiểm định bản 3.4 (iPhone giả lập, 02/01/2027, build `03b0eaa`)

- Ảnh gửi đi trùng hình trên máy (lệch dưới 1/255 ở 9 vùng). Chép 2 ảnh và prompt 6301 chữ vào clipboard được.
- JSON sai bị báo đúng mục. Áp dụng 4 thanh: hình đổi; Hoàn tác về đúng hình cũ; Làm lại ra đúng hình mới.
- Lưu, mở lại: giá trị và màu như trước. Video xuất tối hơn xem trước 0,9 đến 2,7/255 (trung bình 2,0), một khung hình ở giây 13; chưa tìm nguyên nhân.
- Chưa thử: iPhone thật, lưu vào Ảnh thật (bản thử ghi ra file), câu trả lời thật của ChatGPT/Claude.
