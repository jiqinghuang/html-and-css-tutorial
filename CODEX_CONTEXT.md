# Codex 对话上下文：HTML and CSS Tutorial

> 这份文件是之前 Codex 对话的项目交接记录。新建 Codex 对话时，请先读取 `AGENTS.md` 和本文件，再继续工作。

## 1. 项目基本信息

- 项目名称：HTML and CSS Tutorial
- 当前文件夹：`C:\Users\Jiqing\Desktop\html and css tutorial`
- 项目类型：纯手写、离线优先的 HTML/CSS 教程网站
- 目标读者：已经会 Python、C、MATLAB 或 R 的学习者
- 学习路线：HTML → CSS → JavaScript → TypeScript → AI 应用
- 当前阶段：HTML/CSS 已完成一轮优化，JavaScript 尚未正式开始

## 2. 教材最初评价

最开始对这套教材的评价是 **90/100**，评价对象是“给有编程基础者的 HTML/CSS 简要教材”。

优点包括：

- HTML 5 章 + CSS 6 章的路线清晰；
- 统计学和数据科学例子有针对性；
- 每节有解释、示例、渲染效果、练习、参考答案；
- 有实时练习场、学习进度、综合项目、DevTools、a11y 和速查表；
- 教程网站本身就是 HTML/CSS/JavaScript 的示例。

## 3. 已完成的优化

当前评价约为 **96/100**（以“HTML/CSS 简要教材”为评分范围）。

### HTML 正文

已优化：

- `html1.html` ~ `html5.html` 每章新增“本章目标 / 学完能够”；
- 修正 HTML、语义化、DOM、标题层级等过于绝对的表述；
- 补充 `target="_blank"` 与 `rel="noopener noreferrer"`；
- 补充表单的 `action`、`method`、`name`、`value`；
- 补充表格的 `caption` 和 `scope` 示例；
- 修正 `id`、`class`、`title` 和 DOM 节点的解释；
- 增加 HTML → DOM → JavaScript 的最小衔接示例；
- 练习增加明确的验收标准；
- 清理不必要的外部占位图片依赖。

### CSS 正文

已优化：

- `css1.html` ~ `css6.html` 每章新增学习目标；
- 修正 CSS 变量、选择器优先级、`!important`、继承等解释；
- 补充 `box-sizing`、margin 折叠、`min-width: 0`、stacking context 等边界；
- 补充 `auto-fill` 与 `auto-fit` 的区别；
- 修正“GPU 加速一定更快”等绝对化表述；
- 增加 `prefers-reduced-motion`；
- 强化响应式、窄屏、键盘焦点和 DevTools 验收；
- 练习增加更具体的完成标准。

### 支持页面

已优化：

- `index.html`：增加教程完成目标和更准确的课程定位；
- `project.html`：增加表单、无障碍、键盘和对比度验收要求；
- `devtools.html`：增加学习目标；
- `a11y.html`：修正 alt 与 SEO 的关系，增加学习目标；
- `cheatsheet.html`：修正 `em`、`fixed`、`transition` 和动画性能说明；
- `html3.html`：主表格示范 `caption` 和 `scope`。

### 公共功能

已优化：

- `nav.js`：当前导航增加 `aria-current`；复制失败时显示失败状态；
- `style.css`：增加 `:focus-visible`、`.sr-only`、图片自适应、表单字体继承、锚点滚动偏移和减少动效支持；
- `playground.html`：编辑器和状态增加无障碍语义，模板补充表单规范，不再推荐 `transition: all`；
- `progress.html`：进度条增加 ARIA 属性，进度数据去重并防止空列表百分比异常。

## 4. 当前测试状态

已通过静态检查：

```text
18 个 HTML 页面
每页 1 个 h1
重复 id：0
失效本地链接：0
失效页面锚点：0
不安全 target=_blank：0
实际表单缺 action/method：0
图片缺 alt：0
nav.js 语法检查：通过
playground 内联 JS 语法检查：通过
progress 内联 JS 语法检查：通过
进度项数量：15
```

之前 QA 还发现并修复过：

- `html2.html` 的 `#top` 锚点问题；
- 练习场卡片模板的 JavaScript 字符串换行问题；
- 速查表与 CSS 正文之间的动效建议不一致；
- 进度数据重复和空列表百分比问题。

## 5. 重要文件说明

- `index.html`：教程首页和学习路线；
- `html1.html` ~ `html5.html`：HTML 正文；
- `css1.html` ~ `css6.html`：CSS 正文；
- `playground.html`：实时练习场；
- `progress.html`：学习进度；
- `project.html`：综合个人主页项目；
- `devtools.html`：DevTools 调试；
- `a11y.html`：可访问性；
- `cheatsheet.html`：CSS 速查表；
- `style.css`：全站样式；
- `nav.js`：导航、翻页、复制代码、favicon 和跳到正文链接；
- `AGENTS.md`：Codex 项目规则和持久化背景；
- `CODEX_CONTEXT.md`：本次对话和优化工作的交接记录。

## 6. 后续建议

如果继续提高评分，优先顺序是：

1. 用真实 Chrome/Edge 逐页检查浅色、深色、手机和打印效果；
2. 给每个章节增加简短的最终自测清单；
3. 给综合项目增加半自动验收检查；
4. 增加 DOM + JavaScript 过渡章节；
5. 正式开始 JavaScript 教程。

## 7. 新 Codex 对话的启动指令

新对话中可以直接发送：

```text
请先读取 AGENTS.md 和 CODEX_CONTEXT.md。我们继续优化 HTML and CSS Tutorial，保持离线优先和现有教学风格。先检查当前文件状态，再从“后续建议”中选择最高收益的一项执行，并在修改后运行静态检查。
```

## 8. 对话连续性的说明

原来的 Codex 聊天记录属于 Codex 的聊天历史，不是这个项目文件夹中的文件。移动或重命名文件夹不会把原聊天自动复制到新文件夹。

因此：

- 如果能在 Codex 历史中找到原聊天，直接打开它继续；
- 如果找不到原聊天，就在新文件夹开启新对话；
- 新对话先读取 `AGENTS.md` 和本文件，即可恢复本次项目工作的主要背景和决策。
