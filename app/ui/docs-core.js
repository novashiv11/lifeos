/* Docs core (House Brain): classify a document's text, run the checker for its type and return a plain-English card:
   {type, title, summary[3], problems[{text,confidence}], actions[{text,due}], facts{}}.
   Pure functions, no DOM: runs in the browser (window.DocsCore) and in node for tests. Never guesses a number:
   a value that can't be read is reported as "couldn't read" and its check is skipped. */
(function(root){
"use strict";

/* ---------- yearly Irish tax config (PAYE, USC, PRSI) ---------- */
// prsi: [rate, fromIsoDate] ascending. usc: [upTo, rate] bands, last band open-ended. Amounts are yearly.
const TAX={
  2026:{band:44000,credits:{personal:2000,employee:2000},usc:[[12012,0.005],[28700,0.02],[70044,0.03],[Infinity,0.08]],uscExempt:13000,
        prsi:[[0.042,"2026-01-01"],[0.0435,"2026-10-01"]]},
  2027:{band:46500,credits:{personal:2125,employee:2125},usc:[[12012,0.005],[30300,0.02],[70044,0.03],[Infinity,0.08]],uscExempt:13000,
        prsi:[[0.0435,"2027-01-01"],[0.045,"2027-10-01"]]},
};
const PERIODS={weekly:52,fortnightly:26,"four-weekly":13,monthly:12};
const round2=n=>Math.round((n+Number.EPSILON)*100)/100;
const eur=n=>n==null?"couldn't read":"€"+round2(n).toLocaleString("en-IE",{minimumFractionDigits:2,maximumFractionDigits:2});
const pad=n=>String(n).padStart(2,"0");
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const addDays=(s,n)=>{const d=new Date(s+"T12:00");d.setDate(d.getDate()+n);return iso(d)};
const nice=s=>s?new Date(s+"T12:00").toLocaleDateString("en-IE",{day:"numeric",month:"short",year:"numeric"}):"couldn't read";

/* ---------- text helpers ---------- */
const MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
const DATE_RE=/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b/ig;
function datesIn(text){const out=[];let m;DATE_RE.lastIndex=0;
  while((m=DATE_RE.exec(text))){let y,mo,d;
    if(m[1]){d=+m[1];mo=+m[2];y=+m[3];if(y<100)y+=2000}else if(m[4]){d=+m[4];mo=MON[m[5].toLowerCase()];y=+m[6]}else{y=+m[7];mo=+m[8];d=+m[9]}
    if(mo>=1&&mo<=12&&d>=1&&d<=31&&y>2000&&y<2100)out.push({iso:`${y}-${pad(mo)}-${pad(d)}`,at:m.index})}
  return out}
const MONEY_RE=/(?:€|eur\s*)?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?)(?![\d.,]*\s*%)(?![\d\/])/i;
const money=s=>{const m=MONEY_RE.exec(s||"");return m?parseFloat(m[1].replace(/,/g,"")):null};
// First amount after a label (same line, else the next line). Labels are regexes; the first that matches wins.
function field(lines,labels){
  for(const re of labels)for(let i=0;i<lines.length;i++){const m=re.exec(lines[i]);if(!m)continue;
    const after=lines[i].slice(m.index+m[0].length);let v=money(after);
    if(v==null&&i+1<lines.length&&!/[a-z]{3}/i.test(lines[i+1].replace(/€|eur/ig,"")))v=money(lines[i+1]);
    if(v!=null)return v}
  return null}
const linesOf=text=>String(text||"").split(/\r?\n/).map(l=>l.replace(/\s+/g," ").trim()).filter(Boolean);

/* ---------- classify ---------- */
const KINDS={
  payslip:[/\bpaye\b/i,/\busc\b/i,/\bprsi\b/i,/net pay/i,/gross pay|gross/i,/tax credit/i,/cut[- ]?off|srcop/i,/payslip|pay slip|pay advice/i],
  energy:[/\bkwh\b/i,/\bmprn\b|\bgprn\b/i,/standing charge/i,/unit rate|day units|night units|peak/i,/electricity|energy|gas bill/i,/meter reading/i],
  insurance:[/policy schedule|schedule of insurance/i,/\bexcess\b/i,/no claims? (discount|bonus)/i,/\binsured\b/i,/policy (number|no)/i,/sum insured|cover/i],
  revenue:[/\brevenue\b/i,/local property tax|\blpt\b/i,/myaccount|ros\.ie|revenue\.ie/i,/assessment|notice|statement of liability/i,/payment (due|method)|pay by/i],
};
function classify(text){
  const scores=Object.fromEntries(Object.entries(KINDS).map(([k,res])=>[k,res.filter(r=>r.test(text)).length]));
  const [type,score]=Object.entries(scores).sort((a,b)=>b[1]-a[1])[0];
  return score>=2?type:"unknown"}

/* ---------- payslip ---------- */
function frequency(text){
  if(/four[- ]?week|4[- ]?week|every 4 weeks/i.test(text))return "four-weekly";
  if(/fortnight|bi-?weekly|2[- ]?week/i.test(text))return "fortnightly";
  if(/\bmonthly\b|\bmonth\b/i.test(text))return "monthly";
  if(/\bweekly\b|\bweek\s*\d+/i.test(text))return "weekly";
  return null}
function parsePayslip(text){
  const L=linesOf(text), freq=frequency(text);
  const ds=datesIn(text), payDate=(()=>{const lab=L.findIndex(l=>/pay(ment)? date|date paid|process date/i.test(l));
    if(lab>=0){const d=datesIn(L[lab]+" "+(L[lab+1]||""));if(d.length)return d[0].iso}return ds.length?ds[0].iso:null})();
  const p={freq,payDate,
    basic:field(L,[/basic(?: pay| salary)?/i,/salary/i]),
    gross:field(L,[/total gross|gross pay|gross for tax|gross/i]),
    paye:field(L,[/\bpaye\b|income tax/i]),
    usc:field(L,[/\busc\b|universal social/i]),
    prsi:field(L,[/(?:ee |employee )?prsi(?! class)/i]),
    net:field(L,[/net pay|net amount|take home|net/i]),
    pension:field(L,[/pension|\bavc\b/i]),
    credits:field(L,[/tax credits?/i,/\bcredits?\b/i]),
    cutoff:field(L,[/(?:standard rate )?cut[- ]?off|srcop|rate band/i]),
    variable:{}};
  for(const [k,re] of [["overtime",/overtime|\bot\b/i],["on-call",/on[- ]?call|standby/i],["bonus",/bonus|commission/i],["shift",/shift allowance|shift premium/i]]){
    const v=field(L,[re]);if(v!=null)p.variable[k]=v}
  if(p.gross==null&&p.basic!=null&&!Object.keys(p.variable).length)p.gross=p.basic;
  return p}
function prsiRate(cfg,date){let r=cfg.prsi[0][0];for(const [rate,from] of cfg.prsi)if(!date||date>=from)r=rate;return r}
// Non-cumulative per-period maths. Payroll uses year-to-date (cumulative) maths, which gives the same answer while pay is steady.
function recompute(p,opts={}){
  const year=+(p.payDate||opts.today||"").slice(0,4)||new Date().getFullYear(), cfg=TAX[year]||TAX[2027];
  const n=PERIODS[p.freq]||null; if(!n||p.gross==null)return null;
  const credY=p.credits==null?null:(p.credits>1000?p.credits:p.credits*n), cutY=p.cutoff==null?null:(p.cutoff>5000?p.cutoff:p.cutoff*n);
  const credits=(credY??(cfg.credits.personal+cfg.credits.employee))/n, cutoff=(cutY??cfg.band)/n;
  const taxable=p.gross-(p.pension||0);
  const paye=Math.max(0,0.2*Math.min(taxable,cutoff)+0.4*Math.max(0,taxable-cutoff)-credits);
  let usc=0;
  if(p.gross*n>cfg.uscExempt){let prev=0;for(const [upTo,rate] of cfg.usc){const top=upTo/n;if(p.gross>prev)usc+=(Math.min(p.gross,top)-prev)*rate;prev=top}}
  const weekly=p.gross*n/52, rate=prsiRate(cfg,p.payDate);
  let prsi=0;
  if(weekly>352){prsi=p.gross*rate;
    if(weekly<=424){const credit=Math.max(0,12-(weekly-352.01)/6);prsi=Math.max(0,prsi-credit*52/n)}}
  return {year,cfg,periods:n,credits:round2(credits),cutoff:round2(cutoff),creditsYear:credY,cutoffYear:cutY,
    paye:round2(paye),usc:round2(usc),prsi:round2(prsi),prsiRate:rate}}
function checkPayslip(text,opts={}){
  const p=parsePayslip(text), r=recompute(p,opts), problems=[], actions=[], today=opts.today||iso(new Date());
  const hist=(opts.history||[]).filter(h=>h&&h.facts);
  const ask=(t,days=5)=>actions.push({text:t,due:addDays(today,days)});
  if(!p.freq)problems.push({text:"Couldn't read how often you're paid (weekly / monthly / four-weekly), so tax wasn't rechecked.",confidence:"low"});
  if(p.gross==null)problems.push({text:"Couldn't read the gross pay, so tax wasn't rechecked.",confidence:"low"});
  if(r){
    const std=r.cfg.credits.personal+r.cfg.credits.employee;
    if(r.creditsYear!=null&&r.creditsYear<std-1){problems.push({text:`Tax credits ${eur(r.creditsYear)}/year, below the standard ${eur(std)}. You may be overpaying.`,confidence:"high"});
      ask("Check tax credits in Revenue myAccount",7)}
    if(r.creditsYear==null)problems.push({text:`Couldn't read your tax credits; used the standard ${eur(std)} a year.`,confidence:"low"});
    for(const [k,label] of [["paye","PAYE"],["usc","USC"],["prsi","PRSI"]]){
      if(p[k]==null){problems.push({text:`Couldn't read ${label} on the payslip.`,confidence:"low"});continue}
      const diff=round2(p[k]-r[k]);
      if(Math.abs(diff)>1){problems.push({text:`${label} ${diff>0?"too high":"too low"} by ${eur(Math.abs(diff))} (${eur(p[k])}, should be ${eur(r[k])}).`,
        confidence:k==="paye"&&Math.abs(diff)<25?"medium":"high"});}
    }
    if(problems.some(x=>/ too (high|low) by/.test(x.text)))ask("Ask payroll to explain the tax gap");
  }
  // Variable pay vs average of earlier payslips
  for(const [k,v] of Object.entries(p.variable)){
    const prev=hist.map(h=>(h.facts.variable||{})[k]).filter(x=>typeof x==="number");
    if(prev.length>=2){const avg=prev.reduce((a,b)=>a+b,0)/prev.length;
      if(avg>0&&Math.abs(v-avg)/avg>0.3)problems.push({text:`${k[0].toUpperCase()+k.slice(1)} is ${eur(v)} vs your usual ${eur(avg)}.`,confidence:"medium"})}}
  for(const item of opts.expect||[]){const re=new RegExp(item.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/[- ]/g,"[- ]?"),"i");
    if(!re.test(text)){problems.push({text:`"${item}" is missing, and you said it's owed.`,confidence:"high"});ask(`Ask payroll why "${item}" isn't on this payslip`)}}
  const facts={payDate:p.payDate,frequency:p.freq,gross:p.gross,net:p.net,paye:p.paye,usc:p.usc,prsi:p.prsi,pension:p.pension,
    creditsYear:r?r.creditsYear:null,cutoffYear:r?r.cutoffYear:null,variable:p.variable,expected:r?{paye:r.paye,usc:r.usc,prsi:r.prsi}:null};
  const bad=problems.filter(x=>x.confidence!=="low");
  return {type:"payslip",title:`Payslip · ${nice(p.payDate)}`,
    summary:[`${p.freq?`Paid ${p.freq}, `:""}${nice(p.payDate)}.`,
      `Gross ${eur(p.gross)} → net ${eur(p.net)}.`,
      r?(bad.length?`${bad.length} thing${bad.length>1?"s":""} to check.`:"Tax, USC and PRSI match. Nothing to do."):"Tax couldn't be rechecked."],
    problems,actions,facts}}

