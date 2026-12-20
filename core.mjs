import {createHash} from 'node:crypto'
export const chars=s=>Array.from(s).length
export const text=m=>m.content.filter(b=>b.type==='text').map(b=>b.text).join('')
export const size=ms=>ms.reduce((n,m)=>n+chars(text(m)),0)
// 只匹配酒馆标准的整段替换标记，不写入任何指令。
const replaces=s=>typeof s==='string'&&createHash('sha256').update(s).digest('hex')==='a2bfe28f8eadaf8ddee1657b0241057d66ff0b30df25a17b884984a3095e18f9'
export function auditBack(ms){
 const end=ms.findIndex(m=>m.role!=='system'), task=ms.filter(m=>m.role==='user'&&text(m).startsWith('<authoritative_state>'))
 const block=b=>b?.type==='text'&&typeof b.text==='string'&&b.text.startsWith('<lorebook_constant>')&&b.text.trimEnd().endsWith('</lorebook_constant>')
 const can=end>1&&task.length===1&&task[0].content.length===1&&text(task[0]).includes('Task type: state settlement')&&ms[0].content.every(block)&&ms[0].content.length>0&&ms.slice(1,end).every(m=>m.content.length===2&&m.content[0].type==='text'&&replaces(m.content[0].text)&&block(m.content[1]))
 return {removed:can?end-1:0}
}
