const test = require('node:test');
const assert = require('node:assert/strict');
const { convert } = require('../js/convert.js');
const examples = require('../js/examples.js');

const spoken = (src, opt) => convert(src, opt).lines.map((r) => r.spoken);

test('中文符号读法', () => {
  assert.deepEqual(spoken('a = (b + c)', { language: 'python' }), ['a 等号 左括号 b 加号 c 右括号']);
  assert.deepEqual(spoken('x: list[int];', { language: 'python' }), ['x 冒号 list 左中括号 int 右中括号 分号']);
});

test('英文符号读法', () => {
  assert.deepEqual(spoken('a = (b + c)', { language: 'python', voice: 'en' }), ['a equals left paren b plus c right paren']);
  assert.deepEqual(spoken('if (a === b && c !== d) {}', { language: 'javascript', voice: 'en' }),
    ['block start: if left paren a triple equals b and and c not triple equal d right paren left brace right brace']);
});

test('多字符符号优先匹配', () => {
  assert.deepEqual(spoken('a <= b >= c != d -> e => f', { language: 'javascript' }),
    ['a 小于等于 b 大于等于 c 不等于 d 箭头 e 箭头 f']);
});

test('下划线读出来', () => {
  assert.deepEqual(spoken('user_name = _x + __init__', { language: 'python' }),
    ['user 下划线 name 等号 下划线 x 加号 下划线 下划线 init 下划线 下划线']);
});

test('字符串里的符号不被拆读', () => {
  assert.deepEqual(spoken('s = "a == (b), c"', { language: 'python' }),
    ['s 等号 双引号 a == (b), c 双引号']);
  assert.deepEqual(spoken("s = 'x = 1'", { language: 'python' }),
    ["s 等号 单引号 x = 1 单引号"]);
});

test('转义引号不会提前结束字符串', () => {
  assert.deepEqual(spoken('s = "a \\" == b" + x', { language: 'python' }),
    ['s 等号 双引号 a \\" == b 双引号 加号 x']);
});

test('注释里的符号保持原样', () => {
  assert.deepEqual(spoken('x = 1  # a == (b)', { language: 'python' }), ['x 等号 1 注释 a == (b)']);
  assert.deepEqual(spoken('x = 1; // a == (b)', { language: 'javascript' }), ['x 等号 1 分号 注释 a == (b)']);
});

test('三引号字符串跨行，内容原样且不按缩进处理', () => {
  const r = convert('x = """abc\n    == (def)\n"""\ny = 1', { language: 'python' });
  assert.equal(r.lines[1].spoken, '== (def)');
  assert.equal(r.lines[1].continued, true);
  assert.equal(r.lines[3].spoken, 'y 等号 1');
});

test('块注释跨行', () => {
  const r = convert('/* a\n  b == c */\nint x;', { language: 'c' });
  assert.equal(r.lines[1].spoken, 'b == c');
  assert.equal(r.lines[2].spoken, 'int x 分号');
});

test('模板字符串与插值', () => {
  const bt = String.fromCharCode(96);
  const src = 'a = ' + bt + 'x == \${b + 1}' + bt + ';';
  assert.deepEqual(spoken(src, { language: 'javascript' }),
    ['a 等号 反引号 x == 美元符 左大括号 b 加号 1 右大括号 反引号 分号']);
  // 插值里的大括号不算代码块
  assert.equal(convert(src, { language: 'javascript' }).outline.length, 0);
});

test('缩进层级（Python 4 空格）', () => {
  const r = convert('def f():\n    if x:\n        y = 1\n', { language: 'python' });
  assert.equal(r.indentWidth, 4);
  assert.deepEqual(r.lines.map((l) => l.level), [0, 1, 2]);
  assert.equal(r.lines[1].spoken, '缩进 1 级，块开始：if x 冒号');
  assert.equal(r.lines[2].spoken, '缩进 2 级：y 等号 1');
});

test('缩进层级（JS 2 空格，自动识别）', () => {
  const r = convert('function f() {\n  if (a) {\n    b();\n  }\n}', { language: 'javascript' });
  assert.equal(r.indentWidth, 2);
  assert.deepEqual(r.lines.map((l) => l.level), [0, 1, 2, 1, 0]);
});

