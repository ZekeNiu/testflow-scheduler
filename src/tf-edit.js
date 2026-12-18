const draftKey='testflow-editor-pending-v1'+fileScope,message=(p='')=>`<div class="error" role="alert" id="editError" ${!p?'hidden':''}>${esc(p)}</div>`;
const field=(name,label,v,type='number',attr='')=>`<label class="infield"><span>${label}</span><input name="${name}" type="${type}" value="${esc(v??'')}" ${attr}></label>`;
const opts=(items,k)=>items.map(([v,label])=>`<option value="${esc(v)}" ${String(v)===String(k)?'selected':''}>${esc(label)}</option>`).join('');
const dropdown=(key,label,v,items)=>`<label class="infield"><span>${label}</span><select name="${key}">${opts(items,v)}</select></label>`;
const rowbuttons=(label='完成',cmd='applyEdit')=>`<div class="formActions">${btn('close','取消') }${btn(cmd,label,'','btn primary')}</div>`;
const timeInput=(k,label,v,mixed)=>{let ms=Math.round(Number(v||0)*1000);
 return `<div class="timefield"><span>${label}</span><div class="timepair">${mixed?`<label><input type="number" name="${k}min" step="1" min="0" aria-label="${label}分钟" placeholder="0" value="${Math.floor(ms/60000)}"><span>分</span></label>`:''}<label><input type="number" name="${k}" step=".001" min="0" aria-label="${label}秒" value="${mixed?ms%60000/1000:esc(v??'')}" placeholder="0"><span>秒</span></label></div></div>`};
