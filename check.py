"""教程站静态检查：内链/锚点/单h1/img alt/nav.js 语法。

用法：python check.py（退出码非零=有错，CI 可直接用）
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
errors = []
warnings = []

pages = sorted(BASE.glob("*.html"))
page_names = {p.name for p in pages}

# 全站 id 表（去 script 后再扫，避免模板字符串里的假 id）
# id 只从"标签属性"里提取（<tag ... id="...">），正文/代码示例里讲解语法的
# `id="xxx"` 字样不是真实锚点，不算数。
ID_ATTR_RE = re.compile(r"<[a-zA-Z][^>]*\bid\s*=\s*\"([^\"]+)\"")
ids_by_page = {}
dup_ids = {}
for p in pages:
    text = p.read_text(encoding="utf-8")
    noscript = re.sub(r"<script[\s\S]*?</script>", "", text, flags=re.IGNORECASE)
    found = ID_ATTR_RE.findall(noscript)
    dup = sorted({i for i in found if found.count(i) > 1})
    if dup:
        dup_ids[p.name] = dup
    ids_by_page[p.name] = set(found)

for p in pages:
    text = p.read_text(encoding="utf-8")
    noscript = re.sub(r"<script[\s\S]*?</script>", "", text, flags=re.IGNORECASE)
    # <code> 里的是教学示例（如 href="../index.html" 的写法演示），不是真链接，先剔除
    body = re.sub(r"<code[\s\S]*?</code>", "", noscript, flags=re.IGNORECASE)

    # 1) 每页恰好一个真正的 h1（script 内容已剔除，练习场模板不算）
    h1s = re.findall(r"<h1[ >]", noscript, flags=re.IGNORECASE)
    if len(h1s) != 1:
        errors.append(f"{p.name}: h1 有 {len(h1s)} 个，应为 1")

    # 2) img 必须有 alt
    for img in re.findall(r"<img\b[^>]*>", body, flags=re.IGNORECASE):
        if not re.search(r'alt="[^"]*"', img):
            errors.append(f"{p.name}: img 缺 alt: {img[:60]}")

    # 3) 内链与锚点
    for m in re.finditer(r'href="([^"]+)"', body):
        href = m.group(1)
        if href.startswith(("http", "mailto:", "#", "data:")):
            if href.startswith("#"):
                if len(href) > 1 and href[1:] not in ids_by_page[p.name]:
                    errors.append(f"{p.name}: 锚点 #{href[1:]} 不存在")
            continue
        target, _, frag = href.partition("#")
        if not target or not target.endswith(".html"):
            continue  # 样式/脚本/图片引用不归本脚本管，只查站内页面互链
        if target not in page_names:
            errors.append(f"{p.name}: 内链 {target} 文件不存在")
        elif frag and target in page_names and frag not in ids_by_page[target]:
            errors.append(f"{p.name}: 锚点 {target}#{frag} 不存在")

    # 5) 同页 id 不得重复（锚点跳转和 aria-controls 都依赖 id 唯一）
    if p.name in dup_ids:
        errors.append(f"{p.name}: 重复 id: {dup_ids[p.name]}")

    # 6) nav.js 翻页链覆盖：正文页必须在 pageOrder 里（读 nav.js 数据太重，只查 pager 占位）
    if p.name not in ("index.html",) and 'id="pager"' not in noscript and p.name not in (
        "playground.html", "progress.html", "cheatsheet.html",
    ):
        warnings.append(f"{p.name}: 没有 pager 占位（翻页链可能漏了它）")

# 6) nav.js 语法
if shutil.which("node"):
    r = subprocess.run(["node", "--check", str(BASE / "nav.js")], capture_output=True, text=True)
    if r.returncode != 0:
        errors.append(f"nav.js 语法错误:\n{r.stderr}")
else:
    warnings.append("没装 node，跳过 nav.js 语法检查")

print(f"扫了 {len(pages)} 页：错误 {len(errors)}，警告 {len(warnings)}")
for e in errors:
    print("  ERROR:", e)
for w in warnings:
    print("  WARN:", w)
sys.exit(1 if errors else 0)
