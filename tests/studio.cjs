'use strict';
// Run with node tests/studio.cjs [existing temporary output directory].
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const engine = require('../src/testflow-engine.js');
require('../src/testflow-optimizer.js');
require('../src/testflow-xlsx-template.js');
const exporter = require('../src/testflow-export.js');
const moduleText = fs.readFileSync(path.join(__dirname, '../src/tf-legacy.js'), 'utf8');
// Supply a deterministic local clock and capture the real CSV payload in memory.
const legacy = vm.runInThisContext(moduleText + `
  const localStart = () => '2026-12-18T09:00', toast = () => {};
  let checked, csvText;
  download = data => { csvText = data; };
  return { initialPlan, normalizePlan, csv(result) { checked = result; exportCsv(); return csvText; } };
})();`);
const decode = obj => legacy.normalizePlan(JSON.parse(JSON.stringify(obj)));
const demo = legacy.initialPlan();
const cards = ['finish','actual','meanWait','peakWaiting'];
for (const version of [2,3,4]) {
  const raw = { ...demo, version, format: version===3?'mixed':'sec', metricCards:cards };
  for (const k of ['arrivalMode','arrivalLead','arrivalBatchSize']) delete raw[k];
  const plan = decode(raw);
  assert.equal(plan.version,4);
  assert.equal(plan.format,raw.format);
  assert.equal(plan.arrivalMode,version===4?'auto':'all');
  assert.equal(plan.arrivalLead,300);
  assert.deepEqual(plan.metricCards,cards);
  assert.equal(engine.calculate(plan).result.records.length,120);
  assert.deepEqual(decode(plan),plan);
}
const optimizerContext = {version:1,resource:'shared',options:{goal:'peak',onsiteLimit:7,capacityRanges:[{inputIndex:1,max:3}]}};
const current = decode({...demo,metricCards:cards,optimizerContext});
assert.deepEqual(decode(current),current);
assert.equal(current.optimizerContext.resource,'shared');
assert.equal(current.optimizerContext.options.onsiteLimit,7);
assert.equal(current.optimizerContext.options.capacityRanges[1].max,3);
for (const patch of [{version:5},{metricCards:['finish']},{timeUnit:'min'},{n:501},
  {optimizerContext:{...optimizerContext,resource:'invalid'}},
  {optimizerContext:{...optimizerContext,options:{capacityRanges:[{inputIndex:0,max:1}]}}}]) {
  assert.throws(()=>decode({...demo,...patch}));
}
const second = {...demo, start:'2026-12-18T23:57', arrivalLead:600, breaks:[{name:'中场休息',afterStage:2,duration:120.125,enabled:true}]};
async function run() {
  for (const [scenario,raw] of [['default',demo],['break',second]]) {
    const checked = engine.calculate(decode(raw)), r = checked.result;
    assert.equal(r.records.length,120);
    assert.equal(r.effectiveBreaks.length,raw.breaks.length);
    assert.equal(r.arrivalPlan.reduce((a,b)=>a+b.count,0),24);
    const csv = legacy.csv(checked);
    assert.equal(csv.charCodeAt(0),0xFEFF);
    assert.equal(csv.split('\r\n').length,1+120+r.arrivalPlan.length+r.effectiveBreaks.length);
    const workbook = await exporter.build(checked);
    assert.equal(Buffer.from(workbook).readUInt32LE(0),0x04034b50);
    if (process.argv[2]) {
      const file = path.join(process.argv[2],scenario);
      fs.writeFileSync(file+'.xlsx',workbook);
      fs.writeFileSync(file+'.csv',csv);
      fs.writeFileSync(file+'.json',JSON.stringify({raw,checked}));
    }
    console.log(scenario,{records:r.records.length,arrivals:r.arrivalPlan.length,actual:r.actual,breaks:r.effectiveBreaks.length});
  }
  console.log('PASS Studio JSON migration v2/v3/v4, input rejection, CSV and workbook generation');
}
run().catch(err=>{ console.error(err);process.exitCode=1; });
