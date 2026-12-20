import {isDeepStrictEqual as eq} from 'node:util'
import {chars,text} from './core.mjs'
import {front,packets} from './send.mjs'
// 试算只用所选请求所属分支的上一条存档，绝不拿最新楼数据回填旧记录。
export function previewB(c,rows,reply,ms){
 const skip=reason=>({reason})
 if(!ms||packets(ms).length)return skip('已有完整变量或缺少可核实的请求')
 const idx=ms.findLastIndex(m=>m.role==='user'),user=ms[idx];if(!user)return skip('没有找到正文输入')
 const seed=user.source?.form==='synthetic-trajectory',rpc=user.source?.rpcId
 const hits=c.messages.flatMap((m,i)=>m.role==='user'&&(seed?i===1&&!!m.text&&text(user).includes(m.text):rpc&&m.source?.rpcId===rpc)?[i]:[])
 if(hits.length!==1)return skip('无法对应当前分支的唯一一条玩家输入')
 const j=hits[0],prev=c.messages[j-1],last=c.messages[j+1],raw=c.messages[j].text
 if(prev?.role!=='assistant'||last?.role!=='assistant'||!raw||(!seed&&text(user)!==raw&&!text(user).startsWith(raw+'\n\n'))||!eq(prev.variables?.[prev.swipeId??0]?.stat_data,last.mvuBaseline?.variables?.stat_data))return skip('历史输入或结算前状态无法核对，不借用其他楼的变量')
 const r=front({...c,messages:c.messages.slice(0,j+1)},ms,[true,false,false,false,false,false]);if(!r?.insert)return skip(r?.variableReason||'无法核对当时的正文分支或变量段')
 const next=structuredClone(rows),name='完整当前变量';let before=0,added=false
 for(const [i,s] of r.segments){const row=next[i],pos=text(ms[i]).lastIndexOf(s);let n=0,found=false
  row.parts=row.parts.flatMap(p=>{const k=pos-n;n+=p[0].length;if(k<0||p.length!==1||p[0].slice(k,k+s.length)!==s)return [p];found=true;return [[p[0].slice(0,k)],[s,'',6,name],...(i===idx?[[ '',r.insert,6,name]]:[]),[p[0].slice(k+s.length)]]})
  if(!found)return skip('无法完整分离历史变量段');before+=chars(s);if(i===idx)added=true
 }
 if(!added){let n=0,done=false;next[idx].parts=next[idx].parts.flatMap(p=>{const k=r.insertAt-n;n+=p[0].length;if(done||k<0||k>p[0].length||p.length!==1)return [p];done=true;return [[p[0].slice(0,k)],['',r.insert,6,name],[p[0].slice(k)]]});if(!done)return skip('变量插入位置无法核对')}
 for(const [i,row] of next.entries())if(row.parts.map(p=>p[0]).join('')!==text(ms[i])||row.parts.map(p=>p[2]===6?p[1]:p[0]).join('')!==text(r.messages[i]))return skip('试算与发送处理不一致，保留原文')
 rows.splice(0,rows.length,...next)
 const body=r.insert.trimStart().split('\n')[1];return {turn:prev.turn,count:r.segments.length,fields:Object.keys(JSON.parse(body).stat_data),before,after:chars(r.insert),body:chars(body),source:r.source,index:idx+1,tail:idx===ms.length-1&&j===c.messages.length-2&&reply===last.text&&!prev.swipeId&&r.source==='上轮已结算'}
}
