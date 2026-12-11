"""Real PDF path (pdf.js in the phone page) on layouts payroll and supplier PDFs use: column tables with a year-to-date
column, a label row over a value row, labels left / values right with bold labels, energy and insurance tables.
Each PDF is printed from generic HTML, uploaded, and the read facts are checked. Made-up numbers only."""
import tempfile
from pathlib import Path

from tests.test_e2e import PhoneBase

CSS = "<style>body{font:13px Arial;margin:30px} td,th{padding:3px 10px;text-align:left} .r{text-align:right} b{font-size:15px}</style>"
TOP = "<h2>EXAMPLE LTD</h2><p>Payslip &nbsp; Pay Date: 25/09/2026 &nbsp; Pay frequency: Monthly</p>"
WANT = {"gross": 4200, "paye": 613.33, "usc": 87.07, "prsi": 176.4, "net": 3323.2}

LAYOUTS = {
    "ytd_columns": TOP + """<table><tr><th>Description</th><th class=r>This period</th><th class=r>Year to date</th></tr>
      <tr><td>Basic Salary</td><td class=r>4,200.00</td><td class=r>37,800.00</td></tr>
      <tr><td>Gross Pay</td><td class=r>4,200.00</td><td class=r>37,800.00</td></tr>
      <tr><td>PAYE</td><td class=r>613.33</td><td class=r>5,519.97</td></tr>
      <tr><td>USC</td><td class=r>87.07</td><td class=r>783.63</td></tr>
      <tr><td>PRSI EE</td><td class=r>176.40</td><td class=r>1,587.60</td></tr>
      <tr><td>PRSI ER</td><td class=r>467.25</td><td class=r>4,205.25</td></tr>
      <tr><td>Net Pay</td><td class=r>3,323.20</td><td class=r>29,908.80</td></tr></table>
      <p>Tax Credits 333.33 &nbsp; Std Rate Cut Off 3,666.67</p>""",
    "header_row": TOP + """<table><tr><th>Gross Pay</th><th>PAYE</th><th>USC</th><th>PRSI</th><th>Net Pay</th></tr>
      <tr><td>4,200.00</td><td>613.33</td><td>87.07</td><td>176.40</td><td>3,323.20</td></tr></table>
      <p>Tax Credits 333.33 &nbsp; Std Rate Cut Off 3,666.67</p>""",
    "bold_labels_right_values": TOP + "".join(
        f"<div style='display:flex;justify-content:space-between;width:420px'><b>{k}</b><span>{v}</span></div>"
        for k, v in [("Gross Pay", "4,200.00"), ("Tax Paid", "613.33"), ("USC", "87.07"), ("Employee PRSI", "176.40"),
                     ("Net Pay", "3,323.20"), ("Tax Credits", "333.33"), ("Standard Rate Cut Off", "3,666.67")]),
}

ENERGY = """<h2>Example Energy</h2><p>Electricity bill &nbsp; MPRN 10000000000</p><p>Billing period 01/10/2026 - 30/11/2026</p>
  <table><tr><th>Description</th><th>Units</th><th>Unit price</th><th class=r>Amount</th></tr>
  <tr><td>Day</td><td>450 kWh</td><td>35.00c</td><td class=r>€157.50</td></tr>
  <tr><td>Night</td><td>120 kWh</td><td>€0.1800</td><td class=r>€21.60</td></tr>
  <tr><td>Standing Charge</td><td>61 days</td><td>€0.7500</td><td class=r>€45.75</td></tr>
  <tr><td>Total charges excl. VAT</td><td></td><td></td><td class=r>€224.85</td></tr>
  <tr><td>VAT 9%</td><td></td><td></td><td class=r>€20.24</td></tr>
  <tr><td><b>Amount due</b></td><td></td><td></td><td class=r><b>€245.09</b></td></tr></table>
  <p>Payment due by 28 Dec 2030</p>"""

