/* TestFlow · 到场接待、逐项排程、站点运行 */
(() => {
  'use strict';
  const states = {
    arrivals:{page:0, size:25, station:'', person:'', order:'report'},
    details:{page:0, size:20, station:'', person:'', order:'person'}
  };
  let data;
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
  const names = a => a.length===1 ? label(a[0]) : `${number(a[0])}–${number(a.at(-1))} 号`;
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
    const stations=data.config.stations.map((s,i)=>[i+1,String(s.slot).padStart(2,'0')+' '+s.name]);
    const stationOptions=arrival?stations.filter(([i])=>data.result.arrivalPlan.some(b=>b.station===i)):stations;
    const picker=stationOptions.length<2?'':select('station',arrival?'筛选起始站点':'筛选站点',[['',arrival?'全部起始站点':'全部站点'],...stationOptions],a.station,'ft-pick-site');
    const order=arrival?'':select('order','明细排序',[['person','按人员编号'],['begin','按开测时间'],['wait','按等待时长']],a.order);
    const search=`<label class="ft-search">${TF.icon('search',17)}<input data-ft-field="person" aria-label="筛选人员编号" type="search" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="人员编号" value="${safe(a.person)}"></label>`;
    const expand=action('columns',(a.full?'精简列':'全部列'),'btn sm ghost ft-column-toggle');
    return `<div class="ft-tools"><div class="ft-filters">${search}${picker}${order}${expand}</div>${pageBar(key,count)}</div>`;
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
    let rows=(arrive?r.arrivalPlan:r.records).filter(row=>
      (!a.station||row.station===+a.station)&&(!a.person||(arrive?row.people.includes(+a.person):row.person===+a.person)));
    if(a.order==='report')rows.sort((x,y)=>x.report-y.report||x.batch-y.batch);
    if(a.order==='begin')rows.sort((x,y)=>x.begin-y.begin||x.person-y.person);
    if(a.order==='wait')rows.sort((x,y)=>y.wait-x.wait||x.begin-y.begin||x.person-y.person);
    a.page=Math.max(0,Math.min(a.page,Math.ceil(rows.length/a.size)-1));
    const subset=rows.slice(a.page*a.size,(a.page+1)*a.size);
    const header=arrive?'到场安排':'排程明细';
    const singleSite=arrive&&!a.full&&new Set(r.arrivalPlan.map(b=>b.station)).size===1;
    const subtitle=arrive?`${c.n} 人 · ${r.arrivalWaveCount} 个到场波次${r.arrivalPlan.length===r.arrivalWaveCount?'':' · '+r.arrivalPlan.length+' 个接待组'}`:`${c.n} 人 · ${c.stations.length} 个站点 · ${r.records.length.toLocaleString('zh-CN')} 条记录`;
    const ref=reference();
    const settings=arrive?action('settings','到场设置','btn ft-adjust'):'';
    const mode=arrive?(c.arrivalMode==='all'?'集中到场':'自动分批'+(c.arrivalBatchSize?' · 每批最多 '+c.arrivalBatchSize+' 人':'')+(c.arrivalLead?' · 提前 '+duration(c.arrivalLead)+' 到场':'')):c.mode;
    root.innerHTML=`<div class="ft-page" data-ft-page="${key}">
      <div class="ft-page-head"><div><h2>${header}${explanation(key,header)}</h2><p class="schedule-caption">${subtitle}</p></div>${settings}</div>
      <section class="card ft-card"><div class="ft-status"><span>${mode}${singleSite?' · 首站为'+safe(pos(r.arrivalPlan[0].station).name):''}</span><span>${ref}</span></div>${tools(key,rows.length)}
        ${arrive?arrivalTable(subset,a.full):detailTable(subset,a.full,a.order)}
      </section></div>`;
    const box=root.querySelector('.ft-overflow');
    if(keep){box.scrollLeft=scroll[0];if(keep==='position')box.scrollTop=scroll[1];}
  }
  function arrivalTable(rows,full){
    const grouped=!!data.config.groups,all=data.result.arrivalPlan;
    const batches=full||all.some(b=>b.wave!==b.batch),showSite=full||all.some(b=>b.station!==all[0].station);
    const ready=full||all.some(b=>b.ready!==b.firstBegin||b.lastBegin!==b.firstBegin);
    const cols=[['建议到场'],['波次'],...(batches?[['接待组']]:[]),...(grouped?[['轮转组']]:[]),['人员编号'],['人数'],...(showSite?[['起始站点']]:[]),...(ready?[['首站就位']]:[]),['首站开测']];
    const body=rows.map(b=>`<tr data-ft-row="arrive-${b.batch}">
      <td>${action('arrive-'+b.batch,clock(b.report),'ft-link','查看第 '+b.wave+' 波接待组 '+b.batch+' 的人员')}</td>
      <td>第 ${b.wave} 波</td>${batches?`<td>${b.batch}</td>`:''}${grouped?`<td>${b.group}</td>`:''}
      <td>${names(b.people)}</td><td>${b.count}</td>${showSite?`<td>${siteName(b.station)}</td>`:''}${ready?`<td>${clock(b.ready)}</td>`:''}
      <td>${clock(b.firstBegin)}${b.lastBegin===b.firstBegin?'':` – ${clock(b.lastBegin)}`}</td>
    </tr>`).join('');
    return table(cols,body,'arrival-table','接待组到场时间');
  }
  function detailTable(rows,full,order){
    const grouped=!!data.config.groups,rest=data.result.effectiveBreaks.length>0;
    const cols=[['人员'],...(grouped?[['轮转组']]:[]),...(full?[['次序']]:[]),['测试站点'],['工位或批次'],...(full?[['最早可测']]:[]),['计划开测'],['测试结束'],['本站等待'],...(rest?[['期间休息']]:[])];
    const compact=!full&&order==='person';
    let stripe=0;
    const body=rows.map((e,i)=>{
      const lead=!compact||rows[i-1]?.person!==e.person;
      if(lead&&compact)stripe++;
      let span=1;
      if(lead&&compact)while(rows[i+span]?.person===e.person)span++;
      return `<tr data-ft-row="person-${e.person}" class="${stripe%2===0&&compact?'ft-stripe':''}">
      ${lead?`<td class="ft-id" rowspan="${span}">${action('person-'+e.person,label(e.person),'ft-link','查看 '+label(e.person)+' 的个人排程')}</td>`:''}
      ${lead&&grouped?`<td rowspan="${span}">${e.group}</td>`:''}${full?`<td>第 ${e.visit} 项</td>`:''}
      <td>${siteName(e.station)}</td><td>${pos(e.station).kind==='batch'?'批次':'工位'} ${e.unit}</td>
      ${full?`<td>${testAt(e.ready)}</td>`:''}<td class="ft-bold">${testAt(e.begin)}</td><td>${testAt(e.end)}</td>
      <td class="${e.wait?'':'ft-dim'}">${duration(e.wait)}</td>${rest?`<td>${duration(e.breakWait)}</td>`:''}
    </tr>`
    }).join('');
    return table(cols,body,'ft-details','人员测试排程');
  }
  function operations(){
    const root=id('operations');if(!root)return;
    const cols=[['测试站点'],['容量','ft-op-extra'],['首次开测','ft-op-time'],['最后结束','ft-op-time'],['工作时长'],['工位使用率'],['平均等待'],['最长等待','ft-op-extra'],['峰值等待']];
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
      keyValues([['测试方式',s.kind==='batch'?'整批测试':'独立工位'],['同时测试峰值 / 上限',t.peakTesting+' / '+t.capacity+' 人'],
        ['开测至结束',testAt(t.first)+' – '+testAt(t.last)],['工作时长',duration(t.workDuration)],
        ['工位使用率',pct(t)],['人均本站等待',duration(t.meanWait)],['最长本站等待',duration(t.maxWait)],['峰值等待人数',t.peakQueue+' 人']])+
      `<div class="ft-tail">${action('edit-'+s.inputIndex,'编辑站点','btn')}</div>`);
  }
  function explain(type){
    const docs={
      arrivals:['到场安排',[
        ['接待组与波次','同一时刻到场的人员计作一波。按起始站点和轮转分组分别接待，同一波可包含多个接待组。'],
        ['到场与就位','自动分批时，用首站就位时间减去提前准备时长，得到建议到场时间。集中到场时，所有人在开场时到场，完成开场准备后一起就位。'],
        ['首站开测','同组人员分次开测时，表中显示最早到最晚的开测时间。点到场时间查看每个人的安排。']]],
      details:['排程明细',[
        ['最早可测','首站按就位时间计算。后续站点按上一站结束时刻加上最低离站间隔计算。'],
        ['本站等待','从达到最早可测时间到计划开测之间，扣除重叠的整体休息。等待包含排队、凑批和统一换站。'],
        ['人员排程','点人员编号查看个人全程。筛选只影响当前视图，导出仍包括所有人员。']]],
      operation:['站点运行',[
        ['工作时长','从本站第一人开测到最后一人结束，包括复位、空闲和整体休息。'],
        ['工位使用率','本站所有人的实际测试时长之和，除以人数上限与工作时长的乘积。整批测试按每批人数上限计算。'],
        ['平均等待与峰值','本站平均等待按在此站参加测试的人数计算。峰值等待人数为同一时刻在本站等待的人数，各站峰值不能相加。']]]};
    const entry=docs[type];if(!entry)return;
    const lines=entry[1].slice();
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
    a[field]=field==='size'?Number(target.value):target.value.trim();
    a.page=0;
    renderPage(page);
    const fresh=id(page+'-page').querySelector('[data-ft-field="'+field+'"]');
    fresh.focus({preventScroll:true});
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
    if(action==='reset')Object.assign(a,{page:0,station:'',person:''});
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
      renderPage('arrivals','position');renderPage('details','position');operations();
    },
    reset(){
      Object.values(states).forEach(a=>Object.assign(a,{station:'',person:'',page:0}));
    }
  };
})();
