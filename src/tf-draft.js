// The old editor kept completed tabs in info.next and the current tab in
// fields. Reconstruct the draft only; never replace the applied plan.
function legacyPending(prev,plan){
 const oldKey='testflow-editor-pending-v1'+fileScope,migrated=oldKey+'.migrated';
 if(!hasPlan||read(draftKey)||read(migrated))return null;
 const saved=read(oldKey),base=prev?.state||plan;
 if(!saved||!base||typeof saved.origin!=='string')return null;
 try{
  // Match the exact state recorded at the time of editing, before IDs.
  if(saved.origin!==JSON.stringify(base)||![2,3,4].includes(base.version))return null;
  const {info:e,fields:f}=saved,src=e?.next;
  if(!src||!Array.isArray(src.stations)||!Array.isArray(src.breaks)||src.breaks.length>20||
     !f||typeof f!=='object'||Array.isArray(f)||!['sec','mixed'].includes(src.format))throw Error();
  const next=structuredClone(state),origin=draftOrigin();
  let tab='global',open=-1;
  next.format=src.format;
  function copy(dst,from,keys){
   for(const k of keys)if(Object.hasOwn(from,k)){
    if(!['string','number','boolean'].includes(typeof from[k]))throw Error();
    dst[k]=from[k];
   }
  }
  function numeric(k){
   const s=f[k];
   if(s==='')return '';
   if(!['number','string'].includes(typeof s)||!Number.isFinite(+s))throw Error();
   return +s
  }
  function fields(dst,strings,nums,times,prefix=''){
   for(const k of strings){
    const id=prefix+k;
    if(!Object.hasOwn(f,id))continue;
    if(typeof f[id]!== (k==='enabled'?'boolean':'string'))throw Error();
    dst[k]=f[id]
   }
   for(const k of nums)if(Object.hasOwn(f,prefix+k))dst[k]=numeric(prefix+k);
   for(const k of times){
    const id=prefix+k;
    if(!Object.hasOwn(f,id))continue;
    const seconds=numeric(id);
    if(!Object.hasOwn(f,id+'min')){dst[k]=seconds;continue}
    const mins=+numeric(id+'min');
    // Do not silently turn an invalid seconds field into extra minutes.
    if(!Number.isInteger(mins)||mins<0||seconds<0||seconds>=60||
       Math.abs(seconds*1000-Math.round(seconds*1000))>.00001)throw Error();
    dst[k]=round(mins*60+Number(seconds))
   }
  }
  if(e.type==='station'){
   open=e.i;tab='sites';
   if(!Number.isInteger(open)||open<0||open>=20||!!e.add!==(open===state.stations.length)||
      src.stations.length!==state.stations.length+Number(!!e.add)||!src.stations[open])throw Error();
   if(e.add)next.stations.push({...blankStation(''),id:newSiteId()});
   const s=next.stations[open];
   if(!s)throw Error();
   copy(s,src.stations[open],['name','kind','enabled','cap','policy','duration','reset','gap']);
   fields(s,['name','kind','enabled','policy'],['cap'],['duration','reset','gap']);
   if(typeof s.name!=='string'||!['independent','batch'].includes(s.kind))throw Error();
   if(!e.add&&s.enabled!==state.stations[open].enabled)adjustAnchors(next,anchors(state));
  }else if(e.type==='config'&&['global','arrival','break'].includes(e.tab)){
   copy(next,src,['n','start','mode','groups','prep','close','buffer','arrivalMode','arrivalBatchSize','arrivalLead']);
   next.breaks=src.breaks.map(b=>{
    const row={};
    copy(row,b,['name','enabled','afterStage','duration']);
    return row
   });
   if(e.tab==='global')fields(next,['start'],['n','groups'],['prep','close','buffer']);
   else if(e.tab==='arrival')fields(next,['arrivalMode'],['arrivalBatchSize'],['arrivalLead']);
   else next.breaks.forEach((b,j)=>fields(b,['name','enabled'],['afterStage'],['duration'],'br'+j));
   if(!TestFlow.MODES.includes(next.mode)||!['all','auto'].includes(next.arrivalMode))throw Error();
   tab=e.tab==='global'?'global':'arrival'
  }else throw Error();
  // Switching tabs in the old dialog saved a snapshot even without edits.
  // Incomplete drafts remain editable, so only skip a validated match.
  let unchanged=false;
  try{unchanged=JSON.stringify(normalizePlan(next))===origin}catch{}
  if(unchanged){store(migrated,true);return null}
  const pending={origin,info:{next,title,origin,tab,open,changed:true,showSplit:false,bulk:false}};
  if(store(draftKey,pending))store(migrated,true);
  return pending
 }catch{
  toast('旧版草稿无法自动恢复，原记录仍保留在此浏览器。');
  return null
 }
}
