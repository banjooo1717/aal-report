'use strict';
// 見るだけのアプリ。注文・取引所の鍵は扱わない。外と話すのは、同じ場所の data.json と、取引所の公開の値段だけ。
const $=document.getElementById('app'),NS='http://www.w3.org/2000/svg';
const el=(t,c,...k)=>{const e=document.createElement(t);if(c)e.className=c;for(const x of k.flat())if(x!=null)e.append(x);return e};
const svg=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};
const n=v=>Math.round(v).toLocaleString('ja-JP'),pm=v=>(v>=0?'+':'−')+n(Math.abs(v)),yen=(v,s)=>[s?pm(v):n(v),el('small','','円')];
const hm=t=>new Date(t).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});
const COLORS=['水色','朱色','うす紫','ミント'];
let D=null,LIVE={},ERR='',LOCK=null;

// ---- 合言葉（鍵は取り出せない形で、この端末の中だけに置く）
const db=()=>new Promise((ok,ng)=>{const r=indexedDB.open('report',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const kv=async(m,...a)=>{const d=await db();return new Promise((ok,ng)=>{const r=d.transaction('k',m==='get'?'readonly':'readwrite').objectStore('k')[m](...a);r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)})};
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const derive=async(p,s)=>crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:s,iterations:600000},await crypto.subtle.importKey('raw',new TextEncoder().encode(p.trim().normalize('NFKC')),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['decrypt']);
const open=async(e,k)=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(e.iv),additionalData:new TextEncoder().encode('report-v1')},k,b64(e.data))));

async function load(){
  try{
    const r=await fetch('data.json',{cache:'no-store'});if(!r.ok)throw 0;const j=await r.json();ERR='';
    if(j.plain){D=j.plain;LOCK=null}
    else{const k=await kv('get',j.salt).catch(()=>null);if(k){try{D=await open(j,k);LOCK=null}catch{D=null;LOCK=j}}else{D=null;LOCK=j}}
  }catch{ERR='日報を取れませんでした。電波のある所で、もう一度開いてください。'}
  draw();
}
async function price(){
  await Promise.all(['BTC','ETH'].map(async c=>{try{
    const r=await fetch(`https://public.bitbank.cc/${c.toLowerCase()}_jpy/ticker`,{cache:'no-store',credentials:'omit'}),j=await r.json(),p=Number(j.data.last),t=Number(j.data.timestamp);
    if(!r.ok||j.success!==1||!(p>0)||!Number.isFinite(p)||Math.abs(Date.now()-t)>6e5)throw 0;LIVE[c]={p,t}}catch{LIVE[c]=null}}));
  live();
}
// ---- 値段だけを書き直す（30 秒ごと）
function live(){
  for(const c of['BTC','ETH']){const L=LIVE[c];document.querySelectorAll(`[data-p="${c}"]`).forEach(e=>e.replaceChildren(...(L?yen(L.p):['取れません'])));
    const k=D&&D.coins&&D.coins.find(x=>x.id===c);if(k&&k.line&&L){const g=(L.p/k.line-1)*100,a=k.hold?g:-g;
      document.querySelectorAll(`[data-g="${c}"]`).forEach(e=>e.textContent=a>=0?a.toFixed(1)+'%':'越えた');document.querySelectorAll(`[data-b="${c}"]`).forEach(e=>e.style.width=Math.max(0,Math.min(100,a*10))+'%')}}
  const t=Math.max(...Object.values(LIVE).map(x=>x?x.t:0));document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t?`${hm(t)} の値段`:'今の値段を取れません');
  if(D&&D.state==='ok'&&D.coins.every(k=>!k.qty||LIVE[k.id])){const v=D.cash+D.coins.reduce((s,k)=>s+(k.qty?k.qty*LIVE[k.id].p:0),0);
    document.querySelectorAll('[data-total]').forEach(e=>e.replaceChildren(...yen(v)));document.querySelectorAll('[data-diff]').forEach(e=>e.replaceChildren(el('b','',pm(v-D.put)),'円'))}
}
const rows=x=>el('dl','rows',x.map(([a,b])=>el('div','',el('dt','',a),el('dd','',b))));
const P=(id)=>{const e=el('span');e.dataset.p=id;e.append('…');return e};
function cell(k){const g=k.line?(k.close/k.line-1)*100*(k.hold?1:-1):null,e=el('em','',g==null?'':g.toFixed(1)+'%'),i=el('i');e.dataset.g=i.dataset.b=k.id;if(g!=null)i.style.width=Math.max(0,Math.min(100,g*10))+'%';
  const now=el('span','now',P(k.id));return el('div','cell '+(k.hold?'on':'off'),el('span','nm',k.id),el('b','st',k.label),now,g==null?null:[el('span','gp',k.hold?'売る線まで':'買う線まで',e),el('span','bar',i)])}
