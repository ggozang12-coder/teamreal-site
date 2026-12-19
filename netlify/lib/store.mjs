import {getStore} from '@netlify/blobs';
import {fresh} from './core.mjs';
const open=()=>globalThis.__store||getStore({name:'gym',consistency:'strong'});
export async function read(){const r=await open().getWithMetadata('state',{type:'json',consistency:'strong'});return r?{st:r.data,etag:r.etag}:{st:fresh(),etag:null}}
/* 동시에 눌러도 하나씩만 통과 — 그 사이 바뀌었으면 다시 읽고 처음부터 판정 */
export async function change(fn){
  for(let i=0;i<8;i++){
    const{st,etag}=await read();const out=await fn(st);if(out&&out.error)return out;
    const w=await open().setJSON('state',st,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
    if(w.modified)return out||{ok:true};
    await new Promise(r=>setTimeout(r,40+Math.random()*120));
  }
  return{error:'신청이 몰려 저장하지 못했어요. 한 번만 다시 눌러 주세요.',code:503};
}
