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
const DATE_RE=/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b|\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?[\s-]+(\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/ig;
function datesIn(text){const out=[];let m;DATE_RE.lastIndex=0;
  while((m=DATE_RE.exec(text))){let y,mo,d;
    if(m[1]){d=+m[1];mo=+m[2];y=+m[3];if(y<100)y+=2000}else if(m[4]){d=+m[4];mo=MON[m[5].toLowerCase()];y=+m[6]}else if(m[7]){y=+m[7];mo=+m[8];d=+m[9]}else{mo=MON[m[10].toLowerCase()];d=+m[11];y=+m[12]}
    if(mo>=1&&mo<=12&&d>=1&&d<=31&&y>2000&&y<2100)out.push({iso:`${y}-${pad(mo)}-${pad(d)}`,at:m.index})}
  return out}
const MONEY_RE=/(?:€|eur\s*)?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?)(?![\d.,]*\s*%)(?![\d\/])/i;
const MONEY_G=new RegExp(MONEY_RE.source,"ig");
const money=s=>{const m=MONEY_RE.exec(s||"");return m?parseFloat(m[1].replace(/,/g,"")):null};
// First amount after a label (same line, else the next line). Labels are regexes; the first that matches wins.
const amounts=l=>{const out=[];let m;MONEY_G.lastIndex=0;while((m=MONEY_G.exec(l)))out.push(parseFloat(m[1].replace(/,/g,"")));return out};
// First amount after a label. Year-to-date and employer lines are only used when nothing else matches; the next line is
// only borrowed when it holds exactly one amount (a row of several is a table, read by readTable).
const SIDE=/to date|\bytd\b|cumulative|\ber\b|employer/i;
function field(lines,labels,{side=true}={}){
  for(const pass of side?[0,1]:[0])for(const re of labels)for(let i=0;i<lines.length;i++){const m=re.exec(lines[i]);if(!m)continue;
    if(!pass&&SIDE.test(lines[i]))continue;
    const after=lines[i].slice(m.index+m[0].length);let v=money(after);
    if(v==null&&i+1<lines.length&&!/[a-z]{3}/i.test(lines[i+1].replace(/€|eur/ig,""))&&amounts(lines[i+1]).length===1)v=money(lines[i+1]);
    if(v!=null)return v}
  return null}
// Header row of labels + next row of amounts (PDF tables): map by column order.
function readTable(lines,cols){const out={};
  for(let i=0;i+1<lines.length;i++){if(SIDE.test(lines[i]))continue;
    const found=[];for(const [k,re] of cols){if(k in out)continue;const m=re.exec(lines[i]);if(m)found.push([m.index,k])}
    if(found.length<2)continue;const vals=amounts(lines[i+1]);
    if(vals.length===found.length&&!/[a-z]{3}/i.test(lines[i+1].replace(/€|eur/ig,""))){found.sort((a,b)=>a[0]-b[0]);found.forEach(([,k],j)=>out[k]=vals[j])}}
  return out}
const linesOf=text=>String(text||"").split(/\r?\n/).map(l=>l.replace(/\s+/g," ").trim()).filter(Boolean);

