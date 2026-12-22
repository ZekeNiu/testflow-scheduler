'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const E=require('../src/testflow-engine.js'),O=require('../src/testflow-optimizer.js');
const site=(id,duration,extra={})=>({id,name:id,enabled:true,kind:'independent',cap:1,duration,reset:0,gap:0,policy:'full',...extra});
const plan={version:5,timeUnit:'sec',n:12,mode:'个人流水线',groups:'',arrivalMode:'all',arrivalLead:0,prep:0,close:0,buffer:0,breaks:[],
  stations:[site('登记',60),site('纵跳',60),site('冲刺',120),site('有氧',300,{kind:'batch',cap:6})],
  phases:[{name:'前测',mode:'个人流水线',count:1},{name:'轮转',mode:'分组轮转',count:2,rotation:'sync',groups:2},{name:'有氧',mode:'全员逐站完成',count:1}]};
const opts={allowModes:true,allowRotation:true,allowArrival:true,allowCapacity:true,capacityRanges:[{inputIndex:1,max:2},{inputIndex:2,max:2}]};
const tests=[];
function test(name,fn){fn();tests.push(name)}
function checkLocked(p){
  const before=structuredClone(p);
  const report=O.search(p,opts);
  assert(O.fixedRoute(p));assert.equal(report.total,8);assert.equal(report.failed,0);
  for(const row of report.rows){
    const updated=O.apply(p,row);
    assert.equal(updated.mode,p.mode);assert.equal(updated.groups,p.groups);
    assert.equal(updated.rotation,p.rotation);assert.deepEqual(updated.phases,p.phases);
    assert.deepEqual(updated.breaks,p.breaks);assert.equal(updated.staffCount,p.staffCount);
    assert.deepEqual(row.metrics,O.metrics(E.calculate(updated).result));
  }
  assert.deepEqual(p,before);
  return report;
}
test('Two group rounds between common stages use the full schedule for every trial',()=>{
  const report=checkLocked(plan);
  // 12 minutes for entry, two 12-minute rounds, two 5-minute aerobic batches.
  assert.equal(report.current.metrics.actual,46*60);
  assert.equal(report.best.metrics.actual,34*60);
  const row=O.manual(plan,[{inputIndex:2,to:2}],opts);
  assert.equal(row.metrics.actual,34*60);
  assert.equal(O.stress(plan,row,50,opts,'fixed').after.actual,51*60);
  assert.throws(()=>O.apply({...plan,staffCount:2},row),/变化/);
  assert.throws(()=>O.manual(plan,[],opts,{patch:{mode:'分组轮转',groups:2,arrivalMode:'all'}}),/不在允许范围/);
});
for(const rotation of ['independent','flex']){
  test(rotation+' keeps the sequence and group count in both split and single schedules',()=>{
    const p=structuredClone(plan);p.phases[1].rotation=rotation;p.staffCount=3;
    checkLocked(p);
    const q={...p,mode:'分组轮转',groups:2,rotation,phases:[]};
    checkLocked(q);
    checkLocked({...q,phases:[{name:'组合测试',count:4,mode:q.mode,groups:q.groups,rotation}]});
  });
}
test('Synchronous single phase changes are reflected in both representations',()=>{
  const p={...plan,phases:[{name:'统一阶段',mode:plan.mode,count:4}]};
  const r=O.search(p,opts),row=r.rows.find(x=>x.patch.mode==='分组轮转'&&x.patch.groups===2);
  assert(row);
  const applied=O.apply(p,row);assert.equal(applied.mode,'分组轮转');assert.equal(applied.groups,2);
  assert.equal(E.validate(applied).config.groups,2);
  const auto={...p,mode:'分组轮转',groups:'',phases:[]};
  assert.equal(O.apply(auto,O.manual(auto,[{inputIndex:2,to:2}],opts)).groups,'');
});
test('A worker limit or a registered resource prevents useless lane probes but permits batch changes',()=>{
  const p=structuredClone(plan);p.staffCount=2;
  p.stations[0].staff='';p.stations[1].staff=2;
  p.stations[2].equipment=p.stations[3].equipment='计时设备';
  assert.deepEqual(p.stations.map((s,i)=>O.laneLimit(p,i)),[2,1,1,500]);
  assert.equal(O.search(p,opts).total,2);
  const sizes=O.search(p,{...opts,allowArrival:false,capacityRanges:[{inputIndex:3,max:500}]});
  assert.equal(sizes.total,7);assert.equal(sizes.best.capacityChanges[0].to,12);
  p.stations[1].staff=0;
  assert.equal(O.laneLimit(p,1),500);
  assert.equal(O.search(p,opts).total,4);
});
function harness(elements={}){
  const saved=new Map(),calls=[],handlers={};
  let auto;
  const ui={
    structuredClone,setTimeout,TestFlowOptimizer:O,TestFlow:E,
    document:{querySelector:q=>elements[q],addEventListener:(n,fn)=>{handlers[n]=fn},
      createElement:()=>elements.dialog,body:{append(){}}},
    window:{addEventListener(){}},
    TF:{toast(){},icon:()=>'',saveCandidate:(p,d)=>{calls.push([p,d]);return true}},
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},
    TestFlowAutoAdvice:{create:hooks=>{auto=hooks;return {invalidate(){},sync(job){auto.job=job}}}}
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/tf-opt.js'),'utf8'),ui);
  const api=ui.window.TFOpt;
  return {api,auto,calls,handlers,sync:p=>api.sync(p,E.calculate(p)),max:()=>api.context().options.capacityRanges.map(s=>s.max)};
}
test('Stored capacity limits follow station IDs and the unregistered-resource block survives edits',()=>{
  const h=harness(),p=structuredClone(plan);
  h.sync(p);h.api.restore({version:1,options:opts,resource:'shared'});
  assert.deepEqual(h.max(),[1,2,2,6]);
  p.n=15;p.start='2026-01-08T11:00';h.sync(p);
  assert.deepEqual(h.max(),[1,2,2,6]);assert.equal(h.api.context().resource,'shared');
  [p.stations[0],p.stations[2]]=[p.stations[2],p.stations[0]];h.sync(p);
  assert.deepEqual(h.max(),[2,2,1,6]);
  p.stations[0].kind='batch';h.sync(p);
  assert.deepEqual(h.max(),[1,2,1,6]);
  h.api.restore(null);assert.deepEqual(h.max(),[1,1,1,6]);
});
test('Save the feasible candidate with the original limits and leave the working plan untouched',()=>{
  const h=harness(),p=structuredClone(plan);
  h.sync(p);h.api.restore({version:1,options:opts,resource:'unconfirmed'});
  const {raw,options,key}=h.auto.job,context=h.api.context();
  const report=O.search(raw,options);
  h.auto.onChange({status:'ready',key,report});
  const event={target:{closest:()=>({dataset:{of:'saveCandidate'}})}};
  h.handlers.click(event);assert.equal(h.calls.length,1);
  const [after,title]=h.calls[0];
  assert(title.length>0);assert.equal(E.calculate(after).result.actual,34*60);
  assert.deepEqual(raw,p);assert.deepEqual(h.api.context(),context);
  const reopened=harness();reopened.sync(after);reopened.api.restore(context);
  assert.deepEqual(reopened.max(),[1,2,2,6]);
  assert.equal(reopened.api.context().options.allowCapacity,true);
  h.api.restore({...context,resource:'shared'});
  h.handlers.click(event);assert.equal(h.calls.length,1);
});
test('A backdrop click must begin and end on it with the same primary pointer and no drag',()=>{
  const events={};
  const dialog={addEventListener:(n,fn)=>{events[n]=fn},setAttribute(){},
    showModal(){this.open=true},close(){this.open=false},
    getBoundingClientRect:()=>({left:10,top:10,right:90,bottom:90})};
  const h=harness({dialog});
  h.handlers.click({target:{closest:()=>({dataset:{of:'method'}})}});
  const point={isPrimary:true,button:0,pointerId:1,target:dialog,clientX:5,clientY:5};
  const end=(id=1)=>{events.pointerup({...point,pointerId:id});events.click(point)};
  events.pointerdown({...point,target:{},clientX:11});end();assert(dialog.open);
  events.pointerdown(point);events.pointermove({...point,clientX:50});end();assert(dialog.open);
  events.pointerdown(point);end(2);assert(dialog.open);
  events.pointerdown(point);events.pointercancel(point);end();assert(dialog.open);
  events.pointerdown(point);end();assert(!dialog.open);
});
(async()=>{
  const h=harness(),p=structuredClone(plan);
  h.sync(p);
  const control={cancelled:()=>false,progress:()=>{}};
  const r=await h.auto.run(h.auto.job,control);
  assert.equal(r.current.metrics.actual,46*60);
  assert.equal(r.probe.metrics.actual,34*60);
  assert.equal(r.probe.capacityChanges[0].inputIndex,2);
  p.staffCount=1;
  h.sync(p);
  const limited=await h.auto.run(h.auto.job,control);
  assert(!limited.probe);
  tests.push('Probing evaluates the complete route and respects the available crew');
  console.log(JSON.stringify({optimizerPhaseChecks:tests.length,checks:tests}));
})().catch(e=>{console.error(e);process.exitCode=1});
