"""Offline smoke test for the published HTML and its local JS/CSS dependencies."""
import json
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path.cwd().resolve()
CHECK_JS = """
const vm = require('node:vm');
const code = require('node:fs').readFileSync(0, 'utf8');
const [filename, kind] = process.argv.slice(1);
if (kind === 'module') {
  const mod = new vm.SourceTextModule(code, { identifier: filename });
  console.log(JSON.stringify(mod.moduleRequests.map(r => r.specifier)));
} else {
  new vm.Script(code, { filename });
  console.log('[]');
}
"""


def resource(base, url):
    parts = urlsplit(url)
    if parts.scheme or parts.netloc:
        return None  # Do not download third-party resources.
    path = (base.parent / unquote(parts.path)).resolve()
    if not path.is_relative_to(ROOT) or not path.is_file() or not path.stat().st_size:
        raise ValueError(f"{base}: missing or empty resource {url!r}")
    return path


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.title = ""
        self.in_title = False
        self.script = None
        self.count = 0
        self.seen = set()

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag == "title":
            self.in_title = True
        if tag == "link" and "stylesheet" in (attrs.get("rel") or "").lower().split():
            resource(self.path, attrs["href"])
        if tag == "script":
            self.script = (attrs, self.getpos()[0])

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.script:
            attrs, line = self.script
            if "src" not in attrs:
                kind = (attrs.get("type") or "").lower().strip()
                if kind == "importmap":
                    json.loads(data)
                elif kind in {"", "module", "text/javascript", "application/javascript"} and data.strip():
                    self.check_js(self.path, kind, data, line)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag == "script" and self.script:
            attrs, _ = self.script
            self.script = None
            if "src" in attrs:
                self.check_js(resource(self.path, attrs["src"]), attrs.get("type") or "")

    def check_js(self, path, kind, source=None, line=None):
        if path is None:
            return
        if source is None:
            if (path, kind) in self.seen:
                return
            self.seen.add((path, kind))
            source = path.read_text(encoding="utf-8")
        self.count += 1
        name = str(path.relative_to(ROOT)) + (f":{line}" if line else "")
        result = subprocess.run(
            ["node", "--experimental-vm-modules", "--no-warnings", "-e", CHECK_JS, name, kind],
            input=source, encoding="utf-8", stdout=subprocess.PIPE, check=True,
        )
        for spec in json.loads(result.stdout):
            if spec.startswith(("./", "../")):
                self.check_js(resource(path, spec), "module")

    def check(self):
        self.feed(self.path.read_text(encoding="utf-8"))
        self.close()
        if not self.title.strip() or not self.count or self.script is not None:
            raise ValueError(f"{self.path}: expected a title and complete local scripts")
        print(f"{self.path.relative_to(ROOT)}: checked {self.count} scripts")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Usage: python3 .github/ci/web.py path/to/index.html [...]")
    for entry in sys.argv[1:]:
        Page(Path(entry).resolve()).check()
