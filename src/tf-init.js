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
 const a=state.stations[i];a.cap=Math.min(500,Math.max(1,Number(a.cap)+(cmd==='plus'?1:-1)));recalculate();
 let b=$('.siteRow[data-site="'+i+'"] .cap');if(b&&!matchMedia('(prefers-reduced-motion: reduce)').matches)b.animate([{transform:'translateY(3px)',opacity:.1},{transform:'translateY(0)',opacity:1}],{duration:185,easing:'ease-out'});
 if(e.detail===0)$('.siteRow[data-site="'+i+'"] [data-ui="'+cmd+'"]')?.focus({preventScroll:true});break}

 case 'sort':sortDialog();break;
 case 'upSite':case 'downSite':{let prev=$('.mbody',root).scrollTop;if(reorder(i,i+(cmd==='upSite'?-1:1))){sortDialog();$('.mbody',root).scrollTop=prev}break}
 case 'format':keepEditor(e=>e.next.format=val);break;
 case 'configTab':keepEditor(e=>e.tab=val);break;
 case 'pickMode':keepEditor(e=>e.next.mode=val);break;
 case 'applyEdit':applyEdit();break;
 case 'addBreak':keepEditor(e=>e.next.breaks.push({enabled:true,name:'整体休息',duration:600,afterStage:1}));$('.mbody',root).scrollTop=$('.mbody',root).scrollHeight;break;
 case 'delBreak':keepEditor(e=>e.next.breaks.splice(i,1));break;
 case 'removeSite':removeSite(i);break;
 case 'deleteSite':if(changeSites(s=>s.splice(i,1))){clearPending();hide();toast('已移除站点')}break;
 case 'close':if(editing)clearPending();hide();break;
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
 case 'archive':modal('保存副本',`<input class="wideI" aria-label="副本名称" id="archiveName" maxlength="48" value="${esc(title)}">${rowbuttons('保存','saveArchive')}`);$('#archiveName').select();break;
 case 'saveArchive':saveArchive();break;
 case 'import':$('#file').click();break;
 case 'load':confirmLoad(library()[i],'载入方案');break;
 case 'removeArchive':modal('删除副本',`<p>删除“${esc(library()[i].title)}”的这份副本？</p><div class="formActions">${btn('library','取消') }${btn('confirmDelete','删除',i,'btn danger')}</div>`);break;
 case 'confirmDelete':{let data=library();data.splice(i,1);store(libKey,data);showLibrary();break}
 case 'blank':confirmLoad({...initialPlan(),n:1,stations:[blankStation('测试站点')],prep:0,close:0,buffer:0,title:'新测试方案'},'新建方案');break;
 case 'example':confirmLoad({...initialPlan(),title:'体能测试排程',metricCards:[...DEFAULT_METRICS]},'载入示例');break;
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
root.addEventListener('click',e=>{if(e.target===root){let r=root.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(editing)clearPending();hide()}}});
root.addEventListener('cancel',()=>{if(editing)clearPending();editing=null});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!hint.hidden)leaveChart();if(compact&&!$('dialog[open]')&&!pop.matches(':popover-open')){compact=false;chart();$('#timeline [data-ui=expand]')?.focus({preventScroll:true})}}});
let resize;
window.addEventListener('resize',()=>{cancelAnimationFrame(resize);resize=requestAnimationFrame(()=>{if(current==='home'&&checked.result)chart();if(pop.matches(':popover-open'))pop.hidePopover()})});
function boot(){
 const preset=$('#bundled-plan');
 let prev=read(studioKey),plan=(prev?.state?{...prev.state,title:prev.title,metricCards:prev.metricCards}:read('testflow-plan-v2')),contextIn=null;
 if(preset&&!prev?.state)try{plan=JSON.parse(preset.textContent)}catch{}
 if(plan)try{
  const {metricCards:cards,optimizerContext:ctx,...params}=normalizePlan(plan);
  state=params;title=titleOf(plan.title);contextIn=ctx;
  const old=read('testflow-interface-v5')?.metricCards;
  if(cards)metricCards=cards;else if(Array.isArray(old)&&old.length===4&&old.every(k=>Object.hasOwn(METRIC_LABELS,k)))metricCards=old;
 }catch{toast('原方案无法载入，已打开示例')}
 const oldTheme=read('testflow-theme-v1'+fileScope);
 applyTheme(preset&&!prev?.state?plan?.theme:read(themeKey,oldTheme==='blue'?'paper':oldTheme));
 top();recalculate();if(contextIn)TFOpt.restore(contextIn);
 const pending=read(draftKey);if(pending?.origin===JSON.stringify(state)&&pending?.info&&pending?.fields){dirtyDraft=pending;toast('方案库中有未完成的编辑')}
}
boot();
