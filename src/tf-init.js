const blankBody=document.getElementById('blank-body').innerHTML;
function doAction(e){
 const el=e.target.closest('[data-ui]');if(!el||el.disabled)return;
 let cmd=el.dataset.ui,val=el.dataset.val,i=Number(val);
 if(el.closest('#popup')&&pop.matches(':popover-open'))pop.hidePopover();
 switch(cmd){
 case 'go':go(val);break;
 case 'theme':themeMenu(el);break;
 case 'changeColor':applyTheme(val);break;
 case 'rename':renameDialog();break;
 case 'saveTitle':rename();break;
 case 'help':help();break;
 case 'config':config(val);break;
 case 'station':station(i);break;
 case 'enable':changeSites(s=>s[i].enabled=true);break;
 case 'caps':{
 const open=$('#board').classList.toggle('editingCaps');
 el.textContent=open?'收起工位':'调整工位';el.setAttribute('aria-expanded',String(open));
 if(open&&!matchMedia('(prefers-reduced-motion: reduce)').matches)editBox.animate([{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],{duration:190,easing:'cubic-bezier(.23,1,.32,1)'});
 if(!open)el.scrollIntoView({block:'nearest'});
 break}
 case 'newstation':station(state.stations.length);break;
 case 'minus':case 'plus':{
 if(!changeSites(s=>{s[i].cap=Math.min(500,Math.max(1,Number(s[i].cap)+(cmd==='plus'?1:-1))) }))break;
 let b=$('.siteRow[data-site="'+i+'"] .cap');if(b&&!matchMedia('(prefers-reduced-motion: reduce)').matches)b.animate([{transform:'translateY(3px)',opacity:.1},{transform:'translateY(0)',opacity:1}],{duration:185,easing:'ease-out'});
 if(e.detail===0)$('.siteRow[data-site="'+i+'"] [data-ui="'+cmd+'"]')?.focus({preventScroll:true});break}

 case 'sort':sortDialog();break;
 case 'format':updateEdit('format',val);break;
 case 'applyEdit':applyEdit();break;
 case 'discard':if(editing)clearPending();hide();break;
 case 'close':if(editing?.changed)savePending();hide();break;
 case 'undoEdit':travel(true);break;
 case 'redoEdit':travel(false);break;
 case 'axis':people=!!i;chart();if(!e.detail)$('#timeline [aria-pressed=true]')?.focus({preventScroll:true});break;
 case 'prevP':case 'nextP':personStart=Math.max(1,personStart+personSize*(cmd==='nextP'?1:-1));chart();break;
 case 'zoom':menu(el,[1,2,4,8,16].map(z=>choice('setZoom',z,'',z===1?'适配宽度':z+' 倍',zoom===z)).join(''));break;
 case 'setZoom':zoom=i;chart();break;
 case 'expand':compact=!compact;chart();$('#timeline [data-ui=expand]')?.focus({preventScroll:true});break;
 case 'person':person(i);break;
 case 'metric':menu(el,Object.entries(METRIC_LABELS).map(([k,v])=>choice('setMetric',i+'-'+k,'',v,k===metricCards[i])).join(''),'metricPicker');break;
 case 'setMetric':{
 let [slot,metric]=val.split('-'),j=metricCards.indexOf(metric);if(j!==-1)metricCards[j]=metricCards[slot];metricCards[slot]=metric;metrics();persist();break}
 case 'library':showLibrary();break;
 case 'restoreDraft':restorePending();break;
 case 'archive':archiveDialog();break;
 case 'saveArchive':saveArchive();break;
 case 'saveAs':saveArchive(true);break;
 case 'import':$('#file').click();break;
 case 'load':confirmLoad(library()[i],'打开方案',true);break;
 case 'removeArchive':removeDialog(i);break;
 case 'confirmDelete':dropSaved(i);break;
 case 'blank':config('new');break;
 case 'confirmLoad':takeFile();break;
 case 'export':showExport();break;
 case 'xlsx':xlsx(el);break;
 case 'csv':exportCsv();hide();break;
 case 'json':download(JSON.stringify(pack(),null,2),safeTitle()+'.json','application/json');hide();toast('已生成 JSON 备份');break;
 case 'offline':offline();break;
 }
}
document.addEventListener('click',doAction);
document.addEventListener('change',e=>{
 if(e.target.id==='startPerson'){personStart=Math.floor(Number(e.target.value)||1);chart()}
 if(e.target.id==='pSize'){personSize=+e.target.value;chart()}
});
document.addEventListener('keydown',e=>{if(!e.defaultPrevented&&e.key==='Escape'){if(!hint.hidden)leaveChart();if(compact&&!$('dialog[open]')&&!pop.matches(':popover-open')){compact=false;chart();$('#timeline [data-ui=expand]')?.focus({preventScroll:true})}}});
let resize;
window.addEventListener('resize',()=>{cancelAnimationFrame(resize);resize=requestAnimationFrame(()=>{if(current==='home'&&checked?.result)chart();if(pop.matches(':popover-open'))pop.hidePopover()})});
function boot(){
 const preset=$('#bundled-plan');
 let prev=read(studioKey),plan=(prev?.state?{...prev.state,title:prev.title,metricCards:prev.metricCards}:read('testflow-plan-v2')),contextIn=null;
 if(preset&&!prev?.state)try{plan=JSON.parse(preset.textContent)}catch{}
 if(plan)try{
  const {metricCards:cards,optimizerContext:ctx,...params}=normalizePlan(plan);
  state=params;title=titleOf(plan.title);contextIn=ctx;hasPlan=true;activeId=prev?.activeId??null;
  const old=read('testflow-interface-v5')?.metricCards;
  if(cards)metricCards=cards;else if(Array.isArray(old)&&old.length===4&&old.every(k=>Object.hasOwn(METRIC_LABELS,k)))metricCards=old;
 }catch{toast('上次方案无法载入，请检查备份')}
 const oldTheme=read('testflow-theme-v1'+fileScope);
 applyTheme(preset&&!prev?.state?plan?.theme:read(themeKey,oldTheme==='blue'?'paper':oldTheme));
 ensureIds(state);top();if(hasPlan){recalculate();if(contextIn)TFOpt.restore(contextIn)}
 const pending=read(draftKey)||(hasPlan?legacyPending(prev,plan):null);if(pending?.origin===draftOrigin()&&pending?.info?.next){dirtyDraft=pending;toast('有未完成的编辑，可继续设置')}
 if(!hasPlan)welcome();
}
// A gesture that starts in the dialog belongs to the dialog until release.
function outside(e){
 const b=root.getBoundingClientRect();
 return e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom
}
let outerTap=null,dialogDirty=false;
root.addEventListener('pointerdown',e=>{
 outerTap=e.button===0&&e.isPrimary&&e.target===root&&outside(e)?{id:e.pointerId,x:e.clientX,y:e.clientY}:null
});
root.addEventListener('pointermove',e=>{
 if(outerTap&&(outerTap.id!==e.pointerId||Math.hypot(e.clientX-outerTap.x,e.clientY-outerTap.y)>5||!outside(e)))outerTap=null
});
root.addEventListener('pointercancel',()=>outerTap=null);
root.addEventListener('pointerup',e=>{
 const p=outerTap;outerTap=null;
 if(p&&p.id===e.pointerId&&e.target===root&&outside(e)&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<=5&&!editing?.changed&&!dialogDirty)hide()
});
root.addEventListener('input',()=>{if(!editing)dialogDirty=true});
root.addEventListener('cancel',e=>{
 e.preventDefault();if(editing?.changed)savePending();hide()
});
root.addEventListener('close',()=>{outerTap=null;dialogDirty=false});
boot();
