// Fictional payment and bank identities; never screenshot private records here.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PAISA_BROWSER_CHANNEL?{channel:process.env.PAISA_BROWSER_CHANNEL}:{})});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Kolkata',isMobile:true,hasTouch:true}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const date=Date.parse('2026-11-28T12:00:00+05:30'),base={amount:73400,date,title:'Example transfer',category:'Unsorted',note:'',source:'SMS',reference:'DUMMYREF123456',person:'',pending:false};
  const fixture={entries:[{...base,id:'review-credit',kind:'income',pending:true,accountId:'bank:example:a',account:'Example savings A'},{...base,id:'matching-debit',kind:'expense',date:date-10000,accountId:'bank:example:b',account:'Example savings B'}],accounts:[{id:'bank:example:a',name:'Example savings A',type:'bank'},{id:'bank:example:b',name:'Example savings B',type:'bank'}],settings:{cycleStartDay:1}};
  await p.clock.setFixedTime(new Date(date));await p.addInitScript(value=>localStorage.setItem('paisa-preview',JSON.stringify(value)),fixture);
  await p.goto('http://127.0.0.1:8774/');await p.locator('[data-entry="review-credit"]').click();
  const order=await p.locator('.note-field').evaluate(note=>({beforeChoices:!!(note.compareDocumentPosition(document.querySelector('[data-quick]'))&Node.DOCUMENT_POSITION_FOLLOWING),beforeTransfer:!!(note.compareDocumentPosition(document.querySelector('[data-transferreview]'))&Node.DOCUMENT_POSITION_FOLLOWING),collapsed:!note.open}));
  assert.deepEqual(order,{beforeChoices:true,beforeTransfer:true,collapsed:true});
  await p.screenshot({path:path.resolve(__dirname,'../test-results/layout-review.png')});
  await p.locator('.note-field summary').click();await p.locator('#qNote').fill('Sample purpose #weekend');assert.match(await p.locator('#qNoteTags').textContent(),/#weekend/);
  await p.locator('#reviewDetails').click();assert.equal(await p.locator('#fNote').inputValue(),'Sample purpose #weekend');
  assert(await p.locator('.note-field').evaluate(note=>!!(note.compareDocumentPosition(document.querySelector('#fTitle'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  await p.locator('#fCategory').selectOption('Other');await p.getByRole('button',{name:'Save entry',exact:true}).click();
  const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('paisa-preview')).entries.find(e=>e.id==='review-credit'));assert.equal(saved.note,'Sample purpose #weekend');assert.equal(saved.amount,73400);assert.equal(saved.kind,'income');
  await p.locator('[data-entry="review-credit"]').click();await p.locator('#fNote').fill('Unsaved draft');
  await p.evaluate(()=>{const value=JSON.parse(localStorage.getItem('paisa-preview'));value.entries.find(e=>e.id==='review-credit').note='Later sample note';localStorage.setItem('paisa-preview',JSON.stringify(value));window.paisaRefresh();});
  await p.getByRole('button',{name:'Save entry',exact:true}).click();assert.match(await p.locator('#formError').textContent(),/changed while you were editing/);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('paisa-preview')).entries.find(e=>e.id==='review-credit').note),'Later sample note');await p.locator('#closeSheet').click();
  await p.locator('#settings').click();assert(await p.locator('#sheet').isVisible());await p.locator('#closeSheet').click();
  for(const viewport of [{width:320,height:740},{width:375,height:812},{width:844,height:390}]){await p.setViewportSize(viewport);await p.locator('#addEntry').click();assert(await p.locator('.note-field').evaluate(note=>!!(note.compareDocumentPosition(document.querySelector('#fTitle'))&Node.DOCUMENT_POSITION_FOLLOWING)));assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.locator('#closeSheet').click();}
  await p.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await p.setViewportSize({width:375,height:812});await p.locator('#addEntry').click();assert(await p.locator('.note-field summary').isVisible());await p.locator('#closeSheet').click();
  await p.emulateMedia({colorScheme:'light'});await p.setViewportSize({width:390,height:844});await p.locator('[data-nav=home]').click();
  const cdp=await ctx.newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:44,bottom:24,left:0,right:0}});
  assert((await p.locator('#settings').boundingBox()).y>=44);await p.locator('#settings').click();assert(await p.locator('#sheet').isVisible());await p.locator('#closeSheet').click();
  await p.screenshot({path:path.resolve(__dirname,'../test-results/layout-safe-area.png')});
  await p.setViewportSize({width:844,height:390});await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:24,left:40,right:32}});
  const gear=await p.locator('#settings').boundingBox();assert(gear.x+gear.width<=844-32);await p.locator('#settings').click();assert(await p.locator('#sheet').isVisible());await p.locator('#closeSheet').click();
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:0,left:0,right:0}});await p.setViewportSize({width:390,height:844});
  assert.equal(await p.locator('.topbar').evaluate(node=>parseFloat(getComputedStyle(node).paddingTop)),20);
  assert.deepEqual(errors,[]);console.log('Earlier notes, saved content, responsive forms and tappable Settings with simulated portrait/landscape safe areas passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
