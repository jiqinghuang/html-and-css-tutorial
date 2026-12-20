/* ============================================================
   nav.js — 全站导航注入（一处维护，处处生效）
   ------------------------------------------------------------
   本文件负责三件事：
   1) 顶部导航：各页面只留 <header class="topnav" id="topnav"></header>
      空壳，导航链接由这里统一生成，并按当前网址高亮所在页。
   2) 页底翻页：各页面只留 <div class="pager" id="pager"></div> 占位，
      "上一章 / 下一章"按 pageOrder 的顺序自动生成。
   3) 复制按钮：给页面里所有代码块（<pre>）注入"一键复制"。

   新增一个页面的三步：
   ① 在 navItems 里加一行（导航里出现它，翻页链自动跟着有它）
   ② 如需定制"上一章/下一章"的悬停提示，给该行加 full 字段（缺省用 title）
   ③ 新页面里放 topnav/pager 两个空壳 + 引用本脚本

   提前看一眼 JavaScript：下面的代码和 Python 思路几乎一样——
   用数组存数据、用 for 循环遍历、用 if 判断分支、用 . 调方法。
   你的第 3 阶段会系统学这些，现在应该能猜个七八成。
   ============================================================ */
(function () {
  "use strict";

  /* ---------- 导航数据：label 短名，href 页面，title 悬停完整章名 ----------
     full（可选）：翻页链接的悬停提示，缺省时回退到 title。
     check（可选）：是否作为学习项出现在 progress.html 的进度清单里。
     group（可选）：顶栏分组标签（首页 / HTML篇 / CSS篇 / JS过渡 / 工具 / 附录），
       同组连续出现时只渲染一次组名，手机横滑时也能一眼分区。
     数据只维护这一份：pageOrder 由它派生，progress.html 也从它读取。 */
  var navItems = [
    { label: "前端之路",   href: "index.html",       title: "首页",                    logo: true },
    { label: "首页",       href: "index.html",       title: "首页",                    full: "学习路径总览", group: "首页" },
    { label: "骨架",       href: "html1.html",       title: "HTML 1 · 认识 HTML 与文档骨架", check: true, group: "HTML篇" },
    { label: "文本媒体",   href: "html2.html",       title: "HTML 2 · 文本、链接与图片",       check: true, group: "HTML篇" },
    { label: "列表表格",   href: "html3.html",       title: "HTML 3 · 列表、表格与容器",       check: true, group: "HTML篇" },
    { label: "语义化表单", href: "html4.html",       title: "HTML 4 · 语义化与表单",           check: true, group: "HTML篇" },
    { label: "DOM 树",     href: "html5.html",       title: "HTML 5 · 属性、DOM 树与关注点分离", check: true, group: "HTML篇" },
    { label: "选择器",     href: "css1.html",        title: "CSS 1 · 认识 CSS 与基础选择器",    check: true, group: "CSS篇" },
    { label: "层叠继承",   href: "css2.html",        title: "CSS 2 · 选择器进阶、层叠与继承",   check: true, group: "CSS篇" },
    { label: "盒模型",     href: "css3.html",        title: "CSS 3 · 盒模型与 display",         check: true, group: "CSS篇" },
    { label: "Flexbox",    href: "css4.html",        title: "CSS 4 · 定位与 Flexbox",          check: true, group: "CSS篇" },
    { label: "Grid",       href: "css5.html",        title: "CSS 5 · Grid 与单位",             check: true, group: "CSS篇" },
    { label: "修饰动效",   href: "css6.html",        title: "CSS 6 · 修饰、响应式与动效",       check: true, group: "CSS篇" },
    { label: "JS 过渡",    href: "js1.html",         title: "JS 过渡 · 从 CSS 到 DOM/JS 的桥",  check: true, group: "JS过渡", full: "JS 过渡：从 CSS 到 DOM/JS 的桥" },
    { label: "练习场",     href: "playground.html",  title: "实时练习场", group: "工具" },
    { label: "小项目",     href: "project.html",     title: "综合小项目",               full: "综合小项目：个人主页", check: true, group: "工具" },
    { label: "进度",       href: "progress.html",    title: "学习进度打卡", group: "工具" },
    { label: "调试",       href: "devtools.html",    title: "附录 · DevTools 调试实战",          check: true, group: "附录" },
    { label: "可访问性",   href: "a11y.html",        title: "附录 · 可访问性基础",              check: true, group: "附录" },
    { label: "速查表",     href: "cheatsheet.html",  title: "附录 · CSS 属性与选择器速查表",     check: true, group: "附录" }
  ];

  /* progress.html 从这里读取同一份数据（单一数据源） */
  window.__tutorialNavItems = navItems;

  /* ---------- 翻页链：上一章/下一章的顺序，由 navItems 派生（单一数据源） ----------
     short = 导航短名（显示在按钮上），full = 悬停完整章名 */
  var pageOrder = navItems
    .filter(function (item) { return !item.logo; })
    .map(function (item) {
      return { href: item.href, short: item.label, full: item.full || item.title };
    });

  /* 当前页文件名（URL 末段，去掉查询参数和锚点），用于高亮和翻页定位 */
  var path = (location.pathname.split("/").pop() || "index.html").split(/[?#]/)[0] || "index.html";

  /* favicon 改为各页 <head> 里的静态 <link>（爬虫不跑 JS 也可见），此处不再注入。 */

  /* ==================== 0.5) 无障碍：跳到正文 ====================
     键盘用户 Tab 到的第一个链接就是"跳到正文"，直接越过顶部两层导航。
     给 main 补 id（一页一个 main，加 id 不会与任何现有 id 冲突）。 */
  var main = document.querySelector("main.content");
  if (main && !main.id) main.id = "content";
  // main 默认不可聚焦；加 tabindex=-1 后，跳转链接才能真正把焦点送进正文，
  // 而不是只滚动页面（Safari/VoiceOver 等组合尤其需要）。
  if (main) main.setAttribute("tabindex", "-1");
  var skip = document.createElement("a");
  skip.className = "skip-link";
  skip.href = main ? "#" + main.id : "#content";
  skip.textContent = "跳到正文";
  skip.addEventListener("click", function () {
    if (main) main.focus({ preventScroll: true });
  });
  document.body.insertBefore(skip, document.body.firstChild);

  /* 打印前把折叠的参考答案全部展开，打印后恢复原状。
     只靠打印 CSS 给子元素设 display:block 不能可靠地改变 details 的 open 状态。 */
  var printDetails = document.querySelectorAll("details");
  var printOpenState = [];
  window.addEventListener("beforeprint", function () {
    printOpenState = [];
    for (var d = 0; d < printDetails.length; d++) {
      printOpenState.push(printDetails[d].open);
      printDetails[d].open = true;
    }
  });
  window.addEventListener("afterprint", function () {
    for (var d = 0; d < printDetails.length; d++) {
      printDetails[d].open = !!printOpenState[d];
    }
  });

  /* 给宽表格提供横向滚动容器：窄屏时表格自己滚动，而不是把整页撑出横向滚动条。 */
  var docTables = document.querySelectorAll("table.doc");
  for (var ti = 0; ti < docTables.length; ti++) {
    var table = docTables[ti];
    if (table.parentNode && table.parentNode.classList.contains("table-wrap")) continue;
    var tableWrap = document.createElement("div");
    tableWrap.className = "table-wrap";
    table.parentNode.insertBefore(tableWrap, table);
    tableWrap.appendChild(table);
  }

  /* ==================== 1) 顶部导航（两层式） ====================
     第一行：logo + 分组入口（首页/HTML篇/CSS篇/JS过渡/工具/附录），
       组链接到该组第一页，人人可点；
     第二行：只放当前页所在分组的章节，保持细条不拥挤。
     首页和 404 默认展示 HTML篇（新生找路最短）。 */
  var currentItem = null;
  for (var f = 0; f < navItems.length; f++) {
    if (!navItems[f].logo && navItems[f].href === path) { currentItem = navItems[f]; break; }
  }
  var currentGroup = currentItem ? currentItem.group : "HTML篇";
  var childGroup = (currentItem && currentItem.href === "index.html") ? "HTML篇" : currentGroup;

  var topnav = document.getElementById("topnav");
  if (topnav) {
    // 用 <nav> 包裹链接：读屏器和搜索引擎靠它识别"这是导航区"（见 a11y 附录）
    var nav = document.createElement("nav");
    nav.setAttribute("aria-label", "主导航");

    // 第一行：分组入口（按 navItems 出现顺序去重）
    var row1 = document.createElement("div");
    row1.className = "tn-row tn-groups";
    var logoItem = navItems[0];
    var logo = document.createElement("a");
    logo.href = logoItem.href;
    logo.textContent = logoItem.label;
    logo.title = logoItem.title;
    logo.className = "logo";
    if (path === logoItem.href) logo.setAttribute("aria-current", "page");
    row1.appendChild(logo);
    var seenGroups = [];
    for (var gi = 0; gi < navItems.length; gi++) {
      var gname = navItems[gi].group;
      if (!navItems[gi].logo && gname && seenGroups.indexOf(gname) < 0) seenGroups.push(gname);
    }
    for (var hi = 0; hi < seenGroups.length; hi++) {
      var gn = seenGroups[hi];
      var first = null;
      for (var fi = 0; fi < navItems.length; fi++) {
        if (!navItems[fi].logo && navItems[fi].group === gn) { first = navItems[fi]; break; }
      }
      var ga = document.createElement("a");
      ga.href = first.href;
      ga.textContent = gn;
      ga.title = gn + "（从" + first.label + "进入）";
      ga.className = "nav-link nav-group-link";
      if (gn === currentGroup) ga.classList.add("active");
      row1.appendChild(ga);
    }
    nav.appendChild(row1);

    // 第二行：当前分组的章节（精确到页，高亮 + aria-current 照旧）
    var row2 = document.createElement("div");
    row2.className = "tn-row tn-children";
    for (var i = 0; i < navItems.length; i++) {
      var item = navItems[i];
      if (item.logo || item.group !== childGroup) continue;
      var a = document.createElement("a");
      a.href = item.href;
      a.textContent = item.label;
      if (item.title) a.title = item.title;
      a.className = "nav-link";
      // logo 只做品牌入口，不参与“当前页”高亮（否则首页会同时亮两个）
      if (item.href === path && !item.logo) {
        a.classList.add("active");
        a.setAttribute("aria-current", "page");
      }
      row2.appendChild(a);
    }
    nav.appendChild(row2);
    topnav.appendChild(nav);
  }

  /* ==================== 2) 页底翻页（上一章 / 下一章） ==================== */
  var pager = document.getElementById("pager");
  if (pager) {
    var idx = -1;
    for (var j = 0; j < pageOrder.length; j++) {
      if (pageOrder[j].href === path) { idx = j; break; }
    }
    if (idx >= 0) {
      // 上一章：第一页没有，放空 span 占位（保持两端布局）
      if (idx > 0) {
        var prev = pageOrder[idx - 1];
        var pa = document.createElement("a");
        pa.href = prev.href;
        pa.title = prev.full;
        pa.textContent = "← " + prev.short;
        pager.appendChild(pa);
      } else {
        pager.appendChild(document.createElement("span"));
      }
      // 下一章：末页闭环回首页
      var next = pageOrder[(idx + 1) % pageOrder.length];
      var na = document.createElement("a");
      na.href = next.href;
      na.title = next.full;
      na.textContent = next.short + " →";
      pager.appendChild(na);
    }
  }

  /* ==================== 3) 代码块的一键复制（所有 pre，不只是答案块） ====================
     按钮包在 pre 外面的 .code-wrap 里（而非 pre 内部）：读屏器读代码时不会读出按钮，
     视觉位置不变（右上角），复制时只取 code 内容。 */
  /* 复制结果用独立的 live region 播报；只改按钮文字时，aria-label 会盖住可见文字，
     读屏器可能仍读“复制这段代码”。 */
  var copyStatus = document.createElement("div");
  copyStatus.className = "sr-only";
  copyStatus.setAttribute("aria-live", "polite");
  copyStatus.setAttribute("aria-atomic", "true");
  document.body.appendChild(copyStatus);

  function fallbackCopy(text) {
    // file:// 等场景没有 clipboard API 时的降级方案：隐藏 textarea + execCommand
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.setAttribute("aria-hidden", "true");
    ta.tabIndex = -1;
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    ta.style.fontSize = "16px";
    ta.style.opacity = "0";
    var active = document.activeElement;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { /* 忽略失败 */ }
    document.body.removeChild(ta);
    if (active && active.focus) {
      try { active.focus({ preventScroll: true }); } catch (e) { active.focus(); }
    }
    return ok;
  }

  var pres = document.querySelectorAll("pre");
  var copyIndex = 0;
  for (var k = 0; k < pres.length; k++) {
    (function (pre) {
      var code = pre.querySelector("code");
      if (!code) return;  // 没有 code 的纯文字块不加按钮
      // 用“序号 + 代码首行”给按钮一个全页唯一的可访问名：多个 <style>/<table> 块的首行相同，
      // 只取首行会重名；序号由文档顺序决定，读屏器可借此区分同名代码块。
      var firstLine = "";
      var lines = code.textContent.split("\n");
      for (var li = 0; li < lines.length; li++) {
        if (lines[li].trim()) {
          firstLine = lines[li].trim().replace(/\s+/g, " ").slice(0, 30);
          break;
        }
      }
      copyIndex++;
      var copyLabel = "复制代码：第 " + copyIndex + " 个代码块" + (firstLine ? "（" + firstLine + "）" : "");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "复制";
      btn.title = "复制代码";
      btn.setAttribute("aria-label", copyLabel);
      btn.addEventListener("click", function () {
        var text = code.textContent;  // 只取 code 内容，不含按钮自身文字
        var reset = function () {
          setTimeout(function () {
            btn.textContent = "复制";
            btn.setAttribute("aria-label", copyLabel);
            btn.classList.remove("copied");
            btn.classList.remove("copy-failed");
            copyStatus.textContent = "";
          }, 1600);
        };
        var done = function () {
          btn.textContent = "已复制 ✓";
          btn.setAttribute("aria-label", copyLabel + "，已复制");
          btn.classList.add("copied");
          btn.classList.remove("copy-failed");
          copyStatus.textContent = "代码已复制到剪贴板";
          reset();
        };
        var failed = function () {
          btn.textContent = "复制失败";
          btn.setAttribute("aria-label", copyLabel + "，复制失败，请手动选择代码");
          btn.classList.add("copy-failed");
          btn.classList.remove("copied");
          copyStatus.textContent = "复制失败，请手动选择代码";
          reset();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () {
            fallbackCopy(text) ? done() : failed();
          });
        } else {
          fallbackCopy(text) ? done() : failed();
        }
      });
      // 先把 pre 装进 .code-wrap，再把按钮挂到 wrap 上：按钮与代码块成兄弟关系
      var wrap = document.createElement("div");
      wrap.className = "code-wrap";
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(pre);
      wrap.appendChild(btn);
    })(pres[k]);
  }
  // 粘性导航高度随字号/换行变化：写回 --header-h，锚点和键盘焦点才不会被盖住。
  function syncHeaderHeight() {
    var nav = document.getElementById("topnav");
    if (!nav) return;
    var h = Math.ceil(nav.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty("--header-h", h + "px");
  }
  syncHeaderHeight();
  window.addEventListener("resize", syncHeaderHeight);
  if (window.ResizeObserver) {
    var navEl = document.getElementById("topnav");
    if (navEl) new ResizeObserver(syncHeaderHeight).observe(navEl);
  }
})();
