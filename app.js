'use strict';
// 見るだけのアプリ。注文・取引所の鍵は扱わない。外と話すのは、日報の置き場（RAW）と、同じ場所の data.json と、取引所の公開の値段だけ。
const RAW='https://raw.githubusercontent.com/banjooo1717/aal-report/data/data.json'; // 同じ物が index.html の CSP と sw.js にもある
const $=document.getElementById('app'),NS='http://www.w3.org/2000/svg';
const el=(t,c,...k)=>{const e=document.createElement(t);if(c)e.className=c;for(const x of k.flat())if(x!=null)e.append(x);return e};
const svg=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};
const n=v=>Math.round(v).toLocaleString('ja-JP'),pm=v=>{const r=Math.round(v);return(r>0?'+':r<0?'−':'')+n(Math.abs(r))},yen=(v,s)=>[s?pm(v):n(v),el('small','','円')];
const hm=t=>new Date(t).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});
let D=null,LIVE={},ERR='',LOCK=null,OLD='',SHOWN='';

// ---- 合言葉（鍵は取り出せない形で、この端末の中だけに置く）
const db=()=>new Promise((ok,ng)=>{const r=indexedDB.open('report',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const kv=async(m,...a)=>{const d=await db();return new Promise((ok,ng)=>{const r=d.transaction('k',m==='get'?'readonly':'readwrite').objectStore('k')[m](...a);r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)})};
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const derive=async(p,s)=>crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:s,iterations:600000},await crypto.subtle.importKey('raw',new TextEncoder().encode(p.trim().normalize('NFKC')),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['decrypt']);
const open=async(e,k)=>check(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(e.iv),additionalData:new TextEncoder().encode('report-v1')},k,b64(e.data)))));

