// Temporary: drives the debug APK on an emulator with a made-up server.
const {_android}=require('/tmp/pw/node_modules/playwright-core');
const {execSync}=require('child_process');const fs=require('fs');
fs.mkdirSync('shots/more',{recursive:true});
const PKG='com.todolnik.app';
const out=[];const say=(...x)=>{const t=new Date().toISOString().slice(11,19)+' '+x.join(' ');console.log(t);out.push(t);fs.writeFileSync('shots/more/log.txt',out.join('\n'));};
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
  fs.mkdirSync('shots/more',{recursive:true});const shot2=n=>shot('more/'+n);
  adb('install -r android/app/build/outputs/apk/debug/app-debug.apk');adb(`shell pm clear ${PKG}`);
  say('android',adb('shell getprop ro.build.version.release').trim());
  say('bind',adb(`shell appwidget grantbind --package ${PKG} --user 0`).trim());adb('root');await sleep(3000);adb('wait-for-device');
  adb('shell settings put global auto_time 0');adb('shell setprop persist.sys.timezone UTC');adb(`shell pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);adb('shell cmd uimode night no');adb('shell settings put global hide_error_dialogs 1');
  // Through the screen of Health Connect: with `pm grant` it would not count what this app writes.
  const allow=async()=>{for(let i=0;i<7;i++){const x=tree();const b=['Get started','Allow all','Allow'].find(b=>find(x,b)&&!(b==='Allow all'&&allow.all));if(b){await tap(b,1);if(b==='Allow all')allow.all=true;await sleep(2500);}else if(/WidgetH/.test(front2()||''))break;else await sleep(1500);}};
  adb('logcat -c');adb('logcat -G 8M');const D='2027-01-05',D2='2027-01-06';await setTime(D,'09:10');
  const work=L('work',{color:'bg-indigo-100'}),home=L('home',{color:'bg-green-100',position:1}),on={due_date:D};
  const db={lists:[work,home],tasks:[T(work,'standup',{...on,due_time:'10:00',completed_on:[D]}),T(work,'call the bank',{...on}),T(home,'buy milk',{...on,urgency:'urgent'}),T(home,'water the plants',{...on,due_time:'08:00',repeat:W(...ALL)}),T(home,'read to kids',{...on,due_time:'20:30'}),T(home,'pay rent',{due_date:D2})],
   habits:[H('run',{color:'bg-orange-100',start_date:D}),H('walk',{color:'bg-teal-100',start_date:'2026-12-26',approach:'goal',goal_type:'quantity',goal_target:10000,goal_unit:'steps',challenge_mode:true,challenge_days:30,current_progress:{},health_connect:{metric:'steps',sinceDate:'2026-12-26'}})]};
  [...db.tasks,...db.habits].forEach(x=>titles[x.id]=x.title);
  const P='time:TIME:364:176/day:DAY:364:470',WK='walk:WALK:364:190/walk2:WALK:170:190,walk3:HABIT:170:190';
  const saved=()=>say('server',db.tasks.filter(t=>t.completed_on.includes(D)).map(t=>t.title).join(', '));
  await launch();let a=await attach(db);await sleep(4000);
  await page(P);shot2('01-some');say('some',texts());
  for(const t of ['call the bank','buy milk','water the plants'])await tap('complete: '+t);await sleep(3500);shot2('02-ticked');say('ticked',marks(),texts());
  await setTime(D,'18:10');await page(P);shot2('02b-evening');await tap('complete: read to kids');await sleep(3500);shot2('03-all-done');say('all done',marks(),texts());
  await tap('undo: read to kids');await sleep(3000);say('undone',texts());await tap('complete: read to kids');await sleep(3500);say('done again',texts());
  await launch();await sleep(4000);saved();
await page(P);shot2('04-saved');say('saved',marks(),texts());
  adb('shell cmd uimode night yes');await sleep(3000);await page(P);await sleep(1500);shot2('05-dark');adb('shell cmd uimode night no');await sleep(2500);
  // The app is not running: the marks are the phone's own.
  adb(`shell kill ${pid()}`);await sleep(1500);await page(P);await tap('undo: buy milk');await sleep(3000);shot2('06-dead-undo');say('dead undo',texts());await tap('complete: buy milk');await sleep(3500);shot2('07-dead-done');say('dead done',marks(),texts());
  const row=async(t,n)=>{const ok=await tap(t);await sleep(6000);say('opened',t,ok,front2());shot2(n);adb('shell input keyevent BACK');await sleep(1000);};
  await row('call the bank','08-open');
  a=await attach(db);
  // Free.
  const keep=db.tasks.slice();db.tasks=[keep[5]];await launch();await a.page.reload();await sleep(9000);await page(P);shot2('09-free');say('free',texts());
  db.tasks=[];const h=db.habits;db.habits=[];await launch();await a.page.reload();await sleep(9000);await page(P);shot2('10-nothing');say('nothing',texts());await page('time:TIME:364:120/day:DAY:300:230');shot2('11-small');
  adb('shell cmd uimode night yes');await sleep(2500);await page(P);await sleep(1500);shot2('12-nothing-dark');adb('shell cmd uimode night no');await sleep(2000);
  // Many.
  db.habits=h;db.tasks=Array.from({length:45},(_,i)=>T(i%3?work:home,'task number '+(i+1),{...on,...(i%4?{}:{due_time:'09:00'}),...(i%5?{}:{completed_on:[D]})}));await launch();await a.page.reload();await sleep(9000);await page(P);shot2('13-many');say('many',texts());
  for(let i=0;i<8;i++)adb('shell input swipe 500 1900 500 900 200');await sleep(1500);shot2('14-many-end');say('end',texts());
  db.tasks=keep;
  // Walking.
  adb(`shell am start -W -n ${PKG}/.WidgetHost --ez ask true --es page ''`);await sleep(3000);shot2('19-ask');await allow();say('asked',front2(),adb(`shell dumpsys package ${PKG}`).split('\n').filter(l=>/_STEPS: granted/.test(l)).map(l=>l.trim().slice(26,60)).join(' / '));
  await launch();await a.page.reload();await sleep(8000);
  for(let i=0;i<4;i++){await page(WK);await sleep(2500);let x=tree();if(/which habit/.test(x)){if(!i)shot2('20-which');await tap('walk');await sleep(4000);x=tree();say('after the choice',front2(),texts().slice(0,300));shot2('21-permission-'+i);if(!/of 10,000|choose a habit/.test(x)){
     await allow();
     await sleep(2000);say('then',front2(),texts().slice(0,200));shot2('22-answered-'+i);if(!/WidgetHost/.test(front2()||'')){adb('shell input keyevent BACK');await sleep(1500);}}}}
  say('background',adb(`shell dumpsys package ${PKG}`).split('\n').filter(l=>/IN_BACKGROUND/.test(l)).map(l=>l.trim()).join(' / '));
  await page(WK);await page('walk3:HABIT:170:190');await sleep(1500);if(/which habit/.test(tree())){await tap('walk');await sleep(2500);}
  await page(WK);shot2('23-walk-zero');say('zero',texts());
  const walkAlarm=()=>{const l=adb('shell dumpsys alarm').split('\n').filter(l=>/WIDGET_WALK/.test(l));return l.length;};say('walk alarm',walkAlarm());
  adb(`shell am start -W -n ${PKG}/.WidgetHost --es steps 6342 --es page "'${WK}'"`);await sleep(3000);
  adb('shell input keyevent HOME');await sleep(1000);say('kill',adb(`shell kill ${pid()}`));await sleep(1500);
  const wake=async()=>{adb(`shell am broadcast -n ${PKG}/.TodolnikWidgetsReceiver -a com.todolnik.app.WIDGET_WALK`);await sleep(7000);};
  await wake();say('counted',prefs('walked'));await page(WK);await sleep(1500);shot2('24-walked');say('walked',texts());
  adb(`shell am start -W -n ${PKG}/.WidgetHost --es steps 4000 --es page "'${WK}'"`);await sleep(3000);await wake();await page(WK);await sleep(1500);shot2('25-goal');say('goal',prefs('walked'),texts());
  adb('shell cmd uimode night yes');await sleep(2500);await page(WK);await sleep(1500);shot2('26-walk-dark');adb('shell cmd uimode night no');await sleep(2000);
  await page('walk:WALK:364:120/walk2:WALK:250:250');shot2('27-walk-sizes');
  await page(P);shot2('28-day-after-walk');
  // The alarm by itself: the clock is put ahead, and nothing else is told.
  await setTime(D,'18:50');await sleep(9000);say('by the alarm',adb('logcat -d -s TodolnikWidgets WidgetHost').split('\n').slice(-6).join(' / '));
  await launch();a=await attach(db);await sleep(9000);say('page',JSON.stringify(db.habits[1].current_progress));
  fs.writeFileSync('shots/more/logcat.txt',adb('logcat -d').split('\n').filter(x=>/ToDolnik|TodolnikWid|WidgetHost|HealthConnect|WidgetTap|forgetTask|MARK/i.test(x)&&!/NullBinder|methodName: write/.test(x)).slice(-900).map(x=>x.slice(0,300)).join('\n'));
  const errs=adb('logcat -d').split('\n').filter(x=>/FATAL|E AndroidRuntime|[EW] TodolnikWidgets|AppWidgetHostView|RemoteViews.*(rror|xcept)|WidgetHost *:|ANR in|Background activity|BAL_BLOCK/.test(x)).map(x=>x.slice(0,400)).slice(0,60).join('\n');say('errors',errs||'none');
  process.exit(0);
})().catch(e=>{say('FAIL',e.stack);shot('fail');say(adb('logcat -d -t 400 *:E').slice(-4000));process.exit(1);});