function chart(s){const W=1000,H=360,all=[...s.mine,...s.hold],a=Math.min(...all),b=Math.max(...all),q=Math.max(1e4,(b-a)*.08),lo=a-q,hi=b+q,N=s.mine.length,Y=v=>(hi-v)/(hi-lo)*H,X=i=>N<2?0:i*W/(N-1);
  const st=[1e4,2e4,5e4,1e5,2e5,5e5,1e6].find(z=>(hi-lo)/z<=4)||2e6,v=svg('svg',{viewBox:`0 0 ${W} ${H}`,preserveAspectRatio:'none','aria-hidden':'true'}),ax=el('div','ax');
  for(let y=Math.ceil(lo/st)*st;y<=hi;y+=st){v.append(svg('path',{class:'g',d:`M0 ${Y(y)}H${W}`}));const t=el('span','',`${y/1e4}万`);t.style.top=Y(y)/H*100+'%';ax.append(t)}
  const L=z=>'M'+z.map((u,i)=>`${X(i).toFixed(1)} ${Y(u).toFixed(1)}`).join('L');v.append(svg('path',{class:'hl',d:L(s.hold)}),svg('path',{class:'ml',d:L(s.mine)}));
  const dot=(c,u)=>{const d=el('i',c);d.style.top=Y(u)/H*100+'%';return d},cr=el('div','cross');cr.hidden=true;const p=el('div','plot',ax,v,dot('end h',s.hold[N-1]),dot('end',s.mine[N-1]),cr),tip=el('p','tip','グラフに触れると、その日の額が出ます。');
  const day=i=>{const d=new Date(Date.parse(s.from+'T00:00:00Z')+i*864e5);return `${d.getUTCMonth()+1}/${d.getUTCDate()}`};
  const m=e=>{const r=p.getBoundingClientRect(),i=Math.max(0,Math.min(N-1,Math.round((e.clientX-r.left)/r.width*(N-1))));cr.hidden=false;cr.style.left=X(i)/W*100+'%';tip.textContent=`${day(i)}　ツール ${n(s.mine[i])}　持つだけ ${n(s.hold[i])}`};p.addEventListener('pointermove',m);p.addEventListener('pointerdown',m);
  return [p,el('p','rng',el('span','',day(0)),el('span','',day(N-1))),tip]}
