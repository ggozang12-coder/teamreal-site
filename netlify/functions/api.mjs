import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import * as C from '../lib/core.mjs';
import {read,change} from '../lib/store.mjs';
export const config={path:['/api/:op','/api/cal/:gym']};
const J=(o,s)=>new Response(JSON.stringify(o),{status:s||(o&&o.error?(o.code||400):200),headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const id=()=>randomBytes(5).toString('hex');
const txt=(v,n)=>String(v??'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
const tel=v=>{const t=String(v??'').replace(/\D/g,'');return /^01\d{8,9}$/.test(t)?t:''};
const E=(error,code)=>({error,code});
const when=(d,s,top=24)=>{const n=C.kst();return /^\d{4}-\d\d-\d\d$/.test(d)&&!isNaN(Date.parse(d))&&Number.isInteger(s)&&s>=0&&s<top&&(d>n.date||(d===n.date&&s>n.h))&&C.dayNo(d)-C.dayNo(n.date)<=90};
const W='일월화수목금토';
const md=(d,s)=>`${+d.slice(5,7)}/${+d.slice(8)}(${W[new Date(d+'T00:00:00Z').getUTCDay()]}) ${s>=24?'24:00':C.hh(s)}`;
/* 알림 신청서(alert)로 보내 메일로 받는다. 실패해도 신청은 그대로 둔다 */
const notify=async(req,subject,body)=>{try{await fetch(new URL(req.url).origin+'/',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'form-name':'alert',subject,'제목':subject,'내용':body}).toString(),signal:AbortSignal.timeout(4000)})}catch{}};
const isAdmin=r=>{const a=createHash('sha256').update(r.headers.get('x-key')||'').digest(),b=Buffer.from(C.ADMIN_HASH,'hex');return timingSafeEqual(a,b)};
const freeGyms=(st,ext,m)=>[1,2].filter(g=>!C.clash(st,ext,{date:m.date,g,s:m.s,e:m.s+C.GAME},m.id));
const purge=st=>{const old=C.addDay(C.kst().date,-90);st.games=st.games.filter(m=>m.date>=old);st.rentals=st.rentals.filter(r=>r.date>=old)};
const pub=(st,ext,m)=>({id:m.id,date:m.date,s:m.s,status:m.status,g:m.g||0,why:m.why||'',n:C.count(m),free:m.status==='모집'?freeGyms(st,ext,m):[],list:m.list.map(x=>({name:C.mask(x.name),n:x.n,paid:!!x.paid}))});

