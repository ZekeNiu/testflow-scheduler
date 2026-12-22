// One named device is one exclusive scheduling resource. Preserve the format
// used in saved plans, including associations of temporarily disabled sites.
const deviceOf=s=>String(s.equipment??'').trim();
function devicesFor(n){
 const groups=new Map();
 n.stations.forEach((s,i)=>{
  const name=deviceOf(s);
  if(!name)return;
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(i)
 });
 return [...groups].map(([name,sites])=>({name,sites}))
}
function resourceSiteName(n,i){
 const name=String(n.stations[i].name??'').trim();
 if(!name)return `站点 ${i+1}`;
 return n.stations.some((s,j)=>j!==i&&String(s.name??'').trim()===name)?`${name}（第 ${i+1} 站）`:name
}
function resourcesSetup(n){
 if(editing.deviceDraft)return deviceEditor(n,editing.deviceDraft);
 const devices=devicesFor(n),active=n.stations.some(s=>s.enabled!==false);
 const canAdd=n.stations.some(s=>!deviceOf(s));
 const staff=n.stations.map((s,i)=>{
  if(s.enabled===false)return '';
  const name=esc(resourceSiteName(n,i)),batch=s.kind==='batch';
  return `<div class="crewEntry">
   <div class="crewTarget"><span>${name}</span><span>${esc(s.cap)} ${batch?'人一批':'个工位'}</span></div>
   <span class="crewUnit">${batch?'每批':'每工位'}</span>
   <label class="inlineUnit"><input type="number" name="stations.${i}.staff" min="0" max="500" value="${esc(s.staff??1)}" aria-label="${name}每${batch?'批':'个工位'}用人"><span>人</span></label>
   </div>`
 }).join('');
 const rows=devices.map(({name,sites},j)=>{
  const members=sites.map(i=>resourceSiteName(n,i)+(n.stations[i].enabled===false?'（停用）':''));
  return `<button class="deviceSummary" type="button" data-device="edit" data-index="${j}" aria-label="编辑设备 ${esc(name)}">
   <b>${esc(name)}</b><span>${esc(members.join('、'))}</span><span>编辑</span></button>`
 }).join('');
 return `<section class="crewSection">
  <div class="setLine crewTotal">
   <div><h3>全场工作人员</h3><p class="setHint">各站共用，留空不限人数。</p></div>
   <label class="inlineUnit"><input type="number" name="staffCount" min="1" max="500" value="${esc(n.staffCount??'')}" placeholder="不限" aria-label="工作人员总数"><span>人</span></label>
  </div>
  ${active?`<div class="crewList">${staff}</div>`:''}
  <p class="setHint" id="crewNote" hidden></p>
 </section>
 <section class="setBlock devicesSection">
  <div class="setLine">
   <h3>共用设备</h3>
   ${canAdd?'<button class="btn sm raised" type="button" data-device="add">添加设备</button>':''}
  </div>
  <p class="setHint">${rows?'测试和复位期间，一台设备只能供一个工位或一批人使用。':n.stations.length?'各站设备独立时留空。多个站点共用同一台设备时，请添加设备并勾选相关站点。':'添加站点后可设置共用设备。'}</p>
  ${rows?`<div class="devicesList">${rows}</div>`:''}
  ${!canAdd&&rows?'<p class="setHint">每站限选一台设备。更换时，请先解除原有关联。</p>':''}
 </section>`
}
function deviceEditor(n,d){
 const options=n.stations.map((s,i)=>{
  const held=deviceOf(s),blocked=held&&held!==d.original;
  const status=[s.enabled===false?'停用':'',blocked?'已关联 '+held:''].filter(Boolean).join(' · ');
  return `<label class="deviceSite">
    <input type="checkbox" data-device-site="${i}" ${blocked?'disabled':''} ${d.ids.includes(s.id)?'checked':''}>
    <span>${esc(resourceSiteName(n,i))}${status?`<span>${esc(status)}</span>`:''}</span>
   </label>`
 }).join('');
 return `<section class="deviceEditor">
  <div class="subHead"><h3>${d.original?'编辑设备':'添加设备'}</h3><div class="deviceActions">
   <button type="button" class="btn sm ghost" data-device="discard">放弃编辑</button>
   <button type="button" class="btn sm primary" data-device="done">完成</button>
  </div></div>
  <label class="infield deviceLabel"><span>设备名称</span>
   <input id="deviceName" type="text" value="${esc(d.name)}" placeholder="如 测力台 1" autocomplete="off" maxlength="100">
  </label>
  <div class="setBlock">
   <h3 id="deviceSitesLabel">使用这台设备的站点</h3>
   <p class="setHint" id="deviceRule" aria-live="polite">${esc(deviceRule(n,d))}</p>
   <div class="deviceSites" role="group" aria-labelledby="deviceSitesLabel">${options}</div>
  </div>
  ${d.original?'<div class="deviceRemoval"><button type="button" class="btn sm ghost danger" data-device="remove">移除设备</button></div>':''}
 </section>`
}
function deviceRule(n,d){
 if(d.ids.length&&!d.name.trim())return '填好设备名称后，会按选中的站点重新试算。';
 if(d.ids.length){
  const issue=resourceIssue({next:n,deviceDraft:d});
  if(issue)return issue
 }
 const selected=n.stations.filter(s=>d.ids.includes(s.id)&&s.enabled!==false);
 if(!selected.length&&d.ids.length)return '所选站点已停用，重新启用后才会占用设备。';
 if(selected.length===1){
  const s=selected[0];
  if(s.kind==='batch')return '仅此站使用，整批人员共用这台设备。';
  if(+s.cap>1)return `本站设有 ${s.cap} 个工位，使用这台设备时最多同时开放 1 个。`;
  return '仅此站使用。勾选其他站点后，各站将依次使用这台设备。'
 }
 if(selected.length>1)return `已选 ${selected.length} 个站点。各站依次使用，测试和复位期间其他站须等待。`;
 return '可选多个站点。测试和复位期间，这台设备只能供一个工位或一批人使用。'
}
function resourceIssue(e){
 const d=e?.deviceDraft;
 if(!d)return '';
 const name=d.name.trim();
 if(!name)return '请填写设备名称。';
 if(name.length>100)return '设备名称请控制在 100 字以内。';
 const all=e.next.stations;
 if(name!==d.original&&all.some(s=>deviceOf(s)===name))return '已有同名设备。请换一个名称，或返回列表编辑已有设备。';
 if(!d.ids.length)return d.original?'请至少选择一个站点，或移除这台设备。':'请选择使用这台设备的站点。';
 for(const id of d.ids){
  const site=all.find(s=>s.id===id);
  if(!site)return '站点已变更，请重新选择。';
  const held=deviceOf(site);
  if(held&&held!==d.original)return '该站已关联其他设备，请先解除原有关联。'
 }
 return ''
}
// Reassign by station ID, in one pass. No other device or disabled
// assignment is erased by a rename, duplicate name or cancelled edit.
function deviceChange(n,d,remove=false){
 const ids=new Set(d.ids),name=d.name.trim();
 return n.stations.map(s=>{
  if(!remove&&ids.has(s.id))return {...s,equipment:name};
  if(d.original&&deviceOf(s)===d.original){
   const copy={...s};delete copy.equipment;return copy
  }
  return s
 })
}
function resourcePreview(e){
 const n=e.next;
 if(!e.deviceDraft||resourceIssue(e))return n;
 return {...n,stations:deviceChange(n,e.deviceDraft)}
}
function deviceChanged(n,d){
 return d.name.trim()!==d.original||n.stations.some(s=>(d.original!==''&&deviceOf(s)===d.original)!==d.ids.includes(s.id))
}
function finishDevice(save,remove=false){
 const e=editing,d=e.deviceDraft,n=e.next;
 const changed=save&&(remove||deviceChanged(n,d));
 if(changed)n.stations=deviceChange(n,d,remove);
 delete e.deviceDraft;
 e.changed=d.previouslyChanged||changed;
 if(e.changed)savePending();else clearPending();
 drawEdit();
 const scroll=$('#setScroll');
 scroll.scrollTop=d.scroll||0;
 const current=!save?d.original:remove?'':d.name.trim();
 const index=devicesFor(n).findIndex(v=>v.name===current);
 const dest=index<0?'[data-device="add"]':`[data-device="edit"][data-index="${index}"]`;
 $(dest,root)?.focus({preventScroll:true})
}
// The parent may apply the settings or switch tabs directly. Only a valid
// device change may leave this view, and blank drafts never create a device.
function commitDevice(){
 const e=editing,d=e?.deviceDraft;
 if(!d)return true;
 if(!deviceChanged(e.next,d)){finishDevice(false);return true}
 const issue=resourceIssue(e);
 if(issue){wrong(issue);return false}
 finishDevice(true);return true
}
function deviceAction(action,index){
 const e=editing,n=e.next,d=e.deviceDraft;
 if(!d){
  if(action!=='edit'&&action!=='add')return;
  const issue=editorIssue();
  if(issue){wrong(issue);return}
  const item=action==='edit'?devicesFor(n)[index]:null;
  if(action==='edit'&&!item)return;
  const name=item?.name||'';
  e.deviceDraft={original:name,name,ids:item?.sites.map(i=>n.stations[i].id)||[],previouslyChanged:e.changed,scroll:$('#setScroll').scrollTop};
  drawEdit();
  $('#setScroll').scrollTop=0;
  $('#deviceName').focus({preventScroll:true});
  return
 }
 if(action==='discard')finishDevice(false);
 if(action==='done'){
  const issue=resourceIssue(e);
  if(issue){wrong(issue);return}
  commitDevice()
 }
 if(action==='remove'&&d.original){
  $('.deviceRemoval',root).innerHTML='<span>移除后，排程不再考虑这台设备的占用。</span><div class="deviceActions"><button type="button" class="btn sm ghost" data-device="keep">取消移除</button><button type="button" class="btn sm primary" data-device="confirm">确认移除</button></div>';
  $('[data-device="keep"]',root).focus()
 }
 if(action==='keep')$('.deviceRemoval',root).innerHTML='<button type="button" class="btn sm ghost danger" data-device="remove">移除设备</button>';
 if(action==='confirm'&&d.original)finishDevice(true,true)
}
root.addEventListener('click',event=>{
 const button=event.target.closest('[data-device]');
 if(!button||button.disabled||editing?.tab!=='resources')return;
 deviceAction(button.dataset.device,Number(button.dataset.index))
});
function recordDevice(event){
 const el=event.target,d=editing?.deviceDraft;
 if(!d||!el.closest('.deviceEditor'))return;
 event.stopImmediatePropagation();
 if(el.id==='deviceName'&&event.type==='input')d.name=el.value;
 else if(el.dataset.deviceSite!=null&&event.type==='change'){
  const site=editing.next.stations[+el.dataset.deviceSite];
  if(!site||el.disabled)return;
  d.ids=d.ids.filter(id=>id!==site.id);
  if(el.checked)d.ids.push(site.id)
 }else return;
 editing.changed=d.previouslyChanged||deviceChanged(editing.next,d);
 if(editing.changed)savePending();else clearPending();
 $('#deviceRule',root).textContent=deviceRule(editing.next,d);
 clearTimeout(previewTimer);
 if(editing.next.n*editing.next.stations.length>1400)previewTimer=setTimeout(previewEdit,150);
 else previewEdit()
}
root.addEventListener('input',recordDevice);
root.addEventListener('change',recordDevice);
root.addEventListener('keydown',event=>{
 if(event.key==='Enter'&&event.target.id==='deviceName'&&editing?.deviceDraft&&!event.isComposing){
  event.preventDefault();deviceAction('done')
 }
})
