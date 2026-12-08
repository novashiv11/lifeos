"""Money picture gaps (House Brain phase 2): weekly spike alert, "house setup" tag kept out of spending but in the tie-out."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")
JS = r"""
const M=require(process.argv[2]), S=M.defaultSettings(), out={};
const rows=["Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance"];
const add=(d,desc,a)=>rows.push(`CARD_PAYMENT,Current,${d} 10:00:00,${d} 10:00:00,${desc},${a},0.00,EUR,COMPLETED,0`);
for(let w=2;w<=12;w++){const d=new Date("2026-12-08T12:00");d.setDate(d.getDate()-7*w);add(d.toISOString().slice(0,10),"Amazon.ie*AA",-60)}
add("2026-12-06","Amazon.ie*BB",-423); add("2026-12-07","Tesco Stores 1",-40); add("2026-12-05","New Sofa Shop",-150);
rows.push("TOPUP,Current,2026-12-01 08:00:00,2026-12-01 08:00:00,Payment from Bank Account,1000.00,0.00,EUR,COMPLETED,0");
const db=M.merge({txns:[]},M.parseRevolut(rows.join("\n")),S).db;
out.spikes=M.weeklySpikes(db.txns,"2026-12-08");
const before=M.monthTotals(db.txns,"2026-12",S), tie0=M.tieOut(db.txns,"2026-12",S);
const amz=db.txns.find(t=>t.desc==="Amazon.ie*BB"); M.setTag(db,amz.id,"setup");
const after=M.monthTotals(db.txns,"2026-12",S), tie1=M.tieOut(db.txns,"2026-12",S);
out.spend=[before.spend,after.spend]; out.setup=after.setup; out.gap=[tie0.gap,tie1.gap];
out.spikesAfterTag=M.weeklySpikes(db.txns,"2026-12-08");
out.drill=M.filterTxns(db.txns,{month:"2026-12",tag:"setup"},S).map(t=>t.desc);
M.setTag(db,amz.id,null); out.untagged=M.monthTotals(db.txns,"2026-12",S).spend;
process.stdout.write(JSON.stringify(out));
"""


@unittest.skipUnless(NODE, "node not installed")
class MoneyGapsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        r = subprocess.run([NODE, "-e", JS, "x", str(ROOT / "app/ui/money-core.js")], capture_output=True, text=True, check=True)
        cls.o = json.loads(r.stdout)

    def test_weekly_spike(self):
        self.assertEqual(self.o["spikes"], [{"merchant": self.o["spikes"][0]["merchant"], "now": 423, "usual": 55}])
        self.assertIn("amazon", self.o["spikes"][0]["merchant"].lower())   # Tesco €40 and a new €150 shop are not spikes

    def test_house_setup_tag(self):
        self.assertEqual(self.o["spend"], [613, 190])        # tagged buy leaves spending
        self.assertEqual(self.o["setup"], 423)
        self.assertEqual(self.o["gap"][0], self.o["gap"][1])  # tie-out unchanged
        self.assertEqual(self.o["spikesAfterTag"], [])
        self.assertEqual(self.o["drill"], ["Amazon.ie*BB"])
        self.assertEqual(self.o["untagged"], 613)


if __name__ == "__main__":
    unittest.main()
