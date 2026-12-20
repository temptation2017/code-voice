# code-voice

把源代码转换成**屏幕阅读器会念出来的样子**，也就是盲人程序员“听到”的代码。纯前端静态网页，零依赖，所有处理都在浏览器本地完成，代码不会上传。

选题来自 Hacker News 上的文章 [What code looks like when you're blind](https://quin.fyi/posts/what-code-looks-like.html)：看得见的人靠缩进、括号和颜色一眼看出结构，用读屏的人听到的是一串符号的名字。这个小工具把这种“听到的代码”直接写出来，方便视力正常的开发者理解读屏用户的体验，也方便教学和代码评审时对照。

![code-voice 截图](docs/screenshot.png)

## 在线使用

GitHub Pages：<https://temptation2017.github.io/code-voice/>

## 本地打开

不需要安装依赖，也不需要构建：

~~~bash
git clone https://github.com/temptation2017/code-voice.git
cd code-voice
# 直接用浏览器打开 index.html 即可
python3 -m http.server 8000   # 或者起一个本地静态服务
~~~

然后访问 <http://localhost:8000/>。

## 功能

- **按行输出朗读文本**：符号按常见读屏习惯读成词。中文模式如“左括号”“等号”“冒号”，英文模式如 "left paren"、"equals"、"colon"。支持 Python、JavaScript / TypeScript、Java、C / C++ / C#。
- **字符串和注释里的符号保持原样**：例如 "a == (b)" 里的 == 和括号不会被拆成“双等号”“左括号”。能识别转义引号、Python 三引号字符串、Java 文本块、跨行块注释，以及 JavaScript 模板字符串和其中的插值。
- **行首缩进的读法可切换**：读层级（“缩进 2 级”）、读空格数（“4 个空格”）、不读。缩进宽度可自动识别或指定 2 / 4 / 8，制表符按 4 列展开。多行字符串和块注释内部的行不读缩进。
- **连续空行合并提示**：连续 3 个空行读作“3 个空行”。可关闭。
- **可选朗读行号**：“第 3 行，……”。
- **并排显示**原文和朗读文本。原文行首空白按缩进层级着色，旁边标出层级数字。点击任意一侧的某一行，两侧对应行同时高亮；在行上可用上下方向键、Home、End 移动。
- **浏览器语音朗读**：使用 Web Speech API（speechSynthesis），支持播放、暂停/继续、停止、语速调节、从指定行开始，朗读时逐行高亮当前行。浏览器不支持语音时，播放按钮禁用并给出提示，文本照常显示。
- **结构导航**：列出函数/类定义、块开始、块结束所在的行，点击跳转并高亮。结构提示也会写进朗读文本（可关闭）。
- **导出**：复制朗读文本，或下载为 code-voice.txt。
- **输入**：粘贴、选择 3 段内置的虚构示例，或打开本地文件（只在本地读取）。
- 界面中文优先，适配手机宽度，支持键盘操作，控件带有标签和无障碍属性，并跟随系统深色模式。

## 使用示例

输入这段 Python：

~~~python
def greet(name):
    msg = "hi (x) == " + name
    print(msg)
~~~

中文模式、读缩进层级时，输出为：

~~~text
函数 greet，块开始：def greet 左括号 name 右括号 冒号
缩进 1 级：msg 等号 双引号 hi (x) == 双引号 加号 name
缩进 1 级：print 左括号 msg 右括号
~~~

切换到英文模式：

~~~text
function greet, block start: def greet left paren name right paren colon
indent 1: msg equals quote hi (x) == quote plus name
indent 1: print left paren msg right paren
~~~

## 限制

- **读法是近似**。不同读屏软件（NVDA、JAWS、VoiceOver、Orca 等）和标点级别设置下，实际念法差别很大，有的会逐个读空格、有的会省略部分标点。本工具只模拟一种常见的“全部标点都读出来”的风格。
- **结构识别是启发式的**，不是语法解析：
  - Python 按行首缩进和行尾冒号判断块的开始与结束，识别 def / async def / class。块结束标在缩进退回后的第一行代码上。装饰器、续行括号、冒号写在多行里的情况可能判断不准。
  - 括号系语言按代码中的大括号 { } 计数（字符串和注释里的不算），识别 class / interface / enum / struct、function 声明、箭头函数赋值，以及形如 名字(...) { 的方法或函数定义。写在多行上的函数签名、宏、switch 等可能漏识别或误识别。
  - JavaScript 的正则字面量没有专门处理，正则里的引号或斜杠可能被当成字符串或除号。
- 一级缩进宽度靠各级缩进之间的最小差值推测，混用对齐空格时代码可能推测不准，可手动指定。
- 语音的音色、语速范围和暂停/继续行为取决于浏览器和系统；部分环境没有可用的中文声音。
- 文件末尾的一个换行不计入行数。

## 后续可改进

- 增加更多语言的注释和字符串规则（如 Ruby、Shell、SQL、HTML）。
- 支持模拟不同标点级别，或模拟逐字符朗读。
- 识别驼峰命名并拆开朗读，支持把标识符按字母拼读。
- 结构导航支持按类型筛选、跳到上一个/下一个函数。
- 可选导出为音频。

## 测试

需要 Node.js 18 或更新版本，以及 Chrome / Chromium（浏览器检查默认使用 google-chrome，可用环境变量 CHROME 指定）。

~~~bash
node --test                      # 转换逻辑的单元测试
node scripts/browser-check.mjs   # 无头 Chrome 检查页面
SCREENSHOT=docs/screenshot.png node scripts/browser-check.mjs   # 顺便截图
node scripts/browser-check.mjs https://temptation2017.github.io/code-voice/   # 检查线上页面
~~~

单元测试覆盖：中英文符号读法、多字符符号、下划线、字符串和注释里的符号不拆读、转义引号、跨行字符串和块注释、模板字符串插值、缩进层级与三种缩进读法、制表符、连续空行合并、行号、Python 与括号系语言的结构识别等。

浏览器检查覆盖：页面加载、三个示例的转换、点击行对应高亮、键盘移动、读法与选项切换、结构导航、字符串内符号、播放与停止、下载、清空、手机宽度无横向溢出，以及控制台是否报错。

## 项目结构

~~~text
index.html              页面
css/style.css           样式
js/convert.js           核心转换逻辑，浏览器和 Node 共用
js/examples.js          内置示例（虚构代码）
js/app.js               页面交互与语音朗读
test/convert.test.js    单元测试
scripts/browser-check.mjs  无头浏览器检查
~~~

## 许可证

[MIT](LICENSE)