test('缩进读法：空格数与不读', () => {
  const src = 'if x:\n    y = 1';
  assert.equal(convert(src, { language: 'python', indentMode: 'spaces' }).lines[1].spoken, '4 个空格：y 等号 1');
  assert.equal(convert(src, { language: 'python', indentMode: 'none' }).lines[1].spoken, 'y 等号 1');
  assert.equal(convert(src, { language: 'python', indentMode: 'spaces', voice: 'en' }).lines[1].spoken, '4 spaces: y equals 1');
});

test('制表符按 4 列展开', () => {
  const r = convert('if x:\n\ty = 1\n\t\tz = 2', { language: 'python', indentMode: 'spaces' });
  assert.deepEqual(r.lines.map((l) => l.indent), [0, 4, 8]);
  assert.equal(r.lines[2].spoken, '8 个空格：z 等号 2');
});

test('不对齐的缩进补报空格数', () => {
  const r = convert('if x:\n    a\n     b', { language: 'python', indentWidth: 4 });
  assert.equal(r.lines[2].spoken, '缩进 1 级，1 个空格：b');
});

test('连续空行合并', () => {
  const r = convert('a\n\n\n\nb\n\nc', { language: 'python' });
  assert.deepEqual(r.lines.map((l) => l.spoken), ['a', '3 个空行', '', '', 'b', '空行', 'c']);
  assert.equal(r.lines[2].mergedInto, 2);
  assert.equal(r.text, 'a\n3 个空行\nb\n空行\nc');
});

test('关闭合并后逐行提示空行', () => {
  const r = convert('a\n\n\nb', { language: 'python', mergeBlanks: false });
  assert.deepEqual(r.lines.map((l) => l.spoken), ['a', '空行', '空行', 'b']);
});

test('朗读行号', () => {
  const r = convert('a = 1\n\nb = 2', { language: 'python', lineNumbers: true });
  assert.deepEqual(r.lines.map((l) => l.spoken), ['第 1 行：a 等号 1', '第 2 行，空行', '第 3 行：b 等号 2']);
  assert.equal(convert('a', { language: 'python', lineNumbers: true, voice: 'en' }).lines[0].spoken, 'line 1: a');
});

test('Python 结构：函数、类、块开始与结束', () => {
  const src = 'def f():\n    a = 1\n    if a:\n        b = 2\n    c = 3\n\nclass A:\n    pass\n';
  const o = convert(src, { language: 'python' }).outline;
  const fmt = o.map((x) => x.line + ':' + x.kind + (x.label ? ':' + x.label : ''));
  assert.deepEqual(fmt, ['1:function:f', '1:block-start', '3:block-start', '5:block-end', '7:block-end', '7:class:A', '7:block-start']);
});

test('括号系结构：字符串里的大括号不算块', () => {
  const src = 'public class A {\n    void f() {\n        String s = "}{";\n    }\n}\n';
  const o = convert(src, { language: 'java' }).outline;
  const fmt = o.map((x) => x.line + ':' + x.kind + (x.label ? ':' + x.label : ''));
  assert.deepEqual(fmt, ['1:class:A', '1:block-start', '2:function:f', '2:block-start', '4:block-end', '5:block-end']);
});

test('关闭结构提示后不出现结构词', () => {
  const r = convert('def f():\n    pass', { language: 'python', structure: false });
  assert.equal(r.lines[0].spoken, 'def f 左括号 右括号 冒号');
});

test('Windows 换行与末尾换行', () => {
  const r = convert('a\r\nb\r\n', { language: 'python' });
  assert.equal(r.lines.length, 2);
});

test('空输入', () => {
  const r = convert('', { language: 'python' });
  assert.equal(r.lines.length, 0);
  assert.equal(r.text, '');
});

test('内置示例都能转换且为虚构内容', () => {
  assert.ok(examples.length >= 2 && examples.length <= 3);
  for (const ex of examples) {
    const r = convert(ex.code, { language: ex.language });
    assert.ok(r.lines.length > 5, ex.id);
    assert.ok(r.text.length > 20, ex.id);
    assert.ok(r.outline.length > 0, ex.id);
  }
});