/* ---------- letters and other types (dates + amounts, nothing invented) ---------- */
function checkLetter(text,type,opts={}){
  const today=opts.today||iso(new Date()), L=linesOf(text);
  const amount=field(L,[/amount (due|payable|owed)|total (due|payable)|balance due|you owe|liability|charge/i]);
  const future=[...new Map(datesIn(text).filter(d=>d.iso>=today).map(d=>[d.iso,d])).values()].sort((a,b)=>a.iso.localeCompare(b.iso));
  const near=d=>{const s=text.slice(Math.max(0,d.at-45),d.at).toLowerCase(); // words just before the date say what it is
    return /payment method|choose how/.test(s)?"Choose how to pay":/\bpay(ment)?( is)? ?(due )?(by|before|on)|due (by|on|date)|deadline|no later/.test(s)?"Pay":/renew|expir|\bends?\b/.test(s)?"Renewal / end date":"Date in the letter"};
  const actions=future.slice(0,3).map(d=>({text:`${near(d)} (${type==="revenue"?"Revenue letter":"document"})`,due:addDays(d.iso,-3)<today?d.iso:addDays(d.iso,-3),date:d.iso}));
  const label={revenue:"Revenue / government letter",energy:"Energy bill",insurance:"Insurance document",unknown:"Document"}[type]||"Document";
  const problems=[];
  if(amount==null)problems.push({text:"Couldn't read an amount due.",confidence:"low"});
  if(!future.length)problems.push({text:"No upcoming dates found.",confidence:"low"});
  if(type==="energy"||type==="insurance")problems.push({text:`The full ${type} checker comes in a later version; only dates and amounts were read.`,confidence:"low"});
  return {type,title:label,summary:[`${label}${type==="unknown"?" (couldn't tell what kind)":""}.`,`Amount: ${eur(amount)}.`,
      future.length?`Next date: ${nice(future[0].iso)}.`:"No upcoming dates found."],
    problems,actions,facts:{amount,dates:future.map(d=>d.iso)}}}

function explain(text,opts={}){
  const type=opts.type||classify(text);
  return type==="payslip"?checkPayslip(text,opts):checkLetter(text,type,opts)}

const API={TAX,PERIODS,classify,parsePayslip,recompute,checkPayslip,checkLetter,explain,datesIn,money,round2};
root.DocsCore=API; if(typeof module!=="undefined")module.exports=API;
})(typeof window!=="undefined"?window:globalThis);
