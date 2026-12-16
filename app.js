const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(u,m='GET',d){const r=await fetch(u,{method:m,headers:{'Content-Type':'application/json'},body:d?JSON.stringify(d):undefined}),j=await r.json().catch(()=>({}));
 if(r.status==401&&!u.includes('login')){location.href='/';throw new Error('Please log in.')}if(!r.ok)throw new Error(j.error||'Something went wrong.');return j}
const note=(el,t,ok)=>{el.textContent=t;el.className='note '+(ok?'ok':'err')};
const go=(n,ok,fn)=>fn().then(()=>ok&&note($(n),ok,1)).catch(x=>note($(n),x.message));
const hd=$('#hd');if(hd)hd.innerHTML=`<img src="/logo.png" alt="School logo">${['Republic of the Philippines','Region I','Department of Education','SDO Pangasinan II'].map(t=>`<small>${t}</small>`).join('')}<h1>ALEJANDRO F. OLIGAN NATIONAL HIGH SCHOOL</h1><h2>SCHOOL PORTAL</h2>`;
$$('.hd img').forEach(i=>{i.onerror=()=>i.remove();if(i.complete&&!i.naturalWidth)i.remove()});
$$('[data-tab]').forEach(b=>b.onclick=()=>{$$('[data-tab]').forEach(x=>x.classList.toggle('on',x==b));$$('.panel').forEach(p=>p.hidden=p.id!=b.dataset.tab)});
const out=$('#out');if(out)out.onclick=async()=>{await api('/api/logout','POST');location.href='/'};
$$('form[data-api]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();
 try{await api(f.dataset.api,'POST',Object.fromEntries(new FormData(f)));
  if(f.dataset.go)return location.href=f.dataset.go;
  f.reset();$(`[data-tab="${f.dataset.tab}"]`).click();note($('.note',$('#'+f.dataset.tab)),f.dataset.msg,1)}
 catch(x){note($('.note',f),x.message)}});
// weekly calendar shared by both dashboards
let ws=new Date();ws.setHours(0,0,0,0);ws.setDate(ws.getDate()-((ws.getDay()+6)%7));
const iso=d=>d.toLocaleDateString('en-CA'),fmt=(d,o)=>d.toLocaleDateString('en-PH',o);
function week(acts,admin){
 const days=[...Array(7)].map((_,i)=>{const d=new Date(ws);d.setDate(d.getDate()+i);return d});
 $('#wk').textContent=fmt(days[0],{month:'long',day:'numeric'})+' to '+fmt(days[6],{month:'long',day:'numeric',year:'numeric'});
 $('#days').innerHTML=days.map(d=>`<div class="day"><h4>${fmt(d,{weekday:'long',month:'short',day:'numeric'})}</h4>${acts.filter(a=>a.day==iso(d)).map(a=>`<div class="act"><b>${esc(a.title)}</b> <span class="muted">${esc(a.time||'')}</span><p>${esc(a.description)}</p>${admin&&a.mine?`<button class="btn ghost sm" data-edit="${a.id}">Edit</button> <button class="btn red sm" data-del="${a.id}">Delete</button>`:''}</div>`).join('')||'<p class="muted">No activities.</p>'}</div>`).join('')}
function weekNav(get,admin){$('#prev').onclick=()=>{ws.setDate(ws.getDate()-7);week(get(),admin)};$('#next').onclick=()=>{ws.setDate(ws.getDate()+7);week(get(),admin)}}
