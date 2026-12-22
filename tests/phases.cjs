'use strict';
const assert = require('node:assert/strict');
const E = require('../src/testflow-engine.js');

const [line, rotation, collective] = E.MODES;
const site = (name, duration=60, cap=1, extra={}) => ({
  name, duration, cap, kind:'independent', gap:0, reset:0, policy:'full', ...extra
});
const block = (name, count, mode=line, groups='', policy='sync') =>
  ({name, count, mode, groups, rotation:policy});
const plan = (extra={}) => ({
  version:5, timeUnit:'sec', format:'sec', n:12, mode:line, arrivalMode:'all',
  stations:[site('登记'),site('纵跳'),site('冲刺',120),site('有氧',300,6,{kind:'batch'})],
  phases:[block('登记',1),block('轮转',2,rotation,2),block('有氧',1)], ...extra
});
function calc(raw, options={}) {
  const out = E.calculate(raw, options);
  assert.deepEqual(out.errors, []);
  return out;
}
const ms = x => Math.round(x*1000);
const count = out => out.result.actual / 60;
const begins = out => out.result.records.map(e=>[e.person,e.station,e.group,e.begin,e.end,e.unit]);
const first = out => out.result.records.filter(e=>e.visit===1);
const assertNoOverlap = events => {
  events.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<events.length;i++)
    assert(events[i-1][1]<=events[i][0],JSON.stringify(events));
};

function invariants(out) {
  const {config:c,result:r} = out;
  assert.equal(r.records.length, c.n*c.stations.length);
  assert.equal(r.actual,c.prep+r.test+c.close);
  assert.equal(r.reserved,r.actual+c.buffer);
  const grouped = new Map(), occupied = new Map(), breaks = r.effectiveBreaks.map(b=>[ms(b.start-c.prep),ms(b.end-c.prep)]);
  const notify = new Map();
  for(const b of r.arrivalPlan) for(const person of b.people) {
    assert(!notify.has(person));
    notify.set(person, b);
  }
  assert.equal(notify.size,c.n);
  function claim(k,t) {
    if(!occupied.has(k))occupied.set(k,[]);
    occupied.get(k).push(t);
  }
  for(let person=1;person<=c.n;person++){
    const list=r.records.filter(e=>e.person===person);
    assert.deepEqual(list.map(e=>e.visit),c.stations.map((_,i)=>i+1));
    assert.equal(new Set(list.map(e=>e.station)).size,c.stations.length);
    let t=ms(notify.get(person).ready-c.prep);
    assert.equal(list[0].station,notify.get(person).station);
    assert.equal(list[0].group,notify.get(person).group);
    for(const e of list) {
      const s=c.stations[e.station-1], phase=c.phases[e.phase-1];
      assert.equal(e.phase,s.phase);
      assert(e.visit>=phase.start&&e.visit<=phase.end);
      assert.equal(ms(e.ready),t);
      assert(t<=ms(e.begin));
      assert.equal(ms(e.end)-ms(e.begin),ms(s.d));
      assert.equal(ms(e.delay),ms(e.wait)+ms(e.breakWait));
      assert.equal(ms(e.delay),ms(e.begin)-t);
      let off=0;
      for(const [from,to] of breaks) {
        assert(ms(e.end)<=from||ms(e.begin)>=to);
        off+=Math.max(0,Math.min(to,ms(e.begin))-Math.max(from,t));
      }
      assert.equal(ms(e.breakWait),off);
      assert(e.wait>=0);
      t=ms(e.end)+ms(s.gapSec);
      const ids=e.staffIds;
      assert.equal(new Set(ids).size,c.staffCount?s.staff:0);
      assert(ids.every(id=>id>=1&&id<=c.staffCount));
      if(s.kind==='batch') {
        const key=e.station+'-'+e.unit;
        if(grouped.has(key)) {
          const b=grouped.get(key);
          assert(++b.count<=s.cap);
          assert.deepEqual([e.group,e.begin,e.end,ids],b.detail);
          continue;
        }
        grouped.set(key,{count:1,detail:[e.group,e.begin,e.end,ids]});
      }
      const task=[ms(e.begin),ms(e.end)+ms(s.z)];
      const lane=s.kind==='batch'?1:e.unit;
      assert(lane>0&&lane<=s.cap);
      claim('station'+e.station+'-'+lane,task);
      if(s.equipment)claim('kit'+s.equipment,task);
      for(const id of ids)claim('staff'+id,task);
    }
  }
  // Recover the queue peak independently by inspecting the exact instants
  // where people become ready and the end of every collective break.
  const times=new Set([...r.records.map(e=>ms(e.ready)), ...breaks.map(([,to])=>to)]);
  let peak=0;
  for(const t of times)if(!breaks.some(([from,to])=>from<=t&&t<to)){
    peak=Math.max(peak,r.records.filter(e=>ms(e.ready)<=t&&t<ms(e.begin)).length);
  }
  assert.equal(peak,r.peakWaiting);
  assert.equal(ms(r.meanWait*c.n),r.records.reduce((sum,e)=>sum+ms(e.wait),0));
  for(const list of occupied.values())assertNoOverlap(list);
  let end=0;
  for(const [i,p] of c.phases.entries()){
    const rows=r.records.filter(e=>e.phase===i+1);
    assert(Math.min(...rows.map(e=>e.begin))>=end);
    end=Math.max(...rows.map(e=>e.end));
    if(p.mode===line||p.mode===collective)
      assert(rows.every(e=>e.station===e.visit&&!e.group));
    if(p.mode===collective)
      for(let j=p.start+1;j<=p.end;j++)assert(
        Math.min(...rows.filter(e=>e.visit===j).map(e=>ms(e.begin)))>=
        Math.max(...rows.filter(e=>e.visit===j-1).map(e=>ms(e.end)+ms(c.stations[e.station-1].gapSec))));
    if(p.mode!==rotation)continue;
    for(let g=1;g<=p.groups;g++) {
      const own=rows.filter(e=>e.group===g);
      for(let j=p.start;j<=p.end;j++){
        const visit=own.filter(e=>e.visit===j);
        assert.equal(new Set(visit.map(e=>e.station)).size,1);
        if(j===p.start||p.rotation!=='flex')assert.equal(visit[0].station,p.start+(g-1+j-p.start)%p.activeCount);
        if(j>p.start) {
          const prior=(p.rotation==='sync'?rows:own).filter(e=>e.visit===j-1);
          const gate=Math.max(...prior.map(e=>ms(e.end)+ms(c.stations[e.station-1].gapSec)));
          assert(visit.every(e=>ms(e.begin)>=gate));
        }
      }
    }
    for(let j=p.start;j<=p.end;j++){
      const station=rows.filter(e=>e.station===j);
      const ranges=Array.from({length:p.groups},(_,k)=>{
        const visits=station.filter(e=>e.group===k+1);
        return [Math.min(...visits.map(e=>ms(e.begin))),Math.max(...visits.map(e=>ms(e.end)))];
      });
      assertNoOverlap(ranges);
    }
  }
}

