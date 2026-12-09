/*! HydroChat 1.0.22 · chat widget and support desk for Invision Community 4 */
(function(){
'use strict';
/* The support page (/live-support/) has its own root: the chat is laid out on the page and the bubble is not shown */
var pageHost=document.getElementById('hydrochat-page');
var host=pageHost||document.getElementById('hydrochat-root');
if(!host||host.getAttribute('data-hc-ready')||!host.attachShadow||!window.fetch)return;
host.setAttribute('data-hc-ready','1');
if(pageHost){
  const bubble=document.getElementById('hydrochat-root');
  if(bubble){['base','csrf','login','v','home'].forEach(k=>{if(!pageHost.dataset[k]&&bubble.dataset[k])pageHost.dataset[k]=bubble.dataset[k];});bubble.remove();}
}

const BUILD=10022;
const PAGE=host.dataset.mode==='page';
const MODE=host.dataset.mode==='desk'?'desk':'widget';
const BASE=host.dataset.base||'/applications/hydrochat/interface/';
const API=BASE+'api.php';
const VER=host.dataset.v||'1';
const LOGO=BASE+'static/logo.png';
const LOGIN=host.dataset.login||'/login/';
const HOME=host.dataset.home||'/';
let CSRF=host.dataset.csrf||'';
if(!CSRF){try{CSRF=(window.ips&&ips.getSetting&&ips.getSetting('csrfKey'))||'';}catch(_){}}

const shadow=host.attachShadow({mode:'open'});
shadow.innerHTML=`<link rel="stylesheet" href="${BASE}static/hydrochat.css?v=${VER}"><div class="hc ${MODE==='desk'?'desk-mode':'widget-mode'}${PAGE?' page-mode':''}" style="visibility:hidden"></div>`;
const ROOT=shadow.querySelector('.hc');
const reveal=()=>{ROOT.style.visibility='';};
shadow.querySelector('link').addEventListener('load',reveal);
shadow.querySelector('link').addEventListener('error',reveal);
setTimeout(reveal,3000);

/* ---------- helpers ---------- */
const $=(s,r)=>(r||ROOT).querySelector(s);
const $$=(s,r)=>Array.from((r||ROOT).querySelectorAll(s));
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MIN=60000;
const nowSec=()=>Date.now()/1000-(S.skew||0);
const fmt=s=>new Date(s*1000).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
/* Day and month names follow the English interface; clock times follow the visitor's own settings */
const DLOC='en-GB';
const fmtDate=s=>new Date(s*1000).toLocaleDateString(DLOC,{day:'numeric',month:'short',year:'numeric'});
function ago(s){const m=Math.floor((nowSec()-s)/60);if(m<1)return'now';if(m<60)return m+'m';const h=Math.floor(m/60);if(h<24)return h+'h';const d=Math.floor(h/24);return d<30?d+'d':fmtDate(s);}
const dayKey=s=>new Date(s*1000).toDateString();
function dayLabel(s){const d=new Date(s*1000),n=new Date(),y=new Date();y.setDate(n.getDate()-1);if(d.toDateString()===n.toDateString())return'Today';if(d.toDateString()===y.toDateString())return'Yesterday';return d.toLocaleDateString(DLOC,{day:'numeric',month:'short'});}
function shortDate(s){const d=new Date(s*1000),n=new Date();if(d.toDateString()===n.toDateString())return fmt(s);return d.toLocaleDateString(DLOC,d.getFullYear()===n.getFullYear()?{day:'numeric',month:'short'}:{day:'numeric',month:'short',year:'numeric'});}
function monthLabel(s){const d=new Date(s*1000),n=new Date();if(d.getFullYear()===n.getFullYear()&&d.getMonth()===n.getMonth())return'This month';return d.toLocaleDateString(DLOC,{month:'long',year:'numeric'});}
/* Replace markup only when it changed, so hover states, focus and scrolling survive the 3 second poll */
function paint(el,html){if(!el||el._h===html)return false;el.innerHTML=html;el._h=html;return true;}
const LS={get(k,d){try{const v=localStorage.getItem('hydrochat_'+k);return v==null?d:JSON.parse(v);}catch(_){return d;}},set(k,v){try{localStorage.setItem('hydrochat_'+k,JSON.stringify(v));}catch(_){}}};
function setBadge(el,n){if(!el)return;el.hidden=!n;el.textContent=n>99?'99+':String(n);}
function submitForm(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true}));}
function autoGrow(el){el.style.height='auto';el.style.height=Math.min(el.scrollHeight,140)+'px';}
const nearBottom=el=>el.scrollHeight-el.scrollTop-el.clientHeight<90;
function insertAt(ta,s){const a=ta.selectionStart==null?ta.value.length:ta.selectionStart,b=ta.selectionEnd==null?a:ta.selectionEnd;ta.value=ta.value.slice(0,a)+s+ta.value.slice(b);ta.focus();ta.setSelectionRange(a+s.length,a+s.length);ta.dispatchEvent(new Event('input'));}
function rich(s){
  let h=esc(s);
  h=h.replace(/`([^`\n]+)`/g,'<code>$1</code>');
  h=h.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,u=>`<a href="${u}" target="_blank" rel="noopener nofollow ugc">${u}</a>`);
  return h.replace(/\n/g,'<br>');
}

/* ---------- icons ---------- */
const sv=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I={
  send:sv('<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4z"/>'),
  attach:sv('<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>'),
  smile:sv('<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01M15 9.5h.01"/>'),
  reply:sv('<path d="m9 14-5-5 5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5V20"/>'),
  trash:sv('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/>'),
  mute:sv('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>'),
  volume:sv('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  lock:sv('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  check:sv('<path d="M20 6 9 17l-5-5"/>'),
  checks:sv('<path d="m2 12.5 4.5 4.5L15 7.5"/><path d="m11 15.5 1.5 1.5L21 7.5"/>'),
  chevD:sv('<path d="m6 9 6 6 6-6"/>'),
  back:sv('<path d="m15 18-6-6 6-6"/>'),
  arrowL:sv('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  arrowR:sv('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  close:sv('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus:sv('<path d="M12 5v14M5 12h14"/>'),
  headset:sv('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><path d="M4 15a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2zM20 15a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2z"/><path d="M17 19c0 1.7-2 2.5-5 2.5"/>'),
  users:sv('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
  user:sv('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  inbox:sv('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>'),
  search:sv('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  info:sv('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'),
  alert:sv('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  clock:sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  box:sv('<path d="m21 8-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
  terminal:sv('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 9 3 3-3 3M13 15h4"/>'),
  cpu:sv('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'),
  wrench:sv('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>'),
  card:sv('<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20M6 15h4"/>'),
  key:sv('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>'),
  dots:sv('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  shield:sv('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  external:sv('<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14 21 3"/>'),
  megaphone:sv('<path d="m3 11 15-6v14L3 13z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>'),
  refresh:sv('<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M8 16H3v5"/>'),
  bolt:sv('<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'),
  mail:sv('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3 7 9 6 9-6"/>'),
  image:sv('<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'),
  chat:sv('<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>'),
  edit:sv('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  chevR:sv('<path d="m9 18 6-6-6-6"/>'),
  chats:sv('<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>'),
  flag:sv('<path d="M4 22V4"/><path d="M4 4h13l-2.5 4.5L17 13H4"/>'),
  bell:sv('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  bellOff:sv('<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/>'),
  chart:sv('<path d="M3 3v18h18"/><path d="M7 15v2"/><path d="M11 11v6"/><path d="M15 7v10"/><path d="M19 12v5"/>'),
  archive:sv('<rect x="3" y="4" width="18" height="4" rx="1.5"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>'),
  star:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z"/></svg>',
};

/* ---------- state ---------- */
const S={
  me:null,cfg:null,team:{online:[]},skew:0,bootNow:0,booted:false,conn:true,stopped:false,
  wOpen:!!LS.get('open',false),wTab:LS.get('tab','support')==='general'?'general':'support',wScreen:'home',wTicket:null,
  tickets:[],thread:null,draftTopic:null,
  gc:null,gcSeen:LS.get('gcseen',null),gcUnread:0,gcLast:0,gcQuick:null,gcMenu:null,
  deskTab:'tickets',inbox:null,sel:null,mode:'reply',q:'',staffTab:'open',showConv:false,showCust:false,
  customer:null,custFor:0,deskUnread:0,away:false,sound:LS.get('sound',true)!==false,cIdx:0,
  drafts:{},
  stats:null,statsDays:[7,30,90].includes(+LS.get('statsdays',30))?+LS.get('statsdays',30):30,notify:LS.get('notify',false)===true,
};
const P={timer:null,busy:false,typing:'',typingUntil:0,fails:0,active:Date.now()};
const SEEN=new Set();
function fresh(key,t){if(SEEN.has(key))return false;SEEN.add(key);return S.bootNow>0&&t>S.bootNow;}

/* ---------- api ---------- */
class ApiError extends Error{constructor(code,msg,status){super(msg||code);this.code=code;this.status=status;}}
async function api(action,params,post){
  const url=new URL(API,location.href);
  url.searchParams.set('do',action);
  url.searchParams.set('csrfKey',CSRF);
  url.searchParams.set('b',BUILD);
  if(params)for(const k in params)if(params[k]!=null&&params[k]!=='')url.searchParams.set(k,params[k]);
  const opt={credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}};
  if(post){
    const fd=new FormData();
    for(const k in post)if(post[k]!=null)fd.append(k,post[k]);
    fd.append('csrfKey',CSRF);
    opt.method='POST';opt.body=fd;
  }
  let r,j;
  try{r=await fetch(url.toString(),opt);}catch(e){throw new ApiError('network','You seem to be offline. Check your connection.',0);}
  try{j=await r.json();}catch(e){throw new ApiError('bad_response','The server sent an unexpected answer. Please try again.',r.status);}
  if(!r.ok||j.error)throw new ApiError(j.error||('http_'+r.status),j.message||'Something went wrong. Please try again.',r.status);
  return j;
}

/* ---------- toast ---------- */
function toast(msg,icon,err){
  $$('.toast').forEach(t=>t.remove());
  const t=document.createElement('div');t.className='toast'+(err?' err':'');t.setAttribute('role','status');
  t.innerHTML=(I[icon]||(err?I.alert:I.check))+`<span>${esc(msg)}</span>`;ROOT.appendChild(t);
  setTimeout(()=>t.remove(),err?4200:2400);
}
function toastErr(e){
  if(e&&e.code==='csrf'){S.stopped=true;}
  toast((e&&e.message)||'Something went wrong. Please try again.','alert',true);
}

/* ---------- people ---------- */
const COLORS=['#ffa877','#8fb4ff','#f49ac1','#7fe0d0','#a78bfa','#9be37a','#ffc857','#e7b3ff','#ff9f9f','#6fd3ff'];
const colorFor=p=>p&&p.kind==='staff'?'#d1ff5e':COLORS[Math.abs((p&&p.id)||0)%COLORS.length];
const initials=n=>String(n||'?').replace(/[^\p{L}\p{N}]/gu,'').slice(0,2).toUpperCase()||'?';
function avatar(p,size,online){
  p=p||{name:'?'};size=size||'md';
  const inner=p.photo?`<img src="${esc(p.photo)}" alt="" loading="lazy" data-i="${esc(initials(p.name))}">`:esc(initials(p.name));
  return `<span class="av av-${size}${p.photo?' has-img':''}" style="--c:${colorFor(p)}">${inner}${online?'<i class="presence"></i>':''}</span>`;
}
ROOT.addEventListener('error',e=>{const t=e.target;if(t&&t.tagName==='IMG'&&t.dataset.i!=null&&t.parentElement){const p=t.parentElement;p.classList.remove('has-img');t.replaceWith(document.createTextNode(t.dataset.i));}},true);
const statusChip=s=>`<span class="status ${esc(s)}">${{open:'Open',waiting:'Waiting',closed:'Closed'}[s]||esc(s)}</span>`;
function roleBadge(p){if(!p)return'';if(p.kind==='staff')return`<span class="role staff">${esc(p.role||'Staff')}</span>`;if(p.kind==='vip')return'<span class="role vip">VIP</span>';return'';}
const topicOf=k=>{const list=(S.cfg&&S.cfg.topics)||[];return list.find(x=>x.title===k)||{title:k,icon:'dots',desc:''};};
const topicIcon=k=>I[topicOf(k).icon]||I.dots;

/* ---------- thread (widget and desk) ---------- */
function threadHTML(t,side){
  const ms=t.msgs||[],out=[],meId=S.me?S.me.id:0,canReply=t.status!=='closed';
  let lastDay=null,prevA=null,prevT=0,lastOwn=-1;
  const key=m=>m.type==='staff'?'s'+(m.author?m.author.id:0):m.type==='cust'?'c':m.type==='auto'?'a':null;
  const bot={id:0,name:((S.cfg&&S.cfg.site)||'')+' Support',photo:LOGO,kind:'staff',role:'Auto reply'};
  ms.forEach((m,i)=>{if(side==='cust'?m.type==='cust':(m.type==='staff'&&m.author&&m.author.id===meId))lastOwn=i;});
  ms.forEach((m,i)=>{
    const dk=dayKey(m.t);
    if(dk!==lastDay){out.push(`<div class="day">${esc(dayLabel(m.t))}</div>`);lastDay=dk;prevA=null;}
    const anim=fresh(side+m.id,m.t)?' enter':'';
    const tools=side==='staff'&&m.type!=='sys';
    if(m.deleted){
      if(tools)out.push(`<div class="event del" data-mid="${m.id}">${I.trash}<span>${m.type==='note'?'Internal note':'Message from '+esc(m.author?m.author.name:(m.type==='auto'?'Auto reply':'Support'))} deleted by ${esc(m.deleted)}</span><time>${fmt(m.t)}</time></div>`);
      prevA=null;return;
    }
    const canEdit=tools&&(m.type==='staff'||m.type==='note')&&!!m.author&&(m.author.id===meId||!!(S.me&&S.me.admin));
    if(m.type==='note'){
      const nt=tools?`<span class="note-tools">${canEdit?`<button type="button" class="ibtn" data-te="${m.id}" title="Edit note" aria-label="Edit note">${I.edit}</button>`:''}<button type="button" class="ibtn" data-td="${m.id}" title="Delete note" aria-label="Delete note">${I.trash}</button></span>`:'';
      const nb=S.tEdit===m.id?editBoxHTML(m):`${m.body?rich(m.body):''}${m.img?`<a href="${esc(m.img)}" target="_blank" rel="noopener"><img src="${esc(m.img)}" alt="Image attached to the note"></a>`:''}${m.edited?'<span class="edited-tag">Edited</span>':''}`;
      out.push(`<div class="note${anim}" data-mid="${m.id}"><div class="note-h">${I.lock}<b>Internal note</b><span>${esc(m.author?m.author.name:'Staff')} · ${fmt(m.t)}</span>${nt}</div><div class="note-b">${nb}</div>${S.tDel===m.id?delBoxHTML(m):''}</div>`);
      prevA=null;return;
    }
    if(m.type==='sys'){out.push(`<div class="event${anim}">${I[m.icon]||I.info}<span>${esc(m.body)}</span><time>${fmt(m.t)}</time></div>`);prevA=null;return;}
    const a=key(m),nx=ms[i+1];
    const gp=prevA===a&&(m.t-prevT)<300;
    const gn=!!nx&&key(nx)===a&&(nx.t-m.t)<300&&dayKey(nx.t)===dk;
    const right=side==='cust'?m.type==='cust':m.type==='staff';
    const mine=side==='cust'?m.type==='cust':(m.type==='staff'&&!!m.author&&m.author.id===meId);
    const colleague=side==='staff'&&m.type==='staff'&&!mine;
    const who=m.type==='auto'?bot:(m.author||(m.type==='cust'?t.customer:{name:'Support',kind:'staff'}));
    const name=(!gp&&!mine&&(m.type==='staff'||m.type==='auto'))?`<div class="msg-name">${esc(who.name.trim())}<span class="role staff">${esc(who.role||'Support')}</span></div>`:'';
    const av=(!right&&!gp)?avatar(who,'sm'):'';
    let body='';
    if(m.img)body+=`<a class="bubble img" href="${esc(m.img)}" target="_blank" rel="noopener"><img src="${esc(m.img)}" alt="Image from ${esc(who.name)}"></a>`;
    const custEdit=side==='cust'&&m.type==='cust'&&t.status!=='closed';
    const editing=S.tEdit===m.id&&(tools||custEdit);
    if(editing)body+=editBoxHTML(m);
    else if(m.body)body+=`<div class="bubble">${rich(m.body)}</div>`;
    let meta='';
    if(!gn||i===lastOwn){
      let rc='';
      if(i===lastOwn){const seen=(side==='cust'?t.staffSeen:t.custSeen)>=m.t;rc=seen?`<span class="rc seen">${I.checks}Seen</span>`:`<span class="rc">${I.check}Sent</span>`;}
      meta=`<div class="msg-meta"><time>${fmt(m.t)}</time>${rc?'<span>·</span>'+rc:''}</div>`;
    }
    const quote=m.reply?`<button type="button" class="quote" data-jump="${m.reply.id}" title="Show the original message"><b>${esc(m.reply.name)}</b><span>${esc(m.reply.text)}</span></button>`:'';
    let rep=canReply?`<button type="button" class="rep-btn" data-rep="${m.id}" aria-label="Reply to this message" title="Reply">${I.reply}</button>`:'';
    if(tools&&S.tEdit!==m.id){
      rep=`<span class="t-tools">${rep}<button type="button" class="rep-btn" data-tp="${m.id}" aria-label="React" title="React">${I.smile}</button>${canEdit?`<button type="button" class="rep-btn" data-te="${m.id}" aria-label="Edit message" title="Edit">${I.edit}</button>`:''}<button type="button" class="rep-btn danger" data-td="${m.id}" aria-label="Delete message" title="Delete">${I.trash}</button></span>`;
    }else if(custEdit&&!editing&&m.body){
      rep=`<span class="t-tools">${rep}<button type="button" class="rep-btn" data-te="${m.id}" aria-label="Edit your message" title="Edit">${I.edit}</button></span>`;
    }else if(editing)rep='';
    const rx=(m.react||[]).filter(r=>r.n>0);
    const reacts=rx.length?`<div class="reacts t-reacts">${rx.map(r=>tools?`<button type="button" class="react${r.me?' mine':''}" data-tre="${esc(r.e)}" data-id="${m.id}" title="${esc((r.who||[]).join(', '))}">${esc(r.e)}<span>${r.n}</span></button>`:`<span class="react" title="Reaction from the support team">${esc(r.e)}${r.n>1?`<span>${r.n}</span>`:''}</span>`).join('')}</div>`:'';
    const pick=tools&&S.tPick===m.id?`<div class="t-pick" role="group" aria-label="Pick a reaction">${((S.cfg&&S.cfg.emoji)||[]).map(e=>`<button type="button" data-tre="${esc(e)}" data-id="${m.id}" aria-label="React ${esc(e)}">${esc(e)}</button>`).join('')}</div>`:'';
    const edited=m.edited&&!editing?'<span class="edited-tag">Edited</span>':'';
    const del=tools&&S.tDel===m.id?delBoxHTML(m):'';
    out.push(`<div class="msg${right?' right':''}${mine?' mine':''}${colleague?' colleague':''}${gp&&!quote?' gp':' first'}${gn?' gn':''}${anim}${editing?' editing':''}" data-mid="${m.id}"><div class="msg-av">${av}</div><div class="msg-col">${name}${quote}<div class="b-row"><div class="b-stack">${body}</div>${rep}</div>${edited}${reacts}${pick}${del}${meta}</div></div>`);
    prevA=a;prevT=m.t;
  });
  const typer=(t.typing||[])[0];
  if(typer)out.push(`<div class="msg first"><div class="msg-av">${avatar(typer,'sm')}</div><div class="msg-col"><div class="bubble typing-bubble" aria-label="${esc(typer.name)} is typing"><i></i><i></i><i></i></div></div></div>`);
  return out.join('');
}
/* ---------- staff tools on ticket messages (desk only) ---------- */
function editBoxHTML(m){
  const v=S.tEditText!=null?S.tEditText:(m.body||'');
  return `<div class="t-edit"><textarea rows="3" maxlength="${MODE==='desk'?4000:2000}" aria-label="Edit message">${esc(v)}</textarea><div class="t-edit-bar"><span class="t-hint"><kbd>Enter</kbd> save · <kbd>Esc</kbd> cancel</span><button type="button" class="btn btn-secondary btn-sm" data-te-x>Cancel</button><button type="button" class="btn btn-primary btn-sm" data-te-save="${m.id}">Save</button></div></div>`;
}
function delBoxHTML(m){
  const who=m.type==='note'?'This note will be removed for the team.':m.type==='cust'?'The customer\'s message will be hidden from them too.':'The customer will no longer see it.';
  return `<div class="t-del">${I.trash}<span><b>Delete this message?</b> ${who}</span><button type="button" class="btn btn-secondary btn-sm" data-td-x>Cancel</button><button type="button" class="btn btn-danger btn-sm" data-td-ok="${m.id}">Delete</button></div>`;
}
function resetTools(){S.tPick=null;S.tEdit=null;S.tEditText=null;S.tDel=null;}
async function msgAction(action,ticketId,data,okMsg,icon){
  try{
    const r=await api(action,null,Object.assign({ticket:ticketId},data));
    if(MODE==='desk')applyDesk(r);else applyTicketResult(r);
    if(okMsg)toast(okMsg,icon);
    return true;
  }catch(err){toastErr(err);return false;}
}
async function saveEdit(ticketId,id,th){
  const ta=th&&th.querySelector('.t-edit textarea');if(!ta)return;
  const body=ta.value.trim();
  const m=((S.thread&&S.thread.msgs)||[]).find(x=>x.id===id);
  if(m&&body===(m.body||'').trim()){resetTools();render();return;}
  if(!body&&!(m&&m.img)){toast('The message cannot be empty. Delete it instead.','alert',true);return;}
  const ok=await msgAction(MODE==='desk'?'desk_edit':'ticket_edit',ticketId,{msg:id,body},'Message edited','check');
  if(ok){resetTools();render();}
}
function paintThread(th,t,side){
  const stick=!th.dataset.init||nearBottom(th);
  const oldTa=th.querySelector('.t-edit textarea');
  const sel=oldTa&&shadow.activeElement===oldTa?[oldTa.selectionStart,oldTa.selectionEnd]:null;
  if(oldTa)S.tEditText=oldTa.value;
  const keepScroll=S.tEdit||S.tDel||S.tPick?th.scrollTop:null;
  th.innerHTML=threadHTML(t,side);
  if(keepScroll!=null&&!stick)th.scrollTop=keepScroll;
  const ta=th.querySelector('.t-edit textarea');
  if(ta){
    if(sel||!oldTa){ta.focus();const p=sel||[ta.value.length,ta.value.length];try{ta.setSelectionRange(p[0],p[1]);}catch(_){}}
    ta.oninput=()=>{S.tEditText=ta.value;};
    ta.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();resetTools();render();}
      else if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();saveEdit(t.id,S.tEdit,th);}
    };
  }
  if(stick&&th.clientHeight){th.scrollTop=th.scrollHeight;th.dataset.init='1';}
  $$('img',th).forEach(img=>{if(!img.complete)img.addEventListener('load',()=>{if(nearBottom(th)||stick)th.scrollTop=th.scrollHeight;},{once:true});});
}

function threadClick(e,ticketId,form){
  const j=e.target.closest('[data-jump]');
  if(j){
    const th=j.closest('.thread'),el=th&&th.querySelector(`[data-mid="${j.dataset.jump}"]`);
    if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1600);}
    else toast('That message is too old to show here','info');
    return;
  }
  {
    const th=e.target.closest('.thread');
    const q=s=>e.target.closest(s);
    let b;
    if((b=q('[data-te]'))){const id=+b.dataset.te;resetTools();S.tEdit=id;render();return;}
    if(q('[data-te-x]')||q('[data-td-x]')){resetTools();render();return;}
    if((b=q('[data-te-save]'))){saveEdit(ticketId,+b.dataset.teSave,th);return;}
  }
  if(MODE==='desk'){
    const q=s=>e.target.closest(s);
    let b;
    if((b=q('[data-tre]'))){S.tPick=null;msgAction('desk_react',ticketId,{msg:+b.dataset.id,emoji:b.dataset.tre});render();return;}
    if((b=q('[data-tp]'))){const id=+b.dataset.tp;const open=S.tPick===id;resetTools();S.tPick=open?null:id;render();return;}
    if((b=q('[data-td]'))){const id=+b.dataset.td;const open=S.tDel===id;resetTools();S.tDel=open?null:id;render();return;}
    if((b=q('[data-td-ok]'))){const id=+b.dataset.tdOk;resetTools();msgAction('desk_delete',ticketId,{msg:id},'Message deleted','trash');render();return;}
    if(S.tPick&&!q('.t-pick')){S.tPick=null;render();}
  }
  const r=e.target.closest('[data-rep]');
  if(r&&form){
    const m=((S.thread&&S.thread.msgs)||[]).find(x=>x.id===+r.dataset.rep);if(!m)return;
    S.replyTo={ticket:ticketId,id:m.id,name:m.author?m.author.name:'Support',text:m.body?m.body.replace(/\s+/g,' ').slice(0,120):'Image'};
    renderReplyBar(form);
    const ta=$('textarea',form);if(ta)ta.focus();
  }
}
function renderReplyBar(form){
  if(!form)return;
  const bar=$('.reply-bar',form);if(!bar)return;
  const r=S.replyTo;
  if(!r||r.ticket!==+form.dataset.ticket){bar.hidden=true;bar.innerHTML='';return;}
  bar.hidden=false;
  bar.innerHTML=`${I.reply}<div class="rb-t"><b>Replying to ${esc(r.name)}</b><span>${esc(r.text)}</span></div><button type="button" class="ibtn" data-rb-x aria-label="Cancel reply">${I.close}</button>`;
  bar.querySelector('[data-rb-x]').onclick=()=>{S.replyTo=null;renderReplyBar(form);};
}
const replyFor=id=>S.replyTo&&S.replyTo.ticket===id?S.replyTo.id:null;
function clearReply(id,form){if(S.replyTo&&S.replyTo.ticket===id){S.replyTo=null;renderReplyBar(form);}}

/* ---------- sound ---------- */
let AC=null;
function unlockAudio(){try{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();}catch(_){}}
document.addEventListener('pointerdown',unlockAudio,{once:true,passive:true});
document.addEventListener('keydown',unlockAudio,{once:true,passive:true});
function beep(){
  if(!S.sound)return;
  try{
    if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended')AC.resume();
    /* "Goccia": one soft rising note, like a bubble */
    const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
    o.type='sine';o.frequency.setValueAtTime(700,t);o.frequency.exponentialRampToValueAtTime(1150,t+.09);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+.28);
    o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+.32);
  }catch(_){}
}

/* "Invio": a tiny, quiet tick when you send a message */
function sentSound(){
  if(!S.sound)return;
  try{
    if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended')AC.resume();
    const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
    o.type='sine';o.frequency.setValueAtTime(1250,t);o.frequency.exponentialRampToValueAtTime(820,t+.06);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+.1);
    o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+.12);
  }catch(_){}
}

/* ---------- composer ---------- */
const EMO=['😀','😂','😅','😎','🤔','😭','🙏','👍','👎','👌','🔥','💯','✅','❌','👀','🚀','❤️','🎮','💀','🤝','⚡','🎉','😴','🫡'];
function composerHTML(id,ph,hint,attach){
  return `<form class="composer" id="${id}" autocomplete="off"><div class="pop emoji-pop" hidden></div>${attach?'<div class="reply-bar" hidden></div>':''}<div class="cbox"><textarea rows="1" placeholder="${esc(ph)}" aria-label="Message" maxlength="2000"></textarea><div class="cbar">${attach?`<label class="cbtn" title="Attach an image">${I.attach}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden></label>`:''}<button type="button" class="cbtn" data-emoji title="Emoji" aria-label="Emoji">${I.smile}</button><span class="chint">${hint||''}</span><button class="send" type="submit" disabled aria-label="Send">${I.send}</button></div></div></form>`;
}
function bindComposer(form,o){
  const ta=$('textarea',form),send=$('[type=submit]',form),file=$('input[type=file]',form),ep=$('.emoji-pop',form),eb=$('[data-emoji]',form);
  ta.value=S.drafts[o.key]||'';
  const sync=()=>{send.disabled=!ta.value.trim()||form.classList.contains('busy');};
  sync();requestAnimationFrame(()=>autoGrow(ta));
  const sendFile=async f=>{
    if(!f)return;
    if(f.size>4*1024*1024){toast('Image too large · the maximum is 4 MB','image',true);return;}
    form.classList.add('busy');sync();
    try{await o.onSend({image:f});}catch(err){toastErr(err);}
    finally{form.classList.remove('busy');sync();}
  };
  ta.addEventListener('input',()=>{S.drafts[o.key]=ta.value;sync();autoGrow(ta);if(o.onInput)o.onInput(ta);if(o.typing&&ta.value.trim())markTyping(o.typing);});
  ta.addEventListener('keydown',e=>{
    if(o.onKey&&o.onKey(e,ta))return;
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submitForm(form);}
    if(e.key==='Escape'){if(ep)ep.hidden=true;if(S.replyTo){S.replyTo=null;renderReplyBar(form);}}
  });
  if(file){
    file.addEventListener('change',()=>{const f=file.files&&file.files[0];file.value='';sendFile(f);});
    ta.addEventListener('paste',e=>{const items=(e.clipboardData&&e.clipboardData.items)||[];for(const it of items){if(it.kind==='file'&&/^image\//.test(it.type)){e.preventDefault();sendFile(it.getAsFile());return;}}});
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();const v=ta.value.trim();if(!v||form.classList.contains('busy'))return;
    form.classList.add('busy');sync();
    try{await o.onSend({body:v});ta.value='';S.drafts[o.key]='';autoGrow(ta);if(ep)ep.hidden=true;P.typingUntil=0;}
    catch(err){toastErr(err);}
    finally{form.classList.remove('busy');sync();ta.focus();}
  });
  if(eb&&ep){
    ep.innerHTML=`<div class="pop-h"><span>Emoji</span></div><div class="emoji-grid">${EMO.map(x=>`<button type="button" data-e="${x}" aria-label="${x}">${x}</button>`).join('')}</div>`;
    eb.addEventListener('click',()=>{ep.hidden=!ep.hidden;});
    ep.addEventListener('click',e=>{const b=e.target.closest('[data-e]');if(!b)return;insertAt(ta,b.dataset.e);ep.hidden=true;});
  }
  return ta;
}
function markTyping(where){P.typing=where;P.typingUntil=Date.now()+4000;}
ROOT.addEventListener('click',e=>{$$('.emoji-pop').forEach(p=>{if(!p.hidden&&!p.parentElement.contains(e.target))p.hidden=true;});});

/* ---------- customer widget ---------- */
const supportUnread=()=>S.me&&S.me.staff?(S.deskUnread||0):(S.tickets||[]).reduce((a,t)=>a+(t.unread||0),0);
function mountWidget(){
  const saved=LS.get('ticket',null);
  if(saved){S.wTicket=+saved;S.wScreen='conv';}
  const tabs=`<nav class="w-tabs" id="w-tabs" role="tablist" aria-label="Chat" data-active="${S.wTab}"${PAGE?' hidden':''}>
      <button type="button" role="tab" data-wt="support" aria-selected="${S.wTab==='support'}">${I.headset}Support<span class="count" id="wt-s" hidden></span></button>
      <button type="button" role="tab" data-wt="general" aria-selected="${S.wTab==='general'}">${I.chats}General Chat<span class="count" id="wt-g" hidden></span></button>
    </nav>`;
  if(PAGE){
    /* full page: conversations on the left, the open screen in the middle, info on the right */
    S.wOpen=true;
    ROOT.innerHTML=`<div class="pg" id="pg">
      <aside class="pg-side" id="pg-side" aria-label="Tickets"><div class="loading"><span class="spin"></span></div></aside>
      <section class="pg-main" aria-label="Support chat">
        <header class="w-head" id="w-head" hidden></header>${tabs}
        <div id="w-conn"></div>
        <div class="w-body" id="w-body"><div class="loading"><span class="spin"></span></div></div>
      </section>
      <aside class="pg-info" id="pg-info" aria-label="Support information"></aside>
    </div>`;
    const nav=e=>{
      const b=e.target.closest('[data-wact],[data-pg]');if(!b)return;
      e.preventDefault();
      S.pgFocus=true;S.gcQuick=null;S.gcMenu=null;
      const pg=b.dataset.pg;
      if(pg){
        if(pg==='general')S.wTab='general';
        else{S.wTab='support';resetTools();S.wScreen=pg==='history'?'history':'home';S.wTicket=null;S.wFrom=null;LS.set('ticket',null);}
        LS.set('tab',S.wTab);renderWidget();poke();
        const sc=$('#w-body .w-scroll');if(sc)sc.scrollTop=0;
        return;
      }
      S.wTab='support';LS.set('tab','support');
      if(b.dataset.wact==='new'){resetTools();S.wScreen='home';S.wTicket=null;LS.set('ticket',null);renderWidget();}
      if(b.dataset.wact==='open')openTicket(+b.dataset.id,b.dataset.from);
    };
    $('#pg-side').addEventListener('click',nav);
    $('#pg-info').addEventListener('click',nav);
    $('#w-body').addEventListener('click',e=>{if(e.target.closest('[data-pg]'))nav(e);});
  }else{
    ROOT.innerHTML=`<section class="widget${S.wOpen?'':' closed'}" id="w" aria-label="Support chat">
    <header class="w-head" id="w-head"></header>${tabs}
    <div id="w-conn"></div>
    <div class="w-body" id="w-body"><div class="loading"><span class="spin"></span></div></div>
  </section>
  <button type="button" class="launcher${S.wOpen?' open':''}" id="launcher" aria-label="${S.wOpen?'Close':'Open'} support chat"><span class="i-chat">${I.chat}</span><span class="i-close">${I.chevD}</span><span class="badge" id="launch-badge" hidden></span></button>`;
    $('#launcher').addEventListener('click',()=>setOpen(!S.wOpen));
  }
  $('#w-tabs').addEventListener('click',e=>{
    const b=e.target.closest('[data-wt]');if(!b||b.dataset.wt===S.wTab)return;
    S.wTab=b.dataset.wt;LS.set('tab',S.wTab);S.gcQuick=null;S.gcMenu=null;renderWidget();poke();
  });
  $('#w-head').addEventListener('click',e=>{
    const b=e.target.closest('[data-act]');if(!b)return;
    if(b.dataset.act==='min')setOpen(false);
    if(b.dataset.act==='back'){
      resetTools();
      /* page: back to the list (phones); bubble: a closed conversation opened from "Past conversations" goes back there */
      if(PAGE){
        /* a closed conversation opened from Past conversations goes back there, everything else back to the menu (phones) */
        if(S.wTab==='support'&&S.wScreen==='conv'&&S.wFrom==='history'){S.wScreen='history';S.wTicket=null;LS.set('ticket',null);}
        else S.pgFocus=false;
        renderWidget();poke();return;
      }
      if(S.wScreen==='conv'&&S.wFrom==='history')S.wScreen='history';
      else{S.wScreen='home';S.wFrom=null;}
      S.wTicket=null;LS.set('ticket',null);renderWidget();poke();
    }
  });
  $('#w-body').addEventListener('click',e=>{
    const b=e.target.closest('[data-wact]');if(!b)return;
    if(b.dataset.wact==='new'){e.preventDefault();S.wScreen='new';S.draftTopic=null;renderWidget();}
    if(b.dataset.wact==='open'){e.preventDefault();openTicket(+b.dataset.id,b.dataset.from);}
    if(b.dataset.wact==='history'){e.preventDefault();S.wScreen='history';renderWidget();}
  });
}
function setOpen(v){
  if(PAGE){S.wOpen=true;renderWidget();poke();return;}
  S.wOpen=v;LS.set('open',v);
  $('#w').classList.toggle('closed',!v);
  const l=$('#launcher');l.classList.toggle('open',v);l.setAttribute('aria-label',(v?'Close':'Open')+' support chat');
  if(v){renderWidget();poke();}else renderLauncher();
}
function openTicket(id,from){
  if(S.wTicket!==id)resetTools();
  S.wFrom=from||null;
  if(PAGE){S.pgFocus=true;S.wTab='support';}
  S.wScreen='conv';S.wTicket=id;LS.set('ticket',id);
  if(!S.thread||S.thread.id!==id)S.thread=null;
  renderWidget();poke();
}
function renderLauncher(){
  const b=$('#launch-badge');if(!b)return;
  const n=supportUnread(),show=!S.wOpen&&n>0;
  b.hidden=!show;b.textContent=n>99?'99+':String(n);
  $('#launcher').classList.toggle('ring',show);
}
function renderWidget(){
  if(!S.booted)return;
  const gcOn=!!(S.cfg&&S.cfg.gc);
  if(!gcOn&&S.wTab==='general')S.wTab='support';
  if(S.wantNew){
    /* #new-ticket link: open the form for signed-in customers who still have room for a ticket */
    S.wantNew=false;
    const open=(S.tickets||[]).filter(t=>t.status!=='closed').length,full=open>=((S.cfg&&S.cfg.maxOpen)||3);
    if(S.me&&!S.me.staff&&!full){S.wScreen='new';S.wTicket=null;LS.set('ticket',null);S.draftTopic=null;}
    else S.wScreen='home';
  }
  if(S.wScreen==='conv'&&(!S.me||S.me.staff)){S.wScreen='home';S.wTicket=null;}
  /* on the page the home screen is the new conversation form */
  if(PAGE&&S.wScreen==='new')S.wScreen='home';
  $('#w-tabs').hidden=PAGE||!gcOn;
  renderWHead();renderWTabs();
  paint($('#w-conn'),S.conn?'':`<div class="conn">${I.alert}Connection lost · reconnecting…</div>`);
  const body=$('#w-body');
  if(S.wTab==='general'){
    if(body.dataset.key!=='gc'){body.dataset.key='gc';body._h=null;body.innerHTML='';body.dataset.gk='';}
    mountGC(body,'widget');
  }else if(!S.me){paintBody(body,'guest',PAGE?pageGuestHTML():guestHTML());}
  else if(S.me.staff){paintBody(body,'staff',staffHomeHTML());}
  else if(S.wScreen==='new'){if(body.dataset.key!=='new'){body.dataset.key='new';body._h=null;body.innerHTML=newHTML();bindNew(body);}}
  else if(S.wScreen==='conv'&&S.wTicket){wConv(body);}
  else if(S.wScreen==='history'){if(PAGE)mountPageHistory(body);else paintBody(body,'history',historyHTML());}
  else{S.wScreen='home';if(PAGE)mountPageHome(body);else paintBody(body,'home',homeHTML());}
  if(PAGE)renderPage();
  renderLauncher();
}
/* Static screens: repaint only on change and keep the scroll position */
function paintBody(body,key,html){
  const same=body.dataset.key===key;
  if(!same){body.dataset.key=key;body._h=null;}
  const sc=same?$('.w-scroll',body):null,top=sc?sc.scrollTop:0;
  if(paint(body,html)&&top){const n=$('.w-scroll',body);if(n)n.scrollTop=top;}
}
function renderWHead(){
  const h=$('#w-head'),on=S.team.online||[],rt=esc((S.cfg&&S.cfg.replyTime)||'a few minutes');
  const site=esc((S.cfg&&S.cfg.site)||'');
  const sub=on.length?`<i class="live"></i>Online · typical reply ${rt}`:offHours()?`<i class="live off"></i>Offline · back ${esc(backLabel(S.team.hours.next))}`:`<i class="live off"></i>Away · we'll reply here and by email`;
  const min=`<button type="button" class="ibtn" data-act="min" aria-label="Minimise chat">${I.chevD}</button>`;
  const back=`<button type="button" class="ibtn" data-act="back" aria-label="Back">${I.back}</button>`;
  const brand=`<span class="brand-tile"><img src="${LOGO}" alt=""></span>`;
  if(PAGE){
    /* every screen of the page has the same top bar, aligned with the two side columns */
    h.hidden=false;
    if(S.wTab==='general'){paint(h,`${back}<span class="wh-ic">${I.chats}</span><div class="wh-t"><b>General Chat</b><small><i class="live"></i>Public room · everyone can read</small></div>`);return;}
    if(!S.me||S.me.staff){paint(h,`${back}<span class="wh-ic">${I.headset}</span><div class="wh-t"><b>Support</b><small>${statusLine()}</small></div>`);return;}
    if(S.wScreen==='history'){const n=closedList().length;paint(h,`${back}<span class="wh-ic muted">${I.archive}</span><div class="wh-t"><b>Past tickets</b><small>${n} closed ticket${n===1?'':'s'} · open one to read it again or reopen it</small></div>`);return;}
    if(S.wScreen!=='conv'){paint(h,`${back}<span class="wh-ic">${I.plus}</span><div class="wh-t"><b>Open a ticket</b><small>${statusLine()}</small></div>`);return;}
  }
  if(S.wTab==='general'){paint(h,`<span class="wh-ic">${I.chats}</span><div class="wh-t"><b>General Chat</b><small><i class="live"></i>Public room · everyone can read</small></div>${min}`);return;}
  if(S.me&&!S.me.staff&&S.wScreen==='history'){const n=closedList().length;paint(h,`${back}<span class="wh-ic muted">${I.archive}</span><div class="wh-t"><b>Past tickets</b><small>${n} closed ticket${n===1?'':'s'}</small></div>${min}`);return;}
  if(!S.me||S.me.staff||S.wScreen==='home'){paint(h,`${brand}<div class="wh-t"><b>${site?site+' ':''}Support</b><small>${sub}</small></div>${min}`);return;}
  if(S.wScreen==='new'){paint(h,`${back}<div class="wh-t"><b>Open a ticket</b><small>${sub}</small></div>${min}`);return;}
  const t=S.thread&&S.thread.id===S.wTicket&&!S.thread.gone?S.thread:null,mine=(S.tickets||[]).find(x=>x.id===S.wTicket);
  const topic=(t&&t.topic)||(mine&&mine.topic)||'Ticket';
  const a=t?t.assigned:(mine?mine.assigned:null),status=t?t.status:(mine?mine.status:'open');
  const s2=status==='closed'?'Ticket closed':a?`${esc(a.name)} is helping you`:(on.length?`Waiting for an agent · typical reply ${rt}`:offHours()?`Offline · back ${esc(backLabel(S.team.hours.next))}`:'We\'ll reply here and by email');
  paint(h,`${back}${a?avatar(a,'md'):brand}<div class="wh-t"><b>${esc(topic)}<span class="mono wh-id">#${S.wTicket}</span></b><small>${a&&status!=='closed'?'<i class="live"></i>':''}${s2}</small></div>${min}`);
}
const activeList=()=>(S.tickets||[]).filter(t=>t.status!=='closed');
const closedList=()=>(S.tickets||[]).filter(t=>t.status==='closed').sort((x,y)=>(y.updated||0)-(x.updated||0));
const custStatus=s=>s==='waiting'?'<span class="status waiting" title="The team is waiting for your reply">Waiting</span>':statusChip(s);
/* One conversation row: icon, topic and preview on the left; time and state stacked on the right so every row lines up */
function convRow(t,past){
  const who=t.lastFrom==='staff'&&t.lastAuthor?t.lastAuthor.name+': ':t.lastFrom==='cust'?'You: ':'';
  const right=past
    ?`<time>${esc(shortDate(t.updated||t.lastAt))}</time>`
    :`<time>${esc(ago(t.lastAt||t.updated))}</time>${t.unread?`<span class="count">${t.unread}</span>`:custStatus(t.status)}`;
  return `<button type="button" class="cv-row${t.unread?' unread':''}${past?' past':''}" data-wact="open" data-id="${t.id}"${past?' data-from="history"':''}><span class="cv-ic">${topicIcon(t.topic)}</span><span class="cv-m"><span class="cv-l1"><b>${esc(t.topic)}</b><span class="mono">#${t.id}</span></span><span class="cv-l2">${esc(who+(t.preview||''))}</span></span><span class="cv-r">${right}</span></button>`;
}
function renderWTabs(){
  const nav=$('#w-tabs');nav.dataset.active=S.wTab;
  $$('[data-wt]',nav).forEach(b=>b.setAttribute('aria-selected',String(b.dataset.wt===S.wTab)));
  setBadge($('#wt-s'),supportUnread());
  setBadge($('#wt-g'),S.wTab==='general'?0:S.gcUnread);
}
/* Support hours: closed now and nobody from the team online */
const offHours=()=>!(S.team.online||[]).length&&!!S.team.hours&&!S.team.hours.open;
function backLabel(ts){
  if(!ts)return 'soon';
  const d=new Date(ts*1000),n=new Date(),t=new Date();t.setDate(n.getDate()+1);
  const day=d.toDateString()===n.toDateString()?'today':d.toDateString()===t.toDateString()?'tomorrow':'on '+d.toLocaleDateString(DLOC,{weekday:'long'});
  return `${day} at ${fmt(ts)}`;
}
function teamCard(){
  const on=S.team.online||[];
  if(!on.length&&offHours())return `<div class="status-card off-hours"><span class="pulse off"></span><span class="sc-t"><b>Support is offline</b><span>We're back ${esc(backLabel(S.team.hours.next))}. Leave a message and we'll reply here and by email.</span></span></div>`;
  if(!on.length)return `<div class="status-card"><span class="pulse off"></span><span class="sc-t"><b>Support is away</b><span>Leave a message, we'll reply here and by email</span></span></div>`;
  const n=on.map(s=>s.name),who=n.length>1?n.slice(0,-1).join(', ')+' and '+n[n.length-1]:n[0];
  return `<div class="status-card"><span class="pulse"></span><span class="sc-t"><b>Support is online</b><span>${esc(who)} ${n.length>1?'are':'is'} ready to answer your tickets</span></span><span class="stack">${on.slice(0,4).map(s=>avatar(s,'sm',true)).join('')}</span></div>`;
}
function guestHTML(){
  return `<div class="w-scroll"><div class="w-home">
    <div class="hello"><h2>Hi there,<br><span>how can we help?</span></h2></div>
    <div class="w-note"><b>Sign in to contact support</b><p>Your tickets are linked to your account, so we can check your orders and reply even after you leave the site.</p><a class="btn btn-primary" href="${esc(LOGIN)}">Sign in${I.arrowR}</a></div>
    ${teamCard()}
  </div></div>`;
}
function staffHomeHTML(){
  const n=S.deskUnread||0;
  return `<div class="w-scroll"><div class="w-home">
    <div class="hello"><h2>Hi ${esc(S.me.name)},<br><span>you are on the support team.</span></h2></div>
    <a class="start-card" href="${esc((S.cfg&&S.cfg.desk)||'#')}" target="_blank" rel="noopener"><span class="sc-t"><b>Open the support desk</b><span>${n?`<strong>${n} unread message${n>1?'s':''}</strong> waiting for the team`:'No unread messages right now'}</span></span><span class="start-go">${I.external}</span></a>
    ${teamCard()}
    <p class="w-private">${I.shield}Customers see the support chat here. You answer them from the desk.</p>
  </div></div>`;
}
function homeHTML(){
  const act=activeList(),past=closedList(),max=(S.cfg&&S.cfg.maxOpen)||3,full=act.length>=max;
  let list='';
  if(act.length)list=`<section class="w-card"><header><h3>Active tickets</h3><span class="w-count">${act.length}</span></header><div class="cv-list">${act.map(t=>convRow(t,false)).join('')}</div></section>`;
  else if(!past.length)list=`<section class="w-card w-empty"><span class="w-empty-ic">${I.chat}</span><span class="sc-t"><b>No tickets yet</b><span>Open one and the team will reply right here.</span></span></section>`;
  const hist=past.length?`<button type="button" class="past-link" data-wact="history"><span class="pl-ic">${I.archive}</span><span class="sc-t"><b>Past tickets</b><span>Read or reopen your closed tickets</span></span><span class="pl-n">${past.length}</span><span class="pl-go">${I.chevR}</span></button>`:'';
  return `<div class="w-scroll"><div class="w-home">
    <div class="hello"><h2>Hi ${esc(S.me.name)},<br><span>how can we help?</span></h2></div>
    <button type="button" class="start-card" data-wact="new"${full?' aria-disabled="true"':''}><span class="sc-t"><b>Open a ticket</b><span>${offHours()?`We're offline · back <strong>${esc(backLabel(S.team.hours.next))}</strong>`:`Typical reply time · <strong>${esc((S.cfg&&S.cfg.replyTime)||'a few minutes')}</strong>`}</span></span><span class="start-go">${I.arrowR}</span></button>
    ${full?`<p class="limit-note">${I.info}<span>You already have ${act.length} open ticket${act.length>1?'s':''}. Continue there and we'll get back to you.</span></p>`:''}
    ${list}${hist}
    ${teamCard()}
    <p class="w-private">${I.lock}Only you and the support team can read your tickets</p>
  </div></div>`;
}
function historyHTML(){
  const past=closedList();
  if(!past.length)return `<div class="w-scroll"><div class="empty"><span class="e-ic">${I.archive}</span><b>No past tickets</b><span>Closed tickets show up here.</span></div></div>`;
  const groups=[];
  past.forEach(t=>{const m=monthLabel(t.updated||t.lastAt);let g=groups[groups.length-1];if(!g||g.m!==m){g={m,rows:[]};groups.push(g);}g.rows.push(t);});
  return `<div class="w-scroll"><div class="w-home w-hist">
    ${groups.map(g=>`<section class="w-card"><header><h3>${esc(g.m)}</h3><span class="w-count">${g.rows.length}</span></header><div class="cv-list">${g.rows.map(t=>convRow(t,true)).join('')}</div></section>`).join('')}
    <p class="w-private">${I.refresh}Open a closed ticket to read it again or reopen it</p>
  </div></div>`;
}
/* ---------- full page support center (/live-support/) ---------- */
function renderPage(){
  paint($('#pg-side'),sideHTML());
  paint($('#pg-info'),infoHTML());
  /* phones show the menu first, and the open screen after a tap */
  $('#pg').classList.toggle('show-main',!!S.pgFocus);
}
function statusLine(){
  const on=S.team.online||[],rt=esc((S.cfg&&S.cfg.replyTime)||'a few minutes');
  if(on.length)return `<i class="live"></i>Online · typical reply ${rt}`;
  if(offHours())return `<i class="live off"></i>Offline · back ${esc(backLabel(S.team.hours.next))}`;
  return `<i class="live off"></i>Away · we'll reply here and by email`;
}
/* which menu entry the open screen belongs to */
function pageView(){
  if(S.wTab==='general')return 'general';
  if(S.wScreen==='history'||(S.wScreen==='conv'&&S.wFrom==='history'))return 'history';
  if(S.wScreen==='conv')return 'conv';
  return 'home';
}
function sideRow(t){
  const cur=S.wTab==='support'&&S.wScreen==='conv'&&S.wTicket===t.id;
  const who=t.lastFrom==='staff'&&t.lastAuthor?t.lastAuthor.name+': ':t.lastFrom==='cust'?'You: ':'';
  return `<button type="button" class="pg-row${t.unread?' unread':''}" data-wact="open" data-id="${t.id}" aria-current="${cur}"><span class="cv-ic">${topicIcon(t.topic)}</span><span class="cv-m"><span class="cv-l1"><b>${esc(t.topic)}</b><span class="mono">#${t.id}</span></span><span class="cv-l2">${esc(who+(t.preview||''))}</span></span><span class="cv-r"><time>${esc(ago(t.lastAt||t.updated))}</time>${t.unread?`<span class="count">${t.unread}</span>`:custStatus(t.status)}</span></button>`;
}
function sideHTML(){
  const site=esc((S.cfg&&S.cfg.site)||''),gcOn=!!(S.cfg&&S.cfg.gc),me=S.me,cust=!!me&&!me.staff,view=pageView();
  const act=cust?activeList():[],past=cust?closedList():[],on=(S.team.online||[]).length;
  const status=on?`<i class="live"></i>${on} online now`:offHours()?`<i class="live off"></i>Back ${esc(backLabel(S.team.hours.next))}`:`<i class="live off"></i>Away · replies by email`;
  const item=(pg,icon,label,extra,cls)=>`<button type="button"${cls?` class="${cls}"`:''} data-pg="${pg}" aria-current="${view===pg}"><span class="pn-ic">${icon}</span><span class="pn-l">${label}</span>${extra||''}</button>`;
  return `<div class="pg-top pg-brand"><span class="brand-tile"><img src="${LOGO}" alt=""></span><div class="wh-t"><b>${site?site+' ':''}Support</b><small>${status}</small></div></div>
    <div class="pg-side-in">
      <nav class="pg-nav" aria-label="Support">
        ${cust?item('home',I.plus,'Open a ticket','','pg-nav-new'):item('home',I.headset,'Support')}
        ${gcOn?item('general',I.chats,'General Chat',S.gcUnread&&view!=='general'?`<span class="count">${S.gcUnread>99?'99+':S.gcUnread}</span>`:''):''}
        ${cust?item('history',I.archive,'Past tickets',past.length?`<span class="pg-n">${past.length}</span>`:''):''}
        ${me&&me.staff&&S.cfg.desk?`<a href="${esc(S.cfg.desk)}" target="_blank" rel="noopener"><span class="pn-ic">${I.inbox}</span><span class="pn-l">Support desk</span>${S.deskUnread?`<span class="count">${S.deskUnread}</span>`:`<span class="pg-ext">${I.external}</span>`}</a>`:''}
      </nav>
      ${cust?`<section class="pg-sec"><h4><span>Active tickets</span><span class="w-count">${act.length}</span></h4>${act.length?act.map(sideRow).join(''):`<p class="pg-empty">Nothing open right now. Your active tickets show up here.</p>`}</section>`:''}
      ${!me?`<section class="pg-sec pg-signin"><p>Sign in to open a ticket and to see your tickets.</p><a class="btn btn-primary btn-block" href="${esc(LOGIN)}">Sign in${I.arrowR}</a></section>`:''}
    </div>
    <p class="pg-private">${I.lock}<span>Only you and the support team can read your tickets</span></p>`;
}
function infoHTML(){
  const on=S.team.online||[],hl=S.cfg&&S.cfg.hoursList,gcOn=!!(S.cfg&&S.cfg.gc),rt=esc((S.cfg&&S.cfg.replyTime)||'a few minutes');
  const names=on.map(s=>s.name),who=names.length>1?names.slice(0,-1).join(', ')+' and '+names[names.length-1]:names[0];
  const title=on.length?'Support is online':offHours()?'Support is offline':'Support is away';
  const sub=on.length?`<i class="live"></i>${esc(who)} ${on.length>1?'are':'is'} here`:offHours()?`<i class="live off"></i>Back ${esc(backLabel(S.team.hours.next))}`:`<i class="live off"></i>We reply here and by email`;
  return `<div class="pg-top pg-team"><div class="wh-t"><b>${title}</b><small>${sub}</small></div>${on.length?`<span class="stack">${on.slice(0,4).map(s=>avatar(s,'sm',true)).join('')}</span>`:''}</div>
    <div class="pg-info-in">
      ${hl?`<section class="pg-card"><h4>${I.clock}<span>Support hours</span><small>${esc(hl.tz)}</small></h4><div class="pg-hours">${hl.days.map(d=>`<div${d.today?' class="today"':''}><span>${esc(d.day)}${d.today?' · today':''}</span><b>${esc(d.text)}</b></div>`).join('')}</div></section>`:''}
      <section class="pg-card"><h4>${I.info}<span>Good to know</span></h4><ul class="pg-facts">
        <li>${I.bolt}<span><b>Typical reply ${rt}</b>Here in the chat, and by email when you are away</span></li>
        <li>${I.image}<span><b>Screenshots help</b>Send a picture of the error right in the ticket</span></li>
        ${S.cfg&&S.cfg.transcript?`<li>${I.mail}<span><b>A copy by email</b>The whole ticket is emailed to you when it is closed</span></li>`:''}
      </ul></section>
      ${gcOn&&S.wTab!=='general'?`<button type="button" class="pg-card pg-gc" data-pg="general"><span class="pl-ic">${I.chats}</span><span class="sc-t"><b>General Chat</b><span>Talk with the community</span></span><span class="pl-go">${I.chevR}</span></button>`:''}
    </div>`;
}
/* Home of the page = the form for a new conversation, right away (no extra click) */
function pageFormHTML(){
  const topics=(S.cfg&&S.cfg.topics)||[];
  return `<form class="pg-form" id="new-form" novalidate>
    <div class="pg-step"><span>1</span><b>What do you need help with?</b></div>
    <div class="topic-grid" role="group" aria-label="Topic">${topics.map(tp=>`<button type="button" class="topic-card" data-v="${esc(tp.title)}" aria-pressed="false"><span class="tc-ic">${I[tp.icon]||I.dots}</span><b>${esc(tp.title)}</b>${tp.desc?`<small>${esc(tp.desc)}</small>`:''}<span class="tc-check">${I.check}</span></button>`).join('')}</div>
    <div class="pg-step"><span>2</span><b><label for="new-msg">Describe the problem</label></b></div>
    <div class="ta"><textarea id="new-msg" maxlength="2000" placeholder="Which product, and what's going wrong? e.g. The Fivem spoofer closes right after login."></textarea><span class="counter" id="new-count">0 / 2000</span></div>
    <div class="pg-form-f"><p class="w-tip">${I.image}<span>You can add screenshots right after sending.</span></p><button class="btn btn-primary btn-lg" id="new-send" type="submit" disabled>Send to support${I.arrowR}</button></div>
  </form>`;
}
function mountPageHome(body){
  const act=activeList(),max=(S.cfg&&S.cfg.maxOpen)||3,full=act.length>=max,key='phome:'+(full?'full':'form');
  if(body.dataset.key!==key){
    body.dataset.key=key;body._h=null;
    body.innerHTML=`<div class="w-scroll"><div class="pg-home">
      <div class="pg-hero"><h1>Hi ${esc(S.me.name)},<br><span>how can we help?</span></h1><p>Pick a topic, describe the problem and the team replies right here${S.cfg&&S.cfg.transcript?'. You also get a copy by email':''}.</p></div>
      ${full?`<section class="pg-full"><div class="limit-note">${I.info}<span>You already have ${act.length} open ticket${act.length>1?'s':''}, the most you can have at the same time. Continue in ${act.length>1?'one of them':'it'} and the team will get back to you.</span></div><div class="cv-list" id="pg-full-list"></div></section>`:pageFormHTML()}
    </div></div>`;
    if(!full)bindNew(body);
  }
  if(full)paint($('#pg-full-list',body),act.map(t=>convRow(t,false)).join(''));
}
/* Past conversations get their own screen, with search and months */
function mountPageHistory(body){
  if(body.dataset.key!=='phist'){
    body.dataset.key='phist';body._h=null;
    body.innerHTML=`<div class="w-scroll"><div class="pg-hist"><label class="search pg-search">${I.search}<input type="text" id="pg-q" placeholder="Search by topic, #number or message" aria-label="Search past tickets"></label><div id="pg-hist-list"></div></div></div>`;
    const q=$('#pg-q',body);q.value=S.histQ||'';
    q.addEventListener('input',()=>{S.histQ=q.value;paintHist(body);});
  }
  paintHist(body);
}
function paintHist(body){
  const all=closedList(),q=(S.histQ||'').trim().toLowerCase().replace(/^#/,'');
  const list=q?all.filter(t=>t.topic.toLowerCase().includes(q)||String(t.id).includes(q)||(t.preview||'').toLowerCase().includes(q)):all;
  if(!list.length){paint($('#pg-hist-list',body),`<div class="empty"><span class="e-ic">${q?I.search:I.archive}</span><b>${q?'No results':'No past tickets'}</b><span>${q?'Try a topic, a ticket number or a word from the ticket.':'Closed tickets show up here.'}</span></div>`);return;}
  const groups=[];
  list.forEach(t=>{const m=monthLabel(t.updated||t.lastAt);let g=groups[groups.length-1];if(!g||g.m!==m){g={m,rows:[]};groups.push(g);}g.rows.push(t);});
  paint($('#pg-hist-list',body),groups.map(g=>`<section class="w-card"><header><h3>${esc(g.m)}</h3><span class="w-count">${g.rows.length}</span></header><div class="cv-list">${g.rows.map(t=>convRow(t,true)).join('')}</div></section>`).join(''));
}
function pageGuestHTML(){
  return `<div class="w-scroll"><div class="pg-home">
    <div class="pg-hero"><h1>Hi there,<br><span>how can we help?</span></h1>
      <p>Sign in to chat with the team. Your tickets are linked to your account, so we can check your orders and reply even after you leave the site.</p></div>
    <a class="start-card" href="${esc(LOGIN)}"><span class="sc-t"><b>Sign in to contact support</b><span>It only takes a moment</span></span><span class="start-go">${I.arrowR}</span></a>
    ${S.cfg&&S.cfg.gc?`<button type="button" class="past-link" data-pg="general"><span class="pl-ic">${I.chats}</span><span class="sc-t"><b>General Chat</b><span>Read what the community is talking about</span></span><span class="pl-go">${I.chevR}</span></button>`:''}
  </div></div>`;
}/* The site's Support buttons (links to /support/) open the support page instead */
function hookSupportLinks(){
  if(MODE!=='widget'||!S.cfg||!S.cfg.pageLinks||!S.cfg.pageUrl)return;
  let support;try{support=new URL('support/',S.cfg.siteUrl||(location.origin+'/'));}catch(_){return;}
  const page=S.cfg.pageUrl;
  /* the support page already lives at /support/: the links are right as they are */
  try{if(new URL(page,location.href).pathname===support.pathname)return;}catch(_){}
  const match=a=>{try{const u=new URL(a.getAttribute('href')||'',location.href),p=u.pathname.endsWith('/')?u.pathname:u.pathname+'/';return u.origin===support.origin&&p===support.pathname&&!u.search;}catch(_){return false;}};
  const fix=()=>document.querySelectorAll('a[href]').forEach(a=>{if(match(a))a.setAttribute('href',page+(a.hash||''));});
  fix();setTimeout(fix,1500);
  document.addEventListener('click',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(a&&match(a)){e.preventDefault();location.href=page;}},true);
}
function newHTML(){
  const topics=(S.cfg&&S.cfg.topics)||[];
  return `<div class="w-scroll"><form class="w-new" id="new-form" novalidate>
    <div class="field"><span class="flabel">What do you need help with?</span><div class="topic-grid" role="group" aria-label="Topic">${topics.map(tp=>`<button type="button" class="topic-card" data-v="${esc(tp.title)}" aria-pressed="false"><span class="tc-ic">${I[tp.icon]||I.dots}</span><b>${esc(tp.title)}</b>${tp.desc?`<small>${esc(tp.desc)}</small>`:''}<span class="tc-check">${I.check}</span></button>`).join('')}</div></div>
    <div class="field"><label class="flabel" for="new-msg">Describe the problem</label><div class="ta"><textarea id="new-msg" maxlength="2000" placeholder="Which product, and what's going wrong? e.g. The Fivem spoofer closes right after login."></textarea><span class="counter" id="new-count">0 / 2000</span></div><p class="w-tip">${I.image}<span>You can add screenshots right after sending.</span></p></div>
    <button class="btn btn-primary btn-lg btn-block" id="new-send" type="submit" disabled>Send to support${I.arrowR}</button>
  </form></div>`;
}
function bindNew(body){
  const f=$('#new-form',body),msg=$('#new-msg',body),send=$('#new-send',body),cnt=$('#new-count',body);
  msg.value=S.drafts.newmsg||'';
  const chk=()=>{send.disabled=!(S.draftTopic&&msg.value.trim().length>=4)||f.classList.contains('busy');cnt.textContent=`${msg.value.length} / 2000`;};
  $$('.topic-card',body).forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.v===S.draftTopic)));
  chk();
  $('.topic-grid',body).addEventListener('click',e=>{
    const b=e.target.closest('[data-v]');if(!b)return;S.draftTopic=b.dataset.v;
    $$('.topic-card',body).forEach(x=>x.setAttribute('aria-pressed',String(x===b)));chk();
  });
  msg.addEventListener('input',()=>{S.drafts.newmsg=msg.value;chk();});
  f.addEventListener('submit',async e=>{
    e.preventDefault();if(send.disabled)return;
    f.classList.add('busy');chk();
    try{
      const r=await api('ticket_create',null,{topic:S.draftTopic,body:msg.value.trim(),page:location.pathname+location.search});
      S.drafts.newmsg='';S.draftTopic=null;sentSound();
      if(r.tickets)S.tickets=r.tickets;
      S.thread=r.ticket;S.wTicket=r.ticket.id;S.wScreen='conv';S.wFrom=null;LS.set('ticket',r.ticket.id);
      if(PAGE)S.pgFocus=true;
      renderWidget();poke();
    }catch(err){toastErr(err);}
    finally{f.classList.remove('busy');chk();}
  });
}
function wConv(body){
  const t=S.thread&&S.thread.id===S.wTicket?S.thread:null;
  if(!t){if(body.dataset.key!=='load'){body.dataset.key='load';body.innerHTML=`<div class="loading"><span class="spin"></span>Loading the ticket…</div>`;}return;}
  if(t.gone){
    if(body.dataset.key!=='gone'){body.dataset.key='gone';body.innerHTML=`<div class="empty"><span class="e-ic">${I.info}</span><b>Ticket not found</b><span>It may have been removed. Go back to see your other tickets.</span></div>`;}
    LS.set('ticket',null);return;
  }
  const closed=t.status==='closed',key=`conv:${t.id}:${closed?1:0}`;
  if(body.dataset.key!==key){
    body.dataset.key=key;
    body.innerHTML=`<div class="thread" id="w-thread"></div>${closed?'<div id="w-rate"></div>':composerHTML('w-comp','Write a message…',`${I.mail}<span>We'll also email you if you're away</span>`,true)}`;
    const form=$('#w-comp',body);
    if(!closed){form.dataset.ticket=t.id;bindComposer(form,{key:'w'+t.id,typing:'t'+t.id,onSend:p=>custSend(t.id,p)});renderReplyBar(form);}
    $('#w-thread',body).addEventListener('click',e=>threadClick(e,t.id,$('#w-comp',body)));
  }
  paintThread($('#w-thread',body),t,'cust');
  if(closed)renderRate(t,$('#w-rate',body));
}
async function custSend(id,p){
  const r=await api('ticket_send',null,{ticket:id,body:p.body,image:p.image,reply:replyFor(id)});
  clearReply(id,$('#w-comp'));
  sentSound();
  applyTicketResult(r);
}
function applyTicketResult(r){
  if(r.tickets)S.tickets=r.tickets;
  if(r.ticket&&r.ticket.id===S.wTicket)S.thread=r.ticket;
  renderWidget();
}
/* End of a closed conversation: one card that sends the customer to the reviews page (no star rating) */
function renderRate(t,el){
  const a=t.assigned,rev=S.cfg&&S.cfg.reviewUrl;
  const html=`<div class="review-card"><div class="rv-row"><span class="rv-ic">${I.check}</span><span class="rv-t"><b>This ticket is closed</b><span>${a?`Thanks for chatting with ${esc(a.name)}.`:'Thanks for contacting us.'}${S.cfg&&S.cfg.transcript?' A copy was sent to your email.':''}</span></span></div>
    ${rev?`<a class="btn btn-primary btn-block rv-go" href="${esc(rev)}" target="_blank" rel="noopener">${I.star}Leave a review${I.external}</a><p class="rv-note">Happy with the help? A short review on our reviews page helps us a lot.</p>`:''}
    <button type="button" class="link-btn rv-reopen" data-reopen>${I.refresh}Still need help? Reopen the ticket</button></div>`;
  paint(el,html);
  el.onclick=async e=>{
    if(!e.target.closest('[data-reopen]'))return;
    try{applyTicketResult(await api('ticket_reopen',null,{ticket:t.id}));}
    catch(err){toastErr(err);}
  };
}

