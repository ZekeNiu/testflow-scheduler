// Both lists use the same gesture. Only a completed drop can mutate a plan.
(()=>{
 const rows='.slimButton[data-draft="expand"],.siteRow[data-site]';
 const number=row=>Number(row.dataset.site??row.dataset.pos);
 const source=target=>target.closest?.('.siteName,.slimButton')?.closest(rows);
 let drag=null,skipClick=false;
 function moveDraft(n,from,index,pid){
  const start=phaseAt(n,from);
  if(start===pid&&from===index)return false;
  const before=anchors(n);
  if(start!==pid){
   const p=n.phases[start];
   const left=before.filter(a=>a.phase===start).length-Number(n.stations[from].enabled!==false);
   if(left<1){wrong('原阶段至少要保留一个启用的站点。要合并阶段，请点“编辑阶段”。');return false}
   if(p.mode==='分组轮转'&&+p.groups>left){wrong('移出后，原阶段的站点数少于轮转组数。请先调整组数。');return false}
   p.count--;n.phases[pid].count++
  }
  n.stations.splice(index,0,n.stations.splice(from,1)[0]);
  adjustAnchors(n,before);
  editing.changed=true;
  drawEdit();savePending();
  return true
 }
 function place(row,target,below,keyboard=false){
  const draft=row.matches('.slimButton'),n=draft?editing?.next:state;
  if(!n||!row.isConnected||!target?.isConnected||target===row)return;
  const i=number(row),j=number(target),pid=phaseAt(n,j),same=pid===phaseAt(n,i);
  if(keyboard&&!same)return;
  // A drop on the other side of a phase boundary may change membership
  // without changing the station's absolute index.
  const dest=same?j:j+Number(below)-Number(i<j);
  if(!(draft?moveDraft(n,i,dest,pid):reorder(i,j)))return;
  const el=draft?$(`.slimButton[data-pos="${dest}"]`,root):$(`.siteRow[data-site="${dest}"] .siteName`,editBox);
  if(!el)return;
  if(keyboard){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   el.animate([{backgroundColor:'var(--tint)',opacity:.6},{backgroundColor:'transparent',opacity:1}],{duration:240,easing:'ease-out'})
  }
 }
 function begin(d){
  if(!d.row.isConnected||d!==drag)return;
  d.active=true;leaveChart();
  const label=document.createElement('div');
  label.className='sortFloat';label.setAttribute('aria-hidden','true');
  const name=document.createElement('strong');
  name.textContent=d.row.querySelector('.siteText b,.sinfo strong').textContent;
  d.note=document.createElement('span');label.append(name,d.note);
  (d.draft?root:document.body).append(label);d.label=label;
  d.row.classList.add('sortSource');document.body.classList.add('stationSorting');
  if(!d.touch&&d.row.hasPointerCapture?.(d.id)===false){
   try{d.row.setPointerCapture(d.id)}catch{}
  }
  refresh(d)
 }
 function refresh(d){
  const {x,y,row,draft}=d;
  let next=document.elementFromPoint(x,y)?.closest(rows);
  if(next&&next.matches('.slimButton')!==draft)next=null;
  if(d.target!==next){
   d.target?.classList.remove('sortTarget');d.target=next;
   if(next&&row!==next)next.classList.add('sortTarget')
  }
  let note='';
  if(next&&next!==row){
   const r=next.getBoundingClientRect(),i=number(row),j=number(next);
   d.below=y>r.top+r.height*.5||y===r.top+r.height*.5&&i<j;
   if(draft&&row.parentElement!==next.parentElement)note=d.below?'移至该站后':'移至该站前';
   if(!draft&&phaseAt(state,i)!==phaseAt(state,j))note='请在设置中跨阶段移动'
  }
  if(d.note.textContent!==note)d.note.textContent=note;
  const gap=d.touch?30:14;
  const xx=Math.max(8,Math.min(x-(d.touch?d.label.offsetWidth/2:-12),innerWidth-d.label.offsetWidth-10));
  const yy=y>gap+d.label.offsetHeight+8?y-d.label.offsetHeight-gap:y+gap;
  d.label.style.transform=`translate3d(${xx}px,${yy}px,0)`;
  // Scroll only the surface being sorted, without letting the host page drift.
  if(!d.frame){
   const s=d.scroller,b=s===document.scrollingElement?{top:0,bottom:innerHeight}:s.getBoundingClientRect();
   const lower=Math.min(innerHeight,b.bottom),upper=Math.max(0,b.top);
   const step=y<upper+38?-1:y>lower-38?1:0;
   if(step&&y>=upper&&y<=lower&&x>=0&&x<innerWidth){
    d.frame=requestAnimationFrame(()=>{
     d.frame=0;if(d!==drag)return;
     const old=s.scrollTop;s.scrollTop+=step*8;
     if(old!==s.scrollTop)refresh(d)
    })
   }
  }
 }
 function finish(commit){
  const d=drag;if(!d)return;
  drag=null;clearTimeout(d.timer);cancelAnimationFrame(d.frame);
  if(!d.active)return;
  skipClick=true;d.label.remove();
  d.row.classList.remove('sortSource');d.target?.classList.remove('sortTarget');
  document.body.classList.remove('stationSorting');
  if(d.row.hasPointerCapture?.(d.id))d.row.releasePointerCapture(d.id);
  if(commit&&d.draft===root.open)place(d.row,d.target,d.below)
 }
 function pick(e){
  skipClick=false;
  if(drag){finish(false);return}
  if(!e.isPrimary||e.button!==0)return;
  const row=source(e.target);if(!row)return;
  const draft=row.matches('.slimButton');
  if((draft?editing.next:state).stations.length<2)return;
  const d=drag={row,draft,id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',
   scroller:draft?$('#setScroll'):compact?$('#board'):document.scrollingElement};
  if(d.touch)d.timer=setTimeout(()=>begin(d),280)
 }
 function track(e,end=false){
  const d=drag;if(!d||d.id!==e.pointerId)return;
  if(!d.active){
   if(end){finish(false);return}
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<(d.touch?9:5))return;
   if(d.touch){finish(false);return}
   begin(d)
  }
  if(!d.active)return;
  d.x=e.clientX;d.y=e.clientY;refresh(d);
  if(end)finish(true)
 }
 document.addEventListener('pointerdown',pick,true);
 document.addEventListener('pointermove',e=>track(e),true);
 document.addEventListener('pointerup',e=>track(e,true),true);
 document.addEventListener('pointercancel',()=>finish(false),true);
 document.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId&&drag.row===e.target)finish(false)},true);
 document.addEventListener('click',e=>{
  if(skipClick&&e.detail){skipClick=false;e.preventDefault();e.stopImmediatePropagation()}
 },true);
 document.addEventListener('keydown',e=>{
  if(drag){
   e.preventDefault();if(e.key==='Escape')finish(false);
   return
  }
  if(!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
  const row=source(e.target);if(!row)return;
  e.preventDefault();
  const next=e.key==='ArrowUp'?row.previousElementSibling:row.nextElementSibling;
  if(next?.matches(rows))place(row,next,false,true)
 },true);
 for(const list of [root,editBox]){
  list.addEventListener('touchmove',e=>{if(drag?.active&&drag.touch&&e.cancelable)e.preventDefault()},{passive:false});
  list.addEventListener('contextmenu',e=>{if(drag?.touch&&source(e.target))e.preventDefault()})
 }
 for(const name of ['blur','resize','pagehide'])window.addEventListener(name,()=>finish(false));
 root.addEventListener('close',()=>finish(false))
})();
