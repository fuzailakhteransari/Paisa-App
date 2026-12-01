const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{D1,hash}=require('./cloud-storage.test.cjs'),A=require('../app/src/main/assets/account-ui.js');
async function test(){
 const {rpc}=await import('../cloud/storage-rpc.mjs'),{handlePaisa}=await import('../cloud/paisa-api.mjs'),{googlePicture,profileName,avatarData}=await import('../cloud/profile.mjs');
 let checks=0;const check=(v,m)=>{assert(v,m);checks++;};
 const connected={connected:true,user:{id:'alice',name:'Alice Example',email:'alice@example.test'},enabled:true,lastSyncAt:1000};
 for(const [changes,kind] of [[{connected:false},'local'],[{},'synced'],[{busy:true},'syncing'],[{dirty:true},'pending'],[{saving:true},'pending'],[{lastSyncAt:0},'pending'],[{offline:true},'offline'],[{error:'Unavailable'},'error'],[{conflicts:[{}]},'review'],[{accountMismatch:true},'review'],[{enabled:false},'paused']])check(A.presentation({...connected,...changes}).kind===kind,'accurate account state: '+kind);
 check(A.initials(connected.user)==='AE'&&A.initials({name:'Alice'})==='A','initials use authenticated identity');
 check(A.image('https://example.test/avatar')===''&&A.image('data:image/svg+xml;base64,abcd')==='','only local raster avatars render');
 for(const url of ['http://lh3.googleusercontent.com/x','https://googleusercontent.com.evil.test/x','https://localhost/x','https://lh3.googleusercontent.com:444/x','https://user:pass@lh3.googleusercontent.com/x'])check(!googlePicture(url),'reject untrusted photo destination');
 check(profileName('Alice\nExample')==='AliceExample','profile name removes controls');
 const photo='https://lh3.googleusercontent.com/synthetic-avatar',png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
 check((await avatarData(photo,async(url,options)=>{check(url===photo&&options.redirect==='error','bounded Google photo request rejects redirects');return new Response(png);})).startsWith('data:image/png;base64,'),'profile photo encoded locally');
 await assert.rejects(()=>avatarData(photo,async()=>new Response('not an image')));checks++;
 await assert.rejects(()=>avatarData(photo,async()=>new Response(new Uint8Array(512*1024+1))));checks++;
 const db=new D1(await fs.readFile(path.join(__dirname,'../cloud/schema.sql'),'utf8'));let imageRequests=0;
 const deps={origin:'https://paisa.test',clientId:'test-client',secret:'test-only-session-secret-more-than-32-characters',storage:p=>rpc(db,p),verifyGoogle:async raw=>JSON.parse(raw),fetchImage:async()=>{imageRequests++;return new Response(png);}};
 async function login(id,name,picture){const initial=await handlePaisa(new Request('https://paisa.test/api/paisa?action=session'),deps),session=await initial.json(),cookie=initial.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');const reply=await handlePaisa(new Request('https://paisa.test/api/paisa?action=login',{method:'POST',headers:{Origin:deps.origin,Cookie:cookie,'Content-Type':'application/json','X-Paisa-CSRF':session.csrf},body:JSON.stringify({credential:JSON.stringify({sub:id,email:id+'@example.test',email_verified:true,nonce:session.nonce,name,picture}),name:'Attacker',picture:'https://attacker.test'})}),deps);check(reply.ok,'verified Google login');const token=/__Host-paisa-session=([^;]+)/.exec(reply.headers.get('set-cookie'))[1];return {token,sessionHash:hash(token)};}
 const alice=await login('alice','Alice Example',photo),bob=await login('bob','Bob Example','https://attacker.test/avatar');
 check((await rpc(db,{op:'session',sessionHash:alice.sessionHash})).user.name==='Alice Example','profile comes from verified claims');
 check((await rpc(db,{op:'session',sessionHash:bob.sessionHash})).user.picture==='','untrusted verified picture is discarded');
 const avatar=await handlePaisa(new Request('https://paisa.test/api/paisa?action=avatar',{headers:{Cookie:'__Host-paisa-session='+alice.token,'X-Paisa-Owner':'alice'}}),deps),dto=await avatar.json();check(dto.owner==='alice'&&dto.image.startsWith('data:image/png'),'authenticated avatar belongs to current owner');
 check((await handlePaisa(new Request('https://paisa.test/api/paisa?action=avatar'),deps)).status===401,'avatar requires authentication');
 check((await handlePaisa(new Request('https://paisa.test/api/paisa?action=avatar',{headers:{Cookie:'__Host-paisa-session='+alice.token,'X-Paisa-Owner':'bob'}}),deps)).status===409,'avatar owner mismatch rejected');
 const crypto=require('node:crypto'),verifier=crypto.randomBytes(32).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');const pair=await rpc(db,{op:'pair.start',challenge,device:'Synthetic phone'});await rpc(db,{op:'pair.approve',sessionHash:alice.sessionHash,id:pair.id});const claim=await rpc(db,{op:'pair.claim',id:pair.id,verifier});check(claim.user.name==='Alice Example'&&claim.user.picture===photo,'Android pairing receives same verified profile');
 check((await rpc(db,{op:'meta',sessionHash:alice.sessionHash})).revision===0,'profile login never uploads financial data');
 check(imageRequests===1,'unauthed and mismatched requests never fetch a photo');db.db.close();console.log(`${checks} account identity, state, avatar security and pairing checks passed.`);
}
test().catch(e=>{console.error(e);process.exitCode=1;});
