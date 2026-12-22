'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const E=require('../src/testflow-engine.js');
const source=k=>fs.readFileSync('src/tf-'+k+'.js','utf8');
const lib=vm.runInThisContext(source('legacy')+`
 const localStart=()=>'',fileScope='';
 ${source('edit').split('const snapshot=')[0]}
function stagedExample(){
 const plan={...initialPlan(),title:'冬训体能测试',n:24,arrivalMode:'auto',arrivalLead:300,prep:300,close:120,staffCount:3,
 phases:[{name:'基础测量',count:1,mode:'个人流水线',groups:'',rotation:'sync'},
 {name:'运动表现',count:4,mode:'分组轮转',rotation:'sync',groups:3},
 {name:'耐力测试',count:1,mode:'全员逐站完成',groups:'',rotation:'sync'}],
 stations:[['身高体重',30,2],['30 米冲刺',45,1,10,60],['垂直纵跳',60,1,10,30],['握力测试',40,2,5],['等长力量',80,1,15],['有氧测试',300,6,30]].map(([name,duration,cap,reset=0,gap=0],i)=>({...blankStation(name),kind:i===5?'batch':'independent',cap,duration,gap,reset,staff:i===5?2:1,equipment:[2,4].includes(i)?'测力台':''})),metricCards:[...DEFAULT_METRICS]};
 return ensureIds(schema(plan))
}
 return {stagedExample,normalizePlan};
})();`);
const base=lib.stagedExample();
for(const key of ['sync','independent','flex']){
 const raw=structuredClone(base);
 raw.phases[1].rotation=key;
 const r=E.calculate(raw);
 assert.deepEqual(r.errors,[]);
 assert.equal(r.config.phases[1].rotation,key);
 assert.equal(r.config.staffCount,3);
 assert.equal(r.config.stations.filter(s=>s.equipment==='测力台').length,2);
 const saved=lib.normalizePlan(JSON.parse(JSON.stringify(raw)));
 assert.deepEqual(E.calculate(saved).result,r.result);
 console.log('分阶段示例',key,'总时长秒',r.result.actual,'人均等待秒',r.result.meanWait,'峰值等待',r.result.peakWaiting);
}
for(const staffCount of [1,2,4]){
 const v=E.calculate({...base,staffCount});
 if(staffCount===1){assert.ok(v.errors.length>0);console.log(v.errors[0].message)}
 else{assert.ok(v.result);console.log('示例 '+staffCount+'人',v.result.actual)}
}
const together={
 ...base,arrivalMode:'all',n:6,staffCount:1,prep:0,close:0,buffer:0,
 stations:[['身高',30,2],['跳跃',60,1],['冲刺',90,1],['有氧',300,6]].map(([name,duration,cap],i)=>({name,duration,cap,kind:i===3?'batch':'independent',staff:1,policy:'full'})),
 phases:[base.phases[0],{...base.phases[1],rotation:'independent',groups:2,count:2},base.phases[2]],
 breaks:[{name:'整体休息',afterStage:1,duration:600}]
};
const single=E.calculate(together);
assert.deepEqual(single.errors,[]);
assert.equal(single.result.actual,6*(30+60+90)+600+300);
assert.equal(single.result.meanWait,900);
assert.equal(single.result.records.filter(x=>x.station===4).length,6);
assert.equal(new Set(single.result.records.filter(x=>x.station===4).map(x=>x.begin)).size,1);
assert.deepEqual(single.result.records.flatMap(x=>x.staffIds),Array(24).fill(1));
assert.equal(E.calculate({...together,staffCount:2}).result.actual,25.5*60);
console.log('PASS single worker hand calculation: 19 jobs, 33 minutes, vs. 25:30 for two staff.');
