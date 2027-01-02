# Thuật toán và nguồn

| Phần | Thuật toán | Nguồn | Giấy phép |
|---|---|---|---|
| Ma trận hệ màu | Từ toạ độ màu công bố, Bradford | ITU-R BT.709/2020, SMPTE, ACES | Công thức công khai |
| Apple Log | Hàm công bố | Apple Log Profile White Paper | Công thức công khai |
| HLG, PQ | BT.2100, ST 2084, trắng 203 nit (BT.2408) | ITU, SMPTE | Công thức công khai |
| ACEScct | S-2016-001 | ACES | Công thức công khai |
| DaVinci WG/Intermediate | Tài liệu của Blackmagic | Blackmagic Design | Công thức công khai |
| ACES 2.0 Output Transform | Bảng 49³ do OpenColorIO 2.6.0 tính (`aces.js`), nội suy tứ diện | AcademySoftwareFoundation/OpenColorIO | BSD-3-Clause |
| Cân bằng trắng | CAT16, trục ánh sáng ngày CIE | Li và cộng sự 2017 | Công thức công khai |
| OKLab | Ma trận công bố | Björn Ottosson | Phạm vi công cộng / MIT |
| AgX | Đa thức và ma trận như Filament | Troy Sobotka, Blender, google/filament | Apache-2.0 |
| Hable, Reinhard | Hàm công bố | Hable 2010, Reinhard 2002 | Công thức công khai |
| Curves | Hermite đơn điệu | Fritsch–Carlson 1980 | Công thức công khai |
| Giữ chi tiết vùng | `CIEdgePreserveUpsampleFilter` | Core Image | Có sẵn trong iOS |
| Khử nhiễu sáng, màu | `CINoiseReduction`, màu lấy từ vùng lân cận có giữ biên | Core Image | Có sẵn trong iOS |
| Nội suy LUT | Ba chiều tuyến tính (GPU) | Core Image | Có sẵn trong iOS |

Kiểm tra bằng OpenColorIO 2.6.0 và colour-science 0.4.7 (BSD-3-Clause). Hai thư viện này chỉ dùng trên máy tính, không nằm trong app.

Chưa đọc kỹ: ampas/aces-core, MetalPetal, GPUImage3. App không lấy mã của ba kho này.
