// Advice on colours from a chat with an AI, without any connection to one: the words that go along with the pictures, and the reading of what comes back.
// The dials are those of the panels (color.js, engine.js), so that the words never promise one that does not exist.
import { CONTROLS, HUES, PLACED, limited, logged, changes } from './color.js';
import { LIGHT, BALANCE, COLOURS, WHEELS } from './engine.js';
import { toLab } from './like.js';

export const SCHEMA = 'capnhanh-color/1';
const NAMES = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'], HUE = ['đỏ', 'cam', 'vàng', 'lục', 'xanh ngọc', 'lam', 'tím', 'hồng']; // of HUES
const TONED = ['dark', 'mid', 'bright']; // the wheels that are offered
/** What a dial does when it is pulled up, and down where it goes there. */
export const MEANS = {
  'pro.ev': 'tăng = sáng hơn, tính bằng stop (1 = gấp đôi ánh sáng); giảm = tối hơn', 'pro.con': 'tăng = tương phản mạnh hơn quanh điểm tựa; giảm = phẳng hơn', 'pro.piv': 'dời mức sáng được giữ nguyên khi chỉnh Tương phản; chỉ có tác dụng cùng pro.con, toe, sho',
  'pro.toe': 'tăng = vùng tối chuyển về đen êm hơn', 'pro.sho': 'tăng = vùng sáng chuyển về trắng êm hơn, bớt gắt', 'pro.hi': 'tăng = vùng sáng sáng hơn; giảm = kéo vùng sáng xuống, trời bớt gắt', 'pro.lo': 'tăng = nâng vùng tối; giảm = vùng tối sâu hơn',
  'pro.near': 'tăng = giữ chi tiết cục bộ khi dùng pro.hi, pro.lo; một mình thì không làm gì', 'pro.wh': 'tăng = phần sáng nhất sáng hơn; giảm = dịu lại', 'pro.bl': 'tăng = nâng phần đen nhất; giảm = đen sâu hơn',
  'pro.kel': 'tăng = ấm (vàng cam); giảm = lạnh (xanh lam)', 'pro.tnt': 'tăng = ngả hồng tím; giảm = ngả lục', 'pro.hue': 'xoay mọi màu quanh vòng màu, tăng = đỏ → vàng → lục; hiếm khi cần', 'pro.sat': 'tăng = đậm màu; giảm = nhạt màu, -100 là đen trắng',
  'pro.vib': 'tăng = đậm các màu còn nhạt trước; giảm = nhạt bớt', 'pro.lig': 'tăng = sáng hơn mà giữ sắc màu; giảm = tối hơn', 'pro.den': 'tăng = màu càng đậm thì càng tối lại, kiểu phim', 'pro.keep': 'tăng = da ít bị ảnh hưởng bởi pro.sat, pro.vib, pro.hue; một mình thì không làm gì',
  'delog.ev': 'tăng = sáng hơn, 100 = 3 stop; giảm = tối hơn', 'delog.warm': 'tăng = ấm; giảm = lạnh', 'delog.green': 'tăng = ngả hồng; giảm = ngả lục', 'delog.bite': 'tăng = tương phản mạnh hơn; giảm = phẳng hơn',
  'basic.bright': 'tăng = sáng cả hình; giảm = tối cả hình', 'basic.contrast': 'tăng = tương phản mạnh hơn; giảm = phẳng hơn', 'basic.satur': 'tăng = đậm màu; giảm = nhạt màu, -50 là đen trắng', 'basic.vibrance': 'tăng = đậm các màu còn nhạt, ít động tới da; giảm = nhạt bớt',
  'basic.glare': 'tăng = nâng sáng vùng giữa và vùng tối; giảm = tối đều', 'basic.highlight': 'tăng = vùng sáng sáng hơn; giảm = vùng sáng dịu lại', 'basic.shadow': 'tăng = nâng vùng tối; giảm = vùng tối sâu hơn', 'basic.white': 'tăng = điểm trắng sáng hơn, dễ cháy; giảm = trắng thành xám',
  'basic.black': 'tăng = đen thành xám; giảm = đen sâu hơn', 'basic.temp': 'tăng = ấm; giảm = lạnh', 'basic.tint': 'tăng = ngả hồng; giảm = ngả lục', 'basic.fade': 'tăng = hình bạc màu, đen nâng lên',
  'effects.sharpen': 'làm sắc cạnh nhỏ', 'effects.clarity': 'tăng tương phản cục bộ', 'effects.vignette': 'làm tối bốn góc', 'effects.grain': 'thêm hạt phim', 'effects.glow': 'vùng sáng toả sáng', 'effects.halation': 'viền đỏ quanh đèn sáng',
  'effects.mist': 'phủ sương mịn, dịu hình', 'effects.skin': 'làm mịn da', 'effects.blur': 'làm nhoè cả hình', 'effects.fringe': 'tách màu ở viền'
};

