import electron from 'electron';
import path from 'node:path';
import {locales,t} from '../shared/i18n.js';
import {themes} from '../shared/themes.js';
import {currentNetwork,networkSettings} from './network-policy.js';
import {readBundle,writeBundle,validate} from './backup-file.js';
import {randomUUID} from 'node:crypto';
import {fileMapper} from './migration-files.js';
import {assetPlan} from './model-migration.js';
import {readChats,writeChats} from './migration.js';

const {dialog}=electron;
const names={settings:'全局配置',history:'全部历史版本',files:'原文件与工作区',chats:'AI 对话与记忆',knowledge:'知识库索引',all:'全部迁移'};
const modes={standard:'标准',intranet:'内网',offline:'离线'};
function preferences(p) {
  validate(typeof p?.locale==='string'&&Object.hasOwn(locales,p.locale)&&typeof p.theme==='string'&&
    Object.hasOwn(themes,p.theme)&&typeof p.toured==='boolean');
  return {locale:p.locale,theme:p.theme,toured:p.toured};
}

export function registerBackup({getWindow,ipc,ai,network,history,knowledge,getWorkspaces}) {
  let busy=false;
  const canceled={ok:true,canceled:true};
  ipc.handle('lulu:backup',async(_event,kind,action,input)=>{
    if(typeof kind!=='string'||!Object.hasOwn(names,kind)||
       !['export','import'].includes(action))return {ok:false};
    if(busy)return {ok:false,error:t('正在处理备份')};
    busy=true;
    const owner=getWindow();
    const preventClose=e=>e.preventDefault();
    owner.prependListener('close',preventClose);
    try {
      const {password}=input;
      const all=kind==='all',hasSettings=all||kind==='settings',hasFiles=all||kind==='files';
      const hasChats=all||kind==='chats',hasIndex=all||kind==='knowledge';
      const extension='lulu-'+kind;
      const filters=[{name:'Lulu MD · '+t(names[kind]),extensions:[extension]}];
      const stamp=new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
      if(action==='export') {
        const {filePath:target,canceled:skip}=await dialog.showSaveDialog(getWindow(),{
          filters,defaultPath:'Lulu MD '+t(names[kind])+' '+stamp+'.'+extension,
          properties:['showOverwriteConfirmation','createDirectory'],
        });
        if(skip||!target)return canceled;
        if(path.extname(target).toLowerCase()!=='.'+extension)throw Error('请保留备份文件的扩展名');
        if(kind==='history') {
          await history('export',{target,password});
          return {ok:true,file:target};
        }
        const chats=[],records=hasChats?await ai.chats(input.visible,input):[];
        const header={created:Date.now(),models:0,libraryCount:records.length,memories:records.filter(r=>!r.turns).length,turns:records.reduce((n,p)=>n+(p.turns?.length||0),0)};
        if(hasSettings)Object.assign(header,{prefs:preferences(input.prefs),ai:await ai.snapshot(),
          network:currentNetwork(),history:await history('settings')});
        if(hasIndex)await knowledge();
        let assets;
        if(hasSettings||hasIndex){
          const {config,packs}=await knowledge.host.snapshot(all&&input.includeModels===true);
          if(hasSettings)header.retrieval=config;
          if(hasIndex){
            assets=assetPlan(knowledge.host.config(),packs,await knowledge.libraries(),input.includeVectors!==false);
            header.assets=packs.map(({id,version})=>({id,version}));
          }
        }
        if(hasFiles||hasIndex) {
          const summary=await history('pack',{kind,target,password,header,chats,records,assets,
            workspaces:hasFiles?await getWorkspaces():[],temporary:input.temporary||[]});
          return {ok:true,file:target,summary};
        }
        await writeBundle(target,kind,password,write=>{write(header);writeChats(write,chats,records);});
        return {ok:true,file:target};
      }
      const selected=await dialog.showOpenDialog(getWindow(),{filters,properties:['openFile']});
      const source=selected.filePaths?.[0];
      if(selected.canceled||!source)return canceled;
      const {token,data,chats,meta}=await readBundle(source,kind,password,reader=>{
        const data=reader.json();
        validate(Number.isSafeInteger(data?.created));
        const chats=hasChats?readChats(reader,data):[];
        if(kind==='settings'||kind==='chats')reader.end();
        return {token:reader.token,data,chats,meta:all?reader.json():null};
      });
      const detail=[path.basename(source),new Date(data.created).toLocaleString()];
      if(hasFiles)detail.push(t('将恢复 {files} 个文件，跳过 {skipped} 项。',data));
      if(hasChats)detail.push(t('聊天记录 · {turns} 轮问答 · {memories} 条记忆',{memories:0,...data}));
      if(hasIndex)detail.push(t('{libraries} 个知识库 · {indexed} 篇文档',data));
      if(kind==='history'||all) {
        validate(Number.isSafeInteger(data.docs)&&Number.isSafeInteger(data.count));
        detail.push(t('{docs} 个文档 · {count} 个版本',data),t('合并历史并跳过重复版本，不会覆盖原文件。'));
      }
      if(hasSettings) {
        if(data.retrieval!==undefined){
          const model=data.retrieval;
          validate(model&&typeof model==='object'&&!Array.isArray(model));
          validate(model.services===undefined||Array.isArray(model.services)&&model.services.length<=2&&
            model.services.every(s=>['embedding','rerank'].includes(s?.kind)&&typeof s.endpoint==='string'&&typeof s.model==='string'));
          validate(model.overrides===undefined||model.overrides&&typeof model.overrides==='object'&&!Array.isArray(model.overrides));
          await knowledge.host.ready();
        }
        data.prefs=preferences(data.prefs);
        data.network=networkSettings(data.network);
        validate(Array.isArray(data.ai?.profiles)&&data.ai.profiles.length<=20&&data.history?.config);
        detail.push(locales[data.prefs.locale]+' · '+t(themes[data.prefs.theme].name)+' · '+t(modes[data.network.mode]),
          ...data.ai.profiles.map(p=>p.model+' · '+new URL(p.endpoint).origin),
          t(all?'将替换本机设置，合并历史和聊天记录，并将工作区恢复到新目录。':'将替换本机设置和 AI 配置，保留已有的文件排除规则。聊天记录不随配置迁移。'));
      }
      if(kind==='chats')detail.push(t('合并会话和记忆，保留本机记录。导入内容需授权才能用于模型，不含密钥。'));
      const {response}=await dialog.showMessageBox(getWindow(),{type:'warning',message:t('确认导入')+' · '+t(names[kind]),
        detail:detail.join('\n'),buttons:[t('取消'),t('确认导入')],defaultId:0,cancelId:0,noLink:true});
      if(response!==1)return canceled;
      if(kind==='history')return {ok:true,result:await history('import',{source,password,token})};
      let directory,folderName;
      if(hasFiles) {
        const folder=await dialog.showOpenDialog(getWindow(),{title:t('选择恢复位置'),properties:['openDirectory','createDirectory']});
        if(folder.canceled||!folder.filePaths?.length)return canceled;
        directory=folder.filePaths[0];
        if(all) {
          folderName='Lulu MD-'+randomUUID();
          const resolve=fileMapper(meta,path.join(directory,folderName));
          chats.mapPath=file=>(path.win32.isAbsolute(file)||path.posix.isAbsolute(file))?resolve(file):file;
        }
      }
      if(hasIndex)await knowledge();
      const responseData={ok:true};
      const commit=async()=>{
        if(kind==='settings')await history('configure',data.history);
        if(hasFiles||hasIndex)Object.assign(responseData,await history('unpack',{source,password,kind,token,directory,folderName,
          vectorDir:hasIndex?knowledge.host.config().index:undefined}));
      };
      if(hasSettings) {
        responseData.ai=await ai.restore(data.ai,()=>network(data.network,commit),all?chats:undefined,input.visible);
        responseData.prefs=data.prefs;
      } else if(hasChats)responseData.ai=await ai.restore(null,commit,chats,input.visible);
      else await commit();
      if(hasChats)Object.assign(responseData,{turns:data.turns,memories:data.memories||0});
      // The documents and databases are committed. Optional model installation
      // and index activation must not turn a successful restore into a retry.
      if(hasSettings&&data.retrieval)try{
        await knowledge.host.restore(data.retrieval,all&&data.assets?.length?responseData.files.root:null,responseData.knowledge?.libraryIds);
      }catch{responseData.modelWarning=true;}
      if(responseData.knowledge)try{
        await knowledge(responseData.knowledge.ids);
      }catch{responseData.modelWarning=true;}
      return responseData;
    } catch(e) {
      // Do not propagate parser errors containing credentials or document text.
      const safe=['备份密码错误或文件损坏','备份密码至少需要 8 个字符','请保留备份文件的扩展名','备份记录过大',
        '请检查工作区和临时文件是否可读取','知识库正在索引，请稍后重试','文件内容已变化，请重试','请检查 AI 设置',
        '请先停止当前请求','系统密钥存储不可用，请检查后重试','历史空间不足，请清理或提高上限','对话空间不足，请清理或提高上限','历史数据校验失败','历史记录不可用'];
      return {ok:false,error:t(safe.includes(e.message)?e.message:'备份操作失败，请检查文件、权限和可用空间')};
    } finally {owner.removeListener('close',preventClose);busy=false;}
  });
}
