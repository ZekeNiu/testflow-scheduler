'use strict';
// Exercise the real settings code using the same JSON-compatible draft
// shape as the browser. Measure elapsed times with the scheduling engine.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../src/testflow-engine.js');
const source=fs.readFileSync('src/tf-resources.js','utf8');
const handlers={},nodes={},errors=[];
const editing={next:{n:3,timeUnit:'sec',mode:'个人流水线',stations:[
 {id:'a',name:'跳跃',kind:'independent',cap:1,duration:60,reset:15},
 {id:'b',name:'等长',kind:'independent',cap:1,duration:60,reset:5},
 {id:'c',name:'跳跃',kind:'independent',cap:1,duration:60,reset:5,enabled:false,equipment:'旧设备'},
 {id:'d',name:'有氧',kind:'batch',cap:3,duration:180,policy:'full',enabled:false}
]},tab:'resources',changed:false};
let pending=null;
const api=vm.runInNewContext(source+`
;({resourcesSetup,deviceAction,resourceIssue,resourcePreview,commitDevice,devicesFor})`,{
 editing, root:{addEventListener:(k,f)=>handlers[k]=f},
 $:s=>nodes[s]??={scrollTop:123,focus(){}}, editorIssue:()=>'',
 wrong:t=>errors.push(t),drawEdit(){},previewEdit(){},previewTimer:null,clearTimeout,
 esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
 savePending:()=>pending=structuredClone(editing),clearPending:()=>pending=null
});
const n=editing.next,stage=()=>api.resourcePreview(editing),markup=()=>api.resourcesSetup(n);
function change(target,type){
 let isolated=false;
 handlers[type]({type,target:{dataset:{},closest:()=>true,...target},stopImmediatePropagation(){isolated=true}});
 assert.equal(isolated,true)
}
const name=value=>change({id:'deviceName',value},'input');
const associate=(i,checked=true)=>change({dataset:{deviceSite:String(i)},checked},'change');
const action=api.deviceAction;
const before=JSON.stringify(n);
assert.match(markup(),/data-device="add"/);
assert.match(markup(),/旧设备/);
assert.doesNotMatch(markup(),/name="stations\.\d+\.equipment"/);
assert.equal(E.calculate(n).result.actual,270);
action('add');
assert.equal(api.commitDevice(),true);
assert.equal(pending,null);assert.equal(editing.changed,false);
action('add');
assert.match(markup(),/data-device-site="2" disabled/);
name('  旧设备  ');associate(0);
assert.equal(api.commitDevice(),false);
assert.match(errors.pop(),/同名设备/);
assert.equal(JSON.stringify(n),before);
name('  测力台  ');associate(1);
assert.equal(pending.deviceDraft.name,'  测力台  ');
assert.equal(JSON.stringify(n),before);
assert.equal(E.calculate(stage()).result.actual,3*(60+15+60+5)-5);
action('discard');
assert.equal(pending,null);assert.equal(editing.changed,false);
assert.equal(JSON.stringify(n),before);
action('add');name('测力台');associate(0);associate(1);
assert.equal(api.commitDevice(),true);
assert.equal(pending.deviceDraft,undefined);
assert.equal(E.calculate(n).result.actual,415);
assert.equal(n.stations[2].equipment,'旧设备');
assert.equal(n.stations[0].equipment,n.stations[1].equipment);
action('edit',0);name('L <test>');associate(2);
assert.equal(api.commitDevice(),false);
assert.match(errors.pop(),/其他设备/);
associate(2,false);associate(3);action('done');
assert.equal(n.stations[3].equipment,'L <test>');
assert.doesNotMatch(markup(),/<test>/);
assert.match(markup(),/有氧（停用）/);
action('edit',0);associate(0,false);associate(1,false);associate(3,false);
assert.equal(api.commitDevice(),false);
assert.match(errors.pop(),/至少选择/);
action('discard');assert.equal(editing.changed,true);assert.equal(pending.deviceDraft,undefined);
action('edit',0);action('remove');action('confirm');
assert.equal(E.calculate(n).result.actual,270);
assert.equal(n.stations[2].equipment,'旧设备');
assert.ok([0,1,3].every(i=>!n.stations[i].equipment));
n.stations[0].cap=3;
action('add');name('A');associate(0);
assert.match(markup(),/最多同时开放 1 个/);
assert.equal(E.calculate(stage()).result.actual,270);
assert.equal(api.commitDevice(),true);
assert.equal(E.calculate(n).result.actual,270);
console.log('PASS Equipment editing, preview, draft cancellation, disabled sites, duplicate protection, removal and reset exclusion.');