const keep = (c, k, v) => { if (v) c[k] = v; else delete c[k]; }, inPro = (c, k, v) => { c.pro = { ...c.pro }; keep(c.pro, k, v); if (!Object.keys(c.pro).length) delete c.pro; };
const row = (list, i, n, v) => HUES.map((_, h) => [0, 1, 2].map(k => h === i && k === n ? v : list?.[h]?.[k] || 0)), some = list => list.flat().some(Boolean) ? list : undefined;
const FIELDS = [['hue', 'sắc màu'], ['sat', 'bão hoà'], ['lum', 'độ sáng']], PUCK = [['x', 'chấm ngang'], ['y', 'chấm dọc'], ['light', 'độ sáng'], ['sat', 'bão hoà']];
/** Every dial an advice may turn: { path, name, min, max, step, of(color), put(color, value) }, with the numbers the panels show. */
export const DIALS = [
  ...[...LIGHT, ...BALANCE, ...COLOURS].map(([k, name, min, max, step]) => ({ path: 'pro.' + k, name, min, max, step, of: c => c.pro?.[k] || 0, put: (c, v) => inPro(c, k, v) })),
  ...NAMES.flatMap((id, i) => FIELDS.map(([f, name], n) => ({ path: `pro_hsl.${id}.${f}`, name: `Pro, màu ${HUE[i]}: ${name}`, min: -100, max: 100, step: 1, of: c => c.pro?.bands?.[i]?.[n] || 0, put: (c, v) => inPro(c, 'bands', some(row(c.pro?.bands, i, n, v))) }))),
  ...WHEELS.filter(([k]) => TONED.includes(k)).flatMap(([w, name]) => PUCK.map(([f, what], n) => ({ path: `wheels.${w}.${f}`, name: `Bánh xe ${name}: ${what}`, min: -100, max: 100, step: 1, of: c => Math.round((c.pro?.wheels?.[w]?.[n] || 0) * 100),
    put: (c, v) => { const all = { ...c.pro?.wheels }, now = [0, 1, 2, 3].map(k => k === n ? v / 100 : all[w]?.[k] || 0); keep(all, w, now.some(Boolean) && now); inPro(c, 'wheels', Object.keys(all).length && all); } }))),
  ...[['ev', 'Phơi sáng'], ['warm', 'Nhiệt độ'], ['green', 'Tông màu'], ['bite', 'Tương phản']].map(([k, name]) => ({ path: 'delog.' + k, name: 'Delog: ' + name, min: -100, max: 100, step: 1, of: c => c.log?.[k] || 0, put: (c, v) => { c.log = { ...c.log, [k]: v }; } })),
  ...CONTROLS.filter(([, , min]) => min !== undefined).map(([k, name, min, max]) => { const half = min < 0 ? 2 : 1; return { path: (PLACED.includes(k) ? 'effects.' : 'basic.') + k, name, min: min / half, max: max / half, step: 1, of: c => Math.round((c[k] || 0) / half), put: (c, v) => keep(c, k, v * half) }; }), // two-sided dials are kept doubled
  ...NAMES.flatMap((id, i) => FIELDS.map(([f, name], n) => ({ path: `hsl.${id}.${f}`, name: `HSL, màu ${HUE[i]}: ${name}`, min: -100, max: 100, step: 1, of: c => c.hsl?.[i]?.[n] || 0, put: (c, v) => keep(c, 'hsl', some(row(c.hsl, i, n, v))) })))
];
const BY = new Map(DIALS.map(d => [d.path, d]));

