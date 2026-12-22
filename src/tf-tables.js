/* TestFlow · 到场接待、逐项排程、站点运行 */
(() => {
  'use strict';
  const states = {
    arrivals:{page:0, size:25, station:'', person:'', order:'report'},
    details:{page:0, size:20, station:'', person:'', phase:'', order:'person',view:'person',resource:''}
  };
  let data, assignments=[], devices=[], hasStaff=false, hasRequirements=false, hasPhases=false;
  const {peopleRange,phaseTitle,phaseMode}=TestFlowExport;
  const phaseOf = i => phaseTitle(data.config,i);
  const staffLabel = e => hasStaff?peopleRange(e.staffIds):(pos(e.station).staff??1)+' 人';
  const staffHeading = () => hasStaff?'工作人员':'所需工作人员';
  const unitLabel = e => (pos(e.station).kind==='batch'?'批次 ':'工位 ')+e.unit;
  const isDuty = a => a.view==='staff'||a.view==='device';
  const phaseCell = e => `<span class="ft-ellipsis" title="${safe(phaseOf(e.phase))}">${safe(phaseOf(e.phase))}</span>`;
  function tabs(a){
    if(!hasStaff&&!devices.length)return '';
    const views=[['person','运动员'],...(hasStaff?[['staff','工作人员']]:[]),...(devices.length?[['device','共用设备']]:[])];
    const buttons=views.map(([key,text])=>`<button type="button" class="${a.view===key?'sel':''}" data-ft-action="view-${key}" aria-pressed="${a.view===key}">${text}</button>`).join('');
    return `<div class="seg ft-views" role="group" aria-label="排程视图" style="--views:${views.length};--selected:${views.findIndex(([k])=>k===a.view)}">${buttons}</div>`;
  }
  const id = name => document.getElementById(name);
  const safe = x => TF.esc(String(x));
  const number = n => String(n).padStart(3,'0');
  const label = n => number(n)+' 号';
  const duration = sec => TF.duration(Math.round(sec * 1000)/1000);
  const clock = sec => TF.clock(sec);
  const testAt = sec => clock(data.result.testStart+sec);
  const pct = st => (st.utilization * 100).toFixed(1)+'%';
  const pos = n => data.config.stations[n-1];
  const siteName = n => {
    const s=pos(n);
    return `<span class="ft-site"><span title="${safe(s.name)}">${safe(s.name)}</span></span>`;
  };
  const names = a => peopleRange(a);
  const option=(v,l,sel)=>`<option value="${safe(v)}"${String(sel)===String(v)?' selected':''}>${safe(l)}</option>`;
  const select=(field,title,options,sel,cls='')=>`<label class="ft-picker ${cls}"><select aria-label="${title}" data-ft-field="${field}">${options.map(([v,l])=>option(v,l,sel)).join('')}</select>${TF.icon('chevron',16)}</label>`;
  const action=(act,body,cls='',label='',disabled=false)=>`<button type="button" class="${cls}" data-ft-action="${act}"${label?' aria-label="'+safe(label)+'" title="'+safe(label)+'"':''}${disabled?' disabled':''}>${body}</button>`;
  const explanation=(key,title)=>action('info-'+key,TF.icon('info',17),'iconbtn ft-info','查看'+title+'说明');
  function reference(){
    return data.config.startMs===null ? '相对开场时间' : clock(0)===TF.clock(0,true) ? '' : TF.clock(0,true).split(' ')[0];
  }
  function pageBar(key, count){
    const a=states[key], arrival=key==='arrivals', sizes=arrival?[25,50,100]:[20,50,100];
    const first=count?a.page*a.size+1:0, last=Math.min((a.page+1)*a.size,count);
    const unit=arrival?'组':'条', title=arrival?'到场安排':'排程明细';
    return `<div class="ft-pager">${select('size',title+'每页数量',sizes.map(n=>[n,'每页 '+n+' '+unit]),a.size,'ft-small')}
      <span class="ft-tally" aria-live="polite">${count?first+'–'+last+' / '+count:'0 '+unit}</span>
      <div class="ft-adj">${action('prev',TF.icon('left',16),'btn sm','上一页'+title,!a.page)}${action('next',TF.icon('right',16),'btn sm','下一页'+title,last>=count)}</div></div>`;
  }
  function tools(key,count){
    const a=states[key],arrival=key==='arrivals';
    const c=data.config;
    const stations=c.stations.map((s,i)=>[i+1,String(s.slot).padStart(2,'0')+' '+s.name,s.phase])
      .filter(([, ,phase])=>!a.phase||phase===+a.phase);
    const stationOptions=arrival?stations.filter(([i])=>data.result.arrivalPlan.some(b=>b.station===i)):stations;
    const byPhase=hasPhases&&!arrival?select('phase','筛选阶段',[['','全部阶段'],...c.phases.map((p,i)=>[i+1,phaseOf(i+1)])],a.phase):'';
    const picker=stationOptions.length<2&&!a.station?'':select('station',arrival?'筛选起始站点':'筛选站点',[['',arrival?'全部起始站点':'全部站点'],...stationOptions],a.station,'ft-pick-site');
    const order=arrival||isDuty(a)?'':select('order','明细排序',[['person','按人员编号'],['begin','按开测时间'],['wait','按等待时长']],a.order);
    const search=`<label class="ft-search">${TF.icon('search',17)}<input data-ft-field="person" aria-label="筛选人员编号" type="search" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="人员编号" value="${safe(a.person)}"></label>`;
    const dutyPicker=a.view==='staff'?select('resource','筛选工作人员',[['','全部工作人员'],...Array.from({length:c.staffCount},(_,i)=>[i+1,'工作人员 '+number(i+1)])],a.resource):
      a.view==='device'?select('resource','筛选共用设备',[['','全部设备'],...devices.map(n=>[n,n])],a.resource):'';
    const expand=isDuty(a)?'':action('columns',(a.full?'精简列':'全部列'),'btn sm ghost ft-column-toggle');
    return `<div class="ft-tools"><div class="ft-filters">${dutyPicker||search}${byPhase}${picker}${order}${expand}</div>${pageBar(key,count)}</div>`;
  }
  function table(columns,content,cls,label){
    return `<div class="ft-overflow" tabindex="0" role="region" aria-label="${label}"><table class="ft-data ${cls}"><thead><tr>${columns.map(([head,c])=>`<th scope="col" class="${c||''}">${head}</th>`).join('')}</tr></thead>
      <tbody>${content||`<tr><td colspan="${columns.length}" class="ft-none">没有符合条件的记录 ${action('reset','清除筛选','btn sm')}</td></tr>`}</tbody></table></div>`;
  }
  function renderPage(key,keep){
    const root=id(key+'-page');if(!root)return;
    const old=root.querySelector('.ft-overflow'),scroll=old?[old.scrollLeft,old.scrollTop]:[0,0];
    const {config:c,result:r}=data,a=states[key],arrive=key==='arrivals';
    if((arrive&&new Set(r.arrivalPlan.map(b=>b.station)).size===1)||+a.station>c.stations.length || (arrive && a.station && !r.arrivalPlan.some(b=>b.station===+a.station)))a.station='';
    if(a.view==='staff'&&!hasStaff||a.view==='device'&&!devices.length){a.view='person';a.resource=''}
    if(a.view==='staff'&&+a.resource>c.staffCount||a.view==='device'&&!devices.includes(a.resource))a.resource='';
    if(a.phase&&(!hasPhases||+a.phase>c.phases.length))a.phase='';
    if(a.station&&a.phase&&pos(+a.station)?.phase!==+a.phase)a.station='';
    const duty=isDuty(a);
    const rows=(arrive?r.arrivalPlan:duty?assignments:r.records).filter(row=>{
      if(a.station&&row.station!==+a.station||a.phase&&row.phase!==+a.phase)return false;
      if(a.view==='staff')return row.staffIds.length&&(!a.resource||row.staffIds.includes(+a.resource));
      if(a.view==='device')return row.equipment&&(!a.resource||row.equipment===a.resource);
      return !a.person||(arrive?row.people.includes(+a.person):row.person===+a.person);
    });
    if(!duty){
      if(a.order==='report')rows.sort((x,y)=>x.report-y.report||x.batch-y.batch);
      if(a.order==='begin')rows.sort((x,y)=>x.begin-y.begin||x.person-y.person);
      if(a.order==='wait')rows.sort((x,y)=>y.wait-x.wait||x.begin-y.begin||x.person-y.person);
    }
    a.page=Math.max(0,Math.min(a.page,Math.ceil(rows.length/a.size)-1));
    const subset=rows.slice(a.page*a.size,(a.page+1)*a.size);
    const header=arrive?'到场安排':'排程明细';
    const singleSite=arrive&&!a.full&&new Set(r.arrivalPlan.map(b=>b.station)).size===1;
    const subtitle=duty?(a.resource?(a.view==='staff'?'工作人员 '+number(a.resource)+' 号':'所选设备'):(a.view==='staff'?c.staffCount+' 名工作人员':devices.length+' 台共用设备'))+' · '+rows.length+' 次作业':arrive?`${c.n} 人 · ${r.arrivalWaveCount} 个到场波次${r.arrivalPlan.length===r.arrivalWaveCount?'':' · '+r.arrivalPlan.length+' 个接待组'}`:`${c.n} 人 · ${c.stations.length} 个站点 · ${r.records.length.toLocaleString('zh-CN')} 条记录`;
    const ref=reference();
    const settings=arrive?action('settings','到场设置','btn ft-adjust'):tabs(a);
    const mode=arrive?(c.arrivalMode==='all'?'集中到场':'自动分批'+(c.arrivalBatchSize?' · 每批最多 '+c.arrivalBatchSize+' 人':'')+(c.arrivalLead?' · 提前 '+duration(c.arrivalLead)+' 到场':'')):duty?usageLabel(rows,a.resource):hasPhases?c.phases.length+' 个阶段':phaseMode(c.phases?.[0]||c);
    root.innerHTML=`<div class="ft-page" data-ft-page="${key}">
      <div class="ft-page-head"><div><h2>${header}${explanation(key,header)}</h2><p class="schedule-caption">${subtitle}</p></div>${settings}</div>
      <section class="card ft-card"><div class="ft-status"><span>${mode}${singleSite?' · 首站为'+safe(pos(r.arrivalPlan[0].station).name):''}</span><span>${ref}</span></div>${tools(key,rows.length)}
        ${arrive?arrivalTable(subset,a.full):duty?dutyTable(subset,a.view):detailTable(subset,a.full,a.order)}
      </section></div>`;
    const box=root.querySelector('.ft-overflow');
    if(keep){box.scrollLeft=scroll[0];if(keep==='position')box.scrollTop=scroll[1];}
  }
  function arrivalTable(rows,full){
    const all=data.result.arrivalPlan,grouped=all.some(b=>b.group);
    const batches=full||all.some(b=>b.wave!==b.batch),showSite=full||all.some(b=>b.station!==all[0].station);
    const ready=full||all.some(b=>b.ready!==b.firstBegin||b.lastBegin!==b.firstBegin);
    const cols=[['建议到场'],['波次'],...(batches?[['接待组']]:[]),...(grouped?[[hasPhases?'首阶段小组':'轮转组']]:[]),['人员编号'],['人数'],...(showSite?[['起始站点']]:[]),...(ready?[['首站就位']]:[]),['首站开测']];
    const body=rows.map(b=>`<tr data-ft-row="arrive-${b.batch}">
      <td>${action('arrive-'+b.batch,clock(b.report),'ft-link','查看第 '+b.wave+' 波接待组 '+b.batch+' 的人员')}</td>
      <td>第 ${b.wave} 波</td>${batches?`<td>${b.batch}</td>`:''}${grouped?`<td>${b.group}</td>`:''}
      <td>${names(b.people)}</td><td>${b.count}</td>${showSite?`<td>${siteName(b.station)}</td>`:''}${ready?`<td>${clock(b.ready)}</td>`:''}
      <td>${clock(b.firstBegin)}${b.lastBegin===b.firstBegin?'':` – ${clock(b.lastBegin)}`}</td>
    </tr>`).join('');
    return table(cols,body,'arrival-table','接待组到场时间');
  }
  function detailTable(rows,full,order){
    const grouped=data.result.records.some(e=>e.group),rest=data.result.effectiveBreaks.length>0;
    const cols=[['人员'],...(hasPhases?[['阶段']]:[]),...(grouped?[['轮转组']]:[]),...(full?[['次序']]:[]),['测试站点'],['工位或批次'],...(full?[['最早可测']]:[]),['计划开测'],['测试结束'],['本站等待'],...(rest?[['期间休息']]:[]),...(hasStaff||hasRequirements?[[staffHeading()]]:[]),...(devices.length?[['共用设备']]:[])];
    const compact=!full&&order==='person';
    let stripe=0;
    const body=rows.map((e,i)=>{
      const lead=!compact||rows[i-1]?.person!==e.person;
      if(lead&&compact)stripe++;
      let span=1;
      if(lead&&compact)while(rows[i+span]?.person===e.person)span++;
      return `<tr data-ft-row="person-${e.person}" class="${stripe%2===0&&compact?'ft-stripe':''}">
      ${lead?`<td class="ft-id" rowspan="${span}">${action('person-'+e.person,label(e.person),'ft-link','查看 '+label(e.person)+' 的个人排程')}</td>`:''}
      ${hasPhases?`<td>${phaseCell(e)}</td>`:''}${grouped&&hasPhases?`<td>${e.group||'—'}</td>`:lead&&grouped?`<td rowspan="${span}">${e.group}</td>`:''}${full?`<td>第 ${e.visit} 项</td>`:''}
      <td>${siteName(e.station)}</td><td>${pos(e.station).kind==='batch'?'批次':'工位'} ${e.unit}</td>
      ${full?`<td>${testAt(e.ready)}</td>`:''}<td class="ft-bold">${testAt(e.begin)}</td><td>${testAt(e.end)}</td>
      <td class="${e.wait?'':'ft-dim'}">${duration(e.wait)}</td>${rest?`<td>${duration(e.breakWait)}</td>`:''}
      ${hasStaff||hasRequirements?`<td>${staffLabel(e)}</td>`:''}${devices.length?`<td><span class="ft-ellipsis" title="${safe(pos(e.station).equipment||'')}">${safe(pos(e.station).equipment||'—')}</span></td>`:''}
    </tr>`
    }).join('');
    return table(cols,body,'ft-details','人员测试排程');
  }
  function usageLabel(rows,selected){
    if(!rows.length)return '无匹配作业';
    const until=rows.reduce((m,e)=>Math.max(m,e.clear),0);
    const total=rows.reduce((m,e)=>m+e.clear-e.begin,0);
    return (selected?'合计占用 '+duration(total)+' · ':'')+'末次复位完成 '+testAt(until)+(until+data.result.testStart>data.result.actual+.0005?'（晚于收尾）':'');
  }
  function dutyTable(rows,view){
    const byStaff=view==='staff',showOther=byStaff?devices.length>0:hasStaff||hasRequirements;
    const heads=[[byStaff?'工作人员':'共用设备'],['计划开测'],['测试结束'],['复位完成'],['测试站点'],['工位或批次'],['运动员'],...(hasPhases?[['阶段']]:[]),...(showOther?[[byStaff?'共用设备':staffHeading()]]:[])];
    const body=rows.map(e=>{
      const device=`<span class="ft-ellipsis" title="${safe(e.equipment)}">${safe(e.equipment||'—')}</span>`;
      const staff=staffLabel(e);
      const people=e.people.length===1?action('person-'+e.people[0],label(e.people[0]),'ft-link'):action('batch-'+e.idx,names(e.people),'ft-link ft-duty-list','查看第 '+e.unit+' 批的 '+e.people.length+' 名运动员');
      return `<tr><td class="ft-assigned">${byStaff?staff:device}</td><td class="ft-bold">${testAt(e.begin)}</td><td>${testAt(e.end)}</td>
        <td>${testAt(e.clear)}</td><td>${siteName(e.station)}</td><td>${unitLabel(e)}</td><td>${people}</td>
        ${hasPhases?`<td>${phaseCell(e)}</td>`:''}${showOther?`<td>${byStaff?device:staff}</td>`:''}</tr>`;
    }).join('');
    return table(heads,body,'ft-duty',byStaff?'工作人员安排':'共用设备安排');
  }
  function dutyBatch(idx){
    const e=assignments[idx];
    if(!e)return;
    TF.modal('第 '+e.unit+' 批 · '+pos(e.station).name,
      keyValues([['测试时段',testAt(e.begin)+' – '+testAt(e.end)],['复位完成',testAt(e.clear)],
        ...(hasPhases?[['阶段',safe(phaseOf(e.phase))]]:[]),...(e.group?[['轮转组','第 '+e.group+' 组']]:[]),
        ...(hasStaff||hasRequirements?[[staffHeading(),staffLabel(e)]]:[]),...(e.equipment?[['共用设备',safe(e.equipment)]]:[])])+
      '<div class="ft-batch">'+e.people.map(p=>action('person-'+p,label(p),'btn sm')).join('')+'</div>');
  }
  function operations(){
    const root=id('operations');if(!root)return;
    const cols=[['测试站点'],['设置容量','ft-op-extra'],['首次开测','ft-op-time'],['最后结束','ft-op-time'],['工作时长'],['工位使用率'],['平均等待'],['最长等待','ft-op-extra'],['峰值等待']];
    const body=data.result.stationStats.map(st=>`<tr data-ft-row="site-${st.station}" data-operation-station="${st.station}">
      <td>${action('site-'+st.station,siteName(st.station),'ft-link ft-site-link','查看'+st.name+'运行详情')}</td>
      <td class="ft-op-extra">${st.capacity} 人</td><td class="ft-op-time">${testAt(st.first)}</td><td class="ft-op-time">${testAt(st.last)}</td>
      <td>${duration(st.workDuration)}</td><td><div class="ft-meter"><span>${pct(st)}</span><i><b style="width:${pct(st)};background:var(--meter)"></b></i></div></td>
      <td>${duration(st.meanWait)}</td><td class="ft-op-extra">${duration(st.maxWait)}</td><td>${st.peakQueue} 人</td>
    </tr>`).join('');
    root.innerHTML=`<section class="card ft-card ft-operations"><div class="ft-op-head"><h3>站点运行${explanation('operation','站点运行')}</h3>${action('expand','查看更多列','btn sm ft-expand')}</div>
      ${table(cols,body,'operations-table','站点运行与排队情况')}</section>`;
    if(wide)toggleColumns(root,true);
  }


  function keyValues(entries){
    return `<dl class="ft-facts">${entries.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  }
  function openBatch(n){
    const b=data.result.arrivalPlan.find(group=>group.batch===n);
    if(!b)return;
    const list=data.result.records.filter(e=>e.visit===1&&e.station===b.station&&b.people.includes(e.person));
    const people=list.map(e=>`<tr data-ft-row="person-${e.person}"><td>${action('person-'+e.person,label(e.person),'ft-link','查看 '+label(e.person)+' 的个人排程')}</td>
      <td>${testAt(e.begin)}</td><td>${duration(e.wait)}</td></tr>`).join('');
    TF.modal('第 '+b.wave+' 波 · 接待组 '+b.batch,
      keyValues([['建议到场',clock(b.report)],['首站就位',clock(b.ready)],['起始站点',siteName(b.station)],
        ...(b.group?[['轮转组','第 '+b.group+' 组']]:[]),['到场人数',b.people.length+' 人']])+
      table([['人员'],['首站开测'],['首站等待']],people,'ft-roster','接待组人员'));
  }
  function openSite(n){
    const s=pos(n),t=data.result.stationStats[n-1];if(!s||!t)return;
    TF.modal('站点运行',`<div class="ft-modal-site">${siteName(n)}</div>`+
      keyValues([...(hasPhases?[['阶段',safe(phaseOf(s.phase))],['组织方式',safe(phaseMode(data.config.phases[s.phase-1]))]]:[]),
        ...(hasStaff||s.staff!=null&&s.staff!==1?[[s.kind==='batch'?'每批所需工作人员':'每工位所需工作人员',(s.staff??1)+' 人']]:[]),
        ...(s.equipment?[['共用设备',safe(s.equipment)]]:[]),
        ...(hasStaff||s.equipment?[['末次复位完成',testAt(t.last+(s.z||0))]]:[]),
        ['测试方式',s.kind==='batch'?'整批测试':'独立工位'],['同时测试峰值 / 设置容量',t.peakTesting+' / '+t.capacity+' 人'],
        ['开测至结束',testAt(t.first)+' – '+testAt(t.last)],['工作时长',duration(t.workDuration)],
        ['工位使用率',pct(t)],['人均本站等待',duration(t.meanWait)],['最长本站等待',duration(t.maxWait)],['峰值等待人数',t.peakQueue+' 人']])+
      `<div class="ft-tail">${action('edit-'+s.inputIndex,'编辑站点','btn')}</div>`);
  }
  function explain(type){
    const docs={
      arrivals:['到场安排',[
        ['接待组与波次','同一时刻到场的人员计作一波。按起始站点和轮转分组分别接待，同一波可包含多个接待组。'],
        ['到场与就位','自动分批默认按首站实际同时开测人数分组。建议到场时间为首站就位时间减去提前准备时长。集中到场时，全员在开场时到场。'],
        ['首站开测','同组人员分次开测时，表中显示最早到最晚的开测时间。点到场时间查看每个人的安排。']]],
      details:['排程明细',[
        ['最早可测','首站按就位时间计算。后续站点按上一站结束时刻加上最低离站间隔计算。'],
        ['本站等待','从达到最早可测时间到计划开测之间，扣除重叠的整体休息。等待包含排队、凑批和统一换站。'],
        ['人员排程','点人员编号查看个人全程。筛选只影响当前视图，导出仍包括所有人员。']]],
      operation:['站点运行',[
        ['工作时长','从本站第一人开测到最后一人测完，包含期间的复位、空闲和整体休息，不含末次复位。'],
        ['设置容量','独立工位按工位数计算，整批测试按每批人数计算。人手不足或共用设备时，实际同时测试人数可能更少。'],
        ['工位使用率','所有人在本站的测试时长之和，除以设置容量与工作时长的乘积。'],
        ['平均等待与峰值','本站平均等待按在此站参加测试的人数计算。峰值等待人数为同一时刻在本站等待的人数，各站峰值不能相加。']]]};
    const entry=docs[type];if(!entry)return;
    const lines=entry[1].slice();
    if(type==='details'&&hasPhases)lines.push(['阶段与轮转组','每个阶段按本阶段设置分组。不同阶段的同一组号可能对应不同人员。']);
    if(type==='details'&&(hasStaff||devices.length))lines.push(['作业与复位','整批测试按一次作业统计。工作人员和共用设备从开测到复位完成均被占用，末次复位可能晚于收尾。']);
    if(data.config.startMs===null)lines.push(['相对开场时间','00:00:00 代表开场，负数表示需要提前到场。设置开场日期与时间后显示实际钟点。']);
    TF.modal(entry[0],`<div class="ft-notes">${lines.map(([q,a])=>`<h4>${q}</h4><p>${a}</p>`).join('')}</div>`);
  }
  let wide=false;
  function toggleColumns(root,next){
    wide=next;
    const card=root.querySelector('.ft-operations'),button=card.querySelector('.ft-expand');
    card.classList.toggle('ft-expanded',wide);button.setAttribute('aria-expanded',String(wide));button.textContent=wide?'精简列':'查看更多列';
  }
  function filter(target){
    const page=target.closest('[data-ft-page]')?.dataset.ftPage;
    if(!page||!data)return;
    const a=states[page],field=target.dataset.ftField;
    let cursor=target.selectionStart;
    if(field==='phase')a.station='';
    a[field]=field==='size'?Number(target.value):target.value.trim();
    a.page=0;
    renderPage(page);
    const fresh=id(page+'-page').querySelector('[data-ft-field="'+field+'"]');
    fresh?.focus({preventScroll:true});
    if(field==='person'&&cursor!==null)fresh.setSelectionRange(cursor,cursor);
  }
  document.addEventListener('input',e=>{
    if(!e.isComposing&&e.target.dataset.ftField==='person')filter(e.target);
  });
  document.addEventListener('change',e=>{
    if(e.target.matches('select[data-ft-field]'))filter(e.target);
  });
  document.addEventListener('click', e=>{
    const target=e.target.closest('[data-ft-action],[data-ft-row]');
    if(!target||!data)return;
    if(!target.dataset.ftAction&&!window.getSelection()?.isCollapsed)return;
    const [action,idx]=(target.dataset.ftAction||target.dataset.ftRow).split('-');
    if(action==='info')return explain(idx);
    if(action==='edit')return TF.station(+idx);
    if(action==='site')return openSite(+idx);
    if(action==='batch')return dutyBatch(+idx);
    if(action==='view'){
      const a=states.details;
      if(a.view!==idx){
        Object.assign(a,{view:idx,page:0,resource:'',person:'',station:'',phase:''});
        renderPage('details');
        id('details-page').querySelector('[data-ft-action="view-'+idx+'"]')?.focus({preventScroll:true});
      }
      return;
    }
    if(action==='person')return TF.person(+idx);
    if(action==='arrive')return openBatch(+idx);
    if(action==='settings')return TF.editArrival();
    if(action==='expand')return toggleColumns(id('operations'),!wide);
    const page=target.closest('[data-ft-page]')?.dataset.ftPage;
    if(!page)return;
    const a=states[page];
    if(action==='columns'){
      a.full=!a.full;renderPage(page,'position');
      id(page+'-page').querySelector('.ft-column-toggle')?.focus({preventScroll:true});return
    }
    if(action==='reset')Object.assign(a,{page:0,station:'',person:'',resource:'',phase:''});
    else if(action==='prev'||action==='next')a.page+=action==='next'?1:-1;
    else return;
    renderPage(page,'horizontal');
    const fresh=id(page+'-page').querySelector('[data-ft-action="'+action+'"]:not(:disabled)') ||
        id(page+'-page').querySelector('.ft-adj button:not(:disabled)') ||
        id(page+'-page').querySelector('[data-ft-field="person"]');
    fresh?.focus({preventScroll:true});
  });
  window.TFTables={
    render(checked){
      if(!checked?.result)return;
      if(data&&data.config.stations.map(t=>t.name).join('\u0000')!==checked.config.stations.map(t=>t.name).join('\u0000')){
        Object.values(states).forEach(a=>Object.assign(a,{station:'',page:0}));
      }
      if(data&&data.config.n!==checked.config.n){
        Object.values(states).forEach(a=>Object.assign(a,{person:'',page:0}));
      }
      data=checked;
      const c=checked.config;
      hasPhases=c.phases?.length>1;
      hasStaff=!!c.staffCount;
      hasRequirements=!hasStaff&&c.stations.some(s=>s.staff!=null&&s.staff!==1);
      devices=[...new Set(c.stations.map(s=>s.equipment).filter(Boolean))];
      assignments=(hasStaff||devices.length)?TestFlowExport.assignments(c,checked.result):[];
      assignments.forEach((e,idx)=>e.idx=idx);
      renderPage('arrivals','position');renderPage('details','position');operations();
    },
    reset(){
      Object.values(states).forEach(a=>Object.assign(a,{station:'',person:'',phase:'',resource:'',page:0}));
      states.details.view='person';
    }
  };
})();
