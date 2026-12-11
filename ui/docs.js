/* House Brain: "Documents" view. Upload / scan / share / paste a document → text on the phone (PDF text, OCR for photos,
   CSV, XLSX) → DocsCore card (summary, problems, actions, facts) → save encrypted on this phone + set reminders.
   Nothing is sent to any server: PDF and OCR readers are only downloaded code; the text never leaves the phone. */
(()=>{
const css=`
.dc{display:grid;gap:12px}
.dc-card{display:grid;gap:10px;padding:16px;border:1px solid var(--line);border-radius:20px;background:var(--card);min-width:0}
.dc-card h3{margin:0;font:700 17px var(--body)}
.dc-in{display:flex;gap:8px;flex-wrap:wrap}
.dc-in label{flex:1;min-width:130px;text-align:center;padding:14px;border-radius:16px;cursor:pointer;font:600 15px var(--body)}
.dc-sub{color:var(--muted);font-size:13px;margin:0}
.dc-verdict{margin:0;font:700 18px var(--body)}
.dc details{display:grid;gap:8px}
.dc-li{display:grid;gap:4px;padding:10px 12px;border-radius:14px;background:var(--chip);font-size:14px;overflow-wrap:anywhere}
.dc-li small{color:var(--muted);font:12px var(--mono)}
.dc-li small a{color:var(--accent,inherit);text-decoration:none}
.dc-li q{color:var(--muted);font-size:12px;font-style:italic}
.dc-high{box-shadow:inset 3px 0 0 var(--late)}.dc-medium{box-shadow:inset 3px 0 0 var(--warn)}
.dc-facts{display:grid;gap:4px;font:13px var(--mono);color:var(--muted)}
.dc-facts b{color:var(--fg);font-weight:600}
.dc textarea{width:100%;box-sizing:border-box;min-height:120px;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:14px var(--body)}
.dc-row{display:flex;gap:10px;align-items:center;justify-content:space-between;width:100%;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--fg);text-align:left;font:15px var(--body)}
.dc-row small{color:var(--muted);font:12px var(--mono)}
.dc pre{white-space:pre-wrap;font:12px var(--mono);max-height:240px;overflow:auto;margin:0}
.dc-busy{padding:14px;border-radius:16px;background:var(--chip);font-weight:600}`;
document.head.insertAdjacentHTML("beforeend",`<style>${css}</style>`);

const DC=()=>window.DocsCore, DBN="lifeos-docs";
const PDFJS="vendor/pdfjs/pdf.min.js", OCR="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const sharedAtLoad=new URLSearchParams(location.search).get("shared")==="1"; // read before the page cleans the URL

/* ---------- encrypted storage (same pattern as Money: AES-GCM, key can't leave the browser) ---------- */
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open(DBN,1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const kvGet=async k=>{const db=await idb();return new Promise(ok=>{const q=db.transaction("kv").objectStore("kv").get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(undefined)})};
const kvSet=async(k,v)=>{const db=await idb();return new Promise((ok,no)=>{const t=db.transaction("kv","readwrite");t.objectStore("kv").put(v,k);t.oncomplete=()=>ok();t.onerror=()=>no(t.error)})};
async function key(){let k=await kvGet("key");if(k)return k;k=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);await kvSet("key",k);return k}
const S={docs:[],expect:[],loaded:false,current:null,open:null,busy:"",sure:false};
async function load(){try{const b=await kvGet("data");if(b){const pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:b.iv},await key(),b.ct);
  Object.assign(S,JSON.parse(new TextDecoder().decode(pt)))}}catch(e){console.error("docs load",e)}S.loaded=true}
async function save(){const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(),new TextEncoder().encode(JSON.stringify({docs:S.docs,expect:S.expect})));
  await kvSet("data",{iv,ct,saved:new Date().toISOString()})}

/* ---------- text extraction (all on the phone) ---------- */
const loadScript=src=>new Promise((ok,no)=>{if(document.querySelector(`script[src="${src}"]`))return ok();const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>no(new Error("Couldn't load the reader. Check your internet once, then it works offline."));document.head.append(s)});
async function ocr(img){busy("Reading the photo on your phone… (first time downloads the reader)");
  await loadScript(OCR);const w=await Tesseract.createWorker("eng");try{return (await w.recognize(img)).data.text}finally{await w.terminate()}}