/* ---------- what the pictures are ---------- */
export const STATES = { rec709: 'Đã ở Rec.709', plain: 'Màu thường, chưa xác minh', log: 'Apple Log chưa chuyển đổi', unknown: 'Chưa xác định' };
/**
 * In which state a picture on show is: { state, why }. `colors`: what is done at that moment; `kind`: 'plain', 'log' or 'hlg' as the file says; `still`: a photo; `mixed`: another file of the edit says that it is log.
 * Goes by the same rules as Painter.frame() in ios/Look.swift.
 */
export function stateOf({ kind, still, mixed }, colors) {
  const delog = colors.some(logged) && !still && (kind === 'log' || kind === 'plain' && !mixed), lut = colors.find(c => c.lut)?.lut, space = colors.some(c => c.space?.in || c.space?.tone);
  const after = lut ? `, sau đó qua LUT “${lut}”` : '';
  if (space) return { state: 'rec709', why: 'app đã đưa hình ra Rec.709 bằng Pro → Hệ màu' + after };
  if (delog) return { state: 'rec709', why: `app đã chuyển Apple Log sang Rec.709 bằng Delog${kind === 'log' ? '' : ' (file không mang nhãn log, người dùng tự bật)'}` + after };
  if (kind === 'hlg') return { state: 'rec709', why: 'file HLG, app đã chuyển sang Rec.709' + after };
  if (kind === 'log') return lut ? { state: 'unknown', why: `file Apple Log đi thẳng vào LUT “${lut}”, app không biết LUT này cho ra hệ màu nào` } : { state: 'log', why: 'file Apple Log, app chưa chuyển sang Rec.709 nên hình xám và nhạt' };
  return { state: 'plain', why: 'file không mang nhãn log hay HDR nên app hiển thị như Rec.709; app không tự kiểm được file có phải log mất nhãn hay không' + after };
}

/* ---------- the pictures in numbers: a chat sees colours only roughly ---------- */
/** `points`: colours [r, g, b] of a picture, 0 to 1. In words, or '' when there is too little to measure. */
export function measured(points) {
  if (points.length < 300) return '';
  const all = points.map(p => [p, toLab(p)]).sort((a, b) => a[1][0] - b[1][0]), n = all.length, at = q => Math.round(all[Math.floor(q * (n - 1))][1][0] * 100), chroma = l => Math.hypot(l[1], l[2]) * 100;
  const mean = (list, f) => list.reduce((s, x) => s + f(x), 0) / (list.length || 1), part = i => { const some = all.slice(Math.floor(n * i / 3), Math.floor(n * (i + 1) / 3)); return [0, 1, 2].map(k => Math.round(mean(some, x => x[0][k]) * 255)).join(' '); };
  const hues = HUES.map(() => []);
  for (const x of all) {
    const [r, g, b] = x[0], top = Math.max(r, g, b), d = top - Math.min(r, g, b);
    if (chroma(x[1]) < 4) continue; // grey has no hue
    const h = 60 * (top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4), far = a => Math.min(Math.abs(h - a), 360 - Math.abs(h - a));
    hues[HUES.reduce((best, [, a], i) => far(a) < far(HUES[best][1]) ? i : best, 0)].push(x);
  }
  const main = hues.map((list, i) => ({ list, i })).filter(x => x.list.length >= n * 0.04).sort((a, b) => b.list.length - a.list.length).slice(0, 4).map(({ list, i }) => `${HUE[i]} ${Math.round(list.length / n * 100)}% (sáng ${Math.round(mean(list, x => x[1][0]) * 100)}, đậm ${Math.round(mean(list, x => chroma(x[1])))})`);
  return `độ sáng 0-100: tối nhất ${at(0.05)}, giữa ${at(0.5)}, sáng nhất ${at(0.95)}; RGB trung bình: phần tối ${part(0)}, phần giữa ${part(1)}, phần sáng ${part(2)}; độ đậm màu ${num(mean(all, x => chroma(x[1])))}; màu chính: ${main.join(', ') || 'gần như không màu'}`;
}

