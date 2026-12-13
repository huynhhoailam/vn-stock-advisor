const fs = require('fs');
const path = require('path');

global.document = { getElementById: () => null };

const projectRoot = path.resolve(__dirname, '..');
eval(fs.readFileSync(path.join(projectRoot, 'js', 'ta.js'), 'utf8'));

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function candle(day, close, volume = 100) {
    return {
        time: Date.UTC(2025, 0, day),
        open: close,
        high: close * 1.01,
        low: close * 0.99,
        close,
        volume
    };
}

const volumeCandles = Array.from({ length: 20 }, (_, index) => candle(index + 1, 10, 100));
volumeCandles.push(candle(21, 10, 200));
assert(Math.abs(getVolumeTrend(volumeCandles, 20) - 200) < 1e-9, 'Volume phải so với 20 phiên trước, không gồm phiên hiện tại.');

const benchmark = Array.from({ length: 30 }, (_, index) => candle(index + 1, 100 + index));
const missingSessionStock = Array.from({ length: 30 }, (_, index) => candle(index + 1 + (index >= 10 ? 1 : 0), 50 + index));
const aligned = findCandleAtOrBefore(benchmark, missingSessionStock[10].time);
assert(aligned && aligned.time <= missingSessionStock[10].time, 'Benchmark phải căn chỉnh theo timestamp.');

const PAPER_FEE_RATE = 0.0015;
const PAPER_SELL_TAX_RATE = 0.001;
const PAPER_SLIPPAGE_RATE = 0.0005;
eval(fs.readFileSync(path.join(projectRoot, 'js', 'backtest.js'), 'utf8'));

const originalEvaluateStock = evaluateStock;
evaluateStock = (_symbol, knownData) => {
    const price = knownData[knownData.length - 1].close;
    return {
        signal: 'STRONG_BUY',
        score: 90,
        strategies: [{ type: 'LEADER' }],
        tradePlan: {
            entryLow: price * 0.99,
            entryHigh: price * 1.02,
            stopLoss: price * 0.95,
            target1: price * 1.08
        }
    };
};

const risingCandles = Array.from({ length: 100 }, (_, index) => {
    const close = 100 + index * 0.4;
    return { ...candle(index + 1, close, 1000), open: close * 1.001, high: close * 1.02, low: close * 0.995 };
});
const backtestResult = runWalkForwardBacktest('TEST', risingCandles, benchmark, 'TREND');
assert(backtestResult.trades.length > 0, 'Backtest phải tạo được giao dịch thử.');
assert(backtestResult.trades.every(trade => trade.positionWeightPct <= 25.000001), 'Tỷ trọng mỗi lệnh không được vượt 25%.');
assert(backtestResult.trades.every(trade => Number.isFinite(trade.portfolioReturnPct)), 'Lợi nhuận đóng góp danh mục phải hợp lệ.');
assert(backtestResult.maxDrawdown >= 0, 'Drawdown không được âm.');

evaluateStock = originalEvaluateStock;

const atrCandles = Array.from({ length: 40 }, (_, index) => ({
    ...candle(index + 1, 100 + index * 0.15, 1000),
    high: 102 + index * 0.15,
    low: 98 + index * 0.15
}));
const atr = calculateATR(atrCandles, 14);
const atrPlan = buildTradePlan(atrCandles, atrCandles.at(-1).close, 'BUY', [{ type: 'LEADER' }]);
assert(Number.isFinite(atr) && atr > 0, 'ATR phải phản ánh độ biến động dương.');
assert(atrPlan.stopLoss >= atrCandles.at(-1).close - atr * 2 - 1e-9, 'Dừng lỗ không được rộng hơn giới hạn 2 ATR.');

const originalDetectStrategies = detectStrategies;
const originalRSI = calculateRSI;
const originalMACD = calculateMACD;
const originalVolumeTrend = getVolumeTrend;
detectStrategies = () => [{ type: 'LEADER' }, { type: 'MONEY_FLOW' }, { type: 'BB_BREAKOUT' }];
calculateRSI = () => 60;
calculateMACD = () => ({ macd: 2, signal: 1, hist: 1, prevHist: 0.5, isBullishCross: false });
getVolumeTrend = () => 160;
const strongCandles = Array.from({ length: 80 }, (_, index) => candle(index + 1, 100 + index, 1000));
const flatBenchmark = Array.from({ length: 80 }, (_, index) => candle(index + 1, 100, 1000));
const bearBlocked = evaluateStock('TEST', strongCandles, null, { type: 'BEAR', adjustment: -8 }, flatBenchmark);
assert(bearBlocked.signal !== 'STRONG_BUY' && bearBlocked.signal !== 'BUY', 'Thị trường BEAR phải chặn tín hiệu mua theo xu hướng/breakout.');
assert(bearBlocked.riskFlags.marketBlocked === true, 'Tín hiệu bị thị trường chặn phải có cờ rủi ro.');
detectStrategies = originalDetectStrategies;
calculateRSI = originalRSI;
calculateMACD = originalMACD;
getVolumeTrend = originalVolumeTrend;