for(const [staffCount,minutes] of [['',46],[1,58],[2,46],[3,46]]) {
  const out=calc(plan({staffCount}));
  assert.equal(count(out),minutes);
  invariants(out);
}
for(const [index,minutes] of [[1,46],[2,34]]) {
  const p=plan();p.stations[index].cap++;
  assert.equal(count(calc(p)),minutes);
}
const demo=plan({n:3,phases:[],groups:3,mode:rotation,
  stations:[site('A',300),site('B',480),site('C',720)]});
const schedules=['sync','independent','flex'].map(policy=>calc({...demo,rotation:policy}));
schedules.forEach(invariants);
assert.deepEqual(schedules.map(count),[36,36,37]);
assert.deepEqual(schedules.map(out=>out.result.records[1].begin),[720,480,480]);
assert.deepEqual(schedules.map(out=>out.result.records[4].station),[3,3,1]);
assert.deepEqual(schedules.map(out=>out.result.meanWait),[440,300,260]);
assert.deepEqual(schedules.map(out=>out.result.peakWaiting),[2,1,1]);

// Late first arrivals must hold back only their own group. An immediate
// start may open a partial batch, but a full start must wait for the rest.
for(const rule of ['independent','flex'])for(const policy of ['immediate','full']){
  const p={...demo,n:4,groups:2,rotation:rule,arrivalMode:'auto',arrivalBatchSize:1,
    stations:[site('A',5,2,{kind:'batch',policy,reset:2}),site('B',10,2),site('C',8,2)]};
  const waves=calc(p).result.arrivalPlan;
  const second=waves.find(w=>w.people[0]===2);
  second.ready=second.report=30;
  const fixed=calc(p,{arrivalPlan:waves});
  invariants(fixed);
  const own=fixed.result.records.filter(e=>e.group===1);
  assert.equal(own[0].begin,policy==='full'?30:0);
  assert(own.filter(e=>e.visit===2).every(e=>e.begin>=35));
  assert(fixed.result.records.some(e=>e.group===2&&e.visit===2&&e.begin<30));
}
const crewRepeat=calc(plan({n:5,staffCount:4,stations:[site('A',10,1,{staff:2,reset:5})],phases:[]}));
assert.deepEqual(crewRepeat.result.records.map(e=>e.staffIds),Array.from({length:5},()=>[1,2]));
assert.equal(crewRepeat.result.actual,70);
const shared=plan({staffCount:4});
shared.stations[1].equipment='测力台';
shared.stations[2].equipment='测力台';
assert.equal(count(calc(shared)),58);
const gap=plan({n:1,stations:[site('A',10,1,{gap:30,reset:40}),site('B',10)],
  phases:[block('甲',1),block('乙',1)],breaks:[{afterStage:1,duration:20}]});
assert.equal(calc(gap).result.actual,50);
assert.equal(calc({...gap,staffCount:1}).result.actual,60);
assert.equal(calc({...gap,breaks:[{afterStage:1,duration:45}]}).result.actual,65);

