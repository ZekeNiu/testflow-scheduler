'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {inflateRawSync} = require('node:zlib');
const E = require('../src/testflow-engine.js');
require('../src/testflow-xlsx-template.js');
const X = require('../src/testflow-export.js');

const station = (name, extra={}) => ({
  name, kind:'independent', duration:15.5, cap:1, reset:3.25, gap:0,
  policy:'full', enabled:true, ...extra
});
const raw = rotation => ({
  n:9, timeUnit:'sec', start:'2026-12-18T23:57', prep:60, close:0, buffer:30,
  mode:E.MODES[0], arrivalMode:'auto', arrivalLead:90, staffCount:3,
  breaks:[{name:'整体休息',enabled:true,afterStage:1,duration:60}],
  stations:[
    station('登记',{staff:0,cap:3}), station('停用',{enabled:false}),
    station('跳跃',{equipment:'力台<1>&',staff:2}), station('步态',{equipment:'力台<1>&'}),
    station('握力',{cap:2}), station('有氧',{cap:4,kind:'batch',reset:120})
  ],
  phases:[
    {name:'登记区',count:2,mode:E.MODES[0]},
    {name:'体能',count:3,mode:E.MODES[1],groups:2,rotation},
    {name:'有氧',count:1,mode:E.MODES[2]}
  ]
});
function calculate(plan){
  const out=E.calculate(plan);
  assert.deepEqual(out.errors,[]);
  return out;
}
function unpack(bytes) {
  const buf=Buffer.from(bytes), out={};
  for(let at=0;buf.readUInt32LE(at)===0x04034b50;){
    const method=buf.readUInt16LE(at+8),length=buf.readUInt32LE(at+18);
    const endName=at+30+buf.readUInt16LE(at+26), start=endName+buf.readUInt16LE(at+28);
    const file=buf.toString('utf8',at+30,endName), payload=buf.subarray(start,start+length);
    out[file]=(method===8?inflateRawSync(payload):payload).toString('utf8');
    at=start+length;
  }
  return out;
}
async function checkPhased(rotation){
  const result=calculate(raw(rotation)),{config:c,result:r}=result;
  assert.equal(X.breakPosition(c,1),'登记区 结束后');
  if(rotation==='sync')assert.equal(X.breakPosition(c,2),'体能 · 第 1 轮后');
  const headers=X.extraColumns(c);
  assert.deepEqual(headers,['阶段','组织方式','工作人员编号','共用资源','复位完成_开场累计秒']);
  const task=X.assignments(c,r), batch=task.filter(t=>t.station===5);
  assert.equal(task.length,39);
  assert.deepEqual(batch.map(e=>e.people.length),[4,4,1]);
  assert.equal(batch.at(-1).clear+r.testStart,r.actual+120);
  assert.equal(task.reduce((sum,e)=>sum+e.people.length,0),r.records.length);
  const free=new Map();
  for(const item of task) {
    const keys=[...item.staffIds,...(item.equipment?[item.equipment]:[])];
    const values=X.extraValues(c,item,headers);
    assert.equal(values[0],c.phases[item.phase-1].name);
    assert.equal(values[2],item.staffIds.length?X.peopleRange(item.staffIds):'—');
    assert.equal(values[4],r.testStart+item.clear);
    for(const k of keys){
      assert(item.begin>=(free.get(k)||0));
      free.set(k,item.clear);
    }
  }
  const files=unpack(await X.build(result));
  const sheet=i=>files['xl/worksheets/sheet'+i+'.xml'];
  assert.ok(sheet(1).includes(X.phaseMode(c.phases[1])));
  assert.match(sheet(1),/登记区 结束后/);
  assert.match(sheet(1),/人员与资源占用/);
  assert.match(sheet(1),/资源 · 力台&lt;1&gt;&amp;<\/x:t>.*?<x:v>18<\/x:v>/);
  assert.match(sheet(1),/K17\/\(B17\*F17\)/);
  for(const i of [2,3]){
    assert.match(sheet(i),/dimension ref="A1:Q50"/);
    assert.match(sheet(i),/工作人员编号/);
    assert.match(sheet(i),/复位完成时间/);
    assert.match(sheet(i),/力台&lt;1&gt;&amp;/);
    assert.match(sheet(i),/r="J6".*?<x:f>15.5\/86400<\/x:f>/);
    const table=files['xl/tables/table'+i+'.xml'];
    assert.match(table,/tableColumns count="17"/);
    assert.match(table,/ref="A5:Q50"/);
    assert.equal((table.match(/<x:tableColumn /g)||[]).length,17);
  }
  assert.match(sheet(4),/首阶段小组/);
  return result;
}
// Exercise the table event handlers with the minimal public DOM surface they use.
function checkViews(checked){
  const roots={}, events={};
  const document={
    getElementById(id){return roots[id]??={querySelector:()=>({focus(){}})};},
    addEventListener(name,fn){events[name]=fn;}
  };
  const TF={esc:s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
    icon:()=>'',clock:v=>'T'+v,duration:v=>v+'秒'};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/tf-tables.js'),'utf8'),{TF,TestFlowExport:X,document,window:roots});
  const click=action=>events.click({target:{closest:()=>({dataset:{ftAction:action}})}});
  const pick=(field,value)=>events.change({target:{matches:()=>true,closest:()=>({dataset:{ftPage:'details'}}),dataset:{ftField:field},value}});
  const html=()=>roots['details-page'].innerHTML;
  roots.TFTables.render(checked);
  assert.match(html(),/筛选阶段/);
  assert.match(html(),/轮转组/);
  click('view-staff');
  assert.match(html(),/工作人员安排/);
  assert.match(html(),/末次复位完成/);
  assert.match(html(),/晚于收尾/);
  pick('resource','1');
  assert.match(html(),/合计占用/);
  click('view-device');
  assert.match(html(),/18 次作业/);
  assert.match(html(),/力台&lt;1&gt;&amp;/);
  pick('phase','1');
  assert.match(html(),/没有符合条件的记录/);
  pick('phase','2');
  assert.match(html(),/18 次作业/);
  roots.TFTables.render(calculate({n:3,mode:E.MODES[0],stations:[station('单站')]}));
  assert.doesNotMatch(html(),/共用资源|轮转组|工作人员|筛选阶段/);
}
async function verify(){
  assert.equal(X.peopleRange([1,2,3,7,10,9,7]),'001–003、007、009–010 号');
  const old=calculate({n:3,mode:E.MODES[0],stations:[station('原方案')]});
  assert.deepEqual(X.extraColumns(old.config),[]);
  const files=unpack(await X.build(old));
  for(const [i,n] of [11,12,12,9].entries())assert.ok(files['xl/tables/table'+(i+1)+'.xml'].includes('tableColumns count="'+n+'"'));
  const single=calculate({n:3,mode:E.MODES[1],rotation:'flex',groups:2,stations:[station('跳跃'),station('力量')]});
  assert.deepEqual(X.extraColumns(single.config),['组织方式']);
  assert.deepEqual(X.extraValues(single.config,single.result.records[0]),['灵活轮转 · 2 组']);
  const unbounded=calculate({...raw('sync'),staffCount:null});
  assert.equal(X.extraColumns(unbounded.config)[2],'所需工作人员数');
  assert.equal(X.extraValues(unbounded.config,unbounded.result.records[0])[2],0);
  const twice=raw('independent');
  twice.phases[0]={name:'体能',count:2,mode:E.MODES[1],groups:1};
  const {config:c,result:r}=calculate(twice);
  assert.notEqual(X.phaseTitle(c,1),X.phaseTitle(c,2));
  assert.deepEqual(r.records.filter(e=>e.person===9).map(e=>e.group),[1,2,2,2,0]);
  for(const rotation of ['sync','independent','flex'])checkViews(await checkPhased(rotation));
  console.log('Reports passed: three rotations, shared resources, reset times, table filters and XLSX metadata.');
}
verify().catch(error=>{console.error(error);process.exitCode=1});
