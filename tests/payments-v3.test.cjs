const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({...(process.env.PAISA_BROWSER_CHANNEL?{channel:process.env.PAISA_BROWSER_CHANNEL}:{}),headless:true}),ctx=await browser.newContext({viewport:{width:390,height:940},timezoneId:'Asia/Kolkata'}),p=await ctx.newPage();let checks=0;const check=(v,m)=>{assert(v,m);checks++;};const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('paisa-preview')));const menu=async page=>{await p.locator('#settings').click();await p.locator('#accountSettings').click();await p.locator(`[data-menu=${page}]`).click();};await p.clock.setFixedTime(new Date('2026-11-18T12:00:00+05:30'));await p.goto('http://127.0.0.1:8774/');
await menu('accounts');await p.locator('#addAccount').click();await p.locator('#aName').fill('HDFC Credit Card');await p.locator('#aType').selectOption('credit');await p.locator('#aOpening').fill('1000');await p.locator('#aDate').fill('2026-01-01T00:00');await p.getByRole('button',{name:'Save account'}).click();let d=await state();const card=d.accounts.find(a=>a.name==='HDFC Credit Card');
await p.locator('[data-nav=cards]').click();await p.locator('#addBill').click();await p.locator('#bName').fill('HDFC November');await p.locator('#bAmount').fill('1000');await p.locator('#bAccount').selectOption(card.id);await p.getByRole('button',{name:'Save bill'}).click();d=await state();const bill=d.bills[0];
await p.locator(`[data-paybill="${bill.id}"]`).click();await p.locator('#fAmount').fill('400');await p.getByRole('button',{name:'Save entry',exact:true}).click();check(!await p.locator('#sheet').isVisible(),'partial manual card payment saved');
check(await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.stats(d.entries,'all').expense===0&&PaisaCore.stats(d.entries,'all').moneyOut===40000;}),'card bill payment is cash out, not expense');check(await p.evaluate(id=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.balance(d.accounts.find(a=>a.id===id),d.entries).amount;},card.id)===-60000,'card liability reduced');
await p.locator('#addEntry').click();await p.locator('#fAmount').fill('200');await p.locator('#fTitle').fill('Bank debit for HDFC');await p.getByRole('button',{name:'Save entry',exact:true}).click();d=await state();const debit=d.entries.find(e=>e.title==='Bank debit for HDFC'),before=d.entries.length;await p.locator(`[data-linkbill="${bill.id}"]`).click();await p.locator('#linkEntry').selectOption(debit.id);await p.getByRole('button',{name:'Link payment',exact:true}).click();d=await state();check(d.entries.length===before,'bill link uses original bank debit');check(await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.stats(d.entries,'all').expense===0&&PaisaCore.stats(d.entries,'all').moneyOut===60000;}),'bill linking removes false expense without losing cash out');check(await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));return PaisaCore.billRemaining(d.bills[0],d.entries);})===40000,'card bill remaining after linked partial payment');
await p.locator(`[data-undo="${d.undo.id}"]`).first().click();check((await state()).entries.find(e=>e.id===debit.id).kind==='expense','undo restores prior classification');
await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('paisa-preview'));const original=d.entries.find(e=>e.title==='Bank debit for HDFC');d.entries.push({...original,id:'possible-push',source:'Bank notification',duplicateOf:original.id,pending:true});localStorage.setItem('paisa-preview',JSON.stringify(d));window.paisaRefresh();});await p.locator('[data-nav=home]').click();const shown=await p.locator('#main .hero-amount').textContent();check(shown==='₹200','possible duplicate excluded from Home total');await p.locator('#reviewAll').click();await p.locator('[data-entry="possible-push"]').click();await p.getByRole('button',{name:'Same payment: merge'}).click();check((await state()).entries.find(e=>e.id==='possible-push').deleted===true,'duplicate merge keeps one visible record');
// Home and the captured-entry list use the same reporting window.
const date=value=>Date.parse(value+'+05:30');
const captured=(id,dateTime,extra={})=>({id,title:'Sample payment',amount:12500,kind:'expense',category:'Unsorted',date:date(dateTime),accountId:'bank:default',account:'Example bank',source:'SMS',pending:true,...extra});
const fixture={entries:[
 captured('today-review','2026-11-18T09:07:42.125'),
 captured('week-review','2026-11-16T23:59:59'),
 captured('cycle-review','2026-11-12T11:11:00'),
 captured('previous-cycle','2026-11-09T10:10:00'),
 captured('already-reviewed','2026-11-18T08:00:00',{category:'Food',pending:false}),
 captured('deleted-review','2026-11-18T07:00:00',{deleted:true})
],settings:{cycleStartDay:10}};
await p.evaluate(value=>{localStorage.setItem('paisa-preview',JSON.stringify(value));window.paisaRefresh();},fixture);
const home=()=>p.locator('[data-nav=home]').click();
const period=name=>p.locator('[data-period="'+name+'"]').click();
const reviewAll=p.locator('#reviewAll');
const checkCount=async value=>check((await reviewAll.locator('.review-count').textContent()).trim()===String(value),'Home shows '+value+' pending in selected period');
const checkQueue=async (ids,scope)=>{
 await checkCount(ids.length);
 await reviewAll.click();
 check(await p.locator('[data-period="'+scope+'"]').getAttribute('aria-pressed')==='true','review list retains selected time period');
 assert.deepEqual(await p.locator('#activityResults [data-entry]').evaluateAll(rows=>rows.map(row=>row.dataset.entry)),ids);
 checks++;
};
await p.locator('#searchEntries').fill('an unrelated search');
await home();
await period('day');
await checkQueue(['today-review'],'day');
check(await p.locator('#searchEntries').inputValue()==='','review opens with a clear search');
const reviewRow=p.locator('[data-entry="today-review"]');
check(/9:07\s+am/i.test(await reviewRow.locator('time').textContent()),'captured time is readable in Activity');
check(await reviewRow.locator('time').getAttribute('datetime')===new Date(fixture.entries[0].date).toISOString(),'time element preserves exact stored timestamp');
await home();
check(/9:07\s+am/i.test(await reviewRow.locator('time').textContent()),'Home recent activity displays the recorded time');
await period('week');
await checkQueue(['today-review','week-review'],'week');
await home();
await p.getByRole('button',{name:'Previous period'}).click();
await checkQueue(['cycle-review','previous-cycle'],'week');
await home();
await period('month');
await checkQueue(['today-review','week-review','cycle-review'],'month');
await home();
await p.getByRole('button',{name:'Previous period'}).click();
await checkQueue(['previous-cycle'],'month');
await home();
await period('custom');
await p.locator('#rangeFrom').fill('2026-11-16');
await p.locator('#rangeTo').fill('2026-11-16');
await p.getByRole('button',{name:'Apply date range'}).click();
await checkQueue(['week-review'],'custom');
check(/16 Nov/.test(await p.locator('#editRange').textContent()),'review retains exact custom range dates');
await home();
await period('day');
await reviewAll.click();
await reviewRow.click();
check(/9:07\s+am/i.test(await p.locator('#sheet time').textContent()),'quick review shows the recorded time');
await p.locator('#reviewDetails').click();
check(await p.locator('#fTime').inputValue()==='09:07','edit opens at the stored local time');
await p.locator('#fCategory').selectOption('Food');
await p.getByRole('button',{name:'Save entry',exact:true}).click();
check((await state()).entries.find(e=>e.id==='today-review').date===fixture.entries[0].date,'category-only edit preserves seconds and milliseconds');
await home();
check(await reviewAll.count()===0,'review card is hidden when the period is clear');
await p.locator('#addEntry').click();
await p.locator('#fAmount').fill('45');
await p.locator('#fTitle').fill('Sample manual entry');
await p.locator('#fTime').fill('10:19');
await p.getByRole('button',{name:'Save entry',exact:true}).click();
check((await state()).entries.find(e=>e.title==='Sample manual entry').date===date('2026-11-18T10:19:00'),'manually selected time is saved');
await browser.close();console.log(`${checks} card / duplicate / undo flow checks passed`);
})().catch(e=>{console.error(e);process.exit(1);});
