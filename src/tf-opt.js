
/* TestFlow — analysis is read-only until a verified candidate is confirmed. */
(function(){
  'use strict';
  const O=TestFlowOptimizer, A=TestFlowAutoAdvice;
  const localScope=document.querySelector('#bundled-plan')?.dataset?.scope||'';
  const prefs='testflow-studio-optimizer-v2'+localScope, hiddenKey='testflow-studio-advice-v1'+localScope;
  const $=q=>document.querySelector(q), esc=v=>TF.esc(String(v)), icon=(n,s)=>TF.icon(n,s||17);
  const labels={actual:'开场至收尾',meanWait:'人均累计等待',peak:'峰值等待人数',arrivals:'到场波次',peakOnsite:'峰值在场人数',maxWait:'最长单站等待',maxPersonWait:'最长个人累计等待',p90Wait:'个人等待 P90',meanOnsite:'人均在场时间',coverageDuration:'场地覆盖时长'};
  const goals={time:'缩短总时长',wait:'减少人均等待',peak:'减少峰值等待人数'};
  const format=(k,v)=>k==='peak'||k==='peakOnsite'?v+' 人':k==='arrivals'?v+' 波':TF.duration(Math.round(v*1000)/1000);
  const siteLabel=s=>s.kind==='batch'?'每批人数':'工位数';
  const limitNames=keys=>keys.map(k=>labels[O.limits[k]]).join('、');
  const capMap=o=>new Map(o.capacityRanges.map(s=>[s.inputIndex,s.max]));
  const choices=(items,v)=>Object.entries(items).map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${n}</option>`).join('');
  const btn=(a,label,cls='',attr='')=>`<button type="button" class="btn ${cls}" data-of="${a}" ${attr}>${label}</button>`;
  const storage={read(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}},write(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
  let raw=null, calc=null, signature='', inputKey='', opts=O.options(), resource='unconfirmed', dismissed=storage.read(hiddenKey), profileError='';
  let report=null, state={status:'idle'}, picked=null, manual=null, trialBase=null, targets={}, hand=false, trialError='', undo=null;
  let scenario=null, stressPercent='10', policy='replan', stressError='', pending=null, task=null, activeErrors={}, shown=30;
  const copy=v=>structuredClone(v);
  const currentMetrics=()=>O.metrics(calc.result), key=()=>JSON.stringify([inputKey,opts,resource]);
  const visibleRow=()=>hand?manual:report?.rows.find(r=>r.id===picked)||report?.recommendation||report?.best||report?.rows[0];
  const blocked=()=>!calc?.result||resource==='shared'||profileError;
  // Solver rows use inputIndex for speed. User-defined limits belong to a station
  // and travel with its id when the route, head count or opening time changes.
  let memory=new Map();
  const setRangeDefaults=()=>{opts.capacityRanges=O.remapRanges(raw,calc.config.stations,memory)};
  const context=()=>({version:1,options:copy(opts),resource});
  function save(){
    const caps=capMap(opts),next=new Map();
    for(const [index,s] of raw.stations.entries()){
      if(!s?.id)continue;
      const prev=memory.get(s.id),max=caps.get(index)??(prev?.kind===s.kind?prev.max:null);
      if(Number.isInteger(max))next.set(s.id,{max,kind:s.kind})
    }
    memory=next;
    storage.write(prefs,{...context(),version:2,signature,capacityById:[...memory]});
    if(typeof window!=='undefined')window.TF?.refreshSave?.();
  }
  try{
    const saved=storage.read(prefs)||(!localScope&&storage.read('testflow-optimizer-preferences-v2'));
    if(saved?.version===2){
      if(saved.resource==='shared')resource='shared';
      opts=O.options(saved.options);signature=saved.signature||'';
      if(saved.resource==='independent')resource='independent';
      if(Array.isArray(saved.capacityById))memory=new Map(saved.capacityById);
    }else{
      const older=!localScope&&storage.read('testflow-optimizer-preferences-v1');
      if(older?.version===1)opts=O.options(older.options)
    }
  }catch{}
  function stopTask(){if(task){const t=task;task=null;t.abort?.()}}
  function resetResult(){
    stopTask();
    report=picked=manual=scenario=pending=null;hand=false;shown=30;
    trialError=stressError='';
    const d=$('#of-modal');if(d?.open&&$('#of-reviewed'))d.close();
  }
  function resetScope(){
    targets={};trialBase=null;profileError='';activeErrors={};undo=null;
    if(resource!=='shared')resource='unconfirmed';
    if(calc?.result)setRangeDefaults();
    resetResult();
  }
  function normalizeRanges(options){
    const caps=capMap(options),sites=calc.config.stations;
    if(options.capacityRanges.some(r=>!sites.some(s=>s.inputIndex===r.inputIndex&&s.cap<=r.max)))throw Error('可用上限与站点不匹配');
    options.capacityRanges=sites.map(s=>({inputIndex:s.inputIndex,max:caps.get(s.inputIndex)??s.cap}));
    return options
  }
  function restore(v){
    memory.clear();
    resetScope();
    if(v?.resource==='shared')resource='shared';
    if(v!=null){
      try{
        if(!calc?.result||v.version!==1||!v.options||Array.isArray(v.options)||typeof v.options!=='object'||!['independent','shared','unconfirmed'].includes(v.resource))throw Error();
        opts=normalizeRanges(O.options(v.options));
      }catch{TF.toast('优化条件与排程不匹配，已保留原有目标并重设容量上限')}
    }
    save();auto.invalidate();paint();request()
  }
  function sync(source,checked){
    const firstLoad=!raw;
    const idsChanged=Array.isArray(raw?.stations)&&raw.stations.some((s,i)=>s?.id!==source?.stations?.[i]?.id);
    raw=copy(source);calc=checked;
    if(!checked?.result){inputKey='';undo=null;resetResult();auto.invalidate();paint();return}
    const nextKey=O.inputKey(raw), nextScope=JSON.stringify(checked.config);
    if(nextKey!==inputKey||signature!==nextScope){
      if(signature!==nextScope||idsChanged){
        // Releases without station ids retained an indexed configuration.
        // Only recover those limits on startup if identity is unambiguous.
        if(firstLoad&&!memory.size&&signature){
          try{
            const old=JSON.parse(signature).stations;
            const caps=capMap(opts);
            for(const s of checked.config.stations){
              const previous=old.find(x=>x.inputIndex===s.inputIndex);
              const id=raw.stations[s.inputIndex]?.id;
              if(id&&previous?.name===s.name&&previous.kind===s.kind&&previous.cap===s.cap){
                memory.set(id,{kind:s.kind,max:caps.get(s.inputIndex)});
              }
            }
          }catch{}
        }
        signature=nextScope;resetScope();save();
      }else{
        resetResult();
        if(firstLoad&&!memory.size){
          try{normalizeRanges(opts)}catch{setRangeDefaults()}
        }else setRangeDefaults();
        save();
        if(undo&&undo.after!==nextKey)undo=null
      }
      inputKey=nextKey;
      if(dismissed&&dismissed!==signature){dismissed=null;storage.write(hiddenKey,null)}
      paint()
    }
    request();advice()
  }
  function request(force=false){
    if(blocked()){auto.invalidate();output();return}
    const req={raw,key:key(),options:opts};
    if(force)auto.refresh(req);else auto.sync(req);
    if(!report&&state.status==='ready'&&state.key===req.key)report=state.report
  }
  function worker(payload,ctrl){
    const {action,raw,options}=payload;
    const local=async()=>action==='stress'?O.stress(raw,payload.row,payload.percent,options,payload.arrivalPolicy):
      action==='manual'?O.manual(raw,payload.targets,options,payload.base):
      O.searchAsync(raw,options,{cancelled:ctrl.cancelled,progress:ctrl.progress});
    const code=$('#testflow-optimizer-worker');
    if(!code||typeof Worker==='undefined')return local();
    return new Promise((resolve,reject)=>{
      let w,url,settled=false;
      function close(){settled=true;w?.terminate();if(url)URL.revokeObjectURL(url)}
      function fallback(){if(settled)return;close();if(ctrl.cancelled())resolve(null);else local().then(resolve,reject)}
      try{
        url=URL.createObjectURL(new Blob([JSON.parse(code.textContent)],{type:'text/javascript'}));
        w=new Worker(url);
        ctrl.onCancel(()=>{if(!settled){close();resolve(null)}});
        if(settled)return;
        w.onerror=fallback;
        w.onmessage=e=>{
          if(settled)return;
          const d=e.data;
          if(d.type==='progress'){ctrl.progress(d.done,d.total);return}
          close();if(d.type==='result')resolve(d.result);else reject(Error(d.message||'计算未完成'))
        };
        w.postMessage(payload)
      }catch{fallback()}
    })
  }
  async function search(job,ctrl){
    const {raw,options}=job;
    const result=await worker({action:'search',raw,options},ctrl);
    if(!result?.finished||ctrl.cancelled()||options.allowCapacity||result.recommendation&&!result.recommendation.current||options.maxChanged===0)return result;
    const cfg=TestFlow.validate(raw).config;
    const ranges=cfg.stations.filter(s=>s.cap<Math.min(500,cfg.n,O.laneLimit(raw,s.inputIndex))).map(s=>({inputIndex:s.inputIndex,max:s.cap+1}));
    if(!ranges.length)return result;
    // A separate one-unit scenario informs the user. It is outside the approved search space.
    const probeOpt={...options,allowArrival:false,allowRotation:false,allowModes:false,allowCapacity:true,maxChanged:1,capacityRanges:ranges,maxCandidates:Math.min(options.maxCandidates,21)};
    const probe=await worker({action:'search',raw,options:probeOpt},{...ctrl,progress:()=>{}});
    if(probe?.finished&&probe.best&&!probe.best.current){
      const j=O.goals[options.goal][0];
      if(O.significant(probe.current.metrics[j],probe.best.metrics[j],options,j==='peak'))result.probe=probe.best
    }
    return result
  }
  const auto=A.create({delay:310,run:search,
    onChange(s){
      const progress=s.status==='running'&&state.status==='running';state=s;
      report=s.status==='ready'&&s.key===key()?s.report:null;
      if(progress){
        if(s.done%5===0||s.done===s.total){const node=$('#of-progress');if(node)node.textContent=progressText()}
        return
      }
      advice();output();
    }
  });
  const progressText=()=>state.total?`已比较 ${state.done} / ${state.total} 个方案`:'正在比较方案…';
  function changeList(row,brief){
    const c=calc.config,p=row.patch,list=[];
    if(p.mode!==c.mode||(p.mode==='分组轮转'&&Number(p.groups)!==c.groups))list.push(p.mode==='分组轮转'?`改为 ${p.groups} 组轮转`:'改为'+p.mode);
    if(p.arrivalMode!==c.arrivalMode)list.push(p.arrivalMode==='auto'?'分批到场':'集中到场');
    for(const s of row.capacityChanges){
      const suffix=s.kind==='batch'?`每批 ${s.to} 人`:`${s.to} 个工位`;
      list.push(brief?`${s.name}改为${suffix}`:`${s.name}${siteLabel(s)}由 ${s.from} 调为 ${s.to}`)
    }
    return list
  }
  function shortChanges(row,brief=false){
    if(!row)return '';
    const list=changeList(row,brief);
    return list.length?(brief&&list.length>1?list[0]+`等 ${list.length} 项调整`:list.join('，')):'沿用当前安排'
  }
  function adviceChange(row){
    const list=changeList(row,true),count=row.capacityChanges.length;
    if(count>1)list.splice(-count,count,`调整 ${count} 个站点的容量`);
    if(list.length===1&&['分批到场','集中到场'].includes(list[0]))return '改为'+list[0];
    return list.join('，')
  }
  function headline(row,secondary=false){
    const before=currentMetrics(),k=O.goals[opts.goal][0];
    const best=secondary?O.goals[opts.goal].find(j=>O.significant(before[j],row.metrics[j],opts,j==='peak'))||k:k;
    const d=before[best]-row.metrics[best];
    if(d<=.0005)return '满足已设上限';
    return ({actual:'预计节省',meanWait:'人均少等',maxWait:'最长单站等待减少',peak:'峰值等待减少'})[best]+' '+format(best,d)
  }
  function advice(){
    const el=$('#advice');if(!el)return;
    let lead='',result='',action='查看详情',a='details';
    if(calc?.result&&dismissed!==signature){
      if(resource==='shared'){lead='有共享资源尚未登记';result='已暂停优化';action='核对资源'}
      else if(profileError){result='请核对优化条件';action='修改条件'}
      else if(state.status==='error'){result='方案分析未完成';action='重新分析';a='rerun'}
      else if(state.status==='paused'){result='方案分析已暂停';action='继续分析';a='rerun'}
      else if(report?.finished){
        const r=report.recommendation,b=report.current?.violations||[];
        const other=r?.current?report.secondaryAlternative:null;
        if(b.length){lead=limitNames(b)+'超出上限';result=!report.best?'暂未找到达标方案':'已找到达标方案'}
        else if(r&&!r.current||other){
          const row=other||r;
          lead=adviceChange(row);result=headline(row,!!other);a=other?'secondary':'details';action='对比方案';
        }else if(report.probe){
          const s=report.probe.capacityChanges[0];
          lead=`若 ${s.name}${s.kind==='batch'?'每批多测 1 人':'增设 1 个工位'}`;result=headline(report.probe);action='核对容量';a='inspect'
        }
      }
      if(undo&&undo.after===inputKey&&resource!=='shared'&&!profileError){lead='';result='已应用调整';a='undo';action='撤回'}
    }
    el.hidden=!result;
    const gain=esc(result.replace(' 时',' 小时')).replace(/\d+(?:\.\d+)? (?:小时|分|秒|人)/g,'<span>$&</span>');
    el.innerHTML=result?`<div class="of-advice"><span class="of-message">${lead?'<span>'+esc(lead)+'，</span>':''}<strong>${gain}</strong></span>${btn(a,action,'sm ghost')}<button class="iconbtn" type="button" data-of="hide" aria-label="关闭方案建议">${icon('x',16)}</button></div>`:''
  }


  const limitUnits={totalLimit:'分',meanLimit:'分',maxLimit:'分',personLimit:'分',peakLimit:'人',arrivalsLimit:'波',onsiteLimit:'人'};
  const preservedOpen=new Set();
  function numField(id,n,unit,v,min=0,max=1e9,optional=false){
    return `<label class="of-field"><span>${esc(n)}</span><span class="of-num"><input type="number" data-of-num="${id}" aria-label="${esc(n)}" min="${min}" max="${max}" step="${['个','站','人','波'].includes(unit)?1:'any'}" ${optional?'placeholder="不限"':'required'} value="${v==null?'':esc(v)}"><span>${unit}</span></span></label>`
  }
  function toggle(id,label){
    return `<label class="of-toggle"><span>${label}</span><input type="checkbox" role="switch" data-of-toggle="${id}" ${opts[id]?'checked':''}></label>`
  }
  function fold(id,name,content,summary=''){
    return `<details class="of-fold" data-of-fold="${id}" ${preservedOpen.has(id)?'open':''}><summary>${name}<span>${summary}</span>${icon('chevron')}</summary><div class="of-foldin">${content}</div></details>`
  }
  function routeLabel(){
    if(raw.phases?.length>1)return raw.phases.length+' 个阶段';
    const c=calc.config;
    return c.mode==='分组轮转'?c.groups+' 组'+({sync:'同步轮转',independent:'独立轮转',flex:'灵活轮转'}[c.rotation]||'同步轮转'):c.mode
  }
  function routeOptions(){
    if(O.fixedRoute(raw))return '<p class="of-route">'+esc(routeLabel())+' · 保持原有组织方式</p>';
    return toggle('allowModes','流水线与全员逐站切换')+toggle('allowRotation','同步轮转与组数')
  }
  function resourceSummary(){
    const c=calc.config,count=new Set(c.stations.map(s=>s.equipment).filter(Boolean)).size,parts=[];
    if(c.staffCount)parts.push(c.staffCount+' 名工作人员');
    if(count)parts.push(count+' 台共用设备');
    return parts.join(' · ')||'设置人员与设备'
  }
  function capacityHint(){
    const caps=capMap(opts),limited=calc.config.stations.filter(s=>(caps.get(s.inputIndex)||s.cap)>O.laneLimit(raw,s.inputIndex));
    if(!limited.length)return '';
    const one=limited[0],n=O.laneLimit(raw,one.inputIndex);
    return (limited.length===1?one.name+'受人员或设备限制，最多同时开放 '+n+' 个工位。':limited.length+' 个站点受人员或设备限制，按实际可并行的工位数比较。');
  }
  function settings(){
    const boundaries=Object.entries(limitUnits).map(([k,u])=>numField(k,labels[O.limits[k]],u,opts[k]==null?null:opts[k]/(u==='分'?60:1),0,1e9,true)).join('');
    const capacity=calc.config.stations.map(s=>numField('cap'+s.inputIndex,s.name,s.kind==='batch'?'人':'个',capMap(opts).get(s.inputIndex),s.cap,500)).join('');
    const count=Object.keys(O.limits).filter(k=>opts[k]!==null).length;
    return `<div class="of-options card">
      <h2>优化条件</h2>
      <label class="of-pick">优先目标<select data-of-set="goal">${choices(goals,opts.goal)}</select></label>
      <label class="of-pick">资源核对<select id="optimizer-resource" data-of-set="resource">${choices({unconfirmed:'待核实',independent:'已核实',shared:'仍有未登记的共享资源'},resource)}</select></label>
      <button class="btn ghost sm of-config" type="button" data-ui="config" data-val="resources" aria-label="设置人员与设备">${esc(resourceSummary())}</button>
      <h3>允许调整</h3>
      ${routeOptions()}
      ${toggle('allowArrival','集中或分批到场')}
      ${toggle('allowCapacity','站点容量')}
      <div id="of-range" ${opts.allowCapacity?'':'hidden'}>
        <h4>实际可用上限</h4>
        <p>独立站填工位数，整批站填每批人数。</p>
        ${capacity}
        <p id="of-lanes">${esc(capacityHint())}</p>
        ${numField('maxChanged','最多调整站点','站',opts.maxChanged,0,20,true)}
      </div>
      ${fold('limits','可接受上限',boundaries,count?'已设 '+count+' 项':'不限')}
      ${fold('criteria','比较与推荐条件',numField('maxCandidates','最多比较方案','个',opts.maxCandidates,1,3000)+numField('minSeconds','最少节省时间','秒',opts.minSeconds)+numField('minPeople','最少减少人数','人',opts.minPeople)+numField('minPercent','最低改善比例','%',opts.minPercent,0,100)+'<p>当前方案达标时，优先目标需同时满足绝对改善量和改善比例，才建议调整。</p>')}
      <div class="of-note" id="of-error" role="alert">${esc(profileError)}</div>
    </div>`
  }
  const layoutTitle=()=>`<div class="of-head"><h2>方案比较</h2><div class="of-actions">${undo?btn('undo','撤回调整','ghost sm'):''}${btn('method','指标说明','ghost sm')}</div></div>`;
  function paint(){
    const panel=$('#opt-page');
    if(!panel)return;
    if(!calc?.result){panel.innerHTML=`<div class="of-empty card">先修正排程设置，再比较方案。${btn('home','返回排程')}</div>`;advice();return}
    panel.innerHTML=`<div class="of-content">${settings()}<div class="of-main"><div class="of-card card"><div id="of-output"></div></div><div id="of-manual"></div></div></div>`;
    showManual();output();advice()
  }
  function showManual(){
    const e=$('#of-manual');if(!e||!calc?.result)return;
    const sites=calc.config.stations, caps=capMap(opts);
    const body=!opts.allowCapacity?`<p>设置可用上限后，可同时试算多个站点的增减。</p>${btn('allow','开启容量调整','sm')}`:
      `<div class="of-head"><span>${trialBase?'按候选方案的组织方式':'按当前组织方式'} · ${esc(O.fixedRoute(raw)?routeLabel():trialBase?.patch.mode||routeLabel())}</span>${btn('reset','恢复当前值','ghost sm')}</div><div class="of-fields">${sites.map(s=>numField('target'+s.inputIndex,s.name,s.kind==='batch'?'人':'个',targets[s.inputIndex]??s.cap,1,caps.get(s.inputIndex)||s.cap)).join('')}</div>
      <div class="of-actions">${btn('trial','比较手动方案','primary','id="of-trial" '+(blocked()?'disabled':''))}<span class="of-note" id="of-trial-error" role="alert">${esc(trialError)}</span></div>`;
    e.innerHTML=`<div class="of-card of-man card">${fold('manual','手动试算',body)}</div>`
  }
  function rowTitle(row){
    if(row?.id==='manual')return '手动方案';
    if(row?.current)return '当前方案';
    if(row===report?.recommendation)return '建议方案';
    if(row===report?.secondaryAlternative)return '辅助方案';
    return '候选方案 '+row.id
  }
  const diff=(j,a,b)=>{
    const d=b[j]-a[j],s=Math.abs(d)<.0005?0:Math.sign(d);
    return `<span class="of-diff ${s<0?'of-down':s>0?'of-up':''}">${s?(s>0?'+ ':'− ')+format(j,Math.abs(d)):'不变'}</span>`
  };
  function comparison(a,b,heading,all=false){
    const primary=O.goals[opts.goal][0];
    const keys=[...new Set([primary,'actual','meanWait','peak',...Object.keys(labels)])];
    const tr=j=>`<tr><th scope="row">${labels[j]}</th><td>${format(j,a[j])}</td><td>${format(j,b[j])}</td><td>${diff(j,a,b)}</td></tr>`;
    const table=keys=>`<div class="of-scroll"><table class="of-table"><thead><tr><th>指标</th><th>当前方案</th><th>${heading}</th><th>变化</th></tr></thead><tbody>${keys.map(tr).join('')}</tbody></table></div>`;
    return all?table(keys):table(keys.slice(0,3))+fold('all','更多指标',table(keys.slice(3)))
  }
  function candidateList(){
    if(!report?.rows?.length)return '';
    const rows=report.rows.slice(0,shown);
    return fold('pool','全部比较结果',`<div class="of-scroll"><table class="of-table of-pool"><thead><tr><th>安排</th><th>总时长</th><th>人均等待</th><th>峰值等待</th><th>查看</th></tr></thead>
    <tbody>${rows.map(r=>`<tr class="${r===visibleRow()?'of-selected':''}"><th scope="row">${esc(shortChanges(r,true))}${r.violations.length?'<small>超出'+limitNames(r.violations)+'上限</small>':''}</th><td>${format('actual',r.metrics.actual)}</td><td>${format('meanWait',r.metrics.meanWait)}</td><td>${format('peak',r.metrics.peak)}</td><td>${btn('row','查看','ghost sm',`data-id="${r.id}" aria-label="查看${rowTitle(r)}"`)}</td></tr>`).join('')}</tbody></table></div>${shown<report.rows.length?btn('more','显示更多','sm'):''}`,report.feasibleCount+' 个符合条件')
  }
  function stressBlock(){
    return fold('stress','耗时延长试算',`<div class="of-stress">${numField('percent','各站延长','%',stressPercent,0,100)}
      <select data-of-set="policy" aria-label="到场表处理方式">${choices({replan:'重新规划到场表',fixed:'保留原通知到场表'},policy)}</select>
      ${btn('stress',task?.action==='stress'?'停止试算':'试算','sm')}</div>
      <div id="of-stress-result">${scenario?comparison(scenario.before,scenario.after,'试算方案',true)+(scenario.violations.length?`<p class="of-note">调整后超出${limitNames(scenario.violations)}上限</p>`:'')+(scenario.beforeViolations.length?`<p class="of-note">当前方案超出${limitNames(scenario.beforeViolations)}上限</p>`:''):'<p class="of-note">'+esc(stressError)+'</p>'}</div>`)
  }
  function output(){
    const e=$('#of-output');if(!e)return;
    const b=$('#of-trial');if(b){b.disabled=!!blocked();b.textContent=task?.action==='manual'?'停止试算':'比较手动方案'}
    const er=$('#of-trial-error');if(er)er.textContent=trialError;
    const invalid=$('#of-error');if(invalid)invalid.textContent=profileError;
    let title='',note='',action='';
    if(!calc?.result)return;
    const row=visibleRow();
    if(resource==='shared'){title='已暂停方案优化';note='请在「人员与设备」中补全共用资源，再将资源核对改为「已核实」。'}
    else if(profileError){title='请检查优化条件';note=profileError}
    else if(!hand&&['pending','running','deferred'].includes(state.status)){title=progressText();action=btn('pause','暂停分析','sm')}
    else if(!hand&&state.status==='paused'){title='已暂停分析';action=btn('rerun','继续分析','sm')}
    else if(!hand&&(state.status==='error'||report&&!report.finished)){title='部分方案未完成比较';note=state.error||report?.failures?.[0]?.error||'';action=btn('rerun','重新分析','sm')}
    else if(!row){title=hand&&task?'正在试算…':'正在比较方案…'}
    if(title){e.innerHTML=layoutTitle()+`<div class="of-empty"><strong id="of-progress">${esc(title)}</strong>${note?'<p>'+esc(note)+'</p>':''}${action}</div>`;return}
    const m=currentMetrics(), breaches=O.violations(m,opts);
    const usage=report?`已比较 ${report.tested} 个方案${report.complete?'':'，共 '+report.total.toLocaleString()+' 个组合，仅显示已计算结果'}`:'';
    const status=!row.current&&m[O.goals[opts.goal][0]]>row.metrics[O.goals[opts.goal][0]]+.0005?headline(row):hand?'手动试算':report&&!report.best?'未找到符合上限的调整':row.current&&report?.recommendation?.current?(report?.probe?'按现有容量，建议维持排程':'保留当前方案'):rowTitle(row);
    const excluded=row.violations.length;
    const canApply=!row.current&&!excluded&&(hand||report?.finished);
    const increases=Object.keys(labels).filter(k=>row.metrics[k]>m[k]+.0005);
    let extra='';
    if(!hand&&row.current&&report?.secondaryAlternative){
      const alt=report.secondaryAlternative;
      const costs=Object.keys(labels).filter(k=>alt.metrics[k]>m[k]+.0005);
      extra=`<div class="of-add"><div><b>辅助方案可${headline(alt,true).replace('预计','')}</b>${costs.length?'<p>'+costs.slice(0,2).map(j=>labels[j]+'增加 '+format(j,alt.metrics[j]-m[j])).join('，')+'</p>':''}</div>${btn('secondary','查看对比','sm')}</div>`
    }else if(!hand&&row.current&&report?.probe){
      const s=report.probe.capacityChanges[0];
      extra=`<div class="of-add"><div><strong>${headline(report.probe)}</strong><p>若「${esc(s.name)}」${s.kind==='batch'?'每批多测 1 人':'增设 1 个工位'}</p></div>${btn('inspect','核对容量','sm')}</div>`
    }
    const alternatives=report?[...new Set([report.current,...report.alternatives,row.id!=='manual'&&row].filter(Boolean))]:[];
    e.innerHTML=layoutTitle()+`<div class="of-status"><span>${esc(usage)}</span>${btn('rerun','重新比较','ghost sm')}</div>
    ${alternatives.length>1||manual?`<div class="of-switch">${alternatives.map(r=>btn('row',rowTitle(r),'sm',`data-id="${r.id}" aria-pressed="${!hand&&row===r}"`)).join('')}${manual?btn('manual','手动方案','sm',`aria-pressed="${hand}"`):''}</div>`:''}
    <div class="of-summary"><div><h3>${esc(status)}</h3>
      ${!row.current?`<p>${esc(shortChanges(row))}</p>`:report?.tested===1?(O.fixedRoute(raw)&&!opts.allowCapacity&&!opts.allowArrival?'<p>如需比较，请允许调整到场方式或站点容量。</p>':'<p>当前比较范围只包含原方案。</p>'):report?.recommendation?.current&&report?.best&&!report.best.current&&!hand?'<p>优先目标的变化尚未达到设定幅度。</p>':''}
      ${breaches.length?`<p class="of-note">当前超出${limitNames(breaches)}上限</p>`:''}
      ${excluded&&!row.current?`<p class="of-note">该方案超出${limitNames(row.violations)}上限</p>`:''}
      ${!excluded&&increases.length?`<p class="of-note">${increases.slice(0,2).map(j=>labels[j]+'增加 '+format(j,row.metrics[j]-m[j])).join('，')}</p>`:''}</div>
      ${canApply?btn('preview','预览调整','primary'):''}</div>
    ${extra}
    ${row.current?baseline(m):comparison(m,row.metrics,row.id==='manual'?'手动方案':'调整后')}
    ${!row.current?`<div class="of-actions">${btn('tweak','基于此方案微调','ghost sm')}${canApply?btn('saveCandidate','另存方案','sm raised'):''}</div>`:''}
    ${stressBlock()}${candidateList()}
    ${calc.config.breaks.length?'<p class="of-subtle">已保留统一休息的位置和时长。</p>':''}`;
  }
  function baseline(m){
    return `<div class="of-overview">${['actual','meanWait','peak'].map(k=>`<div><span>${labels[k]}</span><strong>${format(k,m[k])}</strong></div>`).join('')}</div>`+
    fold('all','更多指标',`<div class="of-overview">${Object.keys(labels).slice(3).map(k=>`<div><span>${labels[k]}</span><strong>${format(k,m[k])}</strong></div>`).join('')}</div>`)
  }


  function applyPref(next,repaint=false){
    let validated;
    try{validated=O.options(next)}catch(err){profileError=err.message;resetResult();auto.invalidate();output();advice();return}
    opts=validated;profileError=Object.values(activeErrors)[0]||'';
    resetResult();save();
    if(repaint)paint();
    request();output();advice()
  }
  function setNumber(t){
    const k=t.dataset.ofNum,v=t.value.trim(),n=Number(v);
    if(k.startsWith('target')){
      stopTask();
      targets[+k.slice(6)]=v;
      trialError='';manual=null;hand=false;scenario=null;stressError='';output();return
    }
    if(k==='percent'){
      stopTask();stressPercent=v;scenario=null;stressError='';
      const result=$('#of-stress-result');if(result)result.innerHTML='';
      const run=$('[data-of="stress"]');if(run)run.textContent='试算';
      return
    }
    const next=copy(opts);
    if(!t.validity.valid){
      const range=k.startsWith('cap');
      activeErrors[k]=range?`${t.getAttribute('aria-label')}可用上限应为 ${t.min} 至 ${t.max} 的整数`:`请检查“${t.getAttribute('aria-label')}”的数值`;
      t.setAttribute('aria-invalid','true')
    }else{
      t.removeAttribute('aria-invalid');delete activeErrors[k];
      if(k.startsWith('cap')){
        const target=next.capacityRanges.find(r=>r.inputIndex===+k.slice(3));
        if(target){target.max=n;const input=$('[data-of-num="target'+target.inputIndex+'"]');if(input)input.max=String(n)}
      }else next[k]=v===''?null:n*(limitUnits[k]==='分'?60:1);
    }
    applyPref(next);
    const hint=$('#of-lanes');if(hint)hint.textContent=capacityHint();
    const label=$('[data-of-fold="limits"] summary span');
    if(label){const count=Object.keys(O.limits).filter(k=>opts[k]!=null).length;label.textContent=count?'已设 '+count+' 项':'不限'}
  }
  function enableCapacity(seed){
    preservedOpen.add('manual');trialBase=null;targets={};
    if(seed){
      targets=Object.fromEntries(seed.capacityChanges.map(c=>[c.inputIndex,c.to]));
      trialBase=seed;
    }
    if(!opts.allowCapacity)applyPref({...opts,allowCapacity:true},true);
    else showManual()
  }
  function reveal(q){
    const el=$(q);if(!el)return;
    el.scrollIntoView({block:'center'});el.focus?.({preventScroll:true})
  }
  async function runCheck(action){
    if(task){const old=task.action;stopTask();if(old===action){if(action==='manual')hand=false;output();return}}
    if(blocked())return;
    const payload={action,raw,options:opts},snapshot=key();
    if(action==='manual'){
      manual=null;trialError='';hand=true;
      payload.base=trialBase;
      payload.targets=calc.config.stations.map(s=>({inputIndex:s.inputIndex,to:Number(targets[s.inputIndex]??s.cap)}))
    }else{
      stressError='';payload.row=visibleRow();if(!payload.row)return;
      payload.percent=stressPercent===''?NaN:Number(stressPercent);payload.arrivalPolicy=policy;
    }
    scenario=null;
    const job={action};task=job;output();
    try{
      const v=await worker(payload,{cancelled:()=>task!==job,onCancel(fn){job.abort=fn},progress(){}});
      if(task!==job||snapshot!==key()||!v)return;
      if(action==='manual'){
        if(!v.metrics)throw Error(v.error||'请检查试算容量');
        manual=v
      }else scenario=v;
    }catch(err){
      if(task!==job)return;
      if(action==='manual'){trialError=err.message;hand=false}
      else stressError=err.message
    }finally{
      if(task===job){
        task=null;output();
        if(action==='manual'&&manual)reveal('#of-output .of-summary');
        if(scenario)reveal('#of-stress-result')
      }
    }
  }
  function modal(title,content){
    let d=$('#of-modal');if(!d){
      d=document.createElement('dialog');d.id='of-modal';d.setAttribute('aria-labelledby','of-title');
      d.addEventListener('close',()=>{if(!d.open)pending=null});
      // The click target can be the dialog even when selection began on a child.
      // Dismiss only a complete, stationary primary click on the actual backdrop.
      let start=null,released=false;
      const backdrop=e=>{
        const r=d.getBoundingClientRect();
        return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)
      };
      const same=e=>start&&start.id===e.pointerId&&Math.hypot(start.x-e.clientX,start.y-e.clientY)<=5;
      d.addEventListener('pointerdown',e=>{
        released=false;
        start=e.isPrimary&&e.button===0&&backdrop(e)?{id:e.pointerId,x:e.clientX,y:e.clientY}:null
      },true);
      d.addEventListener('pointermove',e=>{if(!same(e))start=null},true);
      d.addEventListener('pointercancel',()=>{start=null;released=false},true);
      d.addEventListener('pointerup',e=>{released=!!same(e)&&backdrop(e);start=null},true);
      d.addEventListener('click',e=>{
        if(released&&backdrop(e)&&!$('#of-reviewed')?.checked)d.close();
        released=false
      });
      document.body.append(d)
    }
    d.innerHTML=`<div class="of-head"><h2 id="of-title">${title}</h2><button class="iconbtn" aria-label="关闭" data-of="close">${icon('x',19)}</button></div>${content}`;
    if(!d.open)d.showModal();d.scrollTop=0
  }
  function validated(row){
    if(blocked()||!row||row.current||row.inputKey!==inputKey||row.inputKey!==O.inputKey(raw)||(!hand&&!report?.finished))throw Error('条件已有变化，请重新比较');
    const current=O.manual(raw,row.capacityChanges.map(s=>({inputIndex:s.inputIndex,to:s.to})),opts,row);
    if(!current.metrics||current.violations.length||current.current)throw Error('此方案未通过上限检查');
    const after=O.apply(raw,current),checked=TestFlow.calculate(after);
    if(!checked.result||O.violations(O.metrics(checked.result),opts).length)throw Error('请检查调整后的参数');
    return {current,after}
  }
  function preview(){
    try{
      const {current}=validated(visibleRow());
      pending={row:copy(current),key:key()};
      modal('核对方案调整',`<p>${esc(shortChanges(current))}</p>
        ${comparison(currentMetrics(),current.metrics,'调整后',true)}
        <label class="of-review"><input id="of-reviewed" type="checkbox">已核对测试规程、到场安排和各站可用的人员与设备</label>
        <div class="of-actions">${btn('close','保留当前方案')}${btn('apply','确认应用','primary','disabled')}</div>`)
    }catch(err){TF.toast(err.message)}
  }
  function commit(){
    if(TF.pendingWarning?.())return;
    if(!pending||pending.key!==key()||!$('#of-reviewed')?.checked){TF.toast('条件已有变化，请重新比较');return}
    try{
      const {after}=validated(pending.row),before=copy(raw),prev=resource,previousOpts=copy(opts);
      $('#of-modal').close();pending=null;
      TF.replace(after);
      resource='independent';undo={before,after:inputKey,resource:prev,opts:previousOpts};
      save();request();paint();TF.toast('已更新排程与到场安排')
    }catch(err){TF.toast(err.message)}
  }
  function rollBack(){
    if(TF.pendingWarning?.())return;
    if(!undo||undo.after!==inputKey||inputKey!==O.inputKey(raw)){undo=null;TF.toast('方案已有后续编辑，无法撤回');return}
    const previous=undo,shared=resource==='shared';undo=null;
    TF.replace({...previous.before,format:raw.format});
    resource=shared?'shared':previous.resource;opts=previous.opts;
    save();request();paint();TF.toast('已恢复调整前的排程')
  }
  function explain(){
    modal('比较口径',`<div class="of-method">
      <h3>总时长与场地覆盖</h3><p>总时长从开场到收尾结束。有人提前到场时，场地覆盖从最早到场算起。同一时刻到场的所有小组计为一个波次。</p>
      <h3>等待与在场</h3><p>等待从个人就位或满足离站间隔开始，扣除统一休息。人均累计等待先按人累加各站等待，再按人数取平均。P90 取累计等待从小到大第 ⌈人数 × 0.9⌉ 位。</p>
      <p>在场时间从建议到场算至本人最后测完。峰值在场和峰值等待分别统计同一时刻的最多人数。</p>
      <h3>方案选择</h3><p>先排除超出已设上限的组合，再按优先目标排序。改善不足时保留已达标的原方案。限量搜索仅比较已计算的组合。</p>
      <p>多阶段方案保留各阶段的组织方式。独立轮转与灵活轮转保留组数和换站规则。单独启用同步轮转时，不同组可以从不同站点开始。</p>
      <p>每个方案按登记的人员和设备重新排程，复位期间仍占用资源。若还有未登记的共享资源，请暂停优化，补全后再核实。</p>
    </div>`)
  }
  function pick(r){
    if(!r)return;
    stopTask();hand=r.id==='manual';if(!hand)picked=r.id;
    scenario=null;stressError='';output()
  }
  document.addEventListener('toggle',e=>{
    const id=e.target.dataset?.ofFold;
    if(id&&e.target.isConnected)(e.target.open?preservedOpen.add(id):preservedOpen.delete(id))
  },true);
  document.addEventListener('input',e=>{
    if(e.target.dataset.ofNum)setNumber(e.target)
  });
  document.addEventListener('change',e=>{
    const t=e.target,k=t.dataset.ofToggle;
    if(k){
      if(k==='allowCapacity'&&!t.checked){
        for(const id of Object.keys(activeErrors)){
          if(id.startsWith('cap')||id==='maxChanged'){
            delete activeErrors[id];const f=$('[data-of-num="'+id+'"]');if(f){f.removeAttribute('aria-invalid');f.value=id==='maxChanged'?(opts.maxChanged??''):capMap(opts).get(+id.slice(3))}
          }
        }
      }
      $('#of-range').hidden=!(k==='allowCapacity'?t.checked:opts.allowCapacity);
      applyPref({...opts,[k]:t.checked});showManual();return
    }
    if(t.id==='of-reviewed')$('[data-of="apply"]').disabled=!t.checked;
    if(t.dataset.ofSet==='goal')applyPref({...opts,goal:t.value});
    if(t.dataset.ofSet==='resource'){resource=t.value;applyPref(opts)}
    if(t.dataset.ofSet==='policy'){stopTask();scenario=null;stressError='';policy=t.value;output()}
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-of]');if(!b||b.disabled)return;
    const a=b.dataset.of;
    switch(a){
      case 'home':TF.go('home');break;
      case 'details':TF.go('opt');pick(report?.recommendation);break;
      case 'hide':dismissed=signature;storage.write(hiddenKey,signature);advice();break;
      case 'secondary':TF.go('opt');pick(report?.secondaryAlternative);break;
      case 'method':explain();break;
      case 'inspect':{
        const seed=report?.probe;if(!seed||blocked())break;
        const s=seed.capacityChanges[0];
        pending={row:copy(seed),key:key()};
        modal('核对可用容量',`<p>${esc(s.name)}的${siteLabel(s)}能从 ${s.from} 增至 ${s.to} 吗？</p>
          ${comparison(currentMetrics(),seed.metrics,'增设后')}
          <div class="of-actions">${btn('close','暂不增加') }${btn('include','可以，加入比较','primary')}</div>`);
        break
      }
      case 'include':{
        if(!pending||pending.key!==key()||blocked()){TF.toast('方案已变化，请重新核对容量');$('#of-modal').close();break}
        const s=pending.row.capacityChanges[0];
        $('#of-modal').close();pending=null;targets={};trialBase=null;
        const capacities=capMap(opts);
        const capacityRanges=calc.config.stations.map(t=>({inputIndex:t.inputIndex,max:Math.max(capacities.get(t.inputIndex)||t.cap,t.inputIndex===s.inputIndex?s.to:t.cap)}));
        TF.go('opt');applyPref({...opts,allowCapacity:true,capacityRanges},true);
        break
      }
      case 'allow':enableCapacity();reveal('#of-range input');break;
      case 'saveCandidate':{
        try{
          const {current,after}=validated(visibleRow());
          if(TF.saveCandidate(after,shortChanges(current,true)))TF.toast('已另存方案，当前排程保持不变')
        }catch(err){TF.toast(err.message)}
        break
      }
      case 'preview':preview();break;
      case 'close':$('#of-modal').close();break;
      case 'apply':commit();break;
      case 'undo':rollBack();break;
      case 'rerun':resetResult();request(true);break;
      case 'pause':resetResult();auto.pause();break;
      case 'row':pick(report?.rows.find(r=>r.id===+b.dataset.id));if(!b.isConnected&&b.textContent==='查看')reveal('#of-output .of-summary');break;
      case 'more':shown+=30;output();break;
      case 'manual':pick(manual);break;
      case 'trial':runCheck('manual');break;
      case 'stress':runCheck('stress');break;
      case 'reset':stopTask();trialBase=null;targets={};manual=null;trialError='';hand=false;scenario=null;stressError='';showManual();output();break;
      case 'tweak':enableCapacity(visibleRow());reveal('[data-of-fold="manual"] input');break;
    }
  });
  window.addEventListener('pagehide',()=>{if(task?.action==='manual')hand=false;stopTask();auto.suspend()});
  window.addEventListener('pageshow',e=>{auto.resume();if(e.persisted)output()});
  window.TFOpt={sync,context,restore}
})();
