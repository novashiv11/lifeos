"""House Brain document checker (app/ui/docs-core.js) in node: classify, payslip PAYE/USC/PRSI recompute (2026 and 2027
config), credits below standard, mismatches, variable pay, owed items, letters, and "never guess a number".
Fixtures are generic made-up payslips (no personal data)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")


def slip(gross="4,200.00", paye="710.77", usc="90.06", prsi="176.40", credits="3,800.00", cutoff="44,000.00",
         date="25/09/2026", freq="Four-weekly", extra=""):
    rows = [f"EXAMPLE LTD Pay Advice", f"Pay Date: {date}  {freq}  Period 10", f"Basic Salary {gross}", f"Gross Pay {gross}",
            f"PAYE {paye}", f"USC {usc}", "PRSI Class A1", f"EE PRSI {prsi}", "Net Pay 3,222.77",
            f"Tax Credits {credits}", f"Standard Rate Cut Off {cutoff}", extra]
    return "\n".join(r for r in rows if r)


@unittest.skipUnless(NODE, "node not installed")
class DocsCoreTest(unittest.TestCase):
    def run_js(self, expr):
        js = f"const D=require({json.dumps(str(ROOT / 'app/ui/docs-core.js'))});process.stdout.write(JSON.stringify({expr}))"
        return json.loads(subprocess.run([NODE, "-e", js], capture_output=True, text=True, check=True).stdout)

    def card(self, text, **opts):
        opts.setdefault("today", "2026-12-07")
        return self.run_js(f"D.explain({json.dumps(text)},{json.dumps(opts)})")

    def flags(self, card):
        return [p["text"] for p in card["problems"] if p["confidence"] != "low"]

    def test_recompute_four_weekly_2026(self):
        r = self.run_js(f"D.recompute(D.parsePayslip({json.dumps(slip())}))")
        self.assertEqual((r["paye"], r["usc"], r["prsi"]), (710.77, 90.06, 176.4))
        self.assertEqual((r["cutoff"], r["credits"]), (3384.62, 292.31))

    def test_correct_payslip_only_flags_low_credits(self):
        c = self.card(slip())
        self.assertEqual(c["type"], "payslip")
        f = self.flags(c)
        self.assertEqual(len(f), 1)
        self.assertIn("below the standard €4,000.00", f[0])
        self.assertEqual(c["actions"][0]["due"], "2026-12-14")      # check credits within a week
        self.assertIn("Gross €4,200.00", c["summary"][1])

    def test_standard_credits_and_right_tax_is_clean(self):
        # credits 4,000 → per period 307.69 → PAYE 695.39
        c = self.card(slip(credits="4,000.00", paye="695.39"))
        self.assertEqual(self.flags(c), [])
        self.assertEqual(c["actions"], [])
        self.assertIn("match", c["summary"][2])

    def test_paye_mismatch_over_one_euro_flagged_under_not(self):
        self.assertTrue(any("PAYE too high by €5.00" in f for f in self.flags(self.card(slip(paye="715.77")))))
        self.assertFalse(any("PAYE too" in f for f in self.flags(self.card(slip(paye="711.50")))))

    def test_prsi_rate_changes_on_1_october_2026(self):
        c = self.card(slip(date="30/10/2026"))                        # 4.35% → 182.70, payslip says 176.40
        self.assertTrue(any("PRSI too low by €6.30" in f for f in self.flags(c)))

    def test_2027_config(self):
        r = self.run_js(f"D.recompute(D.parsePayslip({json.dumps(slip(date='29/01/2027', credits='4,250.00', cutoff='46,500.00'))}))")
        self.assertEqual(r["prsi"], 182.7)                           # 4.35% until Oct 2027
        self.assertEqual(r["cutoff"], 3576.92)
        self.assertEqual(r["usc"], 88.83)                            # 2% band to €30,300
        r = self.run_js(f"D.recompute(D.parsePayslip({json.dumps(slip(date='29/10/2027'))}))")
        self.assertEqual(r["prsi"], 189.0)                           # 4.5% from 1 Oct 2027

    def test_never_guess_missing_numbers(self):
        c = self.card(slip(gross="", paye="", extra="").replace("Basic Salary \n", "").replace("Gross Pay \n", ""))
        lows = [p["text"] for p in c["problems"] if p["confidence"] == "low"]
        self.assertTrue(any("Couldn't read the gross pay" in t for t in lows))
        self.assertIsNone(c["facts"]["expected"])
        self.assertIn("couldn't read", c["summary"][1])

    def test_variable_pay_vs_history_and_owed_items(self):
        hist = [{"facts": {"variable": {"on-call": 300.0}}}, {"facts": {"variable": {"on-call": 320.0}}}]
        c = self.card(slip(extra="On-call 120.00"), history=hist)
        self.assertTrue(any("On-call is €120.00 vs your usual €310.00" in f for f in self.flags(c)))
        c = self.card(slip(), expect=["overtime"])
        self.assertTrue(any('"overtime" is missing' in f for f in self.flags(c)))

    def test_classify(self):
        cls = lambda t: self.run_js(f"D.classify({json.dumps(t)})")
        self.assertEqual(cls(slip()), "payslip")
        self.assertEqual(cls("Electricity bill MPRN 1000 Standing charge 0.50 Day units 300 kWh"), "energy")
        self.assertEqual(cls("Home insurance policy schedule. Excess €350. No claims discount 30% protected."), "insurance")
        self.assertEqual(cls("Revenue Local Property Tax notice. Choose your payment method on revenue.ie"), "revenue")
        self.assertEqual(cls("hello there"), "unknown")

    def test_revenue_letter_dates_and_amount(self):
        t = ("Revenue - Local Property Tax 2027\nAmount due: €405.00\nChoose your payment method by 2 December 2026.\n"
             "If you pay in full, payment is due by 11 January 2027.")
        c = self.card(t, today="2026-11-20")
        self.assertEqual(c["type"], "lpt")  # LPT letters get the band check (none here: dates still work)
        self.assertEqual(c["facts"]["amount"], 405.0)
        self.assertEqual(c["facts"]["dates"], ["2026-12-02", "2027-01-11"])
        self.assertEqual([a["due"] for a in c["actions"]], ["2026-11-29", "2027-01-08"])  # 3 days before each date
        self.assertTrue(c["actions"][0]["text"].startswith("Choose how to pay"))
        self.assertTrue(c["actions"][1]["text"].startswith("Pay"))

    def test_redact_hides_ids_keeps_amounts(self):
        t = ("PPS No: 1234567TA\nIBAN IE29 AIBK 9311 5212 3456 78\nSort code 93-11-52 Account 12345678\n"
             "Policy number HX-000000\nMPRN 10000000000\nmail a.b@example.com\nGross Pay 4,200.00 on 25/09/2026")
        r = self.run_js(f"D.redact({json.dumps(t)})")
        for secret in ["1234567TA", "IE29", "93-11-52", "12345678", "HX-000000", "10000000000", "a.b@example.com"]:
            self.assertNotIn(secret, r)
        self.assertIn("Policy number [hidden]", r)
        self.assertIn("Gross Pay 4,200.00 on 25/09/2026", r)

    def test_other_payslip_layouts(self):
        lines = ("Example Ltd Payslip\nPay Date 25/09/2026 Monthly\nER PRSI 464.10\nGross Pay to date 37,800.00\n"
                 "Gross Pay 4,200.00\nTax Paid 710.77\nUSC 90.06\nEE PRSI 176.40\nNet Pay 3,222.77")
        table = ("Example Ltd Payslip Pay Date 25/09/2026 Monthly\nGross Pay PAYE USC PRSI Net Pay\n"
                 "4,200.00 710.77 90.06 176.40 3,222.77\nTax Credits 333.33 Std Rate Cut Off 3,666.67")
        for t in (lines, table):                      # year-to-date, employer PRSI and PDF tables must not be read as this period
            p = self.run_js(f"D.parsePayslip({json.dumps(t)})")
            self.assertEqual([p[k] for k in ("gross", "paye", "usc", "prsi", "net")], [4200, 710.77, 90.06, 176.4, 3222.77], t)

    def test_date_formats_and_negative_deductions(self):
        self.assertEqual([d["iso"] for d in self.run_js(
            'D.datesIn("25 September 2026, Sep 25, 2026, 25-Sep-2026, 25.09.2026, 2026-09-25, 1st March 2027")')],
            ["2026-09-25"] * 5 + ["2027-03-01"])
        t = ("EXAMPLE LTD Payslip\nPay Date: 25-Sep-2026 Monthly\nGross Pay €4,200.00\nPAYE -613.33\nUSC -87.07\n"
             "PRSI -176.40\nNet Pay 3,323.20\nTax Credits 333.33\nStd Rate Cut Off 3,666.67")
        c = self.card(t)
        self.assertEqual((c["facts"]["payDate"], c["facts"]["paye"]), ("2026-09-25", 613.33))
        self.assertEqual(c["summary"][2], "Tax, USC and PRSI match. Nothing to do.")

    def test_weekly_and_fortnightly_round_trip(self):
        for freq, gross in (("Weekly", 900), ("Fortnightly", 1800)):
            n = 52 if freq == "Weekly" else 26
            base = (f"EXAMPLE LTD Payslip\nPay Date: 10/07/2026 {freq}\nGross Pay {gross:.2f}\nNet Pay 1.00\n"
                    f"Tax Credits {4000 / n:.2f}\nStd Rate Cut Off {44000 / n:.2f}")
            r = self.run_js(f"D.recompute(D.parsePayslip({json.dumps(base)}))")
            t = base + f"\nPAYE {r['paye']:.2f}\nUSC {r['usc']:.2f}\nPRSI {r['prsi']:.2f}"
            c = self.card(t)
            self.assertEqual(c["facts"]["frequency"], freq.lower())
            self.assertEqual(c["summary"][2], "Tax, USC and PRSI match. Nothing to do.", c["problems"])

    def test_never_crashes_on_junk(self):
        """Shuffled and cut-off lines from every kind of paper, plus junk: always a card with 3 clean summary lines."""
        from tests.test_docs_bills import bill, policy
        from tests.test_docs_lpt import lpt
        from tests.test_docs_quote import quote
        src = [slip(), bill(), policy(), lpt(), quote(), "", "€€€ ,,, 31/02/2026 band 99 kWh @", "x" * 20000]
        js = ("(()=>{const src=" + json.dumps(src) + ";let seed=7,bad=[],n=0;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;"
              "for(let i=0;i<300;i++){const L=src[i%src.length].split('\\n');"
              "const t=i<src.length?src[i]:L.sort(()=>rnd()-0.5).slice(0,1+Math.floor(rnd()*L.length)).join('\\n').slice(0,Math.floor(rnd()*4000));"
              "try{const c=D.explain(t,{today:'2026-12-11'});n++;"
              "if(c.summary.length!==3||c.summary.some(x=>typeof x!=='string'||/undefined|NaN|null/.test(x)))bad.push(c.summary.join('|'))}"
              "catch(e){bad.push(String(e))}}return {n,bad}})()")
        self.assertEqual(self.run_js(js), {"n": 300, "bad": []})

if __name__ == "__main__":
    unittest.main()
