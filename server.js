const express=require('express'),helmet=require('helmet'),session=require('express-session'),Store=require('connect-pg-simple')(session),{Pool}=require('pg'),bcrypt=require('bcrypt'),rate=require('express-rate-limit'),crypto=require('crypto'),mail=require('nodemailer');
for(const k of['DATABASE_URL','SESSION_SECRET','LRN_PEPPER'])if(!process.env[k])throw new Error(k+' is not set (see .env.example)');
const db=new Pool({connectionString:process.env.DATABASE_URL}),app=express(),q=(s,p)=>db.query(s,p).then(r=>r.rows);
const SUBJECTS=['Math','Science','English','Filipino','Araling Panlipunan','General Bio','General Chemistry','General Physics'];
const W={WW:.4,PT:.4,QE:.2}; // grading weights: edit to match your school's grading system
const NAME=/^[\p{L}][\p{L} .'-]{1,79}$/u;
const tx=process.env.SMTP_URL&&mail.createTransport(process.env.SMTP_URL);
const send=(to,subject,text)=>tx?tx.sendMail({from:process.env.MAIL_FROM,to,subject,text}):console.log('[mail not configured]',to,subject,'\n'+text);
const H=l=>crypto.createHmac('sha256',process.env.LRN_PEPPER).update(l).digest('hex');
const code=()=>'AF-'+crypto.randomBytes(5).toString('hex').toUpperCase();
const calc=r=>{let g=0;for(const k in W){const x=r.filter(i=>i.category==k&&i.score!=null),t=x.reduce((s,i)=>s+ +i.total,0);if(!t)return null;g+=W[k]*100*x.reduce((s,i)=>s+ +i.score,0)/t}return Math.round(g*100)/100};
const ah=f=>(a,b)=>f(a,b).catch(e=>{console.error(e);e.code=='23505'?b.status(409).json({error:'That already exists.'}):b.status(500).json({error:'Something went wrong. Please try again.'})});
const needA=(a,b,n)=>a.session.aid?n():b.status(401).json({error:'Please log in.'}),needS=(a,b,n)=>a.session.stu?n():b.status(401).json({error:'Please log in.'}),main=(a,b,n)=>a.session.main?n():b.sendStatus(403);
const lim=rate({windowMs:9e5,max:40,standardHeaders:true,legacyHeaders:false});
const canSec=async(a,id,own)=>(await q('SELECT 1 FROM sections s WHERE s.id=$1 AND ($2 OR s.admin_id=$3 OR (NOT $4 AND EXISTS(SELECT 1 FROM classes c WHERE c.section_id=s.id AND c.admin_id=$3)))',[id,!!a.session.main,a.session.aid,!!own])).length>0;
const canCls=async(a,id)=>(await q('SELECT 1 FROM classes WHERE id=$1 AND ($2 OR admin_id=$3)',[id,!!a.session.main,a.session.aid])).length>0;
async function addStudent(name,lrn,sid){
 name=(name||'').trim().replace(/\s+/g,' ');lrn=String(lrn||'').trim();
 if(!NAME.test(name)||!/^\d{12}$/.test(lrn))return'Enter your full name and a 12-digit LRN.';
 let s;try{[s]=await q('INSERT INTO students(full_name,lrn_hash,lrn_last4,section_id) VALUES($1,$2,$3,$4) RETURNING id',[name,H(lrn),lrn.slice(-4),sid])}catch(e){if(e.code=='23505')return'This LRN is already registered with this enrollment code.';throw e}
 await q('INSERT INTO scores(class_id,student_id,category,item,total) SELECT DISTINCT x.class_id,$1::int,x.category,x.item,x.total FROM scores x JOIN classes c ON c.id=x.class_id WHERE c.section_id=$2',[s.id,sid]);
}
app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{...helmet.contentSecurityPolicy.getDefaultDirectives(),'upgrade-insecure-requests':null}}}),express.json({limit:'1mb'}));
app.use(session({store:new Store({pool:db}),secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV=='production',maxAge:288e5}}));
app.use(express.static('public'));
app.post('/api/logout',(a,b)=>a.session.destroy(()=>b.json({ok:true})));

// ---- Students
app.post('/api/student/register',lim,ah(async(a,b)=>{
 const[s]=await q('SELECT id FROM sections WHERE code=$1',[String(a.body.code||'').trim().toUpperCase()]);
 if(!s)return b.status(400).json({error:'That enrollment code is not valid. Ask your teacher for the correct code.'});
 const e=await addStudent(a.body.name,a.body.lrn,s.id);e?b.status(400).json({error:e}):b.json({ok:true})}));