// ---- 中身の確かめ。形が 1 つでも違えば、数字を出さずに「読めません」にする
class Bad extends Error{}
const need=(x,w)=>{if(!x)throw new Bad(w)};
const num=(x,lo=-1e9,hi=1e9)=>typeof x==='number'&&x>=lo&&x<=hi,str=(x,m=400)=>typeof x==='string'&&x.length>0&&x.length<=m;
const at=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(x)?Date.parse(x):NaN,day0=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)?Date.parse(x+'T00:00:00Z'):NaN;
const list=(x,m,f)=>Array.isArray(x)&&x.length<=m&&x.every(f);
function check(d){
  need(d&&typeof d==='object'&&d.v===1,'日報の形の版が違います。');need(['wait','ok','warn','stop'].includes(d.state),'日報の状態が分かりません。');
  if(d.state==='wait'){need(str(d.title)&&str(d.lead)&&str(d.note),'日報に足りない所があります。');return d}
  need(at(d.generated)>0,'日報を作った時刻が読めません。');need(d.version==null||str(d.version),'日報の版が読めません。');
  if(d.state==='stop'){need(str(d.title)&&str(d.lead)&&(d.checked===null||at(d.checked)>0)&&list(d.rows,50,r=>Array.isArray(r)&&r.length===3&&r.every(x=>str(x)))&&num(d.more,0),'日報に足りない所があります。');return d}
  const c=at(d.checked),u=at(d.due),l=at(d.until);
  need(c<=at(d.generated)&&u>c&&l>=u&&l-c<=36*36e5,'日報の時刻が合いません。');
  need(d.state==='ok'||(str(d.title)&&str(d.lead)),'日報に足りない所があります。');need(day0(d.bar)+864e5<=c+3e5,'日報の値段の日付が合いません。');
  need(num(d.total,0)&&num(d.put,1)&&num(d.cash,0)&&num(d.realized)&&Number.isInteger(d.missed)&&num(d.missed,0),'日報の金額が読めません。');need(list(d.notes,20,x=>str(x)),'日報の知らせが読めません。');
  need(list(d.coins,2,k=>k&&typeof k.hold==='boolean'&&num(k.qty,0)&&k.hold===k.qty>0&&num(k.close,1e-9)&&num(k.line,1e-9)&&str(k.label)&&str(k.lineName)&&str(k.why)&&str(k.next)&&(k.wait===null||str(k.wait)))&&d.coins.map(k=>k.id).join()==='BTC,ETH','日報の銘柄が読めません。');
  need(Math.abs(d.cash+d.coins.reduce((s,k)=>s+k.qty*k.close,0)-d.total)<=2,'全部のお金と、内わけの合計が合いません。');
  const s=d.series,N=s&&Array.isArray(s.mine)?s.mine.length:0;
  need(N>0&&list(s.mine,5000,x=>num(x,0))&&list(s.hold,5000,x=>num(x,0))&&s.hold.length===N&&list(s.rested,5000,x=>day0(x)>0)&&s.rested.length===d.missed,'日報のグラフが読めません。');
  need(day0(s.from)+(N-1)*864e5===day0(d.bar)&&(d.state==='warn'||Math.abs(s.mine[N-1]-d.total)<=2),'日報のグラフと、今の額が合いません。');return d;
}
// 前に見た日報より古い物・始まる前の物に戻っていないか（見本は数えない）
function fresh(d){
  OLD='';if(d.sample)return d;let seen=null,when=0;try{seen=localStorage.getItem('g');when=Number(localStorage.getItem('gt'))}catch{}
  if(d.state==='wait'){need(!seen,'始まる前の日報に戻っています。');return d}
  // 置き場は、配る所によって数分古い事がある。新しい物を見てから 10 分は、前の物が来ても騒がない
  if(seen&&at(d.generated)<at(seen)){if(Date.now()-when>6e5)OLD='前に見た物より古い日報です。'}
  else if(d.generated!==seen)try{localStorage.setItem('g',d.generated);localStorage.setItem('gt',Date.now())}catch{}
  return d;
}
const fail=e=>({state:'bad',lead:e instanceof Bad?e.message:'日報の中身が壊れています。'});
// 見出しを、今の時計で決める。全部よい時だけ good
function status(d){
  const t=Date.now(),c=hm(d.checked);
  if(t<at(d.generated)-3e5)return{title:'時計が合いません',sub:'日報の時刻が、この iPhone の時計より先です。'};
  if(OLD)return{title:'古い日報です',sub:`${OLD}${c} の物です。`};
  if(t>at(d.until))return{title:'記録が止まっています',sub:`${c} から新しい記録がありません。`};
  if(d.state==='warn')return{title:d.title,sub:d.lead};
  if(t>at(d.due))return{title:'次の更新を待っています',sub:`${c} までは予定どおりでした。数時間遅れることがあります。`,calm:true};
  return{title:'予定どおり',sub:`${c} に確かめました。`,good:true,calm:true};
}
let LOADING=0;
async function load(){
  const me=++LOADING;let d=null,lock=null,err='',j;
  try{let r=await fetch(RAW,{cache:'no-store',credentials:'omit'});
    if(r.status===404)r=await fetch('data.json',{cache:'no-store'}); // 置き場がまだ無い（始まる前）。ほかの誤りの時は、始まる前に戻さない
    if(!r.ok)throw 0;j=await r.json();if(r.headers.get('x-old'))err='新しい日報を取れないので、前に取った物を出しています。'}catch{j=null}
  if(me!==LOADING)return; // 後から始めた読み込みを優先する
  if(!j){ERR='日報を取れませんでした。電波のある所で、もう一度開いてください。';draw();return}
  try{
    if(j.plain){d=check(j.plain);need(d.state==='wait'||d.sample===true,'日報が、暗号になっていません。')}
    else{need(j.v===1&&str(j.salt,99)&&str(j.iv,99)&&str(j.data,4e6),'日報の入れ物が読めません。');
      const k=await kv('get',j.salt).catch(()=>null);if(k)try{d=await open(j,k)}catch(e){if(e instanceof Bad)throw e;lock=j}else lock=j}
    if(d)d=fresh(d);
  }catch(e){d=fail(e);lock=null}
  if(me!==LOADING)return;
  ERR=err;if(lock&&LOCK&&lock.data===LOCK.data&&document.querySelector('.lock'))return; // 合言葉を入れている途中の欄を消さない
  D=d;LOCK=lock;draw();
}
async function price(){
  await Promise.all(['BTC','ETH'].map(async c=>{try{
    const r=await fetch(`https://public.bitbank.cc/${c.toLowerCase()}_jpy/ticker`,{cache:'no-store',credentials:'omit'}),j=await r.json(),p=Number(j.data.last),t=Number(j.data.timestamp);
    if(!r.ok||j.success!==1||!(p>0)||!Number.isFinite(p)||Math.abs(Date.now()-t)>6e5)throw 0;LIVE[c]={p,t}}catch{LIVE[c]=null}}));
  live();
}
// ---- 値段だけを書き直す（30 秒ごと）
const gap=(k,p)=>(p/k.line-1)*100*(k.hold?1:-1),gtext=a=>a>=0?a.toFixed(1)+'%':'越えた',gwidth=a=>Math.max(0,Math.min(100,a*10))+'%';
function live(){
  for(const c in LIVE)if(LIVE[c]&&Math.abs(Date.now()-LIVE[c].t)>6e5)LIVE[c]=null; // 10 分より古い値段は出さない
  for(const c of['BTC','ETH']){const L=LIVE[c];document.querySelectorAll(`[data-p="${c}"]`).forEach(e=>e.replaceChildren(...(L?yen(L.p):['取れません'])));
    const k=D&&D.coins&&D.coins.find(x=>x.id===c);if(k){const a=gap(k,L?L.p:k.close);
      document.querySelectorAll(`[data-g="${c}"]`).forEach(e=>{e.textContent=gtext(a);e.className=a<0?'w':''});document.querySelectorAll(`[data-b="${c}"]`).forEach(e=>e.style.width=gwidth(a))}}
  const ts=Object.values(LIVE).filter(Boolean).map(x=>x.t),t=ts.length?Math.min(...ts):0;document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t?`${hm(t)} の値段`:'今の値段を取れません');
  if(D&&D.coins){const on=status(D).calm&&D.coins.every(k=>!k.qty||LIVE[k.id]),v=on?D.cash+D.coins.reduce((s,k)=>s+(k.qty?k.qty*LIVE[k.id].p:0),0):D.total;
    document.querySelectorAll('[data-lb]').forEach(e=>e.textContent=on?'全部のお金（今の値段で）':`全部のお金（${md(D.bar)} の終値で）`);
    document.querySelectorAll('[data-total]').forEach(e=>e.replaceChildren(...yen(v)));document.querySelectorAll('[data-diff]').forEach(e=>e.replaceChildren(el('b','',pm(v-D.put)),'円'))}
}
const md=x=>{const d=new Date(day0(x));return `${d.getUTCMonth()+1}/${d.getUTCDate()}`};
const rows=x=>el('dl','rows',x.map(([a,b])=>el('div','',el('dt','',a),el('dd','',b))));
const P=(id)=>{const e=el('span');e.dataset.p=id;e.append('…');return e};
function cell(k){const g=gap(k,k.close),e=el('em',g<0?'w':'',gtext(g)),i=el('i');e.dataset.g=i.dataset.b=k.id;i.style.width=gwidth(g);
  const now=el('span','now',P(k.id));return el('div','cell '+(k.hold?'on':'off'),el('span','nm',k.id),el('b','st',k.label),now,k.wait?el('span','gp',k.wait):[el('span','gp',k.hold?'売る線まで':'買う線まで',e),el('span','bar',i)])}
