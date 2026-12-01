// Only test tooling downloads this pinned dependency; it is never packaged in Paisa.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const directory=path.resolve(process.argv[2]||path.join(__dirname,'../.cache/testlibs'));
(async()=>{
 await fs.mkdir(directory,{recursive:true});const file=path.join(directory,'json-20240303.jar');let bytes;
 try{bytes=await fs.readFile(file);}catch(error){if(error.code!=='ENOENT')throw error;const reply=await fetch('https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar');if(!reply.ok)throw Error('JSON-java test dependency unavailable: '+reply.status);bytes=Buffer.from(await reply.arrayBuffer());}
 if(crypto.createHash('sha256').update(bytes).digest('hex')!=='3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed')throw Error('JSON-java test dependency checksum mismatch');
 await fs.writeFile(file,bytes);
})().catch(error=>{console.error(error.message);process.exitCode=1;});
