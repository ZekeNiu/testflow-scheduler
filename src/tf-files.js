let pendingFile=null;
const library=()=>{let data=read(libKey,[]);return Array.isArray(data)?data:[]};
const pack=()=>({...structuredClone(state),title,metricCards,optimizerContext:TFOpt.context()});
const titleOf=t=>String(t||'体能测试排程').trim().slice(0,48)||'体能测试排程';
function welcome(){
 const list=library(),w=$('#welcome');
 $('#home-page').hidden=true;w.hidden=false;
 w.innerHTML=`<div class="startCard card">
 <div class="welcomeIntro"><h1>测试排程</h1>
 <p>${dirtyDraft?'继续设置 '+esc(dirtyDraft.info.title||'未命名方案'):'安排测试站点、人员和时间。'}</p>
 <div class="startActions">${dirtyDraft?btn('restoreDraft','继续编辑','','btn primary'):btn('blank','新建方案','','btn primary')}${btn('import','导入 JSON','','btn raised')}</div></div>
 <div class="welcomeArt" aria-hidden="true">${[[0,27,51],[14,31,43],[28,18,39],[43,29,37],[69,29,0]].map(([left,width,after],i)=>`<div style="--l:${left}%;--w:${width}%;--a:${after}%;--i:${i}"><i></i>${after?'<i></i>':''}</div>`).join('')}</div></div>
 ${list.length?`<section class="shelf"><h2>最近保存</h2>${list.slice(0,3).map((v,j)=>libraryItem(v,j,false)).join('')}</section>`:''}`;
}
function renameDialog(){if(dirtyDraft){config('global');focusForm('planTitle');return}modal('方案名称',`<form><input id="titleEdit" class="wideI" type="text" maxlength="48" value="${esc(title)}" aria-label="方案名称">${rowbuttons('完成','saveTitle')}</form>`);$('#titleEdit').select()}
function rename(){remember();title=titleOf($('#titleEdit').value);setupBar();stationList();chart();persist();hide()}
const fileChoice=(k,ic,name,desc,v='')=>btn(k,`<div><strong>${esc(name)}</strong><p>${esc(desc)}</p></div>`,v,'fileChoice');
const savedPlan=()=>activeId?library().find(x=>x.planId===activeId):null;
function contentKey(plan){
 try{
  const {metricCards:cards,optimizerContext:ctx,...params}=normalizePlan(plan);
  return JSON.stringify([titleOf(plan.title),params,cards||DEFAULT_METRICS,ctx?.options])
 }catch{return null}
}
function samePlan(v){return !!v&&!!hasPlan&&contentKey(v)===contentKey(pack())}
function refreshSave(){
 let b=$('#planActions [data-ui=archive]');
 if(!b||!hasPlan)return;
 const old=savedPlan(),synced=samePlan(old);
 b.textContent=synced?'另存为':old?'更新方案':'保存方案';
 b.title=synced?'当前版本已保存到“我的方案”':old?'更新已保存的方案，或另存为新方案':'保存到“我的方案”'
}
function recordOf(data,id=newSiteId()){return {...data,planId:id,saved:Date.now()}}
function preserveCurrent(list){
 if(!hasPlan)return list;
 const curr=pack(),key=contentKey(curr);
 if(key&&list.some(v=>contentKey(v)===key))return list;
 return [recordOf(curr),...list]
}
function libraryItem(v,j,manage=true){
 const when=Number(v.saved)>0?new Date(v.saved).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'早期保存';
 const total=v.stations?.filter(s=>s.enabled!==false).length||0;
 return `<div class="libEntry">${btn('load',`<span><strong>${esc(titleOf(v.title))}</strong> <span>${esc(v.n)} 人 · ${total} 站 · ${esc(modeLabel(v))}</span></span><time>${esc(when)}</time>`,j,'openPlan')}${manage?btn('removeArchive','删除',j,'btn sm ghost',`aria-label="删除 ${esc(titleOf(v.title))}"`):''}</div>`
}
function showLibrary(){
 const list=library(),draft=dirtyDraft&&dirtyDraft.origin===draftOrigin();
 modal('我的方案',`<div class="libTools"><span>仅保存在当前浏览器的个人资料中</span>${btn('import','导入 JSON','','btn raised sm')}</div>
 ${draft?`<div class="resumeLine"><span>${esc(dirtyDraft.info.title||'新方案')} · 编辑未完成</span>${btn('restoreDraft','继续编辑','','btn sm raised')}</div>`:''}
 <div class="libraryList">${list.length?list.map((v,j)=>libraryItem(v,j)).join(''):'<p class="shelfEmpty">还没有保存的方案</p>'}</div>${message()}`,true,'myPlans')
}
function archiveDialog(){
 if(dirtyDraft){restorePending();return}
 let old=savedPlan(),update=old&&!samePlan(old);
 modal(update?'更新方案':old?'另存为':'保存方案',`<form id="savePlanForm"><label class="infield"><span>方案名称</span><input id="archiveName" maxlength="48" value="${esc(old&&!update?title.slice(0,44)+' 副本':title)}"></label>
 ${update?`<p class="setHint">更新将替换“${esc(old.title)}”的已保存版本。</p>`:''}${message()}
 <div class="formActions">${btn('discard','取消')}${update?btn('saveAs','另存为'):''}${btn('saveArchive',update?'确认更新':'保存','','btn primary')}</div></form>`);
 $('#archiveName').select()
}
function saveArchive(asNew=false){
 let name=titleOf($('#archiveName').value);const old=savedPlan(),list=library();
 if(asNew&&old&&old.title===name)name=titleOf(name.slice(0,44)+' 副本');
 if(!checked?.result){wrong('请先修正方案');return}
 const update=!asNew&&old&&!samePlan(old),id=update?old.planId:newSiteId();
 const next=recordOf({...pack(),title:name},id);
 if(!store(libKey,[next,...list.filter(v=>v.planId!==id)])){wrong('保存失败，请先导出 JSON 备份');return}
 activeId=id;title=name;hide();setupBar();persist();toast(volatileStore.has(libKey)?'仅在本次会话中保留，请导出备份':update?'已更新方案':'已存入“我的方案”')
}
function removeDialog(i){
 const v=library()[i];if(!v)return;
 modal('删除已保存的方案',`<p>确定删除“${esc(v.title)}”吗？${activeId&&v.planId===activeId?'当前排程会保留。':''}</p>${message()}<div class="formActions">${btn('library','取消')}${btn('confirmDelete','删除',i,'btn danger')}</div>`)
}
function dropSaved(i){
 const list=library(),v=list[i];if(!v)return;
 list.splice(i,1);if(!store(libKey,list)){wrong('删除失败');return}
 if(v.planId===activeId){activeId=null;persist()}
 showLibrary()
}
function confirmLoad(file,source,fromLibrary=false){
 if(dirtyDraft){restorePending();wrong('请先应用或取消未完成的编辑');return}
 try{
 const next=normalizePlan(file),r=TestFlow.calculate(next),name=titleOf(file.title);
 if(!r.result)throw Error(r.errors[0].message);
 pendingFile={raw:next,title:name,id:fromLibrary?file.planId||null:null};
 if(fromLibrary&&!file.planId)pendingFile.legacyContent=JSON.stringify(file);
 const save=hasPlan&&!samePlan(savedPlan());
 modal(source,`<h3>${esc(name)}</h3>
 <div class="quietbox">${kv('测试人数',next.n+' 人')}${kv('组织方式',esc(modeLabel(next)))}${kv('总时长',duration(r.result.actual))}</div>
 <div class="fileRoute">${r.config.phases.map(p=>`<div>${r.config.phases.length>1?`<strong>${esc(p.name)}</strong>`:''}<span>${esc(r.config.stations.slice(p.start-1,p.end).map(s=>s.name).join(' · '))}</span></div>`).join('')}</div>
 <label class="togglefield" ${save?'':'hidden'}><input type="checkbox" id="saveOld" checked>将当前排程也保存到“我的方案”</label>${message()}${rowbuttons(fromLibrary?'打开方案':'确认载入','confirmLoad')}`)
 }catch(e){if(!root.open)showLibrary();wrong(e.message)}
}
function takeFile(){
 if(!pendingFile)return;
 if(hasPlan&&$('#saveOld').checked){
  const list=library(),next=preserveCurrent(list);
  if(list!==next&&!store(libKey,next)){wrong('无法保存当前排程，请先导出 JSON 备份');return}
 }
 if(pendingFile.legacyContent){
  const list=library(),item=list.find(v=>JSON.stringify(v)===pendingFile.legacyContent);
  if(item){
   const refreshed=ensureIds(pendingFile.raw);
   item.planId=newSiteId();item.stations=refreshed.stations;
   if(store(libKey,list))pendingFile.id=item.planId
  }
 }
 hide();TFTables.reset();clearPending();
 past.length=future.length=0;activeId=pendingFile.id;const file=pendingFile.raw;usePlan(file,pendingFile.title);if(!file.optimizerContext)TFOpt.restore(null);
 pendingFile=null;people=false;compact=false;refreshSave();go('home');toast('已载入方案')
}
$('#file').addEventListener('change',async e=>{
 let f=e.target.files?.[0];e.target.value='';if(!f)return;
 if(f.size>4000000){wrong('文件超过 4 MB，请核对是否为 TestFlow 方案');return}
 try{let file=JSON.parse((await f.text()).replace(/^\uFEFF/,''));if(!file.title)file.title=f.name.replace(/\.json$/i,'');confirmLoad(file,'导入方案')}catch{if(!root.open)showLibrary();wrong('无法识别，请选择有效的 TestFlow JSON 文件')}
});
function showExport(){
 modal('导出',`<p class="setHint">已应用的方案 · ${esc(title)} · 全部 ${state.n} 人</p><div class="filelist">${fileChoice('xlsx','table','Excel 工作簿','排程总览、人员排程、站点排程、到场安排') }${fileChoice('csv','file','CSV 明细','测试记录、整体休息与到场波次') }${fileChoice('json','save','JSON 方案备份','排程参数、指标和优化条件') }${fileChoice('offline','download','离线版 TestFlow','单个 HTML 文件，含当前方案')}</div>${message()}`)
}
const safeTitle=()=>title.replace(/[\\/:*?"<>|]/g,'_');
async function xlsx(el){
 el.disabled=true;
 try{if(!checked.result)return;download(await TestFlowExport.build(checked),safeTitle()+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');hide();toast('已生成 Excel 工作簿')}
 catch(e){wrong('工作簿生成失败，'+e.message)}
 finally{el.disabled=false}
}
function offline(){
 const hd=document.head.cloneNode(true);
 for(let node of [...hd.children])if(!node.matches('meta[charset],meta[name="viewport"],meta[name="theme-color"],meta[name="description"],meta[name="testflow-release"],title,link[rel="icon"][href^="data:"],style[data-testflow]'))node.remove();
 const scope='-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
 let style=hd.querySelector('meta[name="testflow-release"]');style.content='studio-offline';
 let data=JSON.stringify({...pack(),theme}).replace(/</g,'\\u003c');
 let html='<!doctype html>\n<html lang="zh-CN"><head>'+hd.innerHTML+'</head>\n<body>\n'+blankBody+'<template id="blank-body">'+blankBody+'</template><script type="application/json" id="bundled-plan" data-scope="'+scope+'">'+data+'<\/script>\n'+Array.from(document.scripts).filter(s=>s.id!=='bundled-plan'&&(!s.src)&&(s.id==='testflow-optimizer-worker'||s.hasAttribute('data-app'))).map(s=>s.outerHTML).join('\n')+'\n</body></html>';
 download(html,'TestFlow_'+safeTitle()+'.html','text/html;charset=utf-8');hide();toast('已生成独立离线文件')
}
function help(){
 modal('使用说明',`<div class="helpbody">
 <h3>安排测试</h3><p>点击“新建方案”设置测试人数和站点。创建后会自动存入“我的方案”。修改当前排程后可更新原方案，或另存一份。在“站点与阶段”中拖动站点排序，触屏上先长按再拖动。点开站点也可直接选择顺序和所属阶段。关闭窗口会保留草稿，点“取消”放弃修改，点“应用设置”更新排程。总览中直接调整工位和排序，可撤销或重做。</p>
 <h3>不同的组织方式</h3><p>个人流水线允许人员独立换站。全员逐站完成时，全体完成本站后一起换站。分阶段时，全员完成上一段后再进入下一段。分组轮转时可一起换站，或各组独立推进。灵活轮转优先选择本组没测过且可用的站点，不能保证全场最短。</p>
 <h3>时间轴</h3><p>把鼠标移到色块上，可查看当时的测试人员和等待人数。点击色块或聚焦后按回车，打开具体排程。点击顶部任一汇总指标可更换显示内容。点击方案名可改名。</p>
 <h3>核对时间</h3><p>从开场到收尾的总时长含准备、测试、整体休息和收尾。建议预留还包含机动时间。不开启具体日期时，时间从开场起算。等待从满足离站间隔后算起，扣除整体休息。</p>
 <h3>到场与优化</h3><p>同一时刻到场的人员计为一个波次。在“人员与设备”里填可用人数及各站每个工位或每批用人。工作人员可跨站调配，未计转场时间。各站设备独立时无需登记。共用设备时，添加一台设备并勾选使用它的所有站点。每台设备在测试和复位期间只能供一个工位或一批人使用。未登记的共享限制请在优化页声明。</p>
 <h3>本地保存与备份</h3><p>共用同一个浏览器个人资料的人可以看到同一批方案。共用电脑时，建议各自使用独立的浏览器个人资料。换设备或清除网站数据前，请先导出 JSON 备份。导出的 JSON 和离线网页都包含当前方案。</p>
 </div>`)
}
function saveCandidate(after,description){
 try{
  const ctx=structuredClone(TFOpt.context()),sites=TestFlow.validate(after).config?.stations;
  if(!sites)throw Error('请重新比较方案');
  ctx.options.capacityRanges=sites.map(s=>({inputIndex:s.inputIndex,max:Math.max(s.cap,ctx.options.capacityRanges.find(v=>v.inputIndex===s.inputIndex)?.max||0)}));
  const name=titleOf(`${title.slice(0,22)} · ${description||'调整方案'}`);
  const saved=normalizePlan({...schema(structuredClone(after)),metricCards,optimizerContext:ctx});
  if(!store(libKey,[recordOf({...saved,title:name}),...library()]))throw Error('保存空间不足');
  return true
 }catch(err){toast(err.message);return false}
}
