# HTML and CSS Tutorial — Codex project notes

## 项目定位

这是一个纯手写、离线优先的 HTML/CSS 教程网站，面向已经会 Python、C、MATLAB 或 R 的学习者。教程路线是 HTML → CSS → JavaScript → TypeScript；当前文件夹覆盖 HTML/CSS 阶段。

## 如何运行

- 直接双击 `index.html`，或用 VS Code Live Server 打开。
- 不需要构建工具、依赖或联网服务。
- 修改后优先做浏览器逐页检查、F12 Console 检查和静态链接检查。
- `nav.js` 可用 `node --check nav.js` 检查语法。

## 文件职责

- `index.html`：学习路线和章节总览。
- `html1.html` ~ `html5.html`：HTML 正文。
- `css1.html` ~ `css6.html`：CSS 正文。
- `playground.html`：HTML/CSS 实时练习场。
- `progress.html`：浏览器本地学习进度。
- `project.html`：个人主页综合项目。
- `devtools.html`、`a11y.html`、`cheatsheet.html`：附录。
- `style.css`：全站公共样式，也是 CSS 示例。
- `nav.js`：导航、翻页、复制代码、favicon 和跳到正文链接。

## 修改约束

- 保持离线优先：不要加入 CDN、外部字体或构建依赖。
- 每页保持一个真正的 `<h1>`。
- 保持 HTML、CSS、JavaScript 的关注点分离。
- 示例代码必须能运行；练习要有明确验收标准。
- 语义化、表单 `label/name`、键盘焦点、图片 `alt`、表格 `caption/scope` 等最佳实践要和正文、速查表、练习模板保持一致。
- 修改公共组件后，要检查浅色/深色、窄屏、打印和键盘操作。

## 当前状态（2026-08-05）

教材已完成一轮内容准确性、练习验收、无障碍、响应式、公共导航和静态 QA 优化。当前定位下约 96 分。后续优先做真实浏览器逐页检查、补充章节自测清单，并继续准备 DOM/JavaScript 过渡章节。

## 继续本次工作

如果从 Codex 新聊天继续，请先读取本文件，再查看 `index.html`、`nav.js`、`style.css` 和相关章节。当前长期工作主题是：继续把这套 HTML/CSS 教材优化到更准确、更容易练习和更适合真实开发。
