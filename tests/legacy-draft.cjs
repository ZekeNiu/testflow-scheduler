'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('../src/testflow-engine.js');
const source=name=>fs.readFileSync(require.resolve('../src/tf-'+name+'.js'),'utf8');
const create=vm.runInThisContext(source('legacy')+`
  return function(data,hasPlan=true,writable=true){
    const fileScope='-fixture',title='冬训',notices=[],toast=v=>notices.push(v);
    const read=k=>data.has(k)?JSON.parse(data.get(k)):null;
    const store=(k,v)=>{if(writable)data.set(k,JSON.stringify(v));return writable};
    ${source('edit').split('const snapshot=')[0]}
    ${source('draft')}
    const base=read('base'),state=ensureIds(normalizePlan(base));
    return {load:()=>legacyPending({state:base},base),state,notices,draftKey,draftOrigin};
  }
})();`);
const site={name:'冲刺',kind:'independent',enabled:true,cap:1,duration:30,reset:10,gap:30,policy:'full'};
const base={version:4,format:'sec',timeUnit:'sec',n:6,mode:'个人流水线',groups:'',arrivalMode:'auto',
  start:'',prep:120,buffer:300,close:60,arrivalLead:60,arrivalBatchSize:'',
  stations:[site,{...site,name:'纵跳'}],breaks:[{name:'休息',enabled:true,afterStage:2,duration:60}]};
const key='testflow-editor-pending-v1-fixture';
const oldData=(info,fields)=>new Map([
  ['base',JSON.stringify(base)],
  [key,JSON.stringify({origin:JSON.stringify(base),info:{next:base,...info},fields})]
]);
function restore(info,fields){
  const data=oldData(info,fields),original=data.get(key),app=create(data);
  const before=structuredClone(app.state),out=app.load();
  assert.ok(out);assert.equal(out.origin,app.draftOrigin());assert.equal(out.info.origin,out.origin);
  assert.equal(out.info.changed,true);assert.equal(out.info.title,'冬训');
  assert.deepEqual(app.state,before);
  assert.equal(data.get(key),original);
  assert.equal(JSON.parse(data.get(app.draftKey)).origin,out.origin);
  assert.equal(app.load(),null);
  data.delete(app.draftKey);
  assert.equal(app.load(),null);
  assert.equal(out.info.next.stations[0].id,app.state.stations[0].id);
  return out.info;
}
const config={type:'config',tab:'global'};
const globalDraft=restore({...config,next:{...base,mode:'分组轮转',format:'mixed'}},
  {n:'14',start:'2026-01-12T16:00',groups:'2',prepmin:'1',prep:'15.5'});
assert.equal(globalDraft.tab,'global');
assert.equal(globalDraft.next.n,14);
assert.equal(globalDraft.next.mode,'分组轮转');
assert.equal(globalDraft.next.prep,75.5);
assert.equal(globalDraft.next.groups,2);
const arrival=restore({...config,tab:'arrival',next:{...base,n:7}},
  {arrivalMode:'auto',arrivalBatchSize:'3',arrivalLeadmin:'2',arrivalLead:'15'});
assert.equal(arrival.next.n,7);
assert.equal(arrival.next.arrivalLead,135);
assert.equal(arrival.next.arrivalBatchSize,3);
const rest=restore({...config,tab:'break'},
  {br0afterStage:'1',br0name:'补水',br0enabled:false,br0durationmin:'3',br0duration:'30'});
assert.equal(rest.tab,'arrival');
assert.deepEqual(rest.next.breaks,[{name:'补水',enabled:false,afterStage:1,duration:210}]);
const edit=restore({type:'station',i:0,add:false},{name:'冲刺跑',enabled:false,duration:'72.25'});
assert.equal(edit.open,0);assert.equal(edit.tab,'sites');
assert.equal(edit.next.stations[0].duration,72.25);
assert.equal(edit.next.breaks[0].afterStage,1);
const add=restore({type:'station',i:2,add:true,next:{...base,stations:[...base.stations,{...site,name:''}]}},
  {kind:'batch',name:'耐力',policy:'immediate',duration:'300',cap:'6'});
assert.equal(add.next.stations.length,3);assert.equal(add.next.stations[2].kind,'batch');
assert.equal(new Set(add.next.stations.map(s=>s.id)).size,3);
assert.deepEqual(TestFlow.calculate(add.next).errors,[]);
assert.equal(create(oldData(config,{n:'6'})).load(),null);
const d=oldData(config,{n:'20'});
const app=create(d);
assert.equal(create(d,false).load(),null);
assert.equal(create(d,true,false).load().info.next.n,20);
assert.equal(d.size,2);
d.set(app.draftKey,JSON.stringify({newer:true}));
assert.equal(app.load(),null);d.delete(app.draftKey);
d.set('base',JSON.stringify({...base,n:7}));
assert.equal(create(d).load(),null);
const invalid=oldData(config,{prepmin:'2',prep:'85'});
const bad=create(invalid);
assert.equal(bad.load(),null);assert.equal(bad.notices.length,1);assert.equal(invalid.size,2);
console.log('PASS v1 draft migration for setup, arrival, breaks, edit/add station, scope and one-time recovery');
