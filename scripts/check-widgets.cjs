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
const prefs=k=>{const x=adb(`shell run-as ${PKG} cat shared_prefs/todolnik-widgets.xml`);const v=(x.match(new RegExp(`name="${k}"[^>]*>([^<]*)<`))||[])[1]||'';return v.replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');};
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

const setTime=async(day,hm)=>{adb(`shell cmd alarm set-time ${Date.parse(`${day}T${hm}:00Z`)}`);await sleep(2500);say('clock',adb('shell date').trim());};
const page=async p=>{adb(`shell am start -W -n ${PKG}/.WidgetHost --es page "'${p}'"`);await sleep(4000);};
const FULL='time:TIME:364:176/day:DAY:364:440',HABITS='water:HABIT:170:190,read:HABIT:170:190/sober:HABIT:170:190,run:HABIT:170:190/snake:SNAKE:364:190/steps:SNAKE:364:170';
const front2=()=>(adb('shell dumpsys activity activities').match(/topResumedActivity.*?com\.todolnik\.app\/\.?(\S+)/)||[])[1];
const marks=()=>{try{return JSON.parse(prefs('marks')||'[]').map(m=>(m.task?titles[m.task]:titles[m.habit])+' '+m.date.slice(5)+' '+(m.isDone??'+1')+(m.sent?' sent':'')).join(', ')||'none';}catch(e){return 'bad '+prefs('marks').slice(0,200);}};
const titles={};
const texts=()=>[...tree().matchAll(/ text="([^"]+)"/g)].map(m=>m[1]).join(' | ');
const range=(from,to)=>{const a=[];for(let t=Date.parse(from);t<=Date.parse(to);t+=864e5)a.push(new Date(t).toISOString().slice(0,10));return a;};
(async()=>{
  const put=adb('install -r android/app/build/outputs/apk/debug/app-debug.apk').trim();say('install',put);if(put.startsWith('ERR'))process.exit(1);adb(`shell pm clear ${PKG}`);
  say('bind',adb(`shell appwidget grantbind --package ${PKG} --user 0`).trim());adb('root');await sleep(3000);adb('wait-for-device');
  adb('shell settings put global auto_time 0');adb('shell setprop persist.sys.timezone UTC');adb(`shell pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);adb('shell cmd uimode night no');
  adb('shell settings put global hide_error_dialogs 1');adb('logcat -c');const D='2026-12-27',D2='2026-12-28',D3='2026-12-29';
  await setTime(D,'09:10');
  // 0. Nothing known yet.
  await page('time:TIME:364:176/day:DAY:364:300');shot('00-before');say('0 before',texts());
  const work=L('work',{color:'bg-indigo-100'}),home=L('home',{color:'bg-green-100',position:1});
  const on={due_date:D};
  const db={lists:[work,home],tasks:[
    T(work,'send the report to anna and the whole team',{...on,due_time:'09:30',urgency:'urgent'}),T(work,'standup',{...on,due_time:'10:00',completed_on:[D]}),T(work,'call the bank',{...on,due_time:'14:00'}),
    T(work,'invoice',{...on,deadline:'2026-12-26'}),T(home,'buy milk',{...on}),T(home,'water the plants',{...on,due_time:'08:00',repeat:W(...ALL),due_date:'2026-12-27'}),T(home,'read to kids',{...on,due_time:'20:30'}),
    T(home,'pay rent',{due_date:D2,due_time:'11:00'})],
   habits:[H('drink water',{daily_count:8,completed_on:[D,D,D],color:'bg-blue-100'}),H('read 20 pages',{color:'bg-green-100',completed_on:range('2026-12-20','2026-12-26')}),
    H('no alcohol',{type:'avoid',color:'bg-purple-100',start_date:'2026-12-14',challenge_mode:true,challenge_days:30,reset_challenge_on_failure:true}),H('run',{color:'bg-orange-100',completed_on:[D,'2026-12-26']}),
    H('stretch',{color:'bg-pink-100',start_date:'2026-12-18',challenge_mode:true,challenge_days:100,completed_on:range('2026-12-18','2026-12-26')})]};
  [...db.tasks,...db.habits].forEach(x=>titles[x.id]=x.title);
  await launch();let a=await attach(db);await sleep(4000);shot('01-app');
  say('1 data',(prefs('data')||'').length,(prefs('data')||'').slice(0,300));
  // 1. The widgets and their question about the habit.
  await page(FULL);shot('02-day');say('1 day',texts());
  for(const h of ['drink water','read 20 pages','no alcohol','run','no alcohol','stretch']){await page(HABITS);await sleep(2500);let x=tree();if(!/which (habit|challenge)/.test(x)&&/choose a habit/.test(x)){say('by a tap',await tap('choose a habit'));await sleep(3000);x=tree();}if(/which (habit|challenge)/.test(x)){if(h==='drink water')shot('03-which-habit');if(h==='stretch')shot('04-which-challenge');say('question',await tap(h));await sleep(2500);}else say('no question for',h,texts().slice(0,200));}
  await sleep(1500);shot('05-habits');say('1 habits',texts());
  // 2. Ticks with the app closed.
  adb('shell input keyevent HOME');await sleep(1000);adb(`shell am kill ${PKG}`);await sleep(1500);const before=pid();say('2 pid after kill',before||'none');if(before){adb(`shell kill ${before}`);await sleep(1500);}
  await page(FULL);
  await tap('complete: send the report to anna and the whole team');await sleep(300);shot('06-ticked');await sleep(3500);shot('07-moved');say('2 texts',texts());
  await tap('complete: buy milk');await sleep(2500);say('2 marks',marks(),'front',front2());shot('08-list-ticked');
  await tap('undo: buy milk');await sleep(2000);say('2 undone',marks());await tap('complete: buy milk');await sleep(2000);
  await page(HABITS);await tap('mark drink water');await sleep(1500);await tap('mark drink water');await sleep(1500);await tap('mark read 20 pages');await sleep(1500);shot('09-habits-marked');say('2 marks',marks(),'front',front2());
  // 3. The app saves them.
  await launch();a=await attach(db);await sleep(5000);
  say('3 server',db.tasks.filter(t=>t.completed_on.length).map(t=>t.title+' '+t.completed_on).join(', '),'|',db.habits.map(h=>h.title+' '+h.completed_on.filter(x=>x===D).length).join(', '));say('3 marks',marks());shot('10-app');
  // 4. With the app alive behind.
  await page(HABITS);await tap('undo read 20 pages');await sleep(4000);say('4 server',db.habits[1].completed_on.includes(D),'marks',marks());shot('11-undone');
  // 5. What taps open.
  const opens=async(p,what,name)=>{await page(p);const ok=await tap(what);await sleep(5000);say('5',what,ok,front2());shot(name);adb('shell input keyevent BACK');await sleep(1200);adb('shell input keyevent BACK');await sleep(1200);};
  await opens(FULL,'invoice','12-open-task');await opens(FULL,'new task','13-open-new');await opens(HABITS,'no alcohol','14-open-habit');
  await opens(FULL,[...tree().matchAll(/content-desc="(\d+ of \d+ done today)"/g)][0]?.[1]||'x','15-x');await page(FULL);await opens(FULL,(tree().match(/content-desc="(\d+ of \d+ done today)"/)||[])[1]||'none','15-open-stats');
  await opens(HABITS,'run','16-open-run');
  // From nothing.
  await page(FULL);adb(`shell kill ${pid()}`);await sleep(1500);await page(FULL);await tap('water the plants');await sleep(9000);shot('17-cold-open');say('5 cold',front2());a=await attach(db);await sleep(3000);
  // 6. Sizes.
  await page('time:TIME:364:120/time2:TIME:210:180,habit3:DAY:250:250/');await page('time:TIME:300:290/day:DAY:250:250');shot('18-sizes');await page('water:HABIT:110:110,read:HABIT:140:160/run:HABIT:364:120/snake:SNAKE:250:120');shot('19-small');
  // 7. Dark.
  adb('shell cmd uimode night yes');await sleep(2500);await page(FULL);shot('20-dark-day');await page(HABITS);shot('21-dark-habits');
  adb('shell cmd uimode night no');await sleep(2500);
  // 8. The day goes on without the app.
  await page(FULL);adb(`shell kill ${pid()}`);await sleep(1500);
  await page(FULL);const alarmLine=adb('shell dumpsys alarm').split('\n').filter(l=>/WIDGET_REFRESH/.test(l)).slice(0,2).join(' ');say('8 alarm',alarmLine.trim()||'none');
  await setTime(D,'11:59');adb('shell date');await sleep(66000);shot('22-afternoon');say('8 after 12:00 by the alarm',texts());
  await setTime(D,'18:05');await sleep(2000);shot('23-evening');say('8 evening',texts());
  await setTime(D2,'08:30');await sleep(2000);shot('24-next-day');say('8 next day',texts());await page(HABITS);shot('25-next-habits');say('8 habits',texts());
  // 9. A theme of the app's own, then signed out.
  await setTime(D2,'08:40');await launch();a=await attach(db);await a.page.evaluate(()=>localStorage.setItem('theme','dark'));await a.page.reload();await sleep(9000);await page(FULL);shot('26-app-dark');
  await launch();await a.page.evaluate(()=>{localStorage.removeItem('sb-todolnik-auth-token')});await a.page.reload();await sleep(9000);await page(FULL);shot('27-signed-out');say('9 out',texts(),'data',prefs('data').length);
  const errs=adb('logcat -d').split('\n').filter(x=>/FATAL|E AndroidRuntime|[EW] TodolnikWidgets|AppWidgetHostView|RemoteViews.*(rror|xcept)|I WidgetHost|START.*WidgetHabit|Background activity|BAL_BLOCK/.test(x)).map(x=>x.slice(0,400)).slice(0,60).join('\n');say('errors',errs||'none');
  process.exit(0);
})().catch(e=>{say('FAIL',e.stack);shot('fail');say(adb('logcat -d -t 400 *:E').slice(-4000));process.exit(1);});
