const draftKey='testflow-editor-pending-v3'+fileScope,message=(p='')=>`<div class="error" role="alert" id="editError" ${!p?'hidden':''}>${esc(p)}</div>`;
const field=(name,label,v,type='number',attr='')=>`<label class="infield"><span>${label}</span><input name="${name}" type="${type}" value="${esc(v??'')}" ${attr}></label>`;
const opts=(items,k)=>items.map(([v,label])=>`<option value="${esc(v)}" ${String(v)===String(k)?'selected':''}>${esc(label)}</option>`).join('');
const dropdown=(key,label,v,items)=>`<label class="infield"><span>${label}</span><select name="${key}">${opts(items,v)}</select></label>`;
const rowbuttons=(label='完成',cmd='applyEdit')=>`<div class="formActions">${btn('discard','取消') }${btn(cmd,label,'','btn primary')}</div>`;
const timeInput=(k,label,v,mixed)=>{let ms=Math.round(Number(v||0)*1000);
 return `<div class="timefield"><span>${label}</span><div class="timepair">${mixed?`<label><input type="number" name="${k}min" step="1" min="0" aria-label="${label}分钟" placeholder="0" value="${Math.floor(ms/60000)}"><span>分</span></label>`:''}<label><input type="number" name="${k}" step=".001" min="0" aria-label="${label}秒" value="${mixed?ms%60000/1000:esc(v??'')}" placeholder="0"><span>秒</span></label></div></div>`};
