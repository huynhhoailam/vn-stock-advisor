# Thuật toán gợi ý và kiểm thử

Tài liệu này mô tả hành vi hiện tại. Source trong `js/ta.js` và `js/backtest.js` vẫn là nguồn sự thật khi có khác biệt.

## Dữ liệu đầu vào

- Nến ngày OHLCV của từng mã.
- Snapshot thanh khoản/giá từ VPS khi khả dụng.
- VN-INDEX làm benchmark đánh giá trạng thái thị trường.
- Tối thiểu khoảng 50–60 nến cho các phép đánh giá đầy đủ.

API và dữ liệu realtime có thể thiếu hoặc trễ. Thuật toán phải trả trạng thái thiếu dữ liệu thay vì tự suy đoán giá trị.

## Chỉ báo

- SMA 10/20/50 cho cấu trúc xu hướng.
- RSI 14 theo Wilder smoothing.
- EMA khởi tạo bằng SMA của `period` phiên đầu (giống TradingView).
- MACD 12/26/9 và histogram, cần tối thiểu 35 nến.
- Bollinger Bands 20 phiên, độ lệch chuẩn 2.
- ATR 14 cho khoảng dừng lỗ theo biến động.
- Khối lượng hiện tại so với trung bình 20 phiên trước. Trong phiên, khối lượng được quy đổi ra cả ngày theo thời gian khớp lệnh HOSE đã trôi qua (9:00–11:30, 13:00–14:45, sàn 15%).
- Mẫu nến và vị trí so với vùng giá gần đây.

## Chiến lược được nhận diện

- `BOTTOM`: thăm dò vùng giá thấp khi có dấu hiệu ổn định/xác nhận.
- `MONEY_FLOW`: dòng tiền và động lượng tăng kèm khối lượng.
- `LEADER`: xu hướng mạnh, cấu trúc MA và động lượng phù hợp.
- `BB_BREAKOUT`: phá dải trên Bollinger kèm điều kiện xác nhận.

Một chiến lược được phát hiện không đồng nghĩa tự động mua; kết quả còn chịu điểm tổng hợp, độ giãn giá, thanh khoản và market regime.

## Điểm cơ hội

`evaluateStock()` tổng hợp điểm từ:

- Vị trí giá so với SMA và cấu trúc xu hướng.
- RSI và MACD.
- Thanh khoản/khối lượng xác nhận.
- Chất lượng setup và breakout.
- Sức mạnh tương đối so với benchmark khi có dữ liệu.
- Cờ rủi ro như quá giãn, thanh khoản mỏng hoặc động lượng chưa xác nhận.
- Điều chỉnh market regime.

`STRONG_BUY` còn yêu cầu sức mạnh tương đối 60 phiên so với VN-Index (`relativeStrength60`) dương.

Điểm cuối được làm tròn và chặn trong `[0, 100]`. Ngưỡng hiện tại:

- `82`: ứng viên mạnh, nhưng chỉ thành `STRONG_BUY` khi qua điều kiện chất lượng và thị trường.
- `66`: vùng cân nhắc/theo dõi mua khi có setup hợp lệ.
- `48`: ranh giới trung tính; dưới ngưỡng không được coi là hấp dẫn.

Mã có giá trị giao dịch bình quân 20 phiên dưới 10 tỷ VNĐ được gắn cờ `isIlliquid` và chuyển thành `THANH KHOẢN THẤP` thay vì tín hiệu mua, vì lệnh vào/ra và dừng lỗ khó thực hiện đúng giá.

Badge không được suy ra chỉ từ điểm. Ví dụ điểm cao nhưng giá quá giãn phải chuyển thành chờ điểm vào.

## Điểm rủi ro thoát

Điểm `exitRisk.score` độc lập với điểm cơ hội. Nó tăng khi có các tín hiệu như thủng cấu trúc, MACD suy yếu, mất hỗ trợ, áp lực giá/khối lượng hoặc thị trường xấu.

- `>= 70`: `ƯU TIÊN BÁN`.
- `>= 50`: `CÂN NHẮC BÁN`.
- Thủng dừng lỗ có thể ưu tiên hành động dù các chỉ báo khác chưa đồng thuận.

Không hiển thị điểm cơ hội như lý do bán và không hiển thị điểm rủi ro như cơ hội mua.

## Market regime

VN-INDEX được phân loại dựa trên giá, SMA20, SMA50 và RSI:

- `BULL`: cộng điểm cho setup thuận xu hướng.
- `NEUTRAL`: không điều chỉnh hoặc điều chỉnh nhẹ.
- `BEAR`: giảm điểm và hạn chế mua; setup bắt đáy chỉ được giảm phạt một phần, không được coi là an toàn.

“Thị trường rủi ro: -8 điểm” nghĩa là điểm cơ hội của mã bị giảm bởi môi trường thị trường, không có nghĩa giá chắc chắn giảm 8%.

## Kế hoạch giao dịch

`buildTradePlan()` tạo:

- Vùng vào quanh giá hiện tại, hẹp hoặc rộng tùy setup bắt đáy.
- Dừng lỗ là giá trị bảo vệ chặt nhất trong ba nhóm: đáy cấu trúc, mức rủi ro tối đa và ATR.
- R đo từ cận trên vùng vào (giá vào xấu nhất); mốc lãi tham khảo ở `1.5R` và `2.5R`.
- `trailingStop` = giá hiện tại − 3 ATR. Khi đã có lãi, stop được nâng theo giá đóng cửa cao nhất trừ 3 ATR thay vì chốt cố định ở 1.5R.
- Trạng thái hành động và ghi chú không mua đuổi.

