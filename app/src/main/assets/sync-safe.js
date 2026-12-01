(function(root){
 'use strict';
 const S=typeof module==='object'&&module.exports?require('./sync-core.js'):root.PaisaSyncCore;
 const C=typeof module==='object'&&module.exports?require('./finance.js'):root.PaisaCore;
 const clone=S.clone,active=e=>e&&!e.deleted&&!e.duplicateOf&&!e.captureReview&&!e.syncHold;
 const incoming=e=>['income','borrow','receive','refund'].includes(e.kind);
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
 function hash(text){const bytes=new TextEncoder().encode(text),length=bytes.length,total=Math.ceil((length+9)/64)*64,buffer=new Uint8Array(total);buffer.set(bytes);buffer[length]=128;const view=new DataView(buffer.buffer);view.setUint32(total-4,(length*8)>>>0);view.setUint32(total-8,Math.floor(length/536870912));const k=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2],h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],w=new Uint32Array(64),r=(v,n)=>(v>>>n)|(v<<(32-n));for(let offset=0;offset<total;offset+=64){for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=(w[i-16]+(r(a,7)^r(a,18)^(a>>>3))+w[i-7]+(r(b,17)^r(b,19)^(b>>>10)))>>>0;}let [a,b,c,d,e,f,g,z]=h;for(let i=0;i<64;i++){const t1=(z+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+k[i]+w[i])>>>0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c)))>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}[a,b,c,d,e,f,g,z].forEach((v,i)=>h[i]=(h[i]+v)>>>0);}return h.map(v=>v.toString(16).padStart(8,'0')).join('');}

 const sorted=a=>a.sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0),pair=(a,b)=>[a,b].sort().join('|');
 function upsert(list,row){const i=list.findIndex(x=>x.id===row.id);if(i<0)list.push(row);else list[i]=row;return row;}
 function issue(state,kind,details){details=JSON.parse(JSON.stringify(details,(_,v)=>v===undefined?null:v));const signature=S.canonical({kind,...details}),id='review:'+hash(signature),old=state.sync.reviews.find(x=>x.id===id);if(old&&old.signature!==signature)throw Error('Review identity collision. Records were preserved.');return old||upsert(state.sync.reviews,{id,kind,status:'open',signature,...clone(details)});}
 function compatible(a,b){return a.amount===b.amount&&incoming(a)===incoming(b)&&a.kind!=='transfer'&&b.kind!=='transfer'&&a.accountId===b.accountId&&(!a.bank||!b.bank||a.bank==='Bank'||b.bank==='Bank'||a.bank===b.bank);}
 function exact(a,b,fingerprints){if(!compatible(a,b))return false;const fa=fingerprints.get(a.id)||new Set(),fb=fingerprints.get(b.id)||new Set();if([...fa].some(x=>fb.has(x)))return true;return /^[a-z0-9]{6,80}$/i.test(a.reference||'')&&a.reference.toLowerCase()===String(b.reference||'').toLowerCase()&&a.accountId!=='bank:default'&&!a.accountId.endsWith(':unknown')&&Math.abs(a.date-b.date)<=7*86400000;}
 function stripHold(row){const e=clone(row);delete e.syncHold;delete e.syncCandidateFor;return e;}
 const refKeys=['loanId','transferPairId','transferLinkedTo','duplicateOf'];
 function aliases(state){const map=new Map(state.sync.aliases.filter(a=>!a.reversed).map(a=>[a.table+':'+a.id,a.target]));return (table,id)=>{const seen=new Set();while(map.has(table+':'+id)){if(seen.has(id))throw Error('Account/record alias cycle. Records are preserved.');seen.add(id);id=map.get(table+':'+id);}return id;};}
 function remap(state){const target=aliases(state);for(const e of state.entries){for(const key of ['accountId','toAccountId'])if(e[key])e[key]=target('accounts',e[key]);for(const key of refKeys)if(e[key])e[key]=target('entries',e[key]);if(e.cardId)e.cardId=target('bills',e.cardId);if(e.billId)e.billId=target('bills',e.billId);if(e.subId)e.subId=target('subscriptions',e.subId);}for(const b of [...state.bills,...state.subscriptions])if(b.accountId)b.accountId=target('accounts',b.accountId);const seen=new Map();for(const row of state.seen){const entryId=target('entries',row.entryId),old=seen.get(row.fingerprint);if(old&&old!==entryId)throw Error('Captured-payment identity still needs review');seen.set(row.fingerprint,entryId);}state.seen=[...seen].map(([fingerprint,entryId])=>({fingerprint,entryId}));}
 function combine(state,a,b,baseIds=new Set(),force=false){
  if(!compatible(a,b))return false;
  let keep=baseIds.has(a.id)&&!baseIds.has(b.id)?a:baseIds.has(b.id)&&!baseIds.has(a.id)?b:a.id<b.id?a:b,drop=keep===a?b:a;
  const original=clone(drop),other=clone(keep),preferred=keep.userEdited&&!drop.userEdited?keep:drop.userEdited&&!keep.userEdited?drop:keep;
  for(const k of ['kind','loanId','cardId','billId','subId','toAccountId'])if(keep[k]&&drop[k]&&keep[k]!==drop[k]&&keep.userEdited&&drop.userEdited&&!force){issue(state,'repeat',{a:clone(a),b:clone(b),reason:'Same payment identifiers, different payment details',confirmed:true});return false;}
  if(preferred!==keep)for(const k of ['kind','category','person','loanId','cardId','billId','subId','toAccountId','pending','userEdited'])if(Object.hasOwn(preferred,k))keep[k]=clone(preferred[k]);
  for(const k of ['reference','bank','merchantKey','loanId','cardId','billId','subId','person','title','category'])if(!keep[k]&&drop[k])keep[k]=clone(drop[k]);
  if(drop.note&&!(keep.note||'').includes(drop.note)){const note=keep.note?keep.note+'\n'+drop.note:drop.note;if(note.length<=1000)keep.note=note;else issue(state,'metadata',{table:'entries',entityId:keep.id,field:'note',kept:keep.note,options:[keep.note,drop.note],label:keep.title,reason:'Both notes preserved; combined note exceeds the limit'});}
  if(keep.category&&drop.category&&keep.category!==drop.category&&keep.userEdited&&drop.userEdited)issue(state,'metadata',{table:'entries',entityId:keep.id,field:'category',kept:keep.category,options:[keep.category,drop.category].sort(),label:keep.title,reason:'Different categories affect reports and budgets'});
  if(force){delete keep.syncHold;delete keep.syncCandidateFor;}keep.sources=[...new Set([...(keep.sources||[]),...(drop.sources||[]),keep.source,drop.source].filter(Boolean))].sort();keep.pending=!!keep.pending&&!!drop.pending;
  drop.deleted=true;drop.duplicateOf=keep.id;delete drop.syncHold;
  upsert(state.sync.aliases,{id:drop.id,table:'entries',target:keep.id,original,keptBefore:other,keptAfter:clone(keep)});return true;
 }
 function fingerprintMap(...states){const map=new Map();for(const state of states){for(const row of state.seen||[]){if(!map.has(row.entryId))map.set(row.entryId,new Set());map.get(row.entryId).add(row.fingerprint);}for(const e of state.entries||[])if(e.fingerprint){if(!map.has(e.id))map.set(e.id,new Set());map.get(e.id).add('SMS:'+e.fingerprint);}}return map;}
 const identityConflict='Captured identity has incompatible records';
 const differentReferences=(a,b)=>!!a.reference&&!!b.reference&&a.reference.toLowerCase()!==b.reference.toLowerCase();
 const replayFields=['loanId','person','cardId','billId','subId','toAccountId','transferPairId','transferLinkedTo','syncCandidateFor'];
 function pristineSms(row){
  return row?.source==='SMS'&&['expense','income','refund'].includes(row.kind)&&!row.deleted&&!row.duplicateOf&&!row.userEdited&&!row.note&&!row.captureReview
   &&!row.unresolvedTransfer&&!row.creditDate&&!row.originalKind&&!replayFields.some(key=>row[key]);
 }
 function linkedEntries(state){
  return new Set(state.entries.filter(e=>!e.deleted).flatMap(e=>refKeys.map(key=>e[key]).filter(Boolean)));
 }
 function discardReplay(state,drop,keep){
  const original=stripHold(drop);
  drop.deleted=true;drop.duplicateOf=keep.id;delete drop.syncHold;
  upsert(state.sync.aliases,{id:drop.id,table:'entries',target:keep.id,original,keptBefore:clone(keep),keptAfter:clone(keep)});
 }
 function settleDuplicateReviews(state){
  const target=aliases(state);
  let count=0;
  for(const r of state.sync.reviews)if(r.status==='open'&&r.kind==='repeat'&&r.a?.id&&r.b?.id
    &&target('entries',r.a.id)===target('entries',r.b.id)){
   r.status='resolved';
   count++;
  }
  return count;
 }
 function repairSmsReviews(input){
  const state=S.snapshot(input),byId=new Map(state.entries.map(e=>[e.id,e])),linked=linkedEntries(state);
  const excluded=new Set(state.sync.decisions.filter(d=>d.choice==='separate').map(d=>d.pair)),matches=new Map();
  for(const r of state.sync.reviews){
   if(r.status!=='open'||r.kind!=='repeat'||r.reason!==identityConflict||!r.a?.id||!r.b?.id||excluded.has(pair(r.a.id,r.b.id)))continue;
   const a=byId.get(r.a.id),b=byId.get(r.b.id);
   if(!a||!b||a.id===b.id||a.duplicateOf||b.duplicateOf||differentReferences(a,b))continue;
   const eligible=(row,saved)=>pristineSms(row)&&!linked.has(row.id)&&row.amount===saved.amount&&row.date===saved.date
    &&row.kind===saved.kind&&(row.reference||'')===(saved.reference||'');
   const drop=eligible(a,r.a)?a:eligible(b,r.b)?b:null;
   if(!drop)continue;
   const keep=drop===a?b:a;
   if(keep.syncHold||keep.captureReview)continue;
   if(!matches.has(drop.id))matches.set(drop.id,new Set());
   matches.get(drop.id).add(keep.id);
  }
  let copies=0;
  for(const [id,targets] of matches){
   if(targets.size!==1)continue;
   const [keep]=targets;
   if(matches.has(keep))continue;
   discardReplay(state,byId.get(id),byId.get(keep));
   copies++;
  }
  if(!copies)return {state,copies,reviews:0};
  remap(state);
  const reviews=settleDuplicateReviews(state);
  return {state:valid(state),copies,reviews};
 }
 function collapseFreshSms(state,base,local,remote,fp,rejected){
  const localIds=new Set(local.entries.map(e=>e.id)),oldIds=new Set(base.entries.map(e=>e.id)),remoteIds=new Set(remote.entries.map(e=>e.id));
  const linked=linkedEntries(state),byFingerprint=new Map();
  for(const saved of state.entries)if(remoteIds.has(saved.id)&&!saved.duplicateOf&&!saved.syncHold&&!saved.captureReview){
   for(const key of fp.get(saved.id)||[])if(key.startsWith('SMS:')){
    if(!byFingerprint.has(key))byFingerprint.set(key,new Set());
    byFingerprint.get(key).add(saved);
   }
  }
  for(const row of state.entries){
   if(!localIds.has(row.id)||oldIds.has(row.id)||remoteIds.has(row.id)||!pristineSms(row)||linked.has(row.id))continue;
   const candidates=new Set();
   for(const key of fp.get(row.id)||[])for(const saved of byFingerprint.get(key)||[])candidates.add(saved);
   if(candidates.size!==1)continue;
   const [saved]=candidates;
   if(!differentReferences(row,saved)&&!rejected.has(pair(row.id,saved.id))&&(compatible(row,saved)||saved.userEdited||saved.deleted||saved.kind==='transfer'||[...(fp.get(row.id)||[])].some(key=>key.startsWith('SMS:raw:')&&fp.get(saved.id)?.has(key))))discardReplay(state,row,saved);
  }
 }
 function deduplicate(state,base,local,remote){
  const fp=fingerprintMap(base,local,remote,state),groups=new Map(),baseIds=new Set(base.entries.map(e=>e.id)),rejected=new Set(state.sync.decisions.filter(x=>x.choice==='separate').map(x=>x.pair));
  remap(state);
  collapseFreshSms(state,base,local,remote,fp,rejected);
  for(const e of state.entries){if(e.duplicateOf||e.syncHold)continue;const keys=[...[...(fp.get(e.id)||[])].map(x=>'fp:'+x),...(e.reference?['ref:'+String(e.reference).toLowerCase()+':'+e.amount+':'+incoming(e)+':'+e.accountId]:[])];for(const key of keys){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}}
  for(const rows of groups.values()){rows.sort((a,b)=>a.id<b.id?-1:1);for(let i=0;i<rows.length;i++){const a=rows[i];if(a.duplicateOf)continue;for(let j=i+1;j<rows.length;j++){const b=rows[j];if(a.duplicateOf||b.duplicateOf||rejected.has(pair(a.id,b.id)))continue;if(exact(a,b,fp))combine(state,a,b,baseIds);}}}
  // Rebuild source identities before remapping: independent captures may have different IDs.
  const all=[...base.seen,...local.seen,...remote.seen],target=aliases(state),unique=new Map();for(const row of all){const id=target('entries',row.entryId),old=unique.get(row.fingerprint);if(old&&old!==id){const a=state.entries.find(e=>e.id===old),b=state.entries.find(e=>e.id===id);if(a&&b)issue(state,'repeat',{a:clone(a),b:clone(b),reason:'Captured identity has incompatible records',confirmed:false});continue;}unique.set(row.fingerprint,id);}state.seen=[...unique].map(([fingerprint,entryId])=>({fingerprint,entryId}));remap(state);
  const freshLocal=new Set(local.entries.filter(e=>!baseIds.has(e.id)).map(e=>e.id)),freshRemote=new Set(remote.entries.filter(e=>!baseIds.has(e.id)).map(e=>e.id)),buckets=new Map();
  for(const e of state.entries.filter(active)){const key=e.amount+':'+incoming(e)+':'+e.accountId+':'+Math.floor(e.date/86400000);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(e);}
  const proposed=[];for(const rows of buckets.values()){if(rows.length>20)continue;for(let i=0;i<rows.length;i++)for(let j=i+1;j<Math.min(rows.length,i+30);j++){const a=rows[i],b=rows[j],cross=freshLocal.has(a.id)&&freshRemote.has(b.id)||freshLocal.has(b.id)&&freshRemote.has(a.id),mixed=a.source!==b.source&&(a.source==='Manual'||b.source==='Manual');if((a.inboxImport||b.inboxImport)&&differentReferences(a,b)||!cross&&!mixed||rejected.has(pair(a.id,b.id))||!compatible(a,b)||a.kind!==b.kind||Math.abs(a.date-b.date)>180000||!norm(a.merchantKey||a.title)||norm(a.merchantKey||a.title)!==norm(b.merchantKey||b.title))continue;proposed.push([a,b]);}}const counts=new Map();for(const [a,b] of proposed)for(const e of [a,b])counts.set(e.id,(counts.get(e.id)||0)+1);for(const [a,b] of proposed)if(counts.get(a.id)===1&&counts.get(b.id)===1&&state.sync.reviews.filter(r=>r.status==='open').length<100){
   const replay=[a,b].find((row,i)=>row.inboxImport&&pristineSms(row)&&freshLocal.has(row.id)&&freshRemote.has(i===0?b.id:a.id));
   if(replay)replay.syncHold=true;
   issue(state,'repeat',{a:clone(a),b:clone(b),reason:replay?'An imported SMS is held outside totals until you confirm the payment.':'Similar payments; both recorded payments remain counted until you decide',confirmed:false});
  }
  const accounts=state.accounts.filter(a=>!a.deleted&&!a.id.endsWith(':unknown')&&a.id!=='cash'&&a.id!=='bank:default');for(let i=0;i<accounts.length;i++)for(let j=i+1;j<accounts.length;j++){const a=accounts[i],b=accounts[j];if(a.type===b.type&&norm(a.name)===norm(b.name)&&!rejected.has(pair(a.id,b.id)))issue(state,'account',{a:clone(a),b:clone(b),reason:'Similar account names. Confirm identity before combining balances.'});}
  settleDuplicateReviews(state);
 }
 function valueAt(state,r){const row=r.table==='settings'?state.settings:state[r.table]?.find(e=>e.id===r.entityId);if(r.field==='$record')return row??null;if(r.field==='$accounting')return Object.fromEntries(S.MONEY.filter(k=>row&&Object.hasOwn(row,k)).map(k=>[k,row[k]]));return row?.[r.field]??null;}
 function assign(state,r,value){if(r.table==='settings'){state.settings[r.field]=clone(value);return;}let row=state[r.table].find(e=>e.id===r.entityId);if(r.field==='$record'){if(value)upsert(state[r.table],clone(value));return;}if(!row)throw Error('Record changed. Open review again.');if(r.field==='$accounting'){for(const key of S.MONEY)delete row[key];Object.assign(row,clone(value));}else if(value===undefined)delete row[r.field];else row[r.field]=clone(value);}
 function valid(state){return S.validate(state,C);}
 function preserveInvalid(merged,remote){
  try{valid(merged);return merged;}catch{}
  const result=S.snapshot(remote);result.sync=clone(merged.sync);result.seen=clone(merged.seen);const groups=new Map();
  for(const table of S.TABLES)for(const row of merged[table]){const old=remote[table].find(x=>x.id===row.id);if(S.same(row,old))continue;let key=table+':'+row.id;if(table==='entries'){if(['lend','borrow','receive','repay'].includes(row.kind))key='loan:'+norm(row.person);else if(row.billId||row.cardId)key='bill:'+(row.billId||row.cardId);else if(row.kind==='transfer'||row.transferLinkedTo)key='transfer:'+(row.transferLinkedTo||row.id);}else if(table==='bills')key='bill:'+row.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push({table,row:clone(row)});}
  for(const changes of groups.values()){const trial=S.snapshot(result);for(const c of changes)upsert(trial[c.table],c.row);try{valid(trial);for(const c of changes)upsert(result[c.table],c.row);}catch(error){const reason=/loan|repay/i.test(error.message)?'Repayments exceed or do not match the recorded loan. Check the payments and original loan.':/bill/i.test(error.message)?'Payments do not match the recorded bill. Check the bill and payment amounts.':'These linked changes need review before they can be counted.';const r=issue(result,'integrity',{changes,kept:changes.map(c=>({table:c.table,row:clone(result[c.table].find(x=>x.id===c.row.id))})),reason,label:changes.find(c=>c.table==='entries')?.row.title||'Linked records'});for(const c of changes)if(c.table==='entries'&&!c.row.deleted){const held={...clone(c.row),id:remote.entries.some(x=>x.id===c.row.id)?'held:'+hash(r.id+':'+c.row.id):c.row.id,syncHold:true,syncCandidateFor:c.row.id};upsert(result.entries,held);}}}
  // Metadata must never make a broken financial graph publishable.
  valid(result);return result;
 }
 function reconcile(baseInput,localInput,remoteInput){
  const base=S.snapshot(baseInput),local=S.snapshot(localInput),remote=S.snapshot(remoteInput),m=S.merge(base,local,remote,'remote'),state=m.state;
  for(const c of m.conflicts.filter(c=>c.table!=='seen'&&!['createdBy','updatedBy','updatedAt','editVersion'].includes(c.field))){const options=[clone(c.local),clone(c.remote)].sort((a,b)=>S.canonical(a)<S.canonical(b)?-1:1);issue(state,'edit',{table:c.table,entityId:c.id,field:c.field,base:clone(c.base),options,kept:clone(c.remote),label:c.label});}
  deduplicate(state,base,local,remote);const safe=preserveInvalid(state,remote);for(const r of safe.sync.reviews)if(r.status==='open'&&safe.sync.decisions.some(d=>d.id===r.id&&d.signature===r.signature&&!d.disputed))r.status='resolved';
  sorted(safe.sync.reviews);sorted(safe.sync.aliases);sorted(safe.sync.decisions);return {state:valid(safe),reviews:safe.sync.reviews.filter(r=>r.status==='open'),combined:safe.sync.aliases.filter(a=>!a.reversed&&a.table==='entries').length};
 }
 function resolve(input,id,choice,edited){const state=S.snapshot(input),r=state.sync.reviews.find(x=>x.id===id&&x.status==='open');if(!r)throw Error('This review changed. Refresh and try again.');
  if(choice==='dismiss'&&['edit','metadata','repeat','account'].includes(r.kind)){}
  else if(r.kind==='edit'||r.kind==='metadata'){if(!S.same(valueAt(state,r),r.kept))throw Error('This record changed after review opened. Sync and review the latest values.');if(!['first','second'].includes(choice))throw Error('Choose one of the displayed values');assign(state,r,r.options[choice==='first'?0:1]);}
  else if(r.kind==='repeat'){const a=state.entries.find(x=>x.id===r.a.id),b=state.entries.find(x=>x.id===r.b.id);if(!a||!b||!S.same(stripHold(a),stripHold(r.a))||!S.same(stripHold(b),stripHold(r.b)))throw Error('These payments changed. Sync before reviewing them.');const held=[a,b].find(e=>e.syncHold&&e.inboxImport&&pristineSms(e));if(choice==='same'){if(held&&compatible(a,b))discardReplay(state,held,held===a?b:a);else if(!combine(state,a,b,new Set(),true))throw Error('Different payment accounts, amounts or directions. Review details first.');remap(state);}else if(choice==='separate'){if(held)delete held.syncHold;}else throw Error('Choose same payment or two payments');}
  else if(r.kind==='account'){const a=state.accounts.find(x=>x.id===r.a.id),b=state.accounts.find(x=>x.id===r.b.id);if(!S.same(a,r.a)||!S.same(b,r.b))throw Error('Account balances changed. Sync and reopen this review.');if(choice==='separate'){}else if(['first','second'].includes(choice)){const selected=clone(choice==='first'?a:b),keep=a.id<b.id?a:b,drop=keep===a?b:a,before=clone(keep);for(const key of S.FIELDS.accounts.split(' '))if(key!=='id')delete keep[key];Object.assign(keep,selected,{id:before.id,deleted:false});upsert(state.sync.aliases,{id:drop.id,table:'accounts',target:keep.id,original:clone(drop),keptBefore:before,keptAfter:clone(keep)});drop.deleted=true;remap(state);}else throw Error('Choose which account balance to retain, or keep accounts separate');}
  else if(r.kind==='integrity'){if(choice==='apply'||choice==='edit'){for(let i=0;i<r.changes.length;i++){const c=r.changes[i],before=r.kept[i];if(!S.same(state[c.table].find(x=>x.id===c.row.id&&!x.syncHold)??null,before.row))throw Error('Related records changed. Sync and review again.');upsert(state[c.table],choice==='edit'&&edited&&c.table==='entries'?{...clone(c.row),...clone(edited),id:c.row.id}:clone(c.row));}}else if(choice!=='keep')throw Error('Choose recorded data or review the pending change');for(const e of state.entries)if(e.syncHold&&r.changes.some(c=>c.row.id===e.syncCandidateFor))e.deleted=true;}
  else if(r.kind==='recovery'){const current=state[r.table].find(x=>x.id===r.entityId);if(choice==='restore'){if(current&&!current.deleted)throw Error('This record has already changed. Review its current details.');upsert(state[r.table],clone(r.row));}else if(choice!=='keep')throw Error('Choose restore record or keep deleted');}
  else throw Error('Unsupported review item. Update Paisa.');
  for(const pending of state.sync.reviews)if(pending.kind==='integrity'&&pending.status==='open'&&pending.changes.every(c=>c.table==='entries'&&!state.entries.some(e=>e.syncHold&&e.syncCandidateFor===c.row.id)&&state.entries.some(e=>e.id===c.row.id&&(active(e)||e.duplicateOf)))){pending.status='resolved';upsert(state.sync.decisions,{id:pending.id,signature:pending.signature,choice:'resolved-payment'});}r.status='resolved';upsert(state.sync.decisions,{id:r.id,signature:r.signature,choice,pair:r.a&&r.b?pair(r.a.id,r.b.id):''});valid(state);return state;
 }
 function linkBankAccounts(input,sourceId,destinationId){
  const state=S.snapshot(input);
  const source=state.accounts.find(a=>a.id===sourceId),destination=state.accounts.find(a=>a.id===destinationId);
  if(!source||!destination||source.deleted||destination.deleted||source.type!=='bank'||destination.type!=='bank'||sourceId===destinationId||[sourceId,destinationId].includes('bank:default'))throw Error('Choose two active entries for the same bank account.');
  const keep=sourceId<destinationId?source:destination,drop=keep===source?destination:source;
  const original=clone(drop),keptBefore=clone(keep);
  const sourceDate=Number.isSafeInteger(source.snapshot)?source.snapshotAt||0:source.openingAt||0;
  const destinationDate=Number.isSafeInteger(destination.snapshot)?destination.snapshotAt||0:destination.openingAt||0;
  const balance=sourceDate>destinationDate?source:destination;
  const retained=clone(destination);
  for(const key of ['opening','openingAt','snapshot','snapshotAt']){
   if(Object.hasOwn(balance,key))retained[key]=balance[key];else delete retained[key];
  }
  retained.id=keep.id;
  upsert(state.accounts,retained);
  drop.deleted=true;
  const moves=[];
  for(const table of ['entries','bills','subscriptions'])for(const row of state[table]){
   const fields=(table==='entries'?['accountId','toAccountId']:['accountId']).filter(key=>row[key]===drop.id);
   if(fields.length)moves.push({table,id:row.id,fields});
  }
  upsert(state.sync.aliases,{id:drop.id,table:'accounts',target:keep.id,original,keptBefore,keptAfter:clone(retained),bankLink:true,moves,linkVersion:(state.sync.aliases.find(a=>a.id===drop.id)?.linkVersion||0)+1});
  remap(state);
  for(const row of state.entries)if(row.accountId===retained.id)row.account=retained.name;
  for(const review of state.sync.reviews)if(review.kind==='account'&&[sourceId,destinationId].includes(review.a?.id)&&[sourceId,destinationId].includes(review.b?.id))review.status='resolved';
  return valid(state);
 }
 function undoCombine(input,id){
  const s=S.snapshot(input),a=s.sync.aliases.find(x=>x.id===id&&!x.reversed);
  if(!a)throw Error('No consolidation to undo');
  const kept=s[a.table].find(x=>x.id===a.target),drop=s[a.table].find(x=>x.id===a.id);
  if(!S.same(kept,a.keptAfter)||!drop?.deleted)throw Error('These records changed after combining. Review them instead of overwriting later edits.');
  if(a.bankLink){
   for(const move of a.moves){
    const row=s[move.table].find(x=>x.id===move.id);
    if(!row||move.fields.some(key=>row[key]!==a.target))throw Error('Payment accounts changed after linking. Review those entries first.');
    for(const key of move.fields)row[key]=a.id;
   }
   for(const row of s.entries){
    if(row.accountId===a.id)row.account=a.original.name;
    if(row.accountId===a.target)row.account=a.keptBefore.name;
   }
  }
  upsert(s[a.table],clone(a.keptBefore));upsert(s[a.table],clone(a.original));a.reversed=true;
  if(a.bankLink)a.linkVersion=(a.linkVersion||0)+1;
  for(const row of s.seen)if(a.original.fingerprint&&row.fingerprint==='SMS:'+a.original.fingerprint)row.entryId=a.original.id;
  upsert(s.sync.decisions,{id:'split:'+a.id,choice:'separate',pair:pair(a.id,a.target)});valid(s);return s;
 }
 function recover(current,backup){const state=S.snapshot(current),old=S.snapshot(backup);for(const table of S.TABLES)for(const row of old[table]){const existing=state[table].find(x=>x.id===row.id);if(!existing)state[table].push(clone(row));else if(existing.deleted&&!row.deleted)issue(state,'recovery',{table,entityId:row.id,row:clone(row),label:row.title||row.name,reason:'Explicitly restore this deleted record from backup'});}state.seen=[...new Map([...state.seen,...old.seen].map(x=>[x.fingerprint,x])).values()];return reconcile(current,state,current).state;}
 function incomingSnapshot(raw){if(raw.version!==3||raw.sync?.format>2)throw Error('Update Paisa to continue syncing safely.');const top=new Set(['version','sync','entries','accounts','bills','subscriptions','rules','seen','settings','createdAt']);for(const key of Object.keys(raw))if(!top.has(key))throw Error('This cloud copy has unsupported shared data. Update Paisa before syncing.');for(const table of S.TABLES){const allowed=new Set(S.FIELDS[table].split(' '));for(const row of raw[table]||[])for(const key of Object.keys(row))if(!allowed.has(key))throw Error('This cloud copy has unsupported payment fields. Update Paisa before syncing.');}return valid(raw);}
 const api={hash,reconcile,resolve,linkBankAccounts,undoCombine,recover,incomingSnapshot,repairSmsReviews,open:s=>(s.sync?.reviews||[]).filter(x=>x.status==='open')};if(typeof module==='object'&&module.exports)module.exports=api;root.PaisaSafeSync=api;
})(typeof window==='undefined'?globalThis:window);
