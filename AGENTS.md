# Cap Nhanh

App iPhone làm phụ đề và dựng video dọc. Người dùng nói tiếng Việt: trả lời bằng tiếng Việt, ngắn gọn. Chữ trong app là tiếng Việt, comment trong code là tiếng Anh.

Thư mục này là code thật. `C:\autocap` là bản web cũ, chỉ dùng để chứa các file IPA đã giao (`C:\autocap\ios\`), không sửa code ở đó.

## Cấu trúc

App là một trang web (JavaScript thuần + Vite, không framework) chạy trong WKWebView, bên dưới là phần Swift lo video và âm thanh.

- Trang gọi Swift bằng `call('tên', {...})` trong `lib/core.js`; danh sách lệnh nằm ở `ios/Core.swift`. Chạy trong trình duyệt thì `native` là `false`.
- `main.js`, `index.html`, `style.css`: giao diện và nối các phần lại.
- `timeline.js`: dữ liệu dựng (đoạn, lớp, nhạc), thuần dữ liệu. `strip.js`: timeline trên màn hình.
- `captions.js`, `story.js`: vẽ phụ đề. `prompt.js`, `gemini.js`, `ios/Brain.swift`: chia câu, chọn từ nhấn.
- Xuất (`ios/Film.swift` `write`): HEVC 10-bit, đúng cỡ video vào tới 4K (`fullSize` trong `main.js`), bitrate do `dense` tính; hỏng thì dùng cách có sẵn của iOS (`simply`). Preview vẫn 1080. Chất lượng được đo ở cuối `paint.log` (so với file gốc, dB).
- Mask đường vẽ (`window.shape: 'line'`): trang giữ vài điểm quanh tâm, `lineArea` trong `color.js` dựng đường bao rồi `ios/Look.swift` chỉ việc tô. Thao tác chạm nằm trong `grade.js`.
- Thanh trượt trong các bảng được tô từ số 0 bằng `lit()` trong `main.js`.
- `color.js`: toán màu. `grade.js`: bảng Chỉnh màu và kế hoạch màu gửi sang Swift. `presets.js`: preset. `like.js`: tạo LUT theo ảnh mẫu (so khung hình đang dừng, chưa chỉnh màu, với ảnh).
- `engine.js`: engine màu chuyên nghiệp (tab Pro), tính trên ánh sáng trước các thanh CapCut. `pro.js`: tab Pro. `scopes.js`: biểu đồ. `aces.js`: bảng ACES 2.0 do OpenColorIO tính, không sửa tay. Đọc `docs/COLOR_PIPELINE.md` trước khi sửa; tiến độ ở `docs/IMPLEMENTATION_PROGRESS.md`.
- `advice.js`, `assist.js`: tab Trợ lý AI (không có API): tạo prompt từ chính danh sách thanh của app, đọc JSON dán vào, chỉ xoay các thanh của lớp đang chỉnh. Thêm hay đổi một thanh thì thêm lời giải thích vào `MEANS`, `npm test` sẽ nhắc. Xem `docs/AI_ASSISTANT.md`.
- `film.js`: gửi kế hoạch cho app iPhone. `player.js`, `render.js`: xem trước và xuất video trong trình duyệt.
- `ios/Film.swift`: AVFoundation, xem trước và xuất. `ios/Look.swift`: vẽ từng khung hình bằng Core Image. `ios/Log.swift`: Apple Log và HLG. `ios/Matte.swift`: tách người. `ios/Track.swift`: bám theo vật. `ios/Stage.swift`: khung xem trước.
- `worker.js`, `wrangler.jsonc`: bản web trên Cloudflare.

Dễ nhầm:
- Độ mạnh các thanh màu trong `color.js` được đo từ CapCut (quay màn hình bảng 192 ô màu). Thanh hai chiều hiện -50…50 như CapCut nhưng lưu gấp đôi (-100…100). Chưa đo được: chiều âm của Tương phản, Bão hoà, Độ chói; Độ rõ nét, Làm mờ, Viền mờ, Hạt. Bản quay màn hình iPhone làm tối màu (sRGB sang gamma 1,961), phải quy đổi lại trước khi so.
- Video log chưa delog được đổi hệ màu BT.2020 sang BT.709 như CapCut (`Code.wide` trong `ios/Log.swift`). Đang dùng LUT `.cube` thì giữ nguyên mã log (`raw` trong `gradePlan`), vì LUT cho Apple Log cần vậy.
- Thanh Pro lưu ở `color.pro`, hệ màu và tone mapping ở `color.space`; bảng được tạo cho từng loại file (`kinds()` trong `main.js`, `kind` trong `Painter.frame`). Màu phần Swift vẽ phải khớp `wholeLook` trong `grade.js`: dòng `known` trong `paint.log`.
- Xuất LUT (`wholeLook`, `cubeText`): theo các lớp ở khung hình đang dừng; mask, tách người và hiệu ứng nhìn xung quanh thì không vào được LUT.
- Chỉnh màu chỉ có trong app iPhone, trình duyệt ẩn nút này. Muốn xem bảng màu trong trình duyệt thì gọi `document.querySelector('#grade-tool').click()`.
- Chiều cao tính từ trên xuống ở trang, từ dưới lên trong Core Image.
- Giao diện: biến thiết kế (màu, cỡ, thời gian chuyển động) ở `:root` trong `style.css`. Nút dưới cùng hiện theo `data-on` (`tools()` trong `main.js`). Có animation mới thì phải tắt được bằng `prefers-reduced-motion`.
- Nhập video không tự tạo phụ đề: người dùng bấm Phụ đề → Tạo phụ đề (bảng `#speech`, chọn ngôn ngữ và model ở đó). Công cụ cắt chỉ có khi một đoạn được chọn; glow, halation… nằm trong nút Điều chỉnh (cạnh nút Cắt). Mask và Tách người là hai nút riêng: cùng bảng `#grade`, mỗi loại có lớp chỉnh màu riêng (`gradeTarget` trong `timeline.js`).
- Timeline có hai khung cuộn lồng nhau: `#strip` chỉ cuộn ngang, `.lanes` chỉ cuộn dọc. Gộp làm một thì vuốt chéo sẽ làm timeline nảy.
- Layer bị ẩn mang `off: true`; `shots`, `sounds`, `grades` trong `timeline.js` bỏ qua nó.
- Nền xám của trang (`--bg`) phải trùng `Stage.gray` trong `ios/Stage.swift`.
- Thuộc tính `data-tab` dành cho nút đổi bảng của trình dựng, đừng dùng cho thứ khác.
- `refences/` là video mẫu của người dùng, không commit.
- Khung hình chính chỉ cho phóng to (`keys` trên đoạn chính). `T.ramp` trong `timeline.js` và `pinnedZoom` trong `ios/Look.swift` phải tính giống nhau.
- Ghép hình dùng giá trị màu nguyên bản (working colour space là `NSNull`), đừng thêm chuyển đổi màu.
- Trong `ios/`, các file `*.swift` nằm ngay thư mục này được biên dịch chung vào app; thêm file mới không cần khai báo. Riêng bước Paint trong `.github/workflows/ios.yml` liệt kê file bằng tay.
- File trong repo lẫn cả CRLF và LF, giữ nguyên kiểu xuống dòng khi sửa.

Bản chính là bản dùng lớp (nhánh `main` trên máy). Người dùng chốt ngày 02/01/2027: phát triển trên bản này, chỉ thêm hoặc sửa cái còn thiếu, không đụng cái đang chạy tốt. Nhánh `nodes` chỉ để tham khảo.

## Chạy và kiểm tra

```
npm ci
npm test
npm run build
npm run dev
```

Model tách người được chuyển đổi trên máy Linux (`ios/matte.sh`, `ios/matte.py`) rồi giữ trong cache.

Swift không biên dịch được trên Windows, chỉ biên dịch trên máy Mac của GitHub Actions. Xem kỹ dấu ngoặc trước khi đẩy.

## Build IPA

1. `npm test` và `npm run build` phải qua, rồi commit.
2. `git push origin HEAD:ios`. Chỉ đẩy lên nhánh `ios`, không đẩy lên `main` trên GitHub. Push cần tài khoản GitHub có quyền ghi vào repo.
3. `.github/workflows/ios.yml` build, chạy thử trên iPhone giả lập rồi ghi đè kết quả lên nhánh `ios-out`. Tên commit ở đó là `Build of <sha>: <trạng thái>`; đúng `<sha>` vừa đẩy mới là bản mới.
4. Lấy về: `git fetch origin ios-out`, `git show FETCH_HEAD:CapNhanh.ipa > ...` (dùng Git Bash, PowerShell 5.1 làm hỏng file nhị phân). Nếu IPA trên 90 MB thì nó được chia thành `CapNhanh.ipa.aa`, `.ab`…, nối lại bằng `cat`.
5. IPA chưa ký; người dùng tự ký và cài bằng Sideloadly.

Đọc trên `ios-out`:
- `build.log`: tìm `error:`.
- `probe.log`: phải có dòng `PROBE done`.
- `paint.log`, `paint.png`, `face.png`, `edge.png`: hiệu ứng, màu log, tách người, bám theo.
- Trạng thái `failure` có thể là báo động giả khi hai log trên đều ổn. Lỗi `think failed` trên iPhone giả lập là bình thường.

Repo riêng tư nên mỗi lượt build trừ vào hạn mức GitHub Actions hằng tháng, và máy Mac tốn hơn Linux khoảng 10 lần. Gom thay đổi rồi đẩy một lần, đừng đẩy chỉ để thử hay chỉ vì sửa tài liệu.

Chỉ cần thử màu, tách người và bám theo thì ghi `[paint]` trong tin nhắn commit: chạy khoảng 2 phút, không ra IPA. Nếu lượt build bị huỷ sau 15 phút với lỗi `not acquired by Runner` thì GitHub đang thiếu máy Mac, chạy lại sau.

## Tình trạng ngày 02/01/2027

- Bản 3.0: giao diện mới kiểu CapCut, khung hình chính, hoàn tác/làm lại, nút chọn 1080P/4K ở thanh trên (Xuất không hỏi nữa). File giao để ở thư mục `ipa\` của dự án (người dùng yêu cầu; không commit). Chưa thử trên iPhone thật.
- Bản trước: commit `1e67787`, file `C:\autocap\ios\CapNhanh-2.6.ipa`.
- Người dùng muốn video log mặc định giữ đúng màu file gốc như CapCut, chỉ delog khi chọn (`log.mode` là `on`). Đừng tự chuyển màu.
- Việc còn lại: chuyển model tách người (`Matte.mlmodelc`) ra khỏi IPA, tải trong app như Whisper. Cần chỗ công khai để đặt file, hỏi người dùng trước khi đưa lên.
- Robust Video Matting dùng giấy phép GPL-3.0: cần xem lại nếu phát hành app công khai.

## Quy tắc

- Thay đổi nhỏ nhất mà đủ việc, dùng lại hàm có sẵn, không thêm thư viện khi không cần.
- Không commit video của người dùng, khoá API hay mật khẩu. Ảnh thử là `ios/try/photo.png`.
- Logic mới thì thêm kiểm tra vào `test/logic.test.mjs`.
