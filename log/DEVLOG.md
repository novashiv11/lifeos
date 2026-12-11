# Dev Log (append one entry per session, newest at bottom)

Older entries were removed (privacy); see git history of Project-1 if ever needed.

## Session 22 (2026-11-05): v4.0 Phase 1 — typed records, Cases, Today
- Founder wrote a full refactor spec; plan in docs/REFACTOR_PLAN.md, approved ("Next").
- app/ui/records.js: typed records layered on classic items (text/domain/due/done kept in sync both ways), store lifeos.v2 {records, trash}; v1 key kept as backup; Irish working days (bank holidays computed).
- app/ui/v4.js: reviewed migration (type/area/title per row, Split, Skip, preference lines → settings), Trash in Me (restore / delete now, 30-day purge); fresh phones start on v4.
- app/ui/cases.js (agent): case list/detail, 4-rung Irish ladder, log contact → +5 working days, legal-window deadlines from delivery date, resolve/reopen with undo.
- app/ui/today.js: Today home, max 5 ranked rows (late → 7 days → Needs-info → project → decide-for-me), Cases strip, quick-add.
- 113 tests OK. Deployed lifeos main 07df2e1. Next: Phase 2 (Jarvis JSON actions + confirm cards, settings in prompt, relevant-context only).

## Session 23 (2026-11-07): Money Phase 1
- Founder spec: Money module (local-first, encrypted). Built in the existing stack (app/ui modules, no framework).
- money-core.js (node-testable): Revolut + bank CSV parsing, ids/de-dup (n-th identical row), pending→completed, REVERTED skipped,
  SPEND/SAVE/INTERNAL/INCOME detection ("my names" setting for own-account transfers), refund netting, learning merchant rules,
  dashboard (fixed bills not extrapolated), tie-out with gap rows, what-changed, merchant frequency.
- money-xlsx.js + money-esb.js (agent): zip/xlsx reader for the tracker Ledger sheet; ESB HDF register reads with day/month-swap repair.
- money.js: encrypted IndexedDB store (AES-GCM, non-extractable device key), dashboard, stacked bars, share, trend, merchants, drill-down on every number, manual entry, export/restore.
- 131 tests OK. Deployed. Next: Phase 2 (budgets, bills, electricity charts).

