  const context=document.modelContext;
  if(context?.registerTool){
    const lifecycle=new AbortController();window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
    const tools=[{
      name:'read_test_schedule',title:'读取测试排程',description:'读取当前参数、秒级耗时、整体休息和站点统计，不修改页面。',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},
      execute(){recalculate();return{parameters:structuredClone(state),errors:checked.errors,result:checked.result?{actualSeconds:checked.result.actual,reservedSeconds:checked.result.reserved,breakSeconds:checked.result.breakSeconds,effectiveBreaks:checked.result.effectiveBreaks,stationStats:checked.result.stationStats,arrivalPlan:checked.result.arrivalPlan,peakWaiting:checked.result.peakWaiting,capacityReference:capacity}:null};}
    },{
      name:'configure_test_schedule',title:'设置测试排程',description:'使用完整参数替换当前方案，所有时长以秒为单位；整体休息在选定测试阶段全部完成后插入。',
      inputSchema:{type:'object',required:['n','mode','stations'],additionalProperties:false,properties:{arrivalMode:{type:'string',enum:['all','auto']},arrivalBatchSize:{type:['integer','null'],minimum:1,maximum:500},arrivalLead:{type:'number',minimum:0},n:{type:'integer',minimum:1,maximum:500},mode:{type:'string',enum:TestFlow.MODES},groups:{type:['integer','null'],minimum:1,maximum:20},start:{type:'string'},prep:{type:'number',minimum:0},close:{type:'number',minimum:0},buffer:{type:'number',minimum:0},stations:{type:'array',minItems:1,maxItems:20,items:{type:'object',required:['name','kind','cap','duration'],additionalProperties:false,properties:{name:{type:'string',maxLength:100},enabled:{type:'boolean'},kind:{type:'string',enum:['independent','batch']},cap:{type:'integer',minimum:1,maximum:500},duration:{type:'number',exclusiveMinimum:0},reset:{type:'number',minimum:0},gap:{type:'number',minimum:0},policy:{type:'string',enum:['full','immediate']}}}},breaks:{type:'array',maxItems:20,items:{type:'object',required:['afterStage','duration'],additionalProperties:false,properties:{name:{type:'string',maxLength:60},enabled:{type:'boolean'},afterStage:{type:'integer',minimum:1,maximum:20},duration:{type:'number',exclusiveMinimum:0}}}}}},annotations:{readOnlyHint:false,untrustedContentHint:true},
      execute(input){const next=normalizePlan({...input,version:4,timeUnit:'sec',format:state.format});usePlan(next);return{actualSeconds:checked.result.actual,reservedSeconds:checked.result.reserved,breakSeconds:checked.result.breakSeconds,records:checked.result.records.length};}
    }];
    for(const tool of tools){try{Promise.resolve(context.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
  }
})();
