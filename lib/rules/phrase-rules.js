/* Shared offline language rules. A word is one whitespace-delimited token in
 * both languages, including Vietnamese syllables. Limits are never relaxed. */
(function (factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports &&
      (typeof document === 'undefined' || /(?:^|[\\/])phrase-rules\.js$/u.test(module.filename || ''))) module.exports = api;
  else (typeof window !== 'undefined' ? window : globalThis).AutoSubPhraseRules = api;
})(function () {
  'use strict';
  var MAX_WORDS = 5, MAX_EMPHASIS = 3;
  function tokens(text) { return String(text || '').match(/\S+/gu) || []; }
  function normalizeWords(words, cache) {
    var memo = cache || new Map(), used = new Set(words.map(function (w) { return w.uid; }));
    return words.flatMap(function (word) {
      if (memo.has(word)) return memo.get(word);
      var parts = tokens(word.text);
      if (parts.length <= 1) { memo.set(word, parts.length ? [word] : []); return memo.get(word); }
      var step = Math.max(0, word.end - word.start) / parts.length;
      var expanded = parts.map(function (text, i) {
        var atom = Object.assign({}, word, { text: text, start: word.start + i * step, end: word.start + (i + 1) * step });
        if (i) {
          delete atom.breakBefore;
          if (word.uid) {
            atom.uid = word.uid + '~' + i;
            while (used.has(atom.uid)) atom.uid += '~';
            used.add(atom.uid);
          }
        }
        if (i < parts.length - 1) delete atom.captionEnd;
        return atom;
      });
      memo.set(word, expanded);
      return expanded;
    });
  }
  function norm(text) { return String(text).normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, ''); }
  function set(text) { return new Set(text.split(/\s+/u)); }
  var STOP = {
    vi: set('à ạ ơi nhé nha nhỉ hả ừ ờ thì là mà của và với các những một cái con chiếc này kia đó ấy cho để khi nếu nhưng hay hoặc rồi cũng đã đang sẽ được bị có không chưa chẳng rất lắm quá mấy nữa vẫn còn ra vào lên xuống ở tại trong ngoài trên dưới về từ đến tới như vì nên thế vậy đây đấy gì nào ai bạn mình tôi tớ anh chị em nó họ chúng ta mọi người cứ lại đi luôn chỉ mỗi hơn nhất cùng theo bởi do rằng cũng đều nhé vâng dạ'),
    en: set("a an the and or but if then so to of in on at by for with from as is am are was were be been being it its this that these those i you he she we they me him her us them my your our their do does did not no never just very really can could will would should have has had what which who when where how there here up out about into than too also only all some any it's i'm you're we're they're that's don't doesn't didn't isn't aren't wasn't weren't can't cannot won't wouldn't shouldn't couldn't well yeah yes okay ok actually basically like kind sort quite perhaps maybe")
  };
  function isStop(word, lang) {
    var n = norm(typeof word === 'string' ? word : word.text);
    return !n || STOP.en.has(n) || (lang !== 'en' && STOP.vi.has(n));
  }
  function clause(text) { return /[.!?…,;:]["'”’)\]]*$/u.test(text); }
  var LEXICON = { vi: new Map(), en: new Map() };
  function add(lang, score, text) {
    text.split('|').forEach(function (phrase) { LEXICON[lang].set(norm(phrase.trim()), score); });
  }
  // Complete lexical units, not arbitrary adjacent non-stopwords. Higher scores
  // are ideas/actions with editorial weight; ordinary nouns have lower priority.
  add('vi', 2.5, 'tự tin|tự ti|rụt rè|lo lắng|sợ hãi|áp lực|cô đơn|hạnh phúc|đau khổ|tổn thương|thất vọng|hy vọng|lãng phí|tiết kiệm|thất bại|thành công|cơ hội|mục tiêu|giá trị|quan trọng|khác biệt|thay đổi|cải thiện|phát triển|tiến bộ|nỗ lực|kiên trì|quyết tâm|tập trung|kỷ luật|trách nhiệm|quyết định|lựa chọn|giải pháp|vấn đề|sai lầm|sự thật|hiệu quả|sáng tạo|chủ động|dũng cảm|tự do|độc lập|hối hận|bỏ cuộc|vượt qua|đánh đổi|chấp nhận|yêu thương|tôn trọng|biết ơn|tử tế|chân thành|trung thực|thẳng thắn|bình tĩnh|an toàn|nguy hiểm|bất ngờ|đặc biệt|tuyệt vời|mạnh mẽ|yếu đuối|dễ dàng|khó khăn|cần thiết|ưu tiên|lợi ích|tác hại|kết quả|bài học|kinh nghiệm|tư duy|niềm tin|nỗi sợ|động lực|cảm xúc|sức khỏe|chất lượng|năng suất|thu nhập|doanh thu|lợi nhuận|chi phí|miễn phí|bền vững|đột phá|thực tế|ý nghĩa|chủ đích|khó hiểu|hiểu lầm|hiểu rõ|ghi nhớ');
  add('vi', 1.4, 'đám đông|đông người|thu mình|co mình|thời gian|cuộc sống|công việc|dự án|sản phẩm|khách hàng|gia đình|bạn bè|bản thân|con người|mối quan hệ|cộng đồng|xã hội|kiến thức|kỹ năng|khả năng|thói quen|hành động|kế hoạch|tương lai|quá khứ|hiện tại|bắt đầu|kết thúc|hoàn thành|tiếp tục|học hỏi|học tập|làm việc|giao tiếp|kết nối|chia sẻ|giúp đỡ|lắng nghe|thấu hiểu|tìm hiểu|nhận ra|từ nhỏ|trẻ em|người lớn|nội dung|video|phụ đề|bản dịch|tiếng Anh|tiếng Việt|công nghệ|trí tuệ|nhân tạo|nhân vật|máy tính|điện thoại|hình ảnh|âm thanh|ánh sáng|màu sắc|chuyển động|bố cục|thiết kế|thông điệp|câu chuyện|khoảnh khắc|khoảng thời gian|một mình|đúng rồi|chính xác');
  add('en', 2.5, 'waste time|save time|give up|burn out|stand out|take action|take control|make progress|make a difference|change your life|self confidence|self esteem|mental health|peace of mind|step by step|on purpose|real value|hard work|critical thinking|growth mindset|long term|short term|high quality|low cost');
  add('en', 2.0, 'confidence|confident|insecure|shy|anxiety|anxious|fear|afraid|pressure|lonely|happiness|happy|pain|hurt|hope|waste|save|failure|fail|success|succeed|opportunity|goal|value|important|difference|change|improve|growth|progress|effort|discipline|responsibility|decision|choice|solution|problem|mistake|truth|effective|creative|creativity|courage|freedom|independent|regret|quit|accept|love|respect|grateful|honest|calm|safe|danger|surprise|special|amazing|strong|weak|easy|difficult|necessary|priority|benefit|harm|result|lesson|experience|mindset|belief|motivation|emotion|health|quality|productivity|income|revenue|profit|cost|free|sustainable|breakthrough|meaningful|purpose|understand|learn');
  add('en', 1.4, 'time management|comfort zone|body language|social media|artificial intelligence|machine learning|customer service|personal growth|public speaking|self doubt|social anxiety|life|work|project|product|customer|family|friend|relationship|community|knowledge|skill|ability|habit|action|plan|future|past|present|start|finish|complete|continue|connect|share|help|listen|content|video|caption|translation|technology|computer|phone|image|sound|light|color|design|message|story|moment');
  add('vi', 0, 'từ nhỏ|đúng rồi|có thể|một khoảng|tới chỗ');
  // These syllables alone are often fragments of a Vietnamese compound.
  var FRAGMENT = set('tự thời gian lãng phí dự án khả năng kỹ kiên trì quyết tâm cảm xúc thất bại thành công hiệu quả trách nhiệm cơ hội mục tiêu giá trị xã hội gia đình cộng đồng ngôn ngữ nhân tạo thông minh khoảnh khắc khoảng chỗ bối rối');
  var NEGATIVE = set('không chưa chẳng đừng chớ not no never cannot can\'t don\'t doesn\'t didn\'t won\'t isn\'t aren\'t');
  var CONTRAST = set('nhưng mà thay but instead however rather');
  var NEGATION_BRIDGE = set('hề thể còn thực sự hẳn quá mấy đủ very really quite ever longer at all');
  var ADJECTIVE = set('important meaningful clear real hard smart major serious wrong right good bad great strong high low safe new effective difficult easy');
  var NOUN = set('decision goal result work choice problem mistake opportunity change lesson progress risk cost value solution impact');
  var NUMBER_UNIT = set('ngày tuần tháng năm giờ phút giây lần phần trăm triệu tỷ nghìn ngàn đồng đô la % $ € days weeks months years hours minutes seconds times percent million billion thousand dollars euros');

  function units(words, lang) {
    lang = lang === 'en' ? 'en' : 'vi';
    var dictionary = LEXICON[lang], ns = words.map(function (w) { return norm(w.text); }), out = [];
    function connected(first, last) {
      for (var k = first; k < last; k++) {
        if (clause(words[k].text) || words[k + 1].breakBefore || words[k + 1].start - words[k].end > 0.3) return false;
      }
      return true;
    }
    for (var i = 0; i < words.length; i++) {
      var found = null;
      for (var size = MAX_EMPHASIS; size >= 1; size--) {
        if (i + size > words.length || !connected(i, i + size - 1)) continue;
        var key = ns.slice(i, i + size).join(' '), score = dictionary.get(key);
        if (score !== undefined) { found = { first: i, last: i + size - 1, score: score, key: key, lexical: true }; break; }
      }
      if (/^\p{N}+[\p{N}.,%$€]*$/u.test(ns[i])) {
        var last = i;
        while (last + 1 < words.length && last - i < 2 && NUMBER_UNIT.has(ns[last + 1]) && connected(i, last + 1)) last++;
        found = { first: i, last: last, score: 2.6, key: ns.slice(i, last + 1).join(' '), lexical: true };
      }
      if (!found && !isStop(words[i], lang) && !FRAGMENT.has(ns[i]) && /\p{L}/u.test(ns[i])) {
        found = { first: i, last: i, score: lang === 'en' ? 0.95 : 0.65, key: ns[i], lexical: false };
      }
      if (!found) continue;
      if (lang === 'en' && found.last === i && ADJECTIVE.has(ns[i]) && NOUN.has(ns[i + 1]) && connected(i, i + 1)) {
        found.last++; found.score = 2.7; found.key = ns.slice(i, i + 2).join(' '); found.lexical = true;
      }
      // Keep negation with its predicate: "không tự tin", "not important".
      var first = found.first;
      var negative = first - 1;
      while (negative >= Math.max(0, first - 3) && NEGATION_BRIDGE.has(ns[negative])) negative--;
      if (negative >= 0 && NEGATIVE.has(ns[negative]) && connected(negative, found.last)) {
        found.first = negative;
        found.key = ns.slice(found.first, found.last + 1).join(' ');
        // Longer negated predicates are protected for wrapping but left plain;
        // dropping the negation would reverse the intended emphasis.
        found.score = found.last - found.first < MAX_EMPHASIS ? found.score + 0.6 : 0;
      }
      out.push(found);
      i = found.last;
    }
    return out;
  }

  // Dynamic programming chooses a natural boundary *inside* the hard five-token
  // limit. It balances the last line and protects known compounds/negation.
  function split(words, opts) {
    var o = opts || {}, max = Math.min(MAX_WORDS, Math.max(1, Math.floor(o.maxWords || MAX_WORDS)));
    var lang = o.lang || 'vi', result = [], section = [];
    function flush() {
      if (!section.length) return;
      var n = section.length, protectedCuts = new Set();
      units(section, lang).forEach(function (u) { for (var k = u.first + 1; k <= u.last; k++) protectedCuts.add(k); });
      var costs = new Array(n + 1).fill(Infinity), next = new Array(n);
      costs[n] = 0;
      for (var start = n - 1; start >= 0; start--) {
        for (var end = start + 1; end <= Math.min(n, start + max); end++) {
          var len = end - start, chars = section.slice(start, end).map(function (w) { return w.text; }).join(' ').length;
          var cost = 1.8 + (len === 1 && n > 1 ? 3 : 0) + Math.pow(max - len, 2) * 0.05;
          if (Number.isFinite(o.maxChars)) cost += Math.max(0, chars - o.maxChars) * 0.15;
          if (end < n) {
            if (protectedCuts.has(end)) cost += 8;
            if (isStop(section[end - 1], lang)) cost += 1.3;
            if (isStop(section[end], lang)) cost -= 0.3;
            if (CONTRAST.has(norm(section[end].text))) cost -= 0.6;
          }
          if (cost + costs[end] < costs[start]) { costs[start] = cost + costs[end]; next[start] = end; }
        }
      }
      for (var i = 0; i < n; i = next[i]) result.push(section.slice(i, next[i]));
      section = [];
    }
    words.forEach(function (w) {
      var prev = section[section.length - 1];
      if (prev && ((o.respectBreaks && w.breakBefore) || w.start - prev.end > (o.gapSplit ?? 0.3))) flush();
      section.push(w);
      if (o.splitPunctuation !== false && clause(w.text)) flush();
    });
    flush();
    return result;
  }

  return { MAX_WORDS: MAX_WORDS, MAX_EMPHASIS: MAX_EMPHASIS, tokens: tokens, normalizeWords: normalizeWords, norm: norm,
    isStop: isStop, units: units, split: split, clause: clause, contrast: CONTRAST };
});