const formatBtns=m=>`<div class="seg">${btn('format','秒','sec',m?'':'sel') }${btn('format','分 + 秒','mixed',m?'sel':'')}</div>`;
function wrong(t){let el=$('#editError',root);if(el){el.hidden=false;el.textContent=t}else toast(t)}
function clearPending(){dirtyDraft=null;try{localStorage.removeItem(draftKey)}catch{}}
function savePending(){
 if(!editing)return;
 const fields=Object.fromEntries(Array.from($$('input,select',root),el=>[el.name,el.type==='checkbox'?el.checked:el.value]));
 dirtyDraft={info:editing,fields,origin:JSON.stringify(state)};
 store(draftKey,dirtyDraft)
}
function restorePending(){
 let d=dirtyDraft;if(!d||d.origin!==JSON.stringify(state)){clearPending();return}
 editing=d.info;drawEdit();
 for(let el of $$('input,select',root))if(el.name in d.fields){
 if(el.type==='checkbox')el.checked=d.fields[el.name];else el.value=d.fields[el.name]
 }
 previewEdit();
}
function station(i){
 let next=structuredClone(state),add=i===next.stations.length;
 if(i<0||i>next.stations.length||i>=20)return;
 if(add)next.stations.push({...blankStation('')});
 editing={type:'station',i,next,add};drawEdit();
 if(add)$('input[name="name"]',root).focus();
}
function config(page='global'){
 editing={type:'config',tab:['break','arrival'].includes(page)?page:'global',focus:page,next:structuredClone(state)};
 drawEdit();const focus={start:'start',count:'n'}[page];if(focus){let field=$('input[name='+focus+']',root);field?.focus();if(page==='count')field?.select()}
}
function drawEdit(){
 let e=editing,n=e.next,m=n.format==='mixed',h='',html='';
 if(e.type==='station'){
  const i=e.i,s=n.stations[i];h=e.add?'添加站点':'编辑站点';
  html=`<div class="formstack"><div class="stationtitle"><input name="name" aria-label="站点名称" type="text" placeholder="站点名称" maxlength="100" value="${esc(s.name)}"></div>
  <div class="two">${dropdown('kind','测试方式',s.kind,[['independent','独立工位'],['batch','整批测试']])}${field('cap',s.kind==='batch'?'每批人数上限':'工位数',s.cap,'number','min="1" max="500"')}</div>
  ${s.kind==='batch'?dropdown('policy','开批方式',s.policy,[['full','满批开始，末批按实际人数'],['immediate','有人就绪即开批']]):''}
  <div class="formhead"><strong>时间设置</strong>${formatBtns(m)}</div>
  ${timeInput('duration','完整测试耗时',s.duration,m)}${timeInput('reset','工位复位时间',s.reset,m)}${timeInput('gap','离站后最短间隔',s.gap,m)}
  <details class="defn"><summary>复位和离站间隔的区别</summary><p>复位决定工位何时可以接待下一人或下一批。离站间隔决定这个人何时能在下一站开测。两段时间可以重叠。</p></details>
  ${e.add?'':`<div class="formhead"><label class="togglefield"><input name="enabled" type="checkbox" ${s.enabled!==false?'checked':''}>启用站点</label>${btn('removeSite','移除站点',i,'btn ghost danger sm')}</div>`}</div>`
 }else{
  h='排程设置';
  html=`<div class="sheetNav seg">${[['global','全场安排'],['arrival','到场方式'],['break','整体休息']].map(([k,t])=>btn('configTab',t,k,e.tab===k?'sel':'')).join('')}</div><div class="formstack">`;
  if(e.tab==='global'){
   html+=`<div class="when">${field('n','测试人数',n.n,'number','min="1" max="500"') }${field('start','开场日期与时间',n.start,'datetime-local','step="1"')}</div>
   <div class="modes"><span>组织方式</span><div>${TestFlow.MODES.map((k,i)=>{const temp=TestFlow.calculate({...n,mode:k},{totalsOnly:true});return btn('pickMode',esc(k)+`<small data-est="${i}">${temp.result?duration(temp.result.actual):'待设置'}</small>`,k,n.mode===k?'selected':'')}).join('')}</div></div>
   ${n.mode==='分组轮转'?field('groups','轮转组数',n.groups,'number','min="1" max="20" placeholder="自动分组"'):''}
   ${n.breaks.some(b=>b.enabled!==false)&&((n.mode==='分组轮转')!==(state.mode==='分组轮转'))?`<p class="note">当前休息位置将按${n.mode==='分组轮转'?'轮次':'站点'}计算，请在「整体休息」中核对。</p>`:''}
   <div class="formhead"><strong>预留时间</strong>${formatBtns(m)}</div>
   ${timeInput('prep','开场准备',n.prep,m)}${timeInput('close','结束收尾',n.close,m)}${timeInput('buffer','机动预留',n.buffer,m)}`
  }else if(e.tab==='arrival'){
   html+=dropdown('arrivalMode','人员到场',n.arrivalMode,[['auto','自动分批到场'],['all','全体集中到场']]);
   if(n.arrivalMode==='auto')html+=field('arrivalBatchSize','每批到场人数',n.arrivalBatchSize,'number','placeholder="默认按起始站点容量" min="1" max="500"')+timeInput('arrivalLead','提前到场准备',n.arrivalLead,true);
   else html+='<p class="note">全体人员在开场时到场，准备结束后就位。</p>';
  }else{
   const os=n.stations.filter(s=>s.enabled!==false).map((s,i)=>[i+1,n.mode==='分组轮转'?'第 '+(i+1)+' 轮后':(i+1)+' · '+s.name+' 后']);
   html+=n.breaks.map((b,j)=>`<div class="restRow"><div class="formhead"><input name="br${j}name" type="text" aria-label="休息名称" value="${esc(b.name)}" maxlength="60"><label class="togglefield"><input type="checkbox" name="br${j}enabled" ${b.enabled!==false?'checked':''}>启用</label>${ib('delBreak','trash','移除休息',j)}</div>
   ${dropdown('br'+j+'afterStage','全体完成以下阶段后休息',b.afterStage,[[0,'选择阶段'],...os])}${timeInput('br'+j+'duration','休息时间',b.duration,true)}</div>`).join('');
   if(!n.breaks.length)html+='<p class="note">可在全体人员完成某一站或某一轮之后安排统一休息。</p>';
   html+=btn('addBreak','添加休息','','btn accent',n.breaks.length>=20?'disabled':'')
  }
  html+='</div>'
 }
 modal(h,`<form id="editorForm" novalidate>${html}${message()}<div class="editfoot"><div id="estimate"></div>${rowbuttons(e.add?'添加':'完成')}</div></form>`);
 editing=e;previewEdit(false)
}
function readEditor(){
 let e=editing,n=structuredClone(e.next),form=$('#editorForm'),f=form.elements,invalid=[];
 const read=k=>f[k]?f[k].value:'',ct=k=>{let s=read(k),min=read(k+'min');if(f[k+'min']&&(min<0||!Number.isInteger(+min)||s<0||s>=60))invalid.push('分钟应为非负整数，秒数应小于 60');if(s!==''&&Math.abs(+s*1000-Math.round(+s*1000))>.00001)invalid.push('秒数最多保留三位小数');return f[k+'min']?round(+min*60+Number(s)):s===''?'':+s};
 function apply(obj,keys,times){
 for(let key of keys)if(f[key]){let v=read(key);obj[key]=f[key].type==='checkbox'?f[key].checked:f[key].type==='number'&&v!==''?+v:v}
 for(let key of times)if(f[key])obj[key]=ct(key)
 }
 if(e.type==='station')apply(n.stations[e.i],['name','enabled','cap','kind','policy'],['duration','gap','reset']);
 else if(e.tab==='global')apply(n,['n','start','groups'],['prep','close','buffer']);
 else if(e.tab==='arrival')apply(n,['arrivalMode','arrivalBatchSize'],['arrivalLead']);
 else n.breaks.forEach((b,j)=>{let k='br'+j;b.name=read(k+'name');b.enabled=f[k+'enabled'].checked;b.afterStage=+read(k+'afterStage');b.duration=ct(k+'duration')});
 if(e.type==='station'&&!e.add&&n.mode!=='分组轮转'&&n.stations[e.i].enabled!==state.stations[e.i].enabled){
  const act=n.stations.filter(x=>x.enabled!==false);
  state.breaks.forEach((b,j)=>{
   const anchor=active()[b.afterStage-1];if(!anchor)return;
   const newStage=act.indexOf(n.stations[state.stations.indexOf(anchor)])+1;
   if(newStage)n.breaks[j].afterStage=newStage;
   else if(b.enabled!==false)invalid.push('此站后有整体休息，请先在「整体休息」中调整休息位置或停用该段休息。');
   else n.breaks[j].afterStage=0
  })
 }
 if($$('input',form).some(x=>x.validity.badInput))invalid.push('请检查数字格式');
 return {n,invalid}
}
function previewEdit(save=true){
 if(!editing)return;
 let {n,invalid}=readEditor(),v=TestFlow.calculate(n),ok=!invalid.length&&!!v.result;
 let t=$('#estimate');t.textContent=ok?'总时长 '+duration(v.result.actual):'';
 if(ok||!save)$('#editError').hidden=true;else wrong(invalid[0]||v.errors[0].message);
 if(editing.tab==='global')$$('[data-est]',root).forEach((el,i)=>{let temp=TestFlow.calculate({...n,mode:TestFlow.MODES[i]},{totalsOnly:true});el.textContent=temp.result?duration(temp.result.actual):'待设置'});
 if(save)savePending()
}
function keepEditor(change){
 const {n,invalid}=readEditor();if(invalid.length){wrong(invalid[0]);return}
 const oldHeight=root.offsetHeight,scrollY=$('.mbody',root).scrollTop;
 const oldTab=editing.tab,oldFormat=n.format;
 const oldIndices=$$('.seg',root).map(seg=>[...seg.children].findIndex(b=>b.classList.contains('sel')));
 const byKey=document.activeElement?.matches(':focus-visible');
 editing.next=n;change(editing);drawEdit();savePending();
 const target=oldTab!==editing.tab?$('.sheetNav .sel',root):oldFormat!==editing.next.format?$('.seg:not(.sheetNav) .sel',root):$('.modes .selected',root);
 if(oldTab===editing.tab)$('.mbody',root).scrollTop=scrollY;
 if(byKey)target?.focus({preventScroll:true});
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const h=root.offsetHeight;
  if(h!==oldHeight)root.animate([{height:oldHeight+'px'},{height:h+'px'}],{duration:220,easing:'cubic-bezier(.23,1,.32,1)'});
  $$('.seg',root).forEach((seg,i)=>{
   const next=[...seg.children].findIndex(b=>b.classList.contains('sel'));
   if(oldIndices[i]===undefined||oldIndices[i]===next)return;
   seg.style.setProperty('--from',oldIndices[i]);seg.classList.add('glide')
  });
  $('.formstack',root)?.animate([{opacity:.58,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:190,easing:'cubic-bezier(.23,1,.32,1)'})
 }
}
function applyEdit(){
 if(!editing)return;
 let {n,invalid}=readEditor(),e=editing;
 if(invalid.length){wrong(invalid[0]);return}
 let ck=TestFlow.validate(n);
 if(ck.errors.length){wrong(ck.errors[0].message);return}
 clearPending();hide();state=n;recalculate();
}
function removeSite(i){
 const s=state.stations[i];
 if(active().length===1&&s.enabled!==false){wrong('至少要保留一个启用站点');return}
 modal('移除站点',`<p>确定移除“${esc(s.name)}”吗？${boundTo(i)?'此站后的整体休息也将一起移除。':''}</p>${message()}${rowbuttons('确认移除','deleteSite')}`);
 $('[data-ui=deleteSite]').dataset.val=i
}
function boundTo(i){return state.mode!=='分组轮转'&&state.breaks.some(b=>active()[b.afterStage-1]===state.stations[i])}
function changeSites(fn){
 let n=structuredClone(state),anchor=n.breaks.map(b=>n.stations.filter(s=>s.enabled!==false)[+b.afterStage-1]);
 fn(n.stations);
 if(n.mode!=='分组轮转'){
  let act=n.stations.filter(s=>s.enabled!==false);
  n.breaks=n.breaks.filter((b,j)=>{if(!anchor[j])return true;const stage=act.indexOf(anchor[j])+1;if(!stage)return false;b.afterStage=stage;return true})
 }
 const v=TestFlow.validate(n);
 if(!v.config){wrong(v.errors[0].message);return false}
 state=n;recalculate();return true
}
function reorder(i,j){
 if(i<0||j<0||j===i||i>=state.stations.length||j>=state.stations.length)return;
 return changeSites(s=>s.splice(j,0,s.splice(i,1)[0]))
}
function sortDialog(){
 modal('调整站点顺序',`<div class="sortList">${state.stations.map((s,i)=>`<div class="sortRow"><span>${esc(s.name)}</span>${ib('upSite','up','上移'+s.name,i)}${ib('downSite','down','下移'+s.name,i)}${ib('station','pen','编辑'+s.name,i)}</div>`).join('')}</div>${message()}<div class="formActions">${btn('close','完成','','btn primary')}</div>`);
 $('[data-ui=upSite]',root).disabled=true;$$('[data-ui=downSite]',root).at(-1).disabled=true;
}
let dragging=-1;
const editBox=$('#station-editor');
editBox.addEventListener('dragstart',e=>{let a=e.target.closest('[data-site]');if(!a)return;dragging=+a.dataset.site;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragging));a.classList.add('dragging')});
editBox.addEventListener('dragover',e=>{if(dragging<0)return;e.preventDefault();let a=e.target.closest('[data-site]');$$('.siteRow').forEach(el=>el.classList.toggle('dragtarget',el===a))});
editBox.addEventListener('drop',e=>{e.preventDefault();let a=e.target.closest('[data-site]');if(a&&dragging>=0)reorder(dragging,+a.dataset.site);dragging=-1});
document.addEventListener('dragend',()=>{dragging=-1;$$('.siteRow').forEach(el=>el.classList.remove('dragging','dragtarget'))});
root.addEventListener('input',e=>{if(editing&&e.target.closest('#editorForm'))previewEdit()});
root.addEventListener('change',e=>{if(editing&&['kind','arrivalMode'].includes(e.target.name))keepEditor(()=>{})});
root.addEventListener('submit',e=>{e.preventDefault();if(editing)applyEdit();else if($('#titleEdit'))rename()});
