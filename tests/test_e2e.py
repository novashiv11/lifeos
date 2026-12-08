"""End-to-end test of the phone app (dist/) in headless Chromium at phone size.

Skipped when Playwright or Chromium isn't installed. Network is never used: the barcode scanner,
Open Food Facts and the Claude API are faked, so this checks our wiring, not those services.
"""
import json
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
import os as _os, shutil as _sh
CHROME = next((c for c in (_os.environ.get("CHROME"), "/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
               _sh.which("google-chrome"), _sh.which("chromium")) if c and Path(c).exists()), "")
try:
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover
    sync_playwright = None

FAKE_SCANNER = """window.BarcodeDetector = class {
  static async getSupportedFormats() { return ['ean_13', 'qr_code']; }
  async detect() { return window.__code ? [window.__code] : []; } };"""
FOOD = {"status": 1, "product": {"product_name": "Greek Yoghurt", "brands": "Glenisk", "nutriscore_grade": "b",
        "serving_quantity": "125", "nutriments": {"energy-kcal_100g": 97, "sugars_100g": 3.8, "proteins_100g": 9}}}
CORS = {"access-control-allow-origin": "*"}


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@unittest.skipUnless(sync_playwright and (not CHROME or Path(CHROME).exists()), "playwright not available")
class PhoneBase(unittest.TestCase):
    """Phone-sized browser on a fresh build. Subclass it for new screens; it has no tests of its own."""
    @classmethod
    def setUpClass(cls):
        import os
        cls.dist = tempfile.mkdtemp(prefix="lifeos-dist-")
        # The build rasterises icons in Chromium; a rare CI launch hiccup gets one retry, and any failure shows its real error.
        for attempt in (1, 2):
            r = subprocess.run([sys.executable, str(ROOT / "scripts/build_pwa.py")], capture_output=True, text=True,
                               env={**os.environ, "LIFEOS_DIST": cls.dist})
            if r.returncode == 0:
                break
            print(f"build_pwa.py failed (attempt {attempt}):\n{r.stderr[-3000:]}", file=sys.stderr)
        else:
            raise RuntimeError("build_pwa.py failed twice; see stderr above")
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=cls.dist))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}/"
        cls.tmp = tempfile.mkdtemp()
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=CHROME or None)  # no local Chrome → Playwright's own (CI)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.srv.shutdown(); cls.srv.server_close(); shutil.rmtree(cls.tmp)
        shutil.rmtree(cls.dist, ignore_errors=True)

    def setUp(self):
        self.ctx = self.browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                            accept_downloads=True)
        self.ctx.add_init_script(FAKE_SCANNER)
        # Older tests were written with the full List as home; Jarvis-home tests set settings.home themselves.
        self.ctx.add_init_script("if(!localStorage.getItem('lifeos.settings'))localStorage.setItem('lifeos.settings','{\"home\":\"today\"}')")
        self.claude_calls = []
        self.ctx.route("https://world.openfoodfacts.org/**",
                       lambda r: r.fulfill(status=200, content_type="application/json", headers=CORS, body=json.dumps(FOOD)))
        self.ctx.route("https://api.anthropic.com/**", self._fake_claude)
        self.pg = self.ctx.new_page()
        self.errors = []
        self.pg.on("pageerror", lambda e: self.errors.append(str(e)))
        self.pg.goto(self.url)
        self.pg.wait_for_function("typeof items !== 'undefined' && backend")
        self.photo = str(Path(self.tmp) / "photo.jpg")
        if not Path(self.photo).exists():
            self.pg.screenshot(path=self.photo, type="jpeg")

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.ctx.close()

    def _fake_claude(self, route):
        body = json.loads(route.request.post_data)
        self.claude_calls.append({"headers": route.request.headers, "body": body})
        last = body["messages"][-1]["content"]
        if isinstance(last, str):  # key check ("ping")
            route.fulfill(status=200, content_type="application/json", headers=CORS,
                          body=json.dumps({"content": [{"type": "text", "text": "pong"}], "stop_reason": "end_turn",
                                           "usage": {"input_tokens": 8, "output_tokens": 2}}))
            return
        if last[0].get("type") == "tool_result":
            resp = {"content": [{"type": "text", "text": "Saved it."}], "stop_reason": "end_turn"}
        else:
            resp = {"content": [{"type": "tool_use", "id": "t1", "name": "add_item",
                                 "input": {"text": "IRP card expires 2027-01-20"}}], "stop_reason": "tool_use"}
        route.fulfill(status=200, content_type="application/json", headers=CORS, body=json.dumps(resp))

    def tab(self, name):
        """Open a screen the way a person would: ⋯ menu, or the back button for Aaj."""
        if name == "home":
            if self.pg.is_visible("#tab-today"):
                self.pg.click("#tab-today")
            return
        if name == "today" and self.pg.get_attribute("body", "data-view") == "today":
            return
        self.pg.click("#more")
        target = "#tab-list" if name == "today" else f"#tab-{name}"
        if not self.pg.is_visible(target):
            self.pg.click("#moretools")
        self.pg.click(target)

    def wait_sw(self):
        """Wait until the service worker controls the page (slow on CI: reload once if needed)."""
        self.pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true)", timeout=60000)
        for _ in range(3):
            if self.pg.evaluate("!!navigator.serviceWorker.controller"):
                return
            self.pg.reload()
            try:
                self.pg.wait_for_function("!!navigator.serviceWorker.controller", timeout=20000)
                return
            except Exception:
                pass
        self.fail("service worker never took control")

    def add(self, *texts):
        for t in texts:
            self.pg.fill("#q", t)
            self.pg.press("#q", "Enter")

    def items(self):
        return self.pg.evaluate("[...items.values()].map(i => i.text)")



