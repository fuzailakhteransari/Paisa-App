importScripts('./finance.js','./sync-core.js','./sync-safe.js');
self.onmessage=event=>{try{const {id,base,local,remote}=event.data;self.postMessage({id,state:PaisaSafeSync.reconcile(base,local,remote).state});}catch(error){self.postMessage({id:event.data.id,error:error.message});}};
