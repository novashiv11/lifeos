"""House Brain Documents screen on a phone: paste or upload (PDF, text) → card with problems + actions → save sets reminders,
stored encrypted (no readable text in storage), survives reload; bank CSV goes to Money; Android share sheet hands a file over;
export and delete all. Generic made-up payslip only."""
import tempfile
import unittest
from pathlib import Path

from tests.test_e2e import PhoneBase
from tests.test_docs_core import slip
from tests.test_docs_bills import bill, policy


class DocsUITest(PhoneBase):
    def setUp(self):
        super().setUp()
        self.pg.evaluate("localStorage.setItem('lifeos.settings', '{}'); 0")
        self.pg.reload()
        self.pg.wait_for_function("typeof items !== 'undefined' && backend && R2.migrated")

    def open_docs(self):
        self.pg.click("[data-v='docs']")                       # one tap from Home
        self.pg.wait_for_selector("#dcFile", state="attached")

    def test_paste_payslip_save_sets_reminders_encrypted(self):
        self.open_docs()
        self.pg.click("text=Paste text")
        self.pg.fill("#dcText", slip(paye="720.00"))
        self.pg.click("[data-dc-paste]")
        self.assertIn("Tax credits €3,800.00/year, below the standard", self.pg.inner_text("#view .dc-verdict"))  # says what, not how many
        self.assertIn("+1 more under Details", self.pg.inner_text("#view .dc-card"))
        self.assertIn("Ask payroll to explain the tax gap (PAYE +€9.23)", self.pg.inner_text("#view .dc-card"))
        self.assertEqual(self.pg.inner_text("[data-dc-keep]"), "Remind me")
        card = self.pg.text_content("#view")
        self.assertIn("Payslip", card)
        self.assertIn("PAYE too high by €9.23", card)
        self.assertIn("below the standard", card)
        self.pg.click("[data-dc-keep]")
        self.pg.wait_for_function("items.size === 2")             # two actions → two reminders
        self.pg.wait_for_selector(".td-next")                       # back on Home: Do next shows the first one
        self.assertIn("Ask payroll", self.pg.inner_text(".td-next"))
        due = self.pg.evaluate("[...items.values()].map(i => i.due).sort()")
        self.assertTrue(all(due))
        raw = self.pg.evaluate("""new Promise(ok => { const r = indexedDB.open('lifeos-docs', 1);
          r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('data');
          q.onsuccess = () => ok(new TextDecoder('latin1').decode(q.result.ct)); }; })""")
        self.assertNotIn("PAYE", raw)                               # encrypted at rest
        self.pg.reload()
        self.pg.wait_for_function("typeof items !== 'undefined' && backend")
        self.open_docs()
        self.pg.wait_for_selector("[data-dc-open]")
        self.pg.click("[data-dc-open]")
        self.assertIn("PAYE too high", self.pg.text_content("#view"))
        self.assertEqual(self.pg.evaluate("document.documentElement.scrollWidth"), 390)

    def test_energy_bill_and_insurance_cards(self):
        self.open_docs()
        self.pg.click("text=Paste text")
        self.pg.fill("#dcText", bill(total="246.81"))
        self.pg.click("[data-dc-paste]")
        self.assertEqual(self.pg.inner_text("#view .dc-verdict"), "The lines add up to €226.81 with 9% VAT; the bill says €246.81.")
        self.assertIn("€246.81 total", self.pg.inner_text("#view .dc-card"))
        cal = self.pg.get_attribute("[data-dc-cal]", "href")              # one tap → Google Calendar, all-day on the due date
        self.assertTrue(cal.startswith("https://calendar.google.com/calendar/render?action=TEMPLATE&text=Ask%20the%20supplier"))
        self.assertRegex(cal, r"&dates=(\d{8})/\d{8}&")
        self.pg.click(".dc-card summary")
        self.assertIn("kWh a day: 9.34", self.pg.inner_text("#view .dc-card"))
        self.assertIn("Top unit rate: 35c/kWh", self.pg.inner_text("#view .dc-card"))
        self.pg.evaluate("window._opened = []; window.open = u => { window._opened.push(u); return null }; 0")
        self.pg.click("[data-dc-ask]")                             # Ask Jarvis: redacted text only
        url = self.pg.evaluate("decodeURIComponent(window._opened[0])")
        self.assertTrue(url.startswith("https://claude.ai/new?q=Explain this Energy bill"))
        self.assertIn("MPRN [hidden]", url)
        self.assertNotIn("10000000000", url)
        self.pg.click("[data-dc-drop]")
        self.pg.click("text=Paste text")
        self.pg.fill("#dcText", policy())
        self.pg.click("[data-dc-paste]")
        self.assertIn("Home insurance", self.pg.inner_text("#view .dc-card h3"))
        self.pg.click(".dc-card summary")
        card = self.pg.inner_text("#view .dc-card")
        self.assertIn("Buildings: not covered", card)
        self.assertIn("Claims line: 1800 000 000", card)

    def test_pdf_upload(self):
        other = self.ctx.new_page()
        other.set_content(f"<pre style='font:14px monospace'>{slip()}</pre>")
        with tempfile.TemporaryDirectory() as d:
            pdf = Path(d) / "payslip.pdf"
            pdf.write_bytes(other.pdf())
            other.close()
            self.open_docs()
            self.pg.set_input_files("#dcFile", str(pdf))
            self.pg.wait_for_selector("[data-dc-keep]", timeout=20000)
        view = self.pg.text_content("#view")
        self.assertIn("Gross €4,200.00", view)
        self.assertNotIn("PAYE too", view)

    def test_bank_csv_goes_to_money(self):
        self.open_docs()
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "statement.csv"
            f.write_text("Date,Details,Debit,Credit,Balance\n01/10/2026,TESCO,10.00,,90.00\n")
            self.pg.set_input_files("#dcFile", str(f))
        self.pg.wait_for_function("document.body.dataset.view === 'money'")

    def test_share_sheet_file_lands_in_documents(self):
        self.wait_sw()
        self.pg.evaluate(f"""(() => {{ const f = document.createElement('form'); f.method = 'POST'; f.action = 'share';
          f.enctype = 'multipart/form-data'; const i = document.createElement('input'); i.type = 'file'; i.name = 'file';
          const dt = new DataTransfer(); dt.items.add(new File([{slip()!r}], 'slip.txt', {{type: 'text/plain'}}));
          i.files = dt.files; f.append(i); document.body.append(f); f.submit(); }})()""")
        self.pg.wait_for_selector("[data-dc-keep]", timeout=15000)
        self.assertIn("Gross €4,200.00", self.pg.inner_text("#view"))

    def test_export_and_delete_all(self):
        self.open_docs()
        self.pg.click("text=Paste text")
        self.pg.fill("#dcText", slip(credits="4,000.00", paye="695.39"))
        self.pg.click("[data-dc-paste]")
        self.assertIn("Nothing to do", self.pg.inner_text("#view"))
        self.pg.click("[data-dc-keep]")
        self.pg.click("text=Privacy")
        with self.pg.expect_download() as dl:
            self.pg.click("[data-dc-export]")
        self.assertIn("lifeos-documents-", dl.value.suggested_filename)
        self.pg.click("[data-dc-wipe]")
        self.pg.click("[data-dc-wipe]")
        self.pg.wait_for_function("!document.querySelector('[data-dc-open]')")


if __name__ == "__main__":
    unittest.main()
