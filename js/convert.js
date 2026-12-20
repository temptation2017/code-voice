// 把源代码按行转换成“屏幕阅读器念出来的样子”。浏览器和 Node 共用，零依赖。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CodeVoice = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LANGS = {
    python: { lineComments: ['#'], block: false, triple: true, backtick: false, prefix: true },
    javascript: { lineComments: ['//'], block: true, triple: false, backtick: true, prefix: false },
    java: { lineComments: ['//'], block: true, triple: true, backtick: false, prefix: false },
    c: { lineComments: ['//'], block: true, triple: false, backtick: false, prefix: false }
  };

  // 多字符符号优先匹配
  var MULTI = {
    '===': ['全等', 'triple equals'], '!==': ['不全等', 'not triple equal'],
    '==': ['双等号', 'double equals'], '!=': ['不等于', 'not equal'],
    '<=': ['小于等于', 'less than or equal'], '>=': ['大于等于', 'greater than or equal'],
    '=>': ['箭头', 'arrow'], '->': ['箭头', 'arrow'], '<-': ['左箭头', 'left arrow'],
    '&&': ['逻辑与', 'and and'], '||': ['逻辑或', 'or or'],
    '++': ['加加', 'plus plus'], '--': ['减减', 'minus minus'],
    '**': ['双星号', 'star star'], '//': ['双斜杠', 'slash slash'],
    '<<': ['左移', 'left shift'], '>>': ['右移', 'right shift'],
    '+=': ['加等于', 'plus equals'], '-=': ['减等于', 'minus equals'],
    '*=': ['乘等于', 'star equals'], '/=': ['除等于', 'slash equals'],
    '%=': ['取余等于', 'percent equals'], ':=': ['冒号等号', 'colon equals'],
    '::': ['双冒号', 'colon colon'], '...': ['省略号', 'dot dot dot'],
    '?.': ['问号点', 'question dot'], '??': ['双问号', 'question question']
  };

  var SINGLE = {
    '(': ['左括号', 'left paren'], ')': ['右括号', 'right paren'],
    '[': ['左中括号', 'left bracket'], ']': ['右中括号', 'right bracket'],
    '{': ['左大括号', 'left brace'], '}': ['右大括号', 'right brace'],
    '=': ['等号', 'equals'], '+': ['加号', 'plus'], '-': ['减号', 'dash'],
    '*': ['星号', 'star'], '/': ['斜杠', 'slash'], '%': ['百分号', 'percent'],
    '<': ['小于号', 'less than'], '>': ['大于号', 'greater than'],
    '!': ['叹号', 'bang'], ':': ['冒号', 'colon'], ';': ['分号', 'semicolon'],
    ',': ['逗号', 'comma'], '.': ['点', 'dot'], '?': ['问号', 'question mark'],
    '&': ['和号', 'ampersand'], '|': ['竖线', 'pipe'], '^': ['脱字符', 'caret'],
    '~': ['波浪号', 'tilde'], '#': ['井号', 'hash'], '@': ['艾特', 'at'],
    '$': ['美元符', 'dollar'], '_': ['下划线', 'underscore'], '\\': ['反斜杠', 'backslash'],
    "'": ['单引号', 'single quote'], '"': ['双引号', 'quote']
  };
  SINGLE['`'] = ['反引号', 'backtick'];

  var QUOTE_NAME = { '"': ['双引号', 'quote'], "'": ['单引号', 'single quote'] };
  QUOTE_NAME['`'] = ['反引号', 'backtick'];

  function isWord(ch) {
    return /[\w\u0080-\uffff]/.test(ch);
  }

  function expandTabs(ws, tabWidth) {
    var col = 0;
    for (var i = 0; i < ws.length; i++) {
      if (ws[i] === '\t') col += tabWidth - (col % tabWidth);
      else col++;
    }
    return col;
  }

  // 猜测一级缩进的宽度：取各级缩进之间的最小正差值，不合理时按语言给默认值
  function guessIndentWidth(widths, lang) {
    var uniq = Array.from(new Set(widths.concat([0]))).sort(function (a, b) { return a - b; });
    var min = Infinity;
    for (var i = 1; i < uniq.length; i++) min = Math.min(min, uniq[i] - uniq[i - 1]);
    if (min >= 2 && min <= 8) return min;
    return lang === 'python' ? 4 : 2;
  }

  function speakWord(word, voice) {
    if (word.indexOf('_') < 0) return word;
    var us = voice === 'en' ? 'underscore' : '下划线';
    var bits = [];
    var buf = '';
    for (var i = 0; i < word.length; i++) {
      if (word[i] === '_') {
        if (buf) { bits.push(buf); buf = ''; }
        bits.push(us);
      } else buf += word[i];
    }
    if (buf) bits.push(buf);
    return bits.join(' ');
  }

  function Scanner(langKey) {
    this.langKey = LANGS[langKey] ? langKey : 'javascript';
    this.lang = LANGS[this.langKey];
    this.str = null;          // 未闭合的跨行字符串 { quote, len, raw }
    this.blockComment = false;
    this.interp = [];         // 模板字符串插值的大括号深度栈
  }

  Scanner.prototype.inContinuation = function () {
    return this.blockComment || !!this.str;
  };

  // 扫描一行，返回片段。字符串、注释里的符号保持原样。
  Scanner.prototype.scanLine = function (line, voice) {
    var lang = this.lang;
    var segs = [];
    var self = this;
    var i = 0;
    var n = line.length;
    var vi = voice === 'en' ? 1 : 0;
    function push(type, text, spoken) { segs.push({ type: type, text: text, spoken: spoken }); }

    // 读取字符串内容，直到闭合、插值开始或行尾
    function readString() {
      var st = self.str;
      var start = i;
      function flush(end) {
        var c = line.slice(start, end);
        if (c) push('string', c, c);
      }
      while (i < n) {
        if (st.quote === '`' && line[i] === '$' && line[i + 1] === '{') {
          flush(i);
          push('interp', '$' + '{', vi ? 'dollar left brace' : '美元符 左大括号');
          i += 2;
          self.interp.push({ str: st, depth: 0 });
          self.str = null;
          return 'expr';
        }
        if (!st.raw && line[i] === '\\') { i += 2; continue; }
        var q = st.quote.repeat(st.len);
        if (line.substr(i, st.len) === q) {
          flush(i);
          var name = QUOTE_NAME[st.quote][vi];
          push('quote', q, st.len === 3 ? (vi ? 'triple ' + name : '三个' + name) : name);
          i += st.len;
          self.str = null;
          return 'closed';
        }
        i++;
      }
      i = n;
      flush(n);
      if (st.len === 1 && st.quote !== '`') self.str = null; // 普通引号不跨行
      return 'eol';
    }

    var startedInside = this.inContinuation();

    if (this.blockComment) {
      var end = line.indexOf('*/');
      if (end < 0) {
        if (line.trim()) push('comment', line, line.trim());
        return { segs: segs, continued: true };
      }
      if (line.slice(0, end).trim()) push('comment', line.slice(0, end), line.slice(0, end).trim());
      push('comment-mark', '*/', '');
      this.blockComment = false;
      i = end + 2;
    } else if (this.str) {
      var r0 = readString();
      if (r0 === 'eol') return { segs: segs, continued: true };
    }

    while (i < n) {
      var ch = line[i];

      if (/\s/.test(ch)) {
        var ws = i;
        while (i < n && /\s/.test(line[i])) i++;
        push('space', line.slice(ws, i), '');
        continue;
      }

      var lc = lang.lineComments.find(function (m) { return line.substr(i, m.length) === m; });
      if (lc) {
        push('comment-mark', lc, vi ? 'comment' : '注释');
        var rest = line.slice(i + lc.length);
        if (rest.trim()) push('comment', rest, rest.trim());
        break;
      }
      if (lang.block && line.substr(i, 2) === '/*') {
        var close = line.indexOf('*/', i + 2);
        push('comment-mark', '/*', vi ? 'comment' : '注释');
        if (close < 0) {
          var body = line.slice(i + 2);
          if (body.trim()) push('comment', body, body.trim());
          this.blockComment = true;
          break;
        }
        var inner = line.slice(i + 2, close);
        if (inner.trim()) push('comment', inner, inner.trim());
        push('comment-mark', '*/', '');
        i = close + 2;
        continue;
      }

      // 字符串前缀，如 Python 的 f"..."、rb'...'
      var prefixLen = 0;
      if (lang.prefix && /[rRuUbBfF]/.test(ch) && (i === 0 || !isWord(line[i - 1]))) {
        var m = /^[rRuUbBfF]{1,2}(?=['"])/.exec(line.slice(i));
        if (m) prefixLen = m[0].length;
      }
      var qch = line[i + prefixLen];
      var isQuote = qch === '"' || qch === "'" || (qch === '`' && lang.backtick);
      if (isQuote && (prefixLen > 0 || qch === '"' || qch === "'" || qch === '`')) {
        if (prefixLen) push('word', line.slice(i, i + prefixLen), line.slice(i, i + prefixLen));
        i += prefixLen;
        var len = lang.triple && line.substr(i, 3) === qch.repeat(3) ? 3 : 1;
        var raw = prefixLen > 0 && /r/i.test(line.slice(i - prefixLen, i));
        var qn = QUOTE_NAME[qch][vi];
        push('quote', qch.repeat(len), len === 3 ? (vi ? 'triple ' + qn : '三个' + qn) : qn);
        i += len;
        this.str = { quote: qch, len: len, raw: raw };
        if (readString() === 'eol') break;
        continue;
      }

      // 模板字符串插值结束
      if (ch === '}' && this.interp.length && this.interp[this.interp.length - 1].depth === 0) {
        push('interp', '}', vi ? 'right brace' : '右大括号');
        this.str = this.interp.pop().str;
        i++;
        if (readString() === 'eol') break;
        continue;
      }
      if (ch === '{') {
        if (this.interp.length) this.interp[this.interp.length - 1].depth++;
        push('symbol', ch, SINGLE[ch][vi]);
        i++;
        continue;
      }
      if (ch === '}') {
        if (this.interp.length && this.interp[this.interp.length - 1].depth > 0) this.interp[this.interp.length - 1].depth--;
        push('symbol', ch, SINGLE[ch][vi]);
        i++;
        continue;
      }

      if (isWord(ch)) {
        var w = i;
        while (i < n && isWord(line[i])) i++;
        var word = line.slice(w, i);
        push('word', word, speakWord(word, voice));
        continue;
      }

      var three = line.substr(i, 3);
      var two = line.substr(i, 2);
      var sym = MULTI[three] ? three : MULTI[two] ? two : ch;
      var names = MULTI[sym] || SINGLE[sym];
      push('symbol', sym, names ? names[vi] : sym);
      i += sym.length;
    }
    return { segs: segs, continued: startedInside };
  };

  function codeOf(segs) {
    return segs.filter(function (s) {
      return s.type === 'symbol' || s.type === 'interp' || s.type === 'word' || s.type === 'space';
    }).map(function (s) { return s.text; }).join('');
  }

  function detectStructure(langKey, lines, infos) {
    var outline = [];
    function add(idx, kind, label) {
      infos[idx].tags.push({ kind: kind, label: label || '' });
      outline.push({ line: idx + 1, kind: kind, label: label || '' });
    }
    var i, m;

    if (langKey === 'python') {
      var stack = []; // 每个未结束块的头部缩进
      for (i = 0; i < lines.length; i++) {
        var info = infos[i];
        if (info.blank || info.continued) continue;
        var ended = 0;
        while (stack.length && info.cols <= stack[stack.length - 1]) { stack.pop(); ended++; }
        for (var e = 0; e < ended; e++) add(i, 'block-end');
        if ((m = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(lines[i]))) add(i, 'function', m[1]);
        else if ((m = /^\s*class\s+([A-Za-z_]\w*)/.exec(lines[i]))) add(i, 'class', m[1]);
        if (/:\s*$/.test(info.codeText) && /^\s*(?:async\s+)?(?:if|elif|else|for|while|with|try|except|finally|def|class|match|case)\b/.test(info.codeText)) {
          add(i, 'block-start');
          stack.push(info.cols);
        }
      }
      return outline;
    }

    for (i = 0; i < lines.length; i++) {
      var inf = infos[i];
      if (inf.blank) continue;
      var code = inf.codeText;
      var opens = 0, closes = 0;
      inf.segs.forEach(function (s) {
        if (s.type === 'symbol' && s.text === '{') opens++;
        if (s.type === 'symbol' && s.text === '}') closes++;
      });
      if (!inf.continued) {
        if ((m = /\b(?:class|interface|enum|struct|record)\s+([A-Za-z_]\w*)/.exec(code))) add(i, 'class', m[1]);
        else if ((m = /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(code))) add(i, 'function', m[1]);
        else if ((m = /\b([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(code))) add(i, 'function', m[1]);
        else if (opens > 0 && /\)\s*(?:const\s*)?(?:throws\s+[\w\s,.<>]+)?\{\s*$/.test(code) &&
                 !/^\s*(?:\}\s*)?(?:else\s+)?(?:if|for|while|switch|catch|do|synchronized|try)\b/.test(code)) {
          var head = code.slice(0, code.lastIndexOf('('));
          var nm = /([A-Za-z_~][\w$]*)\s*$/.exec(head);
          if (nm && !/^(?:if|for|while|switch|catch|return|sizeof)$/.test(nm[1])) add(i, 'function', nm[1]);
        }
      }
      if (opens > 0) add(i, 'block-start');
      if (closes > 0 && opens === 0) add(i, 'block-end');
    }
    return outline;
  }

  var TAG_TEXT = {
    zh: { 'function': '函数', 'class': '类', 'block-start': '块开始', 'block-end': '块结束' },
    en: { 'function': 'function', 'class': 'class', 'block-start': 'block start', 'block-end': 'block end' }
  };

  function convert(source, options) {
    var opt = Object.assign({
      language: 'python', voice: 'zh', indentMode: 'level', lineNumbers: false,
      indentWidth: 'auto', tabWidth: 4, structure: true, mergeBlanks: true
    }, options || {});
    var langKey = LANGS[opt.language] ? opt.language : 'javascript';
    var voice = opt.voice === 'en' ? 'en' : 'zh';
    var sep = voice === 'en' ? ', ' : '，';
    var src = String(source == null ? '' : source).replace(/\r\n?/g, '\n');
    if (src.endsWith('\n')) src = src.slice(0, -1);
    var lines = src === '' ? [] : src.split('\n');

    var scanner = new Scanner(langKey);
    var infos = [];
    lines.forEach(function (line) {
      var lead = /^[ \t]*/.exec(line)[0];
      var res = scanner.scanLine(line, voice);
      infos.push({
        continued: res.continued,
        blank: line.trim() === '' && !res.continued,
        cols: expandTabs(lead, opt.tabWidth),
        segs: res.segs,
        codeText: codeOf(res.segs),
        tags: []
      });
    });

    var indentWidth = opt.indentWidth === 'auto' || !opt.indentWidth
      ? guessIndentWidth(infos.filter(function (f) { return !f.blank && !f.continued; }).map(function (f) { return f.cols; }), langKey)
      : Number(opt.indentWidth);

    infos.forEach(function (f) {
      f.level = f.continued ? 0 : Math.floor(f.cols / indentWidth);
    });

    var outline = detectStructure(langKey, lines, infos);
    var tt = TAG_TEXT[voice];

    function speakLine(inf, idx) {
      var parts = [];
      if (opt.lineNumbers) parts.push(voice === 'en' ? 'line ' + (idx + 1) : '第 ' + (idx + 1) + ' 行');
      if (inf.blank) {
        parts.push(voice === 'en' ? 'blank' : '空行');
        return parts.join(sep);
      }
      var head = [];
      if (!inf.continued && inf.cols > 0) {
        var colsText = function (c) { return voice === 'en' ? c + (c === 1 ? ' space' : ' spaces') : c + ' 个空格'; };
        if (opt.indentMode === 'level') {
          if (inf.level > 0) head.push(voice === 'en' ? 'indent ' + inf.level : '缩进 ' + inf.level + ' 级');
          var rem = inf.cols - inf.level * indentWidth;
          if (rem > 0) head.push(colsText(rem));
        } else if (opt.indentMode === 'spaces') {
          head.push(colsText(inf.cols));
        }
      }
      if (opt.structure) {
        inf.tags.forEach(function (t) {
          head.push(t.label ? tt[t.kind] + ' ' + t.label : tt[t.kind]);
        });
      }
      var body = [];
      inf.segs.forEach(function (s) {
        if (s.type !== 'space' && s.spoken) body.push(s.spoken);
      });
      var text = body.join(' ').replace(/\s+/g, ' ').trim();
      if (head.length) parts.push(head.join(sep));
      var joined = parts.join(sep);
      if (!text) return joined;
      return joined ? joined + (voice === 'en' ? ': ' : '：') + text : text;
    }

    var out = [];
    var k = 0;
    while (k < lines.length) {
      var info = infos[k];
      var row;
      if (info.blank && opt.mergeBlanks) {
        var e2 = k;
        while (e2 + 1 < lines.length && infos[e2 + 1].blank) e2++;
        var cnt = e2 - k + 1;
        var msg = cnt === 1 ? (voice === 'en' ? 'blank' : '空行')
          : (voice === 'en' ? cnt + ' blank lines' : cnt + ' 个空行');
        if (opt.lineNumbers) msg = (voice === 'en' ? 'line ' + (k + 1) : '第 ' + (k + 1) + ' 行') + sep + msg;
        out.push(makeRow(k, msg));
        for (var q = k + 1; q <= e2; q++) {
          var r2 = makeRow(q, '');
          r2.mergedInto = k + 1;
          out.push(r2);
        }
        k = e2 + 1;
        continue;
      }
      row = makeRow(k, speakLine(info, k));
      out.push(row);
      k++;
    }

    function makeRow(idx, spoken) {
      var inf = infos[idx];
      return {
        line: idx + 1, source: lines[idx], spoken: spoken, level: inf.level, indent: inf.cols,
        blank: inf.blank, continued: inf.continued, mergedInto: 0, tags: inf.tags, segments: inf.segs
      };
    }

    var plain = out.filter(function (r) { return !r.mergedInto; }).map(function (r) { return r.spoken; }).join('\n');
    return { lines: out, text: plain, outline: outline, indentWidth: indentWidth, language: langKey };
  }

  return { convert: convert, languages: Object.keys(LANGS) };
});