class PhoneAppTest(PhoneBase):
    def test_fits_phone_width_on_every_tab(self):
        self.add("passport expires 2027-03-14", "NCT due in 20 days", "spent €40 at tesco")
        for tab in ("now", "money", "jarvis", "all", "today"):
            self.tab(tab)
            self.assertEqual(self.pg.evaluate("document.documentElement.scrollWidth"), 390, tab)

    def test_brief_guides_and_renewal_nudges(self):
        self.add("NCT due in 20 days", "IRP card expires in 60 days")
        self.tab('today')
        self.assertIn("window open: start now", self.pg.inner_text("#view"))
        self.pg.click("button[data-guide]")
        self.assertTrue(self.pg.eval_on_selector_all(".guide a", "els => els.every(e => e.href.startsWith('https://'))"))
        nudges = self.pg.evaluate("""new Promise(ok => { const r = indexedDB.open('lifeos', 1);
          r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('nudges');
          q.onsuccess = () => ok(JSON.parse(q.result)); }; })""")
        kinds = {(n["kind"], n["text"]) for n in nudges}
        self.assertIn(("window", "IRP card expires in 60 days"), kinds)  # 84-day lead → window already open
        self.assertIn(("due", "NCT due in 20 days"), kinds)

    def test_backup_and_restore(self):
        self.add("passport expires 2027-03-14", "rent every month")
        self.tab('all')
        with self.pg.expect_download() as dl:
            self.pg.click("button[data-data=backup]")
        path = str(Path(self.tmp) / "backup.json")
        dl.value.save_as(path)
        self.pg.evaluate("settings.key = 'sk-secret'; saveSettings()")
        self.assertNotIn("sk-secret", Path(path).read_text())
        self.pg.evaluate("localStorage.removeItem('lifeos.items.v1'); localStorage.removeItem('lifeos.v2')")  # phone data lost
        self.pg.reload()
        self.pg.wait_for_function("typeof items !== 'undefined' && backend")
        self.assertEqual(self.items(), [])
        self.tab('all')
        self.pg.set_input_files("#restoreFile", path)
        self.pg.click("button[data-data=restore-yes]")
        self.assertEqual(sorted(self.items()), ["passport expires 2027-03-14", "rent every month"])

    def test_ask_claude_free_flow(self):
        """Ask Jarvis opens Claude with the list; pasted LIFEOS lines get saved (no API)."""
        self.pg.evaluate("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; 0")
        self.add("NCT due in 20 days")
        self.tab('jarvis')
        self.pg.fill("#aq", "IRP kab renew karun?")
        self.pg.press("#aq", "Enter")
        url = self.pg.evaluate("window.__opened[0]")
        self.assertTrue(url.startswith("https://claude.ai/new?q="))
        prompt = self.pg.evaluate("decodeURIComponent(window.__opened[0].split('?q=')[1])")
        self.assertIn("IRP kab renew karun?", prompt)
        self.assertIn("NCT due in 20 days", prompt)
        self.assertIn("LIFEOS", prompt)
        self.pg.fill("#paste", "Sure! Start now.\n\nLIFEOS\n+ IRP card expires 2027-01-20\ndone #1\n")
        self.pg.click("#pasteform button[type=submit]")
        self.pg.click("button[data-paste=apply]")
        self.assertIn("IRP card expires 2027-01-20", self.items())
        self.assertTrue(self.pg.evaluate("items.get(1).done"))
        self.assertEqual(self.claude_calls, [])  # no API used

class GestureTest(PhoneBase):
    """Swipe right completes, swipe left snoozes a day (inherits the phone setup; runs only these tests)."""
    def _swipe(self, sel, dx):
        box = self.pg.locator(sel).first.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        self.pg.mouse.move(x, y); self.pg.mouse.down()
        for i in range(1, 11):
            self.pg.mouse.move(x + dx * i / 10, y)
        self.pg.mouse.up()
        self.pg.wait_for_timeout(450)

    def test_swipe_done_and_snooze(self):
        self.add("dentist kal 4pm", "NCT due tomorrow")
        self.tab('today')
        self._swipe('.srow:has-text("dentist")', 160)
        self.assertTrue(self.pg.evaluate("[...items.values()].find(i => i.text.startsWith('dentist')).done"))
        before = self.pg.evaluate("[...items.values()].find(i => i.text.startsWith('NCT')).due")
        self._swipe('.srow:has-text("NCT")', -160)
        after = self.pg.evaluate("[...items.values()].find(i => i.text.startsWith('NCT')).due")
        self.assertGreater(after, before)


if __name__ == "__main__":
    unittest.main()