app.post('/api/student/login',lim,ah(async(a,b)=>{
 const[r]=await q('SELECT id FROM students WHERE lower(full_name)=lower($1) AND lrn_hash=$2 ORDER BY id DESC LIMIT 1',[String(a.body.name||'').trim().replace(/\s+/g,' '),H(String(a.body.lrn||'').trim())]);
 if(!r)return b.status(401).json({error:'Name or LRN not found. Check your spelling, or register first.'});
 a.session.regenerate(()=>{a.session.stu=r.id;b.json({ok:true})})}));
app.get('/api/student/me',needS,ah(async(a,b)=>{
 const[r]=await q('SELECT st.full_name,s.grade,s.name section FROM students st JOIN sections s ON s.id=st.section_id WHERE st.id=$1',[a.session.stu]);r?b.json(r):b.sendStatus(401)}));
app.get('/api/student/grades',needS,ah(async(a,b)=>{
 const cl=await q('SELECT c.id,c.subject,t.name teacher FROM classes c JOIN admins t ON t.id=c.admin_id WHERE c.section_id=(SELECT section_id FROM students WHERE id=$1) ORDER BY c.subject',[a.session.stu]);
 const sc=await q('SELECT class_id,category,item,score,total FROM scores WHERE student_id=$1 ORDER BY id',[a.session.stu]);
 b.json(cl.map(c=>{const items=sc.filter(x=>x.class_id==c.id);return{...c,items,grade:calc(items)}}))}));
app.post('/api/student/message',needS,lim,ah(async(a,b)=>{
 const[r]=await q('SELECT t.email,c.subject,st.full_name,s.grade,s.name sec FROM classes c JOIN admins t ON t.id=c.admin_id JOIN students st ON st.id=$1 AND st.section_id=c.section_id JOIN sections s ON s.id=c.section_id WHERE c.id=$2',[a.session.stu,+a.body.class_id||0]);
 const body=String(a.body.body||'').trim();
 if(!r||!body||body.length>2000)return b.status(400).json({error:'Choose a teacher and write a message of up to 2,000 characters.'});
 if(!r.email)return b.status(400).json({error:'This teacher has not added an email address yet.'});
 await send(r.email,`[AFONHS Portal] ${r.subject}: message from ${r.full_name}`,`From: ${r.full_name}\nGrade ${r.grade} - ${r.sec}\nSubject: ${r.subject}\n\n${body}`);b.json({ok:true})}));

// ---- Shared calendar
app.get('/api/calendar',ah(async(a,b)=>{
 if(!a.session.aid&&!a.session.stu)return b.sendStatus(401);
 b.json(await q("SELECT id,title,to_char(day,'YYYY-MM-DD') day,time,description,($1::int IS NOT NULL AND (admin_id=$1 OR $2)) mine FROM activities ORDER BY day,time",[a.session.aid||null,!!a.session.main]))}));

// ---- Admin auth, profile, accounts
app.post('/api/admin/login',lim,ah(async(a,b)=>{
 const[u]=await q('SELECT id,password_hash,is_main FROM admins WHERE lower(name)=lower($1)',[String(a.body.name||'').trim()]);
 if(u&&await bcrypt.compare(String(a.body.password||''),u.password_hash))return a.session.regenerate(()=>{a.session.aid=u.id;a.session.main=u.is_main;b.json({ok:true})});
 b.status(401).json({error:'Incorrect admin name or password.'})}));
app.get('/api/admin/me',needA,ah(async(a,b)=>b.json((await q('SELECT name,email,subjects,photo,is_main FROM admins WHERE id=$1',[a.session.aid]))[0])));
app.put('/api/admin/me',needA,ah(async(a,b)=>{
 const{name,email,subjects,photo}=a.body;
 if(!NAME.test((name||'').trim())||(email&&!/^\S+@\S+\.\S+$/.test(email))||(photo&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))||(photo||'').length>4e5)return b.status(400).json({error:'Check your name, email and photo (under 300 KB).'});
 await q('UPDATE admins SET name=$1,email=$2,subjects=$3,photo=$4 WHERE id=$5',[name.trim(),email||null,String(subjects||'').slice(0,200),photo||null,a.session.aid]);b.json({ok:true})}));
app.post('/api/admin/otp',needA,lim,ah(async(a,b)=>{
 const[u]=await q('SELECT email FROM admins WHERE id=$1',[a.session.aid]);
 if(!u.email)return b.status(400).json({error:'Save your email address in your profile first.'});
 const c=String(crypto.randomInt(1e5,1e6));
 await q("UPDATE admins SET otp_hash=$1,otp_exp=now()+interval '10 minutes' WHERE id=$2",[await bcrypt.hash(c,8),a.session.aid]);
 await send(u.email,'AFONHS Portal password change code',`Your code is ${c}. It expires in 10 minutes.`);b.json({ok:true})}));
