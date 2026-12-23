/* 15분마다: 쉐어잇 새 예약 · 겹침 · 주소 오류를 찾아 신청서(alert)로 보낸다 → 메일로 받음 */
import * as C from '../lib/core.mjs';
import {read,change} from '../lib/store.mjs';
export const config={schedule:'*/15 * * * *'};
const line=x=>`${x.date} ${C.hh(x.s)}~${C.hh(x.e)} ${x.g}체육관 ${x.k||'쉐어잇'}${x.t?' ('+x.t+')':''}`;
export default async()=>{
  const{st}=await read();if(!st.shareit[1]&&!st.shareit[2])return;
  const today=C.kst().date,{ext,ok}=await C.shareit(st),msgs=[];
  const key=x=>'s|'+x.g+'|'+x.date+'|'+x.s+'|'+x.e, ck=c=>'c|'+c.map(x=>x.g+x.date+x.s+x.k).join('|');
  const future=ext.filter(x=>x.date>=today),con=C.conflicts(st,ext,today),seen=new Set(st.seen||[]),add=[];
  for(const x of future)if(!seen.has(key(x))){add.push(key(x));msgs.push('새 예약: '+line(x))}
  for(const c of con)if(!seen.has(ck(c))){add.push(ck(c));msgs.unshift('⚠ 겹침: '+line(c[0])+' ↔ '+line(c[1]))}
  /* 쉐어잇이 잠깐 느린 건 넘기고, 45분(3번) 연속 못 읽을 때만 알린다 */
  const fail={...(st.fail||{})};for(const g of[1,2])fail[g]=ok[g]==='err'?(fail[g]||0)+1:0;
  await change(s=>{s.fail=fail});
  for(const g of[1,2]){const k='e|'+g+'|'+today;if(fail[g]>=3&&!seen.has(k)){add.push(k);msgs.push(`쉐어잇 ${g}체육관 일정을 45분째 읽지 못하고 있습니다. 쉐어잇 캘린더 주소를 확인해 주세요.`)}}
  if(!msgs.length)return;
  const r=await fetch((process.env.URL||'')+'/',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'form-name':'alert',subject:'[일정 알림] '+msgs[0].slice(0,110),'제목':msgs[0].slice(0,120),'내용':msgs.join('\n')}).toString()});
  /* 메일 접수가 된 것만 '알림 보냄'으로 남긴다 */
  if(r.ok)await change(s=>{const live=new Set([...future.map(key),...con.map(ck)]);s.seen=[...new Set([...(s.seen||[]),...add])].filter(k=>k.startsWith('e|')?k.endsWith(today):live.has(k)).slice(-600)});
};