/* ---------- classify ---------- */
const KINDS={
  payslip:[/\bpaye\b/i,/\busc\b/i,/\bprsi\b/i,/net pay/i,/gross pay|gross/i,/tax credit/i,/cut[- ]?off|srcop/i,/payslip|pay slip|pay advice/i],
  energy:[/\bkwh\b/i,/\bmprn\b|\bgprn\b/i,/standing charge/i,/unit rate|day units|night units|peak/i,/electricity|energy|gas bill/i,/meter reading/i],
  insurance:[/policy schedule|schedule of insurance/i,/\bexcess\b/i,/no claims? (discount|bonus)/i,/\binsured\b/i,/policy (number|no)/i,/sum insured|cover/i],
  quote:[/\bquot(e|ation)\b/i,/\bestimate\b/i,/labou?r|materials|parts/i,/deposit|upfront|in advance/i,/valid (for|until)|validity/i,/plumb|electric|rewir|gas|boiler|roof|tiling|carpent|paint|install/i],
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
  const T=readTable(L,[["gross",/gross/i],["paye",/\bpaye\b|income tax|\btax\b(?! credit| cut| band| rate| year)/i],["usc",/\busc\b/i],["prsi",/\bprsi\b/i],["net",/\bnet\b/i],["pension",/pension/i],["basic",/basic/i]]);
  const f=(k,labels)=>k in T?T[k]:field(L,labels,{side:true});
  const p={freq,payDate,
    basic:f("basic",[/basic(?: pay| salary)?/i,/salary/i]),
    gross:f("gross",[/total gross|gross pay|gross for tax|gross/i]),
    paye:f("paye",[/\bpaye\b|income tax|tax (paid|deducted)/i]),
    usc:f("usc",[/\busc\b|universal social/i]),
    prsi:f("prsi",[/(?:ee |employee )?prsi(?! class)/i]),
    net:f("net",[/net pay|net amount|take home|net/i]),
    pension:f("pension",[/pension|\bavc\b/i]),
    credits:field(L,[/tax credits?/i,/\bcredits?\b/i]),
    cutoff:field(L,[/(?:standard rate )?cut[- ]?off|srcop|rate band/i]),
    variable:{}};
  for(const [k,re] of [["overtime",/overtime|\bot\b/i],["on-call",/on[- ]?call|standby/i],["bonus",/bonus|commission/i],["shift",/shift allowance|shift premium/i]]){
    const v=field(L,[re]);if(v!=null)p.variable[k]=v}
  for(const k of ["paye","usc","prsi","pension"])if(p[k]!=null)p[k]=Math.abs(p[k]); // "-613.33" on some payslips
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
  const hist=(opts.history||[]).filter(h=>h&&h.facts&&(!h.type||h.type==="payslip"));
  const ask=(t,days=5)=>actions.push({text:t,due:addDays(today,days)});
  if(!p.freq)problems.push({text:"Couldn't read how often you're paid (weekly / monthly / four-weekly), so tax wasn't rechecked.",confidence:"low"});
  if(p.gross==null)problems.push({text:"Couldn't read the gross pay, so tax wasn't rechecked.",confidence:"low"});
  if(r){
    const std=r.cfg.credits.personal+r.cfg.credits.employee;
    if(r.creditsYear!=null&&r.creditsYear<std-1){problems.push({text:`Tax credits ${eur(r.creditsYear)}/year, below the standard ${eur(std)}. You may be overpaying.`,confidence:"high"});
      ask(`Check tax credits in Revenue myAccount (${eur(r.creditsYear)} vs ${eur(std)} a year)`,7)}
    if(r.creditsYear==null)problems.push({text:`Couldn't read your tax credits; used the standard ${eur(std)} a year.`,confidence:"low"});
    for(const [k,label] of [["paye","PAYE"],["usc","USC"],["prsi","PRSI"]]){
      if(p[k]==null){problems.push({text:`Couldn't read ${label} on the payslip.`,confidence:"low"});continue}
      const diff=round2(p[k]-r[k]);
      if(Math.abs(diff)>1){problems.push({text:`${label} ${diff>0?"too high":"too low"} by ${eur(Math.abs(diff))} (${eur(p[k])}, should be ${eur(r[k])}).`,
        confidence:k==="paye"&&Math.abs(diff)<25?"medium":"high"});}
    }
    const gaps=problems.map(x=>/^(\w+) too (high|low) by (€[\d,.]+)/.exec(x.text)).filter(Boolean);
    if(gaps.length)ask(`Ask payroll to explain the tax gap (${gaps.map(g=>`${g[1]} ${g[2]==="high"?"+":"−"}${g[3]}`).join(", ")})`);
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
  return {type,title:label,summary:[`${label}${type==="unknown"?" (couldn't tell what kind)":""}.`,`Amount: ${eur(amount)}.`,
      future.length?`Next date: ${nice(future[0].iso)}.`:"No upcoming dates found."],
    problems,actions,facts:{amount,dates:future.map(d=>d.iso)}}}

/* ---------- energy bill: recompute the lines, compare with past bills ---------- */
const lastMoney=l=>{let m,v=null;MONEY_G.lastIndex=0;while((m=MONEY_G.exec(l)))v=parseFloat(m[1].replace(/,/g,""));return v};
const euroRate=(n,unit)=>unit||n>2?n/100:n; // "35.00c" or "35.0" are cents, "€0.35" is euro
const RATE=String.raw`\s*(@|x|×|at)?\s*(€)?\s*(\d+(?:\.\d+)?)\s*(c\b|cents?)?`;
// Without "@" the rate must look like one ("35.00c", "€0.18" or a decimal), so "570 kWh 61 days" isn't read as a rate.
const rateOk=m=>m&&(m[2]||m[3]||m[5]||/\./.test(m[4]));
const UNITS_RE=new RegExp(String.raw`(\d[\d,]*(?:\.\d+)?)\s*(?:kwh|units?)`+RATE,"i");
const DAYS_RE=new RegExp(String.raw`(\d+)\s*days?`+RATE,"i");
const datesNear=(text,re,today)=>datesIn(text).filter(d=>d.iso>=(today||"")&&re.test(text.slice(Math.max(0,d.at-45),d.at).toLowerCase()));
const daysBetween=(a,b)=>Math.round((new Date(b+"T12:00")-new Date(a+"T12:00"))/864e5);
const verdict=(bad,ok)=>bad.length?`${bad.length} thing${bad.length>1?"s":""} to check.`:ok;
function charge(l){const m=DAYS_RE.exec(l);return rateOk(m)?{days:+m[1],amount:round2(+m[1]*euroRate(+m[4],m[5]))}:{amount:lastMoney(l)}}
function parseEnergy(text){
  const L=linesOf(text), e={units:[],standing:null,pso:null,discount:0,vat:null,total:null,days:null};
  for(const l of L){
    const u=UNITS_RE.exec(l);
    if(rateOk(u)&&!/total/i.test(l)){e.units.push({label:(l.slice(0,u.index).replace(/[^a-z ]/gi,"").trim()||"Units"),kwh:+u[1].replace(/,/g,""),rate:euroRate(+u[4],u[5])});continue}
    if(/standing/i.test(l)&&e.standing==null){const c=charge(l);e.standing=c.amount;if(c.days)e.days=c.days;continue}
    if(/\bpso\b/i.test(l)&&e.pso==null){e.pso=charge(l).amount;continue}
    if(/discount|credit applied/i.test(l)&&!/no claims/i.test(l)){const v=lastMoney(l);if(v)e.discount=round2(e.discount+Math.abs(v));continue}
    if(/\bvat\b/i.test(l)&&!/reg|number|no\.|excl|ex\.? vat|before vat|incl/i.test(l)&&e.vat==null){e.vat=lastMoney(l);continue}
    if(/total (due|amount|charges|this bill|payable)|amount (due|payable)|balance due|new charges/i.test(l)&&!/kwh|units|excl|ex\.? vat|before vat|sub-?total/i.test(l)&&e.total==null)e.total=lastMoney(l);
  }
  const period=L.find(l=>/period|billing|from/i.test(l)&&datesIn(l).length>=2);
  if(period){const d=datesIn(period).map(x=>x.iso).sort();e.days=daysBetween(d[0],d[d.length-1])+1}
  e.kwh=e.units.reduce((a,u)=>a+u.kwh,0);
  e.unitCost=round2(e.units.reduce((a,u)=>a+u.kwh*u.rate,0));
  e.rate=e.units.length?Math.max(...e.units.map(u=>u.rate)):null;
  e.estimated=/\bestimated\b|\(e\)/i.test(text);
  e.directDebit=/direct debit/i.test(text);
  return e}
function checkEnergy(text,opts={}){
  const today=opts.today||iso(new Date()), e=parseEnergy(text), problems=[], actions=[];
  const ask=(t,due)=>actions.push({text:t,due:due<today?today:due});
  const hist=(opts.history||[]).filter(h=>h&&h.type==="energy"&&h.facts);
  const sub=e.units.length?round2(e.unitCost+(e.standing||0)+(e.pso||0)-e.discount):null;
  if(sub!=null&&e.total!=null){const want=round2(sub*1.09);
    if(Math.abs(want-e.total)>2){problems.push({text:`The lines add up to ${eur(want)} with 9% VAT; the bill says ${eur(e.total)}.`,confidence:"medium"});ask("Ask the supplier to explain the bill total",addDays(today,5))}}
  if(sub!=null&&e.vat!=null&&Math.abs(e.vat-sub*0.09)>1)problems.push({text:`VAT is ${eur(e.vat)}; 9% of ${eur(sub)} is ${eur(sub*0.09)}.`,confidence:"medium"});
  if(!e.units.length)problems.push({text:"Couldn't read units and rates, so the bill wasn't rechecked.",confidence:"low"});
  if(e.estimated){problems.push({text:"This bill uses an estimated meter reading.",confidence:"medium"});ask("Send a meter reading to the supplier",addDays(today,2))}
  const kwhDay=e.days&&e.kwh?round2(e.kwh/e.days):null, costDay=e.days&&e.total!=null?round2(e.total/e.days):null;
  const prevUse=hist.map(h=>h.facts.kwhDay).filter(x=>typeof x==="number");
  if(kwhDay&&prevUse.length){const avg=prevUse.reduce((a,b)=>a+b,0)/prevUse.length;
    if(kwhDay>avg*1.3)problems.push({text:`Using ${kwhDay} kWh a day vs your usual ${round2(avg)}.`,confidence:"medium"})}
  const prevRate=hist.map(h=>h.facts.rate).filter(x=>typeof x==="number")[0];
  if(e.rate&&prevRate&&e.rate>prevRate*1.05){problems.push({text:`Unit rate up from ${round2(prevRate*100)}c to ${round2(e.rate*100)}c.`,confidence:"high"});
    ask("Compare energy prices (switcher.ie or bonkers.ie)",addDays(today,7))}
  const end=datesIn(text).filter(d=>/contract|tariff|fixed|price (is )?(fixed|guaranteed)|ends?\b/.test(text.slice(Math.max(0,d.at-45),d.at).toLowerCase())&&!/period|from/.test(text.slice(Math.max(0,d.at-20),d.at).toLowerCase()))[0];
  if(end&&end.iso<today&&/contract|tariff|fixed/i.test(text.slice(Math.max(0,end.at-45),end.at))){problems.push({text:`Your contract ended on ${nice(end.iso)}; you may be on a dearer standard rate.`,confidence:"high"});
    if(!actions.some(a=>/Compare/.test(a.text)))ask("Compare energy prices (switcher.ie or bonkers.ie)",addDays(today,7))}
  else if(end&&end.iso>=today)ask(`Contract ends ${nice(end.iso)}: compare and switch`,addDays(end.iso,-14));
  const due=datesNear(text,/due|pay(ment)? by|payment date|debited|collected/,today)[0];
  if(due&&!e.directDebit)ask(`Pay energy bill${e.total!=null?` ${eur(e.total)}`:""}`,addDays(due.iso,-2));
  const bad=problems.filter(x=>x.confidence!=="low");
  return {type:"energy",title:`Energy bill${e.days?` · ${e.days} days`:""}`,
    summary:["Energy bill.",[e.total!=null?`${eur(e.total)} total`:"Total not read",costDay!=null?`${eur(costDay)} a day`:null,kwhDay!=null?`${kwhDay} kWh a day`:null].filter(Boolean).join(" · ")+".",
      verdict(bad,e.units.length?"The bill adds up. Nothing wrong.":"Dates read; amounts not rechecked.")],
    problems,actions,facts:{days:e.days,kwh:e.kwh||null,kwhDay,costDay,rate:e.rate,standing:e.standing,discount:e.discount||null,vat:e.vat,total:e.total,
      contractEnd:end?end.iso:null,due:due?due.iso:null,estimated:e.estimated||null}}}

/* ---------- home insurance: what's covered, excess, no-claims, renewal ---------- */
const SECTIONS=[["Buildings",/^\W*buildings?\b/i],["Contents",/^\W*contents\b/i],["Accidental damage",/^\W*accidental damage\b/i],
  ["All risks (items away from home)",/^\W*(all risks|personal (possessions|belongings)|unspecified items)\b/i],["Legal expenses",/^\W*legal (expenses|protection)\b/i],
  ["Home emergency",/^\W*(home emergency|emergency assistance)\b/i],["Liability",/^\W*(public |personal |occupiers'? )?liability\b/i]];
const OFF=/not (covered|insured|included|selected|chosen)|excluded|\bno\b|✗|\bn\/a\b|\bnil\b|declined/i, ON=/covered|insured|included|selected|\byes\b|✓|€\s*\d|\d{3,}/i;
function checkInsurance(text,opts={}){
  const today=opts.today||iso(new Date()), L=linesOf(text), problems=[], actions=[];
  const ask=(t,due)=>actions.push({text:t,due:due<today?today:due});
  const hist=(opts.history||[]).filter(h=>h&&h.type==="insurance"&&h.facts);
  const sections={};
  for(const l of L)for(const [name,re] of SECTIONS)if(re.test(l)&&!(name in sections)){const rest=l.replace(re,"");
    sections[name]=OFF.test(rest)?false:ON.test(rest)?true:null;break}
  const off=Object.keys(sections).filter(k=>sections[k]===false);
  if(off.length)problems.push({text:`Not covered: ${off.join(", ")}.`,confidence:"medium",quote:L.filter(l=>SECTIONS.some(([n,re])=>off.includes(n)&&re.test(l))).join(" / ")});
  const exLine=L.find(l=>/\b(standard |policy |voluntary )?excess\b/i.test(l)&&!/(subsidence|flood|escape of water)\W*$/i.test(l.slice(0,l.search(/excess/i)))&&lastMoney(l)!=null);
  const excess=exLine?money(exLine.slice(exLine.search(/excess/i))):null;
  if(excess!=null&&excess>=500)problems.push({text:`Excess is ${eur(excess)}: you pay that much of every claim.`,confidence:"medium",quote:exLine});
  const ncdLine=L.find(l=>/no claims?|\bncd\b|\bncb\b/i.test(l));
  const ncd=ncdLine?{years:(/(\d+)\s*(\+\s*)?years?/i.exec(ncdLine)||[])[1]||null,protected:/protected/i.test(ncdLine)&&!/not protected|unprotected/i.test(ncdLine)}:null;
  if(ncd&&!ncd.protected)problems.push({text:"No-claims discount isn't protected: one claim could raise the price.",confidence:"medium",quote:ncdLine});
  const prLine=L.find(l=>/total (annual )?premium|annual premium|premium payable|total payable|amount payable/i.test(l)&&lastMoney(l)!=null)||L.find(l=>/premium/i.test(l)&&lastMoney(l)!=null);
  const premium=prLine?lastMoney(prLine):null;
  const prev=hist.map(h=>h.facts.premium).filter(x=>typeof x==="number")[0];
  const renewal=datesIn(text).filter(d=>d.iso>=today&&/renew|expir|end|period|\bto\b|until/.test(text.slice(Math.max(0,d.at-45),d.at).toLowerCase())).sort((a,b)=>b.iso.localeCompare(a.iso))[0];
  if(premium!=null&&prev&&premium>prev*1.1){problems.push({text:`Premium up from ${eur(prev)} to ${eur(premium)} (+${Math.round((premium/prev-1)*100)}%).`,confidence:"high",quote:prLine});
    ask("Ask the insurer for a lower price, or switch",renewal?addDays(renewal.iso,-14):addDays(today,7))}
  if(renewal)ask(`Insurance renews ${nice(renewal.iso)}: get 2 quotes`,addDays(renewal.iso,-21));
  else problems.push({text:"Couldn't read the renewal date.",confidence:"low"});
  const hl=L.find(l=>/helpline|claims? (line|number|phone)|emergency|call us|freephone/i.test(l)&&/(\+353|\b0|\b1[58]\d0)[\d\s-]{6,13}\d/.test(l));
  const helpline=hl?/(\+353|\b0|\b1[58]\d0)[\d\s-]{6,13}\d/.exec(hl)[0].trim():null;
  const home=/home|house|buildings|contents/i.test(text);
  const bad=problems.filter(x=>x.confidence!=="low");
  return {type:"insurance",title:`${home?"Home insurance":"Insurance"}${renewal?` · renews ${nice(renewal.iso)}`:""}`,
    summary:[`${home?"Home insurance":"Insurance"}.`,[premium!=null?`Premium ${eur(premium)}`:null,excess!=null?`excess ${eur(excess)}`:null,helpline?`claims ${helpline}`:null].filter(Boolean).join(" · ")+".",
      verdict(bad,"Cover looks complete. Nothing wrong.")],
    problems,actions,facts:{premium,excess,renewal:renewal?renewal.iso:null,helpline,ncd:ncd?`${ncd.years?ncd.years+" years, ":""}${ncd.protected?"protected":"not protected"}`:null,sections}}}

/* ---------- Local Property Tax 2026–2030 (valuation date 1 Nov 2025) ---------- */
// Band 1 to €240k = €95, band 2 to €315k = €235, then €105k bands: 0.0906% of the mid-point up to €1.26m,
// plus 0.25% of the part of the mid-point above €1.26m (bands 12–19, to €2.1m). Councils move it ±15%.
const LPT={from:2026,to:2030,laf:0.15};
function lptBand(v){if(v<=240000)return 1;if(v<=315000)return 2;const b=3+Math.floor((v-315000.01)/105000);return b>19?null:b}
function lptBasic(b){if(b===1)return 95;if(b===2)return 235;if(!b||b>19)return null;
  const mid=315000+(b-3)*105000+52500;return Math.round(Math.min(mid,1260000)*0.000906+Math.max(0,mid-1260000)*0.0025)}
function checkLPT(text,opts={}){
  const c=checkLetter(text,"revenue",opts), L=linesOf(text), problems=c.problems.filter(p=>!/amount due/.test(p.text));
  const bm=/\bband\s*:?\s*(\d{1,2})\b/i.exec(text), band=bm?+bm[1]:null;
  const vl=L.find(l=>/valuation|market value|declared|value of (the|your) property/i.test(l)&&!/\bband\b/i.test(l)&&(lastMoney(l)||0)>=10000);
  const value=vl?lastMoney(vl):null;
  const ll=L.find(l=>/liability|lpt (due|payable|charge|amount)|amount (due|payable)|annual (charge|lpt)|charge for 20\d\d|total (due|payable)/i.test(l)&&(lastMoney(l)||0)>0&&lastMoney(l)<20000);
  const charge=ll?lastMoney(ll):null, year=+((/\b(20[2-3]\d)\b/.exec(text.replace(/1 nov(ember)? 2025/ig,""))||[])[1]||0)||null;
  const useBand=band||(value?lptBand(value):null), basic=lptBasic(useBand);
  if(band&&value&&lptBand(value)!==band)problems.push({text:`A value of ${eur(value)} is band ${lptBand(value)}, the letter says band ${band}.`,confidence:"high",quote:vl});
  let laf=null;
  if(basic&&charge!=null){const lo=round2(basic*(1-LPT.laf)),hi=round2(basic*(1+LPT.laf));
    if(charge<lo-1||charge>hi+1){problems.push({text:`LPT ${eur(charge)} doesn't fit band ${useBand} (${eur(lo)}–${eur(hi)} with the council's ±15%).`,confidence:"high",quote:ll});
      c.actions.push({text:"Ask Revenue to check the LPT charge (myAccount → LPT)",due:addDays(opts.today||iso(new Date()),7)})}
    else laf=Math.round((charge/basic-1)*100)}
  if(!useBand)problems.push({text:"Couldn't read the band or the value, so the charge wasn't rechecked.",confidence:"low"});
  if(year&&(year<LPT.from||year>LPT.to))problems.push({text:`Band table covers ${LPT.from}–${LPT.to}; this letter is for ${year}.`,confidence:"low"});
  const bad=problems.filter(x=>x.confidence!=="low");
  return {type:"lpt",title:`Local Property Tax${year?` ${year}`:""}`,
    summary:["Local Property Tax.",[charge!=null?`${eur(charge)} a year`:null,useBand?`band ${useBand}`:null,laf?`council ${laf>0?"+":""}${laf}%`:null,c.facts.dates.length?`next date ${nice(c.facts.dates[0])}`:null].filter(Boolean).join(" · ")+".",
      verdict(bad,basic&&charge!=null?"Charge matches your band. Nothing wrong.":"Dates read; charge not rechecked.")],
    problems,actions:c.actions,facts:{band:useBand,value,amount:charge,basic,laf:laf==null?null:`${laf>0?"+":""}${laf}%`,dates:c.facts.dates}}}

/* ---------- tradesperson quote: registration, deposit, cash, VAT, validity ---------- */
function checkQuote(text,opts={}){
  const today=opts.today||iso(new Date()), L=linesOf(text), problems=[], actions=[];
  const ask=(t,due)=>actions.push({text:t,due:due<today?today:due});
  const tl=L.find(l=>/grand total|total (price|cost|amount|due|incl)|^total\b|quote total|price/i.test(l)&&(lastMoney(l)||0)>0);
  const total=tl?lastMoney(tl):null, exVat=/ex(cl(uding|\.)?)?\.? ?vat|plus vat|\+ ?vat/i.test(text)&&!/incl(uding|\.)? ?vat/i.test(text);
  if(exVat&&total!=null)problems.push({text:`Price is before VAT: add 13.5%, so about ${eur(total*1.135)}.`,confidence:"medium",quote:L.find(l=>/vat/i.test(l))});
  const dl=L.find(l=>/deposit|upfront|up front|in advance/i.test(l));
  let dep=null;if(dl){const pc=/(\d{1,3})\s*%/.exec(dl);dep=pc?+pc[1]:total&&lastMoney(dl)?Math.round(lastMoney(dl)/total*100):null}
  if(dep!=null&&dep>30)problems.push({text:`Asks for ${dep}% before the job. Pay most of it only when the work is done.`,confidence:"high",quote:dl});
  if(/cash only|cash preferred|cash price|no receipt|cash discount/i.test(text))problems.push({text:"Cash: no record if something goes wrong. Ask for an invoice and pay by card or transfer.",confidence:"high",quote:L.find(l=>/cash/i.test(l))});
  if(/\bgas\b|boiler/i.test(text)&&!/\brgii?\b|registered gas installer/i.test(text)){problems.push({text:"No RGI number. Gas work must be done by a Registered Gas Installer.",confidence:"high"});
    ask("Check the installer on rgii.ie before booking",addDays(today,2))}
  if(/electric|rewir|socket|fuse ?board|consumer unit/i.test(text)&&!/safe electric|\breci\b|registered electrical/i.test(text)){problems.push({text:"No Safe Electric number. Electrical work needs a registered electrician.",confidence:"medium"});
    ask("Check the electrician on safeelectric.ie before booking",addDays(today,2))}
  if(!/materials|parts|supply/i.test(text)||!/labou?r/i.test(text))problems.push({text:"Doesn't split labour and materials. Ask what's included.",confidence:"low"});
  const valid=datesIn(text).filter(d=>d.iso>=today&&/valid|expir|until|accept by/.test(text.slice(Math.max(0,d.at-45),d.at).toLowerCase()))[0];
  if(valid)ask(`Quote valid until ${nice(valid.iso)}: decide`,addDays(valid.iso,-2));
  const bad=problems.filter(x=>x.confidence!=="low");
  return {type:"quote",title:"Quote",
    summary:["Quote from a tradesperson.",[total!=null?`${eur(total)}${exVat?" + VAT":""}`:"Total not read",dep!=null?`${dep}% upfront`:null,valid?`valid to ${nice(valid.iso)}`:null].filter(Boolean).join(" · ")+".",
      verdict(bad,"Nothing worrying. Fine to book.")],
    problems,actions,facts:{total,deposit:dep==null?null:`${dep}%`,exVat:exVat||null,validUntil:valid?valid.iso:null}}}

/* ---------- privacy: hide IDs before any text leaves the phone ---------- */
function redact(text){return String(text||"")
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g,"[email]")
  .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g,"[IBAN]")
  .replace(/\b\d{7}[A-W][A-IW]?\b/gi,"[PPS]")
  .replace(/\b\d{2}-\d{2}-\d{2}\b/g,"[sort code]")
  .replace(/\b(pps|policy|account|acct|customer|reference|ref|member|mprn|gprn|employee|staff|payroll|property)(\s*(no\.?|number|id|#))?\s*[:#]?\s*(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{3,}\b/gi,(m,w,n)=>`${w}${n||""} [hidden]`)
  .replace(/\b\d(?:[ ]?\d){7,}\b/g,"[number]")}

function explain(text,opts={}){
  const type=opts.type||classify(text);
  return type==="payslip"?checkPayslip(text,opts):type==="energy"?checkEnergy(text,opts):type==="insurance"?checkInsurance(text,opts):type==="quote"?checkQuote(text,opts):type==="revenue"&&/local property tax|\blpt\b/i.test(text)?checkLPT(text,opts):checkLetter(text,type,opts)}

const API={TAX,PERIODS,classify,parsePayslip,recompute,checkPayslip,checkLetter,checkEnergy,parseEnergy,checkInsurance,checkLPT,lptBand,lptBasic,redact,checkQuote,explain,datesIn,money,round2};
root.DocsCore=API; if(typeof module!=="undefined")module.exports=API;
})(typeof window!=="undefined"?window:globalThis);