// Group pdf.js text pieces into visual lines. Pieces whose baselines are within half a text height belong to one line,
// so a bold 15px label and its 13px value stay together (fixed y-buckets split them).
function pdfLines(items){const rows=[];
  const its=items.filter(i=>i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],h:Math.abs(i.height||i.transform[3])||10})).sort((a,b)=>b.y-a.y);
  for(const it of its){const r=rows.find(r=>Math.abs(r.y-it.y)<=Math.max(2,Math.min(r.h,it.h)*0.5));
    if(r)r.its.push(it);else rows.push({y:it.y,h:it.h,its:[it]})}
  return rows.sort((a,b)=>b.y-a.y).map(r=>r.its.sort((a,b)=>a.x-b.x).map(i=>i.s).join(" ")).join("\n")}
async function pdfText(buf){
  await loadScript(PDFJS);pdfjsLib.GlobalWorkerOptions.workerSrc="vendor/pdfjs/pdf.worker.min.js";
  const pdf=await pdfjsLib.getDocument({data:buf}).promise, out=[];
  for(let n=1;n<=Math.min(pdf.numPages,10);n++){const page=await pdf.getPage(n), tc=await page.getTextContent();
    let text=pdfLines(tc.items);
    if(text.replace(/\s/g,"").length<20){ // scanned page: render it and OCR it
      const vp=page.getViewport({scale:2}), c=document.createElement("canvas");c.width=vp.width;c.height=vp.height;
      await page.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;text=await ocr(c)}
    out.push(text)}
  return out.join("\n")}
async function fileText(f){
  if(/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name)){busy("Reading the PDF…");return pdfText(new Uint8Array(await f.arrayBuffer()))}
  if(/^image\//.test(f.type)||/\.(jpe?g|png|webp|heic)$/i.test(f.name))return ocr(f);
  if(/\.xlsx$/i.test(f.name)){if(!window.MoneyXLSX)throw new Error("Excel isn't available in this version");
    const sh=await MoneyXLSX.readSheets(new Uint8Array(await f.arrayBuffer()));
    return Object.values(sh).map(rows=>rows.map(r=>r.filter(c=>c!=null&&c!=="").join("  ")).join("\n")).join("\n")}
  return f.text()}
const isBankCsv=t=>/started date.*description.*amount|^date,.*(details|description).*(debit|amount)/im.test(t.slice(0,400));

/* ---------- flow ---------- */
function busy(msg){S.busy=msg;render()}
async function explainText(text,name){
  if(!S.loaded)await load();
  if(isBankCsv(text)){S.busy="";toast("This is a bank statement → opening Money to import it",false);view="money";render();return}
  const card=DC().explain(text,{today:R2.todayIso(),history:S.docs.map(d=>d.card),expect:S.expect});
  S.current={id:Date.now(),name:name||"Pasted text",added:R2.todayIso(),text,card};S.busy="";S.open=null;render();window.scrollTo(0,0)}
async function handleFile(f){if(!f)return;try{await explainText(await fileText(f),f.name)}catch(e){S.busy="";render();toast(e.message||"Couldn't read that file",false)}}
async function keep(){const d=S.current;if(!d)return;S.docs.unshift(d);await save();
  for(const a of d.card.actions)await R2.create("task",{title:a.text,due_date:a.due,area:"money"},"Saved ✓");
  S.current=null;render();if(d.card.actions.length){view=HOME;window.scrollTo(0,0);window.render()}
  toast(`Saved ✓ ${d.card.actions.length?`· ${d.card.actions.length} reminder${d.card.actions.length>1?"s":""} set`:""}`,false)}
// Ask Jarvis (Claude) about a paper: only the redacted text + what the app found; opens in the user's own Claude.
function paperPrompt(d){const c=d.card;
  return `Explain this ${c.title} in plain English for someone living alone in Ireland: what it is, anything that looks wrong, what to do and by when. Short.\n\n`+
    `My app found: ${c.summary.join(" ")}${c.problems.length?" "+c.problems.map(p=>p.text).join(" "):""}\n\n---\n${DC().redact(d.text).slice(0,5000)}`}
function askPaper(d){if(!d)return;const q=paperPrompt(d);
  try{navigator.clipboard&&navigator.clipboard.writeText(q).catch(()=>{})}catch(e){}
  const url="https://claude.ai/new?q="+encodeURIComponent(q);window.open(url.length<8000?url:"https://claude.ai/new","_blank","noopener");
  toast(url.length<8000?"Opening Jarvis":"Opening Jarvis: paste the copied text",false)}
async function sharedFile(){ // the service worker parks a file shared from Android's share sheet here
  try{const c=await caches.open("lifeos-share"),r=await c.match("shared-file");if(!r)return;await c.delete("shared-file");
    const name=decodeURIComponent(r.headers.get("x-name")||"shared"),blob=await r.blob();
    await handleFile(new File([blob],name,{type:blob.type}))}catch(e){console.error(e)}}

