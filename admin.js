(async()=>{
 const me=await api('/api/admin/me'),SUB=['Math','Science','English','Filipino','Araling Panlipunan','General Bio','General Chemistry','General Physics'];
 let secs=[],accts=[],cur=null,acts=[],eid=null,rec=null,photo=me.photo;
 $('#who').textContent=`Signed in as ${me.name}${me.is_main?' (main admin)':''}`;if(me.is_main)$('#acb').hidden=false;
 // profile
 $('#pn').value=me.name;$('#pe').value=me.email||'';$('#ps').value=me.subjects||'';if(photo){$('#pic').src=photo;$('#pic').hidden=false}
 $('#pfile').onchange=e=>{const f=e.target.files[0];if(!f)return;if(f.size>3e5){e.target.value='';return note($('#pnote'),'Choose a photo under 300 KB.')}
  const r=new FileReader();r.onload=()=>{photo=r.result;$('#pic').src=photo;$('#pic').hidden=false};r.readAsDataURL(f)};
 $('#prof').onsubmit=e=>{e.preventDefault();go('#pnote','Profile saved.',()=>api('/api/admin/me','PUT',{name:$('#pn').value,email:$('#pe').value,subjects:$('#ps').value,photo}))};
 $('#otp').onclick=()=>go('#pwn','A 6-digit code was sent to your email.',()=>api('/api/admin/otp','POST'));
 $('#pw').onsubmit=e=>{e.preventDefault();go('#pwn','Password changed.',async()=>{await api('/api/admin/password','POST',{otp:$('#code').value,password:$('#np').value});e.target.reset()})};
 // sections and classes
 const loadSecs=async()=>{secs=await api('/api/admin/sections');
  $('#secs').innerHTML=secs.map(s=>`<div class="card"><h3>Grade ${s.grade} - ${esc(s.name)}</h3><p>Enrollment code: <b class="code">${esc(s.code)}</b> <button class="btn ghost sm" data-copy="${esc(s.code)}">Copy</button> <button class="btn ghost sm" data-regen="${s.id}">Regenerate</button></p><p>${s.n} student(s)</p>
  <p>${(s.classes||[]).map(c=>`<span class="chip">${esc(c.subject)} (${esc(c.admin)}) <button data-rmc="${c.id}" aria-label="Remove class">x</button></span>`).join('')||'<span class="muted">No classes yet.</span>'}</p>
  <div class="row"><select data-sub="${s.id}" aria-label="Subject">${SUB.map(x=>`<option>${x}</option>`).join('')}</select>${me.is_main?`<select data-own="${s.id}" aria-label="Teacher">${accts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>`:''}
  <button class="btn sm" data-addc="${s.id}">Add class</button><button class="btn ghost sm" data-stu="${s.id}">View students</button><button class="btn red sm" data-rms="${s.id}">Delete section</button></div></div>`).join('')||'<p class="muted">Create your first section above.</p>';
  $('#gsel').innerHTML=secs.flatMap(s=>(s.classes||[]).map(c=>`<option value="${c.id}">Grade ${s.grade} ${esc(s.name)} - ${esc(c.subject)}</option>`)).join('')};
 $('#nsec').onsubmit=e=>{e.preventDefault();go('#sn','Section created.',async()=>{await api('/api/admin/sections','POST',{grade:$('#sg').value,name:$('#sname').value});$('#sname').value='';await loadSecs()})};
 $('#secs').onclick=async e=>{const d=e.target.dataset;
  try{if(d.copy){await navigator.clipboard.writeText(d.copy);return note($('#sn'),'Code copied.',1)}
   if(d.regen){if(!confirm('Make a new code? The old one will stop working.'))return;await api(`/api/admin/sections/${d.regen}/regen`,'POST')}
   else if(d.rmc){if(!confirm('Remove this class and all its scores?'))return;await api('/api/admin/classes/'+d.rmc,'DELETE')}
   else if(d.rms){if(!confirm('Delete this section, its students and records?'))return;await api('/api/admin/sections/'+d.rms,'DELETE');$('#stc').hidden=true}
   else if(d.addc)await api('/api/admin/classes','POST',{section_id:d.addc,subject:$(`[data-sub="${d.addc}"]`).value,owner:me.is_main?$(`[data-own="${d.addc}"]`).value:undefined});
   else if(d.stu){cur=d.stu;return stu()}else return;
   await loadSecs();await loadRec()}catch(x){note($('#sn'),x.message)}};
 const stu=async()=>{const r=await api(`/api/admin/sections/${cur}/students`);$('#stc').hidden=false;
  $('#stl').innerHTML=r.map(s=>`<tr><td><input value="${esc(s.full_name)}" data-n="${s.id}" aria-label="Student name"></td><td>XXXXXXXX${s.lrn_last4}</td><td><button class="btn ghost sm" data-sv="${s.id}">Save</button> <button class="btn red sm" data-sd="${s.id}">Remove</button></td></tr>`).join('')||'<tr><td colspan="3" class="muted">No students registered yet.</td></tr>'};
 $('#stc').onclick=async e=>{const d=e.target.dataset;
  try{if(d.sv){await api('/api/admin/students/'+d.sv,'PUT',{name:$(`[data-n="${d.sv}"]`).value});note($('#stn'),'Student updated.',1);return}
   if(d.sd){if(!confirm('Remove this student and their scores?'))return;await api('/api/admin/students/'+d.sd,'DELETE');await stu();await loadSecs();await loadRec()}}catch(x){note($('#stn'),x.message)}};
 $('#addst').onsubmit=e=>{e.preventDefault();go('#stn','Student added.',async()=>{await api(`/api/admin/sections/${cur}/students`,'POST',{name:$('#sn2').value,lrn:$('#sl').value});e.target.reset();await stu();await loadSecs();await loadRec()})};
 // calendar
 const loadCal=async()=>{acts=await api('/api/calendar');week(acts,1)};weekNav(()=>acts,1);
 $('#act').onsubmit=e=>{e.preventDefault();go('#an','Activity saved.',async()=>{const d={title:$('#at').value,day:$('#ad').value,time:$('#am').value,description:$('#ax').value};
  await api(eid?'/api/admin/activities/'+eid:'/api/admin/activities',eid?'PUT':'POST',d);eid=null;e.target.reset();await loadCal()})};
 $('#days').onclick=async e=>{const d=e.target.dataset;
  if(d.edit){const a=acts.find(x=>x.id==d.edit);eid=a.id;$('#at').value=a.title;$('#ad').value=a.day;$('#am').value=a.time||'';$('#ax').value=a.description||'';$('#act').scrollIntoView()}
  else if(d.del&&confirm('Delete this activity?')){await api('/api/admin/activities/'+d.del,'DELETE');loadCal()}};
 // grades
 const loadRec=async()=>{const id=$('#gsel').value;if(!id){$('#grid').innerHTML='<p class="muted">Add a class under Sections &amp; Classes first.</p>';return}
  rec=await api(`/api/admin/classes/${id}/record`);const items=[],ord=['WW','PT','QE'];
  rec.scores.forEach(s=>{if(!items.some(i=>i.category==s.category&&i.item==s.item))items.push({category:s.category,item:s.item,total:s.total})});items.sort((a,b)=>ord.indexOf(a.category)-ord.indexOf(b.category));
  const cell=(sid,i)=>rec.scores.find(s=>s.student_id==sid&&s.category==i.category&&s.item==i.item);
  $('#grid').innerHTML=`<div class="tbl"><table><tr><th>Student</th>${items.map(i=>`<th>${i.category}<br>${esc(i.item)} /${i.total}<br><button class="btn red sm" data-ri="${i.category}|${esc(i.item)}" aria-label="Remove column">x</button></th>`).join('')}<th>Grade</th></tr>
  ${rec.students.map(s=>`<tr><td>${esc(s.full_name)}</td>${items.map(i=>{const c=cell(s.id,i);return `<td><input class="sc" type="number" min="0" max="${i.total}" step="any" data-sc="${c.id}" value="${c.score??''}" aria-label="Score"></td>`}).join('')}<td><b>${rec.grades[s.id]??'-'}</b></td></tr>`).join('')||'<tr><td class="muted">No students in this section yet.</td></tr>'}</table></div>`};
 $('#gsel').onchange=loadRec;
 $('#item').onsubmit=e=>{e.preventDefault();go('#gn','Activity added.',async()=>{await api(`/api/admin/classes/${$('#gsel').value}/items`,'POST',{category:$('#ic').value,item:$('#ii').value,total:$('#it').value});e.target.reset();await loadRec()})};
 $('#save').onclick=()=>go('#gn','Class record saved.',async()=>{await api('/api/admin/scores','PUT',{class_id:$('#gsel').value,updates:$$('.sc').map(i=>({id:i.dataset.sc,score:i.value===''?null:+i.value}))});await loadRec()});
 $('#grid').onclick=async e=>{const r=e.target.dataset.ri;if(r&&confirm('Remove this column for all students?')){await api(`/api/admin/classes/${$('#gsel').value}/items`,'DELETE',{category:r.slice(0,2),item:r.slice(3)});loadRec()}};
 // accounts (main admin)
 const loadAcc=async()=>{accts=await api('/api/admin/accounts');$('#accl').innerHTML=accts.map(a=>`<tr><td>${esc(a.name)}</td><td>${esc(a.email||'')}</td><td>${a.is_main?'Main admin':`<button class="btn red sm" data-da="${a.id}">Remove</button>`}</td></tr>`).join('')};
 $('#acc').onsubmit=e=>{e.preventDefault();go('#acn','Account created.',async()=>{await api('/api/admin/accounts','POST',{name:$('#an2').value,email:$('#ae').value,password:$('#ap').value});e.target.reset();await loadAcc();await loadSecs()})};
 $('#accl').onclick=async e=>{const id=e.target.dataset.da;if(id&&confirm('Remove this account and the sections, classes and records it owns?')){await api('/api/admin/accounts/'+id,'DELETE');await loadAcc();await loadSecs();await loadRec()}};
 if(me.is_main)await loadAcc();await loadSecs();await loadCal();await loadRec();
})();
