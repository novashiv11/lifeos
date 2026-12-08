"""House Brain phase 3: "Can wait" hides an item until the weekly admin hour; the admin-hour digest notification
(max 5 things); the 2-minute house setup creates yearly/monthly reminders (LPT dates, boiler, PRSI check …)."""
import json
import unittest
from datetime import date, timedelta

from tests.test_e2e import PhoneBase


def next_on(mm, dd):
    t = date.today()
    d = date(t.year, mm, dd)
    return d if d > t else date(t.year + 1, mm, dd)


def next_weekday(py_weekday):  # Monday=0 … Saturday=5
    t = date.today()
    return t + timedelta(days=(py_weekday - t.weekday()) % 7 or 7)


class AdminHourTest(PhoneBase):
    def setUp(self):
        super().setUp()
        self.pg.evaluate("localStorage.setItem('lifeos.settings', '{}'); 0")
        self.pg.reload()
        self.pg.wait_for_function("typeof items !== 'undefined' && backend && R2.migrated")

    def nudges(self):
        self.pg.wait_for_timeout(300)
        return self.pg.evaluate("""new Promise(ok => { const r = indexedDB.open('lifeos', 1);
          r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('nudges');
          q.onsuccess = () => ok(JSON.parse(q.result || '[]')); }; })""")

    def test_can_wait_moves_item_to_admin_hour(self):
        self.pg.evaluate("""(async()=>{const t=R2.todayIso();
          await R2.create('task',{title:'Car tax',due_date:R2.addDays(t,-1)});
          await R2.create('task',{title:'Dentist',due_date:R2.addDays(t,2)});render()})(); 0""")
        self.pg.wait_for_function("items.size === 2")
        self.assertIn("Car tax", self.pg.inner_text(".td-next"))
        self.pg.click("[data-td-wait]")
        self.pg.wait_for_function("document.querySelector('.td-next') && document.querySelector('.td-next').innerText.includes('Dentist')")
        sat = next_weekday(5).isoformat()
        self.assertEqual(self.pg.evaluate("[...items.values()].find(i => i.text === 'Car tax').snooze_until"), sat)
        self.assertIn("+1 later", self.pg.inner_text("#view"))
        n = self.nudges()
        self.assertFalse([x for x in n if x["kind"] == "due" and x["text"] == "Car tax"])   # no daily nag while it waits
        digest = [x for x in n if x["kind"] == "digest"]
        self.assertEqual(digest[0]["date"], sat)
        self.assertIn("Car tax", digest[0]["text"])

    def test_digest_has_at_most_five(self):
        self.pg.evaluate("""(async()=>{const t=R2.todayIso();
          for(let k=0;k<8;k++)await R2.create('task',{title:'thing '+k,due_date:R2.addDays(t,k)});render()})(); 0""")
        self.pg.wait_for_function("items.size === 8")
        d = [x for x in self.nudges() if x["kind"] == "digest"][0]
        self.assertTrue(d["text"].startswith("Admin hour: 5 things · thing 0, thing 1"))

    def test_house_setup_creates_reminders(self):
        self.pg.click("[data-v='setup']")
        self.pg.wait_for_selector("[data-su-add]")
        self.pg.fill("[data-su-date='insurance']", "2027-03-01")
        self.pg.select_option("#suDay", "0")                               # Sunday admin hour
        self.pg.click("[data-su-add]")
        self.pg.wait_for_function("items.size === 7")                       # pet meds unticked by default
        recs = {r["title"]: r for r in self.pg.evaluate("[...items.values()]")}
        self.assertEqual(recs["LPT: choose how to pay"]["due"][:10], next_on(12, 2).isoformat())
        self.assertEqual(recs["LPT: payment due"]["due"][:10], next_on(1, 11).isoformat())
        self.assertEqual(recs["Home insurance renewal"]["repeat"], {"every": 1, "unit": "year"})
        self.assertIsNone(recs["Energy contract ends"]["due"])             # date unknown: never guessed
        self.assertNotIn("Pet meds", recs)
        self.assertEqual(self.pg.evaluate("settings.adminDay"), 0)
        self.assertEqual(self.pg.get_attribute("body", "data-view"), "now")
        self.assertFalse(self.pg.is_visible("[data-v='setup']"))            # link gone once done
        self.assertEqual(self.pg.evaluate("LIFEOS_ADMIN_DAY()"), next_weekday(6).isoformat())


if __name__ == "__main__":
    unittest.main()
