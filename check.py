#!/usr/bin/env python3
"""教程站静态检查（仅标准库）。

覆盖范围：文档头元数据、资源存在性、内链/锚点、单 h1、img alt、
重复 id/属性、标题层级、表格 caption/scope（警告）、表单 label（警告）、
target=_blank 的 rel、空链接（警告）、ARIA id 引用，以及 nav.js 与内联
脚本的 Node 语法检查。

用法：python check.py（退出码非零=有错误，警告不阻断提交）
"""

import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except (AttributeError, ValueError):
    pass

BASE = Path(__file__).resolve().parent
PAGES = sorted(BASE.glob("*.html"))
PAGE_NAMES = {p.name for p in PAGES}

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
OPTIONAL_END_TAGS = {
    "html", "head", "body", "p", "li", "dt", "dd", "option", "optgroup",
    "tr", "td", "th", "thead", "tbody", "tfoot", "colgroup", "caption",
}
HEADING_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
CONTROL_TAGS = {"input", "select", "textarea"}
ARIA_ID_ATTRS = (
    "aria-controls", "aria-labelledby", "aria-describedby",
    "aria-owns", "aria-activedescendant",
)
EXTERNAL_PREFIXES = ("http://", "https://", "//", "mailto:", "tel:", "data:")


def is_external(ref):
    """Return True for a URL that is not a local site resource."""
    value = (ref or "").strip().lower()
    return value.startswith(EXTERNAL_PREFIXES)


def line_of(parser):
    return parser.getpos()[0]


