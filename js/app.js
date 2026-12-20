// 页面交互：转换、并排显示、结构导航、语音朗读、复制与下载
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    source: $('source'), example: $('example'), language: $('language'), file: $('file'), clear: $('clear'),
    indentMode: $('indent-mode'), indentWidth: $('indent-width'), lineNumbers: $('line-numbers'),
    structure: $('structure'), mergeBlanks: $('merge-blanks'),
    play: $('play'), pause: $('pause'), stop: $('stop'), rate: $('rate'), rateOut: $('rate-out'), startLine: $('start-line'),
    speechNote: $('speech-note'), srcView: $('src-view'), outView: $('out-view'), indentInfo: $('indent-info'),
    copy: $('copy'), download: $('download'), status: $('status'), outline: $('outline')
  };

  var examples = window.CodeVoiceExamples || [];
  var result = null;
  var selected = 0; // 当前选中的行号（从 1 开始），0 表示无

  var synth = window.speechSynthesis;
  var speechOK = !!synth && typeof window.SpeechSynthesisUtterance === 'function';
  var player = { playing: false, paused: false, index: 0, queue: [], token: 0 };

  var TAG = { 'function': '函数', 'class': '类', 'block-start': '块开始', 'block-end': '块结束' };

  function voice() {
    var c = document.querySelector('input[name=voice]:checked');
    return c ? c.value : 'zh';
  }

  function options() {
    return {
      language: els.language.value,
      voice: voice(),
      indentMode: els.indentMode.value,
      indentWidth: els.indentWidth.value,
      lineNumbers: els.lineNumbers.checked,
      structure: els.structure.checked,
      mergeBlanks: els.mergeBlanks.checked
    };
  }

  function setStatus(msg) { els.status.textContent = msg; }

  // 原文：行首空白按缩进层级着色
  function renderSourceCell(row) {
    var span = document.createElement('span');
    span.className = 'code';
    var m = /^[ \t]*/.exec(row.source)[0];
    if (m && !row.continued) {
      var ind = document.createElement('span');
      ind.className = 'ind l' + Math.min(row.level, 6);
      ind.textContent = m;
      if (row.level > 0) ind.title = '缩进 ' + row.level + ' 级';
      span.appendChild(ind);
    } else if (m) {
      span.appendChild(document.createTextNode(m));
    }
    span.appendChild(document.createTextNode(row.source.slice(m.length) || (m ? '' : ' ')));
    return span;
  }

  function makeLine(row, side) {
    var li = document.createElement('li');
    li.dataset.line = row.line;
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    var ln = document.createElement('span');
    ln.className = 'ln';
    ln.textContent = row.line;
    ln.setAttribute('aria-hidden', 'true');
    li.appendChild(ln);
    if (side === 'src') {
      var lvl = document.createElement('span');
      lvl.className = 'lvl';
      lvl.textContent = row.continued || row.blank ? '' : String(row.level);
      lvl.title = '缩进层级';
      lvl.setAttribute('aria-hidden', 'true');
      li.appendChild(lvl);
      li.appendChild(renderSourceCell(row));
      li.setAttribute('aria-label', '第 ' + row.line + ' 行原文：' + (row.source.trim() || '空行'));
    } else {
      var sp = document.createElement('span');
      sp.className = 'code spoken';
      if (row.mergedInto) {
        var mg = document.createElement('span');
        mg.className = 'merged';
        mg.textContent = '（并入第 ' + row.mergedInto + ' 行的空行提示）';
        sp.appendChild(mg);
      } else {
        sp.textContent = row.spoken || ' ';
      }
      li.appendChild(sp);
      li.setAttribute('aria-label', '第 ' + row.line + ' 行朗读：' + (row.mergedInto ? '并入第 ' + row.mergedInto + ' 行' : row.spoken));
    }
    if (row.blank) li.classList.add('blank');
    return li;
  }

  function render() {
    result = window.CodeVoice.convert(els.source.value, options());
    els.srcView.textContent = '';
    els.outView.textContent = '';
    result.lines.forEach(function (row) {
      els.srcView.appendChild(makeLine(row, 'src'));
      els.outView.appendChild(makeLine(row, 'out'));
    });
    els.indentInfo.textContent = result.lines.length ? '（一级缩进按 ' + result.indentWidth + ' 列计）' : '';
    els.startLine.max = Math.max(1, result.lines.length);
    renderOutline();
    if (selected > result.lines.length) selected = 0;
    highlightSelected();
    if (!result.lines.length) setStatus('还没有代码。');
    else setStatus('共 ' + result.lines.length + ' 行。');
  }

  function renderOutline() {
    els.outline.textContent = '';
    if (!result.outline.length) {
      var li0 = document.createElement('li');
      li0.className = 'muted';
      li0.textContent = '没有识别到函数、类或块。';
      els.outline.appendChild(li0);
      return;
    }
    result.outline.forEach(function (o) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'k-' + o.kind;
      b.textContent = '第 ' + o.line + ' 行 · ' + TAG[o.kind] + (o.label ? ' ' + o.label : '');
      b.addEventListener('click', function () { select(o.line, true); });
      li.appendChild(b);
      els.outline.appendChild(li);
    });
  }

  function highlightSelected() {
    document.querySelectorAll('.lines li.selected').forEach(function (li) { li.classList.remove('selected'); });
    if (!selected) return;
    document.querySelectorAll('.lines li[data-line="' + selected + '"]').forEach(function (li) { li.classList.add('selected'); });
  }

  function select(line, scroll) {
    selected = line;
    highlightSelected();
    if (scroll) {
      [els.srcView, els.outView].forEach(function (view) {
        var li = view.querySelector('li[data-line="' + line + '"]');
        if (li) li.scrollIntoView({ block: 'nearest' });
      });
    }
  }

  function bindList(view) {
    view.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-line]');
      if (li) select(Number(li.dataset.line), false);
    });
    view.addEventListener('keydown', function (e) {
      var li = e.target.closest('li[data-line]');
      if (!li) return;
      var line = Number(li.dataset.line);
      var next = null;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(line, false); return; }
      if (e.key === 'ArrowDown') next = line + 1;
      else if (e.key === 'ArrowUp') next = line - 1;
      else if (e.key === 'Home') next = 1;
      else if (e.key === 'End') next = result.lines.length;
      if (next === null) return;
      e.preventDefault();
      var target = view.querySelector('li[data-line="' + next + '"]');
      if (target) { target.focus(); select(next, false); target.scrollIntoView({ block: 'nearest' }); }
    });
  }
  bindList(els.srcView);
  bindList(els.outView);

  // 语音
  function clearCurrent() {
    document.querySelectorAll('.lines li.current').forEach(function (li) { li.classList.remove('current'); });
  }

  function markCurrent(line) {
    clearCurrent();
    document.querySelectorAll('.lines li[data-line="' + line + '"]').forEach(function (li) {
      li.classList.add('current');
      li.scrollIntoView({ block: 'nearest' });
    });
  }

  function updateButtons() {
    els.play.disabled = !speechOK || player.playing;
    els.pause.disabled = !speechOK || !player.playing;
    els.stop.disabled = !speechOK || !player.playing;
    els.pause.textContent = player.paused ? '⏵ 继续' : '⏸ 暂停';
    els.play.textContent = '▶ 播放';
  }

  function stopSpeech(msg) {
    player.token++;
    player.playing = false;
    player.paused = false;
    if (speechOK) synth.cancel();
    clearCurrent();
    updateButtons();
    if (msg) setStatus(msg);
  }

  function speakNext(token) {
    if (token !== player.token) return;
    if (player.index >= player.queue.length) {
      stopSpeech('朗读结束。');
      return;
    }
    var row = player.queue[player.index];
    markCurrent(row.line);
    var u = new SpeechSynthesisUtterance(row.spoken);
    u.lang = voice() === 'en' ? 'en-US' : 'zh-CN';
    u.rate = Number(els.rate.value) || 1;
    u.onend = function () {
      if (token !== player.token) return;
      player.index++;
      speakNext(token);
    };
    u.onerror = function (e) {
      if (token !== player.token) return;
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      stopSpeech('朗读出错：' + e.error + '。文本仍可查看。');
    };
    synth.speak(u);
  }

  function play() {
    if (!speechOK) return;
    var start = Math.max(1, Number(els.startLine.value) || 1);
    player.queue = result.lines.filter(function (r) { return !r.mergedInto && r.spoken && r.line >= start; });
    // 起始行落在合并的空行里时，从该组空行的提示开始
    if (!player.queue.length || player.queue[0].line > start) {
      var r0 = result.lines[start - 1];
      if (r0 && r0.mergedInto) {
        var g = result.lines[r0.mergedInto - 1];
        player.queue.unshift(g);
      }
    }
    if (!player.queue.length) { setStatus('没有可朗读的内容。'); return; }
    synth.cancel();
    player.token++;
    player.index = 0;
    player.playing = true;
    player.paused = false;
    updateButtons();
    setStatus('正在朗读…');
    speakNext(player.token);
  }

  els.play.addEventListener('click', play);
  els.pause.addEventListener('click', function () {
    if (!player.playing) return;
    if (player.paused) { synth.resume(); player.paused = false; setStatus('正在朗读…'); }
    else { synth.pause(); player.paused = true; setStatus('已暂停。'); }
    updateButtons();
  });
  els.stop.addEventListener('click', function () { stopSpeech('已停止。'); });
  els.rate.addEventListener('input', function () {
    els.rateOut.textContent = Number(els.rate.value).toFixed(1) + '×';
    els.rate.setAttribute('aria-valuetext', Number(els.rate.value).toFixed(1) + ' 倍');
  });

  if (!speechOK) {
    els.speechNote.textContent = '当前浏览器不支持语音合成，只能查看和导出朗读文本。';
  } else {
    els.speechNote.textContent = '语音由浏览器提供，可用的声音取决于系统。';
  }
  updateButtons();

  // 复制与下载
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  els.copy.addEventListener('click', function () {
    var text = result.text;
    if (!text) { setStatus('没有可复制的内容。'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { setStatus('已复制朗读文本。'); },
        function () { setStatus(fallbackCopy(text) ? '已复制朗读文本。' : '复制失败，请手动选择文本。'); });
    } else {
      setStatus(fallbackCopy(text) ? '已复制朗读文本。' : '复制失败，请手动选择文本。');
    }
  });

  els.download.addEventListener('click', function () {
    if (!result.text) { setStatus('没有可下载的内容。'); return; }
    var blob = new Blob([result.text + '\n'], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'code-voice.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    setStatus('已下载 code-voice.txt。');
  });

  // 输入
  examples.forEach(function (ex) {
    var o = document.createElement('option');
    o.value = ex.id;
    o.textContent = ex.name;
    els.example.appendChild(o);
  });

  function rerender() {
    if (player.playing) stopSpeech();
    render();
  }

  els.example.addEventListener('change', function () {
    var ex = examples.find(function (x) { return x.id === els.example.value; });
    if (!ex) return;
    els.source.value = ex.code;
    els.language.value = ex.language;
    selected = 0;
    rerender();
  });
  els.source.addEventListener('input', function () { els.example.value = ''; rerender(); });
  ['language', 'indent-mode', 'indent-width', 'line-numbers', 'structure', 'merge-blanks'].forEach(function (id) {
    $(id).addEventListener('change', rerender);
  });
  document.querySelectorAll('input[name=voice]').forEach(function (r) { r.addEventListener('change', rerender); });
  els.clear.addEventListener('click', function () {
    els.source.value = '';
    els.example.value = '';
    selected = 0;
    rerender();
    els.source.focus();
  });
  els.file.addEventListener('change', function () {
    var f = els.file.files && els.file.files[0];
    if (!f) return;
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    var map = { py: 'python', js: 'javascript', ts: 'javascript', mjs: 'javascript', java: 'java', c: 'c', cpp: 'c', h: 'c', cs: 'c' };
    if (map[ext]) els.language.value = map[ext];
    var reader = new FileReader();
    reader.onload = function () {
      els.source.value = String(reader.result);
      els.example.value = '';
      rerender();
      setStatus('已载入文件 ' + f.name + '（仅在本地读取）。');
    };
    reader.onerror = function () { setStatus('文件读取失败。'); };
    reader.readAsText(f);
    els.file.value = '';
  });

  if (examples.length) {
    els.example.value = examples[0].id;
    els.source.value = examples[0].code;
    els.language.value = examples[0].language;
  }
  render();
})();
