// Safe orchestration around the existing authentication, transport and snapshot engine.
export function installSafeSync(Client){
 const S=window.PaisaSyncCore,C=window.PaisaCore,Safe=window.PaisaSafeSync,copy=S.clone;
 const empty=()=>S.snapshot(C.normalize({version:3,entries:[]})),upsert=(a,v)=>{const i=a.findIndex(x=>x.id===v.id);if(i<0)a.push(v);else a[i]=v;};
 const previous={boot:Client.prototype.boot,status:Client.prototype.status,saveMeta:Client.prototype.saveMeta,saveLocal:Client.prototype.saveLocal};
 Client.prototype.boot=async function(){this.safeReady=false;await previous.boot.call(this);this.meta.deviceId||=crypto.randomUUID();this.recoveryIndex=await this.get('sync','recoveries:'+this.meta.key)||[];this.safeReady=true;await this.saveMeta();if(this.meta.enabled)setTimeout(()=>this.run(),0);return this;};
 Client.prototype.isDirty=function(){if(!this.base)return false;if(this._dirtyData===this.data&&this._dirtyBase===this.base)return this._dirtyValue;this._dirtyData=this.data;this._dirtyBase=this.base;return this._dirtyValue=!S.same(S.snapshot(this.data),this.base.state);};
 Client.prototype.reconcileSafe=async function(base,local,remote){if((local.entries?.length||0)+(remote.entries?.length||0)<500||typeof Worker!=='function')return Safe.reconcile(base,local,remote).state;return new Promise((resolve,reject)=>{const worker=new Worker(new URL('./sync-worker.js',import.meta.url)),id=crypto.randomUUID();let settled=false;const finish=(error,state)=>{if(settled)return;settled=true;worker.terminate();error?reject(Error(error)):resolve(state);};worker.onmessage=e=>{if(e.data.id===id)finish(e.data.error,e.data.state);};worker.onerror=()=>{if(settled)return;try{finish(null,Safe.reconcile(base,local,remote).state);}catch(error){finish(error.message);}};worker.postMessage({id,base,local,remote});});};
 Client.prototype.status=function(){const s=previous.status.call(this),reviews=Safe.open(this.data);return {...s,reviews,conflicts:reviews,summary:this.meta.summary||null,cloudCleared:!!this.meta.cloudCleared,recovery:(this.recoveryIndex||[]).map(({state,...r})=>r),paused:!!this.meta.paused,safetyAvailable:!!this.recoveryIndex?.length||s.safetyAvailable};};
 Client.prototype.saveMeta=async function(){await previous.saveMeta.call(this);if(this.writable&&this.owner&&this.owner===this.user?.id)await this.put('sync','account-meta:'+this.owner,{lastSyncAt:this.meta.lastSyncAt,backupAt:this.meta.backupAt,head:this.head,generation:this.meta.generation,summary:this.meta.summary,syncConsent:this.meta.syncConsent});};
 Client.prototype.saveLocal=function(input){const state=copy(input),device=this.meta.deviceId||'web';for(const table of S.TABLES)for(const row of S.rows(state[table])){const old=S.rows(this.data[table]).find(r=>r.id===row.id),without=r=>{const v=copy(r);for(const key of ['createdBy','updatedBy','editVersion','updatedAt'])delete v[key];return v;};if(!old||!S.same(without(row),without(old))){row.createdBy=old?.createdBy||device;row.updatedBy=device;row.editVersion=(old?.editVersion||0)+1;row.updatedAt=Date.now();}}return previous.saveLocal.call(this,state);};
 Client.prototype.takeRecovery=async function(reason,pinned=false){
  if(!this.writable)return;await this.flush();const key=this.meta.key,owner=this.owner||this.user?.id||'',id='recovery:'+crypto.randomUUID(),now=Date.now(),index=await this.get('sync','recoveries:'+key)||[],record={id,owner,created:now,reason,pinnedUntil:pinned?now+30*86400000:0};index.unshift(record);const keep=index.filter((r,i)=>i<5||r.pinnedUntil>now),removed=index.filter(r=>!keep.includes(r));await this.transaction((w,s)=>{s.put({state:copy(this.data),owner},id);s.put(keep,'recoveries:'+key);for(const r of removed)s.delete(r.id);});this.recoveryIndex=keep;
 };
 Client.prototype.commitLocal=async function(state){this.assertEditable();this.replacing=true;try{await this.flush();const next=S.compose(this.data,state);S.validate(next,C);await this.put('workspace',this.meta.key,{state:next,owner:this.owner,email:this.boundEmail});this.data=next;this.channel?.postMessage({key:this.meta.key});}finally{this.replacing=false;this.emit();}};
 Client.prototype.finishPending=async function(){
  const uid=this.user?.id,runGeneration=this.generation,workspace=this.meta.key;if(!uid)return true;let pending=await this.get('sync','pending:'+uid);if(!pending&&this.owner&&this.owner!==uid)throw Error('Pending workspace belongs to another account');if(!pending)return true;
  if(pending.head&&!pending.ack)pending.ack=pending.head;const uploaded=pending.uploaded;if(!uploaded)throw Error('Pending sync data needs recovery. Local records were preserved.');
  if(!pending.ack){const ack=await this.request('operation.status&id='+encodeURIComponent(pending.operationId));if(!ack.committed){await this.transaction((w,s)=>s.delete('pending:'+uid));return true;}pending.ack=ack;await this.put('sync','pending:'+uid,pending);}
  this.replacing=true;try{await this.flush();const current=copy(this.data),rebased=await this.reconcileSafe(pending.before,S.snapshot(current),uploaded),next=S.compose(current,rebased),head=pending.ack,oldKey=this.meta.key,newKey='user:'+uid;next.settings.syncPreference='google';S.validate(next,C);if(this.generation!==runGeneration||this.user?.id!==uid||this.meta.key!==workspace)throw Error('Account changed while sync was finishing. Records remain saved in their original workspace.');const base={owner:uid,state:uploaded,revision:head.revision,generation:head.generation},meta={...this.meta,key:newKey,enabled:true,paused:false,syncConsent:2,lastSyncAt:Date.now(),backupAt:head.updated||0,generation:head.generation||this.meta.generation,head,error:'',cloudCleared:false,claiming:false};
   if(pending.summary){const uploadedIds=new Set(uploaded.entries.map(e=>e.id)),extra=C.active(current.entries).filter(e=>!uploadedIds.has(e.id)&&!pending.before.entries.some(b=>b.id===e.id)).length;meta.summary={...pending.summary,deviceCount:pending.summary.deviceCount+extra,activeCount:C.active(rebased.entries).length,reviewCount:Safe.open(rebased).length};}
   await this.transaction((w,s)=>{if(oldKey==='local')w.put({state:current,owner:uid,email:this.user.email},oldKey);w.put({state:next,owner:uid,email:this.user.email},newKey);s.put(base,'base:'+uid);s.delete('pending:'+uid);s.delete('conflict:'+uid);s.put(meta,'meta');});this.data=next;this.meta=meta;this.head=head;this.owner=uid;this.boundEmail=this.user.email;this.base=base;this.conflict=null;this.cached=null;this.error='';this.recoveryIndex=await this.get('sync','recoveries:'+newKey)||this.recoveryIndex||[];if(oldKey!==newKey&&this.recoveryIndex.length)await this.put('sync','recoveries:'+newKey,this.recoveryIndex);this.channel?.postMessage({key:newKey});
  }finally{this.replacing=false;this.emit();}return true;
 };
 Client.prototype.publish=async function(candidate,head,before,summary){
  const uid=this.user.id,operationId=crypto.randomUUID(),pending={owner:uid,operationId,before,uploaded:candidate,...(summary?{summary}:{})};await this.put('sync','pending:'+uid,pending);if(!this.owner){this.replacing=true;try{await this.flush();const key='user:'+uid,nextMeta={...this.meta,key,claiming:true};await this.transaction((w,s)=>{w.put({state:this.data,owner:uid,email:this.user.email},this.meta.key);w.put({state:this.data,owner:uid,email:this.user.email},key);s.put(nextMeta,'meta');});this.meta=nextMeta;this.owner=uid;this.boundEmail=this.user.email;}finally{this.replacing=false;this.emit();}}this.uploadOperation=operationId;
  try{pending.ack=head.revision&&S.same(candidate,before)&&S.same(candidate,this.base?.state)?head:await this.upload(candidate,head.revision,this.generation);await this.put('sync','pending:'+uid,pending);await this.finishPending();}finally{this.uploadOperation='';}
 };
 Client.prototype.run=async function(ignored='',fromAction=false){
  if(!this.safeReady||this.acting&&!fromAction||!this.writable||this.busy||!this.user||!this.meta.enabled||this.meta.paused||this.owner&&this.owner!==this.user.id||!navigator.onLine)return;this.busy=true;this.emit();const generation=this.generation;
  try{for(let attempt=0;attempt<3;attempt++){try{
   await this.session();if(!this.user||!this.meta.enabled||this.owner&&this.owner!==this.user.id||generation!==this.generation)return;await this.flush();await this.finishPending();const uid=this.user.id,head=await this.request('meta');this.head=head;const first=!this.base||this.base.owner!==uid;
   if(!head.revision&&head.clearedAt&&!this.meta.allowReset){this.meta.enabled=false;this.meta.cloudCleared=true;throw Error('Cloud backup was intentionally deleted. Local records stay here. Choose Back up again to create a new copy.');}
   if(!first&&this.meta.generation&&head.generation!==this.meta.generation&&!this.meta.allowReset)throw Error('The cloud workspace was reset. Review before backing up again.');this.meta.generation=head.generation;
   const local=S.snapshot(this.data),base=first?empty():this.base.state;let remote;
   if(!first&&head.revision===this.base.revision){remote=base;if(S.same(local,base)){this.meta.lastSyncAt=Date.now();this.error='';return;}}else remote=head.revision?await this.readRemote(head.revision):empty();
   if(generation!==this.generation)return;const candidate=await this.reconcileSafe(first?empty():base,local,remote);if(generation!==this.generation||this.user?.id!==uid)return;upsert(candidate.sync.devices,{id:this.meta.deviceId,name:'Web browser'});S.validate(candidate,C);
   let summary;if(first){await this.takeRecovery('Before first account merge',true);if(head.revision)await this.request('pin',{revision:head.revision,reason:'Before first account merge'});const known=new Set([...local.sync.aliases,...remote.sync.aliases].map(a=>a.id));summary={deviceCount:C.active(local.entries).length,cloudCount:C.active(remote.entries).length,duplicatesMerged:candidate.sync.aliases.filter(a=>!a.reversed&&!known.has(a.id)&&a.table==='entries').length,at:Date.now()};}
   if(S.same(candidate,remote)&&head.revision){const pending={owner:uid,before:local,uploaded:candidate,ack:head,...(summary?{summary}:{})};await this.put('sync','pending:'+uid,pending);await this.finishPending();}else await this.publish(candidate,head,local,summary);
   this.error='';delete this.meta.allowReset;this.offline=false;return;
  }catch(e){if(e.status===409&&attempt<2&&!e.message.includes('missing without')&&!e.message.includes('unusually large'))continue;throw e;}}}
  catch(error){if(generation===this.generation){this.error=error.message;this.offline=!navigator.onLine;}}
  finally{this.busy=false;await this.saveMeta();this.emit();if(!this.error&&this.status().dirty&&this.meta.enabled){clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(),1800);}}
 };
 Client.prototype.repairSmsReviews=async function(expected){
  this.assertEditable();
  if(this.busy||this.acting)throw Error('Wait for the current sync to finish');
  this.acting=true;
  try{
   await this.flush();
   const current=S.snapshot(this.data);
   if(Safe.hash(S.canonical(current))!==expected)throw Error('Records changed. Preview the repair again.');
   const result=Safe.repairSmsReviews(current);
   if(result.copies){
    await this.takeRecovery('Before repairing repeated SMS');
    await this.commitLocal(S.compose(this.data,result.state));
    if(this.meta.enabled)await this.run('',true);
   }
   return {reviews:result.reviews};
  }finally{this.acting=false;this.emit();}
 };
 Client.prototype.resolveReview=async function(id,choice,edited){this.assertEditable();if(this.busy||this.acting)throw Error('Wait for the current sync to finish');this.acting=true;try{await this.takeRecovery('Before resolving a review');const next=Safe.resolve(this.data,id,choice,edited);await this.commitLocal(next);if(this.meta.enabled)await this.run('',true);}finally{this.acting=false;this.emit();}};
 Client.prototype.linkBankAccounts=async function(sourceId,destinationId){
  this.assertEditable();
  if(this.busy||this.acting)throw Error('Wait for the current sync to finish');
  this.acting=true;
  try{
   await this.takeRecovery('Before linking bank accounts',true);
   const next=Safe.linkBankAccounts(this.data,sourceId,destinationId);
   await this.commitLocal(next);
   if(this.meta.enabled)await this.run('',true);
  }finally{this.acting=false;this.emit();}
 };
 Client.prototype.undoCombine=async function(id){this.assertEditable();if(this.busy||this.acting)throw Error('Wait for the current sync to finish');this.acting=true;try{await this.takeRecovery('Before undoing consolidation',true);await this.commitLocal(Safe.undoCombine(this.data,id));if(this.meta.enabled)await this.run('',true);}finally{this.acting=false;this.emit();}};
 Client.prototype.recoverLocal=async function(id){this.assertEditable();if(this.busy||this.acting)throw Error('Wait for the current sync to finish');const snapshot=await this.get('sync',id);if(!snapshot||snapshot.owner!==(this.owner||this.user?.id||''))throw Error('This recovery copy belongs to another workspace');this.acting=true;try{await this.takeRecovery('Before recovering local records',true);await this.commitLocal(Safe.recover(this.data,snapshot.state));if(this.meta.enabled)await this.run('',true);}finally{this.acting=false;this.emit();}};
 Client.prototype.performAction=async function(action,revision=0){
  if(action==='connect')return this.startSignIn(document.getElementById('googleSignInMount'));
  if(['sync','resume','upload','new'].includes(action)||action==='restore'&&!revision){this.meta.enabled=true;this.meta.paused=false;this.meta.syncConsent=2;await this.saveMeta();return this.run('',true);}
  if(action==='dismissSummary'){delete this.meta.summary;await this.saveMeta();return;}
  if(action==='pause'){this.meta.enabled=false;this.meta.paused=true;await this.saveMeta();return;}
  if(action==='disconnect'){
   if(!confirm('Sign out of Google? Cloud sync stops. Your records and unsynced changes remain on this device.'))return;await this.takeRecovery('Before signing out',true);this.generation++;clearTimeout(this.timer);this.meta.enabled=false;this.meta.signedOut=true;this.error='';this.data.settings.syncPreference='local';await this.saveLocal(this.data);await this.saveMeta();try{await this.request('logout',{});}catch{}this.user=null;this.avatar=null;window.google?.accounts?.id?.disableAutoSelect?.();await this.saveMeta();return;
  }
  await this.session();if(!this.user)throw Error('Connect Google first');await this.flush();const uid=this.user.id,head=await this.request('meta');this.head=head;
  if(action==='pair.approve'){if(!this.pairId||!this.pairInfo)throw Error('The phone connection link expired');if(!confirm('Connect the phone showing code '+this.pairInfo.code+' to '+this.user.email+'? Paisa will automatically back up and combine this account’s records. Approve only a phone you started connecting.'))return;await this.request('pair.approve',{id:this.pairId});this.pairInfo={...this.pairInfo,approved:true};return;}
  if(action==='switch'||action==='openCached'){
   if(!confirm('Open records for '+this.user.email+'? The current workspace and its unsynced changes stay saved separately on this device.'))return;await this.takeRecovery('Before switching account',true);this.generation++;this.replacing=true;try{await this.flush();const saved=await this.get('workspace','user:'+uid),accountMeta=await this.get('sync','account-meta:'+uid)||{},state=saved?C.normalize(saved.state):C.normalize({version:3,entries:[]});this.meta={...accountMeta,key:'user:'+uid,deviceId:this.meta.deviceId,user:this.user,enabled:true,paused:false,syncConsent:2,error:''};await this.transaction((w,s)=>{w.put({state,owner:uid,email:this.user.email},this.meta.key);s.put(this.meta,'meta');});this.owner=uid;this.boundEmail=this.user.email;this.data=state;this.head=accountMeta.head||head;this.error='';await this.loadAccountFiles();this.cached=null;this.recoveryIndex=await this.get('sync','recoveries:'+this.meta.key)||[];}finally{this.replacing=false;this.emit();}return this.run('',true);
  }
  if(this.owner&&this.owner!==uid)throw Error('Open this account’s separate workspace first.');
  if(action==='backupAgain'){if(!confirm('The earlier cloud backup was deleted. Create a new cloud backup from this device’s current records for '+this.user.email+'?'))return;this.meta.allowReset=true;this.meta.enabled=true;this.meta.paused=false;return this.run('',true);}
  if(action==='delete'){if(!confirm('Delete this account’s Paisa cloud copies, recovery history and device sessions? Local workspaces remain on their devices.'))return;await this.request('delete',{revision:head.revision});this.generation++;this.user=null;this.avatar=null;this.meta.enabled=false;this.meta.signedOut=true;this.data.settings.syncPreference='local';this.head={revision:0,history:[]};this.meta.backupAt=0;this.error='';await this.saveLocal(this.data);await this.saveMeta();return;}
  if(action==='recover'||action==='restore'){const target=await this.readRemote(revision||head.revision);await this.takeRecovery('Before recovering cloud records',true);if(head.revision)await this.request('pin',{revision:head.revision,reason:'Before recovering records'});await this.commitLocal(Safe.recover(this.data,target));if(this.meta.enabled)return this.run('',true);return;}
  if(action==='rollback'||action==='replace'){
   const latest=await this.readRemote(head.revision),target=action==='rollback'?await this.readRemote(revision):S.snapshot(this.data);if(latest.sync.aliases.some(a=>!a.reversed&&!target.sync.aliases.some(b=>a.id===b.id&&!b.reversed)))throw Error('This recovery point predates a consolidation. Recover missing records or undo that consolidation first.');if(!confirm('Roll back this workspace on every connected device? Newer records may be removed. A recovery point will be protected first.'))return;await this.takeRecovery('Before full rollback',true);await this.request('pin',{revision:head.revision,reason:'Before full rollback'});const candidate=S.snapshot(target),removed=[];for(const table of S.TABLES)for(const row of latest[table])if(!candidate[table].some(e=>e.id===row.id)){candidate[table].push({...copy(row),deleted:true});if(table==='entries')removed.push(row.id);}candidate.sync.approvals.push({id:crypto.randomUUID(),action:'full-rollback',ids:removed});S.validate(candidate,C);this.meta.generation=head.generation;await this.publish(candidate,head,S.snapshot(this.data));return;
  }
  throw Error('Unknown cloud action');
 };
}