app.post('/api/admin/password',needA,lim,ah(async(a,b)=>{
 const[u]=await q('SELECT otp_hash,otp_exp FROM admins WHERE id=$1',[a.session.aid]),p=String(a.body.password||'');
 if(p.length<8)return b.status(400).json({error:'Use at least 8 characters.'});
 if(!u.otp_hash||u.otp_exp<new Date()||!await bcrypt.compare(String(a.body.otp||''),u.otp_hash))return b.status(400).json({error:'The code is wrong or has expired.'});
 await q('UPDATE admins SET password_hash=$1,otp_hash=NULL WHERE id=$2',[await bcrypt.hash(p,12),a.session.aid]);b.json({ok:true})}));
app.get('/api/admin/accounts',needA,main,ah(async(a,b)=>b.json(await q('SELECT id,name,email,is_main FROM admins ORDER BY is_main DESC,name'))));
app.post('/api/admin/accounts',needA,main,ah(async(a,b)=>{
 const{name,email,password}=a.body;
 if(!NAME.test((name||'').trim())||!/^\S+@\S+\.\S+$/.test(email||'')||String(password||'').length<8)return b.status(400).json({error:'Enter a name, a valid email and a password of 8+ characters.'});
 await q('INSERT INTO admins(name,email,password_hash) VALUES($1,$2,$3)',[name.trim(),email,await bcrypt.hash(password,12)]);b.json({ok:true})}));
app.delete('/api/admin/accounts/:id',needA,main,ah(async(a,b)=>{await q('DELETE FROM admins WHERE id=$1 AND NOT is_main',[a.params.id]);b.json({ok:true})}));

// ---- Sections, classes, students
app.get('/api/admin/sections',needA,ah(async(a,b)=>b.json(await q(`SELECT s.id,s.grade,s.name,s.code,(SELECT count(*) FROM students WHERE section_id=s.id)::int n,
 (SELECT json_agg(json_build_object('id',c.id,'subject',c.subject,'admin',t.name) ORDER BY c.subject) FROM classes c JOIN admins t ON t.id=c.admin_id WHERE c.section_id=s.id AND ($2 OR c.admin_id=$1 OR s.admin_id=$1)) classes
 FROM sections s WHERE $2 OR s.admin_id=$1 OR EXISTS(SELECT 1 FROM classes c WHERE c.section_id=s.id AND c.admin_id=$1) ORDER BY s.grade,s.name`,[a.session.aid,!!a.session.main]))));
app.post('/api/admin/sections',needA,ah(async(a,b)=>{
 const g=+a.body.grade,n=String(a.body.name||'').trim();
 if(!(g>=7&&g<=12)||!n||n.length>40)return b.status(400).json({error:'Choose a grade (7 to 12) and enter a section name.'});
 await q('INSERT INTO sections(grade,name,code,admin_id) VALUES($1,$2,$3,$4)',[g,n,code(),a.session.aid]);b.json({ok:true})}));
app.post('/api/admin/sections/:id/regen',needA,ah(async(a,b)=>{
 if(!await canSec(a,a.params.id,true))return b.sendStatus(403);await q('UPDATE sections SET code=$1 WHERE id=$2',[code(),a.params.id]);b.json({ok:true})}));
app.delete('/api/admin/sections/:id',needA,ah(async(a,b)=>{
 if(!await canSec(a,a.params.id,true))return b.sendStatus(403);await q('DELETE FROM sections WHERE id=$1',[a.params.id]);b.json({ok:true})}));
app.post('/api/admin/classes',needA,ah(async(a,b)=>{
 const{section_id,subject,owner}=a.body;
 if(!SUBJECTS.includes(subject)||!await canSec(a,section_id,true))return b.status(400).json({error:'Choose a subject for one of your sections.'});
 await q('INSERT INTO classes(section_id,subject,admin_id) VALUES($1,$2,$3)',[section_id,subject,a.session.main&&owner?owner:a.session.aid]);b.json({ok:true})}));
app.delete('/api/admin/classes/:id',needA,ah(async(a,b)=>{
 if(!await canCls(a,a.params.id))return b.sendStatus(403);await q('DELETE FROM classes WHERE id=$1',[a.params.id]);b.json({ok:true})}));
app.get('/api/admin/sections/:id/students',needA,ah(async(a,b)=>{
 if(!await canSec(a,a.params.id))return b.sendStatus(403);b.json(await q('SELECT id,full_name,lrn_last4 FROM students WHERE section_id=$1 ORDER BY full_name',[a.params.id]))}));
app.post('/api/admin/sections/:id/students',needA,ah(async(a,b)=>{
 if(!await canSec(a,a.params.id))return b.sendStatus(403);const e=await addStudent(a.body.name,a.body.lrn,a.params.id);e?b.status(400).json({error:e}):b.json({ok:true})}));
