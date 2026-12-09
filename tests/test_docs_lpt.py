"""Local Property Tax 2026–2030 checker (app/ui/docs-core.js in node): band table, charge within the council's ±15%,
value vs band, dates → actions. Generic made-up letter only."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")


def lpt(charge="366.00", extra=""):
    rows = ["Revenue - Local Property Tax", "LPT 2027", "Valuation band: Band 3 (€315,001 - €420,000)",
            f"LPT liability for 2027: €{charge}", "Choose how to pay by 7 Nov 2026", "Statement of liability", extra]
    return "\n".join(r for r in rows if r)


@unittest.skipUnless(NODE, "node not installed")
class LPTTest(unittest.TestCase):
    def js(self, expr):
        js = f"const D=require({json.dumps(str(ROOT / 'app/ui/docs-core.js'))});process.stdout.write(JSON.stringify({expr}))"
        return json.loads(subprocess.run([NODE, "-e", js], capture_output=True, text=True, check=True).stdout)

    def card(self, text):
        return self.js(f"D.explain({json.dumps(text)},{{today:'2026-10-01'}})")

    def test_band_table(self):
        self.assertEqual(self.js("[1,2,3,4,5].map(D.lptBasic)"), [95, 235, 333, 428, 523])
        self.assertEqual(self.js("[240000,240001,315000,315001,420001,2100000,2100001].map(D.lptBand)"), [1, 2, 2, 3, 4, 19, None])

    def test_charge_fits_band(self):
        c = self.card(lpt())
        self.assertEqual(c["type"], "lpt")
        self.assertEqual(c["title"], "Local Property Tax 2027")
        self.assertEqual(c["summary"][2], "Charge matches your band. Nothing wrong.")
        self.assertIn("band 3", c["summary"][1])
        self.assertIn("council +10%", c["summary"][1])
        self.assertEqual(c["facts"]["basic"], 333)
        self.assertEqual(c["actions"][0]["text"], "Choose how to pay (Revenue letter)")
        self.assertEqual(c["actions"][0]["due"], "2026-11-04")

    def test_charge_outside_band(self):
        c = self.card(lpt(charge="450.00"))
        self.assertIn("doesn't fit band 3", c["problems"][0]["text"])
        self.assertIn("Ask Revenue to check the LPT charge", " ".join(a["text"] for a in c["actions"]))
        self.assertEqual(c["summary"][2], "1 thing to check.")

    def test_value_in_other_band(self):
        c = self.card(lpt(extra="Market value declared: €450,000"))
        self.assertIn("€450,000.00 is band 4, the letter says band 3", " ".join(p["text"] for p in c["problems"]))

    def test_band_with_colon_and_plain_liability_line(self):
        c = self.card("Revenue\nLocal Property Tax 2027\nValuation band: 3\nYour LPT liability is €366 per year\nPay by 1 Mar 2027")
        self.assertEqual((c["facts"]["band"], c["facts"]["amount"], c["facts"]["laf"]), (3, 366, "+10%"))

    def test_other_revenue_letters_unchanged(self):
        c = self.card("Revenue notice\nPreliminary tax payment due by 31 Oct 2026\nAmount due €500.00")
        self.assertEqual(c["type"], "revenue")


if __name__ == "__main__":
    unittest.main()
