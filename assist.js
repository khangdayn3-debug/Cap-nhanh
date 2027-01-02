// The tab that asks an AI for colours by way of the user: pictures and words go out through the clipboard, JSON comes back the same way. Nothing here goes online.
import { limited, logged } from './color.js';
import { promptText, readAdvice, wearAdvice, stateOf, besides, shownNumber, STATES } from './advice.js';

const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const MOST = 4; // pictures a chat is asked to look at
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/**
 * `color()`, `set(fn)`, `done()`: those of the panel; `where()`: the name of the layer being adjusted; `time()`; `at(t)`: the colours that work at t; `source(t)`: what is filmed there, see stateOf(), or null;
 * `frame()`: the picture on show with its adjustments and its moment, { t, url }, or null; `copy({ text } or { pictures })`, `save(pictures)`; `undo()`; `id()`: of the project.
 */
export function makeAssist(root, { color, set, done, where, time, at, source, frame, copy, save, undo, id }) {
  const $ = s => root.querySelector(s), wish = $('#ai-wish'), answer = $('#ai-json'), out = $('#ai-out');
  let frames = [], owner = null, told = '', worn = null, read = false; // told: the state the user chose; worn: the colours an advice has just made; read: what was pasted has been checked
  wish.value = localStorage.getItem('ai-wish') || ''; // iOS may end the app while the chat is in front
  wish.oninput = () => { try { localStorage.setItem('ai-wish', wish.value); } catch { /* only for comfort */ } };
  const print = t => JSON.stringify(at(t)), old = f => f.look !== print(f.t), tell = (text, bad) => { $('#ai-note').textContent = text; $('#ai-note').classList.toggle('error', !!bad); $('#ai-note').hidden = !text; };
  /** What keeps the adjustments of a place from being touched. */
  const barred = () => limited(color()) ? 'Lớp đang chỉnh là mask, tách người hoặc đang hút màu. Trợ lý chỉ chỉnh màu cả hình: bỏ chọn lớp này, hoặc bấm + Lớp để tạo lớp mới.' : '';
  const stateAt = t => { const s = source(t), own = s && stateOf(s, at(t)); return own && told ? { state: told, why: 'người dùng tự chọn' } : own; };

  async function busy(button, work) {
    button.disabled = true;
    try { await work(); } catch (e) { tell(e.message, true); } finally { button.disabled = false; show(); }
  }
  $('#ai-take').onclick = e => busy(e.currentTarget, async () => {
    const mine = id();
    if (!source(time())) return tell('Chỗ này của timeline không có hình. Kéo tới một cảnh rồi lấy lại.', true);
    tell('Đang lấy khung hình…');
    const shot = await frame();
    if (id() !== mine) return;
    if (!shot) return tell('Chưa lấy được khung hình. Chờ hình hiện ra rồi thử lại.', true);
    const { t, url } = shot;
    frames = [...frames.filter(f => Math.abs(f.t - t) > 0.05), { t, url, look: print(t) }].sort((a, b) => a.t - b.t);
    tell('');
  });
  $('#ai-delog').onclick = () => { set(c => { c.log = { ...c.log, mode: 'on' }; }); done(); tell('Đã bật Delog Rec.709. Chờ hình đổi màu rồi lấy khung hình.'); };
  $('#ai-state').onchange = e => { told = e.target.value; show(); };
  $('#ai-save').onclick = e => busy(e.currentTarget, async () => { await save(frames.map(f => f.url)); tell(`Đã lưu ${frames.length} ảnh vào Ảnh. Giờ bấm Chép prompt.`); });
  $('#ai-copy').onclick = e => busy(e.currentTarget, async () => { await copy({ pictures: frames.map(f => f.url) }); tell(`Đã chép ${frames.length} ảnh. Dán vào ô chat trước, rồi quay lại chép prompt. Nếu chỉ dán được một ảnh thì dùng Lưu ảnh.`); });
  $('#ai-prompt').onclick = e => busy(e.currentTarget, async () => {
    const no = barred() || (!frames.length ? 'Lấy ít nhất một khung hình trước.' : frames.some(old) ? 'Màu đã đổi sau khi lấy khung hình. Bấm × ở ảnh có dấu “cũ” rồi lấy lại, để ảnh khớp với thông số trong prompt.' : !wish.value.trim() ? 'Hãy tả màu bạn muốn ở ô đầu tiên.' : '');
    if (no) return tell(no, true);
    await copy({ text: promptText({ wish: wish.value, frames: frames.map(f => ({ time: clock(f.t), ...stateAt(f.t) })), color: color(), others: besides(color(), at(time())) }) });
    tell('Đã chép prompt. Mở ChatGPT hoặc Claude, gửi ảnh kèm prompt này, rồi chép JSON nhận được về đây.');
  });
  answer.oninput = () => { read = false; worn = null; result(); };
  const reveal = () => out.scrollIntoView({ block: 'nearest' });
  $('#ai-check').onclick = () => { answer.blur(); read = true; worn = null; result(); reveal(); };

  /** What the pasted advice would change, or what is wrong with it. */
  function result() {
    out.replaceChildren();
    if (worn) {
      const back = make('button', '', 'Hoàn tác');
      back.onclick = () => { worn = null; undo(); read = true; show(); };
      return out.append(make('p', 'good', `Đã áp dụng ${worn.count} thông số. Chỉnh tiếp bằng tay ở Điều chỉnh và Pro.`), back);
    }
    if (!read) return;
    const no = barred(), { fatal, changes = [], errors = [], rounded = [], note } = readAdvice(answer.value, color());
    if (no || fatal) return out.append(make('p', 'error', no || fatal));
    const list = (title, lines, className) => { if (!lines.length) return; const ul = make('ul', className); ul.append(...lines.map(l => make('li', '', l))); out.append(make('b', className, title), ul); };
    if (note) out.append(make('p', 'said', note));
    list(`${errors.length} mục không dùng được, sẽ bỏ qua:`, errors, 'error');
    list('Đã làm tròn:', rounded, '');
    if (!changes.length) return out.append(make('p', '', errors.length ? 'Không còn thông số nào để áp dụng.' : 'JSON hợp lệ, nhưng mọi thông số đã đúng như đang có.'));
    const table = make('div', 'turns'), go = make('button', 'primary', `Áp dụng ${changes.length} thông số${errors.length ? ' hợp lệ' : ''}`);
    for (const { dial, from, to } of changes) { const line = make('div'); line.append(make('span', '', (dial.path.startsWith('pro.') ? 'Pro: ' : '') + dial.name), make('output', '', `${shownNumber(from)} → ${shownNumber(to)}`)); table.append(line); }
    go.onclick = () => { set(c => wearAdvice(c, changes)); read = false; worn = { count: changes.length }; done(); worn.look = JSON.stringify(color()); show(); reveal(); };
    out.append(make('b', '', `Sẽ thay đổi ở: ${where()}`), table, go);
  }

  function show() {
    if (owner !== id()) { owner = id(); frames = []; told = ''; worn = null; read = false; answer.value = ''; tell(''); }
    if (worn?.look && worn.look !== JSON.stringify(color())) worn = null; // changed by hand since then: the last step is another one
    $('#ai-frames').replaceChildren(...frames.map(f => {
      const box = make('div', 'shot'), img = make('img'), off = make('button', '', '×');
      img.src = f.url; img.alt = `Khung hình lúc ${clock(f.t)}`; off.ariaLabel = `Bỏ khung hình lúc ${clock(f.t)}`;
      off.onclick = () => { frames = frames.filter(x => x !== f); show(); };
      box.append(img, make('small', '', clock(f.t) + (old(f) ? ' · cũ' : '')), off);
      return box;
    }));
    const now = stateAt(time()), some = frames.length > 0;
    $('#ai-take').textContent = some ? '+ Khung hình nữa' : 'Lấy khung hình này'; $('#ai-take').disabled = frames.length >= MOST;
    for (const k of ['#ai-save', '#ai-copy', '#ai-prompt']) $(k).disabled = !some;
    $('#ai-state').value = told;
    $('#ai-why').textContent = now ? `${STATES[now.state]}: ${now.why}.` : 'Chỗ này không có hình.';
    $('#ai-delog').hidden = now?.state !== 'log' || at(time()).some(logged) || !!barred();
    result();
  }
  return { show };
}
