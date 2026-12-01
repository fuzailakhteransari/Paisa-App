import Finance from './finance-core.cjs';
import Sync from './sync-core.cjs';
const MAX=16*1024*1024;
export async function decodeSnapshot(encoded){
 let bytes;try{bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));}catch{throw Object.assign(Error('Invalid cloud encoding'),{status:400});}
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),chunks=[];let count=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>MAX){await reader.cancel();throw Error('Cloud copy exceeds the decoded size limit');}chunks.push(value);}}finally{reader.releaseLock();}
 const plain=new Uint8Array(count);let offset=0;for(const c of chunks){plain.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder().decode(plain));
}
export function validateShared(raw,protocol){
 if(raw.version!==3||raw.sync?.format>2||raw.sync?.format===2&&protocol<2)throw Object.assign(Error('Update Paisa to continue syncing safely. Local records are preserved.'),{status:426});
 const top=new Set(['version','sync','entries','accounts','bills','subscriptions','rules','seen','settings','createdAt']);for(const key of Object.keys(raw))if(!top.has(key))throw Object.assign(Error('Unsupported shared schema. Update Paisa before syncing.'),{status:426});
 for(const table of Sync.TABLES){if(!Array.isArray(raw[table]))throw Object.assign(Error('Incomplete cloud workspace'),{status:400});const allowed=new Set(Sync.FIELDS[table].split(' '));for(const row of raw[table])for(const key of Object.keys(row))if(!allowed.has(key))throw Object.assign(Error('Unsupported shared payment fields. Update Paisa.'),{status:426});}
 try{return Sync.validate(raw,Finance);}catch(e){throw Object.assign(Error(e.message),{status:400});}
}
export function protectPrevious(before,after){
 for(const table of Sync.TABLES){const ids=new Set(after[table].map(r=>r.id));for(const row of before[table])if(!ids.has(row.id))throw Object.assign(Error('A known record is missing without an explicit deletion. Records were preserved; recover or merge before syncing.'),{status:409});}
 const old=before.entries.filter(r=>!r.deleted&&!r.duplicateOf&&!r.syncHold),next=new Map(after.entries.map(r=>[r.id,r])),removed=old.filter(r=>next.get(r.id)?.deleted&&!next.get(r.id)?.duplicateOf&&!next.get(r.id)?.transferLinkedTo);
 const approved=new Set((after.sync?.approvals||[]).flatMap(a=>a.ids||[]));if(removed.length>Math.max(25,Math.ceil(old.length*.1))&&!removed.every(r=>approved.has(r.id)))throw Object.assign(Error('This unusually large deletion needs an explicit bulk action or recovery review. Cloud records were preserved.'),{status:409});
}