export default async req=>{
  const url=new URL(req.url),p=url.pathname.replace(/^\/api\//,'').replace(/\/$/,''),today=C.kst().date;
  if(p.startsWith('cal/')){const g=p==='cal/1.ics'?1:p==='cal/2.ics'?2:0;if(!g)return new Response('',{status:404});const{st}=await read();return new Response(C.toIcs(st,g,today),{headers:{'content-type':'text/calendar; charset=utf-8','cache-control':'public, max-age=300'}})}

  if(req.method==='GET'&&p==='board'){
    const{st}=await read(),{ext,ok}=await C.shareit(st);
    return J({today,now:C.kst().h,busy:C.busyList(st,ext,today,60).map(({date,g,s,e})=>({date,g,s,e})),games:st.games.filter(m=>m.date>=today&&m.status!=='취소').map(m=>pub(st,ext,m)).sort((a,b)=>(a.date+String(a.s).padStart(2,'0')).localeCompare(b.date+String(b.s).padStart(2,'0'))),shareit:ok,fee:C.FEE,min3:C.MIN3,min5:C.MIN5,max:C.MAX,lead:C.LEAD,last:C.LAST});
  }
  if(req.method==='GET'&&p==='admin'){
    if(!isAdmin(req))return J(E('관리 링크가 맞지 않습니다.',401));
    const{st}=await read(),{ext,ok}=await C.shareit(st);
    return J({today,state:{games:st.games.filter(m=>m.date>=today).map(m=>({...m,list:m.list.map(({token,...x})=>x),n:C.count(m),free:freeGyms(st,ext,m)})),rentals:st.rentals.filter(r=>r.date>=today),shareit:st.shareit},ext:ext.filter(x=>x.date>=today),ok,conflicts:C.conflicts(st,ext,today)});
  }
  if(req.method!=='POST')return J(E('없는 주소입니다.',404));
  if(+(req.headers.get('content-length')||0)>8000)return J(E('내용이 너무 깁니다.',413));
  let b;try{b=await req.json()}catch{return J(E('잘못된 요청입니다.'))}
  if(b.website)return J({ok:true});

  if(p==='game'||p==='join'){
    const name=txt(b.name,12),phone=tel(b.phone),n=+b.n;
    if([...name].length<2)return J(E('이름을 적어 주세요.'));if(!phone)return J(E('휴대폰 번호를 확인해 주세요.'));
    if(!Number.isInteger(n)||n<1||n>C.MAX)return J(E('인원을 확인해 주세요.'));
    if(p==='game'&&!when(b.date,b.s,C.LAST+1))return J(E('지난 시간이거나 신청할 수 없는 날짜입니다.'));
    if(p==='game'){const k=C.kst();if(b.s>C.LAST||C.dayNo(b.date)*24+b.s<C.dayNo(k.date)*24+k.h+C.LEAD)return J(E(`새 게임은 시작 ${C.LEAD}시간 전까지, 밤 12시 시작(새벽 2시 끝)까지 열 수 있어요.`))}
    const{ext}=await C.shareit((await read()).st),token=id()+id();
    const out=await change(st=>{
      purge(st);let m;
      if(p==='join'){m=st.games.find(x=>x.id===b.id);if(!m||m.status==='취소')return E('취소된 게임입니다.',404);if(!when(m.date,m.s,C.LAST+1))return E('이미 시작한 게임입니다.')}
      else{
        /* 같은 시간대에 열린 게임이 있으면 새로 만들지 않고 거기로 모은다 */
        m=st.games.find(x=>x.status!=='취소'&&x.date===b.date&&Math.abs(x.s-b.s)<C.GAME);
        if(m)return{error:`${C.hh(m.s)} 게임이 이미 열려 있어요. 그 게임에 참여해 주세요.`,code:409,id:m.id};
        m={id:id(),date:b.date,s:b.s,status:'모집',list:[]};
        if(!freeGyms(st,ext,m).length)return E('그 시간에는 두 체육관 모두 일정이 있습니다.',409);
        if(st.games.filter(x=>x.status==='모집'&&x.date>=today).length>=30)return E('열린 게임이 너무 많습니다.',429);
        st.games.push(m);
      }
      if(m.status==='모집'&&!freeGyms(st,ext,m).length)return E('방금 이 시간에 다른 예약이 확정되어 신청할 수 없습니다.',409);
      if(m.list.some(x=>x.phone===phone))return E('이 번호로 이미 신청했습니다.',409);
      const left=C.MAX-C.count(m);if(n>left)return E(left?`남은 자리는 ${left}명입니다.`:'마감됐습니다.',409);
      m.list.push({id:id(),name,phone,n,token,at:new Date().toISOString()});
      return{ok:true,id:m.id,token,total:C.count(m),amount:n*C.FEE,account:C.ACCOUNT,date:m.date,s:m.s};
    });
    if(out.ok){const was=out.total-n,at=md(out.date,out.s),hit=t=>was<t&&out.total>=t;
      const goal=hit(C.MIN5)?` · ${C.MIN5}명 달성(5대5 가능)`:hit(C.MIN3)?` · ${C.MIN3}명 달성(3대3 가능)`:'';
      await notify(req,`[픽업 ${p==='game'?'새 게임':'신청'}] ${at} · ${name} ${n}명 · 현재 ${out.total}명${goal}`,
        `게임: ${at}\n신청: ${name} ${n}명 (${phone})\n현재 인원: ${out.total}명 / 최대 ${C.MAX}명\n입금 예정: ${(n*C.FEE).toLocaleString()}원${goal?'\n\n'+goal.slice(3)+' → 관리 화면에서 체육관을 확정해 주세요.':''}\n\n관리 화면: ${new URL(req.url).origin}/manage.html`)}
    return J(out);
  }
  if(p==='leave'){let gone;const out=await change(st=>{
    const m=st.games.find(x=>x.id===b.id),i=m?m.list.findIndex(x=>x.token===b.token):-1;if(i<0)return E('신청을 찾지 못했습니다.',404);
    if(m.list[i].paid||m.status==='확정')return E('입금했거나 확정된 게임은 전화로 취소해 주세요. 010-3237-8753',409);
    gone={x:m.list[i],date:m.date,s:m.s};m.list.splice(i,1);gone.total=C.count(m);if(!m.list.length)m.status='취소';return{ok:true};
  });
    if(out.ok&&gone)await notify(req,`[픽업 취소] ${md(gone.date,gone.s)} · ${gone.x.name} ${gone.x.n}명 · 남은 ${gone.total}명`,`게임: ${md(gone.date,gone.s)}\n취소: ${gone.x.name} ${gone.x.n}명 (${gone.x.phone})\n남은 인원: ${gone.total}명${gone.total?'':' (게임 자동 취소)'}`);
    return J(out);}
  if(p==='rental'){
    const r={id:id(),date:b.date,g:+b.g,s:+b.s,e:+b.s+ +b.len,who:txt(b.name,20)+(b.team?' · '+txt(b.team,30):''),phone:tel(b.phone),n:txt(b.n,10),use:txt(b.use,10),sport:txt(b.sport,30),memo:txt(b.memo,300),est:txt(b.est,20),status:'신청',at:new Date().toISOString()};
    if(!when(r.date,r.s)||![1,2].includes(r.g)||!(+b.len>=1&&+b.len<=6&&Number.isInteger(+b.len))||!r.phone||!txt(b.name,20))return J(E('날짜 · 시간 · 연락처를 확인해 주세요.'));
    const{ext}=await C.shareit((await read()).st);
    return J(await change(st=>{purge(st);if(C.clash(st,ext,r))return E('그 시간에는 이미 수업이나 예약이 있습니다.',409);
      if(st.rentals.some(x=>x.status==='신청'&&x.phone===r.phone&&x.date===r.date&&x.s===r.s&&x.g===r.g))return E('같은 시간으로 이미 신청했습니다.',409);
      if(st.rentals.filter(x=>x.status==='신청').length>=100)return E('신청이 많아 접수할 수 없습니다. 전화로 문의해 주세요.',429);
      st.rentals.push(r);return{ok:true,id:r.id}}));
  }
  if(p==='admin'){
    if(!isAdmin(req))return J(E('관리 링크가 맞지 않습니다.',401));
    if(b.do==='shareit'){
      for(const g of[1,2]){const u=String(b[g]||'').trim();if(u&&!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(u))return J(E('https로 시작하는 주소를 넣어 주세요.'));b[g]=u}
      const{ok}=await C.shareit({shareit:{1:b[1],2:b[2]}});if(ok[1]==='err'||ok[2]==='err')return J(E(`${ok[1]==='err'?1:2}체육관 주소에서 일정을 읽지 못했습니다.`));
      return J(await change(st=>{st.shareit={1:b[1],2:b[2]};return{ok:true}}));
    }
    const{ext,ok}=await C.shareit((await read()).st);
    const needOk=g=>ok[g]==='err'?E(`쉐어잇 ${g}체육관 일정을 읽지 못해 확정하지 않았습니다. 잠시 뒤 다시 눌러 주세요.`,503):null;
    return J(await change(st=>{
      const m=st.games.find(x=>x.id===b.id),r=st.rentals.find(x=>x.id===b.id);
      /* 대관이 확정되면: 확정 안 된 픽업은 남은 체육관으로, 둘 다 차면 취소 */
      const settle=slot=>st.games.filter(x=>x.status==='모집'&&!freeGyms(st,ext,x).length).map(x=>{x.status='취소';x.why='대관 확정';return{id:x.id,date:x.date,s:x.s,list:x.list.map(({name,phone,n,paid})=>({name,phone,n,paid}))}});
      if(b.do==='game'&&m){const g=+b.g;if(![1,2].includes(g)||m.status!=='모집')return E('이미 처리된 게임입니다.',409);const x=needOk(g);if(x)return x;
        if(C.clash(st,ext,{date:m.date,g,s:m.s,e:m.s+C.GAME},m.id))return E(`${g}체육관에 이미 일정이 있습니다.`,409);m.status='확정';m.g=g;return{ok:true,cancelled:settle()}}
      if(b.do==='cancel'&&(m||r)){(m||r).status='취소';return{ok:true}}
      if(b.do==='paid'&&m){const x=m.list.find(x=>x.id===b.eid);if(!x)return E('신청자를 찾지 못했습니다.',404);x.paid=!!b.v;return{ok:true}}
      if(b.do==='remove'&&m){m.list=m.list.filter(x=>x.id!==b.eid);return{ok:true}}
      if(b.do==='rental'&&r){if(r.status!=='신청')return E('이미 처리된 신청입니다.',409);const x=needOk(r.g);if(x)return x;if(C.clash(st,ext,r))return E('그 사이 다른 일정이 확정되어 겹칩니다.',409);r.status='확정';return{ok:true,cancelled:settle(),rental:r}}
      if(b.do==='add'){const a={id:id(),date:b.date,g:+b.g,s:+b.s,e:+b.s+ +b.len,who:txt(b.who,30)||'직접 예약',phone:tel(b.phone),status:'확정'};
        if(!/^\d{4}-\d\d-\d\d$/.test(a.date)||a.date<today||![1,2].includes(a.g)||!(a.s>=0&&a.s<24&&b.len>0&&b.len<=12))return E('날짜와 시간을 확인해 주세요.');
        const x=needOk(a.g);if(x)return x;const k=C.clash(st,ext,a);if(k)return E(`겹칩니다: ${k.k} ${C.hh(k.s)}~${C.hh(k.e)}`,409);st.rentals.push(a);return{ok:true,cancelled:settle(),rental:a}}
      return E('처리할 항목을 찾지 못했습니다.',404);
    }));
  }
  return J(E('없는 주소입니다.',404));
};
