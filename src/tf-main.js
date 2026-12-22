const paths={
plus:'M5 12h14M12 5v14',
minus:'M5 12h14',
check:'m5 12 4.5 4.5L19 7',
x:'m6 6 12 12M6 18 18 6',
chevron:'m6 9 6 6 6-6',
left:'m15 5-7 7 7 7',
right:'m9 5 7 7-7 7',
up:'m5 15 7-7 7 7',
down:'m5 9 7 7 7-7',
info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5m0-9v.3',
pen:'m15 5 4 4M4 16 16.5 3.5q1.6-1.6 3.6.4t.4 3.6L8 20l-5 1Z',
search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 6 5 5',
trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'
};
function icon(k,size=18){return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k==='dots'?3.4:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]||paths.info}"/></svg>`}
const action=(k,v='',attr='')=>`data-ui="${k}" data-val="${esc(v)}" ${attr}`;
const btn=(k,txt,v='',cls='btn',attr='')=>`<button type="button" class="${cls}" ${action(k,v,attr)}>${txt}</button>`;
const ib=(k,ic,txt,v='',cls='iconbtn',size=19)=>btn(k,icon(ic,size),v,cls,`aria-label="${esc(txt)}" title="${esc(txt)}"`);
const pad=n=>String(n).padStart(2,'0'),localStart=()=>'';
const volatileStore=new Map();
const read=(k,d=null)=>{if(volatileStore.has(k))return structuredClone(volatileStore.get(k));try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
let warned=false;
function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));volatileStore.delete(k);return true}catch(err){if(err.name!=='QuotaExceededError'){volatileStore.set(k,structuredClone(v));if(!warned){warned=true;toast("浏览器存储不可用，关闭页面前请导出备份")}return true}if(!warned){warned=true;toast('浏览器无法自动保存，请导出方案备份')}return false}}
let toastTime;
function toast(msg){let t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTime);toastTime=setTimeout(()=>t.classList.remove('show'),2800)}
const themes={paper:'瓷白',blue:'雾蓝',clay:'暖砂',iris:'浅藤',ink:'石墨',ocean:'深海'};
const colors=['#6f91d8','#9a87c9','#cf965e','#5b9eae','#cc8194','#727fc2','#b59656','#6b9eca','#b47eae','#8c9fc6','#be7272','#987567','#73899f','#4480af','#c88352','#806daf','#b05e89','#877958','#7081aa','#945975'];
const color=i=>`var(--bar${i%colors.length},${colors[i%colors.length]})`;
function focusChart(open){
 for(const el of $$('.mast,.planSummary,#operations,footer'))el.inert=open
}
const fileScope=$('#bundled-plan')?.dataset.scope||'';
const studioKey='testflow-studio-v1'+fileScope,libKey='testflow-library-v1'+fileScope,themeKey='testflow-appearance-v2'+fileScope;
let hasPlan=false,activeId=null;
const emptyPlan=()=>({...initialPlan(),n:'',arrivalMode:'all',prep:0,buffer:0,close:0,arrivalLead:0,stations:[]});
let title='',state=emptyPlan(),metricCards=[...DEFAULT_METRICS],checked,capacity,current='home',zoom=1,people=false,compact=false,personStart=1,personSize=10,theme='paper',editing=null,dirtyDraft=null,hiddenModal=false;
const navs={home:'排程总览',details:'排程明细',arrivals:'到场安排',opt:'方案优化'};
const root=$('#mainModal'),pop=$('#popup');
function modal(h,html,wide=false,kind=''){
 if(!hint.hidden)leaveChart();if(pop.matches(':popover-open'))pop.hidePopover();editing=null;
 dialogDirty=false;outerTap=null;root.className=(wide?'wide ':'')+kind;root.innerHTML=`<div class="mhead"><h2 id="mtitle">${esc(h)}</h2>${ib('close','x','关闭')}</div><div class="mbody">${html}</div>`;
 if(!root.open)root.showModal();root.scrollTop=0;
}
function hide(){if(root.open)root.close();editing=null;if(!hasPlan)welcome()}
function menu(anchor,html,css=''){
 if(!pop.showPopover){toast('请使用新版浏览器');return}
 if(pop.matches(':popover-open')){pop.hidePopover();if(pop._target===anchor)return}
 pop.style.transformOrigin='top right';pop._target=anchor;pop.className=css;pop.innerHTML=html;pop.showPopover();
 const a=anchor.getBoundingClientRect(),b={width:pop.offsetWidth,height:pop.offsetHeight};
 pop.style.left=Math.min(Math.max(9,a.right-b.width),innerWidth-b.width-10)+'px';pop.style.top=Math.max(8,Math.min(innerHeight-b.height-10,a.bottom+8+b.height<innerHeight?a.bottom+8:a.top-b.height-8))+'px';
 pop.style.transformOrigin=`${Math.min(b.width,Math.max(0,a.left+a.width/2-parseFloat(pop.style.left)))}px ${a.bottom<parseFloat(pop.style.top)?'0%':'100%'}`;
}
const choice=(k,v,ic,txt,active=false)=>btn(k,(ic?icon(ic):'')+`<span>${esc(txt)}</span>`+(active?icon('check'):' '),v,'menuitem'+(active?' active':''));
function paintTheme(id){
 const html=document.documentElement;
 html.dataset.theme=Object.hasOwn(themes,id)?id:'paper';
 $('meta[name="theme-color"]').content=getComputedStyle(html).getPropertyValue('--canvas').trim()
}
function applyTheme(t){
 theme=Object.hasOwn(themes,t)?t:'paper';paintTheme(theme);store(themeKey,theme);
}
function themeMenu(el){
 const body=Object.entries(themes).map(([k,name])=>btn('changeColor',`<span class="swatch" data-theme="${k}"><i></i><i></i></span><span>${name}</span>`,k,'themeChoice',`aria-pressed="${theme===k}"`)).join('');
 menu(el,`<div class="themeGrid">${body}</div>`,'themeMenu')
}
pop.addEventListener('pointerover',e=>{
 const el=e.target.closest('[data-ui=changeColor]');
 if(el&&e.pointerType!=='touch')paintTheme(el.dataset.val)
});
pop.addEventListener('focusin',e=>{if(e.target.dataset.ui==='changeColor')paintTheme(e.target.dataset.val)});
pop.addEventListener('pointerleave',()=>{if(pop.classList.contains('themeMenu'))paintTheme(theme)});
pop.addEventListener('toggle',e=>{if(e.newState==='closed')paintTheme(theme)});
function top(){
 const nav=$('#globalNav');
 if(!nav.children.length)nav.innerHTML=Object.entries(navs).map(([k,n])=>btn('go',n,k,'navTab')).join('');
 for(const el of nav.children)if(el.dataset.val===current)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
 nav.style.setProperty('--selected',Object.keys(navs).indexOf(current));
 const tools=$('#topActions');
 nav.hidden=!hasPlan;
 if(tools.dataset.active!==String(hasPlan)){
  tools.dataset.active=String(hasPlan);
  tools.innerHTML=btn('theme','主题','','btn ghost','aria-haspopup="true"')+btn('library','我的方案','','btn ghost')+
   (hasPlan?btn('blank','新建方案','','btn primary'):'')
 }
}
function go(page){
 if(!Object.hasOwn(navs,page)||!hasPlan)return;
 if(!checked?.result&&page!=='home'){toast('请先修正方案参数');return}
 if(compact&&page!=='home'){compact=false;document.body.classList.remove('focusChart');focusChart(false)}
 current=page;hide();top();
 for(const k in navs)$('#'+k+'-page').hidden=page!==k;
 if(page==='home'){fitMetrics();chart()}
 scrollTo(0,0);
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('#'+page+'-page').animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:195,easing:'cubic-bezier(.2,.7,.25,1)'});
}
const active=()=>state.stations.filter(s=>s.enabled!==false);
function setupBar(){
 $('#planName').innerHTML=`<h1>${esc(title)}</h1>`;$('#planName').setAttribute('aria-label','修改方案名称，'+title);
 const d=state.start?new Date(state.start):null;
 const time=d&&isFinite(+d)?(d.getFullYear()===new Date().getFullYear()?'':d.getFullYear()+' 年 ')+(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+state.start.slice(11).replace(/:00$/g,v=>state.start.length>16?'':v)+' 开始':'设置开场时间';
 const bits=[['count',state.n+' 人'],['mode',modeLabel(state)],['start',time]];if(state.staffCount)bits.splice(2,0,['resources',state.staffCount+' 名工作人员']);
 $('#quick').innerHTML=bits.map(([k,v])=>btn('config',esc(v),k,'quickBtn')).join('<span aria-hidden="true">·</span>');
}
const shortLabels={actual:'总时长',reserved:'建议预留',meanWait:'人均等待',peakWaiting:'峰值等待人数',people:'测试人数',stations:'测试站点',finish:'预计结束',maxWait:'最长单站等待',arrivals:'到场波次',maxWork:'最长站点用时',coverageDuration:'场地覆盖时长',earliestArrival:'最早到场'};
const statHelp={actual:'从开场到收尾结束，含准备、整体休息和收尾',reserved:'总时长加机动预留',meanWait:'逐人合计各站等待，再除以总人数，已扣除整体休息',peakWaiting:'同一时刻全场正在等待的最多人数',finish:'收尾结束的时刻，不含机动预留',coverageDuration:'开场与最早到场中较早者至收尾结束的时长'};
// Measure all four values at the same nominal size. Reserve the full width of
// the units, then fit the digits together. Never split a number from its unit.
function fitMetrics(){
 const grid=$('#values');
 if(!grid.offsetWidth||!grid.children.length)return;
 grid.style.removeProperty('--digit-size');
 const values=$$('.statNum',grid);
 const size=parseFloat(getComputedStyle(values[0]).fontSize);
 let fit=size;
 for(const node of values){
  const parts=[...node.children],gap=parseFloat(getComputedStyle(node).columnGap)||0;
  const natural=parts.reduce((sum,el)=>sum+el.getBoundingClientRect().width,0)+gap*Math.max(0,parts.length-1);
  const space=node.getBoundingClientRect().width;
  if(natural>space){
   const digits=$$('b',node).reduce((sum,b)=>sum+b.getBoundingClientRect().width,0);
   if(digits)fit=Math.min(fit,size*(1-(natural-space+1)/digits))
  }
 }
 if(fit<size)grid.style.setProperty('--digit-size',Math.max(size*.74,Math.floor(fit*2)/2)+'px')
}
function metrics(){
 let r=checked.result,c=checked.config;
 if(!r){$('#values').innerHTML='';return}
 let data={...r,people:c.n,stations:c.stations.length,finish:r.actual,maxWait:Math.max(...r.stationStats.map(i=>i.maxWait)),arrivals:r.arrivalWaveCount,maxWork:Math.max(...r.stationStats.map(i=>i.workDuration))};
 const prev=$$('.statNum').map(el=>el.textContent);
 let cols=metricCards.map((k,i)=>{
  let x=data[k],isTime=['finish','earliestArrival'].includes(k),hasClock=c.startMs!==null,unit=({peakWaiting:'人',stations:'站',people:'人',arrivals:'次'})[k],vv=unit?x+' '+unit:isTime?clock(x):duration(round(x));
  let dd=vv.split(' '),day=isTime&&dd.length===2?dd[0].split('/').slice(-2).join('/')+' ':''; if(day)vv=dd[1];
  const big=isTime?`<b>${esc(vv)}</b>`:vv.replace(/([\d.]+) (时|分|秒|人|站|次)/g,'<span><b>$1</b><small>$2</small></span>');
  let label=(day||'')+(!hasClock&&k==='finish'?'结束用时':shortLabels[k]);
  return btn('metric',`<span class="statLabel">${label}</span><span class="statNum" title="${esc(isTime?clock(x,true):unit?vv:duration(round(x)))}">${big}</span>`,i,'kpi',`aria-label="更换指标，${label}，${vv}" title="${statHelp[k]||METRIC_LABELS[k]} · 点击更换指标"`)
 });
 $('#values').innerHTML=cols.join('');
 fitMetrics();
 if(prev.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches)$$('.statNum').forEach((el,i)=>{if(prev[i]!==el.textContent)el.animate([{opacity:.25,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:230,easing:'cubic-bezier(.18,.72,.34,1)'})})
}
function stationDuration(s){
 if(s.enabled===false)return '已停用';
 const label=duration(+s.duration).replace(/ (时|分|秒)/g,'$1')+(s.kind==='batch'?'/批':'/人');
 return label.split(' ').map(part=>`<span>${esc(part)}</span>`).join(' ')
}
function stationList(){
 const n=state.stations.length;
 const mobileOpen=$('#board').classList.contains('editingCaps');
 $('#manage').innerHTML=btn('newstation','添加站点','','btn raised sm',n>=20?'disabled':'')+btn('caps',mobileOpen?'收起工位':'调整工位','','btn ghost sm mobileCap','aria-controls="station-editor" aria-expanded="'+mobileOpen+'"')+historyBtns();
 $('#station-editor').innerHTML=`<div class="rowtop stationCols"><span>测试站点</span><span>耗时</span><span>工位 / 批量</span></div>
 <div class="stations">${state.stations.map((s,i)=>{
 let off=s.enabled===false,lab=s.kind==='batch'?'每批人数':'工位数',nm=esc(s.name);
 return `<div class="siteRow ${off?'off':''}" data-site="${i}">
 ${btn('station',`<span class="sinfo"><strong>${nm||'未命名'}</strong><span>${stationDuration(s)}</span></span>`,i,'siteName',`title="编辑${nm}，拖动排序" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`)}
 ${off?btn('enable','启用',i,'btn sm'):`<div class="steps" title="${lab}">${ib('minus','minus','减少'+nm+lab,i,'dec',15)}${btn('station',esc(s.cap),i,'cap',`aria-label="编辑${nm}${lab}"`)}${ib('plus','plus','增加'+nm+lab,i,'inc',15)}</div>`}</div>`
 }).join('')}</div>`;
 $$('.siteRow').forEach((el,i)=>{if(!$('.dec',el))return;$('.dec',el).disabled=state.stations[i].cap<=1;$('.inc',el).disabled=state.stations[i].cap>=500})
}
function persist(){
 if(!hasPlan)return;
 const raw={state,title,metricCards,version:2,activeId};
 store(studioKey,raw);refreshSave();

}
function usePlan(next,label){
 const {metricCards:cards,optimizerContext:ctx,...params}=next;
 if(cards)metricCards=[...cards];if(label)title=label;
 state=ensureIds(schema(structuredClone(params)));zoom=1;personStart=1;recalculate();if(ctx)TFOpt.restore(ctx)
}
function recalculate(){
 if(!hasPlan){
  hasPlan=true;$('#welcome').hidden=true;$('#welcome').replaceChildren();
  $('#home-page').hidden=false;top()
 }
 checked=TestFlow.calculate(state);
 let valid=!!checked.result;
 capacity=null;
 $('#invalid').hidden=valid;$('#invalid').textContent=checked.errors.map(e=>e.message).join('。');
 setupBar();metrics();stationList();
 if(!valid&&current!=='home'){current='home';$('#home-page').hidden=false;for(let k of ['opt','arrivals','details'])$('#'+k+'-page').hidden=true;top()}
 $('#operations').hidden=!valid;
 if(valid){chart();TFTables.render(checked)}else {$('#board').prepend(editBox);$('#timeline').innerHTML='<div class="empty">调整站点或全场设置后，自动更新排程。</div>'}
 TFOpt.sync(state,checked);
 persist();
}
window.TF={refreshSave,pendingWarning,replace:(...args)=>{past.length=future.length=0;usePlan(...args)},saveCandidate,go,person,station,editArrival:()=>config('arrival'),modal,esc,duration,toast,clock,icon,color};