const skip=plan();
skip.stations.splice(2,0,{enabled:false});
skip.phases[1].count++;
assert.deepEqual(calc(skip).config.stations.map(s=>[s.inputIndex,s.phase]),[[0,1],[1,2],[3,2],[4,3]]);
for(const patch of [{staffCount:0},{staffCount:1,stations:[site('A',15,1,{staff:2})],phases:[]},
   {phases:[block('无效',1)]},{rotation:'bad',mode:rotation,phases:[]},
   {phases:[block('A',4,rotation,3,'flex')],breaks:[{afterStage:1,duration:20}]}]){
  assert(E.validate(plan(patch)).errors.length);
}
const legacy=plan({phases:undefined,arrivalMode:'auto'});
const migrated={...legacy,phases:[],rotation:'sync',staffCount:'',
  stations:legacy.stations.map((s,i)=>({...s,id:'stable-'+i,staff:1,equipment:''}))};
assert.deepEqual(calc(legacy).result,calc(migrated).result);

let state=7341;
function rand(n){state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(state/4294967296*n)}
for(let run=0;run<160;run++){
  const n=1+rand(23),staffCount=1+rand(6),phases=[],stations=[],breaks=[];
  const nPhases=1+rand(4);
  for(let p=0;p<nPhases;p++){
    const k=1+rand(5),mode=E.MODES[rand(3)],style=['sync','independent','flex'][rand(3)];
    phases.push(block('阶段'+p,k,mode,1+rand(Math.min(n,k)),style));
    for(let i=0;i<k;i++){
      stations.push(site('站点'+stations.length,(1+rand(1201))/10,1+rand(6),{
        staff:rand(staffCount+1),equipment:['','','','共享甲','共享乙'][rand(5)],gap:rand(120)/10,reset:rand(150)/10,
        kind:rand(2)?'independent':'batch',policy:rand(2)?'full':'immediate'
      }));
      if((mode!==rotation||style==='sync'||i===k-1)&&rand(4)===0)breaks.push({afterStage:stations.length,duration:1+rand(50)});
    }
  }
  const p=plan({n,staffCount,phases,stations,breaks,arrivalLead:rand(200),arrivalBatchSize:rand(2)?'':1+rand(n),prep:rand(60),close:rand(90),buffer:rand(40)});
  const all=calc(p),auto=calc({...p,arrivalMode:'auto'});
  invariants(all);invariants(auto);
  assert.deepEqual(begins(auto),begins(all));
  assert.equal(first(auto).length,n);
  const freeze={arrivalPlan:auto.result.arrivalPlan};
  const fixed=calc({...p,arrivalMode:'auto'},freeze);
  assert.deepEqual(begins(fixed),begins(auto));
  const prolonged=calc({...p,arrivalMode:'auto',stations:stations.map(s=>({...s,duration:ms(s.duration*1.2)/1000}))},freeze);
  invariants(prolonged);
  assert.deepEqual(prolonged.result.arrivalPlan.map(b=>b.report),auto.result.arrivalPlan.map(b=>b.report));
}
console.log('PASS Phases, rotation dispatch, crew and equipment exclusivity, timed breaks, frozen arrivals and 160 randomized schedules');

const scarce=plan({n:5,phases:[],stations:[site('A',20,3)],arrivalMode:'auto',staffCount:1});
assert.deepEqual(calc(scarce).result.arrivalPlan.map(w=>w.count),[1,1,1,1,1]);
assert.deepEqual(calc({...scarce,arrivalBatchSize:3}).result.arrivalPlan.map(w=>w.count),[3,2]);

// An ample pool must reproduce a plan with no staff limit. Compare the full
// timeline including lanes, break and queue metrics after removing staff IDs.
for(let i=0;i<120;i++){
  const n=1+rand(40),length=1+rand(10),mode=E.MODES[rand(3)],style=mode===rotation?['sync','independent','flex'][rand(3)]:'sync';
  const p=plan({mode,rotation:style,phases:[],groups:1+rand(Math.min(length,n)),n,prep:rand(80)/10,
    close:rand(20)/10,buffer:40,arrivalMode:rand(2)?'all':'auto',arrivalBatchSize:rand(2)?'':1+rand(n),arrivalLead:30,
    breaks:rand(2)?[]:[{afterStage:style==='sync'?1+rand(length):length,duration:rand(200)+10}],
    stations:Array.from({length},(_,j)=>site('S'+j,(1+rand(1800))/10,1+rand(10),{
      kind:rand(2)?'batch':'independent',policy:rand(2)?'full':'immediate',reset:rand(500)/10,gap:rand(400)/10,staff:rand(4)}))});
  const many=p.stations.reduce((t,q)=>t+q.staff*(q.kind==='batch'?1:q.cap),0)||1;
  const a=calc(p),b=calc({...p,staffCount:many});
  for(const r of b.result.records)r.staffIds=[];
  assert.deepEqual(b.result,a.result);
}
console.log('PASS Automatic arrivals using effective capacity and 120 ample-staff equivalence checks');