INSURANCE = """<h2>Example Insurance DAC</h2><p>Home Insurance Policy Schedule</p><p>Period of insurance 01/03/2030 to 28/02/2031</p>
  <table><tr><th>Section</th><th>Cover</th><th>Sum insured</th></tr>
  <tr><td>Buildings</td><td>Not insured</td><td>-</td></tr><tr><td>Contents</td><td>Insured</td><td>€40,000</td></tr>
  <tr><td>Accidental damage</td><td>Not covered</td><td>-</td></tr></table>
  <p>Standard excess €350 &nbsp; Subsidence excess €1,000</p><p>No claims discount 5 years (protected)</p>
  <p>Total annual premium €310.00</p><p>Claims helpline 1800 000 000</p>"""


class PdfLayoutTest(PhoneBase):
    def setUp(self):
        super().setUp()
        self.pg.evaluate("localStorage.setItem('lifeos.settings', '{}'); 0")
        self.pg.reload()
        self.pg.wait_for_function("typeof items !== 'undefined' && backend && R2.migrated")

    def read(self, html):
        other = self.ctx.new_page()
        other.set_content(CSS + html)
        with tempfile.TemporaryDirectory() as d:
            pdf = Path(d) / "paper.pdf"
            pdf.write_bytes(other.pdf())
            other.close()
            if not self.pg.is_visible("#dcFile") and self.pg.get_attribute("body", "data-view") != "docs":
                self.pg.click("[data-v='docs']")
            self.pg.evaluate("EXTRA_VIEWS.docs._test.S.current = null; render(); 0")
            self.pg.wait_for_selector("#dcFile", state="attached")
            self.pg.set_input_files("#dcFile", str(pdf))
            self.pg.wait_for_selector("[data-dc-keep]", timeout=20000)
        return self.pg.evaluate("EXTRA_VIEWS.docs._test.S.current")

    def test_payslip_layouts(self):
        for name, html in LAYOUTS.items():
            with self.subTest(name):
                d = self.read(html)
                f = d["card"]["facts"]
                self.assertEqual(d["card"]["type"], "payslip", d["text"])
                self.assertEqual({k: f[k] for k in WANT}, WANT, d["text"])
                self.assertEqual((f["frequency"], f["payDate"]), ("monthly", "2026-09-25"), d["text"])
                self.assertAlmostEqual(f["creditsYear"], 4000, delta=0.1, msg=d["text"])  # 333.33 × 12

    def test_energy_table_pdf(self):
        d = self.read(ENERGY)
        f = d["card"]["facts"]
        self.assertEqual(d["card"]["type"], "energy", d["text"])
        self.assertEqual((f["kwh"], f["vat"], f["total"], f["days"]), (570, 20.24, 245.09, 61), d["text"])
        self.assertEqual(d["card"]["summary"][2], "The bill adds up. Nothing wrong.", d["text"])

    def test_insurance_table_pdf(self):
        d = self.read(INSURANCE)
        f = d["card"]["facts"]
        self.assertEqual(d["card"]["type"], "insurance", d["text"])
        self.assertEqual((f["premium"], f["excess"], f["sections"]["Buildings"], f["sections"]["Contents"]), (310, 350, False, True), d["text"])
        self.assertEqual(f["ncd"], "5 years, protected", d["text"])

    def test_broken_pdf_says_so_and_stays_usable(self):
        with tempfile.TemporaryDirectory() as d:
            bad = Path(d) / "broken.pdf"
            bad.write_bytes(b"%PDF-1.4 not really a pdf")
            self.pg.click("[data-v='docs']")
            self.pg.wait_for_selector("#dcFile", state="attached")
            self.pg.set_input_files("#dcFile", str(bad))
            self.pg.wait_for_function("!EXTRA_VIEWS.docs._test.S.busy", timeout=20000)
        self.assertTrue(self.pg.is_visible("text=Choose file"))          # back to the input, not stuck on "Reading…"