## Session 24 (2026-11-08): PM review + v4.1 home feed
- Founder: "point of whole app is missing" and asked a PM (agent with his chats + life context) to answer all open questions.
- PM decisions: point = "Jarvis sorts your Irish life admin and gets you what you're owed"; home = one feed, max 5 cards (⚖️ chase → ⏳ don't forget → 💶 claim) + 📊 money one-liner; doer MVP = PRSI dental + optical only (hearing later, no LLM rewrite); panel data via allowed hosts (fallback: founder download); Money: fix parsing on real files before Phase 2; privacy: make Project-1 private, no force-push.
- Built: today.js feed per that order (claims via window.LIFEOS_CLAIMS hook for S2), money one-liner, home bar routes questions to Jarvis, ⋯ menu = Home · Money · Cases · Jarvis · Me (+ More tools).
- lifeos repo history checked: only generic broker names, no personal data → no recreate needed.
- 133 tests OK. Deployed. Next: S2 doer MVP (dental + eye).

## Session 25 (2026-11-10): review + master plan (no code)
- Founder asked for a full review and a plan for the "perfect life assistant", token-optimised.
- docs/MASTER_PLAN.md: honest review (6 home pivots, 0 real-data validation, ~1,100 legacy lines), fixed point, category map, product rules, P0–P5 with exit criteria, risks, token rules.
- ROADMAP rewritten (Now = P0 clean and prove). CLAUDE.md rewritten for the new point, map and cheaper sessions.
- DEVLOG trimmed to 3 entries (24 moved to log/ARCHIVE.md); old strategy docs archived (since removed).

## Session 26 (2026-11-11): v4.2 P0 clean-up
- Removed legacy screens and tests: orb, Focus stack, timeline, tax calendar (`finance.js`), food (incl. Open Food Facts lookup), life wheel, week review, weekly prompt. Camera now: barcode/QR → note, photo → Jarvis.
- `lifeos.html` 1,443 → 1,252 lines; 4 modules + 5 test files deleted; manifest shortcuts = Money, Cases, Jarvis; privacy page updated.
- Lesson: a range cut also removed `buzz`/`colorOf`/`AREA_COLORS` (56 test failures); found by diffing defined names old vs new. Always run that check after cutting.
- Older tests now run with the List as home (`settings.home="today"`). 103 tests OK. Deployed lifeos main f552611.
- P0 still open on the founder side: v4 upgrade + one Money import on his phone; make Project-1 private; allow gov.ie hosts.

## Session 27 (2026-11-12): v4.3 Claim (P1) + v4.4 case drafts
- P1 doer MVP: `entitle-core.js` (pure rules, renewals, draft, PPS scrub, mailto/BCC, router), `schemes.js` (PRSI dental + optical, gov.ie links), `benefits.js` (profile once, cards, provider step = Maps + official list, email draft, Mark booked → deadline for next eligibility), home claim cards, typing "dental check-up" opens the scheme (dated notes like "dentist on friday" still save).
- Scheme facts came from search extracts of gov.ie/citizensinformation.ie (hosts blocked here): re-read the pages when allowed; provider panel data still missing.
- `case-draft.js`: message per escalation step (1 support, 2 formal complaint, 3–4 summary + ECC/CCPC/Small Claims links); "I sent it" logs contact and sets +5 working days.
- Fixed: Claim form redrew on change and dropped the keyboard. 111 tests OK. Deployed.
- Founder (mid-session): "app needs to be like my second brain" → proposal sent, awaiting his pick.

## Session 28 (2026-11-12): direction change — Jarvis in Claude, app parked
- Founder: "I don't understand what this does. I want what I do daily in chats with you, all in one place with my context; offload more over time. Think yourself, don't ask."
- Decision: his second brain = a Claude Project "Jarvis" (instructions with his context, playbooks for entitlements / disputes / money / buying / tradespeople, commands status · brief · refresh · offload). Sent him a private setup page (not in the repo).
- App stays deployed at v4.4, no new features. ROADMAP and CLAUDE.md updated. No code changed.

## Session 29 (2026-11-12): v4.5 growth add-on
- Founder asked for a small learning/growth add-on. Home feed: one "🌱" question a day (lowest priority card), answer saved as a journal record, streak in `settings.grow`; "Aaj nahi" skips.
- Jarvis Project instructions (private file) gained `learn <topic>`, `reflect` and a light GROWTH rule. 112 tests OK. Deployed.

## Session 30 (2026-11-22): v5.0 ponytail refactor — app = Jarvis pocket
- Founder: "use the new skill: refactor, review, redo, repurpose". Used ponytail (least code that works).
- App repurposed to what a chat can't do: remind on time, quick capture, Ask Jarvis ↗ / Paste from Jarvis bridge, private Money, 🌱 growth card.
- Deleted: in-app AI chat + voice + prompts + teach panel, Cases, Claim, letters, camera, Drive sync, their tests and docs. `lifeos.html` 1,255 → ~860 lines; JS total ~4,230 → ~2,250. 68 tests OK.
- Caught by tests: cutting the camera block also removed the backup-restore listener; restored. Rule: after a cut, check listeners, not only names.
- Env: Chromium moved to /opt/pw-browsers/chromium and playwright needed `pip install`; paths updated. Jarvis setup file re-sent (scratchpad had been wiped) with a LIFEOS reminder rule.

## Session 31 (2026-11-22): v5.1 senior review (agent-skills) + skill routing
- Founder: "use the new skills like a senior pro, ask what's relevant". Asked 4 questions (IG goal, first task, reply style, clips); answers: all 3 goals, rest "idk" → decided: ADHD-mode replies by default; IG work starts when clips arrive.
- Jarvis Project instructions gained a MY SKILLS section. File re-sent (private).
- /review of v5.0 → fixed leftover daily notification and chase card; removed ~50 dead CSS rules. Red→green tests. 70 tests OK; browser verify clean. Deployed.

## Session 32 (2026-11-23): source moved to novashiv11/lifeos (dev), CI + auto-deploy
- Founder: "create branch etc, you're senior pro" → "Next". Project-1 `main` is ToolNest (unrelated), so LifeOS gets its own home.
- `novashiv11/lifeos`: new branch `dev` = source snapshot of Project-1@f389876 (history NOT copied: old commits had personal details). `main` stays the built site; Pages settings unchanged.
- `.github/workflows/ci.yml`: tests on every push/PR (dev, feat/*); push to dev with green tests → build → publish to `main`.
- This Project-1 branch is now history only. Work in lifeos@dev; one change per `feat/*` → PR → CI → merge.

## Session 33 (2026-11-23): first offload skill — irish-dispute
- Disputes are his most repeated life-admin task, so the first offload skill is `skills/irish-dispute/SKILL.md`: facts → what the law gives (CRA 2022: 30-day reject, repair/replace then refund, 12-month presumption, 6-year limit; 14-day online cooling-off) → 4-rung ladder (seller → formal complaint → ECC/CCPC/chargeback → Small Claims €2,000/€25) → draft + case card + LIFEOS chase line (5 working days).
- Facts from web-search extracts of ccpc.ie / courts.ie / eccireland.ie (pages blocked here); unconfirmed points are marked in the skill. Generic: no personal data. Founder uploads the zip in claude.ai → Skills.

## Session 34 (2026-11-27): v6 home = "Yaad" (founder: "I don't use it, I don't understand it")
- Old home mixed 3 jobs (🌱 question, bank-file prompt, "ask anything" box) under an abstract tagline. Mockup sent first; founder waved off the question, so decided for him.
- Home now does one job: "Likh do, time pe yaad dilaunga." Input "Kya yaad dilaun?" + example; list Late → Is hafte → Baad mein (first 5, "+N aur") → Bina date; ✓ per row; one "Jarvis se help lo ↗" button.
- Deleted: 🌱 growth card, money one-liner on home (Money stays in ⋯), needs-info date card, 5-card cap. Notes/facts/projects never show as reminders.
- Example text checked against the parser ("har mahine 1 ko" does not parse; hint uses "rent monthly 1st"). 68 tests OK.

## Session 35 (2026-11-27): pro review → app frozen, privacy scrub
- Founder: "think like a pro IT company, best path, is it public, remove my personal info". Product, critic and research agents (≤200 words each) agreed: stop building; Jarvis in Claude + Google Calendar for reminders; metric = closed loops/week; Play Store dropped for now.
- Public check: `novashiv11/lifeos` and `Project-1` are both public with GitHub Pages. The GitHub username itself contains personal words (only the founder can rename).
- Removed from the repo tree: `log/ARCHIVE.md`, `docs/archive/`, founder-specific lines (country, banks, skill names). CLAUDE.md cut to ~20 lines; code map → `docs/MAP.md`.
- Still in old history (needs founder): Project-1 commits (name, email, a seller name) and the lifeos branch `feat/irish-dispute-skill` (first name). Deleting branches via API is blocked here.

## Session 36 (2026-12-07): House Brain phase 1 — documents + payslip checker (v7.0)
- Founder's spec: "LifeOS – House Brain". Kept the existing stack (plain JS PWA); plan in `docs/HOUSE_BRAIN.md`.
- `docs-core.js`: classify (payslip / energy / insurance / revenue), payslip recompute (PAYE, USC, PRSI; 2026 + 2027 config), flags with confidence, actions with due dates; letters: amount + upcoming dates → actions 3 days before.
- `docs.js`: Documents screen (file, 📷 scan, paste, Android share sheet via sw.js POST /share), PDF text (vendored pdf.js), OCR (tesseract.js on demand), encrypted store, Save → reminders, export / delete all. Home gets one "📄 Explain a bill, payslip or letter" button.
- Founder's exact payslip numbers checked locally only (not in the public repo); repo tests use made-up figures. OCR verified with a local copy of the CDN files.

## Session 37 (2026-12-08): home v8 + phase 3 admin hour (v8.1)
- Founder: "random crap, too much text". Product + mobile-UX agents → home v8: Add a paper → Do next (one item, big Done) → 4 more this week (one-line rows) → "+N later". Paper card: one bold verdict, actions, one "Remind me"; reasons under Details.
- Phase 3: `setup.js` 2-minute house setup (LPT 2 Dec / 11 Jan, boiler, insurance, energy end, PRSI dental+eye, GP, pet meds off by default; unknown dates stay empty, never guessed) + admin-hour day (default Sat).
- "Can wait" on Do next → `snooze_until` = next admin day; no daily nag while waiting; weekly `digest` notification with max 5 things.
- Bug caught by test: setup inputs were wiped by re-renders → typed values kept in memory.

## Session 38 (2026-12-08): CI flake fix + phase 2 money gaps (v8.2)
- Dev CI red after PR #8: share test timed out waiting for the service worker. `PhoneBase.wait_sw()` waits for ready, reloads until it controls (PR #9).
- `money-core.js`: `weeklySpikes` (≥€50 and ≥2× usual+20, or ≥€200 with no history), `setup` tag kept out of spend/categories, tie-out line, `setTag`.
- `money.js`: spike cards on top, "House setup" tick in drill-down, ₹ toggle (rate from settings, data stays €).
- Phase 4 (v8.3): energy bill recompute (units × rate + standing + PSO − discount, 9% VAT; >€2 gap flagged), kWh/day and unit rate vs last bill, estimated reading → "send a reading", contract end → compare 14 days before, no pay reminder on direct debit.
- Home insurance: covered / not covered per section, excess ≥€500, unprotected no-claims, premium +10% vs last year, renewal → 2 quotes 21 days before, claims line. Flags quote the source line.

## Session 39 (2026-12-08): LPT checker (v8.4)
- Last checker from the spec. Revenue LPT letters: band 2026–2030 table, charge must sit in basic ±15%, value vs band, council % shown; dates → actions as before. Sources: Revenue valuation bands page + technical paper (via search; site fetch blocked).

## Session 40 (2026-12-09): Ask Jarvis about a paper (v8.5)
- Spec privacy rule: AI gets only extracted text, user sees what's sent. Card Details: "Ask Jarvis about this ›" opens claude.ai/new with the app's findings + redacted text (PPS, IBAN, sort code, account/policy/MPRN numbers, emails, long digit runs hidden). Details now shows that redacted text.

## Session 41 (2026-12-09): tradesperson quote checker (v8.6)
- New paper type `quote`: RGI / Safe Electric number missing, >30% upfront, cash, ex-VAT (+13.5%), labour vs materials, valid-until reminder. Generic fixtures in `tests/test_docs_quote.py`.
- v8.7: each action on a paper card has "📅 Calendar" (Google Calendar add-event link, all-day on the due date). Research said Calendar alerts are the reliable phone reminder; in-app nudges stay as backup.
- v8.8 reader hardening (no real data needed): payslip year-to-date and employer-PRSI lines no longer read as this period; "Tax Paid" = PAYE; PDF tables (label row + amount row) mapped by column instead of every field = first number. Energy rows without "@" ("Day 450 kWh 35.00c"), and "excl. VAT" lines no longer taken as VAT/total.
- v8.9 "Better kr": card's bold line is now the strongest flag itself (not "2 things to check"), "+N more under Details"; actions carry their reason ("… (PAYE +€9.23)") so Do next makes sense alone; "Remind me" returns to Home where Do next shows the first one.
- v8.10 testing pass: real-PDF tests (`tests/test_docs_pdf_layouts.py`, pdf.js in the phone page) on YTD-column tables, label-row/value-row tables, bold labels + right values, energy and insurance tables, broken PDF. Found: bold labels split from their values (fixed y-buckets) → lines now grouped by baseline within half a text height. Also: "25-Sep-2026" / "Sep 25, 2026" dates, deductions shown as negatives, weekly/fortnightly round trip, 300-case junk fuzz never crashes.