class PageParser(HTMLParser):
    """Collect enough structure to run the checks without a DOM dependency."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.template_depth = 0
        self.doctypes = []
        self.html_attrs = {}
        self.html_line = None
        self.charset = []
        self.viewport = []
        self.title_parts = []
        self.in_title = False
        self.title_line = None
        self.description = []
        self.stylesheet_links = []
        self.icon_links = []
        self.script_srcs = []
        self.inline_scripts = []
        self.in_script = False
        self.script_line = None
        self.script_text = []
        self.in_style = False
        self.style_line = None
        self.style_text = []
        self.anchors = []
        self.images = []
        self.ids = {}
        self.duplicate_attrs = []
        self.nesting_issues = []
        self.headings = []
        self.tables = []
        self.table_stack = []
        self.labels_for = set()
        self.controls = []
        self.aria_refs = []
        self.has_noscript = False
        self.header_depth = 0
        self.header_has_noscript = False
        self.external_style_refs = []

    def _attrs(self, attrs):
        result = {}
        for name, value in attrs:
            name = name.lower()
            if name in result:
                self.duplicate_attrs.append((line_of(self), name))
            else:
                result[name] = value if value is not None else ""
        return result

    def handle_decl(self, decl):
        self.doctypes.append(decl)

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        line = line_of(self)
        attrs_dict = self._attrs(attrs)

        # Content inside <template> is inert and should not create anchors or headings.
        if tag == "template":
            self.template_depth += 1
            return
        if self.template_depth:
            return

        if tag == "html":
            self.html_attrs = attrs_dict
            self.html_line = line
        elif tag == "meta":
            if "charset" in attrs_dict:
                self.charset.append((attrs_dict["charset"], line))
            if attrs_dict.get("name", "").strip().lower() == "viewport":
                self.viewport.append((attrs_dict.get("content", ""), line))
            if attrs_dict.get("name", "").strip().lower() == "description":
                self.description.append((attrs_dict.get("content", ""), line))
        elif tag == "title":
            self.in_title = True
            self.title_line = line
        elif tag == "style":
            self.in_style = True
            self.style_line = line
        elif tag == "link":
            rel = attrs_dict.get("rel", "").lower().split()
            href = attrs_dict.get("href", "")
            if "stylesheet" in rel:
                self.stylesheet_links.append((href, line))
            if "icon" in rel:
                self.icon_links.append((href, line))
            if any(key in rel for key in ("stylesheet", "icon", "preload")):
                self._note_style_urls(href, line)
        elif tag == "a":
            self.anchors.append({
                "href": attrs_dict.get("href") if "href" in attrs_dict else None,
                "target": attrs_dict.get("target", ""),
                "rel": attrs_dict.get("rel", ""),
                "line": line,
            })
        elif tag == "img":
            self.images.append({
                "src": attrs_dict.get("src", ""),
                "alt": "alt" in attrs_dict,
                "line": line,
            })
        elif tag == "script":
            src = attrs_dict.get("src", "")
            if src:
                self.script_srcs.append((src, line))
            else:
                self.in_script = True
                self.script_line = line
                self.script_text = []
        elif tag == "table":
            self.table_stack.append({
                "line": line,
                "caption": False,
                "th_without_scope": 0,
            })
        elif tag == "caption" and self.table_stack:
            self.table_stack[-1]["caption"] = True
        elif tag == "th" and self.table_stack:
            if "scope" not in attrs_dict:
                self.table_stack[-1]["th_without_scope"] += 1
        elif tag == "label":
            if attrs_dict.get("for"):
                self.labels_for.add(attrs_dict["for"])
        elif tag in CONTROL_TAGS:
            self.controls.append({
                "tag": tag,
                "attrs": attrs_dict,
                "line": line,
                "inside_label": any(item[0] == "label" for item in self.stack),
            })
        elif tag in HEADING_TAGS:
            self.headings.append((int(tag[1]), line))
        elif tag == "noscript":
            self.has_noscript = True
            if self.header_depth:
                self.header_has_noscript = True
        elif tag == "header":
            self.header_depth += 1

        style = attrs_dict.get("style", "")
        if style:
            self._note_style_urls(style, line)

        if "id" in attrs_dict:
            value = attrs_dict["id"]
            if value:
                self.ids.setdefault(value, []).append(line)
            else:
                self.ids.setdefault("", []).append(line)

        for attr in ARIA_ID_ATTRS:
            if attrs_dict.get(attr):
                for ref in attrs_dict[attr].split():
                    self.aria_refs.append((line, attr, ref))

        if tag not in VOID_TAGS:
            self.stack.append((tag, line))

    def handle_startendtag(self, tag, attrs):
        # HTMLParser normally routes this through start/end; do so explicitly
        # so self-closing void/non-void tags are treated consistently.
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        tag = tag.lower()
        line = line_of(self)
        if tag == "template":
            self.template_depth = max(0, self.template_depth - 1)
            return
        if self.template_depth:
            return
        if tag == "title":
            self.in_title = False
        elif tag == "script":
            if self.in_script:
                self.inline_scripts.append((self.script_line, "".join(self.script_text)))
                self.in_script = False
        elif tag == "style":
            if self.in_style:
                self._note_style_urls("".join(self.style_text), self.style_line)
                self.in_style = False
                self.style_text = []
        elif tag == "table":
            if self.table_stack:
                self.tables.append(self.table_stack.pop())
        elif tag == "header":
            self.header_depth = max(0, self.header_depth - 1)

        if tag in VOID_TAGS:
            return
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                skipped = [item[0] for item in self.stack[index + 1:]]
                if any(item not in OPTIONAL_END_TAGS for item in skipped):
                    self.nesting_issues.append(
                        (line, f"</{tag}> 跨过未闭合的 {', '.join(skipped)}")
                    )
                del self.stack[index:]
                return
        self.nesting_issues.append((line, f"未匹配的结束标签 </{tag}>"))

    def handle_data(self, data):
        if self.in_title:
            self.title_parts.append(data)
        elif self.in_script:
            self.script_text.append(data)
        elif self.in_style:
            self.style_text.append(data)

    def _note_style_urls(self, value, line):
        for match in re.finditer(r"url\(\s*['\"]?([^'\")\s]+)", value, re.IGNORECASE):
            ref = match.group(1)
            if ref.startswith(("http://", "https://", "//")):
                if (line, ref) not in self.external_style_refs:
                    self.external_style_refs.append((line, ref))
        for match in re.finditer(r"@import\s+(?:url\(\s*)?['\"]([^'\"]+)['\"]", value, re.IGNORECASE):
            ref = match.group(1)
            if ref.startswith(("http://", "https://", "//")):
                if (line, ref) not in self.external_style_refs:
                    self.external_style_refs.append((line, ref))

    @property
    def title(self):
        return "".join(self.title_parts).strip()

    @property
    def description_text(self):
        if not self.description:
            return ""
        return self.description[0][0].strip()


def safe_read(path):
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        return None, str(exc)


def normalize_page_path(value):
    """Normalize a relative HTML target without resolving against the filesystem."""
    path = unquote((value or "").split("?")[0].split("#")[0]).replace("\\", "/")
    if not path:
        return ""
    # Keep a leading slash meaningful as site-root-relative; otherwise collapse
    # ./ and ../ without escaping the site root.
    root = path.startswith("/")
    normalized = posixpath.normpath(path)
    if root and not normalized.startswith("/"):
        normalized = "/" + normalized
    return normalized


def resolve_local(page, value):
    """Return an exact-case path inside BASE, or None if it does not exist."""
    target = unquote((value or "").split("?")[0].split("#")[0]).replace("\\", "/")
    if not target:
        return None
    if target.startswith("/"):
        candidate = BASE / target.lstrip("/")
    else:
        candidate = page.parent / target
    try:
        relative = candidate.resolve().relative_to(BASE)
    except (ValueError, OSError):
        return None
    current = BASE
    for part in relative.parts:
        if part in ("", "."):
            continue
        if part == "..":
            current = current.parent
            continue
        try:
            names = {entry.name for entry in current.iterdir()}
        except OSError:
            return None
        if part not in names:
            return None
        current = current / part
    return current if current.is_file() else None


def add_meta_checks(page, parser, errors, warnings):
    if not parser.doctypes or not any(d.lower().startswith("doctype html") for d in parser.doctypes):
        errors.append(f"{page.name}:1: 缺少 <!DOCTYPE html>")

    lang = parser.html_attrs.get("lang", "").strip()
    if not lang:
        errors.append(f"{page.name}:{parser.html_line or 1}: <html> 缺少 lang 属性")

    if not parser.charset:
        errors.append(f"{page.name}:1: 缺少 <meta charset>")
    else:
        for value, line in parser.charset:
            if value.strip().lower() != "utf-8":
                errors.append(f"{page.name}:{line}: charset 不是 UTF-8: {value!r}")

    if not parser.viewport:
        errors.append(f"{page.name}:1: 缺少 viewport meta")
    else:
        for value, line in parser.viewport:
            if "width=device-width" not in value.lower():
                errors.append(f"{page.name}:{line}: viewport 缺少 width=device-width: {value!r}")

    if not parser.title:
        errors.append(f"{page.name}:{parser.title_line or 1}: 缺少或空的 <title>")
    if not parser.description_text:
        line = parser.description[0][1] if parser.description else 1
        errors.append(f"{page.name}:{line}: 缺少或空的 meta description")

    if not parser.stylesheet_links:
        errors.append(f"{page.name}:1: 没有 <link rel=\"stylesheet\">")
    if not parser.icon_links:
        errors.append(f"{page.name}:1: 没有 favicon <link rel=\"icon\">")


def add_structure_checks(page, parser, errors, warnings):
    h1s = [line for level, line in parser.headings if level == 1]
    if len(h1s) != 1:
        errors.append(f"{page.name}:{h1s[0] if h1s else 1}: h1 有 {len(h1s)} 个，应为 1")

    previous = None
    for level, line in parser.headings:
        if previous is not None and level > previous + 1:
            warnings.append(
                f"{page.name}:{line}: 标题层级跳跃 h{previous} -> h{level}"
            )
        previous = level

    for identifier, lines in sorted(parser.ids.items()):
        if not identifier:
            errors.append(f"{page.name}:{lines[0]}: id 不能为空")
        elif re.search(r"\s", identifier):
            errors.append(f"{page.name}:{lines[0]}: id 含空白字符: {identifier!r}")
        if len(lines) > 1:
            errors.append(
                f"{page.name}:{lines[0]}: 重复 id {identifier!r}（行 {', '.join(map(str, lines))}）"
            )

    for line, name in parser.duplicate_attrs:
        errors.append(f"{page.name}:{line}: 重复属性 {name!r}")
    for line, message in parser.nesting_issues:
        warnings.append(f"{page.name}:{line}: {message}")
    remaining = [
        (tag, line) for tag, line in parser.stack
        if tag not in OPTIONAL_END_TAGS and tag not in VOID_TAGS
    ]
    if remaining:
        line, tags = remaining[0][1], ", ".join(tag for tag, _ in remaining)
        warnings.append(f"{page.name}:{line}: 可能有未闭合标签: {tags}")

    for line, attr, ref in parser.aria_refs:
        if ref not in parser.ids:
            errors.append(f"{page.name}:{line}: {attr} 指向不存在的 id {ref!r}")

    if not parser.has_noscript:
        warnings.append(f"{page.name}:1: 没有 <noscript> 降级内容")
    elif not parser.header_has_noscript:
        warnings.append(f"{page.name}:1: header 中没有 noscript 导航兜底")


def add_link_checks(page, parser, errors, warnings):
    for image in parser.images:
        if not image["alt"]:
            errors.append(f"{page.name}:{image['line']}: img 缺 alt")
        if not image["src"]:
            errors.append(f"{page.name}:{image['line']}: img 缺 src")
        else:
            check_resource(page, image["src"], image["line"], "img", errors, warnings)

    for href, line in parser.stylesheet_links:
        check_resource(page, href, line, "stylesheet", errors, warnings)
    for href, line in parser.icon_links:
        check_resource(page, href, line, "favicon", errors, warnings)
    for src, line in parser.script_srcs:
        check_resource(page, src, line, "script", errors, warnings)

    for anchor in parser.anchors:
        href = anchor["href"]
        line = anchor["line"]
        if href is None:
            warnings.append(f"{page.name}:{line}: <a> 没有 href（占位链接）")
            continue
        href = href.strip()
        if not href:
            errors.append(f"{page.name}:{line}: <a href=\"\"> 空链接")
            continue
        if href == "#":
            warnings.append(f"{page.name}:{line}: <a href=\"#\"> 空锚点")
            continue
        if anchor["target"].lower() == "_blank":
            rel_tokens = set(anchor["rel"].lower().split())
            if not ({"noopener", "noreferrer"} & rel_tokens):
                errors.append(
                    f"{page.name}:{line}: target=_blank 缺少 rel=noopener/noreferrer"
                )
        if is_external(href):
            continue
        if href.lower().startswith("javascript:"):
            errors.append(f"{page.name}:{line}: 使用 javascript: 链接")
            continue
        parts = urlsplit(href)
        path = unquote(parts.path).replace("\\", "/")
        fragment = unquote(parts.fragment)
        if path:
            normalized = normalize_page_path(path)
            if path.startswith("/") and warnings is not None:
                warnings.append(
                    f"{page.name}:{line}: 内链使用站点根路径 {path}，"
                    "在 file:// 和 GitHub Pages 项目站点下会失效，建议改用相对路径"
                )
            if normalized.lower().endswith(".html"):
                page_name = normalized.lstrip("/")
                if page_name not in PAGE_NAMES:
                    errors.append(f"{page.name}:{line}: 内链 {path} 文件不存在")
                elif fragment and fragment not in parser_ids.get(page_name, set()):
                    errors.append(f"{page.name}:{line}: 锚点 {path}#{fragment} 不存在")
            else:
                check_resource(page, path, line, "链接", errors, warnings)
        elif fragment and fragment not in parser.ids:
            errors.append(f"{page.name}:{line}: 锚点 #{fragment} 不存在")


parser_ids = {}


def check_resource(page, ref, line, kind, errors, warnings=None):
    if not ref:
        errors.append(f"{page.name}:{line}: {kind} 资源路径为空")
        return
    if ref.strip().lower().startswith("data:"):
        return  # inline data URI, not an external dependency
    if is_external(ref):
        errors.append(f"{page.name}:{line}: {kind} 使用外部资源（离线优先禁止）: {ref}")
        return
    if warnings is not None and ref.startswith("/") and not ref.startswith("//"):
        warnings.append(
            f"{page.name}:{line}: {kind} 使用站点根路径 {ref}，"
            "在 file:// 和 GitHub Pages 项目站点下会失效，建议改用相对路径"
        )
    if ref.startswith("#"):
        return
    if resolve_local(page, ref) is None:
        errors.append(f"{page.name}:{line}: {kind} 资源不存在: {ref}")


def add_css_file_checks(errors):
    css_path = BASE / "style.css"
    if not css_path.is_file():
        errors.append("style.css:1: 文件不存在")
        return
    try:
        css = css_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        errors.append(f"style.css:1: 无法读取: {exc}")
        return
    pattern = re.compile(r"(?:@import\s+(?:url\(\s*)?|url\(\s*)['\"]?([^'\")\s;]+)", re.IGNORECASE)
    for match in pattern.finditer(css):
        ref = match.group(1)
        if ref.startswith(("http://", "https://", "//")):
            line = css[:match.start()].count("\n") + 1
            errors.append(f"style.css:{line}: 外部资源（离线优先禁止）: {ref}")


def add_table_checks(page, parser, warnings):
    missing_caption = [table["line"] for table in parser.tables if not table["caption"]]
    missing_scope = [table["line"] for table in parser.tables if table["th_without_scope"]]
    if missing_caption:
        sample = ", ".join(map(str, missing_caption[:5]))
        warnings.append(
            f"{page.name}: {len(missing_caption)} 个表格缺少 <caption>（如行 {sample}）"
        )
    if missing_scope:
        sample = ", ".join(map(str, missing_scope[:5]))
        warnings.append(
            f"{page.name}: {len(missing_scope)} 个表格的 <th> 缺少 scope（如行 {sample}）"
        )


def add_form_checks(page, parser, warnings):
    skip_types = {"hidden", "submit", "reset", "button", "image"}
    for control in parser.controls:
        attrs = control["attrs"]
        if control["tag"] == "input" and attrs.get("type", "").lower() in skip_types:
            continue
        if attrs.get("aria-label") or attrs.get("aria-labelledby"):
            continue
        if control["inside_label"]:
            continue
        if attrs.get("id") in parser.labels_for:
            continue
        warnings.append(
            f"{page.name}:{control['line']}: <{control['tag']}> 缺少可关联的 label"
        )


def run_node_check(page, line, source, errors, warnings):
    if not shutil.which("node"):
        return
    handle = None
    try:
        handle = tempfile.NamedTemporaryFile(
            "w", suffix=".js", encoding="utf-8", delete=False
        )
        handle.write(source)
        handle.close()
        result = subprocess.run(
            ["node", "--check", handle.name],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if result.returncode != 0:
            output = (result.stderr or result.stdout).strip().replace("\n", " | ")
            errors.append(f"{page.name}:{line}: 内联脚本语法错误: {output[:500]}")
    except OSError as exc:
        warnings.append(f"{page.name}:{line}: 无法运行 Node 语法检查: {exc}")
    finally:
        if handle is not None:
            try:
                Path(handle.name).unlink()
            except OSError:
                pass


def main():
    errors = []
    warnings = []
    parsed = {}
    add_css_file_checks(errors)

    for page in PAGES:
        text = safe_read(page)
        if isinstance(text, tuple):
            errors.append(f"{page.name}:1: 无法按 UTF-8 读取: {text[1]}")
            continue
        parser = PageParser()
        parser.feed(text)
        parser.close()
        parsed[page.name] = parser
        parser_ids[page.name] = set(parser.ids)

    titles = Counter()
    descriptions = Counter()
    for page in PAGES:
        parser = parsed.get(page.name)
        if not parser:
            continue
        add_meta_checks(page, parser, errors, warnings)
        add_structure_checks(page, parser, errors, warnings)
        add_link_checks(page, parser, errors, warnings)
        add_table_checks(page, parser, warnings)
        add_form_checks(page, parser, warnings)
        titles[parser.title] += 1
        descriptions[parser.description_text] += 1

        if parser.external_style_refs:
            for line, ref in parser.external_style_refs:
                errors.append(f"{page.name}:{line}: 样式引用外部资源: {ref}")

        if "pager" not in parser.ids and page.name not in (
            "index.html", "playground.html", "progress.html", "404.html",
        ):
            warnings.append(f"{page.name}:1: 没有 pager 占位（翻页链可能漏了它）")

        script_names = [
            normalize_page_path(src).lstrip("/")
            for src, _ in parser.script_srcs
            if not is_external(src)
        ]
        if "nav.js" not in script_names:
            errors.append(f"{page.name}:1: 没有引用 nav.js")

    for title, count in titles.items():
        if count > 1 and title:
            warnings.append(f"重复 <title>（{count} 页）：{title}")
    for description, count in descriptions.items():
        if count > 1 and description:
            warnings.append(f"重复 meta description（{count} 页）：{description[:80]}")

    if shutil.which("node"):
        nav = BASE / "nav.js"
        result = subprocess.run(
            ["node", "--check", str(nav)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if result.returncode != 0:
            errors.append(f"nav.js: {result.stderr.strip()[:1000]}")
        for page in PAGES:
            parser = parsed.get(page.name)
            if not parser:
                continue
            for line, source in parser.inline_scripts:
                if source.strip():
                    run_node_check(page, line, source, errors, warnings)
    else:
        warnings.append("未安装 node，跳过 nav.js 与内联脚本语法检查")

    print(f"扫了 {len(PAGES)} 页：错误 {len(errors)}，警告 {len(warnings)}")
    for error in errors:
        print("  ERROR:", error)
    for warning in warnings:
        print("  WARN:", warning)
    strict = "--strict" in sys.argv[1:]
    return 1 if errors or (strict and warnings) else 0


if __name__ == "__main__":
    sys.exit(main())