/* ---------- render ---------- */
const eur=n=>n==null?"couldn't read":"€"+Number(n).toLocaleString("en-IE",{minimumFractionDigits:2,maximumFractionDigits:2});
// Google Calendar "add event" link: all-day on the due date. Calendar alerts are the reliable reminder on a phone.
const calUrl=(text,due)=>{const d=due.replace(/-/g,""),n=new Date(due+"T12:00");n.setDate(n.getDate()+1);
  const e=`${n.getFullYear()}${String(n.getMonth()+1).padStart(2,"0")}${String(n.getDate()).padStart(2,"0")}`;
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(text)+"&dates="+d+"/"+e+"&details="+encodeURIComponent("From LifeOS Papers")};
const day=s=>new Date(s+"T12:00").toLocaleDateString("en-IE",{day:"numeric",month:"short"});
const FACT_LABEL={payDate:"Pay date",frequency:"Paid",gross:"Gross",net:"Take-home",paye:"PAYE",usc:"USC",prsi:"PRSI",pension:"Pension",creditsYear:"Tax credits (year)",cutoffYear:"Cut-off (year)",amount:"Amount",dates:"Dates",
  days:"Days",kwh:"kWh",kwhDay:"kWh a day",costDay:"Cost a day",rate:"Top unit rate",standing:"Standing charge",discount:"Discount",vat:"VAT",total:"Total",
  contractEnd:"Contract ends",due:"Due",estimated:"Estimated reading",premium:"Premium",excess:"Excess",renewal:"Renews",helpline:"Claims line",ncd:"No-claims",band:"Band",value:"Value",basic:"Basic charge",laf:"Council adjustment",deposit:"Upfront",exVat:"Before VAT",validUntil:"Valid until"};
const PLAIN=new Set(["deposit","band","laf","days","kwh","kwhDay","frequency","helpline","ncd","payDate"]),DAYK=new Set(["validUntil","contractEnd","due","renewal"]);
const fact=(k,v)=>k==="rate"?`${Math.round(v*10000)/100}c/kWh`:v===true?"yes":DAYK.has(k)?day(v):PLAIN.has(k)||typeof v!=="number"?String(v):eur(v);
function factLines(f){return Object.entries(f).filter(([k,v])=>FACT_LABEL[k]&&v!=null&&!(Array.isArray(v)&&!v.length)).map(([k,v])=>
  `<div>${FACT_LABEL[k]}: <b>${esc(Array.isArray(v)?v.map(day).join(", "):fact(k,v))}</b></div>`).join("")+
  Object.entries(f.sections||{}).map(([k,v])=>`<div>${esc(k)}: <b>${v?"covered":v===false?"not covered":"?"}</b></div>`).join("")+
  Object.entries(f.variable||{}).map(([k,v])=>`<div>${esc(k)}: <b>${eur(v)}</b></div>`).join("")}
