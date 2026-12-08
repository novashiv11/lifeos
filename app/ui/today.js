/* LifeOS v8 home: Add a paper → Do next (one most urgent thing) → rest of this week (max 4) → "+N later". */
(()=>{
const css=`
.td-sec{display:block}.td-list{display:grid;gap:8px;margin:8px 0 0}
.td-row{display:flex;gap:10px;align-items:center;min-height:56px;padding:6px 8px 6px 14px;border:1px solid var(--line);border-radius:16px;background:var(--card);min-width:0;box-sizing:border-box}
.td-row.hot,.td-next.hot{border-color:var(--late);box-shadow:inset 3px 0 0 var(--late)}
.td-t{flex:1;min-width:0;font:600 15px var(--body);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-row small{flex:none;color:var(--muted);font:12px var(--mono)}
.td-ok{flex:none;width:44px;height:44px;border-radius:12px;background:var(--chip);font-size:18px}
.td-next{display:grid;gap:4px;padding:16px;border:1px solid var(--line);border-radius:20px;background:var(--card)}
.td-next b{font:700 19px var(--body);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.td-next small{color:var(--muted);font:13px var(--mono)}
.td-next .go{margin-top:8px;padding:14px;font-size:16px}
.td-empty{color:var(--muted);padding:6px 2px}
.td-late{color:var(--late)}
.td-add{width:100%;margin:12px 0 4px;padding:18px;border-radius:20px;background:var(--accent);color:var(--accent-ink);font:700 17px var(--body);border:0}
.td-more{margin-top:10px}
body[data-view="docs"] #banners,body:not([data-view="now"]) .date{display:none}
body:not([data-view="now"]) #title{font-size:24px}
.sheet small{display:none}`;
document.head.insertAdjacentHTML("beforeend",`<style>${css}</style>`);

const ICON={task:"✅",recurring:"🔁",deadline:"⏳",case:"⚖️",job:"🔧"};
const open=all=>all.filter(i=>!i.done&&!i.deleted_at);
const when=(it,today)=>{const n=daysLeft(it,today);return n<0?`${-n} din late`:n===0?"Aaj":n===1?"Kal":n<=7?`${n} din mein`:fmt(it.due)};
const fmt=d=>new Date(d+"T12:00").toLocaleDateString("en-IE",{day:"numeric",month:"short",year:d.slice(0,4)===R2.todayIso().slice(0,4)?undefined:"numeric"});
// Yaad (v6 home): one job, remind on time. Sections: Late → Is hafte → Baad mein (first 5) → Bina date.
// Weekly "admin hour" (settings.adminDay, 0=Sun … 6=Sat, default Saturday). "Can wait" hides an item until then.
const adminDay=()=>{const t=new Date(R2.todayIso()+"T12:00"),want=settings.adminDay??6;return R2.addDays(R2.todayIso(),(want-t.getDay()+7)%7||7)};
window.LIFEOS_ADMIN_DAY=adminDay;
const waiting=r=>r.snooze_until&&r.snooze_until>R2.todayIso();
function sections(all,today){
  const all2=open(all).map(R2.view).filter(r=>ICON[r.type]), v=all2.filter(r=>!waiting(r)), byDue=(a,b)=>a.due.localeCompare(b.due);
  const dated=v.filter(r=>r.due).sort(byDue), n=r=>daysLeft(r,today);
  return {late:dated.filter(r=>n(r)<0||(r.type==="case"&&n(r)===0)), week:dated.filter(r=>n(r)>=0&&n(r)<=7&&!(r.type==="case"&&n(r)===0)),
    later:dated.filter(r=>n(r)>7), nodate:v.filter(r=>!r.due), waiting:all2.filter(waiting)};
}
function sub(r,today){
  if(r.type==="case"&&r.waiting_on==="them"&&daysLeft(r,today)<=0)return `${r.seller||"Unka"} reply nahi aaya · ✓ jab chase karo`;
  const w=r.due?when(r,today):"Date nahi";
  return r.type==="recurring"?`${w} · repeat`:r.due&&daysLeft(r,today)>7&&windowOpen(r,today)?`${w} · abhi shuru karo`:w;
}
const act=(r,big)=>r.type==="case"?`<button class="${big?"go":"td-ok"}" data-td-chased="${r.id}" aria-label="I chased ${esc(r.title)}">${big?"Chased":"✓"}</button>`
  :`<button class="${big?"go":"td-ok"}" data-td-done="${r.id}" aria-label="Done: ${esc(r.title)}">${big?"Done":"✓"}</button>`;
const hot=(r,today)=>r.due&&daysLeft(r,today)<0?" hot":"";
function row(r,today){return `<div class="td-row${hot(r,today)}"><span class="td-t">${esc(r.title)}</span><small>${esc(r.due?when(r,today):"")}</small>${act(r)}</div>`}
// Home (v8): Add a paper → Do next (the one most urgent thing) → the rest of this week (max 4) → "+N later".
function render2(all,today){
  const S=sections(all,today), urgent=[...S.late,...S.week], next=urgent[0], rest=urgent.slice(1,5);
  const more=urgent.length-1-rest.length+S.later.length+S.nodate.length+S.waiting.length;
  const up=!R2.migrated&&items.size?`<button class="go" style="width:100%;padding:12px;margin-bottom:12px" data-v="migrate">Upgrade to v4: records sort ho jayenge (1 min)</button>`:"";
  return `${up}${EXTRA_VIEWS.docs?`<button class="td-add" data-v="docs">Add a paper</button>`:""}
    ${EXTRA_VIEWS.setup&&!settings.setupDone?`<button class="linkbtn td-more" data-v="setup">Set up house reminders (2 min) ›</button>`:""}
    ${next?`<section class="td-sec"><h2${hot(next,today)?' class="td-late"':""}>Do next</h2><div class="td-next${hot(next,today)}"><b>${esc(next.title)}</b><small>${esc(sub(next,today))}</small>${act(next,true)}<button class="linkbtn" data-td-wait="${next.id}">Can wait</button></div></section>`
      :`<p class="td-empty">Is hafte kuch nahi 🌿</p>`}
    ${rest.length?`<section class="td-sec"><h2>This week</h2><div class="td-list">${rest.map(r=>row(r,today)).join("")}</div></section>`:""}
    ${more>0?`<button class="linkbtn td-more" data-v="all">+${more} later ›</button>`:""}`;
}
document.addEventListener("click",async e=>{const b=e.target.closest&&e.target.closest("button");if(!b)return;
  if(b.dataset.tdDone){await complete(+b.dataset.tdDone);return}
  if(b.dataset.tdWait){const d=adminDay();await R2.update(+b.dataset.tdWait,{snooze_until:d},`Can wait ✓ · back on ${new Date(d+"T12:00").toLocaleDateString("en-IE",{weekday:"short",day:"numeric",month:"short"})}`);return}
  if(b.dataset.tdChased){const c=items.get(+b.dataset.tdChased);if(!c)return;const d=R2.addWorkingDays(todayDate(),5),nd=iso(d);
    await R2.update(c.id,{timeline:[...(c.timeline||[]),{at:R2.todayIso(),channel:"chase",by:"me",i_said:"Chased"}],waiting_on:"them",next_action:"Chase if no reply",next_action_date:nd},`Chased ✓ · next ${nd}`);return}
});

window.EXTRA_VIEWS=window.EXTRA_VIEWS||{};
EXTRA_VIEWS.now={title:"Yaad",render:render2,mount(){},_test:{sections}};
})();
