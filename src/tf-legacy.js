(function () {
  'use strict';
  const $=(s,root=document) => root.querySelector(s), $$=(s,root=document) => [...root.querySelectorAll(s)];
  const esc=value => String(value).replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const round=n => Math.round(n*1000)/1000, num=n => String(round(n));
  const DEFAULT_METRICS=['actual','reserved','meanWait','peakWaiting'];
  const METRIC_LABELS={actual:'开场至收尾时长',reserved:'建议预留时间',meanWait:'人均累计等待时间',peakWaiting:'预计峰值等待人数',people:'测试人数',stations:'启用站点数量',finish:'预计结束时间',maxWait:'最长单站等待时间',arrivals:'到场波次数',maxWork:'最长站点工作时长',coverageDuration:'场地覆盖时长',earliestArrival:'最早到场时间'};
  const blankStation=(name='新站点') => ({name,enabled:true,kind:'independent',cap:1,duration:30,reset:0,gap:0,policy:'full'});
  const initialPlan=() => ({version:4,arrivalMode:'auto',arrivalBatchSize:'',arrivalLead:300,timeUnit:'sec',format:'sec',n:24,mode:'个人流水线',groups:'',start:localStart(),prep:300,close:120,buffer:300,breaks:[],stations:[
    {...blankStation('身高体重'),cap:2,duration:30,reset:5},
    {...blankStation('30 米冲刺'),duration:45,reset:10,gap:120},
    {...blankStation('垂直纵跳'),cap:2,duration:60,reset:10,gap:60},
    {...blankStation('握力测试'),cap:2,duration:40,reset:5,gap:30},
    {...blankStation('有氧测试'),kind:'batch',cap:6,duration:300,reset:30}
  ]});
  function duration(sec) {
    const ms=Math.round(sec*1000),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=(ms%60000)/1000;
    return [h ? `${h} 时` : '',m ? `${m} 分` : '',s ? `${num(s)} 秒` : ''].filter(Boolean).join(' ') || '0 秒';
  }
  function elapsed(sec) {
    const negative=sec<0,ms=Math.round(Math.abs(sec)*1000),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),f=ms%1000;
    return `${negative?'-':''}${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}${f?'.'+String(f).padStart(3,'0').replace(/0+$/,''):''}`;
  }
  function clock(sec,full=false,source=checked) {
    if (source.config.startMs===null) return elapsed(sec);
    const d=new Date(source.config.startMs+Math.round(sec*1000)),base=new Date(source.config.startMs);
    const date=`${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`;
    const f=d.getMilliseconds(),time=`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}${f?'.'+String(f).padStart(3,'0').replace(/0+$/,''):''}`;
    return full||d.toDateString()!==base.toDateString() ? `${date} ${time}` : time;
  }
  const offset=(source=checked) => source.result.testStart;
  function download(text,filename,type){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportStem(name){
    const clean=String(name??'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/[. ]+$/,'')||'测试排程';
    return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(clean)?'_'+clean:clean;
  }
  function exportCsv(source=checked,name='测试排程'){
    if(!source?.result)return;
    const base=offset(source),time=seconds=>clock(seconds,true,source);
    const cell=v=>'"'+String(v).replace(/"/g,'""')+'"',safe=v=>/^[\s]*[=+\-@]/.test(String(v))?"'"+v:v;
    const r=source.result,header=['记录类型','人员','小组','测试次序','站点或休息名称','工位或测试批次','最早可开测_累计秒','计划开始_累计秒','结束_累计秒','本站等待_秒','整体休息重叠_秒','计划开始_时间','结束_时间','到场波次','人员编号范围','到场人数','建议到场_累计秒','首站就位_累计秒','建议到场_时间','首站就位_时间','接待组编号'];
    const rows=r.records.map(e=>['测试',e.person,e.group||'',e.visit,safe(e.name),e.unit,round(base+e.ready),round(base+e.begin),round(base+e.end),round(e.wait),round(e.breakWait),time(base+e.begin),time(base+e.end),...Array(8).fill('')]);
    r.effectiveBreaks.forEach(b=>rows.push(['整体休息','','','',safe(b.name),'','',round(b.start),round(b.end),'','',time(b.start),time(b.end),...Array(8).fill('')]));
    r.arrivalPlan.forEach(b=>rows.push(['到场安排','',b.group||'','',safe(source.config.stations[b.station-1].name),'','',round(b.firstBegin),'','','',time(b.firstBegin),'',b.wave,TestFlowExport.peopleRange(b.people),b.count,round(b.report),round(b.ready),time(b.report),time(b.ready),b.batch]));
    const extra=TestFlowExport.extraColumns(source.config);
    if(extra.length){
      header.push(...extra);
      rows.forEach((row,i)=>{
        const more=i<r.records.length?TestFlowExport.extraValues(source.config,r.records[i],extra):Array(extra.length).fill('');
        row.push(...more.map(v=>typeof v==='string'?safe(v):v))
      })
    }
    download('\uFEFF'+[header,...rows].map(row=>row.map(cell).join(',')).join('\r\n'),exportStem(name)+'.csv','text/csv;charset=utf-8');toast(`已导出 ${r.records.length.toLocaleString('zh-CN')} 条测试排程、${r.arrivalWaveCount} 个到场波次、${r.arrivalPlan.length} 个接待组${r.effectiveBreaks.length?'及 '+r.effectiveBreaks.length+' 段整体休息':''}`);
  }
  function normalizePlan(raw){
    if(!raw||(![2,3,4].includes(raw.version)&&!(raw.version===5&&raw.scheduleSchema===1))||raw.timeUnit!=='sec'||!Array.isArray(raw.stations)||!['sec','mixed'].includes(raw.format))throw new Error('请载入本计算器保存的方案 JSON 文件');
    if(raw.metricCards!==undefined&&(!Array.isArray(raw.metricCards)||raw.metricCards.length!==4||raw.metricCards.some(key=>typeof key!=='string'||!Object.hasOwn(METRIC_LABELS,key))))throw new Error('方案中的卡片展示指标无效');
    const next={metricCards:raw.metricCards,version:4,arrivalMode:raw.arrivalMode??(raw.version>=4?'auto':'all'),arrivalBatchSize:raw.arrivalBatchSize??'',arrivalLead:raw.arrivalLead??300,timeUnit:'sec',format:raw.format,n:raw.n,mode:raw.mode,groups:raw.groups??'',start:raw.start??'',prep:raw.prep??0,close:raw.close??0,buffer:raw.buffer??0,breaks:(Array.isArray(raw.breaks)?raw.breaks:[]).map(b=>({name:String(b?.name??'整体休息').slice(0,60),enabled:b?.enabled!==false,afterStage:b?.afterStage,duration:b?.duration??5400})),stations:raw.stations.map(s=>({name:s?.name??'',enabled:s?.enabled!==false,kind:s?.kind,cap:s?.cap,duration:s?.duration,reset:s?.reset??0,gap:s?.gap??0,policy:s?.policy??'full'}))};
    if(raw.version===5){next.version=5;next.scheduleSchema=1}
    if(raw.rotation!=null)next.rotation=String(raw.rotation);
    if(raw.staffCount!=null)next.staffCount=raw.staffCount;
    if(raw.phases!=null){
      if(!Array.isArray(raw.phases))throw new Error('阶段设置不完整');
      next.phases=raw.phases.map((p,j)=>({name:String(p.name||'阶段 '+(j+1)),count:Number(p.count),mode:p.mode,groups:p.groups??'',rotation:p.rotation||'sync'}));
      if(next.phases.length){const p=next.phases[0];next.mode=p.mode;next.groups=p.groups;next.rotation=p.rotation}
    }
    for(const [i,s] of next.stations.entries()){
      const original=raw.stations[i];
      if(typeof original?.id==='string')s.id=original.id;
      if(original?.staff!=null)s.staff=original.staff;
      if(original?.equipment!=null)s.equipment=String(original.equipment).trim();
    }
    if(next.stations.some(s=>typeof s.name!=='string'||s.name.length>100))throw new Error('站点名称需为不超过 100 字的文本');
    if(typeof next.start!=='string')throw new Error('开场时间需为有效日期文本');
    const validation=TestFlow.validate(next);if(validation.errors.length)throw new Error(validation.errors.map(e=>e.message).join('；'));
    if(raw.optimizerContext!==undefined)next.optimizerContext=normalizeOptimizerContext(raw.optimizerContext,next);
    return next;
  }
  function normalizeOptimizerContext(context,plan){
    if(!context||context.version!==1||!context.options||typeof context.options!=='object'||Array.isArray(context.options)||!['unconfirmed','independent','shared'].includes(context.resource))throw new Error('方案中的优化条件版本或资源状态无效');
    const options=TestFlowOptimizer.options(context.options),sites=TestFlow.validate(plan).config.stations,byIndex=new Map(sites.map(s=>[s.inputIndex,s]));
    for(const range of options.capacityRanges){const site=byIndex.get(range.inputIndex);if(!site||range.max<site.cap)throw new Error('方案中的可用容量边界与站点参数不一致');}
    options.capacityRanges=sites.map(s=>({inputIndex:s.inputIndex,max:options.capacityRanges.find(r=>r.inputIndex===s.inputIndex)?.max??s.cap}));
    return {version:1,options,resource:context.resource};
  }
