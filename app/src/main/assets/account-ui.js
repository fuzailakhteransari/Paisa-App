(function(root){
 'use strict';
 function initials(user={}){const words=String(user.name||user.email?.split('@')[0]||'').match(/[\p{L}\p{N}]+/gu)||[];return (words.length>1?[words[0],words.at(-1)]:words).map(word=>Array.from(word)[0]).join('').slice(0,2).toLocaleUpperCase()||'G';}
 function image(value){return typeof value==='string'&&value.length<750000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)?value:'';}
 function presentation(s={}){
  const connected=!!s.connected&&!!s.user,conflict=!!s.accountMismatch||!!s.conflicts?.length;
  let kind='local',text='Local mode active',action='';
  if(connected){
   if(s.cloudCleared){kind='review';text='Cloud backup was deleted';action='review';}
   else if(conflict){kind='review';text='Review required';action='review';}
   else if(s.busy){kind='syncing';text='Syncing…';}
   else if(s.offline){kind='offline';text=s.enabled?'Offline — will sync when connected':'Offline · sync paused';}
   else if(s.error){kind='error';text='Sync failed — tap to retry';action=s.enabled?'sync':'setup';}
   else if(!s.enabled){kind='paused';text=s.canResume?'Sync paused':'Sync setup required';action=s.canResume?'resume':'setup';}
   else if(s.dirty||s.saving||!s.lastSyncAt){kind='pending';text='Changes pending';action='sync';}
   else{kind='synced';text='All changes synced';action='sync';}
  }
  return {connected,kind,text,action,initials:initials(s.user||{}),image:connected?image(s.avatar):'',name:s.user?.name||'Google account',email:s.user?.email||''};
 }
 const api={initials,image,presentation};if(typeof module==='object'&&module.exports)module.exports=api;root.PaisaAccount=api;
})(typeof window!=='undefined'?window:globalThis);
