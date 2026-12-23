/* 체육관 일정 한 장: 수업 + 대관 + 픽업 + 쉐어잇. 겹침 판정은 전부 여기서 한다 */
export const ADMIN_HASH='a2b41c693cdff2b03c5622f3024e14161718118e2d220962451e31fa1b643af7';
export const ACCOUNT='카카오뱅크 3333-02-0985230';
export const FEE=8000, MIN3=8, MIN5=12, MAX=15, GAME=2;
/* 새 게임은 시작 LEAD시간 전까지, LAST시 시작까지만 연다 */
export const LEAD=3, LAST=24; /* 24 = 밤 12시 시작 · 새벽 2시 끝 */

/* ✏️ 매주 막는 시간 (수업). g 체육관 · d 요일(0 일 ~ 6 토) · s~e 시각 · from/until 기간 */
export const CLASSES=[
  {g:2,d:[2,4],s:6.5,e:8},{g:2,d:[6],s:14,e:18},{g:2,d:[0],s:11,e:13},{g:2,d:[0],s:14,e:18},
  {g:2,d:[1,3],s:9.5,e:12.5,from:'2027-01-04',until:'2027-02-26'},
  {g:1,d:[1],s:16,e:18},{g:1,d:[1],s:20,e:22},{g:1,d:[2,4],s:18,e:20},{g:1,d:[3,5],s:18,e:22},
  {g:1,d:[6],s:11,e:13},{g:1,d:[6],s:18,e:20},{g:1,d:[0],s:11,e:13},{g:1,d:[0],s:16,e:20},
  {g:1,d:[1,2,3,4],s:9.5,e:12.5,from:'2027-01-04',until:'2027-02-26'}
];
/* 처음 한 번만 들어가는 기존 대관 (2026-12-19 앱 기준). 이후는 관리 화면에서 추가 */
const SEED=[['2026-12-20',2,8,10],['2026-12-20',1,13,16],['2026-12-23',2,14,18],['2026-12-23',2,21,23],['2026-12-27',2,8,10],['2026-12-30',2,21,23],
  ['2027-01-03',2,8,10],['2027-01-10',2,8,10],['2027-01-17',2,8,10],['2027-01-24',2,8,10],['2027-01-31',2,8,10],['2027-02-14',2,8,10],['2027-02-21',2,8,10],['2027-02-28',2,8,10]];
export const fresh=()=>({games:[],rentals:SEED.map((x,i)=>({id:'seed'+i,date:x[0],g:x[1],s:x[2],e:x[3],who:'기존 대관',status:'확정'})),shareit:{1:'',2:''},seen:[]});

const DAY=864e5;
export const dayNo=d=>Math.round(Date.parse(d+'T00:00:00Z')/DAY);
export const addDay=(d,n)=>new Date((dayNo(d)+n)*DAY).toISOString().slice(0,10);
export const kst=(t=Date.now())=>{const x=new Date(t+9*36e5).toISOString();return{date:x.slice(0,10),h:+x.slice(11,13)+x.slice(14,16)/60}};
const abs=(d,h)=>dayNo(d)*24+h;
const hit=(a,b)=>a.g===b.g&&abs(a.date,a.s)<abs(b.date,b.e)&&abs(b.date,b.s)<abs(a.date,a.e);
const classesOn=date=>CLASSES.filter(c=>c.d.includes(new Date(date+'T00:00:00Z').getUTCDay())&&(!c.from||date>=c.from)&&(!c.until||date<=c.until)).map(c=>({date,g:c.g,s:c.s,e:c.e,k:'수업'}));

