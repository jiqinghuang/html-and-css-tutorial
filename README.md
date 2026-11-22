# 前端之路：HTML / CSS 教程

面向已经会 Python、C、MATLAB 或 R 的学习者，纯手写、离线优先的中文 HTML/CSS 教程网站。

教程不重复讲变量、循环等通用编程基础，而是把重点放在前端独有的内容：HTML 文档结构、CSS 样式规则、浏览器布局、DOM 树、响应式设计、可访问性和 DevTools 调试。

## 教程目标

学完 HTML/CSS 阶段后，你应该能够：

- 写出结构正确、语义清晰的 HTML 页面；
- 使用 CSS 选择器、盒模型、Flexbox 和 Grid 完成常见布局；
- 让页面适配手机，并具备基本的键盘可达性和可读性；
- 使用 DevTools 定位样式失效、盒模型计算和布局溢出问题；
- 独立完成一个响应式个人主页，为 DOM 和 JavaScript 学习做准备。

## 学习路线

```text
HTML → CSS → JavaScript → TypeScript → AI 应用
```

当前仓库覆盖 HTML/CSS 正文，外加 1 章 JS 过渡（从 CSS 到 DOM/JS 的桥）。系统性的 JavaScript、异步请求和 TypeScript 教程尚未开始。

## 内容目录

### HTML 篇

1. **认识 HTML 与文档骨架**：HTML 的角色、文档骨架、标签语法
2. **文本、链接与图片**：标题、段落、强调、代码、链接、图片和路径
3. **列表、表格与容器**：三种列表、表格、`div`、`span`、块级与行内元素
4. **语义化与表单**：页面结构标签、表单控件、`label`、`name`、基本校验
5. **属性、DOM 树与关注点分离**：`id`、`class`、`data-*`、DOM、`head` 和 HTML/CSS/JS 分工

### CSS 篇

1. **认识 CSS 与基础选择器**
2. **选择器进阶、层叠与继承**
3. **盒模型与 `display`**
4. **定位与 Flexbox**
5. **Grid 与单位**
6. **修饰、响应式与动效**

### JS 过渡（1 章）

- **从 CSS 到 DOM/JS 的桥**：选择器复用、读写节点、事件入门与 JS/TS 路线图

### 配套页面

- **实时练习场**：左侧编辑 HTML/CSS，右侧实时预览，内置空白、盒模型、定位、Flex、Grid、响应式、卡片和表单模板；
- **学习进度打卡**：使用浏览器本地存储保存学习进度，自动给出下一章入口；
- **综合小项目**：从零完成一个响应式个人主页；
- **DevTools 调试实战**：学习 Elements、Computed、Styles、Layout 和 Console；
- **可访问性基础**：学习 `alt`、语义化、键盘焦点、ARIA 和颜色对比度；
- **CSS 速查表**：快速回查常用选择器、盒模型、Flex、Grid、定位、单位和响应式写法，支持关键字即时筛选。

## 教学特点

- **面向有编程基础者**：用 Python、C、R、MATLAB、LaTeX 和数据分析经验解释前端概念；
- **边讲边验证**：每章包含代码示例、浏览器效果、常见坑、练习和参考答案；部分章节另有验收标准或检查点；
- **关注真实开发**：强调语义化、表单可用性、键盘操作、响应式、调试和关注点分离；
- **离线优先**：不依赖 CDN、外部字体、构建工具或联网服务；
- **教程本身也是示例**：公共 `style.css` 和 `nav.js` 展示了 CSS 与原生 JavaScript 的实际用法。

## 如何运行

不需要安装依赖或执行构建命令。

### 方式一：直接打开

双击 `index.html` 即可开始学习。

### 方式二：使用 VS Code Live Server

用 VS Code 打开项目目录，并使用 Live Server 启动 `index.html`。这样更适合检查页面跳转、浏览器控制台和响应式效果。

## 静态检查与提交钩子

