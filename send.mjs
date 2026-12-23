import {createHash} from 'node:crypto'
import {isDeepStrictEqual as equal} from 'node:util'
import {delta,background,mark,handled,extractCardMvuVisibility,hasMvuVisibilityRules,withModHidden,matchesLegacyOpening} from './host.mjs'
import {text,size,auditBack} from './core.mjs'
const stage='dsh-context-lab/v4',hash=x=>createHash('sha256').update(x).digest('hex'),single=m=>m?.content?.length===1&&m.content[0].type==='text',set=(m,s)=>({...m,content:[{...m.content[0],text:s}]}),value=m=>m.variables?.[m.swipeId||0]?.stat_data
export const config=(data,id)=>data?.games?.[id]??Array(6).fill(false)
const validFlags=f=>Array.isArray(f)&&f.length===6&&f.every(x=>typeof x==='boolean')
const metadata=new WeakMap()
async function info(store,id,c){
 let cache=metadata.get(store);if(!cache)metadata.set(store,cache=new Map())
 if(!Number.isFinite(c?.createdAt)&&cache.has(id))return cache.get(id)
 const row=Number.isFinite(c?.createdAt)?c:await store.read(id)
 if(row?.id!==id||!Number.isFinite(row.createdAt)||!row.cardPath)return null
 const entry={path:row.cardPath,time:row.createdAt};cache.set(id,entry);return entry
}
// 同卡默认值按创建时间生效；已有存档显式设置优先，旧版本未设置的历史局不追溯开启。
export async function resolveFlags(data,c,store){
 const id=c.id,own=config(data,id)
 if(validFlags(data?.games?.[id]))return own
 if(!validFlags(own)||!c.cardPath)return Array(6).fill(false)
 const here=await info(store,id,c);if(!here)return own
 const versions=data?.cards?.[here.path]||[]
 const match=versions.find(x=>x.from<=here.time&&validFlags(x.flags));if(match)return match.flags
 let best=-Infinity,flags=own
 for(const [key,f] of Object.entries(data?.games||{})){
  if(!/^chat-[a-z0-9-]+$/i.test(key)||!validFlags(f)||data?.edited?.[key])continue
  try{const old=await info(store,key);if(old?.path===here.path&&old.time<here.time&&old.time>best){best=old.time;flags=f}}catch{}
 }
 return flags
}
export const fingerprint=ms=>hash(JSON.stringify(ms.map(m=>[m.role,m.id,text(m)])))
export const packetPattern=/^【当前变量｜(上轮已结算|开局初值|上轮结算失败，沿用结算前存档)】\n([^\n]+)$/gm
export function packets(ms){const found=[];for(const [i,m] of ms.entries())if(m.role==='user')for(const hit of text(m).matchAll(packetPattern))try{const data=JSON.parse(hit[2]).stat_data;if(data&&typeof data==='object'&&!Array.isArray(data))found.push({index:i+1,source:hit[1],groups:Object.keys(data).length,chars:[...hit[2]].length})}catch{}return found}
export function snapshot(c,prev){
 const card=c.cardDefinitionSnapshot,data=prev&&value(prev),status=prev?.mvu?.receipt?.status
 if(!c.mvu?.enabled||!card?.extensions||!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length)return {reason:'缺少可用的存档变量'}
 if(Object.keys(card.extensions.dsh_tavern?.mvuVisibility||{}).length||hasMvuVisibilityRules(withModHidden(extractCardMvuVisibility(card),card)))return {reason:'存在变量可见性限制，保留酒馆原文'}
 if(prev.mvu?.pending)return {reason:'结算尚未结束'}
 const source=prev.greeting&&c.mvu.openingInitialization?.status==='complete'?'开局初值':['updated','unchanged'].includes(status)?'上轮已结算':status==='error'&&prev.mvu.modified===false&&prev.mvuBaseline?.swipeId===(prev.swipeId??0)&&equal(data,prev.mvuBaseline.variables?.stat_data)?'上轮结算失败，沿用结算前存档':null
 if(!source)return {reason:'无法核实当前分支的上轮结算或结算前存档'}
 return {data,source,payload:`【当前变量｜${source}】\n`+JSON.stringify({stat_data:data})}
}
export const records=new Map()
export function front(c,ms,flags){
 let history=c.messages
 // 重生成可能仍保留被替换的回复。只用同一输入之前的状态。
 if(c.regenInProgress){const rpc=ms.findLast(m=>m.role==='user'&&m.source?.kind==='user')?.source?.rpcId
  const hits=history.flatMap((m,i)=>rpc&&m.role==='user'&&m.source?.rpcId===rpc?[i]:[])
  if(hits.length===1)history=history.slice(0,hits[0]+1)
 }
 const pi=history.findLastIndex(m=>m.role==='assistant'&&(m.text||m.greeting)),prev=history[pi];if(!prev)return
 const normal=ms.findLastIndex(m=>m.role==='user'&&m.source?.kind==='user'),seed=normal<0&&prev.greeting&&pi===0
 const idx=seed?ms.findLastIndex(m=>m.role==='user'&&m.source?.form==='synthetic-trajectory'&&m.source.kind==='plugin:dsh-tavern'):normal,u=ms[idx],before=ms[idx-1]
 if(idx<1||!single(u)||before?.role!=='assistant'||ms.slice(idx+1).some(m=>m.role==='user'))return
 // 仅初值或界面开场在新版酒馆中可能以全角空格占位。核对本局原生开场标识和本轮玩家输入。
 const placeholder=()=>pi===0&&prev.greeting===true&&prev.text===''&&c.openingText==='\u3000'&&single(before)&&text(before)===c.openingText&&before.source?.kind==='model'&&before.source.provider==='dsh-tavern'&&before.source.model==='character-card'&&typeof c.id==='string'&&!!c.id&&before.id==='tavern-opening:'+hash(c.id)&&history.length===2&&history[1].role==='user'&&history[1].source?.rpcId===u.source.rpcId
 if(seed){if(before.source?.model!=='synthetic-trajectory'||!matchesLegacyOpening(text(u))||history.slice(1).some(m=>m.role==='user'&&(!m.text||!text(u).includes(m.text))))return}
 else if(!u.source.rpcId||(!prev.greeting&&((before.source?.tavernStoryTurn!=null?before.source.tavernStoryTurn!==prev.turn:history.filter(m=>m.role==='assistant'&&m.text===text(before)).length!==1)||!prev.text||prev.text!==text(before)))||(prev.greeting&&before.source?.model!=='synthetic-trajectory'&&text(before)!==prev.text&&!placeholder())||history.slice(pi+1).some(m=>m.role==='user'&&m.source?.rpcId!==u.source.rpcId))return
 const head={...c,messages:history.slice(0,pi+1)},current=text(u),unique=(s,x)=>!!x&&s.includes(x)&&s.indexOf(x)===s.lastIndexOf(x),savings=Array(6).fill(0),changes=[0,0,0,0,0,0],out=ms.slice(),prior=packets(ms)
 const {data,payload,source,reason}=snapshot(c,prev),allowed=!!payload
 if(prior.length&&(!allowed||prior.length!==1||prior[0].index!==idx+1||!unique(current,payload)))return
 const expected=allowed?delta(head):null,tail=(u.source.sections||[]).filter(s=>s.name==='tavern:runtime-preset-back').map(s=>s.text),hasNow=expected&&unique(current,expected)&&current.endsWith([expected,...tail].join('\n\n'))
 const end=tail.length?'\n\n'+tail.join('\n\n'):'',tailOK=current.endsWith(end),insertAt=current.length-end.length
 let replace=!!(!prior.length&&flags[0]&&allowed&&tailOK&&(hasNow||(!expected&&!current.includes('<variable_changes>'))))
 const inputs=new Map(),old=[],edits=[]
 for(let i=0;i<=pi;i++){const m=history[i];if(m.role==='user'&&m.source?.rpcId){const key=m.source.rpcId;inputs.set(key,inputs.has(key)?-1:i)}}
 const repeated=new Set(),rawNow=history[pi+1]
 if(flags[1]&&!seed&&rawNow?.source?.rpcId===u.source?.rpcId&&rawNow.text&&current.startsWith(rawNow.text+'\n\n')){
  for(const t of u.source?.sections||[]){const str=t.text;if(typeof str==='string'&&/^<lorebook_activated>\n[\s\S]+\n<\/lorebook_activated>$/.test(str)&&unique(current,str)&&current.indexOf(str)>rawNow.text.length)repeated.add(str)}
 }
 for(let i=0;i<idx;i++){
  const m=ms[i];if(m.role!=='user'||!single(m))continue;const src=text(m),j=inputs.get(m.source?.rpcId),raw=history[j]?.text
  if(!raw||!src.startsWith(raw)||!/^\n{2,}</.test(src.slice(raw.length))){if(src.includes('<variable_changes>'))replace=false;continue}
  const pos=raw.length,prefix=raw;let rest=src.slice(pos)
  if(raw.includes('<variable_changes>'))replace=false
  if(rest.includes('<variable_changes>')){const d=delta({...c,messages:history.slice(0,j)});const suffix=(m.source.sections||[]).filter(s=>s.name==='tavern:runtime-preset-back').map(s=>s.text);if(!unique(rest,d)||!(rest.endsWith(d)||rest.endsWith([d,...suffix].join('\n\n'))))replace=false;else old.push([i,d])}
  const rx=/^<(lorebook_activated|post_history|lorebook_title_hints|lorebook_files_update)>\n[\s\S]*?^<\/\1>$/gm
  rest=rest.replace(rx,(block,k,offset)=>{
   const n=['','lorebook_activated','post_history','lorebook_title_hints','lorebook_files_update'].indexOf(k)
   if(!flags[n]||!unique(src,block)||!m.source.sections?.some(t=>t.text===block))return block
   if(n===1&&!repeated.has(block))return block
   if(n===2&&!u.source?.sections?.some(t=>t.text?.startsWith('<post_history>')&&current.includes('\n\n'+t.text)))return block
   savings[n]+=[...block].length;changes[n]++;edits.push({i,pos:pos+offset,block,n});return ''
  })
  if(prefix+rest!==src)out[i]=set(m,prefix+rest)
 }
 let next=current;if(replace){for(const [i,d] of old){const s=text(out[i]),p=s.lastIndexOf(d);if(p<0)return;out[i]=set(out[i],s.slice(0,p)+s.slice(p+d.length))}next=hasNow?current.replace(expected,()=>payload):current.slice(0,insertAt)+'\n\n'+payload+end;changes[0]=Math.max(1,old.length+Number(!!hasNow))}
 savings[0]=old.reduce((n,[,s])=>n+(changes[0]?[...s].length:0),0)+[...current].length-[...next].length
 if(prior.length&&!changes.some(Boolean))return
 if(next!==current)out[idx]=set(u,next)
 if(out.some((m,i)=>m!==ms[i]&&!text(m).trim()))return
 return {messages:out,edits,changes,savings,variableReason:reason||(!replace&&flags[0]?'无法安全分离历史或当前变量段':null),source,idx,segments:replace?[...old,...(hasNow?[[idx,expected]]:[])]:[],insertAt,insert:replace?(hasNow?payload:'\n\n'+payload):null}
}
export function back(ms){const task=ms.filter(m=>m.role==='user'&&text(m).startsWith('<authoritative_state>'));if(task.length!==1||!text(task[0]).includes('Task type: state settlement'))return;const {removed}=auditBack(ms);if(removed)return {messages:ms.slice(removed),savings:[0,0,0,0,0,size(ms.slice(0,removed))],changes:[0,0,0,0,0,removed]}}
export function install(ctx,read,store,record){ctx.on('llm/stream',(req,next)=>{
 if(req?.purpose!==undefined||!Array.isArray(req?.messages)||!handled(req,'full-template')||handled(req,stage)||!req.sessionId)return next()
 return (async function*(){let changed,summary
 try{const sessions=await read('sessions.json'),prefs=await ctx.tavern.readPluginData(),sid=req.sessionId,fg=Object.hasOwn(sessions,sid);if(fg||sid.startsWith('background-'))for(const [game,id] of Object.entries(sessions)){
 if(fg&&game!==sid||!/^chat-[a-z0-9-]+$/i.test(id))continue
 const c=!fg&&typeof store.readSessionState==='function'?await store.readSessionState(id):await store.read(id);if(!c||c.id!==id||!['story','script'].includes(c.mode)||!fg&&background(c)!==sid)continue
 const flags=await resolveFlags(prefs,c,store);if(!record&&(fg?!flags.slice(0,5).some(Boolean):!flags[5]))continue
 const r=fg?front(c,req.messages,flags):flags[5]?back(req.messages):null,ms=r?.messages||req.messages,changes=r?.changes||[0,0,0,0,0,0];if(changes.some(Boolean))changed=mark({...req,messages:ms},stage)
 const key=id+fingerprint(ms);const receipt={id,hash:fingerprint(ms),flags,variableReason:fg&&flags[0]&&!changes[0]?(r?.variableReason||'已有完整变量或未核实正文边界'):null,changes,before:size(req.messages),after:size(ms),time:Date.now(),fg};records.set(key,receipt);if(record)try{const all=fg?(flags.slice(0,5).every(Boolean)?r:front(c,req.messages,Array(6).fill(true))):r||back(req.messages);const savings=all?.savings||Array(6).fill(0);if(receipt.before-size(all?.messages||req.messages)===savings.reduce((a,b)=>a+b,0)&&receipt.before-receipt.after===savings.reduce((a,b,i)=>a+(flags[i]?b:0),0))summary={...receipt,savings,possible:all?.changes||Array(6).fill(0)}}catch{};if(records.size>80)records.delete(records.keys().next().value);break
 }}catch(err){console.warn('上下文管理：未能核验，本次按原文发送',err?.name)}
 if(changed)yield* ctx.llm.stream(changed);else yield* next()
 if(summary)try{await record(summary)}catch{console.warn('上下文管理：效果记录未保存')}
 })()
 },{global:true,prepend:true})}
