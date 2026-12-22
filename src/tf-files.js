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
  return JSON.stringify([titleOf(plan.title),params,cards||DEFAULT_METRICS,ctx?.options,ctx?.resource])
 }catch{return null}
}
function samePlan(v){if(!v||!hasPlan)return false;const a=contentKey(v);return a!==null&&a===contentKey(pack())}
function refreshSave(){
 const b=$('#planActions [data-ui=archive]');
 if(!b||!hasPlan)return;
 const saved=samePlan(savedPlan());
 b.textContent='保存方案';
 b.title=saved?'已保存，可另存为新方案':'保存当前排程到“我的方案”'
}
function recordOf(data,id=newSiteId()){return {...data,planId:id,saved:Date.now()}}
function preserveCurrent(list){
 if(!hasPlan)return list;
 const curr=pack(),key=contentKey(curr);
 if(key&&list.some(v=>contentKey(v)===key))return list;
 return [recordOf(curr),...list]
}
function planMeta(v){
 const total=v.stations?.filter(s=>s.enabled!==false).length||0;
 return `${esc(v.n)} 人 · ${total} 站 · ${esc(modeLabel(v))}`
}
function libraryItem(v,j,manage=true,current=false){
 const when=Number(v.saved)>0?new Date(v.saved).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'早期保存';
 const name=esc(titleOf(v.title));
 return `<div class="libEntry${current?' isCurrent':''}">
 ${btn('load',`<span><strong>${name}</strong><span>${planMeta(v)}</span></span><time>${when}</time>`,j,'openPlan')}
 ${manage?`<div class="entryTools">${btn('export','导出',current?'current':j,'btn sm ghost',`aria-label="导出 ${name}"`)}${btn('removeArchive','删除',j,'btn sm ghost',`aria-label="删除 ${name}"`)}</div>`:''}</div>`
}
let shownPlans=[];
function showLibrary(){
 const list=shownPlans=library(),draft=dirtyDraft&&dirtyDraft.origin===draftOrigin();
 const current=activeId?list.findIndex(v=>v.planId===activeId&&samePlan(v)):-1;
 const others=list.map((v,j)=>j===current?'':libraryItem(v,j)).join('');
 const now=!hasPlan?'':`<section class="libCurrent"><h3>当前排程</h3>${current>=0?libraryItem(list[current],current,true,true):`<div class="libEntry isCurrent">
 <div class="openPlan"><span><strong>${esc(title)}</strong><span>${planMeta(state)} · ${savedPlan()?'有未保存的修改':'尚未保存'}</span></span></div>
 <div class="entryTools">${btn('export','导出','current','btn sm ghost')}${btn('saveCurrent','保存方案','','btn raised sm')}</div></div>`}</section>`;
 modal('我的方案',`<div class="libTools"><span>仅保存在当前浏览器的个人资料中</span>${btn('import','导入 JSON','','btn raised sm')}</div>
 ${draft?`<div class="resumeLine"><span>${esc(dirtyDraft.info.title||'新方案')} · 编辑未完成</span>${btn('restoreDraft','继续编辑','','btn sm raised')}</div>`:''}
 ${now}${others?`<section class="libraryList"><h3>已保存</h3>${others}</section>`:!hasPlan?'<p class="shelfEmpty">还没有保存的方案</p>':''}${message()}`,true,'myPlans')
}
function copyName(){
 const names=new Set(library().map(p=>p.title));
 for(let i=1;;i++){
  const suffix=' 副本'+(i===1?'':' '+i),name=title.slice(0,48-suffix.length)+suffix;
  if(!names.has(name))return name
 }
}
let saving=null;
function archiveDialog(){
 if(dirtyDraft){restorePending();return}
 const old=savedPlan();
 saving={old,updateName:title,copyName:old?copyName():title,copy:false};
 modal('保存方案',`<form id="savePlanForm">
 ${old?`<div class="seg saveModes">${btn('saveOriginal','更新原方案','','sel','aria-pressed="true"')}${btn('saveAs','另存为','','','aria-pressed="false"')}</div>`:''}
 <label class="infield"><span>方案名称</span><input id="archiveName" maxlength="48" value="${esc(title)}"></label>
 <p class="setHint" id="saveInfo"></p>${message()}
 <div class="formActions">${btn('discard','取消')}${btn('saveArchive','保存','','btn primary')}</div></form>`);
 $('#archiveName').addEventListener('input',renderSave);
 renderSave();$('#archiveName').select()
}
function setSaveMode(copy){
 if(!saving||saving.copy===copy)return;
 const field=$('#archiveName');
 saving[saving.copy?'copyName':'updateName']=field.value;
 saving.copy=copy;
 field.value=saving[copy?'copyName':'updateName'];
 $$('.saveModes button',root).forEach(el=>{
  const on=(el.dataset.ui==='saveAs')===copy;
  el.classList.toggle('sel',on);el.setAttribute('aria-pressed',String(on))
 });
 $('#editError',root).hidden=true;
 renderSave();field.select()
}
function renderSave(){
 const {old,copy}=saving,field=$('#archiveName'),button=$('[data-ui="saveArchive"]',root);
 const update=old&&!copy,noChange=update&&samePlan(old)&&field.value.trim()===old.title;
 button.textContent=noChange?'已保存':update?'确认更新':copy?'保存副本':'保存';
 button.disabled=!!noChange||!field.value.trim();
 $('#saveInfo').textContent=noChange?'当前内容已保存在“我的方案”。':update?`将替换“${old.title}”的已保存版本。`:copy?'原方案将保留，保存后继续编辑副本。':'保存到此浏览器的“我的方案”。'
}
function saveArchive(){
 if(!saving||$('[data-ui="saveArchive"]',root)?.disabled)return;
 if(!checked?.result){wrong('请先修正方案');return}
 const name=titleOf($('#archiveName').value),{old,copy}=saving,list=library(),update=old&&!copy;
 if(update&&JSON.stringify(list.find(v=>v.planId===old.planId))!==JSON.stringify(old)){
  wrong('原方案已在其他页面变更，请另存为新方案。');return
 }
 const id=update?old.planId:newSiteId(),next=recordOf({...pack(),title:name},id);
 if(!store(libKey,[next,...list.filter(v=>v.planId!==id)])){wrong('保存失败，请先导出 JSON 备份');return}
 saving=null;activeId=id;title=name;hide();setupBar();persist();toast(volatileStore.has(libKey)?'仅在本次会话中保留，请导出备份':update?'已更新方案':copy?'已保存副本':'已存入“我的方案”')
}
function removeDialog(i){
 const v=shownPlans[i];if(!v)return;
 modal('删除已保存的方案',`<p>确定删除“${esc(v.title)}”吗？${activeId&&v.planId===activeId?'当前排程会保留。':''}</p>${message()}<div class="formActions">${btn('library','取消')}${btn('confirmDelete','删除',i,'btn danger')}</div>`)
}
function dropSaved(i){
 const list=library(),v=list[i];if(!v)return;
 if(JSON.stringify(v)!==JSON.stringify(shownPlans[i])){showLibrary();wrong('列表已变更，请重新选择。');return}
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
// Each export pane owns a normalized snapshot. A saved plan never has to be
// loaded into the editor or optimizer to generate its files.
const exportTargets=new WeakMap();
function showExport(plan,isCurrent){
 const back=btn('backLibrary','返回我的方案','','btn ghost sm');
 try{
  if(!plan)throw Error('找不到所选方案，请重新选择。');
  const snapshot=ensureIds(normalizePlan(structuredClone(plan)));
  snapshot.title=titleOf(plan.title);
  snapshot.metricCards??=[...DEFAULT_METRICS];
  const summary=`${isCurrent?'当前排程':'已保存版本'} · ${snapshot.n} 人`;
  modal('导出方案',`<div id="exportPane">
   <div class="libTools"><span>${esc(summary)}</span>${back}</div>
   <h3 style="overflow-wrap:anywhere">${esc(snapshot.title)}</h3>
   <div class="filelist">
    ${fileChoice('xlsx','table','Excel 工作簿','排程总览、人员排程、站点排程、到场安排')}
    ${fileChoice('csv','file','CSV 明细','测试记录、整体休息与到场波次')}
    ${fileChoice('json','save','JSON 方案备份','排程参数、展示指标和优化条件')}
    ${fileChoice('offline','download','离线版 TestFlow','含此方案的独立 HTML 文件')}
   </div>${message()}</div>`);
  exportTargets.set($('#exportPane',root),snapshot)
 }catch(error){
  modal('无法导出方案',`<div id="exportPane">${message(error.message||'请检查方案数据。')}<div class="formActions">${back}</div></div>`)
 }
}
root.addEventListener('close',()=>{if(!root.open)$('#exportPane',root)?.remove()});
async function exportSelected(cmd,el){
 const pane=el.closest('#exportPane'),plan=exportTargets.get(pane);
 if(!plan||!root.open||!root.contains(pane)||pane.hasAttribute('aria-busy'))return;
 const active=()=>root.open&&root.contains(pane);
 const filename=exportStem(plan.title);
 pane.setAttribute('aria-busy','true');
 const choices=$$('.fileChoice',pane);
 choices.forEach(b=>b.disabled=true);
 try{
  let notice='';
  if(cmd==='json'){
   download(JSON.stringify(plan,null,2),filename+'.json','application/json');
   notice='已生成 JSON 备份'
  }else if(cmd==='offline'){
   download(offlineDocument(plan),'TestFlow_'+filename+'.html','text/html;charset=utf-8');
   notice='已生成独立离线文件'
  }else if(cmd==='xlsx'||cmd==='csv'){
   const result=TestFlow.calculate(plan);
   if(!result.result)throw Error(result.errors?.[0]?.message||'请检查排程设置。');
   if(cmd==='csv')exportCsv(result,plan.title);
   else{
    const bytes=await TestFlowExport.build(result);
    if(!active())return;
    download(bytes,filename+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    notice='已生成 Excel 工作簿'
   }
  }else throw Error('请选择导出格式。');
  if(active()){hide();if(notice)toast(notice)}
 }catch(error){
  if(active())wrong('导出失败，'+(error.message||'请重试。'))
 }finally{
  pane.removeAttribute('aria-busy');
  choices.forEach(b=>b.disabled=false)
 }
}
function offlineDocument(plan){
 const hd=document.head.cloneNode(true);
 for(const node of [...hd.children])if(!node.matches('meta[charset],meta[name="viewport"],meta[name="theme-color"],meta[name="description"],meta[name="testflow-release"],title,link[rel="icon"][href^="data:"],style[data-testflow]'))node.remove();
 const scope='-'+newSiteId();
 hd.querySelector('meta[name="testflow-release"]').content='studio-offline';
 const data=JSON.stringify({...plan,theme}).replace(/</g,'\\u003c');
 const scripts=Array.from(document.scripts).filter(s=>s.id!=='bundled-plan'&&!s.src&&(s.id==='testflow-optimizer-worker'||s.hasAttribute('data-app'))).map(s=>s.outerHTML).join('\n');
 return '<!doctype html>\n<html lang="zh-CN"><head>'+hd.innerHTML+'</head>\n<body>\n'+blankBody+'<template id="blank-body">'+blankBody+'</template><script type="application/json" id="bundled-plan" data-scope="'+scope+'">'+data+'<\/script>\n'+scripts+'\n</body></html>'
}
function help(){
 modal('使用说明',`<div class="helpbody">
 <h3>安排测试</h3><p>点击“新建方案”设置测试人数和站点。创建后会自动存入“我的方案”。修改后点“保存方案”，可以更新原方案或另存为副本。在“排程设置”的“站点与阶段”中拖动站点排序，触屏上先长按再拖动。点开站点也可直接选择顺序和所属阶段。关闭窗口会保留草稿，点“取消”放弃修改，点“应用设置”更新排程。总览中直接调整工位和排序，可撤销或重做。</p>
 <h3>不同的组织方式</h3><p>个人流水线允许人员独立换站。全员逐站完成时，全体完成本站后一起换站。分阶段时，全员完成上一段后再进入下一段。分组轮转时可一起换站，或各组独立推进。灵活轮转优先选择本组没测过且可用的站点，不能保证全场最短。</p>
 <h3>时间轴</h3><p>把鼠标移到色块上，可查看当时的测试人员和等待人数。点击色块或聚焦后按回车，打开具体排程。整体休息在“排程设置”的“到场与休息”中安排，也可以点击已有的休息带来调整。点击顶部任一汇总指标可更换显示内容。点击方案名可改名。</p>
 <h3>核对时间</h3><p>从开场到收尾的总时长含准备、测试、整体休息和收尾。建议预留还包含机动时间。不开启具体日期时，时间从开场起算。等待从满足离站间隔后算起，扣除整体休息。</p>
 <h3>到场与优化</h3><p>同一时刻到场的人员计为一个波次。在“人员与设备”里填可用人数及各站每个工位或每批用人。工作人员可跨站调配，未计转场时间。各站设备独立时无需登记。共用设备时，添加一台设备并勾选使用它的所有站点。每台设备在测试和复位期间只能供一个工位或一批人使用。未登记的共享限制请在优化页声明。</p>
 <h3>本地保存与备份</h3><p>共用同一个浏览器个人资料的人可以看到同一批方案。共用电脑时，建议各自使用独立的浏览器个人资料。在“我的方案”中，点目标方案旁的“导出”。可分别导出当前排程和之前保存的版本。切换设备或清除网站数据前请先导出 JSON 备份。</p>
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
