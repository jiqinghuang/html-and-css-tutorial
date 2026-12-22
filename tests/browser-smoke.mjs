#!/usr/bin/env node
/* ============================================================
   浏览器冒烟测试（零 npm 依赖）
   ------------------------------------------------------------
   只用 Node 22+ 内置模块（fetch / WebSocket / child_process）通过 Chrome DevTools
   Protocol 驱动本机 Chrome / Edge / Chromium。测试对象是 file:// 下的真实页面。

   运行：node tests/browser-smoke.mjs
   指定浏览器：BROWSER_BIN=/path/to/chrome node tests/browser-smoke.mjs

   覆盖：
   1) 全部页面 × 多档视口（含 320/360/375/390px，并展开所有 details）
      不出现文档级横向溢出、JS 异常或重复的复制按钮可访问名；预览区标题
      都带 role="presentation" 且不泄漏 § 前缀/下边框；
   2) 练习场：持久化、模板恢复、运行时错误回报、启发式结构提示，
      8 个模板在手机宽度（316/277/222px）的预览框里不横向溢出；
   3) 学习进度：计数、持久化、跨标签 storage 同步、全部完成、重置；
   4) 速查表：关键字筛选、计数、无结果状态，筛选时保留翻页条；
   5) 打印前展开答案 / 之后恢复、JS 过渡页演示按钮；
   6) 内容回归：css2 子代演示的预览与源码一致、devtools 练习答案包含
      清理 margin 的步骤、css5 各练习答案在窄预览里不溢出、css4 演示换行与
      卡片盒模型、低对比度示例修正、project 参考答案的三列笔记卡片；
   7) 深色模式下白底预览内的链接/表格标题/说明文字，以及普通验收说明的对比度。
   ============================================================ */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pageUrl = (name) => pathToFileURL(path.join(ROOT, name)).href;