const hero=(t,sub,...r)=>el('header','hero',el('div','in',el('div','',el('h1','',t),el('p','sub',sub)),...r));
const stamp=()=>{const e=el('span');e.dataset.t='';return e};
function foot(){const i=Number(localStorage.getItem('c')??3);return el('footer','',el('p','','配色を試す'),el('div','pick',COLORS.map((c,k)=>{const b=el('button',k===i?'sel':'',c);b.type='button';b.addEventListener('click',()=>{localStorage.setItem('c',k);draw()});return b})),D&&D.sample?el('p','','見本です。値段だけが本物で、ほかの数字は架空です。'):null,D&&D.version?el('p','',`動いた版 ${D.version}`):null)}
function draw(){
  document.documentElement.className='c'+(Number(localStorage.getItem('c')??3)+1);document.body.className='';
  const o=[el('p','strip','紙の運用です。実際のお金は動いていません。')];
  if(ERR)o.push(el('p','err',ERR));
  if(LOCK){const f=el('form','lock',el('label','','合言葉')),i=el('input');i.type='password';i.autocomplete='current-password';i.setAttribute('aria-label','合言葉');const b=el('button','','開く'),m=el('p','msg','この iPhone で 1 回だけ入れます。');f.append(i,b,m);
    f.addEventListener('submit',async e=>{e.preventDefault();b.disabled=true;m.textContent='確かめています…';const j=LOCK;try{const k=await derive(i.value,b64(j.salt));D=await open(j,k);await kv('put',k,j.salt).catch(()=>{});LOCK=null;draw()}catch{m.textContent='合言葉が違います。';b.disabled=false}});
    o.push(hero('日報','中身を見るには、合言葉が要ります。'),el('main','in',f))}
  else if(D&&D.state==='wait'){o.push(hero(D.title,D.lead),el('main','in',el('nav','cells',['BTC','ETH'].map(c=>el('div','cell off',el('span','nm',c),el('b','st','今の値段'),el('span','now',P(c))))),el('p','tip',stamp()),el('section','det',el('h2','','始まると出る物'),el('p','nxt',D.note))))}
  else if(D&&D.state==='stop'){document.body.className='bad';const t=el('table','',el('thead','',el('tr','',el('th'),el('th','','記録'),el('th','','計算し直し'))),el('tbody','',D.rows.map(r=>el('tr','',el('th','',r[0]),el('td','',n(r[1])),el('td','',n(r[2]))))));
    o.push(hero('止めてあります',D.lead),el('main','in',el('section','det',el('h2','','Claude に見せてください'),el('p','nxt','急がなくて大丈夫。紙の運用なので、お金は減りません。')),D.rows.length?el('section','det',el('h2','','合わない所'),t):null,el('section','det',rows([['最後に正常に動いた時刻',hm(D.checked)],['このページを作った時刻',hm(D.generated)]]))))}
  else if(D&&D.state==='ok'){const late=Date.now()-Date.parse(D.checked)>30*36e5,big=el('p','big',yen(D.total)),df=el('span','d',el('b','',pm(D.total-D.put)),'円');big.dataset.total='';df.dataset.diff='';const h=D.series.mine.at(-1)-D.series.hold.at(-1);if(late)document.body.className='bad';
    o.push(hero(late?'記録が止まっています':'予定どおり',late?`${hm(D.checked)} から新しい記録がありません。`:`${hm(D.checked)} に確かめました。`,el('div','tot',el('p','lb','全部のお金（今の値段で）'),big,el('p','df',df,el('span','','入れた額 '+n(D.put/1e4)+' 万円')))),
    el('main','in',el('nav','cells',D.coins.map(cell)),el('p','tip',stamp()),el('section','vs',el('h2','','買って持つだけより',el('b','',yen(h,1))),el('p','key',el('span','k1','このツール',el('em','',n(D.series.mine.at(-1)))),el('span','k2','買って持つだけ',el('em','',n(D.series.hold.at(-1))))),chart(D.series)),
    el('div','dets',D.coins.map(k=>el('section','det '+(k.hold?'on':'off'),el('h2','',el('i','',k.id),k.label),el('p','why',k.why),el('p','nxt',k.next),rows([['今の値段',P(k.id)],['昨日の終値',yen(k.close)],[k.lineName,yen(k.line)],['持ち高',k.qty?[String(k.qty),el('small','',k.id)]:'なし']])))),
    el('section','det money',el('h2','','お金の内わけ'),rows([['現金',yen(D.cash)],['確定した損益（手数料の後）',yen(D.realized,1)],['休んだ日',D.missed?D.missed+' 日':'なし']]),el('p','tax','売り買いを決めるのは、1 日 1 回、朝 9 時に決まる終値だけです。今の値段が線を越えても、その場では動きません。税の計算には使えません。'))))}
  o.push(foot());$.replaceChildren(...o);live();
}
draw();load();price();setInterval(()=>{if(!document.hidden)price()},3e4);document.addEventListener('visibilitychange',()=>{if(!document.hidden){load();price()}});
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