/* date 부터 n 일 동안 막힌 시간 */
export function busyList(st,ext,date,n){
  const out=[];for(let i=-1;i<=n;i++)out.push(...classesOn(addDay(date,i)));
  for(const r of st.rentals)if(r.status==='확정')out.push({date:r.date,g:r.g,s:r.s,e:r.e,k:'예약',id:r.id});
  for(const m of st.games)if(m.status==='확정')out.push({date:m.date,g:m.g,s:m.s,e:m.s+GAME,k:'픽업',id:m.id});
  for(const x of ext)out.push({...x,k:'쉐어잇'});
  return out.filter(x=>dayNo(x.date)>=dayNo(date)-1&&dayNo(x.date)<=dayNo(date)+n);
}
export const clash=(st,ext,slot,skip)=>busyList(st,ext,slot.date,2).filter(b=>b.id!==skip||!skip).find(b=>hit(b,slot));
/* 이미 겹친 것 (쉐어잇이 나중에 들어온 경우 포함) */
export function conflicts(st,ext,today){
  const b=busyList(st,ext,today,60).filter(x=>x.date>=today),out=[];
  for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++)if(!(b[i].k==='수업'&&b[j].k==='수업')&&hit(b[i],b[j]))out.push([b[i],b[j]]);
  return out;
}
export const count=m=>m.list.reduce((a,x)=>a+x.n,0);
export const mask=s=>{const a=[...s];return a.length<2?s:a.length===2?a[0]+'*':a[0]+'*'.repeat(a.length-2)+a[a.length-1]};
export const hh=h=>String(Math.floor(h)%24).padStart(2,'0')+':'+(h%1?'30':'00');

/* 쉐어잇 캘린더 내보내기(iCal) 읽기 */
export function parseIcs(txt,g){
  const ev=[],un=txt.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);let c=null;
  const time=(k,v)=>{
    let m=v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/);if(!m)return null;
    if(!m[4])return{date:`${m[1]}-${m[2]}-${m[3]}`,h:0};
    if(m[7])return kst(Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5]));
    return{date:`${m[1]}-${m[2]}-${m[3]}`,h:+m[4]+m[5]/60};
  };
  for(const l of un){
    if(l==='BEGIN:VEVENT')c={};
    else if(l==='END:VEVENT'){if(c&&c.a&&c.b&&c.st!=='CANCELLED'){const e=c.b.h+(dayNo(c.b.date)-dayNo(c.a.date))*24;if(e>c.a.h)ev.push({g,date:c.a.date,s:c.a.h,e,t:c.t||'',uid:c.u||`${c.a.date}-${c.a.h}`});}c=null;}
    else if(c){const i=l.indexOf(':'),k=l.slice(0,i).split(';')[0],v=l.slice(i+1);
      if(k==='DTSTART')c.a=time(k,v);else if(k==='DTEND')c.b=time(k,v);else if(k==='STATUS')c.st=v;else if(k==='SUMMARY')c.t=v.replace(/\\([,;\\])/g,'$1').slice(0,80);else if(k==='UID')c.u=v;}
  }
  return ev;
}
export async function shareit(st,get=fetch){
  const ext=[],ok={};
  await Promise.all([1,2].map(async g=>{
    const u=st.shareit[g];if(!u){ok[g]='off';return}
    try{let t='';for(let i=0;i<2&&!t;i++){try{const r=await get(u,{signal:AbortSignal.timeout(10000)});const x=await r.text();if(r.ok&&x.includes('BEGIN:VCALENDAR'))t=x}catch{}}if(!t)throw 0;ext.push(...parseIcs(t,g).filter(x=>!/^팀리얼/.test(x.t)));ok[g]='ok'}catch{ok[g]='err'}
  }));
  return{ext,ok};
}
/* 쉐어잇이 가져갈 우리 일정 (이름 · 연락처 없음) */
export function toIcs(st,g,today){
  const z=(d,h)=>new Date(abs(d,h)*36e5-9*36e5).toISOString().replace(/[-:]|\.\d{3}/g,'');
  const now=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
  return['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//TEAMREAL//gym//KO','CALSCALE:GREGORIAN',
    ...busyList(st,[],today,180).filter(b=>b.g===g&&b.date>=today).flatMap(b=>['BEGIN:VEVENT',`UID:${g}-${b.date}-${b.s}-${b.id||'c'}@teamreal`,`DTSTAMP:${now}`,`DTSTART:${z(b.date,b.s)}`,`DTEND:${z(b.date,b.e)}`,`SUMMARY:${b.k==='수업'?'팀리얼 수업':'팀리얼 예약'}`,'END:VEVENT']),
    'END:VCALENDAR',''].join('\r\n');
}