/* ---------- the words that go along ---------- */
const TOLD = { rec709: 'ĐÃ CHUYỂN sang Rec.709', plain: 'đang hiển thị như Rec.709, NGUỒN MÀU GỐC CHƯA XÁC ĐỊNH chắc chắn', log: 'APPLE LOG GỐC, CHƯA CHUYỂN ĐỔI: xám, nhạt và ít tương phản là do log, không phải do quay lỗi', unknown: 'CHƯA XÁC ĐỊNH, đừng khẳng định là Apple Log hay Rec.709' };
const num = v => String(Math.round(v * 100) / 100);
const shots = frames => frames.map((f, i) => `- Khung ${i + 1}, lúc ${f.time}: ${TOLD[f.state]}. Lý do: ${f.why}.${f.numbers ? ` Số đo: ${f.numbers}.` : ''}`).join('\n');
const turned = color => DIALS.filter(d => (!d.path.startsWith('delog.') || logged(color)) && d.of(color)).map(d => `${d.path} = ${num(d.of(color))}`).join('\n') || 'Tất cả đang là 0.';
const wanted = (wish, model) => wish.trim() || (model ? 'Giống màu của ảnh mẫu.' : '');
const stays = others => others.length ? `Ngoài ra đang có: ${others.join('; ')}. Những thứ này giữ nguyên, bạn không chỉnh được.\n` : '';
/** `wish`: in the words of the user; `frames`: [{ time, state, why, numbers }]; `model`: { numbers } of the picture whose colours are wanted, if there is one; `color`: of the layer that will be changed; `others`: what else works on the picture and stays. */
export function promptText({ wish, say = '', frames, model, color = {}, others = [] }) {
  const line = d => `- ${d.path.split('.').slice(1).join('.')}: ${d.name}. ${num(d.min)} đến ${num(d.max)}${d.step === 1 ? '' : `, bước ${d.step}`}. ${MEANS[d.path]}.`;
  const list = group => DIALS.filter(d => d.path.startsWith(group + '.')).map(line).join('\n');
  return `Bạn là chuyên gia chỉnh màu video. Hãy nhìn ${model ? `ảnh ghép tôi đính kèm, gồm một ảnh mẫu màu và ${frames.length} khung hình từ video của tôi,` : `${frames.length} khung hình tôi đính kèm`} và đề xuất thông số để tôi nhập vào app Cap Nhanh trên iPhone.

## Phong cách tôi muốn
${wanted(wish, model)}${say.trim() ? `\n${say.trim()}` : ''}
${model ? `
## Ảnh mẫu
Trong ảnh ghép, ô ghi MẪU là ảnh có màu tôi muốn, các ô ghi KHUNG là video của tôi. Dải chữ dưới mỗi ô do app thêm vào, không tính vào màu.
- MẪU.${model.numbers ? ` Số đo: ${model.numbers}.` : ''}
Mục tiêu: đưa màu các KHUNG tới gần MẪU. Hãy so lần lượt độ sáng, tương phản, nhiệt độ, màu ám ở vùng tối và vùng sáng, độ đậm của từng màu, da người. Chỉ lấy màu, không cần giống nội dung: hai cảnh khác nhau thì số đo không thể trùng nhau.
` : ''}
## Khung hình
${shots(frames)}
Số đo do app tính từ chính ảnh: độ sáng và độ đậm theo thang cảm nhận của mắt, phần tối, giữa, sáng mỗi phần là một phần ba số điểm ảnh.
Ảnh là hình đang hiện trong app, đã gồm các thông số hiện tại ở dưới. Nếu trong ảnh có chữ phụ đề thì bỏ qua.
Bạn chỉ thấy các khung hình này, không thấy cả video. Ưu tiên thông số an toàn cho những đoạn ánh sáng khác.
App tự lo việc chuyển hệ màu. Đừng đề xuất thêm LUT hay phép chuyển log nào khác, và đừng tự kết luận nguồn màu khác với trạng thái ghi ở trên.

## Thông số hiện tại
${turned(color)}
${stays(others)}
## Thông số được phép dùng
Mặc định của mọi thông số là 0, nghĩa là không tác động. App xử lý theo thứ tự: pro, pro_hsl và wheels (trên ánh sáng) → ${logged(color) ? 'delog (chuyển sang Rec.709)' : 'chuyển ra màn hình'} → basic và hsl → effects.
Nhóm pro và nhóm basic có nhiều thanh giống nhau: với mỗi việc chỉ dùng một bên, ưu tiên pro.

"pro":
${list('pro')}

"pro_hsl" và "hsl": mỗi nhóm có 8 màu ${NAMES.map((n, i) => `${n} (${HUE[i]})`).join(', ')}. Mỗi màu có hue, sat, lum, từ -100 đến 100.
- hue: 100 = xoay 30 độ theo chiều đỏ → cam → vàng → lục → lam → tím; số âm xoay ngược lại. sat: tăng = đậm. lum: tăng = sáng. Da người nằm ở orange và một phần red.
- pro_hsl làm trên ánh sáng, hsl làm trên hình đã hiện ra. Chỉ dùng một trong hai.

"wheels": nhuộm màu theo vùng sáng, gồm dark (vùng tối), mid (vùng giữa), bright (vùng sáng). Mỗi vùng có x, y, light, sat, từ -100 đến 100.
- x: tăng = thêm đỏ, giảm = ngả xanh ngọc. y: tăng = ngả lục vàng, giảm = ngả lam tím. x và y là toạ độ trong vòng tròn nên √(x² + y²) không quá 100. Từ 10 đến 25 đã thấy rõ.
- light: độ sáng của vùng. sat: độ đậm của vùng.

${logged(color) ? `"delog": chỉnh ngay lúc chuyển Apple Log sang Rec.709.\n${list('delog')}\n\n` : ''}"basic":
${list('basic')}

"effects": chỉ dùng khi phong cách tôi tả cần tới.
${list('effects')}

## Quy tắc
- Con số là giá trị mới của thanh, không phải phần cộng thêm. Thông số nào không đổi thì bỏ hẳn ra. Muốn bỏ tác động của một thông số thì ghi 0.
- Chỉ dùng đúng tên và giới hạn ở trên. Không tự thêm thông số, mask, tách nền, LUT hay đường cong. Nếu cần những thứ đó, hãy nhắc trong note để tôi tự làm.
- Chỉnh vừa phải. Với thanh -50 đến 50: khoảng 5 là nhẹ, 15 là vừa, trên 25 là mạnh. Với thanh -100 đến 100: khoảng 10 là nhẹ, 30 là vừa, trên 50 là mạnh. pro.ev thường trong khoảng -1 đến 1. Chưa chắc thì chọn số nhỏ.${model ? ' Khi MẪU khác nhiều thì được dùng mức mạnh, miễn hình còn tự nhiên.' : ''}
- Giữ da tự nhiên, không làm cháy vùng sáng hay bệt vùng tối, trừ khi tôi yêu cầu.
- Đây là cuộc trao đổi nhiều lượt: tôi áp dụng xong sẽ gửi lại hình mới để bạn xem và chỉnh tiếp. Cần hỏi tôi điều gì thì viết câu hỏi trong note.

## Cách trả lời
Chỉ trả về một khối JSON thuần, không có chữ nào bên ngoài, không ghi chú // trong JSON, mọi con số không đặt trong ngoặc kép. Mẫu (số chỉ để minh hoạ):
{
  "schema": "${SCHEMA}",
  "note": "Giải thích ngắn bằng tiếng Việt, tối đa 3 câu",
  "pro": { "ev": 0.3, "hi": -15 },
  "pro_hsl": { "orange": { "sat": 5 } },
  "wheels": { "dark": { "x": -10, "y": -5 } }
}
`;
}

