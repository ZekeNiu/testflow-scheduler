const personID=n=>String(n).padStart(3,'0');
function chart(){
 const area=$('#timeline'),r=checked.result,c=checked.config;
 if(!r)return;
 const clip=$('.trackClip',area),xscroll=clip?.scrollLeft||0;
 const wide=compact||people||innerWidth<=780;
 if(!hint.hidden)leaveChart();
 const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches&&current==='home';
 const swPrev=$('.axisSwitch',area)?.classList.contains('second');
 const moved=swPrev!==undefined&&swPrev!==people;
 const key=[people,zoom,compact,personStart,personSize,state.stations.map(x=>x.name).join('\t')].join('/');
 const oldTracks=motion&&area._layoutKey===key&&area.offsetWidth>0?$$('.trackrow',area):[];
 const snapshotRows=oldTracks.length&&$$('.interval',area).length<=350
   ?oldTracks.map(row=>$$('.interval',row).map(el=>el.getBoundingClientRect())):[];
 area._layoutKey=key;
 personStart=Math.min(c.n,Math.max(1,personStart));
 const end=Math.min(c.n,personStart+personSize-1),slots=people?Array.from({length:end-personStart+1},(_,j)=>personStart+j):state.stations.map((s,i)=>i);
 const showLabel=people||wide;
 document.body.classList.toggle('focusChart',compact&&current==='home');focusChart(compact&&current==='home');
 $('#board').classList.toggle('solo',compact);
 $('#board').classList.toggle('byPerson',people);
 let full=r.actual,px=t=>100*t/full+'%',sw=Math.max(120,area.clientWidth-(showLabel?(innerWidth<=780?110:170):innerWidth>1070?409:308)-(innerWidth<=780?0:112))*zoom;
 let goal=full/Math.max(2,Math.floor(sw/76)),step=[.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,15,20,30,60,120,180,300,600,900,1200,1800,2700,3600,7200,14400,28800,43200,86400].find(t=>t>=goal)||Math.ceil(goal/86400)*86400;
 let ticks=[];
 for(let s=0;s<full&&ticks.length<1000;s+=step){
  if(s&&sw*(1-s/full)<(step>=60?24:42))break;
  if(!s||sw*s/full>=(step>=60?65:99))ticks.push(round(s))
 }
 const stamp=t=>{let a=clock(t).split(' ').at(-1);return step>=60&&a.endsWith(':00')?a.slice(0,-3):a};
 const interval=(a,b)=>`left:${px(a)};width:${px(b-a)};`;
 const grid=`<div class="trackgrid">${ticks.map(t=>`<i style="left:${px(t)}"></i>`).join('')}${r.effectiveBreaks.map((b,j)=>`<button type="button" class="pausearea" data-pause="${j}" aria-label="${esc(b.name)} ${clock(b.start)} 至 ${clock(b.end)}" style="${interval(b.start,b.end)}"></button>`).join('')}</div>`;
 // Keep a button's true time range for hit testing. Only the painted interior
 // borrows space at short gaps. The half-gap scales with the actual track,
 // including the full zoomed width inside the scroll viewport.
 const halfGap=(a,b)=>`${50*Math.max(0,b-a)/full}cqw`;
 function bar(items,i,k,data,label){
  const {begin,end}=items[i],b=p+begin,e=p+end;
  const before=i?`--before:${halfGap(items[i-1].end,begin)};`:'';
  const after=i+1<items.length?`--after:${halfGap(end,items[i+1].begin)};`:'';
  return `<button class="interval" type="button" ${data} data-begin="${b}" data-end="${e}" style="${interval(b,e)}${before}${after}--sc:${color(k)}" aria-label="${esc(label)} ${clock(b)} 至 ${clock(e)}"></button>`
 }
 let cols=[],values=[],bars=[];
 const p=r.testStart;
 const phased=c.phases?.length>1, groupHeads=new Map();
 for(const prev of $$('.tf-phase-band',editBox))prev.remove();
 if(phased&&!people){
  let start=0;
  for(const [index,phase] of c.phases.entries()){
   const stats=r.stationStats.slice(phase.start-1,phase.end);
   const b=p+Math.min(...stats.map(v=>v.first)),end=p+Math.max(...stats.map(v=>v.last));
   const name=esc(TestFlowExport.phaseTitle(c,index+1)),mode=esc(TestFlowExport.phaseMode(phase)),times=clock(b)+' – '+clock(end);
   const tag=`<div class="tf-phase-band tf-phase-label" title="${name} · ${mode} · ${times}"><strong>${name}</strong><span>${mode}</span></div>`;
   const row=$('.siteRow[data-site="'+start+'"]',editBox);
   if(row)row.insertAdjacentHTML('beforebegin',tag);
   groupHeads.set(start,{tag,mode,times});
   start+=phase.count;
  }
 }
 for(let idx of slots){
  if(!people&&groupHeads.has(idx)){
   const {tag,mode,times}=groupHeads.get(idx);
   if(showLabel)cols.push(tag);
   bars.push(`<div class="tf-phase-band tf-phase-track">${showLabel?mode:times}</div>`);
   values.push('<div class="tf-phase-band"></div>')
  }
  let label='',data='',value='',inside='',show=false;
  if(people){
   const rec=r.records.filter(e=>e.person===idx);label=personID(idx)+' 号';data=action('person',idx);show=true;
   value=duration(round(rec.reduce((s,e)=>s+e.wait,0)));
   for(const [i,e] of rec.entries()){
    let s=c.stations[e.station-1],b=p+e.begin,u=p+e.ready;
    const waitTo=v=>{if(v>u+.00001)inside+=`<i class="waitslice" style="${interval(u,v)}"></i>`};
    for(let br of r.effectiveBreaks){if(br.end<=u||br.start>=b)continue;waitTo(Math.min(br.start,b));u=Math.max(u,br.end)}
    waitTo(b);inside+=bar(rec,i,s.inputIndex,`data-record="${idx}-${e.visit}"`,label+' '+s.name)
   }
  }else{
   const s=state.stations[idx],j=c.stations.findIndex(b=>b.inputIndex===idx);
   label=s.name;data=action('station',idx);value='停用';
   if(j>=0){
    let stat=r.stationStats[j],parts=[];
    value=duration(round(stat.workDuration));
    for(let e of r.records.filter(e=>e.station===j+1).sort((a,b)=>a.begin-b.begin)){
     let last=parts.at(-1);if(last&&e.begin<=last.end)last.end=Math.max(e.end,last.end);else parts.push({begin:e.begin,end:e.end})
    }
    inside=parts.map((e,i)=>bar(parts,i,idx,`data-span="${j+1}"`,s.name)).join('');
   }
  }
  if(showLabel)cols.push(`<button class="axisname" ${data} title="${esc(label)}">${people?'':`<i style="background:${color(idx)}"></i>`}<span>${esc(label)}</span></button>`);
  values.push(`<div class="axisvalue">${value}</div>`);
  bars.push(`<div class="trackrow" ${people?'':`data-row="${idx}" data-sid="${c.stations.findIndex(s=>s.inputIndex===idx)+1}"`}>${inside}</div>`)
 }
 const choices=['站点','人员'].map((t,i)=>btn('axis',t,i,'axisBtn',`aria-pressed="${Boolean(i)===people}"`)).join('');
 const legend=people?c.stations.map((s,i)=>(phased&&s.phase!==c.stations[i-1]?.phase?`<strong class="tf-phase-key">${esc(TestFlowExport.phaseTitle(c,s.phase))}</strong>`:'')+`<span><i style="background:${color(s.inputIndex)}"></i>${esc(s.name)}</span>`).join('')+'<span><i class="waitslice"></i>等待</span>':'';
 area.innerHTML=`<div class="cardhead graphhead"><h2>排程时间轴</h2><div class="axisSwitch ${people?'second':''}">${choices}</div><div class="grow"></div>
 <div class="zoomctrl">${btn('zoom',(zoom===1?'适配宽度':zoom+' 倍')+icon('chevron',14),0,'zoomlabel','aria-label="时间轴缩放"')}</div>${btn('expand',compact?'退出专注':'专注',0,'btn ghost sm')}</div>
 ${people?`<div class="pnav"><label>起始编号<input type="number" min="1" max="${c.n}" id="startPerson" value="${personStart}"></label><select id="pSize" aria-label="每页人数">${[5,10,20,50,100].map(k=>`<option ${k===personSize?'selected':''} value="${k}">${k} 人 / 页</option>`).join('')}</select><div class="grow"></div><span>${personStart}–${end} / ${c.n}</span>${ib('prevP','left','上一组人员')}${ib('nextP','right','下一组人员')}</div>`:''}
 <div class="plotwrap ${people?'personal':''}">${showLabel?`<div class="names"><div class="rowtop">${people?'人员':'站点'}</div>${cols.join('')}</div>`:''}
 <div class="trackClip"><div class="track" style="width:${zoom*100}%"><div class="tickRow rowtop">${ticks.map(t=>`<span style="left:${px(t)}">${stamp(t)}</span>`).join('')}</div>
 <div class="trackbody">${grid}${bars.join('')}<i id="cursor" hidden></i></div></div></div>
 <div class="axisvalues"><div class="rowtop">${people?'累计等待':'工作时长'}</div>${values.join('')}</div></div>
 ${legend||r.effectiveBreaks.length?`<div class="legend">${legend}${r.effectiveBreaks.length?btn('config','<i class="breakdot"></i>整体休息','break','restKey','title="编辑整体休息"'):''}</div>`:''}`;
 $('.plotwrap',area).prepend(editBox);
 $('.trackClip',area).scrollLeft=xscroll;
 if(moved&&motion){
  const toggle=$('.axisSwitch',area);
  toggle.classList.add(people?'swRight':'swLeft');
  $('.plotwrap',area).animate([{opacity:.3,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:205,easing:'ease-out'});
 }else if(snapshotRows.length){
  const moves=[];
  $$('.trackrow',area).forEach((row,j)=>{
   const before=snapshotRows[j],after=$$('.interval',row);
   if(!before?.length||before.length!==after.length)return;
   after.forEach((el,i)=>{
    const a=before[i],b=el.getBoundingClientRect();
    if(!b.width||!a.width||Math.abs(a.width-b.width)+Math.abs(a.left-b.left)<.45)return;
    const dx=a.left-b.left,sx=a.width/b.width;
    moves.push([el,dx,sx])
   })
  });
  if(moves.length<351)for(const [el,dx,sx] of moves){
   el.animate([{transform:'translateY(-50%) translateX('+dx+'px) scaleX('+sx+')',transformOrigin:'left center'},{transform:'translateY(-50%)',transformOrigin:'left center'}],{duration:270,easing:'cubic-bezier(.21,.78,.21,1)'})
  }
 }
 if(people){$('[data-ui=prevP]').disabled=personStart===1;$('[data-ui=nextP]').disabled=end>=c.n}
}
const fmtPeople=list=>list.length?list.map(n=>personID(n)+' 号').join('、'):'无';
const kv=(key,val)=>`<div class="kv"><span>${key}</span><strong>${val}</strong></div>`;
function tfDutyNote(s,e){
 const jobs=e.staffIds?.length?'工作人员 '+TestFlowExport.peopleRange(e.staffIds):'';
 return [jobs,s.equipment&&esc(s.equipment)].filter(Boolean).join(' · ');
}
function person(n){
 const {config:c,result:r}=checked,records=r.records.filter(e=>e.person===n).sort((a,b)=>a.visit-b.visit),batch=r.arrivalPlan.find(b=>b.people.includes(n));if(!records.length)return;
 const phases=c.phases?.length>1;
 const events=records.map((e,i)=>{
   const s=c.stations[e.station-1], jobs=tfDutyNote(s,e);
   const group=e.group?'第 '+e.group+' 组':'';
   const heading=phases&&e.phase!==records[i-1]?.phase?`<h3 class="tf-phase-person">${esc(TestFlowExport.phaseTitle(c,e.phase))}${group?'<span>'+group+'</span>':''}</h3>`:'';
   const step=[!phases&&group,(s.kind==='batch'?'批次':'工位')+' '+e.unit].filter(Boolean).join(' · ');
   const rest=e.breakWait?' · 休息 '+duration(e.breakWait):'';
   return heading+`<div class="personEvent"><div><strong>${esc(s.name)}</strong><p>${step}</p>${jobs?'<p>'+jobs+'</p>':''}</div><div><strong>${clock(offset()+e.begin)} – ${clock(offset()+e.end)}</strong><p>等待 ${duration(e.wait)}${rest}</p></div></div>`;
 }).join('');
 modal(personID(n)+' 号 · 个人排程',`<div class="quietbox">${kv('建议到场',clock(batch.report))}${kv('首站就位',clock(batch.ready))}${kv('累计等待',duration(round(records.reduce((n,e)=>n+e.wait,0))))}</div>
 <div class="personEvents">${events}</div>`)
}
function openStationStatus(p){
 const s=TestFlow.stationSnapshot(checked,p.station,p.at);if(!s)return;
 const c=checked.config;
 const phase=c.phases?.length>1?kv('阶段',esc(TestFlowExport.phaseTitle(c,s.site.phase))):'';
 const workers=[...new Set(s.active.flatMap(e=>e.staffIds||[]))].sort((a,b)=>a-b);
 const duty=workers.length?kv('测试工作人员',TestFlowExport.peopleRange(workers)):'';
 const resetting=s.site.z&&(c.staffCount||s.site.equipment)?checked.result.records.filter(e=>e.station===s.station&&e.end<=s.relative&&round(e.end+s.site.z)>s.relative):[];
 const resetStaff=[...new Set(resetting.flatMap(e=>e.staffIds||[]))];
 const resetNote=resetStaff.length?kv('复位工作人员',TestFlowExport.peopleRange(resetStaff)):'';
 const status=resetting.length&&!s.active.length&&!s.pause?'复位中':s.status;
 const eq=s.site.equipment?kv('共用设备',esc(s.site.equipment)):'';
 modal(s.site.name+' · '+clock(s.time),`<div class="quietbox">${phase}${kv('站点状态',status)}${duty}${resetNote}${eq}${kv('正在测试',s.active.length+' 人') }${kv('等待测试',s.waiting.length+' 人') }${kv('下次开测',s.nextTime===null?'—':clock(s.nextTime))}</div>
 ${[['正在测试',s.active],['排队等待',s.waiting],['下一批',s.next]].filter(q=>q[1].length).map(([label,rows])=>`<h3 class="subhead">${label}</h3><div class="snaplist">${rows.map(e=>btn('person',`${personID(e.person)} 号 <span>${e.group?'第 '+e.group+' 组 · ':''}${e.kind==='batch'||s.site.kind==='batch'?'批次':'工位'} ${e.unit}</span><span>${clock(offset()+e.begin)} – ${clock(offset()+e.end)}</span>`,e.person,'snapshotRow')).join('')}</div>`).join('')}`)
}
const hint=$('#hint');
function leaveChart(){hint.hidden=true;if($('#cursor'))$('#cursor').hidden=true;$$('.siteRow.over,.trackrow.over').forEach(e=>e.classList.remove('over'))}
function sampleAt(e,open=false){
 let target=e.target,track=target.closest('.trackbody');if(!track)return;
 const r=checked.result,c=checked.config,rect=track.getBoundingClientRect(),focus=e.type==='focusin'||(open&&e.detail===0);
 let point=focus?+target.dataset.begin:Math.max(0,Math.min(r.actual,(e.clientX-rect.left)/rect.width*r.actual));
 let row=target.closest('.trackrow'),isRecord=target.closest('[data-record]'),name='',descr='',pos=target.getBoundingClientRect();
 if(target.dataset.span&&!focus)point=Math.min(Math.max(point,+target.dataset.begin),+target.dataset.end-.001);
 const br=target.dataset.pause!==undefined?r.effectiveBreaks[+target.dataset.pause]:r.effectiveBreaks.find(b=>point>=b.start&&point<b.end);
 if(br){
   name=esc(br.name);descr=clock(br.start)+' – '+clock(br.end)+' · '+duration(round(br.end-br.start));if(!isFinite(point))point=br.start;
   if(open){leaveChart();config('break');return}
 }else if(isRecord){
   let [n,j]=isRecord.dataset.record.split('-').map(Number),rec=r.records.find(a=>a.person===n&&a.visit===j);
   name=personID(n)+' 号 · '+esc(c.stations[rec.station-1].name);
   const detail=[c.phases?.length>1&&esc(TestFlowExport.phaseTitle(c,rec.phase)),rec.group&&'第 '+rec.group+' 组',tfDutyNote(c.stations[rec.station-1],rec)].filter(Boolean);
   descr=clock(offset()+rec.begin)+' – '+clock(offset()+rec.end)+'<br>等待 '+duration(rec.wait)+(detail.length?'<br>'+detail.join(' · '):'');
   if(open){leaveChart();person(n);return}
 }else if(row&&+row.dataset.sid>0){
   const station=+row.dataset.sid;
   if(open){leaveChart();openStationStatus({station,at:point});return}
   let s=TestFlow.stationSnapshot(checked,station,point);
   name=(c.phases?.length>1?esc(TestFlowExport.phaseTitle(c,s.site.phase))+' · ':'')+esc(s.site.name)+' · '+clock(Math.floor(point));
   descr=s.status+' '+(s.active.length?s.active.length+' 人':'')+'　等待 '+s.waiting.length+' 人';
   if(s.active.length)descr+='<br>'+s.active.slice(0,4).map(q=>personID(q.person)+' 号 · '+(s.site.kind==='batch'?'批次':'工位')+' '+q.unit+' · 余 '+duration(round(Math.max(0,offset()+q.end-point)))).join('<br>')+(s.active.length>4?'<br>…':'');
 }else {leaveChart();return}
 if(open)return;
 hint.innerHTML=`<strong>${name}</strong><div>${descr}</div>`;
 hint.hidden=false;
 let x=focus?pos.left+pos.width/2:e.clientX,y=focus?pos.top:e.clientY;
 hint.style.left=Math.max(8,Math.min(x+15,innerWidth-hint.offsetWidth-12))+'px';
 hint.style.top=Math.min(innerHeight-hint.offsetHeight-10,Math.max(8,y>hint.offsetHeight+30?y-hint.offsetHeight-14:y+20))+'px';
 $('#cursor').hidden=false;$('#cursor').style.left=(100*point/r.actual)+'%';
}
function hoverPair(e){
 const owner=e.target.closest('[data-site],[data-row]'),k=owner?.dataset.site??owner?.dataset.row;
 $$('.siteRow,.trackrow').forEach(n=>n.classList.toggle('over',k!==undefined&&(n.dataset.site??n.dataset.row)===k))
}
$('#board').addEventListener('pointerover',hoverPair);
$('#board').addEventListener('pointerleave',leaveChart);
$('#timeline').addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;if(e.target.closest('.trackbody'))sampleAt(e);else if(!hint.hidden)leaveChart()});
$('#timeline').addEventListener('pointerleave',leaveChart);
$('#timeline').addEventListener('focusin',e=>{if(e.target.matches('.interval,:is(.pausearea)')&&e.target.matches(':focus-visible'))sampleAt(e)});
$('#timeline').addEventListener('focusout',leaveChart);
$('#timeline').addEventListener('click',e=>sampleAt(e,true));
window.addEventListener('scroll',()=>{if(!hint.hidden)leaveChart()},true);
