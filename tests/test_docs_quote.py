"""Tradesperson quote checker (app/ui/docs-core.js in node): RGI / Safe Electric, deposit, cash, ex-VAT, validity.
Generic made-up quotes only."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")


def quote(*extra, trade="Boiler service and gas safety check", reg="RGI number on request"):
    return "\n".join(["Example Heating Ltd", "Quotation", trade, "Labour €120.00", "Parts and materials €40.00",
                      "Total price €160.00 incl VAT", "Deposit: none, pay on completion", reg,
                      "This quote is valid until 20 Dec 2026", *extra])


@unittest.skipUnless(NODE, "node not installed")
class QuoteTest(unittest.TestCase):
    def card(self, text):
        js = (f"const D=require({json.dumps(str(ROOT / 'app/ui/docs-core.js'))});"
              f"process.stdout.write(JSON.stringify(D.explain({json.dumps(text)},{{today:'2026-12-09'}})))")
        return json.loads(subprocess.run([NODE, "-e", js], capture_output=True, text=True, check=True).stdout)

    def test_good_gas_quote(self):
        c = self.card(quote(reg="RGI registration 000000"))
        self.assertEqual(c["type"], "quote")
        self.assertEqual(c["summary"][2], "Nothing worrying. Fine to book.")
        self.assertIn("€160.00", c["summary"][1])
        self.assertEqual(c["actions"], [{"text": "Quote valid until 20 Dec 2026: decide", "due": "2026-12-18"}])

    def test_gas_without_rgi_big_deposit_cash(self):
        c = self.card(quote("50% deposit upfront", "Cash price available", reg=""))
        texts = " ".join(p["text"] for p in c["problems"])
        self.assertIn("No RGI number", texts)
        self.assertIn("Cash", texts)
        self.assertIn("Check the installer on rgii.ie before booking", [a["text"] for a in c["actions"]])
        c2 = self.card(quote(reg="RGI 000000").replace("Deposit: none, pay on completion", "Deposit €100.00 in advance"))
        self.assertIn("Asks for 63% before the job", " ".join(p["text"] for p in c2["problems"]))

    def test_electric_ex_vat(self):
        c = self.card(quote(trade="Rewire kitchen sockets", reg="").replace("incl VAT", "ex VAT"))
        texts = " ".join(p["text"] for p in c["problems"])
        self.assertIn("No Safe Electric number", texts)
        self.assertIn("about €181.60", texts)
        self.assertIn("+ VAT", c["summary"][1])


if __name__ == "__main__":
    unittest.main()