/** The next message of the same chat: what came of the last advice. `turn`: 2 and on; `say`: what the user adds. */
export const nextText = ({ turn, say = '', wish, frames, model, color = {}, others = [] }) => `Lượt ${turn}. Tôi đã nhập thông số vào app Cap Nhanh. ${model ? 'Ảnh ghép đính kèm: ô MẪU vẫn là ảnh mẫu, các ô KHUNG là kết quả hiện tại.' : `${frames.length} ảnh đính kèm là kết quả hiện tại.`}

## Tôi muốn
${wanted(wish, model)}
${say.trim() ? `\n## Tôi nhắn thêm\n${say.trim()}\n` : ''}
## Kết quả hiện tại
${model?.numbers ? `- MẪU. Số đo: ${model.numbers}.\n` : ''}${shots(frames)}

## Thông số hiện tại (tôi có thể đã tự chỉnh thêm)
${turned(color)}
${stays(others)}
## Việc của bạn
So kết quả với ${model ? 'MẪU và ' : ''}điều tôi muốn, rồi sửa chỗ còn lệch nhất. Thông số và quy tắc như prompt đầu tiên. Con số là giá trị mới của thanh, không phải phần cộng thêm; thông số không đổi thì bỏ ra.
Chỉ trả về một khối JSON thuần: "schema": "${SCHEMA}", "note" và các nhóm cần đổi. Nếu đã đạt thì chỉ trả schema và note, trong note nói là đã đạt. Nếu cần hỏi tôi thì hỏi trong note.
`;

/* ---------- what came back ---------- */
const short = v => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? ''; return s.length > 40 ? s.slice(0, 40) + '…' : s; };
/** Why a text is no JSON, as far as it can be told. */
function fault(text) {
  let open = [], inside = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (inside) { if (c === '\\') i++; else if (c === '"') inside = false; } else if (c === '"') inside = true; else if (c === '{' || c === '[') open.push(c); else if (c === '}' || c === ']') open.pop(); }
  const bare = text.replace(/"(\\.|[^"\\])*"/g, '""'); // without what stands in quotes
  return /[“”]/.test(bare) ? 'có dấu ngoặc kép cong “ ”, cần dấu thẳng "' : /\/\/|\/\*/.test(bare) ? 'có ghi chú // trong JSON' : /,\s*[}\]]/.test(bare) ? 'thừa dấu phẩy trước dấu đóng ngoặc' : inside ? 'thiếu dấu " đóng' : open.length ? 'thiếu dấu đóng ngoặc ở cuối, có thể đã chép thiếu' : 'có thể thiếu dấu phẩy hoặc dấu hai chấm';
}
/**
 * Reads an advice against the colours of a layer. { fatal } when nothing of it can be used; otherwise
 * { changes: [{ dial, from, to }], errors: [text], rounded: [text], note }: what would change, and what is left out and why.
 */
export function readAdvice(text, color = {}) {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (!text.trim()) return { fatal: 'Chưa có gì để kiểm tra. Dán JSON mà ChatGPT hoặc Claude trả về vào ô trên.' };
  if (from < 0) return { fatal: 'Không thấy JSON trong phần đã dán. JSON phải bắt đầu bằng dấu {.' };
  let said;
  const body = text.slice(from, to > from ? to + 1 : undefined);
  try { said = JSON.parse(body); } catch { return { fatal: `JSON sai cú pháp: ${fault(body)}. Hãy chép lại cả khối, hoặc nhờ AI gửi lại JSON.` }; }
  if (said.schema !== undefined && said.schema !== SCHEMA) return { fatal: `JSON này theo mẫu “${short(said.schema)}”, app cần “${SCHEMA}”. Hãy gửi lại prompt của app.` };
  const errors = [], rounded = [], changes = [], groups = new Set(DIALS.map(d => d.path.split('.')[0]));
  const walk = (at, value) => {
    const dial = BY.get(at);
    if (!dial) {
      if ([...BY.keys()].some(p => p.startsWith(at + '.'))) return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).forEach(([k, v]) => walk(`${at}.${k}`, v)) : errors.push(`${at}: phải là một nhóm trong dấu { }, đang là ${short(value)}.`);
      const leaf = at.split('.').at(-1), like = DIALS.find(d => d.path.endsWith('.' + leaf));
      return errors.push(`${short(at)}: app không có ${groups.has(at.split('.')[0]) ? 'thông số' : 'nhóm'} này${like ? `. Có phải ${like.path}?` : '.'}`);
    }
    const name = `${at} (${dial.name})`;
    if (typeof value !== 'number') return errors.push(`${name}: phải là số, đang là ${typeof value === 'string' ? `chuỗi "${short(value)}"` : short(value)}.`);
    if (!(value >= dial.min && value <= dial.max)) return errors.push(`${name}: ${num(value)} vượt giới hạn, chỉ nhận từ ${num(dial.min)} đến ${num(dial.max)}.`);
    if (at.startsWith('delog.') && !logged(color)) return errors.push(`${name}: chỉ dùng được khi Delog đang bật.`);
    const fits = +(Math.round(value / dial.step) * dial.step).toFixed(4) || 0, old = dial.of(color);
    if (Math.abs(fits - value) > 1e-6) rounded.push(`${name}: ${value} làm tròn thành ${num(fits)} theo bước của thanh.`);
    if (Math.abs(fits - old) > 1e-6) changes.push({ dial, from: old, to: fits });
  };
  for (const [k, v] of Object.entries(said)) if (k === 'note') { if (typeof v !== 'string') errors.push('note: phải là chữ.'); } else if (k !== 'schema') walk(k, v);
  for (const w of TONED) { // the puck stays on its wheel
    const at = f => { const path = `wheels.${w}.${f}`; return changes.find(c => c.dial.path === path)?.to ?? BY.get(path).of(color); }, far = Math.hypot(at('x'), at('y'));
    const mine = c => c.dial.path === `wheels.${w}.x` || c.dial.path === `wheels.${w}.y`;
    if (far > 100.5 && changes.some(mine)) { errors.push(`wheels.${w}: x = ${at('x')} và y = ${at('y')} nằm ngoài vòng tròn, √(x² + y²) tối đa là 100.`); for (let i = changes.length; i--;) if (mine(changes[i])) changes.splice(i, 1); }
  }
  return { changes, errors, rounded, note: typeof said.note === 'string' ? said.note.trim().slice(0, 600) : '' };
}
/** Turns the dials of a layer. Only those: its table, curves, mask and everything else stay. */
export const wearAdvice = (color, changes) => { for (const { dial, to } of changes) dial.put(color, to); };
export const shownNumber = num;

/** What works on the picture besides the dials of this layer, in words: it stays as it is. */
export function besides(color, all) {
  const out = [], rest = all.filter(c => c !== color && changes(c)), masks = rest.filter(c => c.window).length, parts = rest.filter(c => !c.window && (c.part || c.ground)).length, keys = rest.filter(c => !c.window && !c.part && c.key).length, whole = rest.filter(c => !limited(c) && !c.ground).length;
  if (color.lut) out.push(`LUT “${color.lut}” mạnh ${color.strength ?? 100}% trong lớp này, chạy sau basic và hsl`);
  if (Object.values(color.curve || {}).some(Boolean) || color.pro?.curves) out.push('đường cong màu do tôi kéo');
  if (masks) out.push(`${masks} mask chỉnh riêng một vùng`); if (parts) out.push(`${parts} lớp tách người hoặc nền`); if (keys) out.push(`${keys} lớp chỉnh theo màu đã hút`); if (whole) out.push(`${whole} lớp chỉnh màu khác cho cả hình`);
  return out;
}
