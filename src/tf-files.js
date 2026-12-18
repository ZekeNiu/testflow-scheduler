let pendingFile=null;
const library=()=>{let data=read(libKey,[]);return Array.isArray(data)?data:[]};
const pack=()=>({...structuredClone(state),title,metricCards,optimizerContext:TFOpt.context()});
const titleOf=t=>String(t||'体能测试排程').trim().slice(0,48)||'体能测试排程';
function renameDialog(){modal('方案名称',`<form><input id="titleEdit" class="wideI" type="text" maxlength="48" value="${esc(title)}" aria-label="方案名称">${rowbuttons('完成','saveTitle')}</form>`);$('#titleEdit').select()}
function rename(){title=titleOf($('#titleEdit').value);setupBar();persist();hide()}
const fileChoice=(k,ic,name,desc,v='')=>btn(k,`<div><strong>${esc(name)}</strong><p>${esc(desc)}</p></div>`,v,'fileChoice');
function showLibrary(){
 let lib=library();
 modal('方案库',`<div class="filebar">${btn('archive','存为副本','','btn primary') }${btn('import','导入 JSON')}</div>
 <div class="filelist">
 ${dirtyDraft&&dirtyDraft.origin===JSON.stringify(state)?fileChoice('restoreDraft','pen','继续上次未完成的编辑','恢复未提交的参数'):''}
 ${lib.map((v,j)=>`<div class="saveRow">${fileChoice('load','file',v.title,v.n+' 人 · '+v.mode+' · '+new Date(v.saved).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),j)}${ib('removeArchive','trash','删除副本',j)}</div>`).join('')}
 </div>
 <div class="newbar">${btn('blank','新建方案','','btn ghost') }${btn('example','载入示例','','btn ghost')}</div>
 <p class="note">当前方案自动保存在此浏览器。换设备时，可用 JSON 备份迁移。</p>${message()}`)
}
function saveArchive(){
 let name=titleOf($('#archiveName')?.value||title),list=library();
 if(!checked.result){wrong('请先修正方案');return}
 if(store(libKey,[{...pack(),title:name,saved:Date.now()},...list])){showLibrary();toast('已保存副本')}
}
function confirmLoad(file,source){
 try{let next=normalizePlan(file);
 pendingFile={raw:next,title:titleOf(file.title)};
 modal(source,`<p>“${esc(pendingFile.title)}”将替换当前排程。</p><div class="quietbox">${kv('测试人数',next.n+' 人') }${kv('启用站点',next.stations.filter(s=>s.enabled).length+' 个') }${kv('组织方式',next.mode)}</div>
 <label class="togglefield"><input type="checkbox" id="saveOld" checked>将当前方案存入方案库</label>${message()}${rowbuttons('确认载入','confirmLoad')}`)
 }catch(e){wrong(e.message)}
}
function takeFile(){
 if(!pendingFile)return;
 if($('#saveOld').checked&&!store(libKey,[{...pack(),saved:Date.now()},...library()])){wrong('浏览器剩余空间不足，请先导出 JSON 备份');return}
 hide();TFTables.reset();clearPending();
 const file=pendingFile.raw;usePlan(file,pendingFile.title);if(!file.optimizerContext)TFOpt.restore(null);
 pendingFile=null;people=false;compact=false;go('home');toast('已载入方案')
}
$('#file').addEventListener('change',async e=>{
 let f=e.target.files?.[0];e.target.value='';if(!f)return;
 if(f.size>4000000){wrong('文件超过 4 MB，请核对是否为 TestFlow 方案');return}
 try{let file=JSON.parse((await f.text()).replace(/^\uFEFF/,''));if(!file.title)file.title=f.name.replace(/\.json$/i,'');confirmLoad(file,'导入方案')}catch{wrong('无法识别，请选择有效的 TestFlow JSON 文件')}
});
function showExport(){
 modal('导出',`<div class="filelist">${fileChoice('xlsx','table','Excel 工作簿','排程总览、人员排程、站点排程、到场安排') }${fileChoice('csv','file','CSV 明细','测试记录、整体休息与到场波次') }${fileChoice('json','save','JSON 方案备份','排程参数、指标和优化条件') }${fileChoice('offline','download','离线版 TestFlow','单个 HTML 文件，含当前方案')}</div>${message()}`)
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
 <h3>安排测试</h3><p>在总览上方设置时间、人数和组织方式。点击站点可修改耗时、容量与离站间隔。拖动站点可调整先后顺序，也可点击下方的“排序”。</p>
 <h3>不同的组织方式</h3><p>个人流水线允许人员独立换站。全员逐站完成时，全体完成本站后一起换站。分组轮转时，各组从不同站点出发，同步进入下一轮。</p>
 <h3>时间轴</h3><p>把鼠标移到色块上，可查看当时的测试人员和等待人数。点击色块或聚焦后按回车，打开具体排程。点击顶部任一汇总指标可更换显示内容。点击方案名可改名。</p>
 <h3>核对时间</h3><p>从开场到收尾的总时长含准备、测试、整体休息和收尾。建议预留还包含机动时间。不开启具体日期时，时间从开场起算。等待从满足离站间隔后算起，扣除整体休息。</p>
 <h3>到场与优化</h3><p>同一时刻到场的人员计为一个波次。优化按工位独立、耗时固定估算，使用前请核实设备和人员能否同时投入。示例参数可按实际测试规程修改。</p>
 <h3>备份</h3><p>当前排程和副本仅保存在本机浏览器。可从方案库导入旧版 JSON 文件，或从导出菜单下载含当前排程的离线版。</p>
 </div>`)
}