/* ---------- General Chat (widget and desk) ---------- */
const gcStaff=()=>!!(S.me&&S.me.staff);
function mountGC(c,ctx){
  const g=S.gc;
  if(!g){if(c.dataset.gk!=='load'){c.dataset.gk='load';c.innerHTML=`<div class="loading"><span class="spin"></span>Loading the chat…</div>`;}return;}
  if(g.locked){if(c.dataset.gk!=='locked'){c.dataset.gk='locked';c.innerHTML=`<div class="gc-wrap"><div class="gc"><div class="empty"><span class="e-ic">${I.lock}</span><b>Sign in to join the General Chat</b><span>Members can read and write here.</span><a class="btn btn-primary" href="${esc(LOGIN)}">Sign in${I.arrowR}</a></div></div></div>`;}return;}
  const staff=gcStaff(),key='gc:'+(S.me?S.me.id:0)+':'+ctx;
  if(c.dataset.gk!==key){
    c.dataset.gk=key;c.dataset.sig='';
    const slow=(S.cfg&&S.cfg.slow)||0;
    const hint=staff?`${I.shield}<span>Posting as staff</span>`:(slow?`${I.clock}<span>Slow mode · ${slow}s</span>`:'');
    c.innerHTML=`<div class="gc-wrap"><div class="gc">
      ${ctx==='desk'?`<header class="gc-head"><span class="gc-hash">#</span><div class="wh-t"><b>general</b><small><i class="live"></i><span class="gc-online-n">Public room</span>${slow?` · members have a ${slow}s slow mode`:''}</small></div><span class="status open">Live</span></header>`:''}
      <div class="gc-banner">${I.megaphone}<p>${staff?'<b>You are moderating.</b> Hover a message to delete it or mute its author.':'<b>Public chat.</b> Everyone can read it. Need help or having a problem with one of your orders? Use <button type="button" data-gto>Support</button>.'}</p>${S.me&&S.me.admin?`<button type="button" class="gc-clear-btn" data-gclear title="Delete every message for everyone">${I.trash}<span>Clear chat</span></button>`:''}</div>
      ${S.me&&S.me.admin?`<div class="t-del gc-clear-bar" hidden>${I.trash}<span><b>Clear the whole chat?</b> Every message is deleted for everyone. This cannot be undone.</span><button type="button" class="btn btn-secondary btn-sm" data-gclear-x>Cancel</button><button type="button" class="btn btn-danger btn-sm" data-gclear-ok>Clear chat</button></div>`:''}
      <div class="gc-msgs" role="log" aria-live="polite"></div>
      <div class="gc-muted" hidden></div>
      ${S.me?composerHTML('gc-comp-'+ctx,staff?'Message #general as staff…':'Message everyone…',hint,false):`<div class="gc-signin"><span>Sign in to write in the chat.</span><a class="btn btn-primary btn-sm" href="${esc(LOGIN)}">Sign in</a></div>`}
    </div>${ctx==='desk'?'<aside class="gc-online" aria-label="Online"></aside>':''}</div>`;
    if(S.me)bindComposer($('.composer',c),{key:'gc',typing:'gc',onSend:gcSend});
    $('.gc-wrap',c).addEventListener('click',e=>gcClick(e,c,ctx));
  }
  patchGC(c,ctx);
}
async function gcSend(p){
  const r=await api('gc_send',null,{body:p.body});
  sentSound();
  if(r.gc)mergeGC(r.gc);
  render();
}
function patchGC(c,ctx){
  const g=S.gc,box=$('.gc-msgs',c);if(!box||!g||g.locked)return;
  const sig=[g.rev,(g.typing||[]).map(x=>x.id).join(','),g.muted,S.gcQuick,S.gcMenu,JSON.stringify((g.online||[]).map(x=>[x.id,x.online,x.muted]))].join('|');
  if(c.dataset.sig!==sig){
    c.dataset.sig=sig;
    const stick=!box.dataset.init||nearBottom(box);
    const ty=(g.typing||[])[0];
    box.innerHTML=(g.msgs&&g.msgs.length?gcRows(g.msgs):`<div class="empty"><span class="e-ic">${I.chat}</span><b>No messages yet</b><span>Be the first to say hi.</span></div>`)+(ty?`<div class="gm"><div class="gm-gut">${avatar(ty,'sm')}</div><div class="gm-main"><div class="typing-line"><span class="typing-bubble small"><i></i><i></i><i></i></span>${esc(ty.name)} is typing…</div></div></div>`:'');
    if(stick&&box.clientHeight){box.scrollTop=box.scrollHeight;box.dataset.init='1';}
    const muted=S.me?(g.muted||0):0,mb=$('.gc-muted',c),comp=$('.composer',c);
    if(mb){mb.hidden=!muted;if(muted)mb.innerHTML=`${I.mute}<div><b>You're muted</b><span>A moderator muted you until ${esc(fmt(muted))}. You can still read the chat.</span></div>`;}
    if(comp)comp.hidden=!!muted;
    const on=$('.gc-online',c);if(on&&g.online)on.innerHTML=onlineHTML(g.online);
    const n=$('.gc-online-n',c);if(n&&g.online)n.textContent=`${g.online.filter(x=>x.online).length} online`;
  }
  if(g.msgs&&g.msgs.length){const last=g.msgs[g.msgs.length-1].id;if(S.gcSeen==null||last>S.gcSeen){S.gcSeen=last;LS.set('gcseen',last);}}
  S.gcUnread=0;
}
function mentionize(html,names){
  if(S.me)names.add(S.me.name.toLowerCase());
  return html.replace(/(^|[\s>(])@([\p{L}\p{N}_.\-]{2,30})/gu,(all,pre,n)=>{const c=n.replace(/[.\-]+$/,''),tail=n.slice(c.length);return names.has(c.toLowerCase())?`${pre}<span class="mention">@${esc(c)}</span>${tail}`:all;});
}
function gcRows(msgs){
  const me=S.me?S.me.id:0,staff=gcStaff(),myName=S.me?'@'+S.me.name.toLowerCase():null;
  const names=new Set(msgs.map(m=>m.author&&m.author.name?m.author.name.toLowerCase():'').filter(Boolean));
  const emoji=(S.cfg&&S.cfg.emoji)||[];
  let h='',prev=null;
  for(const m of msgs){
    const anim=fresh('g'+m.id,m.t)?' enter':'';
    if(m.type==='mute'||m.type==='unmute'){
      const mute=m.type==='mute',mins=+m.body||10,span=mins>=1440?'24 hours':mins>=60?'1 hour':mins+' minutes';
      h+=`<div class="gm-sys${mute?'':' ok'}${anim}">${mute?I.mute:I.check}<span><b>${esc(m.target?m.target.name:'A member')}</b> ${mute?`was muted for ${span} by`:'was unmuted by'} <b>${esc(m.author?m.author.name:'Staff')}</b></span><time>${fmt(m.t)}</time></div>`;
      prev=null;continue;
    }
    const p=m.author||{id:0,name:'Deleted member',kind:'member'},own=!!me&&p.id===me,cont=!!prev&&prev.author&&prev.author.id===p.id&&m.t-prev.t<300;
    const mentioned=!own&&!m.deleted&&!!myName&&(m.body||'').toLowerCase().includes(myName);
    const reacts=(m.react||[]).filter(r=>r.n>0).map(r=>`<button type="button" class="react${r.me?' mine':''}" data-gr="${esc(r.e)}" data-id="${m.id}" aria-label="${esc(r.e)} ${r.n}">${esc(r.e)}<span>${r.n}</span></button>`).join('');
    const canMute=staff&&!own&&p.kind!=='staff'&&p.id>0,canDel=staff||own;
    /* members can report other members' messages; staff see the count and can dismiss it */
    const canReport=!staff&&!own&&p.kind!=='staff'&&p.id>0,flagged=staff&&m.reports>0;
    const report=canReport?`<button type="button" data-ga="report" data-id="${m.id}" aria-label="${m.reported?'Reported':'Report this message'}" title="${m.reported?'You reported this message':'Report to the team'}"${m.reported?' disabled class="done"':''}>${I.flag}</button>`:'';
    const dismiss=flagged?`<button type="button" data-ga="unreport" data-id="${m.id}" aria-label="Dismiss the reports" title="Dismiss the reports">${I.check}</button>`:'';
    const tools=(m.deleted||!S.me)?'':`<div class="gm-tools"><button type="button" data-gq="${m.id}" aria-label="Add reaction" title="React">${I.smile}</button>${own?'':`<button type="button" data-ga="reply" data-id="${m.id}" aria-label="Reply" title="Reply">${I.reply}</button>`}${report}${canMute||canDel||dismiss?'<span class="sep"></span>':''}${dismiss}${canMute?`<button type="button" data-ga="mute" data-id="${m.id}" aria-label="Mute this member" title="Mute">${I.mute}</button>`:''}${canDel?`<button type="button" class="danger" data-ga="del" data-id="${m.id}" aria-label="Delete message" title="Delete">${I.trash}</button>`:''}</div>`;
    const quick=S.gcQuick===m.id?`<div class="quick">${emoji.map(e=>`<button type="button" data-gr="${esc(e)}" data-id="${m.id}" aria-label="React ${esc(e)}">${esc(e)}</button>`).join('')}</div>`:'';
    const menu=S.gcMenu===m.id?`<div class="menu"><div class="menu-h">Mute ${esc(p.name)}</div><button type="button" data-gm="10" data-member="${p.id}">${I.clock}For 10 minutes</button><button type="button" data-gm="60" data-member="${p.id}">${I.clock}For 1 hour</button><button type="button" data-gm="1440" data-member="${p.id}">${I.clock}For 24 hours</button></div>`:'';
    const content=m.deleted?`<div class="gm-t del">${I.trash}${m.delSelf?'Message deleted':'Message removed by staff'}</div>`:`<div class="gm-t">${mentionize(rich(m.body),names)}</div>`;
    const flag=flagged?`<div class="gm-flag">${I.flag}<span>Reported by ${m.reports} member${m.reports>1?'s':''}</span></div>`:'';
    h+=`<div class="gm${cont?' cont':''}${mentioned?' me-m':''}${flagged?' flagged':''}${quick||menu?' picking':''}${anim}"><div class="gm-gut">${cont?`<time>${fmt(m.t)}</time>`:avatar(p,'sm')}</div><div class="gm-main">${cont?'':`<div class="gm-h"><span class="gm-n ${esc(p.kind)}">${esc(p.name)}</span>${roleBadge(p)}<time>${fmt(m.t)}</time></div>`}${content}${flag}${reacts?`<div class="reacts">${reacts}</div>`:''}</div>${tools}${quick}${menu}</div>`;
    prev=m;
  }
  return h;
}
function onlineHTML(list){
  const groups=[['Staff','staff'],['VIP','vip'],['Members','member']].map(([l,k])=>[l,list.filter(p=>p.kind===k)]).filter(([,a])=>a.length);
  if(!groups.length)return `<h4><span>Online</span><span>0</span></h4><p class="gc-guests">Nobody else is here right now.</p>`;
  return groups.map(([label,arr])=>`<h4><span>${label}</span><span>${arr.length}</span></h4>${arr.map(p=>{
    const sub=p.muted?`Muted until ${fmt(p.muted)}`:(S.me&&p.id===S.me.id)?'You':p.online?(p.kind==='staff'?(p.role||'Staff'):'Online'):'Offline';
    return `<div class="ou"><button type="button" class="ou-b" data-mn="${esc(p.name)}" title="Mention ${esc(p.name)}">${avatar(p,'sm',p.online)}<span class="ou-n"><span class="gm-n ${esc(p.kind)}">${esc(p.name)}</span><small class="${p.muted?'m':''}">${esc(sub)}</small></span></button>${p.muted?`<button type="button" class="unm" data-unmute="${p.id}">Unmute</button>`:''}</div>`;
  }).join('')}`).join('');
}
async function gcAction(action,data,okMsg,icon){
  try{const r=await api(action,null,data);if(r.gc)mergeGC(r.gc);if(okMsg)toast(okMsg,icon);}
  catch(err){toastErr(err);}
  render();
}
function gcClick(e,c,ctx){
  if(e.target.closest('[data-gto]')){S.wTab='support';S.wScreen='home';LS.set('tab','support');renderWidget();poke();return;}
  const cb=$('.gc-clear-bar',c);
  if(e.target.closest('[data-gclear]')){if(cb)cb.hidden=!cb.hidden;return;}
  if(e.target.closest('[data-gclear-x]')){if(cb)cb.hidden=true;return;}
  if(e.target.closest('[data-gclear-ok]')){if(cb)cb.hidden=true;S.gcQuick=null;S.gcMenu=null;gcAction('gc_clear',{},'Chat cleared for everyone','trash');return;}
  const q=e.target.closest('[data-gq]');
  if(q){const id=+q.dataset.gq;S.gcQuick=S.gcQuick===id?null:id;S.gcMenu=null;patchGC(c,ctx);return;}
  const rb=e.target.closest('[data-gr]');
  if(rb){S.gcQuick=null;gcAction('gc_react',{msg:rb.dataset.id,emoji:rb.dataset.gr});return;}
  const mb=e.target.closest('[data-gm]');
  if(mb){S.gcMenu=null;gcAction('gc_mute',{member:mb.dataset.member,minutes:mb.dataset.gm},'Member muted','mute');return;}
  const b=e.target.closest('[data-ga]');
  if(b){
    const m=((S.gc&&S.gc.msgs)||[]).find(x=>x.id===+b.dataset.id);if(!m)return;
    const k=b.dataset.ga;
    if(k==='reply'){const ta=$('.composer textarea',c);if(ta&&m.author)insertAt(ta,'@'+m.author.name+' ');return;}
    if(k==='mute'){S.gcMenu=S.gcMenu===m.id?null:m.id;S.gcQuick=null;patchGC(c,ctx);return;}
    if(k==='del'){const self=!!S.me&&!!m.author&&m.author.id===S.me.id;gcAction('gc_delete',{msg:m.id},self?'Message deleted':'Message removed','trash');return;}
    if(k==='report'){if(m.reported)return;gcAction('gc_report',{msg:m.id},'Thanks, the team will take a look','flag');return;}
    if(k==='unreport'){gcAction('gc_report_clear',{msg:m.id},'Reports dismissed','check');return;}
  }
  const un=e.target.closest('[data-unmute]');
  if(un){gcAction('gc_unmute',{member:un.dataset.unmute},'Member can write again');return;}
  const mn=e.target.closest('[data-mn]');
  if(mn){const ta=$('.composer textarea',c);if(ta)insertAt(ta,'@'+mn.dataset.mn+' ');}
}
function mergeGC(g){
  if(g.locked){S.gc={locked:true};return;}
  if(g.same&&S.gc&&!S.gc.locked&&S.gc.msgs){S.gc.rev=g.rev;S.gc.typing=g.typing;S.gc.muted=g.muted;if(g.online)S.gc.online=g.online;}
  else S.gc=g;
  if(S.me)S.me.muted=g.muted||0;
}
ROOT.addEventListener('click',e=>{
  if((S.gcQuick||S.gcMenu)&&!e.target.closest('.quick,.menu,[data-gq],[data-ga="mute"]')){S.gcQuick=null;S.gcMenu=null;render();}
});

/* ---------- support desk ---------- */
const TITLE=document.title;
const TABS=[['open','Open'],['mine','Mine'],['waiting','Waiting'],['closed','Closed']];
const since=s=>{const a=ago(s);return a==='now'?'just now':(/^\d+[mhd]$/.test(a)?a+' ago':a);};
function mountDesk(){
  const saved=+LS.get('desksel',0)||null;
  if(saved){S.sel=saved;S.showConv=true;}
  ROOT.innerHTML=`<div class="desk">
    <div class="desk-top">
      <div class="desk-brand"><img class="logo-img" src="${LOGO}" alt=""><div><b>Support desk</b><small id="desk-site"></small></div></div>
      <div class="seg desk-tabs" role="group" aria-label="Section">
        <button type="button" data-dt="tickets" aria-pressed="true">${I.inbox}Support tickets<span class="count" id="dt-t" hidden></span></button>
        <button type="button" data-dt="general" aria-pressed="false">${I.chats}General Chat<span class="count" id="dt-g" hidden></span></button>
        <button type="button" data-dt="stats" aria-pressed="false" hidden>${I.chart}Stats</button>
      </div>
      <div class="sp"></div>
      <button type="button" class="ibtn snd" id="ntf" aria-pressed="false" title="Desktop alerts" aria-label="Desktop alerts">${I.bellOff}</button>
      <button type="button" class="ibtn snd" id="snd" aria-pressed="${S.sound}" title="Sound for new messages" aria-label="Sound for new messages">${I.volume}</button>
      <button type="button" class="avail" id="avail" role="switch" aria-checked="true" title="Your availability"><span class="sw"></span><span id="avail-t">Online</span></button>
      <span class="me-pill" id="me-pill"></span>
      <a class="link-out" href="${esc(HOME)}">${I.arrowL}<span>Back to site</span></a>
    </div>
    <div id="desk-conn"></div>
    <div class="desk-in" id="desk-in">
      <aside class="inbox" aria-label="Inbox">
        <div class="inbox-h">
          <div class="inbox-title"><h2>Inbox</h2><span id="inbox-n"></span></div>
          <label class="search">${I.search}<input id="q" type="text" placeholder="Search name, topic or #ticket" aria-label="Search conversations"><kbd>/</kbd></label>
        </div>
        <div class="ftabs" id="tabs" role="tablist" aria-label="Filter"></div>
        <div class="tlist" id="tlist"><div class="loading"><span class="spin"></span></div></div>
      </aside>
      <section class="conv" id="conv" aria-label="Conversation"></section>
      <aside class="cust" id="cust" aria-label="Customer details"></aside>
    </div>
    <div class="desk-gc" id="desk-gc" hidden></div>
    <div class="desk-stats" id="desk-stats" hidden></div>
  </div>`;
  $('.desk-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-dt]');if(!b||b.dataset.dt===S.deskTab)return;S.deskTab=b.dataset.dt;S.gcQuick=null;S.gcMenu=null;if(S.deskTab==='stats')loadStats();render();poke();});
  $('#snd').addEventListener('click',()=>{S.sound=!S.sound;LS.set('sound',S.sound);render();if(S.sound)beep();});
  $('#ntf').addEventListener('click',toggleNotify);
  $('#desk-stats').addEventListener('click',e=>{
    const d=e.target.closest('[data-sd]');if(d){S.statsDays=+d.dataset.sd;LS.set('statsdays',S.statsDays);loadStats();render();return;}
    if(e.target.closest('[data-st-refresh]'))loadStats();
  });
  bindStatsHover();
  $('#avail').addEventListener('click',async()=>{
    try{const r=await api('desk_away',null,{away:S.away?0:1});S.away=!!r.away;if(r.team)S.team=r.team;toast(S.away?'You are away · customers see that the team will reply by email':'You are online',S.away?'clock':'check');}
    catch(err){toastErr(err);}
    render();
  });
  $('#tlist').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(b)selectTicket(+b.dataset.t);});
  $('#tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;S.staffTab=b.dataset.tab;S.q='';$('#q').value='';renderInbox();});
  $('#q').addEventListener('input',e=>{S.q=e.target.value;renderInbox();});
  $('#cust').addEventListener('click',e=>{if(e.target.closest('[data-cp="close"]')){S.showCust=false;render();}});
  document.addEventListener('keydown',e=>{
    if(e.key!=='/'||S.deskTab!=='tickets')return;
    const a=shadow.activeElement||document.activeElement;
    if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return;
    e.preventDefault();$('#q').focus();
  });
  ROOT.addEventListener('click',e=>{const cp=$('#canned-pop');if(cp&&!cp.hidden&&!e.target.closest('#s-comp'))cp.hidden=true;});
}
function selectTicket(id){
  if(S.sel!==id){resetTools();S.sel=id;S.thread=null;S.customer=null;S.custFor=0;S.mode='reply';LS.set('desksel',id);}
  S.showConv=true;S.showCust=false;render();poke();
}
function renderDesk(){
  if(!S.booted)return;
  $('#desk-site').textContent=(S.cfg&&S.cfg.site)||'';
  $('#me-pill').innerHTML=S.me?`${avatar(S.me,'sm',true)}<span>${esc(S.me.name)}</span>${roleBadge(S.me)}`:'';
  $('#avail').setAttribute('aria-checked',String(!S.away));$('#avail-t').textContent=S.away?'Away':'Online';
  $('#snd').setAttribute('aria-pressed',String(S.sound));
  const gcOn=!!(S.cfg&&S.cfg.gc),admin=!!(S.me&&S.me.admin);
  if(!gcOn&&S.deskTab==='general')S.deskTab='tickets';
  if(!admin&&S.deskTab==='stats')S.deskTab='tickets';
  $('[data-dt="general"]').hidden=!gcOn;
  $('[data-dt="stats"]').hidden=!admin;
  $$('[data-dt]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dt===S.deskTab)));
  const nb=$('#ntf');nb.setAttribute('aria-pressed',String(notifyOn()));nb.innerHTML=notifyOn()?I.bell:I.bellOff;nb.title=notifyOn()?'Desktop alerts are on':'Turn on desktop alerts';
  setBadge($('#dt-t'),S.deskUnread);setBadge($('#dt-g'),S.deskTab==='general'?0:S.gcUnread);
  paint($('#desk-conn'),(S.conn?'':`<div class="conn">${I.alert}Connection lost · reconnecting…</div>`)+(S.cfg&&!S.cfg.enabled?`<div class="deskoff">The chat is turned off for customers in the AdminCP, so only staff can see it right now.</div>`:''));
  const isGC=S.deskTab==='general',isStats=S.deskTab==='stats';
  $('#desk-in').hidden=isGC||isStats;$('#desk-gc').hidden=!isGC;$('#desk-stats').hidden=!isStats;
  if(isGC){mountGC($('#desk-gc'),'desk');}
  else if(isStats){renderStats();}
  else{renderConv();renderInbox();renderCust();}
  const d=$('#desk-in');d.classList.toggle('show-conv',S.showConv);d.classList.toggle('show-cust',S.showCust);
  document.title=(S.deskUnread?`(${S.deskUnread}) `:'')+TITLE;
}
function renderInbox(){
  const ib=S.inbox;if(!ib||!ib.list)return;
  const me=S.me?S.me.id:0,list=ib.list,c={open:0,mine:0,waiting:0,closed:0};
  list.forEach(t=>{c[t.status]=(c[t.status]||0)+1;if(t.assigned&&t.assigned.id===me&&t.status!=='closed')c.mine++;});
  const q=S.q.trim().toLowerCase().replace(/^#/,'');
  paint($('#tabs'),TABS.map(([k,l])=>`<button type="button" role="tab" data-tab="${k}" aria-selected="${!q&&S.staffTab===k}">${l}<span class="n">${c[k]||0}</span></button>`).join(''));
  $('#inbox-n').textContent=`${(c.open||0)+(c.waiting||0)} active`;
  const online=new Set(ib.online||[]);
  const rows=(q?list.filter(t=>t.customer.name.toLowerCase().includes(q)||String(t.id).includes(q)||t.topic.toLowerCase().includes(q))
    :list.filter(t=>S.staffTab==='mine'?(t.assigned&&t.assigned.id===me&&t.status!=='closed'):t.status===S.staffTab))
    .slice().sort((a,b)=>(b.unread>0)-(a.unread>0)||(b.lastAt||b.updated)-(a.lastAt||a.updated));
  paint($('#tlist'),rows.length?rows.map(t=>tkRow(t,online,me)).join(''):emptyInbox(q?'search':S.staffTab));
}
function tkRow(t,online,me){
  const waiting=t.status==='open'&&t.lastFrom==='cust',wm=waiting?Math.max(0,Math.floor((nowSec()-t.lastAt)/60)):0;
  const sla=waiting?`<span class="sla${wm>=15?' late':wm>=5?' warn':''}" title="Waiting for a reply">${I.clock}${wm<1?'<1m':wm<60?wm+'m':Math.floor(wm/60)+'h'}</span>`:'';
  const who=t.lastFrom==='staff'&&t.lastAuthor?(t.lastAuthor.id===me?'You: ':t.lastAuthor.name+': '):'';
  return `<button type="button" class="tk${t.unread?' unread':''}" data-t="${t.id}" aria-current="${t.id===S.sel}">${avatar(t.customer,'md',online.has(t.customer.id))}<span class="tk-m"><span class="tk-l1"><b>${esc(t.customer.name)}</b>${t.customer.kind==='vip'?roleBadge(t.customer):''}<time>${esc(ago(t.lastAt||t.updated))}</time></span><span class="tk-l2">${esc(who+(t.preview||''))}</span><span class="tk-l3"><span class="topic-tag">${topicIcon(t.topic)}${esc(t.topic)}</span><span class="mono tk-id">#${t.id}</span><span class="sp"></span>${sla}${t.assigned?avatar(t.assigned,'xs'):''}${t.unread?'<span class="udot"></span>':''}</span></span></button>`;
}
function emptyInbox(kind){
  const m={search:['No results','Try a name, a topic or a ticket number.'],open:['Inbox zero','No open conversations right now.'],mine:['Nothing assigned to you','Pick a conversation from Open to get started.'],waiting:['Nobody to wait for','Conversations waiting on the customer show up here.'],closed:['No closed conversations','Resolved conversations from the last 30 days show up here.']}[kind]||['Nothing here',''];
  return `<div class="empty"><span class="e-ic">${kind==='search'?I.search:I.inbox}</span><b>${m[0]}</b><span>${m[1]}</span></div>`;
}
function renderConv(){
  const el=$('#conv');
  if(!S.sel){if(el.dataset.key!=='none'){el.dataset.key='none';el.innerHTML=`<div class="empty"><span class="e-ic">${I.inbox}</span><b>Select a conversation</b><span>Pick one from the inbox to read and reply.</span></div>`;}return;}
  const t=S.thread&&S.thread.id===S.sel?S.thread:null;
  if(!t){if(el.dataset.key!=='load'+S.sel){el.dataset.key='load'+S.sel;el.innerHTML=`<div class="loading"><span class="spin"></span>Loading conversation #${S.sel}…</div>`;}return;}
  if(t.gone){if(el.dataset.key!=='gone'){el.dataset.key='gone';el.innerHTML=`<div class="empty"><span class="e-ic">${I.info}</span><b>Conversation not found</b><span>It may have been removed.</span></div>`;}return;}
  const closed=t.status==='closed',key=`${t.id}:${closed?1:0}:${S.mode}`;
  if(el.dataset.key!==key){
    el.dataset.key=key;el.dataset.hk='';
    el.innerHTML=`<header class="cv-head" id="cv-head"></header><div class="thread" id="s-thread"></div>${closed?'<div class="closed-bar" id="closed-bar"></div>':staffComposerHTML(t)}`;
    if(!closed)bindStaffComposer(t);
    $('#s-thread').addEventListener('click',e=>threadClick(e,t.id,$('#s-comp')));
  }
  const staffIds=((S.inbox&&S.inbox.staff)||[]).map(s=>s.id).join(',');
  const hk=`${t.status}|${t.assigned?t.assigned.id:0}|${t.customer&&t.customer.online?1:0}|${staffIds}`;
  if(el.dataset.hk!==hk){el.dataset.hk=hk;$('#cv-head').innerHTML=convHeadHTML(t);bindConvHead(t);}
  paintThread($('#s-thread'),t,'staff');
  if(closed){
    const cb=$('#closed-bar');
    paint(cb,`${I.check}<span>Closed${S.cfg&&S.cfg.transcript?' · the transcript was emailed to the customer':''}</span><button type="button" class="btn btn-secondary btn-sm" data-reopen-s>${I.refresh}Reopen</button>`);
    cb.onclick=e=>{if(e.target.closest('[data-reopen-s]'))deskStatus(t,'open');};
  }
}
function convHeadHTML(t){
  const cu=t.customer||{name:'Customer'},a=t.assigned,closed=t.status==='closed',me=S.me?S.me.id:0,staff=(S.inbox&&S.inbox.staff)||[];
  const opts=[`<option value="0"${!a?' selected':''}>Unassigned</option>`].concat(staff.map(s=>`<option value="${s.id}"${a&&a.id===s.id?' selected':''}>${s.id===me?'Me ('+esc(s.name)+')':esc(s.name)}</option>`));
  if(a&&!staff.some(s=>s.id===a.id))opts.push(`<option value="${a.id}" selected>${esc(a.name)}</option>`);
  return `<button type="button" class="ibtn back" data-h="back" aria-label="Back to inbox">${I.back}</button>${avatar(cu,'md',cu.online)}
    <div class="cv-t"><div class="cv-name"><b>${esc(cu.name)}</b>${cu.kind==='vip'?roleBadge(cu):''}${statusChip(t.status)}</div>
    <div class="cv-sub"><span class="mono">#${t.id}</span><span class="dotsep"></span>${topicIcon(t.topic)}<span>${esc(t.topic)}</span><span class="dotsep pd"></span><span class="ellip">started ${esc(dayLabel(t.created).toLowerCase())} at ${esc(fmt(t.created))}</span></div></div>
    <div class="cv-acts">
      <label class="assign" title="Assign conversation">${a?avatar(a,'xs'):`<span class="ph">${I.user}</span>`}<span class="lbl">${a?(a.id===me?'You':esc(a.name)):'Unassigned'}</span>${I.chevD.replace('<svg','<svg class="chev"')}<select data-h="assign" aria-label="Assign to">${opts.join('')}</select></label>
      ${closed?'':t.status==='open'?`<button type="button" class="btn btn-secondary" data-h="waiting" title="Waiting on the customer">${I.clock}<span>Waiting</span></button>`:`<button type="button" class="btn btn-secondary" data-h="open" title="Move back to Open">${I.inbox}<span>Open</span></button>`}
      ${closed?`<button type="button" class="btn btn-secondary" data-h="open">${I.refresh}<span>Reopen</span></button>`:`<button type="button" class="btn btn-primary" data-h="closed">${I.check}<span>Close</span></button>`}
      <button type="button" class="ibtn info-btn" data-h="info" aria-label="Customer details">${I.info}</button>
    </div>`;
}
function bindConvHead(t){
  const h=$('#cv-head');
  h.onclick=e=>{
    const b=e.target.closest('button[data-h]');if(!b)return;const k=b.dataset.h;
    if(k==='back'){S.showConv=false;render();return;}
    if(k==='info'){S.showCust=!S.showCust;render();return;}
    deskStatus(t,k);
  };
  const sel=$('select[data-h="assign"]',h);
  if(sel)sel.onchange=async()=>{
    const to=+sel.value;
    try{applyDesk(await api('desk_assign',null,{ticket:t.id,to}));toast(to?(S.me&&to===S.me.id?'Assigned to you':'Conversation assigned'):'Conversation unassigned','user');}
    catch(err){toastErr(err);$('#conv').dataset.hk='';render();}
  };
}
async function deskStatus(t,status){
  try{
    applyDesk(await api('desk_status',null,{ticket:t.id,status}));
    toast(status==='closed'?`#${t.id} closed`:status==='waiting'?`#${t.id} moved to Waiting`:`#${t.id} is open again`,status==='closed'?'check':status==='waiting'?'clock':'inbox');
  }catch(err){toastErr(err);}
}
function applyDesk(r){
  if(r.ticket&&r.ticket.id===S.sel)S.thread=r.ticket;
  if(r.inbox)mergeInbox(r.inbox);
  if('deskUnread' in r)S.deskUnread=r.deskUnread||0;
  render();
}
function staffComposerHTML(t){
  const cu=t.customer||{name:'the customer'},note=S.mode==='note';
  return `<form class="composer staff${note?' note':''}" id="s-comp" data-ticket="${t.id}" autocomplete="off">
    <div class="pop canned-pop" id="canned-pop" hidden></div><div class="pop emoji-pop" hidden></div><div class="reply-bar" hidden></div>
    <div class="cbox">
      <div class="ctabs" role="group" aria-label="Message type"><button type="button" data-m="reply" aria-pressed="${!note}">${I.reply}Reply</button><button type="button" data-m="note" aria-pressed="${note}">${I.lock}Internal note</button><span class="chint">${note?`${I.lock}Only staff can see notes`:`${I.mail}${esc(cu.name)} gets an email if they're away`}</span></div>
      <textarea rows="2" maxlength="4000" placeholder="${note?'Write a note for the team…':`Reply to ${esc(cu.name)}…   Type / for saved replies`}" aria-label="${note?'Internal note':'Reply'}"></textarea>
      <div class="cbar"><label class="cbtn" title="Attach an image">${I.attach}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden></label><button type="button" class="cbtn" data-emoji title="Emoji" aria-label="Emoji">${I.smile}</button>${note?'':`<button type="button" class="cbtn" data-canned title="Saved replies" aria-label="Saved replies">${I.bolt}</button>`}<span class="sp"></span><span class="kbd-hint"><kbd>Enter</kbd>send<span>·</span><kbd>Shift</kbd>+<kbd>Enter</kbd>new line</span><button class="btn btn-primary btn-sm send-btn" type="submit" disabled>${note?'Add note':'Send'}${I.send}</button></div>
    </div></form>`;
}
function bindStaffComposer(t){
  const form=$('#s-comp'),pop=$('#canned-pop'),cu=t.customer||{name:''};
  const ta=bindComposer(form,{key:'s'+t.id+S.mode,typing:S.mode==='note'?'':'t'+t.id,onSend:p=>deskSend(t.id,p),onInput:x=>{S.cIdx=0;updCanned(x);},onKey:(e,x)=>cannedKey(e,x)});
  $$('[data-m]',form).forEach(b=>b.addEventListener('click',()=>{if(S.mode===b.dataset.m)return;S.mode=b.dataset.m;renderConv();const n=$('#s-comp textarea');if(n)n.focus();}));
  const cb=$('[data-canned]',form);
  if(cb)cb.addEventListener('click',()=>{if(!pop.hidden){pop.hidden=true;return;}ta.value='/';ta.dispatchEvent(new Event('input'));ta.focus();});
  pop.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(b)pickCanned(+b.dataset.c,ta,cu);});
  renderReplyBar(form);
}
async function deskSend(id,p){
  const r=await api('desk_send',null,{ticket:id,body:p.body,image:p.image,note:S.mode==='note'?1:0,reply:replyFor(id)});
  clearReply(id,$('#s-comp'));
  sentSound();
  applyDesk(r);
}
const savedList=()=>(S.cfg&&S.cfg.saved)||[];
function updCanned(ta){
  const pop=$('#canned-pop');if(!pop)return;
  const v=ta.value;
  if(S.mode==='note'||!v.startsWith('/')||/\s/.test(v)){pop.hidden=true;return;}
  const hits=savedList().map((c,i)=>Object.assign({i},c)).filter(c=>c.k.toLowerCase().startsWith(v.toLowerCase()));
  if(!hits.length){pop.hidden=true;return;}
  S.cIdx=Math.min(S.cIdx,hits.length-1);
  const name=S.thread&&S.thread.customer?S.thread.customer.name:'';
  pop.innerHTML=`<div class="pop-h"><span>Saved replies</span><span>${hits.length}</span></div>${hits.map((c,j)=>`<button type="button" class="canned" data-c="${c.i}" aria-selected="${j===S.cIdx}"><span class="k">${esc(c.k)}</span><b>${esc(c.title||c.k)}</b><span>${esc(c.t.replace(/\[name\]/gi,name))}</span></button>`).join('')}<div class="pop-f"><span><kbd>↑</kbd><kbd>↓</kbd>navigate</span><span><kbd>Enter</kbd>insert</span><span><kbd>Esc</kbd>close</span></div>`;
  pop.hidden=false;
}
function cannedKey(e,ta){
  const pop=$('#canned-pop');if(!pop||pop.hidden)return false;
  const items=$$('.canned',pop);if(!items.length)return false;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();S.cIdx=(S.cIdx+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;updCanned(ta);return true;}
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();items[Math.min(S.cIdx,items.length-1)].click();return true;}
  if(e.key==='Escape'){pop.hidden=true;return true;}
  return false;
}
function pickCanned(i,ta,cu){
  const c=savedList()[i];if(!c)return;
  ta.value=c.t.replace(/\[name\]/gi,cu.name||'');$('#canned-pop').hidden=true;S.cIdx=0;
  ta.dispatchEvent(new Event('input'));ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
}
function renderCust(){
  const el=$('#cust');
  if(!S.sel){el.innerHTML='';el.dataset.sig='';return;}
  const c=S.customer&&S.customer.for===S.sel?S.customer:null,t=S.thread&&S.thread.id===S.sel?S.thread:null;
  if(!c){if(el.dataset.sig!=='load'+S.sel){el.dataset.sig='load'+S.sel;el.innerHTML=`<div class="loading"><span class="spin"></span></div>`;}return;}
  const online=t&&t.customer?!!t.customer.online:!!(c.card&&c.card.online);
  const sig=JSON.stringify([c,online,t?t.page:'']);
  if(el.dataset.sig===sig)return;
  el.dataset.sig=sig;
  if(c.missing){el.innerHTML=`<div class="cp"><button type="button" class="ibtn cp-close" data-cp="close" aria-label="Close details">${I.close}</button><div class="empty"><span class="e-ic">${I.user}</span><b>Member not found</b><span>This account may have been deleted.</span></div></div>`;return;}
  const card=c.card,pur=c.purchases||{available:false,items:[],spent:[]};
  const money=(pur.spent||[]).map(s=>{try{return new Intl.NumberFormat(undefined,{style:'currency',currency:s.currency}).format(s.total);}catch(_){return s.total.toFixed(2)+' '+s.currency;}}).join(' + ')||(pur.available?'0':'—');
  const items=pur.available?(pur.items.length?pur.items.map(o=>{
    const life=!o.expire,left=o.expire?Math.max(0,Math.ceil((o.expire-nowSec())/86400)):0,len=(o.expire&&o.start)?Math.max(1,Math.round((o.expire-o.start)/86400)):0;
    const lic=o.state==='canceled'?['exp','Canceled']:o.state==='active'?(life?['ok','Lifetime']:['ok','Active']):['exp','Expired'];
    const bar=(!life&&o.state==='active'&&len)?`<div class="bar${left/len<.25?' low':''}"><i style="width:${Math.max(4,Math.min(100,Math.round(left/len*100)))}%"></i></div><small>${left} day${left===1?'':'s'} left</small>`:'';
    return `<div class="ord"><div class="ord-h"><b>${esc(o.name)}</b><span class="lic ${lic[0]}">${lic[1]}</span></div><div class="ord-m"><span class="mono">#${o.id}</span>${o.start?`<span>${esc(fmtDate(o.start))}</span>`:''}${o.expire?`<span>${o.state==='active'?'Expires':'Ended'} ${esc(fmtDate(o.expire))}</span>`:''}</div>${bar}</div>`;
  }).join(''):'<div class="ord"><small>No purchases yet</small></div>'):'<div class="ord"><small>Purchases appear here when Invision Commerce is installed.</small></div>';
  const links=c.links||{};
  el.innerHTML=`<div class="cp">
    <button type="button" class="ibtn cp-close" data-cp="close" aria-label="Close details">${I.close}</button>
    <div class="cp-id">${avatar(card,'lg',online)}<div><b>${esc(card.name)}</b><div class="cp-tags">${card.kind==='vip'?roleBadge(card):card.kind==='staff'?roleBadge(card):`<span class="role member">${esc(c.group||'Member')}</span>`}<span>Since ${esc(c.joined?fmtDate(c.joined):'—')}</span></div></div></div>
    <div class="cp-stats"><div><b>${c.tickets||0}</b><span>Tickets</span></div><div><b>${pur.available?pur.items.length:'—'}</b><span>Purchases</span></div><div><b title="${esc(money)}">${esc(money)}</b><span>Spent</span></div></div>
    <section class="cp-sec"><h4>Details</h4><dl class="kv">
      <div><dt>Status</dt><dd>${online?'<span class="on-txt">Online now</span>':'Offline'}</dd></div>
      <div><dt>Group</dt><dd>${esc(c.group||'—')}</dd></div>
      <div><dt>Last visit</dt><dd>${c.lastVisit?esc(since(c.lastVisit)):'—'}</dd></div>
      <div><dt>Forum posts</dt><dd>${c.posts||0}</dd></div>
      ${t&&t.page?`<div><dt>Started from</dt><dd class="mono">${esc(t.page)}</dd></div>`:''}
    </dl></section>
    <section class="cp-sec"><h4>Purchases</h4>${items}</section>
    <section class="cp-sec"><h4>Quick links</h4><div class="cp-actions">
      ${links.profile?`<a class="btn btn-secondary btn-sm" href="${esc(links.profile)}" target="_blank" rel="noopener">${I.user}Profile<span class="ext">${I.external}</span></a>`:''}
      ${links.acp?`<a class="btn btn-secondary btn-sm" href="${esc(links.acp)}" target="_blank" rel="noopener">${I.shield}Member in AdminCP<span class="ext">${I.external}</span></a>`:''}
      ${links.orders?`<a class="btn btn-secondary btn-sm" href="${esc(links.orders)}" target="_blank" rel="noopener">${I.box}Orders in Commerce<span class="ext">${I.external}</span></a>`:''}
    </div></section>
  </div>`;
}