// Card (v8): title, one bold verdict, one line, the actions, ONE button. Reasons, facts and the read text sit under "Details".
function cardHtml(d,fresh){const c=d.card;
  // The verdict says WHAT looks wrong (the strongest flag), not just how many.
  const bad=c.problems.filter(p=>p.confidence!=="low").sort((a,b)=>(a.confidence==="high"?0:1)-(b.confidence==="high"?0:1)),top=bad[0];
  return `<div class="dc-card"><h3>${esc(c.title)}</h3><p class="dc-verdict">${esc(top?top.text:c.summary[2])}</p>${bad.length>1?`<p class="dc-sub">+${bad.length-1} more under Details</p>`:""}<p class="dc-sub">${esc(c.summary[1])}</p>
    ${c.actions.map(a=>`<div class="dc-li">${esc(a.text)}<small>by ${day(a.due)} · <a href="${esc(calUrl(a.text,a.due))}" target="_blank" rel="noopener" data-dc-cal>📅 Calendar</a></small></div>`).join("")}
    ${fresh?`<button class="go" style="padding:16px;font-size:16px" data-dc-keep>${c.actions.length?"Remind me":"Save"}</button>`:""}
    <details><summary>Details</summary>${c.problems.map(p=>`<div class="dc-li dc-${p.confidence}">${esc(p.text)}${p.quote?`<q>${esc(p.quote)}</q>`:""}</div>`).join("")}
      <div class="dc-facts">${factLines(c.facts)}</div>
      <button class="linkbtn" data-dc-ask>Ask Jarvis about this ›</button><p class="dc-sub">Jarvis gets only this text, IDs hidden:</p><pre>${esc(DC().redact(d.text).slice(0,4000))}</pre></details>
    ${fresh?`<button class="linkbtn" data-dc-drop>Don't save</button>`:`<button class="linkbtn" data-dc-close>Close</button>`}</div>`}
function render3(){
  if(!S.loaded){load().then(()=>{render();if(sharedAtLoad)sharedFile()});return `<p class="dc-sub">Opening…</p>`}
  const open=S.open!=null&&S.docs.find(d=>d.id===S.open);
  return `<div class="dc">
    ${S.busy?`<div class="dc-busy">${esc(S.busy)}</div>`:""}
    ${S.current?cardHtml(S.current,true):open?cardHtml(open,false):`<div class="dc-card"><h3>Add a paper</h3><p class="dc-sub">Bill, payslip or letter.</p>
      <div class="dc-in"><label class="go">Choose file<input type="file" id="dcFile" accept=".pdf,image/*,.csv,.xlsx,.txt,text/plain,application/pdf" hidden></label>
        <label class="linkbtn" style="background:var(--chip)">Scan<input type="file" id="dcCam" accept="image/*" capture="environment" hidden></label></div>
      <details><summary>Paste text</summary><textarea id="dcText" aria-label="Document text" placeholder="Paste the text of the document"></textarea>
        <button class="go" style="padding:12px;margin-top:8px" data-dc-paste>Explain</button></details></div>`}
    ${S.docs.length&&!S.current&&!open?`<h2>Saved</h2>${S.docs.slice(0,10).map(d=>`<button class="dc-row" data-dc-open="${d.id}"><span>${esc(d.card.title)}</span><small>${day(d.added)} ›</small></button>`).join("")}`:""}
    ${S.current||open?"":`<details${S.sure?" open":""}><summary>Privacy</summary><div class="dc-card">
      <p class="dc-sub">Stored encrypted on this phone. Nothing is sent anywhere.</p>
      <label class="dc-sub">Owed on every payslip (comma separated)<input id="dcExpect" value="${esc(S.expect.join(", "))}" placeholder="e.g. on-call, overtime"></label>
      <button class="linkbtn" data-dc-expect>Save</button>
      <div class="dc-in"><button class="linkbtn" data-dc-export>Export all</button><button class="linkbtn" data-dc-wipe ${S.sure?'data-sure="1"':""}>${S.sure?"Tap again: delete everything":"Delete all documents"}</button></div></div></details>`}
  </div>`}

document.addEventListener("change",e=>{if(e.target.id==="dcFile"||e.target.id==="dcCam"){const f=e.target.files[0];e.target.value="";handleFile(f)}});
document.addEventListener("click",async e=>{const b=e.target.closest&&e.target.closest("button");if(!b)return;
  if(b.hasAttribute("data-dc-paste")){const t=(document.getElementById("dcText")||{}).value||"";if(t.trim().length<20){toast("Paste a bit more of the document",false);return}await explainText(t,"Pasted text");return}
  if(b.hasAttribute("data-dc-keep")){await keep();return}
  if(b.hasAttribute("data-dc-ask")){askPaper(S.current||S.docs.find(d=>d.id===S.open));return}
  if(b.hasAttribute("data-dc-drop")){S.current=null;render();return}
  if(b.hasAttribute("data-dc-close")){S.open=null;render();return}
  if(b.dataset.dcOpen){S.open=+b.dataset.dcOpen;render();window.scrollTo(0,0);return}
  if(b.hasAttribute("data-dc-expect")){S.expect=(document.getElementById("dcExpect").value||"").split(",").map(x=>x.trim()).filter(Boolean);await save();toast("Saved ✓",false);return}
  if(b.hasAttribute("data-dc-export")){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({app:"LifeOS documents",format:1,docs:S.docs,expect:S.expect},null,1)],{type:"application/json"}));
    a.download=`lifeos-documents-${R2.todayIso()}.json`;a.click();return}
  if(b.hasAttribute("data-dc-wipe")){if(!b.dataset.sure){S.sure=true;render();return}S.docs=[];S.expect=[];S.sure=false;await save();render();toast("All documents deleted",false);return}
});

window.EXTRA_VIEWS=window.EXTRA_VIEWS||{};
EXTRA_VIEWS.docs={title:"Papers",render:render3,mount(){},menu:{icon:"📄",title:"Papers",sub:""},_test:{S,load,save,explainText,keep,paperPrompt,pdfLines}};
})();
