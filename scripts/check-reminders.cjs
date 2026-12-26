// Temporary: drives the debug APK on an emulator with a made-up server.
const {_android}=require('/tmp/pw/node_modules/playwright-core');
const {execSync}=require('child_process');const fs=require('fs');
fs.mkdirSync('shots',{recursive:true});
const PKG='com.todolnik.app';
const out=[];const say=(...x)=>{const t=new Date().toISOString().slice(11,19)+' '+x.join(' ');console.log(t);out.push(t);fs.writeFileSync('shots/log.txt',out.join('\n'));};
const adb=(c,o={})=>{try{return execSync('adb '+c,{encoding:'utf8',timeout:60000,maxBuffer:1e8,...o});}catch(e){return 'ERR '+(e.stdout||'')+(e.stderr||e.message);}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const shot=n=>{try{fs.writeFileSync(`shots/${n}.png`,execSync('adb exec-out screencap -p',{maxBuffer:1e8}));}catch(e){say('no shot',n);}};
const now=()=>+adb('shell date +%s').trim()*1000;
const p2=n=>String(n).padStart(2,'0');
const clock=ms=>{const d=new Date(ms);return{day:d.toISOString().slice(0,10),hm:`${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`,ms:Math.floor(ms/60000)*60000};};
const ahead=m=>clock(now()+m*60000);
const tree=()=>{adb('shell uiautomator dump /sdcard/u.xml');return adb('shell cat /sdcard/u.xml');};
const find=(xml,text)=>{for(const m of xml.matchAll(/<node[^>]*>/g)){const t=(m[0].match(/ text="([^"]*)"/)||[])[1],d=(m[0].match(/content-desc="([^"]*)"/)||[])[1];if(t?.toLowerCase()===text.toLowerCase()||d?.toLowerCase()===text.toLowerCase()){const b=m[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);return[(b[0]+b[2])>>1,(b[1]+b[3])>>1];}}};
const tap=async(text,tries=6)=>{for(let i=0;i<tries;i++){const at=find(tree(),text);if(at){adb(`shell input tap ${at.join(' ')}`);say('tapped',text);return true;}await sleep(1500);}say('NOT FOUND',text);return false;};
const notes=()=>{const d=adb('shell dumpsys notification --noredact');const part=d.slice(d.indexOf('Notification List'),d.indexOf('mSoundNotificationKey')>0?undefined:undefined);const list=[];for(const m of part.matchAll(/NotificationRecord\([^\n]*pkg=com\.todolnik\.app[\s\S]*?android\.title=String \(([^)]*)\)/g))list.push(m[1]);return [...new Set(list)];};
const alarm=()=>adb('shell dumpsys alarm').split('\n').map((l,i,a)=>/RTC_WAKEUP.*com\.todolnik\.app/.test(l)?[l,...a.slice(i+1,i+5)].map(x=>x.trim()).join(' / '):0).filter(Boolean).slice(0,2).join(' || ')||'none';
const pid=()=>adb(`shell pidof ${PKG}`).trim();
const front=()=>/topResumedActivity.*com\.todolnik/.test(adb('shell dumpsys activity activities'));
const prefs=k=>{const x=adb(`shell run-as ${PKG} cat shared_prefs/todolnik-reminders.xml`);const v=(x.match(new RegExp(`name="${k}"[^>]*>([^<]*)<`))||[])[1]||'';return v.replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');};
const UID='11111111-1111-4111-8111-111111111111';
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const user={id:UID,aud:'authenticated',role:'authenticated',email:'t@example.com',user_metadata:{full_name:'Test'},app_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const W=(...d)=>({type:'weekly',days:d});
const ALL=['M','T','W','Th','F','S','Su'];
let n=0;const id=()=>`22222222-2222-4222-8222-${String(++n).padStart(12,'0')}`;
const L=(name,o={})=>({id:id(),name,color:'bg-blue-100',position:0,user_id:UID,owner_id:UID,...o});
const T=(l,title,o={})=>({id:id(),title,details:null,list_id:l.id,due_date:'2026-12-21',completed_on:[],skipped_on:[],completed_by:{},repeat:null,position:n,user_id:UID,carry_over:true,subtasks:[],reminder:null,urgency:null,images:[],completion_mode:'any',...o});
const H=(title,o={})=>({id:id(),title,type:'do',start_date:'2026-12-01',completed_on:[],color:'bg-teal-100',text_color:'text-teal-800',position:n,user_id:UID,daily_count:1,...o});

let device;
async function attach(db){
  for(let i=0;i<20;i++){try{[device]=await _android.devices();const wv=await device.webView({pkg:PKG},{timeout:15000});var page=await wv.page();break;}catch(e){say('attach',e.message.slice(0,120));await sleep(3000);}}
  page.setDefaultTimeout(20000);const s={db,log:[]},ls={};
  const exp=Math.floor(new Date('2028-01-01')/1000);
  const sess={access_token:`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:UID,exp,role:'authenticated'})}.x`,refresh_token:'r',expires_at:exp,expires_in:99999999,token_type:'bearer',user};
  await page.route(u=>u.hostname==='fake.supabase.co',async r=>{
    const q=r.request(),u=new URL(q.url());
    const H={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
    const j=(b,st=200)=>r.fulfill({status:st,headers:{...H,'content-type':'application/json'},body:JSON.stringify(b)});
    if(q.method()==='OPTIONS')return r.fulfill({status:200,headers:H});
    if(u.pathname.startsWith('/auth/v1/user'))return j(user);
    if(u.pathname.startsWith('/auth/'))return j(sess);
    const body=q.postDataJSON?.()??null;
    if(q.method()!=='GET')s.log.push([q.method(),u.pathname.replace('/rest/v1/',''),u.search,JSON.stringify(body)]);
    if(s.drop&&s.fail&&s.fail(q,u))return r.abort();if(s.fail&&s.fail(q,u))return j({message:'server says no',code:'500'},500);
    if(u.pathname.includes('/rpc/merge_task_completion')){ s.rpc=body; const t=db.tasks.find(t=>Object.values(body).includes(t.id)); const d=Object.values(body).find(v=>/^\d{4}-\d\d-\d\d$/.test(v)); const on=Object.values(body).find(v=>typeof v==='boolean'); if(t){t.completed_on=on?[...new Set([...t.completed_on,d])]:t.completed_on.filter(x=>x!==d);} return j(t??null);}
    const tb=u.pathname.split('/').pop(); const rows=db[tb]=db[tb]||[];
    const f=[...u.searchParams].filter(([k,v])=>/^(eq|in)\./.test(v)); const m=row=>f.every(([k,v])=>v.startsWith('eq.')?String(row[k])===v.slice(3):v.slice(4,-1).split(',').map(x=>x.replace(/"/g,'')).includes(String(row[k])));
    const one=(q.headers()['accept']||'').includes('pgrst.object');
    const out=a=>one?(a[0]?j(a[0]):j({code:'PGRST116',message:'none',details:'0 rows'},406)):j(a);
    if(q.method()==='GET')return out(rows.filter(m));
    if(q.method()==='POST'){const a=[].concat(body);const res=a.map(x=>{const e=rows.find(r=>r.id&&r.id===x.id||(!x.id&&x.user_id&&r.user_id===x.user_id));if(e)return Object.assign(e,x);const y={...x};rows.push(y);return y;});return out(res);}
    if(q.method()==='PATCH'){const a=rows.filter(m);a.forEach(x=>Object.assign(x,body));return out(a);}
    if(q.method()==='DELETE'){db[tb]=rows.filter(x=>!m(x));return out([]);}
  });
  await page.evaluate(sess=>localStorage.setItem('sb-todolnik-auth-token',JSON.stringify(sess)),sess);
  await page.reload();await sleep(8000);
  return{page,s};
}
const launch=async()=>{adb(`shell am start -W -n ${PKG}/.MainActivity`);await sleep(6000);};
const until=async(ms,f,limit)=>{while(now()<ms+limit){if(f())return Math.round((now()-ms)/1000);await sleep(2000);}return null;};
(async()=>{
  say('install',adb('install -r android/app/build/outputs/apk/debug/app-debug.apk').trim());
  adb('logcat -c');
  const l=L('home');const db={lists:[l],habits:[],tasks:[]};
  await launch();let a=await attach(db);
  // 1. A reminder set elsewhere: the app asks for permission by itself.
  let t=ahead(4);const milk=T(l,'buy milk',{due_date:t.day,reminder:t.hm});
  const daily=T(l,'stretch',{due_date:'2026-01-01',repeat:W(...ALL),skipped_on:[t.day],reminder:t.hm});
  db.tasks.push(milk,daily);
  await a.page.reload();await sleep(9000);shot('1-question');
  say('1 question',await tap('Allow'));await sleep(1500);shot('2-app');
  say('1 records',JSON.parse(prefs('records')||'[]').length,'first',prefs('records').slice(0,260));say('1 alarm',alarm());
  // 2. The app is closed and its process is gone.
  adb('shell input keyevent HOME');await sleep(1500);adb(`shell am kill ${PKG}`);await sleep(1500);say('2 pid after kill',pid()||'none');
  say('2 due',t.hm,'came after s',await until(t.ms,()=>notes().includes('buy milk'),180000),'all',notes().join());
  adb('shell cmd statusbar expand-notifications');await sleep(2500);shot('3-shade');
  // 3. Done without the app.
  if(!find(tree(),'Done'))await tap('Expand',2);
  await tap('Done');await sleep(2500);say('3 left',notes().join()||'none','front',front(),'noted',prefs('noted'));
  adb('shell cmd statusbar collapse');await launch();a=await attach(db);await sleep(3000);
  say('3 saved',JSON.stringify(milk.completed_on),'noted',prefs('noted'));shot('4-ticked');
  // 4. After a restart, never opened.
  t=ahead(6);db.tasks.push(T(l,'call mom',{due_date:t.day,reminder:t.hm}));await a.page.reload();await sleep(9000);
  say('4 records',JSON.parse(prefs('records')).filter(r=>r.title==='call mom').length);
  adb('reboot');await sleep(5000);adb('wait-for-device',{timeout:200000});for(let i=0;i<90&&adb('shell getprop sys.boot_completed').trim()!=='1';i++)await sleep(2000);
  await sleep(5000);say('4 booted at',clock(now()).hm,'due',t.hm);await until(now()+40000,()=>alarm()!=='none'||notes().length,60000);say('4 alarm',alarm());
  say('4 came after s',await until(t.ms,()=>notes().includes('call mom'),240000),'all',notes().join());
  // 5. Open.
  adb('shell input keyevent 82');adb('shell cmd statusbar expand-notifications');await sleep(3500);shot('5-shade');if(!find(tree(),'Open'))await tap('Expand',2);
  await tap('Open');await sleep(7000);say('5 front',front(),'left',notes().join()||'none');shot('6-opened');
  // 6. Ticked in the app before its time; a test; the evening check-in; settings.
  a=await attach(db);t=ahead(3);const bread=T(l,'bread',{due_date:t.day,reminder:t.hm}),tea=T(l,'tea',{due_date:t.day,reminder:t.hm});db.tasks.push(bread,tea);await a.page.reload();await sleep(9000);
  await a.page.getByLabel(/complete: bread/).click();await sleep(2500);
  say('6 records',JSON.parse(prefs('records')).map(r=>r.title+' '+r.at).filter(x=>!x.startsWith('stretch')).join());
  say('6 app open, came after s',await until(t.ms,()=>notes().includes('tea'),120000),'all',notes().join());
  adb('shell cmd statusbar expand-notifications');await sleep(2500);if(!find(tree(),'Done'))await tap('Expand',2);await tap('Done');await sleep(5000);adb('shell cmd statusbar collapse');await sleep(1500);
  say('6 saved at once',JSON.stringify(tea.completed_on),'noted',prefs('noted'));shot('7-app-open');
  // 7. Permission taken away.
  adb(`shell pm revoke ${PKG} android.permission.POST_NOTIFICATIONS`);await launch();a=await attach(db);
  const errs=adb('logcat -d -s AndroidRuntime:E TodolnikReminders:W');say('crashes',errs.split('\n').filter(x=>/FATAL|TodolnikReminders|com\.todolnik/.test(x)).join('\n')||'none');
  await a.page.evaluate(()=>{location.hash='#tasks'});await a.page.getByText('stretch').first().click().catch(e=>say('no stretch'));await sleep(1000);await a.page.getByText('edit',{exact:true}).click().catch(e=>say('no edit'));await sleep(1500);
  say('7 note',(await a.page.locator('.ed-reminder-note').allInnerTexts()).join().replace(/\n+/g,' | '));shot('8-note');
  process.exit(0);
})().catch(e=>{say('FAIL',e.stack);shot('fail');say(adb('logcat -d -t 300 *:E').slice(-3000));process.exit(1);});
