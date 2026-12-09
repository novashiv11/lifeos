"""House Brain phase 4 (app/ui/docs-core.js in node): energy bill recompute (units × rate + standing + PSO − discount,
9% VAT), usage and rate vs past bills, estimated readings, contract end; home insurance cover, excess, no-claims,
premium vs last year, renewal. Generic made-up fixtures only."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")


def bill(total="226.81", reading="Meter reading (A) actual", contract="Your fixed price contract ends 31 Mar 2027",
         pay="Payment due by 18 Dec 2026", day_rate="35.00c"):
    return "\n".join(["Example Energy Ltd - Electricity bill", "MPRN 10000000000", "Billing period 01 Oct 2026 to 30 Nov 2026",
                      reading, f"Day units 450 kWh @ {day_rate}", "Night units 120 kWh @ 18.00c",
                      "Standing charge 61 days @ €0.7500", "PSO levy 3.23", "Discount -20.00", "VAT @ 9% 18.73",
                      f"Total amount due €{total}", pay, contract])


def policy(ncd="No claims discount 5 years, not protected", premium="310.00", excess="350"):
    return "\n".join(["Example Insurance DAC", "Home Insurance Policy Schedule", "Policy number HX-000000",
                      "Period of insurance 01/03/2026 to 28/02/2027", "Buildings: Not covered", "Contents: Covered €40,000",
                      "Accidental damage: Not covered", "All risks: Covered €2,000", "Legal expenses: Included",
                      "Home emergency: Yes", "Liability: €3,000,000", f"Standard excess €{excess}", "Subsidence excess €1,000",
                      ncd, f"Total annual premium €{premium}", "24 hour claims helpline 1800 000 000"])


@unittest.skipUnless(NODE, "node not installed")
class BillsTest(unittest.TestCase):
    def card(self, text, **opts):
        opts.setdefault("today", "2026-12-07")
        js = (f"const D=require({json.dumps(str(ROOT / 'app/ui/docs-core.js'))});"
              f"process.stdout.write(JSON.stringify(D.explain({json.dumps(text)},{json.dumps(opts)})))")
        return json.loads(subprocess.run([NODE, "-e", js], capture_output=True, text=True, check=True).stdout)

    def test_energy_bill_adds_up(self):
        c = self.card(bill())
        self.assertEqual(c["type"], "energy")
        f = c["facts"]
        self.assertEqual((f["days"], f["kwh"], f["kwhDay"], f["costDay"], f["rate"]), (61, 570, 9.34, 3.72, 0.35))
        self.assertEqual(c["summary"][2], "The bill adds up. Nothing wrong.")
        self.assertIn("€226.81 total", c["summary"][1])
        self.assertEqual([(a["text"], a["due"]) for a in c["actions"]],
                         [("Contract ends 31 Mar 2027: compare and switch", "2027-03-17"), ("Pay energy bill €226.81", "2026-12-16")])

    def test_energy_total_wrong_and_estimated(self):
        c = self.card(bill(total="246.81", reading="Meter reading (E) estimated"))
        texts = " ".join(p["text"] for p in c["problems"])
        self.assertIn("add up to €226.81", texts)
        self.assertIn("estimated", texts)
        acts = [a["text"] for a in c["actions"]]
        self.assertIn("Send a meter reading to the supplier", acts)
        self.assertIn("Ask the supplier to explain the bill total", acts)
        self.assertEqual(c["summary"][2], "2 things to check.")

    def test_energy_vs_last_bill_and_ended_contract(self):
        prev = {"type": "energy", "facts": {"kwhDay": 6, "rate": 0.30}}
        c = self.card(bill(contract="Your fixed price contract ended 30 Sep 2026"), history=[prev])
        texts = " ".join(p["text"] for p in c["problems"])
        self.assertIn("9.34 kWh a day vs your usual 6", texts)
        self.assertIn("Unit rate up from 30c to 35c", texts)
        self.assertIn("contract ended on 30 Sep", texts)
        self.assertEqual(sum("Compare energy prices" in a["text"] for a in c["actions"]), 1)

    def test_direct_debit_needs_no_pay_reminder(self):
        c = self.card(bill(pay="Paid by direct debit on 18 Dec 2026"))
        self.assertFalse(any(a["text"].startswith("Pay") for a in c["actions"]))

    def test_unreadable_bill_says_so(self):
        c = self.card("Example Energy electricity bill\nMPRN 1\nTotal amount due €80.00")
        self.assertEqual(c["type"], "energy")
        self.assertIn("Couldn't read units", c["problems"][0]["text"])

    def test_energy_table_layout(self):
        t = ("Example Energy electricity bill MPRN 1\nBilling period 01/10/2026 - 30/11/2026\nDescription Units Unit price Amount\n"
             "Day 450 kWh 35.00c €157.50\nNight 120 kWh €0.1800 €21.60\nStanding Charge 61 days €0.7500 €45.75\n"
             "Total charges excl. VAT €224.85\nVAT 9% €20.24\nAmount due €245.09")
        c = self.card(t)
        self.assertEqual((c["facts"]["kwh"], c["facts"]["vat"], c["facts"]["total"]), (570, 20.24, 245.09))
        self.assertEqual(c["summary"][2], "The bill adds up. Nothing wrong.")

    def test_home_insurance(self):
        c = self.card(policy())
        self.assertEqual(c["type"], "insurance")
        self.assertEqual(c["title"], "Home insurance · renews 28 Feb 2027")
        f = c["facts"]
        self.assertEqual((f["premium"], f["excess"], f["helpline"], f["renewal"]), (310, 350, "1800 000 000", "2027-02-28"))
        self.assertEqual(f["sections"]["Buildings"], False)
        self.assertEqual(f["sections"]["Contents"], True)
        self.assertEqual(f["sections"]["Legal expenses"], True)
        texts = [p["text"] for p in c["problems"]]
        self.assertIn("Not covered: Buildings, Accidental damage.", texts)
        self.assertTrue(any("isn't protected" in t for t in texts))
        self.assertIn("Accidental damage: Not covered", c["problems"][0]["quote"])
        self.assertEqual(c["actions"], [{"text": "Insurance renews 28 Feb 2027: get 2 quotes", "due": "2027-02-07"}])

    def test_insurance_table_and_excess_with_subsidence_on_same_line(self):
        t = policy().replace("Standard excess €350\nSubsidence excess €1,000", "Excess €350 (subsidence excess €1,000)")
        t = t.replace("Buildings: Not covered", "Buildings Not insured -").replace("Contents: Covered €40,000", "Contents Insured €40,000")
        f = self.card(t)["facts"]
        self.assertEqual((f["excess"], f["sections"]["Buildings"], f["sections"]["Contents"]), (350, False, True))

    def test_insurance_premium_up_high_excess_protected_ncd(self):
        prev = {"type": "insurance", "facts": {"premium": 250}}
        c = self.card(policy(ncd="No claims bonus 5 years protected", excess="600"), history=[prev])
        texts = " ".join(p["text"] for p in c["problems"])
        self.assertIn("Premium up from €250.00 to €310.00 (+24%)", texts)
        self.assertIn("Excess is €600.00", texts)
        self.assertNotIn("isn't protected", texts)
        self.assertIn("Ask the insurer for a lower price, or switch", [a["text"] for a in c["actions"]])

    def test_payslip_history_ignores_other_types(self):
        c = self.card(bill(), history=[{"type": "payslip", "facts": {"kwhDay": 1, "rate": 0.1}}])
        self.assertEqual(c["summary"][2], "The bill adds up. Nothing wrong.")


if __name__ == "__main__":
    unittest.main()
