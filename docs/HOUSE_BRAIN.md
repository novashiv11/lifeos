# LifeOS – House Brain (plan of record, 2026-12-07)

**Promise:** share any household document → the app says, in plain English, what it is, whether anything looks wrong, what to do and by when, then reminds you. Every screen lowers mental load.

**Privacy:** local-first, AES-GCM encrypted IndexedDB, no bank logins, no analytics. No AI calls yet (rules only). If one is added: only the needed extracted text, never images by default, and the user sees what was sent. Export and delete all in one tap per screen.

## Phases
| Phase | Scope | State |
|---|---|---|
| 1 | Document pipeline (file, camera, share sheet, paste; PDF text, OCR fallback, CSV/XLSX) + payslip checker + letter dates | **Done** (v7.0) |
| 2 | Money picture: Revolut CSV/XLSX + BOI CSV, SPEND/SAVE/INTERNAL/INCOME, refunds, pending, learning rules, month vs average, savings rate, tie-out, top 3 changes | **Done** (v8.2): weekly spike card (last 7 days vs 12-week usual), "House setup" tick on a transaction (kept out of spending, shown on its own line and in tie-out), ₹ view toggle |
| 3 | Autopilot: reminders from documents + onboarding checklist (boiler, LPT 2 Dec / 11 Jan, insurance, energy contract end, PRSI Treatment Benefit yearly, pet meds monthly, health checks, dispute follow-ups); weekly "admin hour" digest (max 5); "can wait" snooze | **Done** (v8.1): setup checklist, "Can wait" (`snooze_until`), weekly digest nudge. Reminders from papers: done in phase 1 |
| 4 | Energy bill checker (units × rates + standing charge − discount + VAT 9%, cost/day, kWh/day vs history, contract end, price jumps) and home insurance (sections, excesses, NCD protected, helpline, clause quotes for questions) | **Done** (v8.3): `checkEnergy` / `checkInsurance` in `docs-core.js`; each flag quotes the line it came from |

## LPT checker (v8.4)
- `checkLPT` in `docs-core.js` for Revenue letters that mention Local Property Tax. 2026–2030 table (value on 1 Nov 2025): band 1 to €240k = €95, band 2 to €315k = €235, then €105k bands at 0.0906% of the mid-point (bands 3–5 = €333 / €428 / €523, checked against Revenue's table), plus 0.25% of the mid-point above €1.26m for bands 12–19 (formula, not checked line by line). Over €2.1m: not rechecked.
- Flags: charge outside basic ±15% (council adjustment), declared value in a different band. Shows the council adjustment it implies.

## Tradesperson quote checker (v8.6, first slice of the phase-2 Tradesperson stub)
- `checkQuote`: gas/boiler without an RGI number (high) → check rgii.ie; electrical without Safe Electric (medium) → check safeelectric.ie; >30% upfront; cash only; ex-VAT price (+13.5%); labour/materials not split (low); "valid until" → decide 2 days before.

## Payslip checker (phase 1)
- Yearly config `TAX` in `app/ui/docs-core.js`: 2026 band €44,000, credits €2,000 + €2,000, USC 0.5% to €12,012 / 2% to €28,700 / 3% to €70,044 / 8%, PRSI 4.2% then 4.35% from 1 Oct 2026; 2027 band €46,500, credits €2,125 + €2,125, USC 2% band to €30,300, PRSI 4.5% from 1 Oct 2027. Add a year = add one entry.
- Per-period (non-cumulative) recompute; payroll uses cumulative maths, equal while pay is steady, so small PAYE gaps (< €25) are "medium" confidence. Pension contributions reduce PAYE-taxable pay. PRSI credit for €352–€424/week applied.
- Flags: credits below standard, PAYE/USC/PRSI off by more than €1, variable pay ±30% vs the user's average, items the user said are owed but missing. Unreadable values show "couldn't read" and their check is skipped.
- Year-to-date history = saved payslip cards.

## Phase-2 data model stubs (not built)
```
Tradesperson {id, name, trade: "gas"|"electric"|"plumbing"|..., reg: {body: "RGI"|"Safe Electric"|null, number, verified_on}, reviews: [{source, score, url}],
  checklist: {written_quote, scope, materials, photos_before, photos_after, pay_on_completion, red_flags: []}, jobs: [job id]}
Dispute  = existing record type "case" (records.js): seller, timeline[{at, channel, by, i_said, they_said}], evidence[], waiting_on, next_action(_date), rung 1-4 (seller → formal → CCPC/ECC/chargeback → Small Claims); drafts come from the irish-dispute skill
FinishItem {id, room, title, budget_eur, spent_eur, status: "idea"|"quoted"|"booked"|"done", tradesperson_id, due_date}
```