function chart(s){const W=1000,H=360,all=[...s.mine,...s.hold],a=Math.min(...all),b=Math.max(...all),q=Math.max(1e4,(b-a)*.08),lo=a-q,hi=b+q,N=s.mine.length,Y=v=>(hi-v)/(hi-lo)*H,X=i=>N<2?0:i*W/(N-1);
  const st=[1e4,2e4,5e4,1e5,2e5,5e5,1e6].find(z=>(hi-lo)/z<=4)||2e6,v=svg('svg',{viewBox:`0 0 ${W} ${H}`,preserveAspectRatio:'none','aria-hidden':'true'}),ax=el('div','ax');
  for(let y=Math.ceil(lo/st)*st;y<=hi;y+=st){v.append(svg('path',{class:'g',d:`M0 ${Y(y)}H${W}`}));const t=el('span','',`${y/1e4}万`);t.style.top=Y(y)/H*100+'%';ax.append(t)}
  const L=z=>'M'+z.map((u,i)=>`${X(i).toFixed(1)} ${Y(u).toFixed(1)}`).join('L');v.append(svg('path',{class:'hl',d:L(s.hold)}),svg('path',{class:'ml',d:L(s.mine)}));
  const dot=(c,u)=>{const d=el('i',c);d.style.top=Y(u)/H*100+'%';return d},cr=el('div','cross');cr.hidden=true;const p=el('div','plot',ax,v,dot('end h',s.hold[N-1]),dot('end',s.mine[N-1]),cr),tip=el('p','tip','グラフに触れると、その日の額が出ます。');
  const iso=i=>new Date(day0(s.from)+i*864e5).toISOString().slice(0,10),day=i=>md(iso(i));if(N<2)tip.textContent='まだ 1 日分です。線は、次の日から出ます。';
  const m=e=>{const r=p.getBoundingClientRect(),i=Math.max(0,Math.min(N-1,Math.round((e.clientX-r.left)/r.width*(N-1))));cr.hidden=false;cr.style.left=X(i)/W*100+'%';tip.textContent=`${day(i)}　ツール ${n(s.mine[i])}　持つだけ ${n(s.hold[i])}${s.rested.includes(iso(i))?'　休んだ日':''}`};p.addEventListener('pointermove',m);p.addEventListener('pointerdown',m);
  return [p,el('p','rng',N>1?el('span','',day(0)):el('span'),el('span','',day(N-1))),tip]}