const formatBtns=m=>`<div class="seg">${btn('format','秒','sec',m?'':'sel') }${btn('format','分 + 秒','mixed',m?'sel':'')}</div>`;
function wrong(t){let el=$('#editError',root);if(el){el.hidden=false;el.textContent=t}else toast(t)}
function draftOrigin(){
 try{return JSON.stringify(normalizePlan(state))}catch{return JSON.stringify(state)}
}
function pendingWarning(){
 if(!dirtyDraft)return false;
 toast('请先在排程设置中应用或取消未完成的编辑');return true
}
function clearPending(){dirtyDraft=null;volatileStore.delete(draftKey);try{localStorage.removeItem(draftKey)}catch{}}
const rotationNames={sync:'同步轮转',independent:'独立轮转',flex:'灵活轮转'};
const rotationText={
 sync:'所有组完成本轮并满足离站间隔后，一起换站。',
 independent:'每组按固定顺序换站。下一站忙时原组等待，其他组照常推进。',
 flex:'各组优先去空闲且还没测过的站点。仅适用于测试顺序可调整的项目。'
};
const modeLabel=p=>p.phases?.length?`${p.phases.length} 个阶段`:p.mode==='分组轮转'?(rotationNames[p.rotation||'sync']||'分组轮转')+' · '+(p.groups||Math.min(+p.n,p.stations.filter(s=>s.enabled!==false).length))+' 组':p.mode;
const newSiteId=()=>globalThis.crypto?.randomUUID?.()||'s'+Date.now().toString(36)+Math.random().toString(36).slice(2);
function ensureIds(n){
 const known=new Set();
 for(let s of n.stations){
  if(!s.id||typeof s.id!=='string'||known.has(s.id))s.id=newSiteId();
  known.add(s.id)
 }
 return n
}
function schema(n){
 const advanced=!!(n.phases?.length||n.staffCount||n.rotation&&n.rotation!=='sync'||n.stations.some(s=>s.equipment||s.staff!=null&&s.staff!==1));
 if(advanced){n.version=5;n.scheduleSchema=1}else{n.version=4;delete n.scheduleSchema}
 return n
}
const phaseList=n=>n.phases?.length?n.phases:[{name:'全场',mode:n.mode,groups:n.groups,rotation:n.rotation||'sync',count:n.stations.length}];
const phaseAt=(n,i)=>{let index=0;return phaseList(n).findIndex(p=>(index+=+p.count)>i)};
function syncPhase(n){
 const p=n.phases?.[0];if(!p)return;
 n.mode=p.mode;n.groups=p.groups??'';n.rotation=p.rotation||'sync';
 if(n.phases.length===1)n.phases=[];
}
function anchors(n){
 let cursor=0,out=[];
 phaseList(n).forEach((p,k)=>{
  let ss=n.stations.slice(cursor,cursor+p.count).filter(s=>s.enabled!==false);
  cursor+=p.count;
  const rotate=p.mode==='分组轮转';
  ss.forEach((s,j)=>{
   let last=j===ss.length-1;
   let ok=!(rotate&&p.rotation&&p.rotation!=='sync'&&!last);
   let label=(n.phases?.length?(p.name||`阶段 ${k+1}`)+' · ':'')+(rotate?(last?'轮转完成后':`第 ${j+1} 轮后`):s.name+' 后');
   out.push({ok,label,last,site:s.id,rotate,round:j+1,phase:k})
  })
 });return out
}
function adjustAnchors(n,prior){
 const after=anchors(n);
 n.breaks.forEach(b=>{
  const a=prior[b.afterStage-1];if(!a)return;
  if(prior.length===after.length&&prior.every((v,i)=>v.site===after[i].site)&&a.last&&after[b.afterStage-1]?.last)return;
  const match=after.findIndex(v=>v.ok&&(a.rotate?(v.rotate&&v.phase===a.phase&&v.round===a.round):(!v.rotate&&v.site===a.site)));
  b.afterStage=match+1
 })
}
const snapshot=()=>({plan:structuredClone(state),title,cards:[...metricCards],context:TFOpt.context()});
const past=[],future=[];
function remember(){
 past.push(snapshot());if(past.length>40)past.shift();future.length=0
}
function travel(back){
 if(root.open||pendingWarning())return;
 const from=back?past:future,to=back?future:past;
 if(!from.length)return;
 const prev=from.pop();to.push(snapshot());
 state=prev.plan;title=prev.title;metricCards=prev.cards;
 clearPending();TFTables.reset();recalculate();
 if(prev.context)TFOpt.restore(prev.context);
 toast(back?'已撤销上一步':'已重做')
}
function historyBtns(){
 return (past.length?btn('undoEdit','撤销','','btn ghost sm','title="撤销上一步 Ctrl+Z"'):'')+
        (future.length?btn('redoEdit','重做','','btn ghost sm','title="重做 Ctrl+Shift+Z"'):'')
}
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||root.open||$('dialog[open]')||current!=='home'||e.target.matches('input,textarea,select,[contenteditable]')||!(e.ctrlKey||e.metaKey)||e.altKey)return;
 const k=e.key.toLowerCase();
 if(k==='z'||k==='y'){e.preventDefault();travel(k==='z'&&!e.shiftKey)}
});
const draftButtons=(cmd,label,i='',cls='btn sm',attr='')=>`<button type="button" class="${cls}" data-draft="${cmd}" data-pos="${esc(i)}" ${attr}>${label}</button>`;
const dp=draftButtons;
const tabs=[['global','基本安排'],['sites','站点与阶段'],['resources','人员与设备'],['arrival','到场与休息']];
const selected=(a,b)=>a===b?'sel':'';
function savePending(){
 if(!editing||!editing.changed)return;
 dirtyDraft={origin:editing.origin,info:structuredClone(editing)};
 store(draftKey,dirtyDraft)
}
function restorePending(){
 let d=dirtyDraft;if(!d||d.origin!==draftOrigin()){clearPending();return}
 editing=structuredClone(d.info);openSetup()
}
function config(page='global',index){
 let tab=({break:'arrival',mode:state.phases?.length?'sites':'global',resources:'resources',sites:'sites',arrival:'arrival'})[page]||'global';
 let previous=dirtyDraft?.origin===draftOrigin()?dirtyDraft.info:null;
 if(previous){
  editing=structuredClone(previous);if(page!=='global')editing.tab=tab;
 }else{
  editing={next:structuredClone(state),title,tab,open:-1,changed:false,origin:draftOrigin(),showSplit:false,bulk:false}
 }
 if(previous?.deviceDraft||previous?.fresh){
  editing.tab=previous.deviceDraft?'resources':previous.tab;openSetup();
  if(page==='new'&&!previous.fresh)wrong('请先应用或取消未完成的编辑。');
  return
 }
 if(page==='new'){
  if(previous){restorePending();wrong('请先应用或取消未完成的编辑。');return}
  editing={next:emptyPlan(),title:'',tab:'global',open:-1,changed:false,fresh:true,origin:draftOrigin()}
 }
 if(index!=null){
  const edit=editing,find=edit.next.stations.findIndex(s=>s.id===state.stations[index]?.id);
  resetSiteView(edit);edit.open=find;
  if(index===state.stations.length&&edit.next.stations.length<20){addAt(edit.next,edit.next.stations.length);edit.addedId=edit.next.stations[edit.open].id}
 }
 openSetup();
 if(page==='break')$('#restSection')?.scrollIntoView({block:'center'});
 let foc={start:'start',count:'n',new:'planTitle'}[page];
 if(editing.open>=0&&tab==='sites')foc='stations.'+editing.open+'.name';
 if(foc)focusForm(foc);
}
function focusForm(name){
 const t=$('#editorForm')?.elements.namedItem(name);
 if(!t)return;t.focus({preventScroll:true});if(t.type==='text'||t.type==='number')t.select();
 t.closest('.setRow')?.scrollIntoView({block:'nearest'})
}
function station(i){config('sites',i)}
function sortDialog(){config('sites')}
function openSetup(){
 const e=editing;
 modal(e.fresh?'新建方案':e.changed?'继续编辑排程':'排程设置',`<form id="editorForm" novalidate><div class="setTabs seg">${tabs.map(([t,label])=>dp('tab',label,t,selected(t,e.tab))).join('')}</div>
 <div class="setScroll" id="setScroll"></div>
 <div class="setBottom">${message()}<div class="editfoot"><div id="estimate" aria-live="polite"></div>
 <div class="formActions">${btn('discard','取消')}${btn('applyEdit',nextStep(e),'','btn primary')}</div></div></div></form>`,true,'settings');
 editing=e;
 drawEdit(false);
 if(e.changed)savePending();
}
const secLabel=(key,label,v,mixed)=>timeInput(key,label,v,mixed);
function rotationControl(p,prefix='',max=20){
 if(p.mode!=='分组轮转')return '';
 let r=p.rotation||'sync';
 return `<div class="rotSelect">${field(prefix+'groups','轮转组数',p.groups??'','number',`placeholder="自动 · ${Math.max(1,max)} 组" min="1" max="${Math.max(1,max)}"`)}
 <div class="infield"><span>换站方式</span><div class="seg rotTabs">${Object.entries(rotationNames).map(([k,l])=>dp('rotation',l,prefix+k,selected(r,k),`aria-pressed="${r===k}"`)).join('')}</div></div>
 <p class="setHint">${rotationText[r]||''}</p></div>`
}
function isStaged(e){return !!(e.multi||e.next.phases?.length)}
function arrangement(e){
 const multi=isStaged(e);
 return `<div class="setLine"><h3>排程结构</h3><div class="seg scopeTabs">${[['all','全程统一'],['staged','分阶段']].map(([v,t],i)=>dp('scope',t,v,selected(multi,!!i),`aria-pressed="${multi===!!i}"`)).join('')}</div></div>`
}
function modeLabelFor(p){
 return p.mode==='分组轮转'?(rotationNames[p.rotation||'sync']||'分组轮转')+(p.groups?' · '+p.groups+' 组':''):p.mode
}
function phaseName(p,i){return p.name&&p.name!=='全场'?p.name:'阶段 '+(i+1)}
function modeSelector(n){
 const e=editing,head=arrangement(e);
 if(isStaged(e)){
  const list=phaseList(n);
  if(e.unify)return head+`<div class="confirmUnify">统一后将保留全部站点，并使用第一阶段的组织方式。<div class="flowActions">${dp('unify','保留分阶段','no','btn sm ghost')}${dp('unify','确认统一','yes','btn sm raised')}</div></div>`;
  if(!n.stations.length)return head+`<p class="setHint">先设置第一阶段的站点。后续阶段可以选择不同的组织方式，全员完成上一阶段后一起进入下一阶段。</p>`;
  const steps=list.map((p,i)=>dp('phaseEdit',`<span>${i+1}</span><b>${esc(n.phases?.length?phaseName(p,i):e.firstPhaseName||'阶段 1')}</b><span>${p.count} 站</span><span>${esc(modeLabelFor(p))}</span>`,i,'phaseLink')).join('');
  return head+`<p class="setHint">全员完成上一阶段后，一起进入下一阶段。</p><div class="phaseLinks">${steps}</div>
  <div class="flowActions">${dp('manageSites','管理站点','','btn ghost sm')}${dp('newPhase','添加阶段','','btn raised sm',list.length>=20?'disabled':'')}</div>`
 }
 return head+`<div class="modes"><div>${TestFlow.MODES.map((k,i)=>dp('mode',esc(k)+`<small data-est="${i}"></small>`,k,n.mode===k?'selected':'',`aria-pressed="${n.mode===k}"`)).join('')}</div></div>`+
 rotationControl(n,'',Math.min(+n.n,n.stations.filter(s=>s.enabled!==false).length))
}
function baseSetup(e,n){
 const mix=n.format==='mixed';
 return `<div class="setCols">${field('planTitle','方案名称',e.title,'text','maxlength="48" placeholder="输入方案名称"')}${field('n','测试人数',n.n,'number','min="1" max="500" placeholder="人数"')}${field('start','开场日期与时间',n.start,'datetime-local','step="1"')}</div>
 <section class="setBlock">${modeSelector(n)}</section>
 <section class="setBlock"><div class="setLine"><h3>时间安排</h3>${formatBtns(mix)}</div>
 <div class="setTimes">${secLabel('prep','开场准备',n.prep,mix)}${secLabel('close','结束收尾',n.close,mix)}${secLabel('buffer','机动预留',n.buffer,mix)}</div>
 <div class="miniClock" id="timePreview"></div></section>`
}
function siteEditor(n,s,i){
 const key=`stations.${i}.`,on=s.enabled!==false,batch=s.kind==='batch',m=n.format==='mixed';
 const pid=phaseAt(n,i),phases=phaseList(n),start=phases.slice(0,pid).reduce((v,p)=>v+p.count,0);
 const order=n.stations.slice(start,start+phases[pid].count).map((x,j)=>[start+j,`第 ${j+1} 位`]);
 const pos=order.length>1?`<label class="infield"><span>站点顺序</span><select id="stationOrder">${opts(order,i)}</select></label>`:'';
 const part=phases.length>1?`<label class="infield"><span>所属阶段</span><select id="stationStage">${opts(phases.map((p,k)=>[k,phaseName(p,k)]),pid)}</select></label>`:'';
 return `<div class="subHead"><h3>${eNewSite(i)?'添加站点':'编辑站点'}</h3>${dp('backList','返回站点列表','','btn sm raised')}</div>
 <div class="stationForm">
 <div class="stationTitleLine">${field(key+'name','站点名称',s.name,'text','maxlength="100" placeholder="输入测试站点名称"')}
 <label class="togglefield"><input type="checkbox" name="${key}enabled" ${on?'checked':''}>启用</label></div>
 <div class="editGrid"><div class="infield"><span>测试方式</span><div class="seg">${['独立工位','整批测试'].map((label,j)=>dp('kind',label,j?'batch':'independent',selected(batch,!!j),`aria-pressed="${batch===!!j}"`)).join('')}</div></div>
 ${field(key+'cap',batch?'每批人数':'工位数',s.cap,'number','min="1" max="500"')}</div>
 ${batch?dropdown(key+'policy','开批方式',s.policy,[['full','满批开始，末批按实际人数'],['immediate','有人就绪即开批']]):''}
 <div class="setLine"><h3>测试用时</h3>${formatBtns(m)}</div>
 <div class="setTimes">${secLabel(key+'duration',batch?'每批耗时':'每人耗时',s.duration,m)}${secLabel(key+'reset','工位复位',s.reset,m)}${secLabel(key+'gap','离站后最短间隔',s.gap,m)}</div>
 ${pos||part?`<div class="editGrid">${part}${pos}</div>`:''}
 ${s.equipment?`<div class="setLine"><span class="siteEquipment">共用设备 · ${esc(s.equipment)}</span>${dp('tab','管理设备','resources','btn ghost sm')}</div>`:''}
 <div class="stationSecondary">${dp('copy','复制站点',i,'btn sm ghost',n.stations.length>=20?'disabled':'')}
 ${dp('delete',editing.remove===i?'确认移除':eNewSite(i)?'放弃添加':'移除站点',i,'btn sm ghost danger',n.stations.length===1&&!editing.fresh&&!eNewSite(i)?'disabled':'')}</div>
 </div>`
}
function eNewSite(i){return editing.addedId===editing.next.stations[i]?.id&&!!editing.addedId}
function phaseEditor(n,i){
 const phases=phaseList(n),p=phases[i],prefix=n.phases?.length?'phases.'+i+'.':'';
 const first=phases.slice(0,i).reduce((k,q)=>k+q.count,0);
 const ss=n.stations.slice(first,first+p.count);
 const name=prefix?field(prefix+'name','阶段名称',phaseName(p,i),'text','maxlength="40"'):field('firstPhaseName','阶段名称',editing.firstPhaseName||'阶段 1','text','maxlength="40"');
 return `<div class="subHead"><h3>编辑阶段</h3>${dp('backList','返回站点列表','','btn sm raised')}</div><div class="stationForm">
 <div class="editGrid">${name}${dropdown(prefix+'mode','组织方式',p.mode,TestFlow.MODES.map(v=>[v,v]))}</div>
 ${rotationControl(p,prefix,Math.min(+n.n,ss.filter(s=>s.enabled!==false).length))}
 <div><h3>阶段内站点</h3><p class="setHint">${esc(ss.map(s=>s.name).join('、')||'尚未添加站点')}</p></div>
 <div class="setLine">${dp('append','添加站点',i,'btn sm raised',n.stations.length>=20?'disabled':'')}
 ${i?dp('merge',editing.confirmMerge===i?'确认并入上一阶段':'并入上一阶段',i,'btn ghost sm'):""}</div>
 ${editing.confirmMerge===i?'<p class="setHint">合并后，这一阶段的站点将采用上一阶段的组织方式。</p>':''}
 </div>`
}
function addPhasePanel(n){
 const cuts=n.stations.flatMap((s,i)=>i>0&&phaseAt(n,i-1)===phaseAt(n,i)?[[i,'从第 '+(i+1)+' 站「'+s.name+'」开始']]:[]);
 const canAppend=n.stations.length<20;
 return `<div class="subHead"><h3>添加阶段</h3>${dp('backList','返回站点列表','','btn sm ghost')}</div><div class="stationForm">
 <div class="editGrid">${field('newPhaseName','阶段名称',editing.newPhaseName||'','text',`maxlength="40" placeholder="阶段 ${phaseList(n).length+1}"`)}
 ${dropdown('newPhaseMode','组织方式',editing.newPhaseMode||TestFlow.MODES[0],TestFlow.MODES.map(v=>[v,v]))}</div>
 <label class="infield"><span>起始站点</span><select id="cutAt">${opts([...(canAppend?[['add','从新站点开始']]:[]),...cuts],editing.cutAt??cuts[0]?.[0]??'add')}</select></label>
 <p class="setHint" id="cutHint"></p>
 <div class="flowActions">${dp('cutHere','添加阶段','','btn primary')}</div></div>`
}
function bulkPanel(n){
 return `<div class="subHead"><h3>批量录入</h3>${dp('backList','返回站点列表','','btn sm ghost')}</div>
 <div class="stationForm">
 ${n.phases?.length?dropdown('batchTarget','添加到',editing.batchTarget??n.phases.length-1,n.phases.map((p,i)=>[i,phaseName(p,i)])):''}
 <div class="infield"><span>每行一个站点，也可直接粘贴表格中的站点名称、耗时（秒）、容量三列。</span><textarea rows="7" id="bulkNames" aria-label="批量站点" placeholder="每行一个站点">${esc(editing.bulkNames||'')}</textarea></div>
 <div class="flowActions">${dp('clearBulk','放弃录入','','btn ghost sm')}${dp('applyBulk','添加到列表','','btn primary sm')}</div></div>`
}
function sitesSetup(e,n){
 const multi=isStaged(e),phases=phaseList(n),all=n.stations;
 if(e.open>=0&&all[e.open])return siteEditor(n,all[e.open],e.open);
 if(e.stage!=null&&phases[e.stage])return phaseEditor(n,e.stage);
 if(e.showSplit)return addPhasePanel(n);
 if(e.bulk)return bulkPanel(n);
 let cursor=0;
 return `<div class="subHead"><h3>${multi?'阶段与站点':'测试站点'}</h3><div class="flowActions">${dp('bulkSwitch','批量录入','','btn ghost sm',all.length>=20?'disabled':'')}
 ${multi?dp('newPhase','添加阶段','','btn raised sm',phases.length>=20||!all.length?'disabled':''):dp('new','添加站点','','btn raised sm',all.length>=20?'disabled':'')}</div></div>
 ${phases.map((p,pid)=>{
 const first=cursor;cursor+=p.count;
 const header=multi?`<div class="stageHeader">${dp('phaseEdit',`<strong>${esc(n.phases?.length?phaseName(p,pid):e.firstPhaseName||'阶段 1')}</strong><span>${esc(modeLabelFor(p))}</span>`,pid,'phaseTitle')}<div class="flowActions">${dp('phaseEdit','编辑阶段',pid,'btn sm ghost')}${dp('append','添加站点',pid,'btn sm raised',all.length>=20?'disabled':'')}</div></div>`:'';
 return `<section class="stationSet ${multi?'phased':''}" data-step="${pid}">${header}
 ${p.count&&!multi?`<div class="slimGrid slimLabels"><span>站点名称</span><span>测试方式</span><span>容量</span><span>耗时</span><span></span></div>`:''}
 ${all.slice(first,cursor).map((s,k)=>{
 const i=first+k,b=s.kind==='batch';
 return dp('expand',`<span class="siteText"><span>${i+1}</span><b>${esc(s.name||'未命名站点')}</b></span><span>${b?'整批测试':'独立工位'}</span><span>${esc(s.cap)} ${b?'人/批':'个工位'}</span><span>${duration(Number(s.duration)||0)} / ${b?'批':'人'}</span><span class="rowLink">${s.enabled===false?'已停用':'编辑'}</span>`,i,'slimGrid slimButton'+(s.enabled===false?' inactive':''),`aria-label="编辑第 ${i+1} 站 ${esc(s.name)}"`)
 }).join('')}
 </section>`
 }).join('')}
 ${!all.length&&!multi?'<div class="emptyStage">添加第一个测试站点，或从表格批量录入。</div>':''}`
}
function timingSetup(n){
 const a=anchors(n);
 const positions=[[0,'选择休息位置'],...a.flatMap((v,i)=>v.ok?[[i+1,v.label]]:[])];
 return `<div class="setLine"><h3>人员到场</h3><div class="seg">${[['auto','自动分批'],['all','集中到场']].map(([k,t])=>dp('arrival',t,k,selected(k,n.arrivalMode))).join('')}</div></div>
 ${n.arrivalMode==='auto'?`<div class="arriveFields">${field('arrivalBatchSize','每批到场人数',n.arrivalBatchSize,'number','placeholder="按首站可用容量" min="1" max="500"')}${timeInput('arrivalLead','提前到场准备',n.arrivalLead,true)}</div>`:'<p class="setHint">全员在开场时到场，完成开场准备后开始测试。</p>'}
 <div class="miniClock" id="timePreview"></div>
 <section class="setBlock" id="restSection"><div class="setLine"><h3>整体休息</h3>${dp('addRest','添加休息','','btn raised sm',n.breaks.length>=20?'disabled':'')}</div>
 ${n.breaks.length?'':'<p class="setHint">可在全员完成某个站点、轮次或阶段后统一休息。</p>'}
 ${n.breaks.map((b,i)=>`<div class="restRow"><div class="formhead"><input type="text" name="breaks.${i}.name" value="${esc(b.name)}" aria-label="休息名称" maxlength="60"><label class="togglefield"><input type="checkbox" name="breaks.${i}.enabled" ${b.enabled!==false?'checked':''}>启用</label>${dp('delRest','移除',i,'btn sm ghost danger')}</div>
 ${dropdown('breaks.'+i+'.afterStage','休息位置',b.afterStage,positions)}${timeInput('breaks.'+i+'.duration','休息时长',b.duration,true)}</div>`).join('')}
 </section>`
}
function drawEdit(keep=true,focus=null){
 const e=editing,n=e.next,inner=$('#setScroll'),old=inner.scrollTop;
 $$('.setTabs button',root).forEach((el,i)=>{
  let on=el.dataset.pos===e.tab;el.classList.toggle('sel',on);el.setAttribute('aria-pressed',String(on));
  if(on)el.parentElement.style.setProperty('--selected',i);
 });
 inner.innerHTML=`<div class="settingsPage ${e.tab}Page">${e.tab==='sites'?sitesSetup(e,n):e.tab==='resources'?resourcesSetup(n):e.tab==='arrival'?timingSetup(n):baseSetup(e,n)}</div>`;
 inner.scrollTop=keep?old:e.scroll?.[e.tab]||0;
 if(!keep&&!matchMedia('(prefers-reduced-motion: reduce)').matches)inner.firstChild.animate([{opacity:.4,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:165,easing:'ease-out'});
 cutHint(e);
 $('[data-ui=applyEdit]',root).textContent=nextStep(e);
 if(focus)focusForm(focus);
 previewEdit();
}
function writeControl(el){
 const e=editing,n=e.next;
 if(el.id==='bulkNames'){e.bulkNames=el.value;return}
 if(el.id==='cutAt'){e.cutAt=el.value;cutHint(e);return}
 if(!el.name)return;
 if(['newPhaseName','newPhaseMode','firstPhaseName','batchTarget'].includes(el.name)){e[el.name]=el.value;return}
 if(el.name==='planTitle'){e.title=el.value;return}
 const form=el.form,parts=el.name.split('.');
 const raw=parts.pop(),key=raw.replace(/min$/,''),target=parts.reduce((o,k)=>o[k],n);
 let value=el.type==='checkbox'?el.checked:el.value;
 const pair=form.elements.namedItem([...parts,key+'min'].join('.'));
 if(pair){
  const seconds=form.elements.namedItem([...parts,key].join('.'));
  value=round(+pair.value*60+Number(seconds.value))
 }else if((el.type==='number'||key==='afterStage')&&el.value!=='')value=Number(el.value);
 if(key==='staff'&&value==='')value=1;
 target[key]=value;
}
function editorIssue(){
 const form=$('#editorForm');if(!form)return '';
 for(const f of form.elements){
  if(f.type!=='number')continue;
  if(f.validity.badInput)return '请检查数字格式';
  if(f.name.endsWith('min')&&(+f.value<0||!Number.isInteger(+f.value)))return '分钟需为非负整数';
  if(form.elements.namedItem(f.name+'min')&&(+f.value>=60||+f.value<0))return '分秒输入时，秒数需大于等于 0 且小于 60';
  if(f.step==='0.001'||f.step==='.001'){if(Math.abs(+f.value*1000-Math.round(+f.value*1000))>.00001)return '秒数最多保留三位小数'}
 }
 return ''
}
function testDraft(){
 const n=editing.next;
 syncPhase(n);schema(n);
 const issue=editorIssue();
 if(issue)return {message:issue};
 if(n.breaks.some(b=>b.enabled!==false&&!b.afterStage))return {message:'休息位置有变化，请在“到场与休息”中重新选择。'};
 const v=TestFlow.calculate(resourcePreview(editing));
 return v.errors.length?{message:v.errors[0].message}:v
}
function displayTimes(v){
 const strip=$('#timePreview');if(!strip)return;
 if(!v.result){strip.innerHTML='';return}
 const r=v.result,base=v.config.startMs;
 function caption(s){
  if(base===null)return elapsed(round(s));
  const d=new Date(base+Math.round(s*1000)),first=new Date(base);
  let day=d.toDateString()===first.toDateString()?'':(d.getMonth()+1)+'/'+d.getDate()+' ';
  return day+pad(d.getHours())+':'+pad(d.getMinutes())+(d.getSeconds()?':'+pad(d.getSeconds()):'')
 }
 const first=Math.min(...r.stationStats.map(s=>s.first))+r.testStart;
 strip.innerHTML=[['最早到场',r.earliestArrival],['首站开测',first],['测试结束',r.testEnd],['收尾结束',r.actual],['预留至',r.reserved]].map(([name,s])=>`<div><span>${name}</span><b>${caption(s)}</b></div>`).join('');
}
let previewTimer;
function previewEdit(){
 clearTimeout(previewTimer);
 if(!editing)return;
 let n=editing.next,v=testDraft();
 const hush=editing.fresh&&(!n.stations.length||n.n==='')||editing.open>=0&&eNewSite(editing.open)&&!n.stations[editing.open]?.name;
 const msg=$('#editError',root);msg.hidden=!v.message||hush;if(v.message)msg.textContent=v.message;
 const delta=v.result&&checked?.result&&!editing.fresh?round(v.result.actual-checked.result.actual):0;
 const diff=delta?`<span class="estimateDiff">${delta>0?'延长':'缩短'} ${duration(Math.abs(delta))}</span>`:'';
 const t=$('#estimate');t.innerHTML=v.result?`<span>总时长 <b>${duration(v.result.actual)}</b></span><span>人均等待 ${duration(round(v.result.meanWait))}</span>${diff}`:'';
 displayTimes(v);
 if(editing.tab==='global')$$('[data-est]',root).forEach((el,i)=>{
  let k=TestFlow.MODES[i],temp=k===n.mode?v:TestFlow.calculate({...n,mode:k},{totalsOnly:true});
  el.textContent=temp.result?duration(temp.result.actual):'';el.hidden=!temp.result
 });
 const note=$('#crewNote');
 if(note){
  const limited=n.stations.filter(s=>s.enabled!==false&&s.kind==='independent'&&s.cap>1&&(s.equipment?.trim()||n.staffCount&&(s.staff??1)*s.cap>n.staffCount));
  note.textContent=limited.map(s=>`${s.name}最多能同时开 ${s.equipment?.trim()?1:Math.floor(n.staffCount/(s.staff??1))} 个工位`).join('，');
  note.hidden=!limited.length;
 }
}
function addAt(n,i,template,phase){
 const pid=phase??phaseAt(n,Math.max(0,i-1));
 if(n.phases?.length)n.phases[pid].count++;
 n.stations.splice(i,0,{...(template||blankStation('')),id:newSiteId()});
 editing.open=i;editing.changed=true;
}
function resetSiteView(e){
 e.open=-1;e.showSplit=false;e.bulk=false;e.stage=null;e.remove=null;e.confirmMerge=null
}
function nextStep(e){
 if(e.fresh&&!e.next.stations.length&&e.tab!=='sites')return '设置站点';
 if(isStaged(e)&&e.next.stations.length&&!e.next.phases?.length&&!e.bulk&&!e.showSplit)return '添加下一阶段';
 return e.fresh?'创建方案':'应用设置'
}
function cutHint(e){
 const select=$('#cutAt');if(!select)return;
 const k=select.value,s=e.next.stations;
 const msg=k==='add'?'在最后添加一个阶段，随后录入新站点。':`“${s[k]?.name}”及其后同阶段的站点将移入新阶段。`;
 $('#cutHint').textContent=msg
}
function createPhase(e){
 const n=e.next,list=phaseList(n),position=$('#cutAt').value;
 const i=position==='add'?n.stations.length:Number(position);
 let pid=position==='add'?list.length-1:phaseAt(n,i);
 if(pid<0)return;
 const p=list[pid],first=list.slice(0,pid).reduce((a,b)=>a+b.count,0);
 const move=p.count-(i-first);
 if(!n.phases?.length)p.name=e.firstPhaseName?.trim()||'阶段 1';
 p.count-=move;
 if(p.groups>p.count)p.groups='';
 list.splice(pid+1,0,{name:e.newPhaseName?.trim()||`阶段 ${pid+2}`,count:move,mode:e.newPhaseMode||TestFlow.MODES[0],groups:'',rotation:'sync'});
 n.phases=list;e.multi=true;e.newPhaseName='';e.cutAt=null;delete e.newPhaseMode;
 resetSiteView(e);
 if(move===0){
  addAt(n,i,null,pid+1);
  e.addedId=n.stations[i].id
 }else if(list[pid+1].mode==='分组轮转')e.stage=pid+1;
 return pid+1
}
function moveStationTo(e,to){
 const n=e.next,from=e.open,pid=phaseAt(n,from);
 if(to===pid||!n.phases?.[to])return;
 const a=anchors(n),s=n.stations.splice(from,1)[0];
 n.phases[pid].count--;
 const at=n.phases.slice(0,to+1).reduce((sum,p)=>sum+p.count,0);
 n.stations.splice(at,0,s);n.phases[to].count++;
 e.open=at;
 if(!n.phases[pid].count)n.phases.splice(pid,1);
 syncPhase(n);e.multi=!!n.phases.length;adjustAnchors(n,a);
 e.changed=true;drawEdit();savePending()
}
function updateEdit(cmd,arg){
 if(!editing)return;
 const e=editing,n=e.next,i=Number(arg),old=e.tab;
 if(cmd==='tab'&&old===arg||cmd==='mode'&&arg===n.mode||cmd==='format'&&arg===n.format||cmd==='arrival'&&arg===n.arrivalMode)return;
 if(editorIssue()){wrong(editorIssue());return}
 if(!commitDevice())return;
 const before=anchors(n);
 let focus=null,step=null,mutate=true;
 if(cmd!=='delete')delete e.remove;
 if(cmd!=='merge')delete e.confirmMerge;
 if(cmd!=='scope'&&cmd!=='unify')delete e.unify;
 e.scroll??={};e.scroll[e.tab]=$('#setScroll').scrollTop;
 const wasDetail=e.open>=0||e.stage!=null||e.showSplit||e.bulk;
 if(e.tab==='sites'&&!wasDetail)e.listTop=$('#setScroll').scrollTop;
 switch(cmd){
 case 'tab':
  e.tab=arg;mutate=false;
  break;
 case 'scope':
  if(arg==='staged'){e.multi=true;e.unify=false}
  else if(n.phases?.length){e.unify=true;mutate=false}
  else{e.multi=false;resetSiteView(e)}
  break;
 case 'unify':
  if(arg==='yes'){
   syncPhase(n);n.phases=[];e.multi=false;resetSiteView(e)
  }else mutate=false;
  e.unify=false;break;
 case 'backList':case 'clearBulk':
  if(cmd==='clearBulk')e.bulkNames='';
  if(e.showSplit){e.newPhaseName='';e.newPhaseMode='';e.cutAt=null}
  if(e.bulk&&e.bulkNames?.trim()){wrong('请先添加到列表，或放弃本次录入。');return}
  if(e.open>=0&&n.stations[e.open]?.enabled!==false&&!n.stations[e.open]?.name?.trim()){wrong('请填写站点名称，或放弃添加。');focusForm('stations.'+e.open+'.name');return}
  resetSiteView(e);mutate=false;break;
 case 'expand':resetSiteView(e);e.open=i;mutate=false;focus='stations.'+i+'.name';break;
 case 'manageSites':resetSiteView(e);e.tab='sites';mutate=false;break;
 case 'phaseEdit':
  resetSiteView(e);e.tab='sites';e.stage=i;mutate=false;break;
 case 'newPhase':
  resetSiteView(e);e.tab='sites';e.showSplit=true;e.multi=true;mutate=false;e.cutAt=null;focus='newPhaseName';break;
 case 'bulkSwitch':resetSiteView(e);e.bulk=true;mutate=false;break;
 case 'cutHere':
  step=createPhase(e);
  if(e.open>=0)focus='stations.'+e.open+'.name';break;
 case 'merge':{
  if(e.confirmMerge!==i){e.confirmMerge=i;mutate=false;break}
  const p=n.phases[i-1];p.count+=n.phases[i].count;n.phases.splice(i,1);resetSiteView(e);step=i-1;e.multi=n.phases.length>1;break
 }
 case 'applyBulk':{
  const lines=($('#bulkNames').value||'').split(/\r?\n/).filter(r=>r.trim()).map(r=>r.split('\t').map(v=>v.trim()));
  if(!lines.length){wrong('请先填写站点名称。');return}
  if(lines.length+n.stations.length>20){wrong('总站点数不能超过 20。');return}
  if(lines.some(([name,seconds,cap,...extra])=>!name||name.length>100||extra.length||seconds&&!(+seconds>0&&Number.isFinite(+seconds))||cap&&!(Number.isInteger(+cap)&&+cap>0&&+cap<=500))){wrong('请检查站点名称、耗时（正数秒）和容量（1 至 500 的整数）。');return}
  const list=phaseList(n),pid=Math.min(list.length-1,Number(e.batchTarget??list.length-1));
  let at=list.slice(0,pid+1).reduce((a,p)=>a+p.count,0);
  for(let [name,seconds,cap] of lines)addAt(n,at++,{...blankStation(name),duration:Number(seconds||30),cap:Number(cap||1)},pid);
  resetSiteView(e);e.bulkNames='';step=pid;break
 }
 case 'new':case 'append':case 'copy':{
  if(n.stations.length>=20)return;
  const at=cmd==='append'?phaseList(n).slice(0,i+1).reduce((a,p)=>a+p.count,0):cmd==='new'?n.stations.length:i+1;
  resetSiteView(e);
  addAt(n,at,cmd==='copy'?{...n.stations[i],name:(n.stations[i].name+' 副本').slice(0,100)}:null,cmd==='append'?i:undefined);
  e.addedId=n.stations[at].id;focus='stations.'+at+'.name';break
 }
 case 'delete':{
  if(e.remove!==i&&!(eNewSite(i)&&!n.stations[i].name)){e.remove=i;mutate=false;break}
  if(n.stations.length<=1&&!e.fresh)return;
  const p=phaseAt(n,i);if(n.phases?.length&&!--n.phases[p].count){n.phases.splice(p,1);e.multi=n.phases.length>1}
  n.stations.splice(i,1);resetSiteView(e);break
 }
 case 'rotation':{
  const bits=arg.split('.'),v=bits.pop(),p=bits.reduce((o,k)=>o[k],n);
  p.rotation=v;break
 }
 case 'kind':n.stations[e.open].kind=arg;break;
 case 'mode':n.mode=arg;break;
 case 'format':n.format=arg;break;
 case 'arrival':n.arrivalMode=arg;break;
 case 'addRest':n.breaks.push({name:'整体休息',afterStage:anchors(n).findIndex(a=>a.ok)+1,duration:600,enabled:true});break;
 case 'delRest':n.breaks.splice(i,1);break;
 default:return
 }
 if(mutate){
  if(['merge','delete','cutHere'].includes(cmd))n.phases?.forEach((p,j)=>{if(/^阶段 [0-9]+$/.test(p.name))p.name='阶段 '+(j+1)});
  syncPhase(n);adjustAnchors(n,before);e.changed=true
 }
 drawEdit(old===e.tab,focus);
 if(e.tab==='sites'&&cmd!=='tab'){
  const detail=e.open>=0||e.stage!=null||e.showSplit||e.bulk;
  if(!detail)$('#setScroll').scrollTop=e.listTop||0;
  else if(!wasDetail||['copy','cutHere','append'].includes(cmd))$('#setScroll').scrollTop=0
 }
 if(step!=null)$(`[data-step="${step}"]`,root)?.scrollIntoView({block:'nearest'});
 if(cmd==='addRest')$('.restRow:last-child',root)?.scrollIntoView({block:'nearest'});
 if(cmd==='bulkSwitch'&&e.bulk)$('#bulkNames').focus();
 savePending()
}
function applyEdit(){
 if(!editing||!commitDevice())return;
 const e=editing,n=e.next;
 if(e.showSplit){e.tab='sites';drawEdit(false);wrong('请先添加阶段，或返回站点列表。');return}
 if(e.bulkNames?.trim()){resetSiteView(e);e.tab='sites';e.bulk=true;drawEdit(false);wrong('请先把批量录入的站点添加到列表，或放弃本次录入。');return}
 if(e.fresh&&n.stations.length&&(!n.n||n.n<1||n.n>500||!Number.isInteger(+n.n))){e.tab='global';drawEdit(false,'n');wrong('请填写测试人数（1 至 500 的整数）。');return}
 if(e.fresh&&!n.stations.length&&e.tab!=='sites'){if(!n.n&&e.tab==='global'){wrong('请先填写测试人数');focusForm('n');return}updateEdit('tab','sites');return}
 if(isStaged(e)&&!n.phases?.length){
  e.tab='sites';
  if(!n.stations.length){drawEdit(false);wrong('请先添加第一阶段的站点。');return}
  if(e.open>=0&&!n.stations[e.open].name.trim()){drawEdit(false,'stations.'+e.open+'.name');wrong('请先填写站点名称。');return}
  resetSiteView(e);e.showSplit=true;drawEdit(false);return
 }
 const v=testDraft();if(!v.result){wrong(v.message||'请填写测试人数和站点。');return}
 n.stations.forEach(s=>{s.name=s.name.trim();if(s.equipment!=null)s.equipment=s.equipment.trim()});
 if(n.phases?.length)n.phases.forEach((p,i)=>p.name=p.name?.trim()||'阶段 '+(i+1));
 if(!e.changed&&!e.fresh){hide();clearPending();return}
 const nextTitle=titleOf(e.title);
 if(e.fresh){
  const old=preserveCurrent(library()),id=newSiteId();
  const entry=recordOf({...n,title:nextTitle,metricCards:[...DEFAULT_METRICS]},id);
  if(!store(libKey,[entry,...old])){wrong('保存空间不足，请先导出备份。');return}
  activeId=id;past.length=0;future.length=0;metricCards=[...DEFAULT_METRICS];zoom=1;people=false
 }else remember();
 title=nextTitle;state=n;clearPending();hide();TFTables.reset();personStart=1;recalculate();
 if(e.fresh){
  TFOpt.restore(null);const list=library();
  if(list[0]?.planId===activeId){list[0].optimizerContext=TFOpt.context();store(libKey,list)}
  refreshSave();go('home')
 }
 toast(volatileStore.has(studioKey)?'仅在本次会话中保留，请导出备份':e.fresh?'已保存到“我的方案”':'已更新当前排程')
}
function changeSites(fn){
 if(dirtyDraft){toast('请先在排程设置中处理未完成的编辑');return false}
 const n=structuredClone(state),prior=anchors(n);fn(n.stations);adjustAnchors(n,prior);
 const check=TestFlow.validate(n);
 if(!check.config){toast(check.errors[0].message);return false}
 remember();state=n;recalculate();return true
}
function reorder(i,j){
 if(i<0||j<0||i===j||j>=state.stations.length)return;
 if(phaseAt(state,i)!==phaseAt(state,j)){toast('跨阶段移动请打开“站点与阶段”');return}
 return changeSites(s=>s.splice(j,0,s.splice(i,1)[0]))
}
root.addEventListener('click',e=>{
 const el=e.target.closest('[data-draft]');
 if(el&&!el.disabled&&!el.classList.contains('sel'))updateEdit(el.dataset.draft,el.dataset.pos)
});
root.addEventListener('input',e=>{
 const el=e.target;if(!editing||!el.closest('#editorForm'))return;
 if(el.tagName==='SELECT'||el.type==='checkbox')return;
 writeControl(el);editing.changed=true;savePending();
 clearTimeout(previewTimer);
 if(editing.next.n*editing.next.stations.length>1400)previewTimer=setTimeout(previewEdit,150);else previewEdit()
});
root.addEventListener('change',e=>{
 const el=e.target;if(!editing||!el.closest('#editorForm'))return;
 if(el.id==='cutAt'){editing.cutAt=el.value;cutHint(editing);savePending();return}
 if(el.id==='stationStage'){moveStationTo(editing,+el.value);return}
 if(el.id==='stationOrder'){
  const e=editing,n=e.next,a=anchors(n),to=+el.value;
  n.stations.splice(to,0,n.stations.splice(e.open,1)[0]);e.open=to;e.changed=true;adjustAnchors(n,a);drawEdit();savePending();return
 }
 if(el.tagName!=='SELECT'&&el.type!=='checkbox'){
  if(el.name.endsWith('.staff')&&el.value==='')el.value='1';
  return
 }
 const n=editing.next,a=anchors(n);writeControl(el);editing.changed=true;
 if(el.name.endsWith('enabled')||el.name.endsWith('mode')){syncPhase(n);adjustAnchors(n,a)}
 if(el.name.endsWith('kind')||el.name.endsWith('mode')||el.name.endsWith('enabled'))drawEdit();
 else previewEdit();
 savePending()
});
root.addEventListener('submit',e=>{e.preventDefault();if(editing)applyEdit();else if($('#titleEdit'))rename();else if($('#archiveName'))saveArchive()});
const editBox=$('#station-editor');
let dragging=-1;
editBox.addEventListener('dragstart',e=>{let a=e.target.closest('[data-site]');if(!a)return;dragging=+a.dataset.site;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragging));a.classList.add('dragging')});
editBox.addEventListener('dragover',e=>{if(dragging<0)return;e.preventDefault();let a=e.target.closest('[data-site]');$$('.siteRow').forEach(el=>el.classList.toggle('dragtarget',el===a))});
editBox.addEventListener('drop',e=>{e.preventDefault();let a=e.target.closest('[data-site]');if(a&&dragging>=0)reorder(dragging,+a.dataset.site);dragging=-1});
document.addEventListener('dragend',()=>{dragging=-1;$$('.siteRow').forEach(el=>el.classList.remove('dragging','dragtarget'))});