/* ---------- statistics (administrators) ---------- */
function fmtDur(s){
  if(s==null)return '–';
  s=Math.round(s);
  if(s<60)return s+'s';
  if(s<3600){const m=Math.floor(s/60),r=s%60;return r?`${m}m ${r}s`:`${m}m`;}
  if(s<86400){const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return m?`${h}h ${String(m).padStart(2,'0')}m`:`${h}h`;}
  const d=Math.floor(s/86400),h=Math.floor(s%86400/3600);return h?`${d}d ${h}h`:`${d}d`;
}
const numFmt=n=>n==null?'–':Number(n).toLocaleString(DLOC);
/* the statistics are read with a POST like every other action (the server accepts GET only for boot and poll).
   A failed load shows a "Try again" card: it never retries on its own in a loop. */
async function loadStats(quiet){
  if(!S.me||!S.me.admin)return;
  const days=S.statsDays||30,seq=(S.statsSeq||0)+1;S.statsSeq=seq;S.statsBusy=true;S.statsErr='';render();
  try{const r=await api('desk_stats',null,{days});if(seq===S.statsSeq){S.stats=r.stats;S.statsAt=Date.now();}}
  catch(err){if(seq===S.statsSeq)S.statsErr=(err&&err.message)||'Something went wrong. Please try again.';if(!quiet)toastErr(err);}
  finally{if(seq===S.statsSeq){S.statsBusy=false;S.statsTry=Date.now();render();}}
}
function renderStats(){
  const el=$('#desk-stats');
  if(!S.stats){
    if(S.statsErr&&!S.statsBusy){paint(el,`<div class="st"><div class="loading st-fail">${I.alert}<b>The statistics could not be loaded</b><span>${esc(S.statsErr)}</span><button type="button" class="btn btn-primary" data-st-refresh>${I.refresh}Try again</button></div></div>`);return;}
    paint(el,`<div class="st"><div class="loading"><span class="spin"></span>Loading the statistics…</div></div>`);if(!S.statsBusy)loadStats();return;
  }
  /* quiet refresh once a minute while the tab is open; a failed refresh keeps the last numbers and waits another minute */
  if(!S.statsBusy&&Date.now()-(S.statsTry||0)>60000)loadStats(true);
  paint(el,statsHTML(S.stats));
}
function statsHTML(st){
  const days=st.days,per=`the previous ${days} days`;
  const delta=st.prevOpened>0?Math.round((st.opened-st.prevOpened)*100/st.prevOpened):null;
  const kpi=(label,value,sub,icon)=>`<div class="st-kpi"><span class="st-k-l">${icon}${label}</span><b>${value}</b><span class="st-k-s">${sub}</span></div>`;
  const close=st.close||{},frt=st.frt||{},live=st.live||{};
  const kpis=[
    kpi('New tickets',numFmt(st.opened),delta==null?`${numFmt(st.prevOpened)} in ${per}`:`${delta>0?'+':''}${delta}% vs ${per}`,I.inbox),
    kpi('Closed',numFmt(st.closed),`${numFmt(st.unanswered)} opened without a reply yet`,I.check),
    kpi('First reply',fmtDur(frt.median),frt.n?`Median of ${numFmt(frt.n)} · average ${fmtDur(frt.avg)}`:'No replies in this period',I.clock),
    kpi('Answered in 5 min',frt.fast==null?'–':frt.fast+'%',frt.n?'of tickets got a first reply within 5 minutes':'No replies in this period',I.bolt),
    kpi('Time to close',fmtDur(close.median),close.n?`Median of ${numFmt(close.n)} closed · average ${fmtDur(close.avg)}`:'No tickets closed in this period',I.archive),
    kpi('Messages',numFmt((st.messages.cust||0)+(st.messages.staff||0)),`${numFmt(st.messages.cust)} from customers · ${numFmt(st.messages.staff)} from the team`,I.chat),
  ].join('');
  /* tickets per day: one series, single hue bars anchored to the baseline, hover for the value */
  const daily=st.daily||[],max=Math.max(1,...daily.map(d=>d.n)),top=niceMax(max);
  const lbl=d=>new Date(d+'T12:00:00').toLocaleDateString(DLOC,{day:'numeric',month:'short'});
  const longLbl=d=>new Date(d+'T12:00:00').toLocaleDateString(DLOC,{weekday:'short',day:'numeric',month:'short'});
  const bars=daily.map(d=>`<div class="st-col" data-tip="${esc(longLbl(d.d))} · ${d.n} ticket${d.n===1?'':'s'}"><i style="height:${d.n?Math.max(3,d.n/top*100):0}%"></i></div>`).join('');
  const ticks=[top,Math.round(top/2),0].map(v=>`<span style="bottom:${v/top*100}%"><em>${v}</em></span>`).join('');
  const xl=daily.length?`<div class="st-x"><span>${esc(lbl(daily[0].d))}</span><span>${esc(lbl(daily[Math.floor(daily.length/2)].d))}</span><span>${esc(lbl(daily[daily.length-1].d))}</span></div>`:'';
  const chart=`<section class="st-card st-wide"><header><h3>New tickets per day</h3><span>${numFmt(st.opened)} in ${days} days</span></header>${st.opened?`<div class="st-plot"><div class="st-grid">${ticks}</div><div class="st-bars${daily.length>40?' dense':''}">${bars}</div></div>${xl}`:`<p class="st-empty">No tickets in this period.</p>`}</section>`;
  /* topics and ratings: horizontal bars with the value written at the end */
  const tmax=Math.max(1,...(st.topics||[]).map(t=>t.n));
  const topics=`<section class="st-card"><header><h3>Topics</h3><span>${(st.topics||[]).length}</span></header>${(st.topics||[]).length?`<div class="st-rows">${st.topics.map(t=>`<div class="st-row" data-tip="${esc(t.t)} · ${t.n} ticket${t.n===1?'':'s'} (${Math.round(t.n*100/Math.max(1,st.opened))}%)"><span class="st-rl">${topicIcon(t.t)}${esc(t.t)}</span><span class="st-track"><i style="width:${t.n/tmax*100}%"></i></span><b>${t.n}</b></div>`).join('')}</div>`:`<p class="st-empty">No tickets in this period.</p>`}</section>`;
  /* when customers write: new tickets by hour of the day (helps to set the support hours) */
  const hrs=st.hours||[],hmax=niceMax(Math.max(1,...hrs)),hh=h=>String(h).padStart(2,'0')+':00';
  const busiest=hrs.length?hrs.indexOf(Math.max(...hrs)):0;
  const hourBars=hrs.map((n,h)=>`<div class="st-col" data-tip="${hh(h)}–${hh((h+1)%24)} · ${n} ticket${n===1?'':'s'}"><i style="height:${n?Math.max(3,n/hmax*100):0}%"></i></div>`).join('');
  const hours=`<section class="st-card"><header><h3>When customers write</h3><span>${st.opened?`busiest ${hh(busiest)}–${hh((busiest+1)%24)}`:''}</span></header>${st.opened?`<div class="st-plot st-plot-sm"><div class="st-grid">${[hmax,0].map(v=>`<span style="bottom:${v/hmax*100}%"><em>${v}</em></span>`).join('')}</div><div class="st-bars">${hourBars}</div></div><div class="st-x"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>`:`<p class="st-empty">No tickets in this period.</p>`}</section>`;
  /* team table */
  const staff=st.staff||[];
  const team=`<section class="st-card st-wide"><header><h3>Team</h3><span>${staff.length} member${staff.length===1?'':'s'}</span></header>${staff.length?`<div class="st-table" role="table"><div class="st-tr st-th" role="row"><span role="columnheader">Member</span><span role="columnheader">Tickets</span><span role="columnheader">First replies</span><span role="columnheader">Avg first reply</span><span role="columnheader">Messages</span></div>${staff.map(s=>`<div class="st-tr" role="row"><span class="st-who" role="cell">${avatar(s,'sm')}<b>${esc(s.name)}</b></span><span role="cell">${numFmt(s.tickets)}</span><span role="cell">${numFmt(s.firsts)}</span><span role="cell">${fmtDur(s.frt)}</span><span role="cell">${numFmt(s.msgs)}</span></div>`).join('')}</div>`:`<p class="st-empty">No replies from the team in this period.</p>`}</section>`;
  const upd=S.statsAt?new Date(S.statsAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):'';
  return `<div class="st">
    <header class="st-head"><div class="st-title"><h2>Support statistics</h2><span>Last ${days} days${upd?` · updated ${esc(upd)}`:''}</span></div>
      <div class="seg" role="group" aria-label="Period">${[7,30,90].map(n=>`<button type="button" data-sd="${n}" aria-pressed="${n===days}">${n} days</button>`).join('')}</div>
      <button type="button" class="ibtn snd${S.statsBusy?' spinning':''}" data-st-refresh title="Refresh" aria-label="Refresh">${I.refresh}</button></header>
    <div class="st-live"><span class="st-chip"><i class="live"></i>${numFmt(live.open)} open now</span><span class="st-chip"><i class="dot-b"></i>${numFmt(live.waiting)} waiting on the customer</span><span class="st-chip${live.unassigned?' warn':''}"><i class="dot-a"></i>${numFmt(live.unassigned)} not assigned</span></div>
    <div class="st-kpis">${kpis}</div>
    <div class="st-cards">${chart}${topics}${hours}${team}</div>
    <div class="st-tip" hidden></div>
  </div>`;
}
/* round the top of the y axis to a friendly number */
function niceMax(v){if(v<=4)return 4;const p=Math.pow(10,Math.floor(Math.log10(v))),n=v/p;return (n<=2?2:n<=5?5:10)*p;}
/* one shared tooltip for every bar and row in the statistics */
function bindStatsHover(){
  const el=$('#desk-stats');
  el.addEventListener('mouseover',e=>{
    const t=e.target.closest('[data-tip]'),tip=$('.st-tip',el);if(!tip)return;
    if(!t){tip.hidden=true;return;}
    tip.textContent=t.dataset.tip;tip.hidden=false;
    const r=t.getBoundingClientRect(),box=el.getBoundingClientRect();
    tip.style.left=Math.min(Math.max(8,r.left+r.width/2-box.left),box.width-8)+'px';
    tip.style.top=(r.top-box.top+el.scrollTop-8)+'px';
  });
  el.addEventListener('mouseleave',()=>{const tip=$('.st-tip',el);if(tip)tip.hidden=true;});
}