app.put('/api/admin/students/:id',needA,ah(async(a,b)=>{
 const[s]=await q('SELECT section_id FROM students WHERE id=$1',[a.params.id]),n=String(a.body.name||'').trim().replace(/\s+/g,' ');
 if(!s||!await canSec(a,s.section_id)||!NAME.test(n))return b.status(400).json({error:'Enter a valid name for a student in your section.'});
 await q('UPDATE students SET full_name=$1 WHERE id=$2',[n,a.params.id]);b.json({ok:true})}));
app.delete('/api/admin/students/:id',needA,ah(async(a,b)=>{
 const[s]=await q('SELECT section_id FROM students WHERE id=$1',[a.params.id]);
 if(!s||!await canSec(a,s.section_id))return b.sendStatus(403);await q('DELETE FROM students WHERE id=$1',[a.params.id]);b.json({ok:true})}));

// ---- Activities
const actOk=x=>String(x.title||'').trim()&&/^\d{4}-\d{2}-\d{2}$/.test(x.day||'');
app.post('/api/admin/activities',needA,ah(async(a,b)=>{
 if(!actOk(a.body))return b.status(400).json({error:'Enter a title and a date.'});
 await q('INSERT INTO activities(title,day,time,description,admin_id) VALUES($1,$2,$3,$4,$5)',[a.body.title.trim(),a.body.day,a.body.time||null,a.body.description||null,a.session.aid]);b.json({ok:true})}));
app.put('/api/admin/activities/:id',needA,ah(async(a,b)=>{
 if(!actOk(a.body))return b.status(400).json({error:'Enter a title and a date.'});
 await q('UPDATE activities SET title=$1,day=$2,time=$3,description=$4 WHERE id=$5 AND (admin_id=$6 OR $7)',[a.body.title.trim(),a.body.day,a.body.time||null,a.body.description||null,a.params.id,a.session.aid,!!a.session.main]);b.json({ok:true})}));
app.delete('/api/admin/activities/:id',needA,ah(async(a,b)=>{
 await q('DELETE FROM activities WHERE id=$1 AND (admin_id=$2 OR $3)',[a.params.id,a.session.aid,!!a.session.main]);b.json({ok:true})}));

// ---- Class records
app.get('/api/admin/classes/:id/record',needA,ah(async(a,b)=>{
 if(!await canCls(a,a.params.id))return b.sendStatus(403);
 const students=await q('SELECT st.id,st.full_name FROM students st JOIN classes c ON c.section_id=st.section_id WHERE c.id=$1 ORDER BY st.full_name',[a.params.id]);
 const scores=await q('SELECT id,student_id,category,item,score,total FROM scores WHERE class_id=$1 ORDER BY id',[a.params.id]),grades={};
 students.forEach(s=>grades[s.id]=calc(scores.filter(x=>x.student_id==s.id)));b.json({students,scores,grades})}));
app.post('/api/admin/classes/:id/items',needA,ah(async(a,b)=>{
 const{category,item,total}=a.body;if(!await canCls(a,a.params.id))return b.sendStatus(403);
 if(!W[category]||!String(item||'').trim()||!(+total>0))return b.status(400).json({error:'Choose a category, name the activity and enter a total above 0.'});
 await q('INSERT INTO scores(class_id,student_id,category,item,total) SELECT $1::int,st.id,$2,$3,$4::numeric FROM students st JOIN classes c ON c.section_id=st.section_id WHERE c.id=$1',[a.params.id,category,item.trim(),total]);b.json({ok:true})}));
app.delete('/api/admin/classes/:id/items',needA,ah(async(a,b)=>{
 if(!await canCls(a,a.params.id))return b.sendStatus(403);await q('DELETE FROM scores WHERE class_id=$1 AND category=$2 AND item=$3',[a.params.id,a.body.category,a.body.item]);b.json({ok:true})}));
app.put('/api/admin/scores',needA,ah(async(a,b)=>{
 const{class_id,updates}=a.body;if(!await canCls(a,class_id))return b.sendStatus(403);
 for(const u of updates||[]){
  if(u.score!==null&&!(u.score>=0))return b.status(400).json({error:'Scores cannot be negative.'});
  if(!(await q('UPDATE scores SET score=$1::numeric WHERE id=$2 AND class_id=$3 AND ($1::numeric IS NULL OR $1::numeric<=total) RETURNING id',[u.score,u.id,class_id])).length)return b.status(400).json({error:'A score is higher than its total.'})}
 b.json({ok:true})}));

(async()=>{
 if(!(await q('SELECT 1 FROM admins WHERE is_main')).length)
  await q('INSERT INTO admins(name,email,password_hash,is_main) VALUES($1,$2,$3,true)',['Mark Justine Libao',process.env.MAIN_ADMIN_EMAIL||null,await bcrypt.hash(process.env.MAIN_ADMIN_PASSWORD||'Libao@20041206',12)]);
 app.listen(process.env.PORT||3000,()=>console.log('AFONHS portal running on port '+(process.env.PORT||3000)));
})();
