import {readFile} from 'node:fs/promises'
const app=new URL('../../../../../apps/dsh-tavern/tavern-plugin/',import.meta.url)
const manifest=JSON.parse(await readFile(new URL('package.json',app),'utf8'))
if(manifest.name!=='dsh-tavern-plugin')throw Error('需要标准安装的 DSH Tavern')
const load=file=>import(new URL('lib/'+file+'.js',app))
export const {createChatJournalStore}=await load('domain/chat-journal-store')
export const {isStoryFloor}=await load('domain/story-transcript')
export const {lastRoundVariableChanges:delta}=await load('domain/foreground-variable-changes')
export const {currentBackgroundSessionId:background}=await load('domain/background-identity')
export const {markRequestHandled:mark,requestHandledBy:handled}=await load('domain/request-lineage')
export const {extractCardMvuVisibility,hasMvuVisibilityRules}=await load('domain/mvu-visibility')
export const {withModHidden}=await load('mod-tools')
// 旧版开局生成器已在部分酒馆移除。只忽略该文件本身缺失，不掩盖其他加载错误。
const legacy=new URL('lib/domain/session-seed-trajectory.js',app)
const old=await import(legacy).catch(error=>{
 if(error.code==='ERR_MODULE_NOT_FOUND'&&error.url===legacy.href)return null
 throw error
})
export const sessionSeedTrajectoryMessages=typeof old?.sessionSeedTrajectoryMessages==='function'?old.sessionSeedTrajectoryMessages:null
export function matchesLegacyOpening(input){
 if(!sessionSeedTrajectoryMessages)return false
 try{
  const prefix=sessionSeedTrajectoryMessages('')?.[2]?.text
  return typeof prefix==='string'&&!!prefix.trim()&&input.startsWith(prefix)
 }catch{return false}
}
if([createChatJournalStore,isStoryFloor,delta,background,mark,handled,extractCardMvuVisibility,hasMvuVisibilityRules,withModHidden].some(x=>typeof x!=='function'))throw Error('当前酒馆版本不兼容')