function findBrowser() {
  if (process.env.BROWSER_BIN) return process.env.BROWSER_BIN;
  const candidates = [];
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:/Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:/Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    candidates.push(
      `${pf86}/Microsoft/Edge/Application/msedge.exe`,
      `${pf}/Microsoft/Edge/Application/msedge.exe`,
      `${pf}/Google/Chrome/Application/chrome.exe`,
      `${pf86}/Google/Chrome/Application/chrome.exe`,
      `${local}/Google/Chrome/Application/chrome.exe`,
      `${local}/Chromium/Application/chrome.exe`,
    );
    for (const c of candidates) if (fs.existsSync(c)) return c;
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    );
    for (const c of candidates) if (fs.existsSync(c)) return c;
  } else {
    for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"]) {
      const r = spawnSync("which", [name], { encoding: "utf8" });
      if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
    }
  }
  throw new Error("找不到 Chrome / Edge / Chromium；请设置 BROWSER_BIN 指向可执行文件。");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function launch() {
  const binary = findBrowser();
  const port = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tutorial-smoke-"));
  const args = [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-component-update", "--disable-features=Translate,msEdgeSidebarV2,msEdgeFirstRunExperience",
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1280,900",
  ];
  if (process.platform === "linux") args.push("--no-sandbox", "--disable-dev-shm-usage");
  args.push("about:blank");
  const proc = spawn(binary, args, { stdio: "ignore" });

  let version = null;
  for (let i = 0; i < 100 && !version; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) version = await r.json();
    } catch { /* 浏览器还没准备好 */ }
    if (!version) await sleep(150);
  }
  if (!version) {
    proc.kill();
    throw new Error(`浏览器没有在端口 ${port} 启动：${binary}`);
  }

  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  const events = [];
  const interesting = new Set(["Runtime.exceptionThrown", "Runtime.consoleAPICalled", "Log.entryAdded", "Network.loadingFailed"]);

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (p) { pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
      return;
    }
    if (interesting.has(msg.method)) events.push(msg);
    const set = listeners.get(msg.method);
    if (set) for (const fn of [...set]) fn(msg.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const once = (method) => new Promise((resolve) => {
    const fn = (params) => { listeners.get(method).delete(fn); resolve(params); };
    if (!listeners.has(method)) listeners.set(method, new Set());
    listeners.get(method).add(fn);
  });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  // 测试里自动确认 confirm()，并记录弹出过的提示文案。
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__smokeDialogs = []; window.confirm = function (m) { window.__smokeDialogs.push(String(m)); return true; };`,
  });

  const browser = {
    events,
    send,
    async viewport(width, height, mobile = false) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    },
    async goto(url, wait = 180) {
      events.length = 0;
      const loaded = once("Page.loadEventFired");
      await send("Page.navigate", { url });
      await Promise.race([loaded, sleep(8000)]);
      await sleep(wait);
    },
    async reload(wait = 180) {
      events.length = 0;
      const loaded = once("Page.loadEventFired");
      await send("Page.reload", { ignoreCache: true });
      await Promise.race([loaded, sleep(8000)]);
      await sleep(wait);
    },
    async evaluate(expression) {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) {
        throw new Error("evaluate failed: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)).slice(0, 600));
      }
      return r.result.value;
    },
    problems() {
      const out = [];
      for (const e of events) {
        if (e.method === "Runtime.exceptionThrown") out.push("exception: " + (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text));
        if (e.method === "Runtime.consoleAPICalled" && e.params.type === "error") out.push("console.error: " + e.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
        if (e.method === "Log.entryAdded" && e.params.entry.level === "error") out.push("log.error: " + e.params.entry.text);
        if (e.method === "Network.loadingFailed" && !e.params.canceled) out.push("network: " + e.params.errorText);
      }
      return out.map((s) => s.replace(/\s+/g, " ").slice(0, 260));
    },
    async close() {
      try { await send("Browser.close"); } catch { /* ignore */ }
      try { ws.close(); } catch { /* ignore */ }
      await sleep(300);
      try { proc.kill(); } catch { /* ignore */ }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    },
  };
  await browser.viewport(1280, 900, false);
  return browser;
}

/* ---------- 轻量测试记录器 ---------- */
const failures = [];
let total = 0;
function check(name, ok, detail = "") {
  total++;
  if (ok) { console.log(`  ok    ${name}`); return; }
  failures.push(name);
  console.log(`  FAIL  ${name}${detail ? "\n        " + detail : ""}`);
}
function group(label) { console.log(`\n# ${label}`); }

/* 把一段完整 HTML 放进当前页面的 iframe，模拟练习场“空白模板”的干净环境。 */
async function renderInFrame(b, srcdoc, width, height = 600) {
  await b.evaluate(`new Promise((resolve) => {
    const old = document.getElementById('__smoke_frame');
    if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = '__smoke_frame';
    f.style.cssText = 'position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0;z-index:99999;background:#fff';
    f.addEventListener('load', () => setTimeout(() => resolve(true), 100), { once: true });
    document.body.appendChild(f);
    f.srcdoc = ${JSON.stringify(srcdoc)};
  })`);
}
const frameEval = (b, fnSource) => b.evaluate(`(() => { const w = document.getElementById('__smoke_frame').contentWindow; const d = w.document; return (${fnSource})(); })()`);

/* WCAG 相对亮度对比度：只接受 rgb(r, g, b) / rgba(r, g, b, a)，背景需为不透明。 */
function contrastRatio(fg, bg) {
  const parse = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = (rgb) => {
    const [r, g, b2] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const a = lum(parse(fg)), b2 = lum(parse(bg));
  return (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05);
}

const b = await launch();
try {
  const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
  const widths = [1280, 768, 414, 390, 375, 360, 320];

  // ============================================================
  group("1. 全部页面：窄屏溢出、脚本异常、导航注入、复制按钮可访问名");
  await b.goto(pageUrl("index.html"), 200);
  await b.evaluate("try { localStorage.clear(); } catch (e) {}");
  check("发现 20 个页面", pages.length === 20, `实际 ${pages.length}: ${pages.join(",")}`);

  for (const w of widths) {
    await b.viewport(w, 860, w <= 480);
    const overflow = [];
    const innerLeaks = [];
    const jsErrors = [];
    const navProblems = [];
    const dupLabels = [];
    const previewHeads = [];
    for (const page of pages) {
      await b.goto(pageUrl(page), 140);
      const r = await b.evaluate(`(() => {
        document.querySelectorAll('details').forEach((d) => { d.open = true; });
        const de = document.documentElement;
        const labels = [...document.querySelectorAll('.copy-btn')].map((btn) => btn.getAttribute('aria-label'));
        const active = [...document.querySelectorAll('#topnav a.active')].map((a) => a.textContent).join(',');
        // 内层容器泄漏：自身 overflow-x 可见，却有未裁剪的后代元素伸出自己的边框盒
        // （例如预览框被固定宽度撑破）。pre 内部的滚动、绝对定位装饰、被滚动容器裁剪的元素跳过。
        const leaks = [];
        const nameOf = (el) => {
          let name = el.tagName.toLowerCase();
          if (el.id) name += '#' + el.id;
          if (typeof el.className === 'string' && el.className.trim()) name += '.' + el.className.trim().split(/\\s+/).join('.');
          return name;
        };
        for (const el of document.querySelectorAll('main.content *')) {
          if (el.closest('pre') || /^(INPUT|SELECT|TEXTAREA|BUTTON|IMG|BR|HR|SCRIPT|STYLE)$/.test(el.tagName)) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.overflowX !== 'visible') continue;
          if (cs.position === 'absolute' || cs.position === 'fixed') continue;
          const er = el.getBoundingClientRect();
          if (er.width < 1 || er.height < 1) continue;
          for (const c of el.querySelectorAll('*')) {
            if (c.closest('pre') || /^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName)) continue;
            const ccs = getComputedStyle(c);
            if (ccs.display === 'none' || ccs.visibility === 'hidden') continue;
            if (ccs.position === 'absolute' || ccs.position === 'fixed') continue;
            const cr = c.getBoundingClientRect();
            if (cr.width < 1 || cr.height < 1) continue;
            if (cr.right <= er.right + 1 && cr.left >= er.left - 1) continue;
            let clipped = false;
            for (let p = c.parentElement; p && p !== el; p = p.parentElement) {
              const pcs = getComputedStyle(p);
              if (pcs.overflowX !== 'visible' && pcs.overflowX !== 'clip') { clipped = true; break; }
            }
            if (!clipped) { leaks.push(nameOf(el) + ' 被 ' + nameOf(c) + ' 伸出 ' + Math.round(Math.max(cr.right - er.right, er.left - cr.left)) + 'px'); break; }
          }
        }
        return {
          sw: de.scrollWidth, cw: de.clientWidth, leaks,
          labels, uniqueLabels: new Set(labels).size,
          preCodes: document.querySelectorAll('pre > code').length,
          copyBtns: labels.length,
          hasNav: !!document.querySelector('#topnav nav a'),
          hasSkip: document.body.firstElementChild && document.body.firstElementChild.classList.contains('skip-link'),
          active,
          exposedHeads: [...document.querySelectorAll('.ans-view h1,.ans-view h2,.ans-view h3,.ans-view h4,.ans-view h5,.ans-view h6,.demo-view h1,.demo-view h2,.demo-view h3,.demo-view h4,.demo-view h5,.demo-view h6,.demo h1,.demo h2,.demo h3,.demo h4,.demo h5,.demo h6')].filter((h) => h.getAttribute('role') !== 'presentation').map((h) => h.tagName + ':' + h.textContent.trim().slice(0, 12)),
          leakedDeco: [...document.querySelectorAll('.ans-view h2, .demo-view h2, .demo h2')].filter((h) => getComputedStyle(h, '::before').content !== 'none').length + [...document.querySelectorAll('.ans-view h1, .demo-view h1, .demo h1')].filter((h) => getComputedStyle(h).borderBottomWidth !== '0px').length,
        };
      })()`);
      if (r.sw > r.cw + 1) overflow.push(`${page} ${r.sw}>${r.cw}`);
      if (r.leaks.length) innerLeaks.push(`${page}: ${r.leaks.slice(0, 4).join(", ")}`);
      const errs = b.problems();
      if (errs.length) jsErrors.push(`${page}: ${errs.join(" | ")}`);
      if (!r.hasNav || !r.hasSkip) navProblems.push(`${page}: nav=${r.hasNav} skip=${r.hasSkip}`);
      if (r.uniqueLabels !== r.copyBtns) dupLabels.push(`${page}: ${r.copyBtns} 个按钮只有 ${r.uniqueLabels} 个不同名称`);
      if (r.copyBtns !== r.preCodes) navProblems.push(`${page}: copy=${r.copyBtns} pre>code=${r.preCodes}`);
      if (w === 1280 && r.active === "") navProblems.push(`${page}: 当前页没有高亮`);
      if (r.exposedHeads.length || r.leakedDeco) previewHeads.push(`${page}: ${r.exposedHeads.join(",")}${r.leakedDeco ? " 品牌化装饰泄漏=" + r.leakedDeco : ""}`);
    }
    check(`@${w}px：${pages.length} 页展开全部答案后无文档级横向溢出`, overflow.length === 0, overflow.join("; "));
    check(`@${w}px：预览框/演示容器内部也没有内容撑破盒子（overflow-x:visible）`, innerLeaks.length === 0, innerLeaks.slice(0, 6).join("; "));
    check(`@${w}px：无 JS 异常 / 控制台错误 / 资源加载失败`, jsErrors.length === 0, jsErrors.slice(0, 3).join("; "));
    check(`@${w}px：导航与复制按钮注入完整`, navProblems.length === 0, navProblems.slice(0, 4).join("; "));
    if (w === 1280) check("复制按钮的 aria-label 全页唯一", dupLabels.length === 0, dupLabels.join("; "));
    if (w === 1280) check("预览区标题不进入文档大纲（role=presentation）且不泄漏 § 前缀/下边框", previewHeads.length === 0, previewHeads.join("; "));
  }

  // ============================================================
  group("2. 练习场 playground.html");
  await b.viewport(1280, 900, false);
  await b.goto(pageUrl("playground.html"), 450);
  await b.evaluate("localStorage.clear()");
  await b.reload(500);
  let r = await b.evaluate(`(() => { const c = document.getElementById('pg-code'); const f = document.getElementById('pg-frame'); return { value: c.value, status: document.getElementById('pg-status').textContent, srcdoc: f.getAttribute('srcdoc').slice(0, 150) }; })()`);
  check("首次打开载入盒模型模板并实时渲染", r.value.includes(".outer") && r.status.includes("已实时渲染"), JSON.stringify({ value: r.value.slice(0, 30), status: r.status }));
  check("预览文档注入 doctype 与错误监听", r.srcdoc.startsWith('<!DOCTYPE html><script>window.addEventListener("error"'), r.srcdoc.slice(0, 80));

  await b.evaluate(`(() => { const c = document.getElementById('pg-code'); c.value = '<h1>Hi</h1>\\n<style>h1{color:red}</style>'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(180);
  r = await b.evaluate(`(() => ({ status: document.getElementById('pg-status').textContent, stored: Object.keys(localStorage).map((k) => localStorage.getItem(k)).find((v) => v && v.includes('<h1>Hi</h1>')) || null }))()`);
  check("输入后实时渲染并写入 localStorage", r.status.includes("已实时渲染") && !!r.stored, JSON.stringify(r).slice(0, 160));
  await b.reload(450);
  r = await b.evaluate("document.getElementById('pg-code').value");
  check("刷新后恢复上次代码", r === "<h1>Hi</h1>\n<style>h1{color:red}</style>", JSON.stringify(r));

  await b.evaluate(`(() => { const c = document.getElementById('pg-code'); c.value = '<' + 'script>throw new Error("boom")<' + '/script><h1>x</h1>'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(550);
  r = await b.evaluate(`(() => ({ status: document.getElementById('pg-status').textContent, cls: document.getElementById('pg-status').className }))()`);
  check("沙箱 iframe 的运行时报错回传到状态栏", r.status.includes("运行时报错") && r.status.includes("boom") && r.cls.includes("err"), JSON.stringify(r));

  await b.evaluate(`(() => { const c = document.getElementById('pg-code'); c.value = '<div><span></div>'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(900);
  r = await b.evaluate("document.getElementById('pg-status').textContent");
  check("启发式检查提示未闭合的 <span>", r.includes("结构提示") && r.includes("span"), r);

  r = await b.evaluate(`(() => {
    const c = document.getElementById('pg-code');
    c.value = 'USER CODE 123';
    c.dispatchEvent(new Event('input', { bubbles: true }));
    const undo = document.getElementById('pg-undo-template');
    document.querySelector('[data-tpl="flex"]').click();
    const afterFlex = c.value;
    const visibleAfterOverwrite = !undo.hidden;
    document.querySelector('[data-tpl="grid"]').click();
    undo.click();
    return { afterFlex, visibleAfterOverwrite, restored: c.value, hiddenAfterUndo: undo.hidden, dialogs: window.__smokeDialogs.slice(), status: document.getElementById('pg-status').textContent };
  })()`);
  check("载入模板前确认、保留并恢复用户代码（连续切模板不覆盖恢复点）",
    r.afterFlex.includes("display: flex") && r.visibleAfterOverwrite && r.restored === "USER CODE 123" && r.hiddenAfterUndo && r.dialogs.length === 2,
    JSON.stringify(r).slice(0, 380));

  // 2b) 8 个模板放进手机宽度的预览框（414/375/320px 视口实测 iframe 宽 316/277/222px）也不能横向溢出。
  const tplNames = await b.evaluate("Object.keys(window.templates)");
  const tplCodes = await b.evaluate("JSON.stringify(window.templates)");
  const tplMap = JSON.parse(tplCodes);
  for (const w of [316, 277, 222]) {
    const overflowing = [];
    for (const name of tplNames) {
      await renderInFrame(b, `<!DOCTYPE html>${tplMap[name]}`, w, 500);
      const rr = await frameEval(b, "() => ({ doc: d.documentElement.scrollWidth, view: w.innerWidth })");
      if (rr.doc > rr.view) overflowing.push(`${name}:${rr.doc}>${rr.view}`);
    }
    check(`练习场 ${tplNames.length} 个模板在 ${w}px 宽的预览框里无横向溢出`, tplNames.length === 8 && overflowing.length === 0, overflowing.join(", "));
  }
  await b.evaluate("document.getElementById('__smoke_frame')?.remove()");

  // ============================================================
  group("3. 学习进度 progress.html");
  await b.goto(pageUrl("progress.html"), 350);
  await b.evaluate("localStorage.clear()");
  await b.reload(350);
  const expected = await b.evaluate("window.__tutorialNavItems.filter((i) => i.check).length");
  r = await b.evaluate(`(() => ({ items: document.querySelectorAll('.prog-item').length, label: document.getElementById('prog-label').textContent, next: document.getElementById('prog-next').textContent }))()`);
  check("章节清单来自 navItems 的 check 项", expected === 16 && r.items === expected && r.label.includes(`0 / ${expected}`), JSON.stringify({ expected, items: r.items, label: r.label }));
  await b.evaluate("document.querySelectorAll('.prog-item input')[0].click()");
  await sleep(80);
  r = await b.evaluate(`(() => ({ label: document.getElementById('prog-label').textContent, next: document.getElementById('prog-next').textContent, stored: localStorage.getItem('prog-v1'), now: document.querySelector('[role=progressbar]').getAttribute('aria-valuenow') }))()`);
  check("勾选第一章：计数、百分比、存储、下一步入口同步", r.label.includes(`1 / ${expected}`) && r.next.includes("HTML 2") && r.stored === '["html1.html"]' && r.now === "6", JSON.stringify(r));
  await b.reload(350);
  r = await b.evaluate(`(() => ({ label: document.getElementById('prog-label').textContent, first: document.querySelectorAll('.prog-item input')[0].checked }))()`);
  check("进度刷新后保留", r.label.includes(`1 / ${expected}`) && r.first, JSON.stringify(r));
  await b.evaluate(`(() => { localStorage.setItem('prog-v1', JSON.stringify(['css1.html', 'js1.html'])); window.dispatchEvent(new StorageEvent('storage', { key: 'prog-v1', newValue: localStorage.getItem('prog-v1') })); })()`);
  await sleep(100);
  r = await b.evaluate(`(() => ({ label: document.getElementById('prog-label').textContent, checked: [...document.querySelectorAll('.prog-item input')].filter((c) => c.checked).length, next: document.getElementById('prog-next').textContent }))()`);
  check("其他标签页更新 storage 后本页同步", r.label.includes(`2 / ${expected}`) && r.checked === 2 && r.next.includes("HTML 1"), JSON.stringify(r));
  r = await b.evaluate(`(() => { document.querySelectorAll('.prog-item input').forEach((cb) => { if (!cb.checked) cb.click(); }); return { label: document.getElementById('prog-label').textContent, done: document.getElementById('prog-done').style.display, next: document.getElementById('prog-next').textContent, width: document.getElementById('prog-fill').style.width, now: document.querySelector('[role=progressbar]').getAttribute('aria-valuenow') }; })()`);
  check("全部完成：100%、提示与进度条 ARIA 同步", r.label.includes(`${expected} / ${expected}`) && r.label.includes("100%") && r.done === "block" && r.width === "100%" && r.now === "100", JSON.stringify(r));
  r = await b.evaluate(`(() => { document.getElementById('prog-reset').click(); return { label: document.getElementById('prog-label').textContent, stored: localStorage.getItem('prog-v1'), dialog: window.__smokeDialogs.slice(-1)[0] }; })()`);
  check("重置会确认并清空", r.label.includes(`0 / ${expected}`) && r.stored === "[]" && /清空/.test(r.dialog || ""), JSON.stringify(r));

  // ============================================================
  group("4. 速查表 cheatsheet.html");
  await b.goto(pageUrl("cheatsheet.html"), 350);
  const search = async (q) => {
    await b.evaluate(`(() => { const i = document.getElementById('cs-search'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(300);
    return b.evaluate(`(() => { const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; return { count: document.getElementById('cs-count').textContent, rows: [...document.querySelectorAll('main.content table.doc tr')].filter(vis).length, sections: [...document.querySelectorAll('main.content > h2[id]')].filter(vis).map((h) => h.id), sideLinks: [...document.querySelectorAll('.sidenav a')].filter(vis).length, pager: vis(document.getElementById('pager')), keypoints: [...document.querySelectorAll('.keypoint')].filter(vis).length }; })()`);
  };
  r = await search("z-index");
  check("搜索 z-index 只保留 position 节并保留翻页条/收尾要点", r.count.includes("命中") && r.sections.length === 1 && r.sections[0] === "position" && r.pager && r.keypoints === 2, JSON.stringify(r));
  r = await search("FLEX");
  check("搜索大小写不敏感", r.count.includes("命中") && r.sections.includes("flex") && r.pager, JSON.stringify(r));
  r = await search("zzzz不存在");
  check("无匹配：计数提示、所有节和侧栏链接隐藏、翻页条仍在", r.count.includes("无匹配") && r.sections.length === 0 && r.sideLinks === 0 && r.pager && r.keypoints === 2, JSON.stringify(r));
  r = await search("");
  check("清空搜索恢复全部 10 个章节", r.count === "" && r.sections.length === 10 && r.rows > 80 && r.pager && r.keypoints === 2, JSON.stringify(r));

  // ============================================================
  group("5. 导航、打印、演示脚本");
  await b.goto(pageUrl("html1.html"), 300);
  r = await b.evaluate(`(() => { const skip = document.querySelector('.skip-link'); const main = document.getElementById('content'); skip.click(); const ds = [...document.querySelectorAll('details')]; window.dispatchEvent(new Event('beforeprint')); const openDuring = ds.filter((d) => d.open).length; window.dispatchEvent(new Event('afterprint')); return { focused: document.activeElement === main, first: document.body.firstElementChild === skip, n: ds.length, openDuring, openAfter: ds.filter((d) => d.open).length, headerVar: document.documentElement.style.getPropertyValue('--header-h') }; })()`);
  check("跳到正文是 body 第一个元素，点击后焦点进入 main", r.first && r.focused, JSON.stringify(r));
  check("beforeprint 展开全部答案，afterprint 恢复", r.n > 0 && r.openDuring === r.n && r.openAfter === 0, JSON.stringify(r));
  check("--header-h 按真实导航高度写回", r.headerVar === "95px", r.headerVar);

  await b.goto(pageUrl("js1.html"), 300);
  r = await b.evaluate(`(() => { const text = document.getElementById('jsdemo-text'), card = document.getElementById('jsdemo-card'); document.getElementById('jsdemo-btn').click(); const lit = card.classList.contains('lit'); const t1 = text.textContent; document.getElementById('jsdemo-reset').click(); const unlit = !card.classList.contains('lit'); const add = document.getElementById('jsdemo-add'), zero = document.getElementById('jsdemo-zero'), count = document.getElementById('jsdemo-count'); add.click(); add.click(); add.click(); const c1 = count.textContent; zero.click(); return { lit, unlit, t1, c1, c2: count.textContent }; })()`);
  check("JS 过渡页的点亮/复原/计数器按钮正常", r.lit && r.unlit && r.t1.includes("JS 改过我了") && r.c1 === "3" && r.c2 === "0", JSON.stringify(r));

  // ============================================================
  group("6. 内容回归：示例预览必须和示例代码一致");

  // 6.1 css2 子代选择器演示：把页面展示的源码真的渲染一遍，与右侧预览对比。
  await b.goto(pageUrl("css2.html"), 300);
  const snippet = await b.evaluate("document.querySelector('.demo-pair .demo-code pre code').textContent");
  const cut = snippet.indexOf('<div class="box">');
  check("css2 演示源码可拆成 CSS + HTML", cut > 0, snippet.slice(0, 120));
  await renderInFrame(b, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${snippet.slice(0, cut)}</style></head><body>${snippet.slice(cut)}</body></html>`, 600, 320);
  const probe = `() => { const ems = d.querySelectorAll('em'); const lis = d.querySelectorAll('li'); const cs = w.getComputedStyle; return { boxEmColor: cs(ems[0]).color, boxEmStyle: cs(ems[0]).fontStyle, outsideIsRed: cs(ems[1]).color === 'rgb(220, 38, 38)', outerBorder: cs(lis[0]).borderLeftWidth, innerBorder: cs(lis[1]).borderLeftWidth, outerPadding: cs(lis[0]).paddingLeft, innerPadding: cs(lis[1]).paddingLeft }; }`;
  const actual = await frameEval(b, probe);
  const shown = await b.evaluate(`(() => { const w = window, d = document; const ems = d.querySelectorAll('.demo-pair .demo-view em'); const lis = d.querySelectorAll('.demo-pair .demo-view li'); const cs = w.getComputedStyle; return { boxEmColor: cs(ems[0]).color, boxEmStyle: cs(ems[0]).fontStyle, outsideIsRed: cs(ems[1]).color === 'rgb(220, 38, 38)', outerBorder: cs(lis[0]).borderLeftWidth, innerBorder: cs(lis[1]).borderLeftWidth, outerPadding: cs(lis[0]).paddingLeft, innerPadding: cs(lis[1]).paddingLeft }; })()`);
  check("css2 右侧预览与源码实际渲染完全一致（颜色/斜体/边框/padding）", JSON.stringify(actual) === JSON.stringify(shown), `源码渲染=${JSON.stringify(actual)} 预览=${JSON.stringify(shown)}`);
  check("css2 内层 li 不会被外层 .menu > li 命中", actual.innerBorder === "0px" && actual.innerPadding === "0px" && actual.outerBorder === "4px" && actual.outerPadding === "8px", JSON.stringify(actual));

  // 6.2 devtools 练习答案必须提醒移除原 margin。
  await b.goto(pageUrl("devtools.html"), 300);
  const devAnswer = await b.evaluate(`(() => { const q = [...document.querySelectorAll('.quiz')].find((x) => (x.querySelector('.quiz-title') || {}).textContent.includes('找出这些卡片')); return q ? q.querySelector('details.ans').textContent.replace(/\\s+/g, ' ') : ''; })()`);
  check("devtools 卡片间距答案说明了清零原 margin（否则 80px≠40px）", /margin:\s*20px 0/.test(devAnswer) && /margin:\s*0/.test(devAnswer) && devAnswer.includes("80px"), devAnswer.slice(0, 240));

  // 6.3 css5 仪表盘答案：在练习场手机预览宽度（约 222–300px）下不横向溢出。
  await b.goto(pageUrl("css5.html"), 300);
  const dash = await b.evaluate(`(() => { const q = [...document.querySelectorAll('.quiz')].find((x) => (x.querySelector('.quiz-title') || {}).textContent.includes('研究工具仪表盘')); return q.querySelector('details.ans pre code').textContent; })()`);
  let widest = 0;
  for (const w of [222, 277, 322, 400, 640]) {
    await renderInFrame(b, `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${dash}</body></html>`, w, 900);
    const rr = await frameEval(b, `() => ({ doc: d.documentElement.scrollWidth, view: w.innerWidth, grid: w.getComputedStyle(d.querySelector('.dash')).gridTemplateColumns })`);
    widest = Math.max(widest, rr.doc - rr.view);
    check(`css5 仪表盘答案 @${w}px 无横向溢出`, rr.doc <= rr.view, JSON.stringify(rr));
  }
  check("css5 仪表盘答案最宽溢出量 <= 0", widest <= 0, `overflow=${widest}px`);
  r = await b.evaluate(`(() => { const p = [...document.querySelectorAll('.ans-view .prev-dash')]; return p.length; })()`);
  check("css5 仪表盘预览使用响应式类（不依赖 overflow-x:auto）", r === 1 && !(await b.evaluate("document.querySelector('.ans-view .prev-dash').getAttribute('style')")));
  // 同一页的方法卡与圣杯布局答案，在练习场手机预览宽度（约 222/277/322px）下也不能横向溢出。
  for (const titlePart of ["定义你的第一个网格", "圣杯布局"]) {
    const code = await b.evaluate(`(() => { const q = [...document.querySelectorAll('.quiz')].find((x) => (x.querySelector('.quiz-title') || {}).textContent.includes(${JSON.stringify(titlePart)})); return q.querySelector('details.ans pre code').textContent; })()`);
    for (const w of [222, 277, 322]) {
      await renderInFrame(b, `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${code}</body></html>`, w, 900);
      const rr = await frameEval(b, `() => ({ doc: d.documentElement.scrollWidth, view: w.innerWidth })`);
      check(`css5「${titlePart}」答案 @${w}px 无横向溢出`, rr.doc <= rr.view, JSON.stringify(rr));
    }
  }
  await b.evaluate("document.getElementById('__smoke_frame')?.remove()");

  // 6.4 css4 的 flex-wrap 演示在桌面宽度应真的换行；星标卡片宽 280（含 padding/border）。
  await b.goto(pageUrl("css4.html"), 300);
  r = await b.evaluate(`(() => { const fx = [...document.querySelectorAll('.fx')].find((el) => el.textContent.includes('卡 1')); const rows = new Set([...fx.children].map((c) => Math.round(c.getBoundingClientRect().top))).size; return { rows, wrap: getComputedStyle(fx).flexWrap }; })()`);
  check("css4 flex-wrap 演示在 1280px 桌面宽度下换行（>=2 行）", r.wrap === "wrap" && r.rows >= 2, JSON.stringify(r));
  const star = await b.evaluate(`(() => { const q = [...document.querySelectorAll('.quiz')].find((x) => (x.querySelector('.quiz-title') || {}).textContent.includes('卡片角标')); return q.querySelector('details.ans pre code').textContent; })()`);
  await renderInFrame(b, `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${star}</body></html>`, 500, 400);
  r = await frameEval(b, `() => { const c = d.querySelector('.card'); return { width: Math.round(c.getBoundingClientRect().width), box: w.getComputedStyle(c).boxSizing }; }`);
  check("css4 星标卡片在练习场默认 content-box 下仍是 280px 宽（box-sizing:border-box）", r.width === 280 && r.box === "border-box", JSON.stringify(r));
  const login = await b.evaluate(`(() => { const q = [...document.querySelectorAll('.quiz')].find((x) => (x.querySelector('.quiz-title') || {}).textContent.includes('居中登录卡')); return q.querySelector('details.ans pre code').textContent; })()`);
  check("css4 登录卡答案的输入框有 label / id / name（不只是 placeholder）", /<label for="login-user">/.test(login) && /id="login-user"/.test(login) && /name="username"/.test(login), login.slice(0, 160));
  for (const w of [222, 277]) {
    await renderInFrame(b, `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${login}</body></html>`, w, 500);
    r = await frameEval(b, `() => ({ doc: d.documentElement.scrollWidth, view: w.innerWidth, label: !!d.querySelector('label[for="login-user"]') })`);
    check(`css4 登录卡答案 @${w}px 无横向溢出且 label 关联存在`, r.doc <= r.view && r.label, JSON.stringify(r));
  }
  await b.evaluate("document.getElementById('__smoke_frame')?.remove()");

  // 6.5 低对比度示例：预览里的白字必须达到正文 4.5:1。
  await b.goto(pageUrl("css6.html"), 300);
  r = await b.evaluate(`(() => { const el = [...document.querySelectorAll('.ans-view span')].find((s) => s.textContent.trim() === '显著'); const cs = getComputedStyle(el); return { color: cs.color, bg: cs.backgroundColor, size: cs.fontSize }; })()`);
  check("css6 小标签预览（12px 白字/深绿底）对比度 >= 4.5:1", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);
  await b.goto(pageUrl("css5.html"), 300);
  r = await b.evaluate(`(() => { const cs = getComputedStyle(document.querySelector('.prev-methods > div')); return { color: cs.color, bg: cs.backgroundColor }; })()`);
  check("css5 方法卡预览（白字/深绿底）对比度 >= 4.5:1", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);
  await b.goto(pageUrl("css3.html"), 300);
  await b.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })");
  r = await b.evaluate(`(() => { const el = [...document.querySelectorAll('.ans-view span')].find((s) => s.textContent.trim() === '三' && s.style.backgroundColor); const cs = getComputedStyle(el); return { color: cs.color, bg: cs.backgroundColor }; })()`);
  check("css3 橙色 chip 预览（白字/深橙底）对比度 >= 4.5:1", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);

  // 6.5b a11y.html 练习答案：不再把“form 没有 action/method”当作无障碍缺陷。
  await b.goto(pageUrl("a11y.html"), 300);
  const a11yAnswer = await b.evaluate(`(() => { const d = document.querySelector('.ans-view') ? null : document.querySelector('.quiz details.ans'); return d ? d.textContent.replace(/\\s+/g, ' ') : ''; })()`);
  check("a11y 表单体检答案改为缺 name/autocomplete，并说明默认 GET 不是错误", a11yAnswer.includes("name") && a11yAnswer.includes("不是错误") && !a11yAnswer.includes("无提交方式"), a11yAnswer.slice(0, 200));

  // 6.6 project.html 参考答案：769–1000px（主体仍是双栏）时三张笔记卡保持一排。
  await b.goto(pageUrl("project.html"), 300);
  const proj = await b.evaluate(`(() => { const ds = [...document.querySelectorAll('details.answer')]; return { html: ds[0].querySelector('pre code').textContent, css: ds[1].querySelector('pre code').textContent }; })()`);
  const combined = proj.html.replace("</head>", `<style>\n${proj.css}\n</style>\n</head>`);
  for (const w of [769, 820, 900, 1000]) {
    await renderInFrame(b, combined, w, 900);
    const rr = await frameEval(b, `() => { const cards = [...d.querySelectorAll('.note-grid .card')]; const rows = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size; const tracks = w.getComputedStyle(d.querySelector('.note-grid')).gridTemplateColumns.split(' '); const cols = tracks.filter((t) => parseFloat(t) > 0).length; return { rows, cols, tracks: tracks.join(' '), widths: cards.map((c) => Math.round(c.getBoundingClientRect().width)), doc: d.documentElement.scrollWidth, view: w.innerWidth }; }`);
    check(`project 参考答案 @${w}px：三张笔记卡同一排且不溢出`, rr.rows === 1 && rr.cols === 3 && rr.doc <= rr.view, JSON.stringify(rr));
  }
  await b.evaluate("document.getElementById('__smoke_frame')?.remove()");

  // ============================================================
  group("7. 深色模式：白底预览与普通说明文字的对比度");
  await b.viewport(1280, 900, false);
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await b.goto(pageUrl("css1.html"), 300);
  r = await b.evaluate(`(() => { const darkBg = getComputedStyle(document.body).backgroundColor; const note = [...document.querySelectorAll('.ans-note')].find((el) => !el.closest('.ans-view')); const cs = getComputedStyle(note); return { darkBg, color: cs.color, text: note.textContent.slice(0, 20) }; })()`);
  check("深色模式生效且练习框内的验收说明使用跟随主题的浅灰（不是预览框专用深灰）", /rgb\(15, 23, 42\)|rgb\(30, 41, 59\)/.test(r.darkBg) && contrastRatio(r.color, r.darkBg) >= 4.5, JSON.stringify({ ...r, ratio: contrastRatio(r.color, r.darkBg).toFixed(2) }));
  await b.goto(pageUrl("css2.html"), 300);
  r = await b.evaluate(`(() => { const cap = document.querySelector('.demo table.doc caption'); const view = getComputedStyle(document.querySelector('.demo')); const cs = getComputedStyle(cap); return { color: cs.color, bg: view.backgroundColor }; })()`);
  check("深色模式下白底预览里的表格 caption 仍为深色文字（>= 4.5:1）", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);
  await b.goto(pageUrl("html2.html"), 300);
  await b.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })");
  r = await b.evaluate(`(() => { const a = document.querySelector('.ans-view a'); const cs = getComputedStyle(a); const bg = getComputedStyle(a.closest('.ans-view')).backgroundColor; return { color: cs.color, bg, text: a.textContent }; })()`);
  check("深色模式下白底预览里的链接仍是可读的深蓝（>= 4.5:1）", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);
  r = await b.evaluate(`(() => { const note = document.querySelector('.ans-view .ans-note'); const cs = getComputedStyle(note); const bg = getComputedStyle(note.closest('.ans-view')).backgroundColor; return { color: cs.color, bg }; })()`);
  check("深色模式下白底预览里的说明文字仍是深灰（>= 4.5:1）", contrastRatio(r.color, r.bg) >= 4.5, `${JSON.stringify(r)} ratio=${contrastRatio(r.color, r.bg).toFixed(2)}`);
  await b.send("Emulation.setEmulatedMedia", { features: [] });
} finally {
  await b.close();
}

console.log(`\n${total - failures.length}/${total} 项通过`);
if (failures.length) {
  console.log("失败项：\n - " + failures.join("\n - "));
  process.exitCode = 1;
}
