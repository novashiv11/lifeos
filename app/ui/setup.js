/* House setup (House Brain phase 3): a 2-minute checklist that creates the yearly / monthly house reminders,
   plus the weekly admin-hour day. Shown from Home until done. */
(()=>{
document.head.insertAdjacentHTML("beforeend",`<style>
.su{display:grid;gap:8px}
.su-row{display:flex;gap:10px;align-items:center;min-height:56px;padding:8px 12px;border:1px solid var(--line);border-radius:16px;background:var(--card)}
.su-row input[type=checkbox]{width:22px;height:22px;flex:none}
.su-row span{flex:1;min-width:0;font:600 15px var(--body)}
.su-row small{display:block;color:var(--muted);font:12px var(--mono)}
.su-row input[type=date]{flex:none;max-width:150px;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--fg)}
.su select{padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:15px var(--body)}
</style>`);
const t=()=>R2.todayIso(), plus=n=>R2.addDays(t(),n);
const nextOn=mmdd=>{const y=+t().slice(0,4),d=`${y}-${mmdd}`;return d>t()?d:`${y+1}-${mmdd}`};
// unit null = one-off. on:false = unticked by default. Dates the app can't know are left empty for the person to fill.
const ITEMS=[
  {k:"lpt-method",title:"LPT: choose how to pay",date:()=>nextOn("12-02"),unit:"year"},
  {k:"lpt-pay",title:"LPT: payment due",date:()=>nextOn("01-11"),unit:"year"},
  {k:"boiler",title:"Boiler service",date:()=>plus(60),unit:"year"},
  {k:"insurance",title:"Home insurance renewal",date:()=>"",unit:"year"},
  {k:"energy",title:"Energy contract ends",date:()=>"",unit:null},
  {k:"prsi",title:"Free dental + eye check (PRSI)",date:()=>plus(30),unit:"year"},
  {k:"health",title:"Health check (GP)",date:()=>plus(90),unit:"year"},
  {k:"pet",title:"Pet meds",date:()=>plus(7),unit:"month",on:false},
];
const UNIT={year:"every year",month:"every month"};
const ED={}; // what the person typed/ticked, kept across re-renders
document.addEventListener("change",e=>{const el=e.target;if(el.dataset&&el.dataset.su)ED[el.dataset.su+":on"]=el.checked;
  if(el.dataset&&el.dataset.suDate)ED[el.dataset.suDate+":date"]=el.value;if(el.id==="suDay")ED.day=+el.value});
const on=i=>ED[i.k+":on"]??(i.on!==false), dateOf=i=>ED[i.k+":date"]??i.date();
const DAYS=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function render(){
  return `<div class="su"><p class="dc-sub" style="margin:0">Tick what applies. Fill a date if you know it.</p>
    ${ITEMS.map(i=>`<label class="su-row"><input type="checkbox" data-su="${i.k}" ${on(i)?"checked":""}>
      <span>${esc(i.title)}<small>${UNIT[i.unit]||"once"}</small></span><input type="date" data-su-date="${i.k}" value="${dateOf(i)}" aria-label="Date for ${esc(i.title)}"></label>`).join("")}
    <label class="su-row"><span>Admin hour<small>one weekly reminder, max 5 things</small></span>
      <select id="suDay">${DAYS.map((d,n)=>`<option value="${n}" ${n===(ED.day??settings.adminDay??6)?"selected":""}>${d}</option>`).join("")}</select></label>
    <button class="go" style="padding:16px;font-size:16px" data-su-add>Add reminders</button>
    <button class="linkbtn" data-su-skip>Not now</button></div>`}
document.addEventListener("click",async e=>{const b=e.target.closest&&e.target.closest("button");if(!b)return;
  if(b.hasAttribute("data-su-skip")){settings.setupDone=true;saveSettings();goHome();return}
  if(!b.hasAttribute("data-su-add"))return;
  let n=0;
  for(const i of ITEMS){if(!document.querySelector(`[data-su="${i.k}"]`).checked)continue;
    const d=document.querySelector(`[data-su-date="${i.k}"]`).value||null;n++;
    if(i.unit&&d)await R2.create("recurring",{title:i.title,next_date:d,every:1,unit:i.unit,paid_each_month:false,area:"home"},"Saved ✓");
    else await R2.create("task",{title:i.title,due_date:d,area:"home"},"Saved ✓")}
  settings.adminDay=+document.getElementById("suDay").value;settings.setupDone=true;saveSettings();
  goHome();toast(`${n} reminders set ✓`,false)});
const goHome=()=>{view=HOME;window.scrollTo(0,0);window.render()};
window.EXTRA_VIEWS=window.EXTRA_VIEWS||{};
EXTRA_VIEWS.setup={title:"House setup",render,mount(){},_test:{ITEMS}};
})();