`python check.py` 只使用 Python 标准库，不需要安装依赖。它检查文档头元数据、CSS/JS/favicon 资源存在性、内链与锚点、单 `h1`、图片 `alt`、重复 `id`/属性、标题层级、表格 `caption`/`scope`（警告）、表单 `label`（警告）、`target="_blank"` 的 `rel`、空链接（`href=""` 错误；`href="#"` 警告）、ARIA `id` 引用、内联 `<style>` 的 `url()`/`@import` 外链、`/...` 站点根路径（警告），以及 `nav.js` 和内联脚本的 Node 语法。它不是 HTML5 标准校验器，也不能替代真实浏览器逐页检查；警告不阻断退出码，错误会返回非零。基线为 0 错误 0 警告时，可加 `--strict` 让警告也返回非零（适合 CI 或发布前自检）。

安装本地提交钩子（Git Bash / macOS / Linux）：

```sh
sh hooks/setup-hooks
```

脚本会复制 `hooks/pre-commit` 到 `.git/hooks/pre-commit` 并设置执行位；macOS/Linux 也可以先 `chmod +x hooks/setup-hooks` 再直接执行 `./hooks/setup-hooks`。未安装钩子时，GitHub Actions 仍会在 push / PR 时运行同一套检查。

## 404 与 GitHub Pages

`404.html` 默认使用相对路径引用 `style.css`、`favicon.svg` 和 `nav.js`，直接双击打开时可用（`file://` 下会忽略 `<base>`）。在 GitHub Pages 项目站点下，只有当路径首段等于 `html-and-css-tutorial` 时才自动设置 `<base href="/html-and-css-tutorial/">`；仓库改名时同步 `404.html` 里的 `REPO`。用户/组织站点或自定义域名请把 `<meta name="site-base" content="/">`（用户站点根）或自定义站点根写进 `content`，结尾斜杠会自动补齐。部署后请用 `/仓库名/foo/bar` 这类嵌套路径实际验证 404。`.nojekyll` 用于关闭 GitHub Pages 的 Jekyll 处理。

## 文件结构

```text
index.html       教程首页和学习路线
html1.html       ~ html5.html：HTML 正文（含章末自测）
css1.html        ~ css6.html：CSS 正文（含章末自测）
js1.html         JS 过渡章：从 CSS 到 DOM/JS 的桥
playground.html  HTML/CSS 实时练习场
progress.html    浏览器本地学习进度
project.html     个人主页综合项目
devtools.html    DevTools 调试附录
a11y.html        可访问性附录
cheatsheet.html  CSS 速查表（含即时筛选）
404.html         子站 404 回首页
style.css        全站公共样式
nav.js           两层导航、翻页、复制代码和公共增强功能（章节页的 pager 占位内含
                 noscript 降级链接，禁用 JS 时仍可顺序翻章）
check.py         静态检查（标准库；详见“静态检查与提交钩子”）
hooks/           git 提交钩子与 setup-hooks 安装脚本
.github/workflows/check.yml  GitHub Actions（push / PR / 手动；Node 22+）
.nojekyll        GitHub Pages 禁用 Jekyll 处理
LICENSE          MIT 开源许可证
favicon.svg      站点图标（各页静态引用）
```

## 设计原则

- 保持 HTML、CSS 和 JavaScript 的关注点分离；
- 优先使用语义化 HTML 和原生控件；
- 表单控件配套 `label`、`id`、`name` 和必要的校验；
- 图片提供合适的 `alt` 文本；
- 表格尽量使用 `caption` 和合适的表头范围；缺失项由 `check.py` 以警告提示；
- 保留清晰的键盘焦点，不用 `outline: none` 隐藏操作位置；
- 同时检查浅色、深色、窄屏、打印和减少动态效果偏好。

## 当前状态

HTML/CSS 教程已完成内容准确性、练习验收、自测清单、无障碍、响应式、两层导航和基础静态检查优化，并补了 JS 过渡章。2026-11-12 又做了一轮多 agent 审查，修复了 `querySelector` 讲解、找茬练习 DOM、窄屏演示块、练习场快照/doctype/存储、进度多标签、对比度、pre-commit 与 404 base 等问题。`check.py` 的检查是静态启发式，不等于完整 HTML 标准校验或浏览器 QA；下一步仍是真实浏览器逐页检查（浅色/深色/手机/打印），再正式开始 JavaScript 教程。

仓库配有 GitHub Actions（`.github/workflows/check.yml`）：push、pull_request 或手动触发，使用 Python 3.12 + Node 22 运行 `check.py`（含 `nav.js` 与内联脚本语法检查）。

## License

MIT，见 `LICENSE` 文件。
