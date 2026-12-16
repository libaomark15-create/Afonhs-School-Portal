(async()=>{
 const me=await api('/api/student/me');
 $('#nm').textContent=me.full_name;$('#gl').textContent='Grade '+me.grade;$('#sc').textContent=me.section;$('#from').textContent=`From: ${me.full_name}, Grade ${me.grade} - ${me.section}`;
 let acts=await api('/api/calendar');week(acts);weekNav(()=>acts);
 const gr=await api('/api/student/grades'),cats={WW:'Written Works',PT:'Performance Tasks',QE:'Quarterly Examination'};
 $('#subj').innerHTML=gr.map((c,i)=>`<option value="${i}">${esc(c.subject)}</option>`).join('');
 $('#to').innerHTML=gr.map(c=>`<option value="${c.id}">${esc(c.subject)} - ${esc(c.teacher)}</option>`).join('');
 const show=()=>{const c=gr[$('#subj').value];if(!c){$('#rec').innerHTML='<p class="muted">Your teachers have not added subjects yet.</p>';return}
  $('#rec').innerHTML=Object.entries(cats).map(([k,n])=>{const r=c.items.filter(i=>i.category==k);
   return `<h4>${n}</h4><div class="tbl"><table><tr><th>Activity</th><th>Score</th><th>Total</th></tr>${r.map(i=>`<tr><td>${esc(i.item)}</td><td>${i.score??'Not yet scored'}</td><td>${i.total}</td></tr>`).join('')||'<tr><td colspan="3" class="muted">No records yet.</td></tr>'}</table></div>`}).join('')
   +`<p class="big">Computed grade: <b>${c.grade??'Not available yet'}</b></p>`};
 $('#subj').onchange=show;show();
 $('#msg').onsubmit=e=>{e.preventDefault();go('#mn','Your message was sent to your teacher.',async()=>{await api('/api/student/message','POST',{class_id:$('#to').value,body:$('#body').value});$('#body').value=''})};
})();
