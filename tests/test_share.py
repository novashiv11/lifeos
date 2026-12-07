"""Android share-sheet and home-screen shortcuts open the PWA with query params."""
import json
import unittest
from pathlib import Path

from tests.test_e2e import PhoneBase


class ShareAndShortcutTest(PhoneBase):
    def test_manifest_declares_share_target_and_shortcuts(self):
        m = json.loads((Path(self.dist) / "manifest.json").read_text())
        st = m["share_target"]
        self.assertEqual((st["method"], st["enctype"], st["params"]["files"][0]["name"]), ("POST", "multipart/form-data", "file"))
        self.assertEqual({s["url"] for s in m["shortcuts"]}, {"./?v=money", "./?v=jarvis"})

    def test_shared_text_prefills_capture_and_cleans_url(self):
        self.pg.goto(self.url + "?title=Parcel&text=Your%20DPD%20parcel%20arrives%20tomorrow&url=https%3A%2F%2Fdpd.ie%2Ft%2F1")
        self.pg.wait_for_selector("#q")
        self.assertEqual(self.pg.input_value("#q"), "Parcel Your DPD parcel arrives tomorrow https://dpd.ie/t/1")
        self.assertNotIn("?", self.pg.url)
        self.pg.press("#q", "Enter")
        self.pg.wait_for_function("items.size >= 1")
        self.assertEqual(self.pg.evaluate("[...items.values()][0].domain"), "shopping")

    def test_text_share_via_post_still_prefills_capture(self):
        """Since files can be shared, the share target is POST; the service worker turns a text share back into GET params."""
        self.pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller", timeout=15000)
        self.pg.evaluate("""(() => { const f = document.createElement('form'); f.method = 'POST'; f.action = 'share';
          f.enctype = 'multipart/form-data'; for (const [k, v] of [['title', 'Parcel'], ['text', 'DPD parcel arrives tomorrow']]) {
          const i = document.createElement('input'); i.name = k; i.value = v; f.append(i); } document.body.append(f); f.submit(); })()""")
        self.pg.wait_for_function("document.getElementById('q') && document.getElementById('q').value.includes('DPD')", timeout=15000)
        self.assertEqual(self.pg.input_value("#q"), "Parcel DPD parcel arrives tomorrow")

    def test_shortcut_opens_view(self):
        self.pg.goto(self.url + "?v=money")
        self.pg.wait_for_selector("#view")
        self.assertEqual(self.pg.get_attribute("body", "data-view"), "money")


if __name__ == "__main__":
    unittest.main()