const hero=(t,sub,...r)=>el('header','hero',el('div','in',el('div','',el('h1','',t),el('p','sub',sub)),...r));
const stamp=()=>{const e=el('span');e.dataset.t='';return e};
function foot(){return el('footer','',D&&D.sample?el('p','','見本です。値段だけが本物で、ほかの数字は架空です。'):null,D&&D.version?el('p','',`動いた版 ${D.version}`):null)}
function draw(){
  try{paint()}catch{D=fail(null);LOCK=null;paint()}
}
function paint(){
  SHOWN=D&&D.coins?status(D).title:'';
  document.body.className='';
  const o=[el('p','strip',(D&&D.sample?'見本です。数字は架空です。':'')+'紙の運用です。実際のお金は動いていません。')];
  if(ERR)o.push(el('p','err',ERR));
  if(LOCK){const f=el('form','lock',el('label','','合言葉')),i=el('input');i.type='password';i.autocomplete='current-password';i.setAttribute('aria-label','合言葉');const b=el('button','','開く'),m=el('p','msg','この iPhone で 1 回だけ入れます。');f.append(i,b,m);
    f.addEventListener('submit',async e=>{e.preventDefault();b.disabled=true;m.textContent='確かめています…';const j=LOCK;try{const k=await derive(i.value,b64(j.salt));let d;try{d=fresh(await open(j,k))}catch(x){if(!(x instanceof Bad))throw x;d=fail(x)}await kv('put',k,j.salt).catch(()=>{});D=d;LOCK=null;draw();load()}catch{m.textContent='合言葉が違うか、日報が壊れています。';b.disabled=false}});
    o.push(hero('日報','中身を見るには、合言葉が要ります。'),el('main','in',f))}
  else if(D&&D.state==='wait'){o.push(hero(D.title,D.lead),el('main','in',el('nav','cells',['BTC','ETH'].map(c=>el('div','cell off',el('span','nm',c),el('b','st','今の値段'),el('span','now',P(c))))),el('p','tip',stamp()),el('section','det',el('h2','','始まると出る物'),el('p','nxt',D.note))))}
  else if(D&&D.state==='bad'){document.body.className='bad';o.push(hero('日報が読めません',D.lead),el('main','in',el('section','det',el('h2','','Claude に見せてください'),el('p','nxt','急がなくて大丈夫。紙の運用なので、お金は減りません。'))))}
  else if(D&&D.state==='stop'){document.body.className='bad';const t=el('table','',el('thead','',el('tr','',el('th'),el('th','','記録'),el('th','','計算し直し'))),el('tbody','',D.rows.map(r=>el('tr','',el('th','',r[0]),el('td','',r[1]),el('td','',r[2])))));
    o.push(hero(D.title,OLD?`${OLD}${D.lead}`:D.lead),el('main','in',el('section','det',el('h2','','Claude に見せてください'),el('p','nxt','急がなくて大丈夫。紙の運用なので、お金は減りません。')),D.rows.length?el('section','det',el('h2','','合わない所'),t,D.more?el('p','nxt',`ほかに ${n(D.more)} 件あります。`):null):null,el('section','det',rows([['最後に正常に動いた時刻',D.checked?hm(D.checked):'わかりません'],['このページを作った時刻',hm(D.generated)]]))))}
  else if(D&&D.coins){const S=status(D),big=el('p','big',yen(D.total)),df=el('span','d',el('b','',pm(D.total-D.put)),'円');big.dataset.total='';df.dataset.diff='';const h=D.series.mine.at(-1)-D.series.hold.at(-1);if(!S.calm)document.body.className='bad';
    const lb=el('p','lb','全部のお金');lb.dataset.lb='';
    o.push(hero(S.title,S.sub,el('div','tot',lb,big,el('p','df',df,el('span','','入れた額 '+n(D.put/1e4)+' 万円')))),
    el('main','in',el('nav','cells',D.coins.map(cell)),el('p','tip',stamp()),D.notes.length?el('section','det',el('h2','','知らせ'),D.notes.map(x=>el('p','nxt',x))):null,el('section','vs',el('h2','','買って持つだけより',el('b','',yen(h,1))),el('p','key',el('span','k1','このツール',el('em','',n(D.series.mine.at(-1)))),el('span','k2','買って持つだけ',el('em','',n(D.series.hold.at(-1))))),chart(D.series)),
    el('div','dets',D.coins.map(k=>el('section','det '+(k.hold?'on':'off'),el('h2','',el('i','',k.id),k.label),el('p','why',k.why),el('p','nxt',k.next),rows([['今の値段',P(k.id)],[`${md(D.bar)} の終値`,yen(k.close)],[k.lineName,yen(k.line)],['持ち高',k.qty?[String(k.qty),el('small','',k.id)]:'なし']])))),
    el('section','det money',el('h2','','お金の内わけ'),rows([['現金',yen(D.cash)],['確定した損益（手数料の後）',yen(D.realized,1)],['休んだ日',D.missed?D.missed+' 日':'なし']]),el('p','tax','売り買いを決めるのは、1 日 1 回、朝 9 時に決まる終値だけです。今の値段が線を越えても、その場では動きません。税の計算には使えません。'))))}
  o.push(foot());$.replaceChildren(...o);live();
}
draw();load();price();setInterval(()=>{if(D&&D.coins&&status(D).title!==SHOWN)draw();if(!document.hidden)price()},3e4);document.addEventListener('visibilitychange',()=>{if(!document.hidden){load();price()}});
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