const flatCandles = Array.from({ length: 80 }, (_, index) => candle(index + 1, 100, 1000));
const unattractive = evaluateStock('FLAT', flatCandles, null, { type: 'NEUTRAL', adjustment: 0 }, flatBenchmark);
assert(unattractive.score < 48, 'Mẫu đi ngang phải có điểm cơ hội thấp.');
assert(unattractive.signal !== 'SELL' && unattractive.signal !== 'STRONG_SELL', 'Điểm cơ hội thấp không được tự động biến thành tín hiệu bán.');

const fallingCandles = Array.from({ length: 80 }, (_, index) => {
    const close = 180 - index;
    return { ...candle(index + 1, close, index === 79 ? 1600 : 1000), open: close + 0.5, high: close + 1, low: close - 1 };
});
const confirmedExit = evaluateStock('WEAK', fallingCandles, null, { type: 'BEAR', adjustment: -8 }, flatBenchmark);
assert(confirmedExit.exitRisk.score >= 70, 'Xu hướng giảm có nhiều xác nhận phải tạo rủi ro thoát vị thế cao.');
assert(confirmedExit.signal === 'STRONG_SELL', 'Chỉ tín hiệu suy yếu được xác nhận mới được gắn BÁN MẠNH.');

// EMA khởi tạo bằng SMA: với chuỗi hằng số EMA phải bằng đúng giá trị đó, và
// với chuỗi đủ dài phải khớp công thức đệ quy chuẩn.
const emaInput = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((close, index) => candle(index + 1, close));
const expectedEma = (() => { let e = (1 + 2 + 3) / 3; for (let i = 3; i < 10; i++) e = (i + 1) * 0.5 + e * 0.5; return e; })();
assert(Math.abs(calculateEMA(emaInput, 3) - expectedEma) < 1e-9, 'EMA phải khởi tạo bằng SMA của các phiên đầu.');

// MACD: chuỗi tăng tuyến tính đều có MACD dương và hội tụ; đủ 35 nến mới tính.
const linear = Array.from({ length: 120 }, (_, index) => candle(index + 1, 100 + index));
const linearMacd = calculateMACD(linear);
assert(linearMacd && linearMacd.macd > 0, 'MACD của xu hướng tăng đều phải dương.');
assert(Math.abs(linearMacd.macd - 7) < 0.05, 'MACD của chuỗi tăng 1/phiên phải hội tụ về (26-12)/2 = 7.');
assert(calculateMACD(linear.slice(0, 34)) === null && calculateMACD(linear.slice(0, 35)) !== null, 'MACD cần tối thiểu 26 + 9 nến.');

// Khối lượng trong phiên phải được quy đổi ra cả ngày.
const today = Date.UTC(2026, 5, 10, 2, 0); // 9:00 giờ VN
const intraday = Array.from({ length: 20 }, (_, index) => candle(index + 1, 10, 1000));
intraday.push({ ...candle(1, 10, 500), time: today });
const noonVn = Date.UTC(2026, 5, 10, 4, 30) + 1; // 11:30 giờ VN = 150/255 phiên
assert(Math.abs(estimateSessionProgress(today, noonVn) - 150 / 255) < 1e-3, 'Tiến độ phiên sáng phải tính theo giờ khớp lệnh HOSE.');
assert(Math.abs(getVolumeTrend(intraday, 20, noonVn) - 50 / (150 / 255)) < 0.1, 'Khối lượng giữa phiên phải được quy đổi ra cả ngày.');
assert(Math.abs(getVolumeTrend(intraday, 20, Date.UTC(2026, 5, 11, 2, 0)) - 50) < 1e-9, 'Nến của phiên đã đóng không được quy đổi.');

