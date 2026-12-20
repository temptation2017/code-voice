// 用无头 Chrome 打开页面，检查示例转换、选项切换、行对应、结构导航、朗读控制和复制下载，以及控制台错误
// 用法：node scripts/browser-check.mjs [页面地址]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const pageUrl = process.argv[2] || pathToFileURL(resolve('index.html')).href;
const chrome = process.env.CHROME || 'google-chrome';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'code-voice-chrome-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1280,1000', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await sleep(200);
  }
  throw new Error('无法连接无头 Chrome');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') problems.push('未捕获异常：' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) problems.push('控制台 ' + msg.params.type);
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') problems.push('日志错误：' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
});
function send(method, params = {}) {
  return new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
}
async function evaluate(expr) {
  const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (res.result.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text);
  return res.result.result.value;
}

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Page.navigate', { url: pageUrl });
await sleep(1500);

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log((ok ? '通过 ' : '失败 ') + name + (detail !== undefined ? '：' + detail : ''));
}

const outLines = () => evaluate("Array.from(document.querySelectorAll('#out-view li .spoken')).map(e => e.textContent)");
const setSelect = (sel, val) => evaluate("(() => { const s = document.querySelector(" + JSON.stringify(sel) + "); s.value = " + JSON.stringify(val) + "; s.dispatchEvent(new Event('change')); })()");

check('页面标题', (await evaluate('document.title')).includes('code-voice'));
const exCount = await evaluate("document.querySelectorAll('#example option').length - 1");
check('内置示例数量', exCount === 3, exCount);

for (const ex of ['python', 'javascript', 'java']) {
  await setSelect('#example', ex);
  const n = await evaluate("document.querySelectorAll('#src-view li').length");
  const m = await evaluate("document.querySelectorAll('#out-view li').length");
  const lines = await outLines();
  const hasWords = lines.some((l) => /左括号|等号|冒号/.test(l));
  check('示例 ' + ex + ' 转换', n > 5 && n === m && hasWords, n + ' 行，首行「' + lines[0] + '」');
}

// 点击原文第 5 行，两侧同时高亮
await setSelect('#example', 'python');
await evaluate("document.querySelector('#src-view li[data-line=\"5\"]').click()");
const selSrc = await evaluate("document.querySelector('#src-view li.selected')?.dataset.line");
const selOut = await evaluate("document.querySelector('#out-view li.selected')?.dataset.line");
check('点击行互相对应高亮', selSrc === '5' && selOut === '5', selSrc + '/' + selOut);

// 键盘上下移动
await evaluate("document.querySelector('#out-view li[data-line=\"5\"]').focus()");
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
const kbSel = await evaluate("document.querySelector('#src-view li.selected')?.dataset.line");
check('键盘方向键移动选中行', kbSel === '6', kbSel);

// 选项：英文读法、缩进读空格数、行号
await evaluate("document.querySelector('input[name=voice][value=en]').click()");
let lines = await outLines();
check('英文读法', lines.some((l) => /left paren|equals|colon/.test(l)), lines[0]);
await evaluate("document.querySelector('input[name=voice][value=zh]').click()");
await setSelect('#indent-mode', 'spaces');
lines = await outLines();
check('缩进读空格数', lines.some((l) => /^\d+ 个空格/.test(l)), lines[1]);
await setSelect('#indent-mode', 'none');
lines = await outLines();
check('缩进不读', !lines.some((l) => /缩进 \d+ 级|\d+ 个空格/.test(l)));
await setSelect('#indent-mode', 'level');
await evaluate("document.getElementById('line-numbers').click()");
lines = await outLines();
check('朗读行号', lines[0].startsWith('第 1 行'), lines[0]);
await evaluate("document.getElementById('line-numbers').click()");

// 连续空行合并
lines = await outLines();
check('连续空行合并', lines.some((l) => l === '2 个空行'));

// 结构导航
const outlineCount = await evaluate("document.querySelectorAll('#outline button').length");
await evaluate("document.querySelector('#outline button').click()");
const navSel = await evaluate("document.querySelector('#out-view li.selected')?.dataset.line");
check('结构导航', outlineCount >= 3 && navSel === '1', outlineCount + ' 项，跳到第 ' + navSel + ' 行');

// 字符串里的符号保持原样
await evaluate("(() => { const t = document.getElementById('source'); t.value = 'msg = \"a == (b)\"\\n'; t.dispatchEvent(new Event('input')); })()");
lines = await outLines();
check('字符串内符号不拆读', lines[0] === 'msg 等号 双引号 a == (b) 双引号', lines[0]);

// 朗读控制
await setSelect('#example', 'javascript');
const speechSupported = await evaluate("'speechSynthesis' in window");
console.log('浏览器支持语音合成：' + speechSupported + '，可用声音数：' + await evaluate("(window.speechSynthesis?.getVoices() || []).length"));
if (speechSupported) {
  await evaluate("document.getElementById('play').click()");
  await sleep(800);
  const speaking = await evaluate('speechSynthesis.speaking || speechSynthesis.pending');
  const cur = await evaluate("document.querySelector('#out-view li.current')?.dataset.line || ''");
  console.log('播放后 speaking=' + speaking + ' 当前高亮行=' + cur);
  await evaluate("document.getElementById('stop').click()");
  await sleep(300);
  const afterStop = await evaluate("document.querySelectorAll('.lines li.current').length");
  const playDisabled = await evaluate("document.getElementById('play').disabled");
  check('停止后清除当前行高亮且可再次播放', afterStop === 0 && !playDisabled);
} else {
  const note = await evaluate("document.getElementById('speech-note').textContent");
  check('无语音时降级提示', note.includes('不支持'), note);
}

// 下载
await evaluate("(() => { window.__dl = null; const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.__dl = this.download; }; document.getElementById('download').click(); HTMLAnchorElement.prototype.click = orig; })()");
check('下载 .txt', (await evaluate('window.__dl')) === 'code-voice.txt');

// 复制（无头环境可能没有剪贴板权限，只检查不报错并给出状态）
await evaluate("document.getElementById('copy').click()");
await sleep(500);
console.log('复制后状态：' + await evaluate("document.getElementById('status').textContent"));

// 清空
await evaluate("document.getElementById('clear').click()");
check('清空', (await evaluate("document.querySelectorAll('#out-view li').length")) === 0);
await setSelect('#example', 'python');

if (process.env.SCREENSHOT) {
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(process.env.SCREENSHOT, Buffer.from(shot.result.data, 'base64'));
  console.log('截图已保存：' + process.env.SCREENSHOT);
}

// 手机宽度下无横向溢出
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await sleep(300);
const overflow = await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
check('手机宽度无横向溢出', overflow <= 0, overflow + ' px');
if (process.env.SCREENSHOT_MOBILE) {
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(process.env.SCREENSHOT_MOBILE, Buffer.from(shot.result.data, 'base64'));
}

console.log('控制台问题：' + (problems.length ? problems.join(' | ') : '无'));
if (problems.length) failed++;
ws.close();
proc.kill();
console.log(failed ? '共 ' + failed + ' 项失败' : '全部通过');
process.exit(failed ? 1 : 0);