/* ---------- desktop alerts (staff) ---------- */
const canNotify=()=>'Notification' in window;
const notifyOn=()=>canNotify()&&S.notify&&Notification.permission==='granted';
async function toggleNotify(){
  if(!canNotify()){toast('This browser does not support desktop alerts','alert',true);return;}
  if(notifyOn()){S.notify=false;LS.set('notify',false);render();toast('Desktop alerts are off','bellOff');return;}
  let perm=Notification.permission;
  if(perm==='default'){try{perm=await Notification.requestPermission();}catch(_){}}
  if(perm==='granted'){S.notify=true;LS.set('notify',true);render();toast('Desktop alerts are on','bell');}
  else toast('Desktop alerts are blocked for this site in your browser settings','alert',true);
}
function notifyDesk(title,body,ticketId){
  if(!notifyOn()||(!document.hidden&&document.hasFocus()))return;
  try{
    const n=new Notification(title,{body:String(body||'').slice(0,160),icon:LOGO,tag:'hydrochat-'+ticketId,renotify:true});
    n.onclick=()=>{try{window.focus();}catch(_){}if(ticketId){S.deskTab='tickets';selectTicket(ticketId);}n.close();};
  }catch(_){}
}

/* ---------- polling ---------- */
function render(){if(MODE==='desk')renderDesk();else renderWidget();}
function pollParams(){
  const p={};
  if(MODE==='desk'){
    p.scope=S.deskTab==='general'?'deskgc':'desk';
    if(S.sel){p.ticket=S.sel;p.trev=S.thread&&S.thread.id===S.sel&&!S.thread.gone?S.thread.rev:'';p.custfor=S.custFor||'';}
    p.irev=S.inbox?S.inbox.rev:'';
    if(p.scope==='deskgc')p.grev=S.gc&&!S.gc.locked?S.gc.rev:'';
  }else{
    if(!S.wOpen)p.scope='closed';
    else if(S.wTab==='general')p.scope='gc';
    else if(S.wScreen==='conv'&&S.wTicket)p.scope='ticket';
    else p.scope='home';
    if(p.scope==='ticket'){p.ticket=S.wTicket;p.trev=S.thread&&S.thread.id===S.wTicket&&!S.thread.gone?S.thread.rev:'';}
    if(p.scope==='gc')p.grev=S.gc&&!S.gc.locked?S.gc.rev:'';
  }
  if(S.gcSeen!=null)p.gcseen=S.gcSeen;
  if(S.lrev&&S.tickets)p.lrev=S.lrev;
  if(Date.now()<P.typingUntil&&P.typing)p.typing=P.typing;
  return p;
}
function mergeTicket(t){
  if(t.gone){S.thread={id:t.id,gone:true};return;}
  if(t.same&&S.thread&&S.thread.id===t.id&&S.thread.msgs){const msgs=S.thread.msgs;S.thread=Object.assign({},t,{msgs});delete S.thread.same;}
  else if(!t.same)S.thread=t;
}
function mergeInbox(ib){
  if(ib.same&&S.inbox&&S.inbox.list){S.inbox.online=ib.online;S.inbox.rev=ib.rev;}
  else if(!ib.same)S.inbox=ib;
}
const lastStaff=t=>(t&&t.msgs||[]).reduce((a,m)=>m.type==='staff'&&m.id>a?m.id:a,0);
const lastCust=t=>(t&&t.msgs||[]).reduce((a,m)=>m.type==='cust'&&m.id>a?m.id:a,0);
function applyPoll(r){
  if(r.disabled){disable();return;}
  if(S.booted&&upgradeTo(r.version))return;
  const prevUnread=MODE==='widget'?supportUnread():0,prevTid=S.thread&&S.thread.msgs?S.thread.id:null,prevStaff=prevTid?lastStaff(S.thread):-1,prevCust=prevTid?lastCust(S.thread):-1;
  let ding=false;
  /* anything new keeps the poll fast; a quiet chat slows down by itself (see interval) */
  if(P.ticks>0&&((r.ticket&&!r.ticket.same)||(r.gc&&!r.gc.same)||r.tickets||(r.inbox&&!r.inbox.same)||(r.ticket&&r.ticket.typing&&r.ticket.typing.length)||(r.gc&&r.gc.typing&&r.gc.typing.length)))P.active=Date.now();
  const prevInbox=MODE==='desk'&&S.inbox&&S.inbox.list?new Map(S.inbox.list.map(t=>[t.id,t.unread])):null;
  if(r.now)S.skew=Date.now()/1000-r.now;
  if(r.team)S.team=r.team;
  if(r.tickets)S.tickets=r.tickets;
  if(r.lrev)S.lrev=r.lrev;
  if(S.me&&('muted' in r))S.me.muted=r.muted;
  if(r.ticket){const want=MODE==='desk'?S.sel:S.wTicket;if(r.ticket.id===want)mergeTicket(r.ticket);}
  if(r.gc)mergeGC(r.gc);
  if('gcUnread' in r){
    S.gcLast=r.gcLast||0;
    if(S.gcSeen==null){S.gcSeen=S.gcLast;LS.set('gcseen',S.gcSeen);S.gcUnread=0;}
    else S.gcUnread=r.gcUnread||0;
  }
  if(r.inbox)mergeInbox(r.inbox);
  if(r.customer&&r.customer.for===S.sel){S.customer=r.customer;S.custFor=r.customer.for;}
  if('deskUnread' in r){const before=S.deskUnread;S.deskUnread=r.deskUnread||0;if(MODE==='desk'&&P.ticks>0&&S.deskUnread>before)ding=true;}
  if(MODE==='widget'&&P.ticks>0&&S.me&&!S.me.staff){
    const nowStaff=prevTid&&S.thread&&S.thread.id===prevTid&&S.thread.msgs?lastStaff(S.thread):-1;
    if(supportUnread()>prevUnread||(prevStaff>=0&&nowStaff>prevStaff))ding=true;
  }
  if(MODE==='desk'&&P.ticks>0&&prevCust>=0&&S.thread&&S.thread.id===prevTid&&S.thread.msgs&&lastCust(S.thread)>prevCust){
    ding=true;
    const last=S.thread.msgs.filter(m=>m.type==='cust').pop(),cu=S.thread.customer||{name:'Customer'};
    notifyDesk(`${cu.name} · #${S.thread.id}`,last&&(last.body||'Sent an image'),S.thread.id);
  }
  /* desktop alerts for new tickets and new messages in the other conversations */
  if(MODE==='desk'&&P.ticks>0&&prevInbox&&S.inbox&&S.inbox.list){
    S.inbox.list.forEach(t=>{
      if(t.status==='closed'||t.id===S.sel)return;
      const before=prevInbox.get(t.id);
      if(before===undefined)notifyDesk(`New ticket · ${t.topic}`,`${t.customer.name}: ${t.preview||''}`,t.id);
      else if((t.unread||0)>before)notifyDesk(`${t.customer.name} · #${t.id}`,t.preview,t.id);
    });
  }
  if(ding)beep();
  P.ticks=(P.ticks||0)+1;
  render();
}
/* Poll fast while something is happening and slow down when the chat is quiet: much less load on the server */
function interval(){
  if(!S.conn)return Math.min(30000,4000*Math.pow(2,Math.max(0,P.fails-2)));
  const idle=(Date.now()-(P.active||0))/1000;
  if(MODE==='desk'){if(document.hidden)return 10000;return idle<120?3000:idle<600?5000:8000;}
  if(document.hidden)return 60000;
  if(!S.wOpen)return 20000;
  return idle<45?3000:idle<180?6000:idle<600?10000:15000;
}
function wake(){const quiet=Date.now()-(P.active||0)>45000;P.active=Date.now();if(quiet&&S.booted&&!P.busy&&!S.stopped)schedule(250);}
['pointerdown','keydown','focus'].forEach(ev=>window.addEventListener(ev,wake,{passive:true,capture:true}));
function schedule(ms){clearTimeout(P.timer);if(S.stopped)return;P.timer=setTimeout(tick,ms);}
function poke(){if(S.booted)schedule(60);}
async function tick(){
  if(P.busy){schedule(400);return;}
  P.busy=true;
  try{
    const r=await api('poll',pollParams());
    P.fails=0;
    if(!S.conn)S.conn=true;
    applyPoll(r);
  }catch(e){
    if(e.code==='csrf'){S.stopped=true;toastErr(e);}
    else{P.fails++;if(P.fails>=2&&S.conn){S.conn=false;render();}}
  }finally{P.busy=false;schedule(interval());}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poke();});