// Backtest phải tôn trọng T+2: không thể thoát lệnh ở phiên ngay sau ngày mua.
evaluateStock = (_symbol, knownData) => {
    const price = knownData[knownData.length - 1].close;
    return { signal: 'STRONG_BUY', score: 90, strategies: [{ type: 'LEADER' }],
        tradePlan: { entryLow: price * 0.99, entryHigh: price * 1.02, stopLoss: price * 0.95, target1: price * 1.08 } };
};
const crashCandles = Array.from({ length: 70 }, (_, index) => candle(index + 1, 100, 1000));
crashCandles[62] = { ...candle(63, 80, 1000), open: 80, high: 81, low: 79 }; // T+1 sau ngày mua 61
crashCandles[63] = { ...candle(64, 85, 1000), open: 85, high: 86, low: 84 };
const t2Result = runWalkForwardBacktest('T2', crashCandles, [], 'TREND');
const firstTrade = t2Result.trades[0];
assert(firstTrade && firstTrade.entryDate === new Date(crashCandles[61].time).toISOString().slice(0, 10), 'Lệnh thử phải khớp ở phiên sau tín hiệu.');
assert(firstTrade.exitDate === new Date(crashCandles[63].time).toISOString().slice(0, 10), 'Lệnh mua phiên T chỉ được bán từ phiên T+2.');
assert(Math.abs(firstTrade.exitPrice - 85 * (1 - PAPER_SLIPPAGE_RATE)) < 1e-9, 'Gap qua stop phải khớp ở giá mở cửa phiên bán được đầu tiên.');
evaluateStock = originalEvaluateStock;


// Trade plan: R tính từ cận trên vùng vào, mục tiêu 1 = entryHigh + 1.5R.
assert(Math.abs(atrPlan.target1 - (atrPlan.entryHigh + 1.5 * (atrPlan.entryHigh - atrPlan.stopLoss))) < 1e-9, 'Mục tiêu phải tính R từ giá vào xấu nhất.');

// Thanh khoản thấp: giá trị giao dịch TB20 dưới 10 tỷ không được gắn tín hiệu mua.
detectStrategies = () => [{ type: 'LEADER' }];
calculateRSI = () => 60;
calculateMACD = () => ({ macd: 2, signal: 1, hist: 1, prevHist: 0.5, isBullishCross: false });
getVolumeTrend = () => 160;
const risingBenchmark = Array.from({ length: 80 }, (_, index) => candle(index + 1, 100, 1000));
const liquidLeader = evaluateStock('LIQ', Array.from({ length: 80 }, (_, index) => candle(index + 1, 20 + index * 0.1, 2e6)), null, { type: 'BULL', adjustment: 7 }, risingBenchmark);
const illiquidLeader = evaluateStock('ILQ', Array.from({ length: 80 }, (_, index) => candle(index + 1, 20 + index * 0.1, 1000)), null, { type: 'BULL', adjustment: 7 }, risingBenchmark);
assert(liquidLeader.riskFlags.isIlliquid === false && liquidLeader.indicators.avgTradingValue20 > 10e9, 'Mã thanh khoản cao không bị gắn cờ.');
assert(illiquidLeader.riskFlags.isIlliquid === true, 'Mã giá trị giao dịch thấp phải có cờ thanh khoản.');
assert(illiquidLeader.signal !== 'BUY' && illiquidLeader.signal !== 'STRONG_BUY', 'Mã thanh khoản thấp không được gắn tín hiệu mua.');
assert(liquidLeader.signal === 'STRONG_BUY', 'Mã dẫn dắt thanh khoản tốt, vượt VN-Index 20 và 60 phiên được gắn CÂN NHẮC MUA.');
const laggardRecent = Array.from({ length: 80 }, (_, index) => candle(index + 1, index < 55 ? 60 - index * 0.5 : 32.5 + (index - 55) * 0.6, 2e6));
const laggard = evaluateStock('LAG', laggardRecent, null, { type: 'BULL', adjustment: 7 }, risingBenchmark);
assert(laggard.indicators.relativeStrength60 < 0 && laggard.signal !== 'STRONG_BUY', 'Chưa vượt VN-Index 60 phiên thì không được gắn CÂN NHẮC MUA.');
detectStrategies = originalDetectStrategies;
calculateRSI = originalRSI;
calculateMACD = originalMACD;
getVolumeTrend = originalVolumeTrend;

// Đánh giá tín hiệu đã lưu phải dùng cùng quy tắc T+2 và trailing stop với backtest.
eval(fs.readFileSync(path.join(projectRoot, 'js', 'signal-store.js'), 'utf8'));
const outcomeCandles = [candle(1, 100), candle(2, 100), candle(3, 80), candle(4, 85), candle(5, 86), candle(6, 87)]
    .map(item => ({ ...item, high: item.close + 1, low: item.close - 1 }));
const t2Outcome = calculateOutcome({ sessionDate: '2025-01-01', tradePlan: { stopLoss: 95, atr: 2 } }, outcomeCandles, 5);
assert(t2Outcome.status === 'STOP' && t2Outcome.evaluatedDate === '2025-01-04', 'Tín hiệu đã lưu chỉ được thoát từ phiên T+2.');

console.log('Algorithm tests passed.');
