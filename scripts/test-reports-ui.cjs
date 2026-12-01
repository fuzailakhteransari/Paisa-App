// Fresh browser contexts only. Actual-data exports stay outside the repository.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),ExcelJS=require('exceljs'),C=require('../app/src/main/assets/finance.js'),R=require('../app/src/main/assets/reports.js');
const root=path.resolve(__dirname,'..'),assets=path.join(root,'app/src/main/assets'),fixture=require('../tests/report-fixture.cjs');
(async()=>{
 const server=http.createServer(async(req,res)=>{try{const relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(assets,'.'+(relative==='/'?'/index.html':relative));if(!file.startsWith(assets+path.sep))throw Error();res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.PAISA_BROWSER_CHANNEL?{channel:process.env.PAISA_BROWSER_CHANNEL}:{})});
 const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Kolkata'}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.clock.setFixedTime(new Date('2026-11-20T12:00:00+05:30'));
  await page.addInitScript(value=>localStorage.setItem('paisa-preview',JSON.stringify(value)),fixture());
  await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.locator('[data-nav=activity]').click();
  const before=await page.evaluate(()=>localStorage.getItem('paisa-preview'));
  await page.locator('#exportReport').click();assert.match(await page.locator('#sheet').textContent(),/13/);
  const out=path.join(root,'test-results/report-export');await fs.mkdir(out,{recursive:true});
  await page.screenshot({path:path.join(out,'export-mobile.png')});
  const download=async format=>{const waiting=page.waitForEvent('download');await page.locator('[data-report-format='+format+']').click();const file=await waiting,target=path.join(out,format==='xlsx'?'sample-report.xlsx':'sample-report.pdf');await file.saveAs(target);return target;};
  const xlsx=await download('xlsx'),book=new ExcelJS.Workbook();await book.xlsx.readFile(xlsx);assert.equal(book.getWorksheet('Summary').getCell('B8').value,1600.5);
  await page.locator('#exportReport').click();const pdf=await download('pdf');assert.equal((await fs.readFile(pdf)).subarray(0,5).toString(),'%PDF-');
  assert.equal(await page.evaluate(()=>localStorage.getItem('paisa-preview')),before);
  await page.locator('#searchEntries').fill('fuel');await page.locator('#exportReport').click();assert.match(await page.locator('.report-scope').textContent(),/Search: fuel/);assert.match(await page.locator('.report-summary').textContent(),/300/);await page.locator('#closeReport').click();
  await page.locator('#searchEntries').fill('not-present');await page.locator('#exportReport').click();assert.match(await page.locator('.report-summary').textContent(),/0/);await page.locator('#closeReport').click();
  await page.locator('#searchEntries').fill('');
  for(const viewport of [{width:320,height:740},{width:375,height:812},{width:844,height:390},{width:1440,height:1000}]){await page.setViewportSize(viewport);await page.locator('#exportReport').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await page.locator('[data-report-format=xlsx]').isVisible());await page.locator('#closeReport').click();}
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await page.setViewportSize({width:375,height:812});await page.locator('#exportReport').click();await page.screenshot({path:path.join(out,'export-dark.png')});await page.locator('#closeReport').click();
  const native=await context.newPage();await native.clock.setFixedTime(new Date('2026-11-20T12:00:00+05:30'));
  await native.addInitScript(value=>{window.calls=[];window.PaisaAndroid={getData:()=>JSON.stringify(value),exportReport:(format,name,base64)=>{window.calls.push({format,name,base64});return '{"ok":true}';}};},fixture());
  await native.goto('http://127.0.0.1:'+server.address().port+'/');await native.locator('[data-nav=activity]').click();await native.locator('#exportReport').click();await native.locator('[data-report-format=xlsx]').click();await native.waitForFunction(()=>window.calls.length===1);
  const nativeResult=await native.evaluate(()=>window.calls[0]);assert.equal(nativeResult.format,'xlsx');assert.match(nativeResult.name,/\.xlsx$/);assert.equal(Buffer.from(nativeResult.base64,'base64').subarray(0,2).toString(),'PK');
  await native.locator('#exportReport').click();await native.locator('[data-report-format=pdf]').click();await native.waitForFunction(()=>window.calls.length===2);assert.equal(await native.evaluate(()=>atob(window.calls[1].base64).slice(0,5)),'%PDF-');
  const privateDir=path.resolve(process.env.PAISA_SMS_DATA_DIR||path.join(root,'../private-paisa-sms'));
  let actual;try{actual=JSON.parse(await fs.readFile(path.join(privateDir,'app-state.json'),'utf8'));}catch{if(process.argv.includes('--required-private'))throw Error('Approved actual-data state is required');}
  if(actual){
   await page.evaluate(state=>{localStorage.setItem('paisa-preview',JSON.stringify(state));window.paisaRefresh();},actual);
   await page.locator('[data-period=all]').click();await page.locator('#exportReport').click();
   const expected=R.createReport(C.normalize(actual),{period:'all'}),dataBefore=await page.evaluate(()=>localStorage.getItem('paisa-preview'));
   for(const format of ['xlsx','pdf']){const waiting=page.waitForEvent('download',{timeout:120000});await page.locator('[data-report-format='+format+']').click();const download=await waiting;await download.saveAs(path.join(privateDir,'actual-data-report.'+format));if(format==='xlsx'){const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path.join(privateDir,'actual-data-report.xlsx'));assert.equal(wb.getWorksheet('Summary').getCell('B8').value,expected.totals.expense/100);assert.equal(wb.getWorksheet('Transactions').rowCount,6+expected.rows.length);}if(format==='xlsx')await page.locator('#exportReport').click();}
   assert.equal(await page.evaluate(()=>localStorage.getItem('paisa-preview')),dataBefore);console.log('Private actual-data Excel/PDF generation, totals and transaction coverage passed. Records were not logged or uploaded.');
  }else console.log('Private report corpus absent; actual-data checks skipped.');
  assert.deepEqual(errors,[]);console.log('Report UI, real downloads, Android bridge, empty/search views and mobile/desktop layout checks passed.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
