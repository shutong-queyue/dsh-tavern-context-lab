import assert from 'node:assert/strict'
import {text,auditBack} from './core.mjs'
import {front} from './send.mjs'
import {previewB} from './current-b.mjs'
export function inspect(c,a,reply){
 const ms=a.request.messages,fg=a.scope==='foreground',removed=fg?0:auditBack(ms).removed
 const rows=ms.map((m,i)=>({role:m.role,parts:i<removed?[[text(m),'',3,'已被替代的系统说明']]:[[text(m)]],extra:m.content.filter(b=>b.type!=='text').map(b=>b.type)}))
 if(!fg)return {rows}
 const u=ms.findLast(m=>m.role==='user'),rpc=u?.source?.rpcId
 const ids=c.messages.flatMap((m,i)=>rpc&&m.role==='user'&&m.source?.rpcId===rpc?[i]:[])
 if(ids.length===1){
  const r=front({...c,regenInProgress:false,messages:c.messages.slice(0,ids[0]+1)},ms,[false,true,true,true,true,false]);const labels=['','重复世界书段落','旧写作要求','旧查阅建议','旧改动通知']
  for(const [i,row] of rows.entries()){
   const raw=text(ms[i]),parts=[];let p=0
   for(const hit of r?.edits||[]){if(hit.i!==i)continue;assert(hit.pos>=p);parts.push([raw.slice(p,hit.pos)],[hit.block,'',hit.n===1?7:hit.n-2,labels[hit.n]]);p=hit.pos+hit.block.length}
   parts.push([raw.slice(p)]);assert.equal(parts.map(x=>x[0]).join(''),raw);assert.equal(parts.map(x=>x[1]??x[0]).join(''),text(r?.messages[i]??ms[i]));row.parts=parts
  }
 }
 return {rows,b:previewB(c,rows,reply,ms)}
}
