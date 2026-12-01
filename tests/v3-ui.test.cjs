const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({...(process.env.PAISA_BROWSER_CHANNEL?{channel:process.env.PAISA_BROWSER_CHANNEL}:{}),headless:true});let checks=0;const errors=[];
 const check=(value,label)=>{assert(value,label);checks++;};
 const context=await browser.newContext({viewport:{width:390,height:940},timezoneId:'Asia/Kolkata'}),p=await context.newPage();await p.clock.setFixedTime(new Date('2026-11-18T12:00:00+05:30'));p.on('pageerror',e=>errors.push(e.message));
 const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('paisa-preview')));
 const menu=async name=>{await p.locator('#settings').click();await p.locator('#accountSettings').click();await p.locator(`[data-menu=${name}]`).click();};
 const add=async ({amount,title,kind='expense',accountId,person,category='Other',to,note}={})=>{const fromBudget=await p.locator('[data-nav=budgets][aria-current=page]').count();if(fromBudget)await p.locator('[data-nav=home]').click();await p.locator('#addEntry').click();await p.locator('#fAmount').fill(String(amount));await p.locator('#fTitle').fill(title||'');await p.locator('#fKind').selectOption(kind);if(accountId)await p.locator('#fAccount').selectOption(accountId);if(['expense','income','refund'].includes(kind))await p.locator('#fCategory').selectOption(category);if(person)await p.locator('#fPerson').fill(person);if(to)await p.locator('#fToAccount').selectOption(to);if(note){await p.locator('#sheet .note-field summary').click();await p.locator('#fNote').fill(note);}await p.getByRole('button',{name:'Save entry',exact:true}).click();if(await p.locator('#sheet').isVisible())throw Error(await p.locator('#formError').textContent());if(fromBudget)await p.locator('[data-nav=budgets]').click();};
 await p.goto('http://127.0.0.1:8774/');check(await p.locator('[data-nav]').count()===5,'Budget joins the four existing main destinations');check(await p.locator('[data-menu]').count()===0,'advanced tools not on Home');
 await add({amount:50,title:'Cash chai',accountId:'cash',category:'Food',note:'Sample Cafe\nदोस्त के साथ <img src=x onerror=alert(1)>'});await p.reload();
 check((await p.locator('#main').textContent()).includes('₹50'),'cash entry persists');check(await p.locator('#main img').count()===0,'notes are plain text');
 await p.locator('[data-entry]').first().click();check((await p.locator('#fNote').inputValue()).includes('दोस्त'),'Unicode multiline note preserved');await p.locator('#closeSheet').click();await p.locator('#addEntry').click();check(await p.locator('#fNote').inputValue()==='','new notes start blank');await p.locator('#closeSheet').click();
 await menu('accounts');await p.locator('[data-editaccount="cash"]').click();await p.locator('#aOpening').fill('1000');await p.locator('#aDate').fill('2026-01-01T00:00');await p.getByRole('button',{name:'Save account'}).click();
 await add({amount:200,title:'ATM transfer',kind:'transfer',accountId:'bank:default',to:'cash'});
 const balance=await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.balance(d.accounts.find(a=>a.id==='cash'),d.entries).amount;});check(balance===115000,'cash opening + ATM - actual cash spend');
 await p.locator('[data-history="cash"]').click();check(await p.locator('[data-entry]').count()===2,'cash account history includes both directions');
 await p.locator('[data-nav=budgets]').click();
 check(await p.locator('[data-nav=budgets]').getAttribute('aria-current')==='page','Budget opens from independent navigation');
 await p.locator('#monthlyBudget').click();await p.locator('#cycleDay').fill('25');await p.getByRole('button',{name:'Save cycle',exact:true}).click();
 const addBudget=async(type,amount,target)=>{
  await p.locator('#addBudget').click();await p.locator('#budgetType').selectOption(type);
  await p.locator('#budgetLimit').fill(String(amount));
  if(type==='category')await p.locator('#budgetCategory').selectOption(target);
  if(type==='note')await p.locator('#budgetNote').fill(target);
  await p.getByRole('button',{name:'Save budget',exact:true}).click();
  check(!await p.locator('#sheet').isVisible(),'valid budget saves');
 };
 await addBudget('overall',1000);
 await addBudget('category',200,'Food');
 check((await p.locator('#main').textContent()).includes('₹150'),'category budget counts real cash spend only');await p.locator('[data-nav=home]').click();check((await p.locator('#main .hero-amount').textContent())==='₹50','ATM not counted as expense');check((await p.locator('.period-nav').textContent()).includes('25 Oct'),'custom cycle shown');
 await p.locator('[data-shift="-1"]').click();check((await p.locator('.period-nav').textContent()).includes('25 Sept')||(await p.locator('.period-nav').textContent()).includes('25 Sep'),'previous cycle goes one month');await p.locator('[data-period=month]').click();
 await add({amount:150,title:'Metro',category:'Travel'});await p.locator('[data-nav=activity]').click();await p.locator('[data-period=all]').click();await p.locator('#clearAccount').click();await p.locator('#toggleSelect').click();await p.locator('[data-entry]').filter({hasText:'Cash chai'}).click();await p.locator('[data-entry]').filter({hasText:'Metro'}).click();await p.locator('#bulkCategory').click();await p.locator('#bulkValue').selectOption('Shopping');await p.getByRole('button',{name:'Apply to selected'}).click();
 let data=await read();check(data.entries.filter(e=>['Cash chai','Metro'].includes(e.title)).every(e=>e.category==='Shopping'),'bulk category changes selected records');check(data.entries.find(e=>e.title==='Cash chai').note.includes('Sample Cafe'),'bulk preserves notes');
 const bulkUndo=data.undo.id;await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));d.entries.push({id:'new-sms',amount:1000,kind:'expense',title:'Fresh SMS',category:'Food',date:Date.parse('2026-11-18T12:00:00+05:30'),accountId:'bank:default',account:'Bank',source:'SMS',person:'',note:'',pending:false});localStorage.setItem('paisa-preview',JSON.stringify(d));window.paisaRefresh();});
 await p.locator(`[data-undo="${bulkUndo}"]`).first().click();data=await read();check(data.entries.find(e=>e.title==='Metro').category==='Travel','Undo restores previous category');check(data.entries.some(e=>e.id==='new-sms'),'Undo preserves later unrelated captured payment');check(data.entries.find(e=>e.title==='Cash chai').note.includes('Sample Cafe'),'Undo restores complete notes');
 await p.reload();check((await read()).entries.some(e=>e.id==='new-sms'),'upgrade state remains after reload');
 await add({amount:3000,title:'Alice loan',kind:'lend',person:'Alice'});await add({amount:1000,title:'Alice returned',kind:'income',note:'Part repayment'});await p.locator('[data-nav=debts]').click();await p.locator('[data-loan]').first().click();await p.getByRole('button',{name:'Link existing payment',exact:true}).click();data=await read();const incoming=data.entries.find(e=>e.title==='Alice returned'),countBefore=data.entries.length;await p.locator('#linkEntry').selectOption(incoming.id);await p.getByRole('button',{name:'Link payment',exact:true}).click();
 data=await read();check(data.entries.length===countBefore,'repayment linking creates no duplicate');check(data.entries.find(e=>e.id===incoming.id).kind==='receive','incoming reclassified as repayment');check(data.entries.find(e=>e.id===incoming.id).note==='Part repayment','link preserves note');check(await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.debts(d.entries)[0].receive===200000;}),'linked loan balance reduced');
 await p.locator(`[data-entry="${data.entries.find(e=>e.title==='Alice loan').id}"]`).click();check(await p.locator('#sheet').isVisible(),'can edit original loan with linked repayments');await p.locator('#closeSheet').click();
 await menu('subscriptions');await p.locator('#addSub').click();await p.locator('#sName').fill('Spotify');await p.locator('#sAmount').fill('199');const today='2026-11-18';await p.locator('#sDue').fill(today);await p.getByRole('button',{name:'Save subscription'}).click();data=await read();check(data.entries.length===countBefore,'subscription schedule does not create a paid expense');
 await add({amount:199,title:'Spotify payment',category:'Subscriptions'});data=await read();const spotify=data.entries.find(e=>e.title==='Spotify payment'),subId=data.subscriptions[0].id,subCount=data.entries.length;await p.locator(`[data-linksub="${subId}"]`).click();await p.locator('#linkEntry').selectOption(spotify.id);await p.getByRole('button',{name:'Link payment',exact:true}).click();data=await read();check(data.entries.length===subCount,'subscription links existing payment');check(data.entries.find(e=>e.id===spotify.id).subId===subId,'subscription link stored');check(data.subscriptions[0].nextDue>today,'paid renewal advances due date');
 await p.locator('[data-nav=cards]').click();await p.locator('#addBill').click();await p.locator('#bName').fill('Electricity');await p.locator('#bKind').selectOption('utility');await p.locator('#bAmount').fill('1000');await p.getByRole('button',{name:'Save bill'}).click();data=await read();const utility=data.bills.find(b=>b.name==='Electricity');await add({amount:200,title:'Electricity payment',category:'Bills'});data=await read();const payment=data.entries.find(e=>e.title==='Electricity payment'),bCount=data.entries.length;await p.locator(`[data-linkbill="${utility.id}"]`).click();await p.locator('#linkEntry').selectOption(payment.id);await p.getByRole('button',{name:'Link payment',exact:true}).click();check((await read()).entries.length===bCount,'utility link does not duplicate expense');check(await p.evaluate(id=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.billRemaining(d.bills.find(b=>b.id===id),d.entries);},utility.id)===80000,'utility partial amount remaining');
 await menu('tracking');check((await p.locator('#main').textContent()).includes('Full inbox sync is not included'),'email route honestly labelled');await p.locator('#tEnabled').check();await p.getByText('Select bank/payment apps',{exact:true}).click();await p.locator('[data-bankapp="com.phonepe.app"]').check();await p.locator('#saveTracking').click();data=await read();check(data.settings.emailApps.includes('com.google.android.gm')&&data.settings.bankApps.includes('com.phonepe.app'),'Gmail + selected apps configuration saved');
 await menu('data');check(await p.locator('#backupExport').isDisabled(),'browser does not pretend to export native encrypted backups');const downloadPromise=p.waitForEvent('download');await p.locator('#exportCsv').click();const csv=await fs.readFile(await (await downloadPromise).path(),'utf8');check(csv.includes('Part repayment')&&csv.includes('loanId'),'CSV contains notes and links');
 await p.locator('[data-nav=budgets]').click();
 await addBudget('note',100,'#weekend-trip');
 const tripBudget=p.locator('.budget-limit').filter({hasText:'#weekend-trip'});
 await add({amount:89,title:'Sample weekend purchase',category:'Other',note:'Train #weekend-trip'});
 check(await tripBudget.getAttribute('data-low')==='false','11% remaining stays normal');
 await add({amount:50,title:'Sample unrelated expense',category:'Other',note:'#weekend-trips'});
 check((await tripBudget.locator('.budget-remaining').textContent()).includes('₹11'),'different tag does not consume the budget');
 await add({amount:1,title:'Sample tagged expense',category:'Other',note:'#weekend-trip'});
 check(await tripBudget.getAttribute('data-low')==='true'&&await tripBudget.getByText('Budget running low',{exact:true}).isVisible(),'10% remaining shows low warning');
 await add({amount:15,title:'Sample tagged expense',category:'Other',note:'#weekend-trip'});
 check(await tripBudget.getByText('You have spent ₹5 more than your allocated budget.',{exact:true}).isVisible(),'overspending shows the exact amount');
 await p.reload();await p.locator('[data-nav=budgets]').click();
 check(await tripBudget.getByText('You have spent ₹5 more than your allocated budget.',{exact:true}).isVisible(),'tag budget survives reload');
 await tripBudget.getByRole('button',{name:/Edit/}).click();
 await p.locator('#budgetLimit').fill('200');await p.getByRole('button',{name:'Save budget',exact:true}).click();
 check(await tripBudget.getAttribute('data-low')==='false','editing a limit updates the warning');
 await tripBudget.getByRole('button',{name:/Edit/}).click();await p.getByRole('button',{name:'Remove',exact:true}).click();
 check(await tripBudget.count()===0,'budget can be removed');
 const mock=await context.newPage(),fixture={entries:[{id:'sms1',amount:10000,kind:'expense',title:'Alice',category:'Unsorted',account:'Bank',accountId:'bank:default',date:Date.parse('2026-11-18T12:00:00+05:30'),person:'',pending:true,source:'SMS',merchantKey:'upi:example',note:''}],bills:[],accounts:[{id:'bank:default',name:'Bank',type:'bank',opening:0,openingAt:0}],subscriptions:[],settings:{cycleStartDay:1,monthBudget:0,categoryBudgets:{},emailApps:['com.google.android.gm'],bankApps:[]},native:true,sms:true,notifications:true};
 fixture.entries.push(...[1,2].map(number=>({id:'note-example-'+number,amount:2400,kind:'expense',title:'Example fuel',category:'Travel',accountId:'bank:default',date:Date.parse('2026-11-17T12:00:00+05:30')-number,source:'Manual',note:'Sample commute #fuel',pending:false})));
 await mock.addInitScript(value=>{window.fixture=value;window.calls=[];window.PaisaAndroid={getData:()=>JSON.stringify(window.fixture),save:raw=>{const row=JSON.parse(raw);window.fixture.entries=window.fixture.entries.map(e=>e.id===row.id?row:e);return '{"ok":true}';},remember:(...args)=>window.calls.push(['remember',...args]),exportBackup:p=>window.calls.push(['backup',p]),previewEmail:()=>JSON.stringify({ok:true,amount:50000,kind:'expense',title:'Cafe'})};},fixture);
 await mock.clock.setFixedTime(new Date('2026-11-18T12:00:00+05:30'));await mock.goto('http://127.0.0.1:8774/');await mock.locator('[data-entry="sms1"]').click();
 check(!await mock.locator('#qRemember').isChecked(),'remembering a new category is opt-in');
 await mock.locator('.note-field summary').click();
 check(await mock.locator('#qNote').inputValue()==='','note suggestions do not fill the draft automatically');
 await mock.getByRole('button',{name:'Sample commute #fuel',exact:true}).click();
 check(await mock.locator('#qNote').inputValue()==='Sample commute #fuel','a selected suggested note fills the draft');
 await mock.locator('#qNote').fill('Sample dinner note');
 check(!await mock.locator('#qNoteTags .note-tag').count(),'plain note text is searchable without being assigned tags');
 await mock.locator('[data-note-field=qNote][data-note-tag=fuel]').click();
 check(await mock.locator('#qNote').inputValue()==='Sample dinner note #Fuel','a selected tag is appended to the draft');
 await mock.locator('#qNote').fill('Sample dinner note');
 await mock.locator('#qRemember').check();
 await mock.getByRole('button',{name:'Food',exact:true}).click();check(await mock.evaluate(()=>window.fixture.entries[0].note)==='Sample dinner note','native save carries optional note');check(await mock.evaluate(()=>window.calls.some(c=>c[0]==='remember'&&c[1]==='sms1'&&c[3]===true)),'remember uses immutable captured entry ID');
 await mock.evaluate(()=>{
  fixture.rules=[{id:'upi:example',category:'Other'}];
  fixture.entries.unshift({...fixture.entries[0],id:'sms2',category:'Unsorted',pending:true,remembered:true,note:''});
  paisaRefresh();
 });
 await mock.locator('[data-entry="sms2"]').click();
 check(await mock.locator('.review-category-suggestions').getByRole('button',{name:'Other',exact:true}).isVisible(),'saved merchant category is an explicit suggestion');
 check(await mock.evaluate(()=>fixture.entries[0].category==='Unsorted'&&fixture.entries[0].pending),'opening the review keeps the payment uncategorized');
 await mock.locator('#reviewDetails').click();
 check(await mock.locator('#fCategory').inputValue()==='Unsorted'&&await mock.locator('#fCategory optgroup[label=Suggested] option[value=Other]').count()===1,'full edit suggests without selecting a category');
 await mock.locator('#closeSheet').click();
 await mock.locator('#settings').click();await mock.locator('#accountSettings').click();await mock.locator('[data-menu=data]').click();await mock.locator('#backupExport').click();await mock.locator('#backupPassword').fill('test-backup-password');await mock.locator('#backupConfirm').fill('different-password');await mock.getByRole('button',{name:'Choose save location'}).click();check((await mock.locator('#formError').textContent()).includes('do not match'),'password confirmation validation');await mock.locator('#backupConfirm').fill('test-backup-password');await mock.getByRole('button',{name:'Choose save location'}).click();check(await mock.evaluate(()=>window.calls.some(c=>c[0]==='backup')),'encrypted export reaches native API');check(!await mock.evaluate(()=>JSON.stringify(window.fixture).includes('test-backup-password')),'backup password not persisted in state');
 const demoPage=await context.newPage();await demoPage.clock.setFixedTime(new Date('2026-11-18T12:00:00+05:30'));await demoPage.goto('http://127.0.0.1:8774/?demo=1');check(await demoPage.locator('.budget-peek .fill').evaluate(e=>Math.abs(e.getBoundingClientRect().width/e.parentElement.getBoundingClientRect().width-.68748)<.01),'budget bar matches actual spend ratio under CSP');await demoPage.screenshot({path:path.resolve(__dirname,'../test-results/home.png')});await demoPage.locator('#settings').click();await demoPage.locator('#accountSettings').click();await demoPage.locator('[data-menu=budgets]').click();await demoPage.screenshot({path:path.resolve(__dirname,'../test-results/budgets.png')});
 for(const viewport of [{width:320,height:740},{width:375,height:812},{width:844,height:390},{width:768,height:1024}]){await demoPage.setViewportSize(viewport);for(const name of ['accounts','tracking','budgets','subscriptions']){await demoPage.locator('#settings').click();await demoPage.locator('#accountSettings').click();await demoPage.locator(`[data-menu=${name}]`).click();check(await demoPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} fits ${viewport.width}px`);}}
 await demoPage.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await demoPage.setViewportSize({width:375,height:812});await demoPage.locator('#addEntry').click();check(await demoPage.locator('#sheet').isVisible(),'dark mode entry form');await demoPage.locator('#closeSheet').click();await demoPage.evaluate(()=>document.documentElement.style.fontSize='24px');check(await demoPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'large text no horizontal overflow');check(errors.length===0,'no browser runtime errors: '+errors.join(';'));
 const fresh=await context.newPage();
 await fresh.setViewportSize({width:320,height:760});
 await fresh.addInitScript(()=>{
  const state={entries:[],settings:{captureNotifications:false,emailApps:['com.google.android.gm'],bankApps:[]},sms:false,readSms:false,notifications:false,notificationAccess:false,native:true,captureWorkspace:true};
  window.fixture=state;window.setupCalls=[];
  window.PaisaAndroid={
   getData:()=>JSON.stringify({...state,offerTrackingSetup:sessionStorage.getItem('tracking-finished')!=='yes'}),
   setupSms:()=>setupCalls.push('sms'),
   setupGmail:()=>setupCalls.push('gmail'),
   openPaisaAppInfo:()=>setupCalls.push('app-info'),
   notificationPermission:()=>setupCalls.push('reminders'),
   saveSettings:raw=>{Object.assign(state.settings,JSON.parse(raw));return '{"ok":true}';},
   finishTrackingSetup:()=>{sessionStorage.setItem('tracking-finished','yes');}
  };
 });
 await fresh.goto('http://127.0.0.1:8774/');
 check(await fresh.getByRole('heading',{name:'Set up automatic tracking'}).isVisible(),'fresh Android install opens the optional setup sheet');
 check(await fresh.evaluate(()=>setupCalls.length===0),'first launch does not request permission before a choice');
 check(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'setup fits a small screen');
 await fresh.locator('#setupSms').click();await fresh.evaluate(()=>paisaRefresh());
 check(await fresh.evaluate(()=>setupCalls.join(',')==='sms')&&await fresh.locator('#setupSmsStatus').textContent()==='Off','SMS asks independently and denial leaves it off');
 await fresh.evaluate(()=>{fixture.sms=true;fixture.readSms=true;fixture.setupSmsScan='scanning';paisaRefresh();});
 check(await fresh.locator('#setupSmsStatus').textContent()==='Scanning'&&!await fresh.locator('#setupImportSms').isVisible(),'setup shows automatic scanning without an import button');
 await fresh.evaluate(()=>{fixture.setupSmsScan='failed';paisaRefresh();});
 check(await fresh.locator('#setupSms').isVisible()&&await fresh.locator('#setupSms').textContent()==='Retry scan','setup can retry an interrupted scan');
 await fresh.locator('#setupSms').click();
 await fresh.evaluate(()=>{fixture.setupSmsScan='complete';paisaRefresh();});
 check(await fresh.locator('#setupSmsStatus').textContent()==='On'&&await fresh.locator('#setupSmsHint').textContent().then(s=>s.startsWith('Scan complete')),'setup reports completed scan');
 await fresh.locator('#setupGmail').click();
 check(await fresh.evaluate(()=>fixture.settings.captureNotifications&&setupCalls.join(',')==='sms,sms,gmail'),'Gmail sets selected capture and opens Android access independently');
 check(await fresh.locator('#setupGmailStatus').textContent()==='Off','Gmail remains off until Android grants notification access');
 await fresh.evaluate(()=>{fixture.notificationAccess=true;paisaRefresh();});
 check(await fresh.locator('#setupGmailStatus').textContent()==='On','Gmail shows on after returning from Android settings');
 await fresh.locator('#setupReminders').click();
 check(await fresh.evaluate(()=>setupCalls.join(',')==='sms,sms,gmail,reminders'),'Paisa notification permission has its own action');
 await fresh.locator('#skipTrackingSetup').click();
 await fresh.waitForFunction(()=>sessionStorage.getItem('tracking-finished')==='yes');
 await fresh.reload();
 check(!await fresh.locator('#sheet').isVisible(),'skipping setup persists across restart');
 await fresh.locator('#addEntry').click();
 check(await fresh.getByRole('heading',{name:'New entry'}).isVisible(),'manual entry is available after skipping setup');
 await fresh.locator('#closeSheet').click();
 await fresh.evaluate(()=>{
  fixture.entries.push({id:'restored-example',amount:11000,kind:'expense',title:'Example shop',category:'Other',date:Date.now(),accountId:'cash'});
  fixture.cloud={connected:true,enabled:true,lastSyncAt:1000};
  fixture.setupSmsBackfill=true;
  fixture.androidSdk=32;
  paisaRefresh();
 });
 check(await fresh.locator('.hero + #openTrackingSetup').isVisible(),'tracking reminder sits below net spending after Google restore');
 await fresh.locator('#openTrackingSetup').click();
 check((await fresh.locator('#setupSmsHint').textContent()).includes('last 2 months'),'deferred setup retains the initial import');
 await fresh.locator('#setupSmsHelp').click();
 check(!await fresh.locator('.permission-restriction').count()&&await fresh.locator('.permission-guide-image').count()===2,'older Android offers standard SMS permission help');
 await fresh.locator('#permissionAppInfo').click();
 await fresh.locator('#retryPermission').click();
 check(await fresh.evaluate(()=>setupCalls.join(',')==='app-info,sms'),'App Info and Retry open the correct Android actions');
 await fresh.evaluate(()=>{fixture.androidSdk=34;paisaRefresh();});
 await fresh.locator('#setupGmailHelp').click();
 check(await fresh.locator('.permission-restriction').isVisible(),'Android 13 and newer can view restricted Gmail access help');
 await fresh.locator('.permission-restriction summary').click();
 check(await fresh.locator('.permission-guide-image[src$="restricted.webp"]').isVisible(),'restricted settings has a visual example');
 await fresh.locator('#closeSheet').click();
 check(await fresh.getByRole('heading',{name:'Set up automatic tracking'}).isVisible(),'closing help returns to setup');
 await fresh.evaluate(()=>{fixture.androidSdk=35;paisaRefresh();});
 await fresh.locator('#setupSmsHelp').click();
 check(await fresh.locator('.permission-restriction').isVisible(),'Android 15 can show restricted SMS guidance');
 await fresh.locator('#closeSheet').click();
 await fresh.locator('#finishTrackingSetup').click();
 check(await fresh.locator('#openTrackingSetup').isVisible(),'the reminder stays until a capture source is active');
 await fresh.evaluate(()=>{fixture.notifications=true;paisaRefresh();});
 check(await fresh.locator('#openTrackingSetup').isVisible(),'Paisa notification permission alone leaves capture off');
 await fresh.evaluate(()=>{fixture.sms=true;paisaRefresh();});
 check(!await fresh.locator('#openTrackingSetup').count(),'live SMS access hides the reminder');
 await fresh.evaluate(()=>{fixture.sms=false;fixture.notificationAccess=true;fixture.settings.captureNotifications=true;paisaRefresh();});
 check(!await fresh.locator('#openTrackingSetup').count(),'an enabled Gmail capture source hides the reminder');
 const returning=await context.newPage();
 await returning.addInitScript(()=>{
  const state={entries:[],settings:{},offerTrackingSetup:true,cloud:{available:true}};
  window.returningFixture=state;window.returningCalls=[];
  window.PaisaAndroid={
   getData:()=>JSON.stringify(state),
   chooseTrackingSetup:mode=>{state.trackingSetupMode=mode;returningCalls.push(mode);},
   saveSettings:raw=>{Object.assign(state.settings,JSON.parse(raw));return '{"ok":true}';},
   cloudAction:action=>{returningCalls.push(action);return '{"ok":true}';},
   setupSms:()=>returningCalls.push('sms'),
   finishTrackingSetup:()=>{}
  };
 });
 await returning.goto('http://127.0.0.1:8774/');
 check(await returning.getByRole('button',{name:'Restore with Google'}).isVisible()&&!await returning.locator('#setupSms').count(),'returning user chooses restore before SMS');
 await returning.getByRole('button',{name:'Restore with Google'}).click();
 await returning.evaluate(()=>{Object.assign(returningFixture.cloud,{connected:true,busy:true});paisaRefresh();});
 check(!await returning.locator('#setupSms').count(),'SMS setup waits for first sync');
 await returning.evaluate(()=>{Object.assign(returningFixture.cloud,{busy:false,lastSyncAt:1});paisaRefresh();});
 await returning.locator('#setupSms').click();
 check(await returning.evaluate(()=>returningCalls.join(',')==='restore,connect,sms'),'SMS setup opens after Google restore completes');
 await browser.close();console.log(`${checks} upgrade UI / persistence / responsive checks passed`);
})().catch(e=>{console.error(e);process.exit(1);});