Với danh mục đã nắm giữ, dừng lỗ gợi ý được nâng theo trailing 3 ATR nhưng không tự hạ xuống; không còn tự dời stop về giá vốn khi đạt 1R. Người dùng vẫn chịu trách nhiệm kiểm tra gap, thanh khoản và sự kiện doanh nghiệp.

## Backtest

Backtest dùng walk-forward:

- Tại mỗi ngày tín hiệu chỉ truyền `candles.slice(0, signalIndex + 1)` vào thuật toán.
- Benchmark cũng bị cắt tại đúng thời điểm tín hiệu.
- Chờ tối đa ba phiên để giá đi vào vùng mua.
- Không dùng high/low của chính nến khớp lệnh để quyết định stop/target.
- Tuân thủ T+2: cổ phiếu mua phiên T chỉ được bán từ phiên T+2; nếu giá gap qua stop/target trong lúc chờ về, lệnh khớp ở giá mở cửa phiên bán được đầu tiên.
- Thoát lệnh bằng dừng lỗ ban đầu, trailing stop 3 ATR (ATR tại ngày tín hiệu, tính từ giá đóng cửa cao nhất, chỉ có hiệu lực từ phiên kế tiếp) hoặc hết thời gian giữ.
- Mỗi lệnh rủi ro tối đa khoảng 1% tài khoản và tỷ trọng tối đa 25%.
- Tính phí mua/bán, thuế bán và trượt giá.
- Một vị thế giữ tối đa 40 phiên.

Các chỉ số chính gồm tổng lợi nhuận danh mục, tỷ lệ thắng, lợi nhuận trung bình, max drawdown và profit factor. Không kết luận thuật toán hiệu quả khi số lệnh quá ít hoặc chỉ kiểm tra một mã/giai đoạn.

## Quy tắc đánh giá thay đổi

Khi sửa trọng số/ngưỡng:

1. Ghi giả thuyết và hành vi mong muốn.
2. Chạy unit test trong `tests/algorithm-tests.js`.
3. Backtest nhiều mã thanh khoản, nhiều market regime và giai đoạn khác nhau.
4. So sánh số lệnh, lợi nhuận, drawdown, profit factor và độ ổn định; không tối ưu riêng tỷ lệ thắng.
5. Kiểm tra riêng breakout, trend và bottom; tránh để một setup thống trị toàn bộ kết quả.
6. Sau cùng mới paper trade để kiểm chứng dữ liệu và độ trượt thực tế.


## Kết quả đo kiểm tháng 12/2026

Walk-forward trên 53 mã HOSE thanh khoản cao (VN30 và các mã lớn khác), nến ngày từ 07/2018 đến 12/2026, bộ lọc `ALL`, đã tính phí, thuế, trượt giá và T+2. Mỗi dòng là tổng hợp mọi lệnh của 53 mã; "Đóng góp" là tổng phần trăm tài khoản của từng lệnh.

| Cấu hình | Số lệnh | Tỷ lệ thắng | LN TB/lệnh | Profit factor | Đóng góp |
|---|---|---|---|---|---|
| Bản cũ (chốt 1.5R, hòa vốn ở 1R, 20 phiên, không T+2) | 844 | 41.9% | −0.42% | 0.85 | −68.4% |
| Sửa lỗi (T+2, EMA/MACD, R từ giá vào xấu nhất, lọc thanh khoản) | 711 | 32.6% | −0.28% | 0.91 | −37.7% |
| + trailing 3 ATR, giữ tối đa 40 phiên | 644 | 32.1% | +1.03% | 1.30 | +125.6% |
| + RS60 > 0 (cấu hình hiện tại) | 498 | 34.9% | +1.70% | 1.51 | +161.7% |

Độ nhạy: trailing 2 / 2.5 / 3 / 4 ATR cho profit factor 1.02 / 1.15 / 1.30 / 1.28, nên chọn 3 ATR ở vùng ổn định thay vì đỉnh. Lọc nền giá chặt (Bollinger squeeze) gần như không đổi kết quả nên không đưa vào. Lọc thanh khoản 10 tỷ không cải thiện trên nhóm mã vốn đã thanh khoản cao; được giữ vì mục đích quản trị rủi ro khi quét toàn sàn.

Theo năm (cấu hình hiện tại, profit factor): 2019 0.97 · 2020 4.87 · 2021 1.85 · 2022 0.55 · 2023 1.10 · 2024 0.64 · 2025 1.82 · 2026 1.20. Chiến lược vẫn lỗ trong năm giảm/đi ngang (2022, 2024), dù ít hơn bản cũ.

Hạn chế đã biết:

- Danh sách mã chọn theo thanh khoản hiện tại nên có thiên lệch sống sót.
- `BOTTOM` không tạo được lệnh nào trong toàn bộ giai đoạn (điểm hiếm khi đạt ngưỡng 66 khi giá dưới MA20); cần thiết kế lại riêng trước khi dùng.
- Kết quả là cùng một mẫu dùng để chọn tham số; cần theo dõi thêm bằng paper trading.