function disable(){
  S.stopped=true;
  if(PAGE){ROOT.innerHTML=`<div class="pg pg-off"><div class="empty"><span class="e-ic">${I.info}</span><b>Live support is not available right now</b><span>Please come back a little later.</span></div></div>`;return;}
  if(MODE==='widget'){host.remove();return;}
  ROOT.innerHTML=`<div class="desk"><div class="empty" style="margin:auto"><span class="e-ic">${I.info}</span><b>The chat is turned off</b><span>Turn it on in the AdminCP: Community, HydroChat, Settings.</span></div></div>`;
}

/* ---------- boot ---------- */
/* Deep links: hydroshop.xyz/#general-chat opens the widget on General Chat, #support on Support */
function linkTab(){
  const h=(location.hash||'').toLowerCase().replace(/^#/,'');
  if(h==='general-chat'||h==='general'||h==='chat')return 'general';
  if(h==='support'||h==='live-support'||h==='tickets')return 'support';
  if(h==='new-ticket'||h==='ticket'||h==='open-ticket')return 'new';
  const m=h.match(/^ticket-(\d{1,12})$/);if(m)return 'ticket:'+m[1];
  return null;
}
function applyLink(t){
  if(t==='new'){S.wantNew=true;t='support';}
  else if(t.indexOf('ticket:')===0){
    /* emails link straight into one conversation: hydroshop.xyz/#ticket-15 */
    const id=+t.slice(7);t='support';resetTools();
    S.wTicket=id;S.wScreen='conv';S.wFrom=null;LS.set('ticket',id);
    if(S.thread&&S.thread.id!==id)S.thread=null;
  }
  S.wOpen=true;S.wTab=t;LS.set('open',true);LS.set('tab',t);S.gcQuick=null;S.gcMenu=null;
  if(PAGE)S.pgFocus=true;
}
function clearLink(){if(linkTab())try{history.replaceState(null,'',location.pathname+location.search);}catch(e){}}
if(MODE!=='desk'){
  const t=linkTab();if(t)applyLink(t);
  window.addEventListener('hashchange',()=>{
    const t=linkTab();if(!t)return;
    applyLink(t);setOpen(true);clearLink();
  });
}else{
  /* Discord alerts link into the desk: desk.php#ticket-15, #general, #stats */
  const deskLink=()=>{
    const h=(location.hash||'').toLowerCase().replace(/^#/,''),m=h.match(/^ticket-(\d{1,12})$/);
    if(m){S.deskTab='tickets';S.sel=+m[1];S.showConv=true;S.showCust=false;S.thread=null;S.customer=null;S.custFor=0;LS.set('desksel',S.sel);}
    else if(h==='general'||h==='general-chat')S.deskTab='general';
    else if(h==='stats')S.deskTab='stats';
    else return false;
    try{history.replaceState(null,'',location.pathname+location.search);}catch(_){}
    return true;
  };
  deskLink();
  window.addEventListener('hashchange',()=>{if(deskLink()&&S.booted){resetTools();render();poke();}});
}
/* The site has a newer version than this cached script (checked at boot and on every poll,
   so tabs left open across an upgrade switch over by themselves): load the new files once */
function upgradeTo(v){
  if(!v||+v<=BUILD||window.__hydrochatReloaded===+v)return false;
  window.__hydrochatReloaded=+v;
  S.stopped=true;clearTimeout(P.timer);
  const fresh=document.createElement('div');fresh.id=host.id||'hydrochat-root';if(host.className)fresh.className=host.className;if(host.getAttribute('style'))fresh.setAttribute('style',host.getAttribute('style'));
  for(const k in host.dataset)if(k!=='hcReady')fresh.dataset[k]=host.dataset[k];
  fresh.dataset.v=String(v);
  host.replaceWith(fresh);
  const s=document.createElement('script');s.src=BASE+'static/hydrochat.js?v='+v;document.body.appendChild(s);
  return true;
}
async function start(){
  if(MODE==='desk')mountDesk();else mountWidget();
  try{
    const r=await api('boot',pollParams());
    if(r.disabled){disable();return;}
    if(upgradeTo(r.version))return;
    S.me=r.me||null;S.cfg=r.config||{};S.bootNow=r.now||0;
    if(S.me&&S.me.staff)S.away=!!S.me.away;
    S.booted=true;
    if(MODE==='widget')hookSupportLinks();
    applyPoll(r);
    if(MODE!=='desk')clearLink();
  }catch(e){
    if(MODE==='desk'||PAGE){
      ROOT.innerHTML=`<div class="${PAGE?'pg pg-off':'desk'}"><div class="empty" style="margin:auto"><span class="e-ic">${I.alert}</span><b>${PAGE?'Live support could not load':'The support desk could not load'}</b><span>${esc(e.message)}</span><button type="button" class="btn btn-secondary" id="retry">Try again</button></div></div>`;
      const b=$('#retry');if(b)b.addEventListener('click',()=>location.reload());
    }else{
      host.style.display='none';
      if(e.code!=='csrf'&&e.code!=='disabled')setTimeout(()=>{host.style.display='';start();},60000);
    }
    return;
  }
  schedule(interval());
}
start();
})();
