// Only a verified Google identity may choose the image URL. Never proxy arbitrary URLs.
export function googlePicture(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&url.hostname.endsWith('.googleusercontent.com')&&url.href.length<=2048?url.href:'';}catch{return '';}}
export function profileName(value){return String(value||'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,160);}
export async function avatarData(picture,fetchImage=fetch){
 const url=googlePicture(picture);if(!url)return '';
 const reply=await fetchImage(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!reply.ok)throw Error('Profile photo unavailable');
 const reader=reply.body.getReader(),chunks=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>512*1024){await reader.cancel();throw Error('Profile photo too large');}chunks.push(part.value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const mime=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'image/webp':'';
 if(!mime)throw Error('Unsupported profile photo');let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return 'data:'+mime+';base64,'+btoa(binary);
}
