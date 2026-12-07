(() => {
 'use strict';
 const C=window.PaisaCore,S=window.PaisaSyncCore,native=!!window.PaisaAndroid,bridge=window.PaisaAndroid,$=id=>document.getElementById(id);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=n=>(n<0?'−':'')+'₹'+new Intl.NumberFormat('en-IN',{minimumFractionDigits:Math.abs(n)%100?2:0,maximumFractionDigits:2}).format(Math.abs(n)/100);
 const transactionDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true});
 const timeForInput=value=>new Date(value).toTimeString().slice(0,5);
 const capturePending=e=>e.pending||e.duplicateOf;
 function transactionTime(value,label){
  const date=new Date(value);
  if(!Number.isFinite(value)||!Number.isFinite(+date))return '';
  return `<time class="entry-sub" datetime="${date.toISOString()}">${esc(label||transactionDate.format(date))}</time>`;
 }
 const icon=id=>`<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
 const uid=()=>globalThis.crypto?.randomUUID?.()||'local-'+Date.now()+'-'+Math.random().toString(36).slice(2);
 const baseCategories=['Food','Groceries','Travel','Shopping','Bills','Subscriptions','Health','Rent','Family','Other'];
 const incomeCategories=['Salary','Freelance','Other income'];
 const entryOrders={
  newest:['Time: Newest First',(a,b)=>b.date-a.date],
  oldest:['Time: Oldest First',(a,b)=>a.date-b.date],
  highest:['Amount: High to Low',(a,b)=>b.amount-a.amount||b.date-a.date],
  lowest:['Amount: Low to High',(a,b)=>a.amount-b.amount||b.date-a.date]
 };
 let entryOrder='newest';
 function sortControl(){
  return `<div class="entry-sort"><label for="entrySort">Sort By</label><select id="entrySort">${Object.entries(entryOrders).map(([key,[label]])=>`<option value="${key}" ${entryOrder===key?'selected':''}>${label}</option>`).join('')}</select></div>`;
 }
 let data=C.normalize(),page='home',period='month',anchor=Date.now(),customDates={},onlyPending=false,accountFilter='',query='',selected=new Set(),selecting=false,formMode='',editing=null,loanFocus='',noticeTimer,localUndo=[],reportSnapshot=null,reportBusy=false;
 const demo=!window.PaisaWeb&&new URLSearchParams(location.search).get('demo')==='1';
 function samples(){/* Synthetic demo data only. */const now=Date.now(),ago=n=>now-n*86400000,tx=(amount,kind,title,category,days,extra={})=>({id:uid(),amount:amount*2,kind,title,category,date:ago(days),account:'Example Bank · 1111',accountId:'bank:example:1111',person:'',loanId:'',cardId:'',subId:'',source:'SMS',note:'',pending:false,...extra});const rows=[tx(4500000,'income','Example income','Salary',15),tx(24900,'expense','Demo Cafe','Food',0,{merchantKey:'name:demo-cafe'}),tx(8000,'expense','Sample transit','Travel',0),tx(50000,'expense','Alice','Unsorted',0,{pending:true,merchantKey:'name:alice'}),tx(500000,'lend','Loan to Alice','Loans',1,{person:'Alice'}),tx(150000,'receive','Repayment from Alice','Loans',0,{person:'Alice'}),tx(200000,'borrow','Loan from Bob','Loans',3,{person:'Bob'}),tx(148000,'expense','Sample groceries','Groceries',2),tx(229900,'expense','Demo purchase','Shopping',4,{account:'Example card · 2222',accountId:'credit:example:2222'}),tx(120000,'card_payment','Example card payment','Card bill',3,{cardId:'demo-bill',toAccountId:'credit:example:2222'}),tx(1200000,'expense','Example rent','Rent',10),tx(19900,'expense','Demo Music','Subscriptions',6,{merchantKey:'name:demo-music'}),tx(18000,'expense','Sample snacks','Food',5),tx(20000,'expense','Demo Ride','Travel',1)];return C.normalize({entries:rows,bills:[{id:'demo-bill',name:'Example card · 2222',amount:960000,due:C.day(ago(-5)),kind:'card',accountId:'credit:example:2222'}],accounts:[{id:'bank:example:1111',name:'Example Bank · 1111',type:'bank',opening:0,openingAt:0},{id:'credit:example:2222',name:'Example card · 2222',type:'credit',opening:-960000,openingAt:0}],subscriptions:[],settings:{cycleStartDay:1,monthBudget:5000000,categoryBudgets:{Food:1000000}},native:false});}
 function categories(){return [...new Set([...baseCategories,...Object.keys(data.settings.categoryBudgets||{}).filter(id=>!C.noteBudgetTarget(id)),...data.entries.filter(e=>['expense','refund'].includes(e.kind)).map(e=>e.category).filter(c=>c&&c!=='Unsorted')])];}
 function read(){if(native){const value=JSON.parse(bridge.getData());if(!Array.isArray(value.entries))throw Error(value.error||'Could not load records');data=C.normalize(value);}else if(window.PaisaCloud){data=C.normalize(window.PaisaCloud.readLocal());data.cloud=window.PaisaCloud.status();localUndo=data.previewUndo||[];for(const e of data.entries)e.remembered=S.rows(data.rules).some(r=>r.id===e.merchantKey&&!r.deleted); }else if(demo){if(!data.entries.length)data=samples();}else{try{const value=JSON.parse(localStorage.getItem('paisa-preview'));if(value){data=C.normalize(value);localUndo=data.previewUndo||[];}}catch{}}}
 function persist(){if(!native&&!demo){data.previewUndo=localUndo;if(window.PaisaCloud)window.PaisaCloud.saveLocal(data);else localStorage.setItem('paisa-preview',JSON.stringify(data));}}
 function call(method,arg){if(!native)return {ok:true};const raw=arg===undefined?bridge[method]():bridge[method](arg),r=raw?JSON.parse(raw):{ok:true};if(r.ok===false)throw Error(r.error);return r;}
 function notice(text,undoId=''){clearTimeout(noticeTimer);$('notice').replaceChildren(document.createTextNode(text));if(undoId){const b=document.createElement('button');b.textContent='Undo';b.className='undo-action';b.dataset.undo=undoId;$('notice').append(b);}const close=document.createElement('button');close.textContent='×';close.className='notice-close';close.setAttribute('aria-label','Dismiss message');close.onclick=()=>$('notice').style.display='none';$('notice').append(close);$('notice').style.display='flex';noticeTimer=setTimeout(()=>$('notice').style.display='none',undoId?7000:4500);}
 function account(id){return data.accounts.find(a=>a.id===id);}
 function accountOptions(value,types=null,empty=false){return (empty?'<option value="">Not linked</option>':'')+data.accounts.filter(a=>!a.deleted&&(!types||types.includes(a.type))).map(a=>`<option value="${esc(a.id)}" ${a.id===value?'selected':''}>${esc(a.id==='bank:default'?'Unassigned bank':a.name)}</option>`).join('');}
 function options(values,current){return values.map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('');}
 function bankId(){return data.accounts.find(a=>!a.deleted&&a.type==='bank'&&!needsBankReview(a))?.id||'bank:default';}
 function localCommit(label,patches){window.PaisaCloud?.assertEditable();const next=C.clone(data),changes=[];for(const p of patches){const list=next[p.table],at=list.findIndex(e=>e.id===p.row.id);changes.push({table:p.table,id:p.row.id,before:at<0?null:C.clone(list[at]),after:C.clone(p.row)});if(at<0)list.unshift(p.row);else list[at]=p.row;}const removed=patches.filter(p=>p.table==='entries'&&p.row.deleted).map(p=>p.row.id);if(removed.length>=25){next.sync=S.snapshot(next).sync;next.sync.approvals.push({id:uid(),action:'bulk-delete',ids:removed});}C.validate(next);if(window.PaisaCloud)window.PaisaSyncCore.validate(next,C);data=next;const id=uid();localUndo.push({id,label,changes});localUndo=localUndo.slice(-20);data.undo={id,label};persist();return id;}
 function finish(r,message){if(native)read();selected.clear();selecting=false;render();notice(message,r?.undoId||'');}
 function saveRow(row,message='Entry saved.'){if(window.PaisaCloud)read();const expected=row._editBase;delete row._editBase;const latest=data.entries.find(e=>e.id===row.id);if(expected&&latest&&!S.same(C.editableEntry(latest),expected))throw Error('This entry changed while you were editing. Reopen it before saving.');if(latest)for(const key of ['sources','reference','parserRevision','merchantKey','bank','source','sourcePackage','fingerprint'])if(Object.hasOwn(latest,key))row[key]=C.clone(latest[key]);row.id||=uid();row.note||='';row.person||='';row.pending=false;row.userEdited=true;delete row.captureReview;row.account=account(row.accountId)?.name||row.account||'Bank';if(native){const sent={...row,...(expected?{_editBase:expected}:{})};if(!data.entries.some(e=>e.id===row.id))sent.id='';const result=call('save',JSON.stringify(sent));finish(result,message);return;}const patches=[{table:'entries',row}];const old=data.entries.find(e=>e.id===row.id);if(row.subId&&old?.subId!==row.subId){const sub=C.clone(data.subscriptions.find(s=>s.id===row.subId));if(!sub)throw Error('Subscription not found');sub.nextDue=C.nextDue(sub,row.date);sub.lastPaidAt=row.date;patches.push({table:'subscriptions',row:sub});}const id=localCommit(old?'Edit entry':'Add entry',patches);finish({undoId:id},message);}
 function saveEntity(table,row){row.id||=uid();if(native){const sent={...row};if(!data[table].some(e=>e.id===row.id))sent.id='';finish(call('saveEntity',JSON.stringify({table,row:sent})),'Saved');}else finish({undoId:localCommit('Save '+table,[{table,row}])},'Saved');}
 function saveConfig(config){if(native){call('saveSettings',JSON.stringify(config));read();}else{if(window.PaisaCloud)read();data.settings={...data.settings,...config};C.validate(data);persist();}render();}
 function undoRecord(row){const clean=C.clone(row);for(const key of ['sources','reference','parserRevision','remembered'])delete clean[key];return clean;}
 function undo(id){window.PaisaCloud?.assertEditable();if(window.PaisaCloud)read();if(native){call('undo',id);read();}else{const op=localUndo.find(o=>o.id===id);if(!op)throw Error('Undo is no longer available in this preview');const next=C.clone(data);for(const c of op.changes){const at=next[c.table].findIndex(e=>e.id===c.id);if(at<0||!S.same(undoRecord(next[c.table][at]),undoRecord(c.after)))throw Error('Record changed; Undo would overwrite it.');if(c.before===null)next[c.table][at].deleted=true;else{const restored=C.clone(c.before);for(const key of ['sources','reference','parserRevision'])if(Object.hasOwn(next[c.table][at],key))restored[key]=next[c.table][at][key];next[c.table][at]=restored;}}C.validate(next);if(window.PaisaCloud)window.PaisaSyncCore.validate(next,C);data=next;localUndo=localUndo.filter(o=>o.id!==id);data.undo=localUndo.length?{id:localUndo.at(-1).id,label:localUndo.at(-1).label}:null;persist();}selected.clear();render();notice('Change undone');}
 function cycleRows(){return data.entries.filter(e=>!e.deleted&&C.inRange(e,period,anchor,data.settings.cycleStartDay,customDates));}
 function dateLabel(){
  const [start,end]=C.range(period,anchor,data.settings.cycleStartDay,customDates);
  const short=value=>new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
  if(period==='all')return 'All recorded history';
  if(period==='custom')return new Date(start).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+' – '+new Date(end-1).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
  if(period==='day')return short(start);
  if(period==='month'&&data.settings.cycleStartDay===1)return new Date(start).toLocaleDateString('en-IN',{month:'long',year:'numeric'});
  return short(start)+' – '+short(end-1);
 }
 function periods(all=false){
  const choices=[['day','Today'],['week','Week'],['month','Month'],['custom','Range'],...(all?[['all','All']]:[])];
  const disabled=period==='all'||period==='custom';
  return `<div class="period" role="group" aria-label="Time period">${choices.map(([key,label])=>`<button data-period="${key}" aria-pressed="${period===key}" ${key==='custom'?'aria-label="Choose date range"':''}>${label}</button>`).join('')}</div><div class="period-nav"><button class="icon-btn" data-shift="-1" aria-label="Previous period" ${disabled?'disabled':''}>${icon('back')}</button>${period==='custom'?`<button class="text-btn range-label" id="editRange" aria-label="Edit date range">${esc(dateLabel())}</button>`:`<span>${esc(dateLabel())}</span>`}<button class="icon-btn" data-shift="1" aria-label="Next period" ${disabled?'disabled':''}>${icon('next')}</button></div>`;
 }
 function title(eyebrow,heading,back=false){return `${back?'<button class="text-btn back-link" data-go="home">‹ Home</button>':''}<p class="eyebrow">${eyebrow}</p><h1>${heading}</h1>`;}
 function entry(e){
  const incoming=['income','borrow','receive','refund'].includes(e.kind),isSelected=selected.has(e.id);
  const when=Number.isFinite(new Date(e.date).getTime())?transactionDate.format(e.date):'';
  return `<button class="entry-row ${isSelected?'selected-entry':''}" data-entry="${esc(e.id)}" ${selecting?`aria-pressed="${isSelected}"`:''} aria-label="${esc(e.title)}, ${esc(money(e.amount))}, ${esc(C.TYPES[e.kind])}${when?', '+esc(when):''}"><span class="entry-icon ${incoming?'in':''}">${selecting?(isSelected?'✓':'○'):incoming?'↙':e.kind==='transfer'?'⇄':e.kind==='card_payment'?'CC':esc((e.category||'?').slice(0,2).toUpperCase())}</span><span class="entry-copy"><span class="entry-title">${esc(e.title)}</span><span class="entry-sub">${e.syncHold?'Needs review · excluded from totals':e.captureReview?'Confirm SMS entry':e.duplicateOf?'Possible duplicate':e.pending?'Review purpose':esc(e.kind==='expense'?e.category:C.TYPES[e.kind])} · ${esc(account(e.accountId)?.name||e.account)}</span>${transactionTime(e.date,when)}${e.note?`<span class="entry-note">Note: ${esc(e.note)}</span>`:''}</span><span class="entry-amount ${incoming?'in':''}">${incoming?'+':e.kind==='transfer'?'':'−'}${money(e.amount)}</span></button>`;
 }
 function trackingSources(){
  const current=data.captureWorkspace!==false;
  return {
   sms:current&&!!data.sms,
   inbox:current&&!!data.readSms,
   gmail:current&&!!data.notificationAccess&&data.settings.captureNotifications&&data.settings.emailApps.includes('com.google.android.gm'),
   bank:current&&!!data.notificationAccess&&data.settings.captureNotifications&&data.settings.bankApps.length>0
  };
 }
 function trackingReminder(){
  if(!native)return '';
  const {sms,gmail,bank}=trackingSources();
  if(sms||gmail||bank)return '';
  return `<button type="button" class="tracking-reminder" id="openTrackingSetup">
   <span class="tracking-reminder-icon">${icon('list')}</span>
   <span><strong>Set up automatic tracking</strong><small>Capture supported bank payments.</small></span>
   ${icon('next')}
  </button>`;
 }
 function homeEntries(rows){
  return rows.sort(entryOrders[entryOrder][1]).slice(0,5).map(entry).join('')||'<p class="empty">Add your first entry.</p>';
 }
 function home(){
  const s=C.stats(data.entries,period,anchor,data.settings,data.accounts,customDates);
  const rows=cycleRows();
  const pending=rows.filter(capturePending).length,syncReviews=syncReviewRows().length;
  const cats=Object.entries(s.categories).sort((a,b)=>b[1]-a[1]),limit=data.settings.monthBudget;
  const budget=limit>0&&period==='month'&&C.inRange({date:Date.now()},'month',anchor,data.settings.cycleStartDay)
   ?{left:limit-s.expense,ratio:s.expense/limit}:null;
  return `<div class="intro">${title('YOUR MONEY, AT A GLANCE','Your money,<br>made clear.')}</div>${periods()}<section class="hero" aria-label="Expenses"><p class="hero-label">${period==='day'?'Net spending today':period==='week'?'Net spending this week':period==='custom'?'Net spending in date range':'Net spending this cycle'}</p><p class="hero-amount numeric">${money(s.expense)}</p><p class="hero-foot">${icon('check')} Recorded spends${syncReviews?' · totals need review':s.pending?' · some categories pending':''}</p></section>${trackingReminder()}<div class="metrics"><div class="metric"><p class="meta">Money in</p><p class="value numeric">${money(s.moneyIn)}</p></div><div class="metric"><p class="meta">Money out</p><p class="value numeric">${money(s.moneyOut)}</p></div></div><p class="cash-note">Cash flow includes loans. Own transfers are excluded from spending.</p>${budget?`<button class="budget-peek" data-go="budgets"><span class="between"><strong>Monthly budget</strong><span>${budget.left>=0?money(budget.left)+' left':money(-budget.left)+' above limit'}</span></span><span class="track"><span class="fill" data-percent="${Math.min(100,Math.max(0,budget.ratio*100))}"></span></span></button>`:''}${pending?`<button class="review-banner" id="reviewAll"><span class="review-count">${pending}</span><span class="grow"><strong>Review captured entries</strong><span>Category / capture / possible matches</span></span>${icon('next')}</button>`:''}${syncReviews?`<button class="review-banner" data-go="needs"><span class="review-count">${syncReviews}</span><span class="grow"><strong>Needs a look</strong><span>Sync decisions</span></span>${icon('next')}</button>`:''}${!data.entries.length&&window.PaisaWeb?'<section class="welcome"><h3>Your phone and computer, connected.</h3><p>Connect Google to restore your phone’s records, or add your first entry here.</p><button class="primary block" data-go="sync">Set up optional sync</button></section>':''}<div class="between section-title"><h3>Spending by category</h3><span class="meta">${cats.length} categories</span></div>${cats.length?cats.map(([c,n])=>`<div class="category"><strong>${esc(c)}</strong><strong class="numeric">${money(n)}</strong><div class="track"><div class="fill" data-percent="${s.expense>0?Math.min(100,Math.max(0,n/s.expense*100)):0}"></div></div></div>`).join(''):'<p class="empty">No spending recorded for this period.</p>'}<div class="between section-title"><h3>Recent activity</h3><button class="text-btn" id="viewAll">View all</button></div>${sortControl()}<div id="homeEntries">${homeEntries(rows)}</div>`;
 }
 function searchTotals(rows){
  const totals=C.searchSummary(rows);
  const metrics=[['spent','Spending'],['lent','Money lent'],['borrowed','Money borrowed'],['received','Repayments received'],['repaid','Repayments paid'],['income','Income'],['cardPayments','Card bill payments'],['transfers','Own transfers']].filter(([key])=>key==='spent'||totals[key]>0);
  return `<section class="search-summary" id="searchSummary" aria-label="Search result totals"><div class="between"><h3>Search totals</h3><button class="text-btn" id="clearSearch">Clear search</button></div><p class="page-note">${totals.count} counted · “${esc(query.trim())}” · ${esc(dateLabel())}</p><dl class="search-metrics">${metrics.map(([key,label])=>`<div><dt>${label}</dt><dd class="numeric" data-total="${key}">${money(totals[key])}</dd></div>`).join('')}</dl><p class="summary-note">Net spending includes refunds. Loans and repayments are separate. Unconfirmed SMS and possible duplicates are excluded.</p></section>`;
 }
 function tagBrowser(rows){
  const tags=C.tagIndex(rows);if(!tags.length)return '';
  return `<details class="tag-browser"><summary>Browse note tags</summary><div class="tag-list">${tags.map(tag=>`<button class="chip" data-tag="${esc(tag.label)}">${esc(tag.label)} <span class="muted">${tag.count}</span></button>`).join('')}</div></details>`;
 }
 function reportForm(){
  if(reportBusy){notice('A report is being prepared. Please wait a moment.');return;}
  reportSnapshot=window.PaisaReports.createReport(data,{period,anchor,customDates,query,accountId:accountFilter,onlyPending,periodLabel:dateLabel()});
  const report=reportSnapshot;
  showSheet('Export report',`<p class="report-period">${esc(report.period)}</p><p class="sheet-note report-scope">${esc(report.filters)}</p><div class="report-summary"><div><span class="meta">Matching entries</span><strong>${report.rows.length}</strong></div><div><span class="meta">Net spending</span><strong class="numeric">${money(report.totals.expense)}</strong></div></div>${report.excluded?`<p class="sheet-note">${report.excluded} unconfirmed or possible duplicate entries are shown with their status and excluded from totals.</p>`:''}<div class="stack report-formats"><button type="button" class="secondary report-format" data-report-format="xlsx"><strong>Excel (.xlsx)</strong><span>Summary, categories and sortable transactions</span></button><button type="button" class="secondary report-format" data-report-format="pdf"><strong>PDF (.pdf)</strong><span>Summary, categories and a readable transaction list</span></button></div><p class="sheet-note">Uses the period and filters shown above. Notes and tags are included. Reports are readable files, not encrypted backups.</p><p id="reportStatus" role="status" aria-live="polite"></p>`,'<button type="button" class="secondary" id="closeReport">Cancel</button>','ACTIVITY');
  formMode='report';$('sheet').classList.add('report-sheet');
 }
 async function downloadReport(format){
  if(reportBusy)return;const report=reportSnapshot;if(!report)return;
  if(native&&typeof bridge.exportReport!=='function'){ $('formError').textContent='Update the Android app to use Excel and PDF export.';return; }
  reportBusy=true;$('formError').textContent='';const status=$('reportStatus');status.textContent='Preparing '+(format==='xlsx'?'Excel':'PDF')+' report…';
  const buttons=[...$('sheetBody').querySelectorAll('[data-report-format]')];buttons.forEach(b=>b.disabled=true);
  try{
   const bytes=await window.PaisaReports.generate(report,format);
   if(!$('sheet').open||reportSnapshot!==report||formMode!=='report')return;
   if(bytes.byteLength>16*1024*1024)throw Error('This report is too large. Choose a shorter date range and retry.');
   const name=report.filename+'.'+format;
   if(native){let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const result=JSON.parse(bridge.exportReport(format,name,btoa(binary)));if(!result.ok)throw Error(result.error||'Could not save report');close();notice('Choose where to save your report.');}
   else{const mime=format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',url=URL.createObjectURL(new Blob([bytes],{type:mime})),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);close();notice('Report download started.');}
  }catch(error){if($('sheet').open&&reportSnapshot===report){$('formError').textContent=error.message||'Could not create report. Please retry.';status.textContent='';}}
  finally{reportBusy=false;buttons.forEach(b=>b.disabled=false);}
 }
 function activity(){
  const scoped=cycleRows().filter(e=>(!onlyPending||capturePending(e))&&(!accountFilter||e.accountId===accountFilter||e.toAccountId===accountFilter));
  const rows=scoped.filter(e=>C.matchesQuery(e,query)).sort(entryOrders[entryOrder][1]),searching=C.searchTokens(query).length>0;
  return `${title('EVERY RUPEE, RECORDED','Activity')}<div class="activity-tools">${!selecting?`<button class="secondary export-report" id="exportReport">${icon('download')}Export</button>`:''}<button class="text-btn" id="toggleSelect">${selecting?'Done':'Select'}</button>${data.undo?`<button class="text-btn" data-undo="${esc(data.undo.id)}">Undo last change</button>`:''}</div>${periods(true)}<div class="search-row"><label class="sr-only" for="searchEntries">Search notes, tags, people and amounts</label><input id="searchEntries" type="search" enterkeyhint="search" placeholder="Search notes, tags, people…" value="${esc(query)}"><button class="secondary" id="filterAccounts">${accountFilter?'Account':'Accounts'}</button></div><p class="search-hint">Notes are searchable automatically. Fuel also finds Petrol.</p><div id="searchExtras">${!searching?tagBrowser(scoped):''}</div>${sortControl()}<div id="activityResults"><div class="filter-row" ${searching&&!onlyPending&&!accountFilter?'hidden':''}><button class="chip" data-pending="false" aria-pressed="${!onlyPending}">All payments</button><button class="chip" data-pending="true" aria-pressed="${onlyPending}">Review pending</button>${accountFilter?`<button class="chip" id="clearAccount">${esc(account(accountFilter)?.name)} ×</button>`:''}</div>${searching?searchTotals(rows):''}${selecting?`<div class="selection-toolbar"><strong>${selected.size} selected</strong><button class="text-btn" id="selectVisible">Select visible</button><div class="row"><button class="secondary" id="bulkCategory" ${selected.size?'':'disabled'}>Category</button><button class="secondary danger" id="bulkDelete" ${selected.size?'':'disabled'}>Delete</button></div></div>`:''}<p class="page-note" role="status">${rows.length} matching entries · ${selecting?'tap to select':'tap to edit'}</p>${rows.map(entry).join('')||'<p class="empty">No payments match these filters. Try a shorter name or a wider period.</p>'}</div>`;
 }
 function syncEntryButton(){$('addEntry').hidden=page==='sync'||page==='budgets'||page==='activity'&&(selecting||C.searchTokens(query).length>0);}
 function refreshSearchResults(){
  $('notice').style.display='none';syncEntryButton();
  const template=document.createElement('template');template.innerHTML=activity();
  for(const id of ['searchExtras','activityResults']){
   const current=$(id),next=template.content.querySelector('#'+id);
   if(current&&next)current.replaceChildren(...next.childNodes);
  }
 }
 function debts(){const list=C.debts(data.entries),loans=C.loanPositions(data.entries),receive=list.reduce((s,d)=>s+d.receive,0),pay=list.reduce((s,d)=>s+d.pay,0);return `${title('KEEP TRACK OF WHAT IS OWED','Loans & repayments')}<p class="page-note">Original loans and linked repayments, together.</p><div class="metrics"><div class="metric"><p class="meta">You are owed</p><p class="value numeric">${money(receive)}</p></div><div class="metric"><p class="meta">You owe</p><p class="value numeric">${money(pay)}</p></div></div>${loans.filter(l=>l.remaining>0).map(l=>`<section class="ledger"><div class="between"><div><h3>${esc(l.person)}</h3><p class="meta">${l.kind==='lend'?'To receive':'To repay'} · ${new Date(l.date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</p></div><strong class="ledger-amount">${money(l.remaining)}</strong></div><div class="row spaced"><button class="secondary" data-loan="${esc(l.id)}">History / link payment</button><button class="text-btn" data-settle="${esc(l.id)}">${l.kind==='lend'?'Receive repayment':'Record repayment'}</button></div></section>`).join('')||'<p class="empty">No outstanding loans.</p>'}<button class="secondary block spaced" id="addDebt">Add a loan</button>`;}
 function loanPage(){const loan=C.loanPositions(data.entries).find(l=>l.id===loanFocus);if(!loan)return '<p class="empty">Loan not found</p>';return `<button class="text-btn" data-go="debts">‹ Loans</button>${title('ORIGINAL LOAN + REPAYMENTS',esc(loan.person))}<section class="metric spaced"><p class="meta">${loan.kind==='lend'?'To receive':'To repay'}</p><p class="value numeric">${money(loan.remaining)}</p><p class="meta">Original ${money(loan.amount)}</p></section><div class="stack spaced"><button class="primary" data-linkloan="${esc(loan.id)}" ${loan.remaining?'':'disabled'}>Link existing payment</button><button class="secondary" data-settle="${esc(loan.id)}" ${loan.remaining?'':'disabled'}>Record manual repayment</button></div><h3 class="section-title">Repayment history</h3>${loan.repayments.map(r=>entry(r)).join('')||'<p class="empty">No repayments recorded yet.</p>'}<button class="text-btn" data-entry="${esc(loan.id)}">Edit original entry</button>`;}
 function cards(){return `${title('STAY AHEAD OF YOUR BILLS','Bills & cards')}<p class="page-note">Get reminders before bills are due. Only recorded payments count as paid.</p><button class="secondary block" data-go="subscriptions">Subscriptions & recurring bills</button>${data.bills.map(b=>{const left=C.billRemaining(b,data.entries);return `<section class="bill-card"><div class="between"><h3>${esc(b.name)}</h3><span class="badge">${left?'Due':'Paid'}</span></div><p class="bill-total numeric">${money(left)}</p><p class="due">Due · ${esc(b.due)}</p><p class="meta">${b.kind==='utility'?'Utility bill':'Statement'} ${money(b.amount)} · Paid ${money(b.amount-left)}</p>${left?`<div class="stack spaced"><button class="secondary" data-linkbill="${esc(b.id)}">Link existing payment</button><button class="text-btn" data-paybill="${esc(b.id)}">Record manual bill payment</button></div>`:''}<button class="text-btn" data-editbill="${esc(b.id)}">Edit bill</button></section>`;}).join('')||'<p class="empty">Add your first statement or utility bill.</p>'}<button class="secondary block spaced" id="addBill">Add bill / statement</button>`;}
 function legacyCardAccount(a){return a.type==='bank'&&/^bank:[a-z0-9-]+:\d{4}$/.test(a.id)&&data.accounts.some(card=>!card.deleted&&card.type==='credit'&&card.id==='credit:'+a.id.slice(5));}
 function needsBankReview(a){
  if(a.type!=='bank')return false;
  const linked=data.sync?.aliases?.some(link=>link.bankLink&&!link.reversed&&link.target===a.id);
  return !linked&&(legacyCardAccount(a)||/^bank:(?:default$|bank:)|:unknown$/.test(a.id)||/\bdebit card\b/i.test(a.name));
 }
 function accountsPage(){
  const accounts=data.accounts.filter(a=>!a.deleted);
  const referenced=new Set([...data.entries,...data.bills,...data.subscriptions].filter(row=>!row.deleted).flatMap(row=>[row.accountId,row.toAccountId]));
  const primary=accounts.filter(a=>!needsBankReview(a));
  const review=accounts.filter(a=>needsBankReview(a)&&(referenced.has(a.id)||a.opening||a.snapshot!==undefined||a.editVersion));
  function card(a){
   const b=C.balance(a,data.entries),needsReview=needsBankReview(a),legacy=legacyCardAccount(a);
   const label=needsReview?'Needs account review':a.type==='credit'?(b.amount<0?'Recorded outstanding':'Recorded credit balance'):a.type==='cash'?'Cash in hand':'Recorded balance';
   const name=a.id==='bank:default'?'Unassigned bank payments':a.name;
   const linkable=a.type==='bank'&&a.id!=='bank:default'&&!legacy&&primary.some(target=>target.type==='bank'&&target.id!==a.id);
   return `<section class="ledger"><div class="between"><div><h3>${esc(name)}</h3><p class="meta">${label}</p></div>${needsReview?'':`<strong class="ledger-amount numeric">${money(a.type==='credit'?Math.abs(b.amount):b.amount)}</strong>`}</div>
    <p class="page-note">${needsReview?(legacy?'Older captures may belong to the matching credit card.':a.id==='bank:default'?'Choose a funding account in each payment’s details.':'Check the payment source before linking this row to a bank account.'):(esc(b.source)+(b.asOf?' · '+new Date(b.asOf).toLocaleString('en-IN'):''))}</p>
    <div class="row"><button class="secondary" data-history="${esc(a.id)}">Account history</button>${needsReview?'':`<button class="text-btn" data-editaccount="${esc(a.id)}">Edit / correct balance</button>`}</div>
    ${linkable?`<button class="text-btn" data-link-bank="${esc(a.id)}">Link to bank account</button>`:''}${legacy&&native?`<button class="text-btn" data-recheck-card="${esc(a.id)}">Recheck old card receipts</button>`:''}</section>`;
  }
  return `${title('BANK, CARD & CASH','Accounts',true)}<p class="page-note">Balances use recorded entries and the latest available SMS, rather than a live bank connection.</p>${primary.map(card).join('')}${review.length?'<h3 class="section-title">Needs account review</h3>'+review.map(card).join(''):''}<button class="secondary block spaced" id="addAccount">Add account / wallet</button>`;
 }
 function linkBankForm(source){
  const targets=data.accounts.filter(a=>!a.deleted&&a.type==='bank'&&a.id!==source.id&&!needsBankReview(a));
  if(!targets.length)throw Error('Add the matching bank account first.');
  const suffix=source.id.match(/:\d{4}$/)?.[0];
  const matches=suffix?targets.filter(a=>a.id.endsWith(suffix)):[];
  const suggested=matches.length===1?matches[0].id:'';
  showSheet('Link to bank account',`<p class="sheet-note">Link ${esc(source.name)} only if both rows belong to the same bank account. Paisa moves the linked history and keeps the latest balance point.</p>
   <label>Keep this account name<select id="linkBankTarget" required><option value="">Choose bank account</option>${targets.map(a=>`<option value="${esc(a.id)}" ${a.id===suggested?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>`,
   '<button type="submit" class="primary" id="confirmBankLink">Link bank accounts</button>','ACCOUNTS');
  formMode='bankLink';editing=source;
 }
 function budgets(){
  const rows=C.budgetStatus(data),[start,end]=C.range('month',Date.now(),data.settings.cycleStartDay);
  const short=value=>new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
  return `<div class="between budget-heading"><h1>Budget</h1><button class="primary" id="addBudget">Add budget</button></div>
  <div class="between budget-cycle"><p class="page-note">${esc(short(start)+' – '+short(end-1))}</p><button class="text-btn" id="monthlyBudget">Change cycle</button></div>
  ${rows.map(b=>`<section class="ledger budget-limit" data-low="${b.low}">
   <div class="between"><h3>${esc(b.name)}</h3><strong class="budget-remaining numeric">${money(Math.max(0,b.left))} left</strong></div>
   <p class="page-note">${b.type==='category'?'Category · ':b.type==='note'?(b.name.startsWith('#')?'Tag · ':'Note · '):''}Spent ${money(b.spent)} / ${money(b.limit)}</p>
   <div class="track" aria-hidden="true"><div class="fill" data-percent="${Math.max(0,Math.min(100,b.ratio*100))}"></div></div>
   ${b.left<0?`<p class="budget-warning">You have spent ${money(-b.left)} more than your allocated budget.</p>`:b.low?'<p class="budget-warning">Budget running low</p>':''}
   <button class="text-btn" data-editbudget="${esc(b.id)}" data-budget-type="${b.type}" aria-label="Edit ${esc(b.name)} budget">Edit budget</button>
  </section>`).join('')||'<p class="empty">Add a monthly limit for overall spending, a category, or a note or tag.</p>'}`;
 }
 function subscriptions(){const candidates=C.recurringCandidates(data);return `${title('RENEWALS, WITHOUT SURPRISES','Subscriptions',true)}<p class="page-note">Upcoming dates are reminders. Capture or link the actual payment when it happens.</p>${data.subscriptions.map(s=>`<section class="ledger"><div class="between"><div><h3>${esc(s.name)}</h3><p class="meta">${s.active===false?'Paused':esc(s.cycle)} · Next ${esc(s.nextDue)}</p></div><strong>${money(s.amount)}</strong></div><div class="row spaced"><button class="secondary" data-linksub="${esc(s.id)}" ${s.active===false?'disabled':''}>Link / record payment</button><button class="text-btn" data-editsub="${esc(s.id)}">Edit / pause</button></div></section>`).join('')||'<p class="empty">Add a subscription or recurring rent payment.</p>'}<button class="secondary block spaced" id="addSub">Add subscription</button>${candidates.length?`<details class="spaced"><summary>Possible recurring payments (${candidates.length})</summary>${candidates.map((s,i)=>`<div class="ledger"><div class="between"><span>${esc(s.name)} · ${money(s.amount)}</span><button class="text-btn" data-candidate="${i}">Review</button></div></div>`).join('')}</details>`:''}`;}
 const bankApps=[['HDFC Bank','com.hdfcbank.android.now','com.snapwork.hdfc'],['ICICI iMobile','com.csam.icici.bank.imobile'],['SBI YONO','com.sbi.lotusintouch'],['Axis Bank','com.axis.mobile'],['Kotak Bank','com.kotak.bank.mobile','com.msf.kbank.mobile'],['Google Pay','com.google.android.apps.nbu.paisa.user'],['PhonePe','com.phonepe.app'],['Paytm','net.one97.paytm']];
 function tracking(){if(window.PaisaWeb)return `${title('CAPTURE ON YOUR PHONE','Tracking',true)}<section class="ledger"><h3>Automatic capture runs on Android</h3><p class="page-note">Enable supported SMS or selected bank and Gmail notifications in Paisa on your phone. Connect the same Google account on both devices to see those recorded payments here.</p><button class="secondary block" data-go="sync">Open account & sync</button></section>`;const cfg=data.settings;return `${title('CAPTURE, WITH YOUR PERMISSION','Tracking',true)}<section class="ledger"><div class="between"><h3>Bank SMS</h3><span class="badge">${data.sms?'Permission on':'Off'}</span></div><p class="page-note">Supported formats process on this phone. OTPs and personal chats are ignored.</p><div class="row"><button class="secondary" id="enableSms">SMS permission</button><button class="text-btn" id="importSms">Import last 30 days</button></div>${data.setupSmsScan==='failed'?'<button class="text-btn" id="retrySetupSms">Retry 2-month scan</button>':''}</section><section class="ledger"><h3>Gmail & bank app alerts</h3><p class="page-note">Track visible Gmail payment-email notifications. Full inbox sync is not included; truncated alerts may be missed.</p><label class="check-label"><input id="tEnabled" type="checkbox" ${cfg.captureNotifications?'checked':''}>Track selected app notifications</label><label class="check-label spaced"><input id="tGmail" type="checkbox" ${cfg.emailApps.includes('com.google.android.gm')?'checked':''}>Gmail payment alerts</label><details class="spaced"><summary>Select bank/payment apps</summary><div class="stack spaced">${bankApps.map(([name,pkg])=>`<label class="check-label"><input type="checkbox" data-bankapp="${pkg}" ${bankApps.find(x=>x[1]===pkg).slice(1).some(p=>cfg.bankApps.includes(p))?'checked':''}>${esc(name)}</label>`).join('')}</div><label class="spaced">Other bank app package (optional)<input id="tCustom" value="${esc(cfg.bankApps.filter(p=>!bankApps.some(x=>x.slice(1).includes(p))).join(','))}" placeholder="com.example.bank"></label></details><p class="page-note">Android notification access: ${data.notificationAccess?'granted':'not granted'}. Only selected apps are processed.</p><div class="stack"><button class="secondary" id="saveTracking">Save selected apps</button><button class="text-btn" id="enableNotificationAccess">Open notification-access settings</button></div></section><section class="ledger"><h3>Bill & budget reminders</h3><p class="page-note">One grouped check around 9 AM. Android battery settings may delay delivery. A low-budget warning is sent at 10% remaining or less, once per budget per cycle.</p><label class="check-label"><input id="tReminders" type="checkbox" ${cfg.reminders?'checked':''}>Enable reminders</label><button class="text-btn" id="enableNotifications">${data.notifications?'Notification permission on':'Allow reminder notifications'}</button><button class="secondary block" id="saveReminders">Save reminder preference</button></section><section class="ledger"><h3>Import an email</h3><p class="page-note">Share bank-email text to Paisa, paste it here or choose an .eml/text file. Preview before importing; original email text is not stored.</p><div class="row"><button class="secondary" id="emailPaste">Paste email text</button><button class="text-btn" id="emailFile">Choose file</button></div></section>${cfg.lastCaptureAt?`<p class="page-note">Last capture: ${new Date(cfg.lastCaptureAt).toLocaleString('en-IN')} · ${esc(cfg.lastCaptureSource)}</p>`:''}${native?'':'<p class="page-note">This browser preview cannot read phone messages or notifications.</p>'}`;}
 function cloudAction(action,revision=0){if(action==='connect')saveConfig({syncPreference:'google'});if(native){const r=JSON.parse(bridge.cloudAction(action,Number(revision)||0));if(r.ok===false)throw Error(r.error);if(!['disconnect','local','remote'].includes(action))notice('Preparing cloud action…');}else if(window.PaisaCloud){Promise.resolve(window.PaisaCloud.action(action,Number(revision)||0)).then(()=>{if(action==='disconnect'&&formMode==='profile')prepareAccountGoogle();}).catch(e=>notice(e.message));}else throw Error('Google sync is available in the Android app and hosted Paisa web app.');}
 let accountPreparing=false,accountAuthError='',accountCloseTimer;
 function accountStatus(){const value=C.syncStatus(data.settings,data.cloud);return {...value,offline:value.offline??!navigator.onLine};}
 function profileAvatar(status,large=false){const view=window.PaisaAccount.presentation(status);return `<span class="profile-avatar ${large?'large-avatar':''}"><span class="profile-initials" ${view.image?'hidden':''}>${view.connected?esc(view.initials):icon('user')}</span>${view.image?`<img data-profile-avatar src="${esc(view.image)}" alt="" width="64" height="64">`:''}</span>`;}
 function profileBody(status){const view=window.PaisaAccount.presentation(status),stamp=status.lastSyncAt?new Date(status.lastSyncAt).toLocaleString('en-IN'):'Not synced yet';
  return `<div class="profile-identity">${profileAvatar(status,true)}<h3>${view.connected?esc(view.name):'Welcome to Paisa'}</h3>${view.connected?`<p class="profile-email">${esc(view.email)}</p>`:'<p class="profile-description">Connect to automatically combine your records and manage your money across devices.</p>'}</div>
  ${view.connected?`<section class="profile-sync" data-sync-state="${view.kind}" aria-live="polite"><p class="profile-status"><span class="sync-dot" aria-hidden="true"></span>${esc(view.text)}</p><p class="profile-last">Last synced: ${esc(stamp)}</p>${status.error?`<p class="profile-error">${esc(status.error)}</p>`:''}${status.accountMismatch?'<p class="profile-description">These local records belong to another Google account. Review the workspace before syncing.</p>':''}<button type="button" class="primary block" id="accountSyncNow" ${status.busy||status.offline||status.readOnly?'disabled':''}>${view.action==='setup'?'Enable automatic sync':view.action==='resume'?'Resume sync':view.action==='review'?'Review sync':'Sync now'}</button>${view.action==='setup'?'<p class="profile-description">Connect to automatically combine your records and sync changes across devices.</p>':''}</section>`:
  `<div id="accountGoogleMount"></div><button type="button" class="primary block profile-google" id="profileConnect" ${!status.googleSignInAvailable||status.offline||status.readOnly?'disabled':''}>Continue with Google</button><p class="profile-local">${status.offline?'Offline · local mode active':'Local mode active · no login required'}</p>${status.pairCode?`<p class="profile-description">Confirm code <strong>${esc(status.pairCode)}</strong> in your browser.</p><button type="button" class="secondary block" id="profileFinishLogin">Continue in browser</button><button type="button" class="text-btn block" id="profileCancelLogin">Cancel connection</button>`:''}${accountAuthError||status.error?`<p class="profile-error" role="alert">${esc(accountAuthError||status.error)}</p>`:''}${!status.googleSignInAvailable?'<p class="profile-description">Cloud sync requires a configured Paisa server.</p>':''}`}
  ${view.connected&&!status.user?.name?'<button type="button" class="text-btn block" id="accountRefreshProfile">Refresh Google profile</button><div id="accountProfileMount"></div><p class="profile-description">Confirm your Google account once to load its name and photo.</p>':''}<div class="profile-menu"><button type="button" class="profile-menu-item" id="accountSettings">${icon('settings')}<span>App settings</span>${icon('next')}</button>${view.connected?'<button type="button" class="profile-menu-item" id="accountSignOut" '+(status.busy?'disabled':'')+'>'+icon('logout')+'<span>Sign out</span></button>':''}<button type="button" class="profile-menu-item" id="accountManageSync">${icon('card')}<span>Account & sync settings</span>${icon('next')}</button></div>`;
 }
 function refreshAccountUI(){
  const status=accountStatus(),view=window.PaisaAccount.presentation(status),button=$('settings');
  button.innerHTML=profileAvatar(status)+(view.connected?`<span class="profile-badge ${view.kind}" aria-hidden="true"></span>`:'');button.setAttribute('aria-label','Account'+(view.connected?': '+(status.user.name||status.user.email)+'. '+view.text:'. Local mode'));button.setAttribute('aria-expanded',String(formMode==='profile'&&$('sheet').open));
  if(formMode==='profile'&&$('sheet').open){const oldMount=$('accountGoogleMount'),oldProfileMount=$('accountProfileMount'),focused=document.activeElement?.id;$('sheetBody').innerHTML=profileBody(status);const mount=$('accountGoogleMount');if(oldMount&&mount&&!view.connected)mount.replaceWith(oldMount);if(oldProfileMount&&$('accountProfileMount'))$('accountProfileMount').replaceWith(oldProfileMount);if(focused&&$(focused)&&focused!=='profileConnect')$(focused).focus({preventScroll:true});if($('profileConnect')&&oldMount?.querySelector('iframe,button,div[role="button"]'))$('profileConnect').hidden=true;}
 }
 async function prepareAccountGoogle(){
  if(native||!window.PaisaCloud||accountPreparing||accountStatus().connected||accountStatus().offline||accountStatus().readOnly)return;
  accountPreparing=true;accountAuthError='';try{await window.PaisaCloud.startSignIn($('accountGoogleMount'),true);if($('profileConnect')&&$('accountGoogleMount')?.childElementCount)$('profileConnect').hidden=true;}catch(error){accountAuthError=error.message;refreshAccountUI();}finally{accountPreparing=false;}
 }
 function profilePanel(){accountAuthError='';showSheet('Your account',profileBody(accountStatus()),'','PAISA');formMode='profile';$('sheet').classList.add('account-sheet');refreshAccountUI();prepareAccountGoogle();}
 function conflictValue(value,field){if(value===undefined||value===null)return 'Not present';if(field==='$accounting'||field==='$record'){return [C.TYPES[value.kind]||'',Number.isSafeInteger(value.amount)?money(value.amount):'',value.accountId?account(value.accountId)?.name||value.accountId:'',value.person||'',value.note||''].filter(Boolean).join(' · ')||JSON.stringify(value);}return typeof value==='object'?JSON.stringify(value):String(value);}
 let smsRepairToken='';
 function previewSmsRepair(){
  let preview;
  if(native)preview=call('repairSmsReviews','');
  else{
   const current=S.snapshot(window.PaisaCloud?window.PaisaCloud.readLocal():data);
   const result=window.PaisaSafeSync.repairSmsReviews(current);
   preview={copies:result.copies,reviews:result.reviews,token:window.PaisaSafeSync.hash(S.canonical(current))};
  }
  smsRepairToken=preview.token;
  showSheet('Duplicate repair preview',
   `<p class="sheet-note">${preview.copies?`${preview.copies} repeated SMS copies can be combined. This would clear ${preview.reviews} review items. Saved payment details are preserved.`:'No repeated SMS copies qualify for automatic repair.'}</p>`,
   preview.copies?'<button type="button" class="primary" id="applySmsRepair">Repair proven duplicates</button>':'','');
 }
 async function applySmsRepair(){
  const token=smsRepairToken;
  if(!token)return;
  smsRepairToken='';
  try{
   const result=native?call('repairSmsReviews',token):await window.PaisaCloud.repairSmsReviews(token);
   close();read();render();notice(`${result.reviews} duplicate review items cleared.`);
  }catch(error){$('formError').textContent=error.message;}
 }
 function syncReviewRows(){return window.PaisaSafeSync.open(data);}
 function syncReviewValue(v){if(v===undefined||v===null)return 'Not recorded';if(typeof v!=='object')return String(v);return [v.title,C.TYPES[v.kind],Number.isSafeInteger(v.amount)?money(v.amount):'',v.category,v.person,v.note].filter(Boolean).join(' · ')||'Record details';}
 function needsPage(){const reviews=syncReviewRows(),busy=data.cloud?.busy;return `${title('REVIEW ONLY WHAT MATTERS','Needs a look',true)}<p class="page-note">Recorded totals may change after review. Pending financial changes are preserved here.</p><button class="secondary block" id="reviewCapturedOnly">Review captured entries</button>${reviews.some(r=>r.kind==='repeat'&&r.reason==='Captured identity has incompatible records')?'<button class="secondary block spaced" id="previewSmsRepair">Preview duplicate repair</button>':''}${reviews.map(r=>`<section class="ledger sync-review-card"><span class="badge">${r.kind==='repeat'?'Possible repeat':r.kind==='account'?'Matching account':r.kind==='integrity'?'Payment needs checking':r.kind==='recovery'?'Recover a record':'Changed on two devices'}</span><h3>${esc(r.label||r.a?.title||r.a?.name||'Review records')}</h3>${r.reason?`<p class="page-note">${esc(r.reason)}</p>`:''}${['edit','metadata'].includes(r.kind)?`<div class="review-options">${r.options.map((v,i)=>`<button type="button" class="secondary" data-sync-review="${esc(r.id)}" data-choice="${i?'second':'first'}" ${busy?'disabled':''}><span>Keep this value</span><strong>${esc(syncReviewValue(v))}</strong></button>`).join('')}</div><button class="text-btn" data-sync-review="${esc(r.id)}" data-choice="dismiss">Keep current record</button>`:r.kind==='repeat'?`<p class="page-note">${esc(syncReviewValue(r.a))}</p><p class="page-note">${esc(syncReviewValue(r.b))}</p><p class="small muted">${r.a?.syncHold||r.b?.syncHold?'The imported copy stays outside totals until you choose.':'Both recorded payments remain counted until you decide.'}</p><div class="review-options"><button class="primary" data-sync-review="${esc(r.id)}" data-choice="same" ${busy?'disabled':''}>Same payment</button><button class="secondary" data-sync-review="${esc(r.id)}" data-choice="separate" ${busy?'disabled':''}>Two payments</button></div>`:r.kind==='account'?`<p class="page-note">Only combine accounts you know are the same. Retain one opening/SMS balance; balances are not added together.</p>${[r.a,r.b].map((a,i)=>`<button class="secondary block spaced" data-sync-review="${esc(r.id)}" data-choice="${i?'second':'first'}" ${busy?'disabled':''}>Same account · keep ${esc(a.name)} balance ${money(a.snapshot??a.opening??0)}</button>`).join('')}<button class="text-btn block" data-sync-review="${esc(r.id)}" data-choice="separate">Different accounts</button>`:r.kind==='integrity'?`${r.changes.map(c=>`<p class="page-note">Pending: ${esc(syncReviewValue(c.row))}</p>`).join('')}<div class="stack"><button class="secondary" data-sync-review="${esc(r.id)}" data-choice="apply" ${busy?'disabled':''}>Try pending change</button>${r.changes.filter(c=>c.table==='entries').length===1?`<button class="secondary" data-edit-sync-review="${esc(r.id)}">Edit pending payment</button>`:''}<button class="text-btn" data-sync-review="${esc(r.id)}" data-choice="keep" ${busy?'disabled':''}>Keep recorded version</button></div>`:r.kind==='recovery'?`<p class="page-note">${esc(syncReviewValue(r.row))}</p><button class="primary block" data-sync-review="${esc(r.id)}" data-choice="restore">Restore this record</button><button class="text-btn block" data-sync-review="${esc(r.id)}" data-choice="keep">Keep deleted</button>`:''}</section>`).join('')||'<p class="empty">No synchronization items need review.</p>'}`;}
 function recentDeletedPage(){const rows=(data.recentlyDeleted||data.entries).filter(e=>e.deleted&&!e.duplicateOf&&!e.transferLinkedTo);return `${title('BRING BACK A RECORD','Recently deleted',true)}<p class="page-note">Restoring a record keeps newer records. Linked repayments and bills must remain valid.</p>${rows.map(e=>`<section class="ledger"><h3>${esc(e.title)}</h3><p class="page-note">${money(e.amount)} · ${new Date(e.date).toLocaleDateString('en-IN')}</p><button class="secondary" data-restore-deleted="${esc(e.id)}">Restore record</button></section>`).join('')||'<p class="empty">No deleted records to restore.</p>'}`;}
 function accountSync(){const status=C.syncStatus(data.settings,data.cloud),view=window.PaisaAccount.presentation(status),history=status.head?.history||[],reviews=syncReviewRows(),summary=status.summary,stamp=n=>n?new Date(n).toLocaleString('en-IN'):'Not yet';return `${title('YOUR RECORDS, CONNECTED','Account & sync',true)}
 <section class="ledger"><h3>${status.connected?esc(status.user.name||'Google account'):'Optional cloud backup & sync'}</h3><p class="page-note">${status.connected?esc(status.user.email):'Connecting automatically combines your records and syncs changes across devices. Paisa remains usable without an account.'}</p><p class="page-note">Records are backed up with Paisa, linked to your Google account. Raw bank SMS and OTPs stay on your phone.</p>${status.connected?`<p class="profile-status">${esc(view.text)}</p><p class="page-note">Last synced: ${esc(stamp(status.lastSyncAt))}</p>${status.error?`<p class="profile-error">${esc(status.error)}</p>`:''}${status.accountMismatch?`<p class="page-note">The current workspace belongs to ${esc(status.boundEmail||'another account')}. It and its unsynced changes will stay separate.</p><button class="primary block" data-cloud="switch">Open this account's records</button>`:status.cloudCleared?'<button class="primary block" data-cloud="backupAgain">Back up again</button>':`<button class="primary block" data-cloud="sync" ${status.busy||status.offline?'disabled':''}>${status.enabled?'Sync now':'Enable automatic sync'}</button>${status.enabled?'<button class="text-btn block" data-cloud="pause">Pause sync on this device</button>':''}`}<button class="text-btn block" data-cloud="disconnect" ${status.busy?'disabled':''}>Sign out</button>`:`<div id="googleSignInMount"></div><button class="primary block" id="connectGoogle" ${!status.googleSignInAvailable||status.offline?'disabled':''}>Continue with Google</button>${status.pairCode?`<p class="page-note">Match code <strong>${esc(status.pairCode)}</strong> and confirm the selected email in your browser.</p><button class="secondary block" data-cloud="openLogin">Continue in browser</button><button class="text-btn block" data-cloud="disconnect">Cancel connection</button>`:''}${status.error?`<p class="profile-error">${esc(status.error)}</p>`:''}`}</section>
 ${summary?`<section class="ledger sync-complete"><h3>Your records are ready</h3><p class="page-note">${summary.deviceCount} from this device · ${summary.cloudCount} from cloud · ${summary.duplicatesMerged} confirmed repeats combined.</p><strong>${summary.activeCount} active records</strong><p class="page-note">${summary.reviewCount} items need a look.</p><button class="text-btn" data-cloud="dismissSummary">Got it</button></section>`:''}
 ${reviews.length?`<button class="review-banner" data-go="needs"><span class="review-count">${reviews.length}</span><span class="grow"><strong>Needs a look</strong><span>Payments, edits or matching accounts</span></span>${icon('next')}</button>`:''}
 ${status.pairId?`<section class="ledger"><h3>Connect your phone</h3><p class="page-note">Code <strong>${esc(status.pairInfo?.code||'Loading…')}</strong>. Confirm this is your phone and the email shown above before its records are uploaded.</p>${status.pairInfo?.approved?'<p class="page-note">Approved. Return to Paisa; records will combine automatically.</p><a class="secondary block" href="paisa-sync://connected">Return to Paisa</a>':status.connected?'<button class="primary block" data-cloud="pair.approve">Approve this phone connection</button>':'<p class="page-note">Sign in above to continue.</p>'}</section>`:''}
 <details class="ledger spaced"><summary>Recovery & advanced controls</summary><p class="page-note">Recover missing records keeps newer entries. Full rollback affects all connected devices and needs confirmation.</p><button class="secondary block" data-go="recent">Recently deleted</button>${(status.recovery||[]).map(r=>`<div class="recovery-row"><span>${esc(r.reason)}<span class="meta">${esc(stamp(r.created))}</span></span><button class="text-btn" data-local-recovery="${esc(r.id)}">Recover</button></div>`).join('')}${history.map(h=>`<div class="recovery-row"><span>${esc(stamp(h.updated))}<span class="meta">${h.entryCount} records · version ${h.revision}</span></span><button class="text-btn" data-cloud="recover" data-revision="${h.revision}">Recover missing</button><button class="text-btn" data-cloud="rollback" data-revision="${h.revision}">Full rollback</button></div>`).join('')}${(data.sync?.aliases||[]).filter(a=>!a.reversed).slice(-5).map(a=>`<div class="recovery-row"><span>Combined ${esc(a.original?.title||a.original?.name||'records')}</span><button class="text-btn" data-undo-combine="${esc(a.id)}">${a.bankLink?"Undo bank link":"Undo combine"}</button></div>`).join('')}<button class="secondary block spaced" id="syncBackup">Encrypted backup & export</button>${status.connected?'<button class="text-btn danger block" data-cloud="delete">Delete cloud copies</button>':''}</details>${native&&status.webUrl?`<p class="page-note"><a href="${esc(status.webUrl)}" data-openweb="true">Open Paisa on a computer</a></p>`:''}`;}
 function resolveSyncReview(id,choice,edited){if(native){const r=call('resolveSync',JSON.stringify({id,choice,edited}));read();render();notice('Review saved');}else if(window.PaisaCloud)window.PaisaCloud.resolveReview(id,choice,edited).catch(e=>notice(e.message));else{data=S.compose(data,window.PaisaSafeSync.resolve(data,id,choice,edited));persist();render();}}

 function dataPage(){return `${title('YOUR DATA, YOUR COPY','Backup & export',true)}<section class="ledger"><h3>Full encrypted backup</h3><p class="page-note">Accounts, transactions, notes, rules, loan links, bills, budgets and subscriptions in one password-protected file. Keep the password; it cannot be recovered.</p><button class="secondary block" id="backupExport" ${native||window.PaisaCloud?'':'disabled'}>Create encrypted backup</button>${data.settings.lastBackupAt?`<p class="page-note">Last saved: ${new Date(data.settings.lastBackupAt).toLocaleString('en-IN')}</p>`:''}</section><section class="ledger"><h3>Restore on this phone</h3><p class="page-note">Restore replaces current data after confirmation. A password-encrypted local safety copy is made first.</p><button class="secondary block" id="backupRestore" ${native?'':'disabled'}>Restore backup</button>${data.safetyBackup?'<button class="text-btn" id="exportSafetyBackup">Export pre-restore safety copy</button><p class="page-note">Uses the password you entered for that restore.</p>':''}</section><section class="ledger"><h3>Transactions CSV</h3><p class="page-note">For Sheets/Excel analysis. A CSV is not a full app backup.</p><button class="secondary block" id="exportCsv">Export CSV</button></section><p class="page-note">${native?'Google sync is optional. Uninstalling deletes local records on this phone; saved cloud copies remain.':'Encrypted file backup/restore is available in the Android APK. CSV works on this browser.'}</p>`;}
 function render(){const pages={home,activity,debts,cards,sync:accountSync,needs:needsPage,recent:recentDeletedPage,accounts:accountsPage,budgets,subscriptions,tracking,data:dataPage,loan:loanPage};$('main').innerHTML=(pages[page]||home)();$('main').querySelectorAll('.fill[data-percent]').forEach(e=>{e.style.width=Math.max(0,Math.min(100,Number(e.dataset.percent)))+'%';});document.querySelectorAll('[data-nav]').forEach(b=>{if(b.dataset.nav===page||page==='loan'&&b.dataset.nav==='debts')b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});syncEntryButton();refreshAccountUI();refreshRestoreSetup();refreshTrackingSetup();}
 function go(next){$('notice').style.display='none';page=next;selected.clear();selecting=false;if(next==='home'&&period==='all')period='month';render();$('main').scrollTop=0;window.scrollTo(0,0);}
 function close(immediate=false){if(formMode==='permissionHelp'){trackingSetup();return;}clearTimeout(accountCloseTimer);if(!$('sheet').open)return;if(formMode==='profile'&&!immediate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){$('sheet').classList.add('account-closing');accountCloseTimer=setTimeout(()=>$('sheet').close(),140);}else $('sheet').close();}
 function showSheet(heading,body,actions='',eyebrow='QUICK ENTRY'){clearTimeout(accountCloseTimer);$('sheet').classList.remove('report-sheet','account-sheet','account-closing','setup-sheet','permission-sheet');formMode='';editing=null;$('sheetTitle').textContent=heading;$('sheetEyebrow').textContent=eyebrow;$('sheetBody').innerHTML=body;$('sheetActions').innerHTML=actions;$('formError').textContent='';if(!$('sheet').open)$('sheet').showModal();}
 function initialTrackingSetup(){
  if(data.offerTrackingSetup&&data.cloud?.available&&data.trackingSetupMode!=='local'&&!data.cloud.lastSyncAt)restoreTrackingSetup();
  else trackingSetup();
 }
 function styleSetupSheet(permission=false){
  $('sheet').classList.add('setup-sheet');
  if(permission)$('sheet').classList.add('permission-sheet');
  $('sheetTitle').tabIndex=-1;
  $('sheetTitle').focus({preventScroll:true});
 }
 function restoreTrackingSetup(){
  showSheet('Set up Paisa',`
   <section class="setup-restore">
    <span class="setup-restore-mark" aria-hidden="true">₹</span>
    <p id="restoreSetupStatus" role="status"></p>
   </section>
   <div class="setup-choices">
    <button type="button" class="primary block" id="setupRestoreGoogle">Restore with Google</button>
    <button type="button" class="secondary block" id="setupContinueLocal">Continue locally</button>
   </div>`,
   '<button type="button" class="text-btn" id="skipTrackingSetup">Skip setup</button>','');
  formMode='trackingRestore';
  styleSetupSheet();
  refreshRestoreSetup();
 }
 function refreshRestoreSetup(){
  if(formMode!=='trackingRestore'||!$('sheet').open)return;
  const cloud=data.cloud||{};
  if(cloud.connected&&cloud.lastSyncAt){trackingSetup();return;}
  $('restoreSetupStatus').textContent=cloud.error||(cloud.connected?'Restoring your saved Paisa records…':cloud.pairCode?'Approve this phone in your browser to restore your records.':'Already use Paisa? Restore your records before scanning bank SMS.');
  $('setupRestoreGoogle').textContent=cloud.connected?'Retry sync':cloud.pairCode?'Open Google sign-in':'Restore with Google';
  $('setupRestoreGoogle').disabled=!!cloud.busy;
  $('setupRestoreGoogle').hidden=cloud.connected&&cloud.busy;
  $('setupContinueLocal').hidden=!!(cloud.connected||cloud.pairCode||cloud.busy);
 }
 function setupPermissionCard(id,label,graphic,description,action,source){
  return `<section class="setup-source">
   <span class="setup-source-icon">${icon(graphic)}</span>
   <div class="setup-source-content">
    <div class="setup-source-heading"><h3>${label}</h3><span class="badge" id="${id}Status"></span></div>
    <p class="sheet-note" id="${id}Hint"${source==='sms'?' role="status"':''}>${description}</p>
    <div class="setup-source-actions">
     <button type="button" class="secondary" id="${id}">${action}</button>
     <button type="button" class="text-btn permission-help-link" id="${id}Help" data-permission-help="${source}">Can’t give access?</button>
    </div>
    ${source==='sms'?'<button type="button" class="text-btn setup-manual-import" id="setupImportSms" hidden>Import last 30 days</button>':''}
   </div>
  </section>`;
 }
 function trackingSetup(){
  showSheet('Set up automatic tracking',`
   <p class="sheet-note setup-intro">Choose how Paisa captures payments and reminds you.</p>
   <div class="setup-sources">
    ${setupPermissionCard('setupSms','Bank SMS','list','Record supported bank payments.','Allow SMS','sms')}
    ${setupPermissionCard('setupGmail','Gmail payment alerts','card','Capture payment alerts shown in Gmail notifications.','Enable Gmail alerts','gmail')}
    ${setupPermissionCard('setupReminders','Paisa notifications','check','Get reminders for bills, budgets and payments to review.','Allow Paisa alerts','reminders')}
   </div>`,
   '<button type="button" class="text-btn" id="skipTrackingSetup">Skip for now</button><button type="button" class="primary" id="finishTrackingSetup">Done</button>','');
  formMode='trackingSetup';
  styleSetupSheet();
  refreshTrackingSetup();
 }
 function refreshTrackingSetup(){
  if(formMode!=='trackingSetup'||!$('sheet').open)return;
  const {sms,inbox,gmail}=trackingSources(),cloud=data.cloud||{};
  const backfill=data.setupSmsBackfill??data.offerTrackingSetup;
  const scanning=data.setupSmsScan==='scanning',failed=data.setupSmsScan==='failed';
  const waiting=backfill&&!cloud.lastSyncAt&&(cloud.pairCode||cloud.connected&&cloud.enabled&&!cloud.accountMismatch&&!cloud.cloudCleared);
  const smsOn=sms&&inbox;
  $('setupSmsStatus').textContent=scanning?'Scanning':failed?'Retry':smsOn?'On':sms||inbox?'Partial':'Off';
  const smsHint=scanning?'Scanning bank SMS from the last 2 months…':failed?'Retry to finish importing your bank SMS.':data.setupSmsScan==='complete'?'Scan complete. Review captured payments in Activity.':waiting?'Finish restoring your Google records before importing SMS.':backfill?'Track new payments and import supported bank SMS from the last 2 months.':'Use bank SMS to record payments on this phone.';
  if($('setupSmsHint').textContent!==smsHint)$('setupSmsHint').textContent=smsHint;
  $('setupGmailStatus').textContent=gmail?'On':'Off';
  $('setupRemindersStatus').textContent=data.notifications?'On':'Off';
  $('setupSms').hidden=scanning||smsOn&&!failed&&!backfill;
  $('setupSms').disabled=!!waiting;
  $('setupSms').textContent=failed?'Retry scan':smsOn&&backfill?'Import last 2 months':'Allow SMS';
  $('setupSmsHelp').hidden=scanning||!!waiting||smsOn;
  $('setupImportSms').hidden=!!backfill||scanning||!inbox;
  $('setupGmail').hidden=gmail;
  $('setupGmailHelp').hidden=gmail;
  $('setupReminders').hidden=!!data.notifications;
  $('setupRemindersHelp').hidden=!!data.notifications;
  for(const id of ['setupSms','setupGmail','setupReminders']){
   $(id+'Status').classList.toggle('setup-status-on',$(id+'Status').textContent==='On');
  }
 }
 const permissionHelpDetails={
  sms:{title:'SMS access',label:'Permissions → SMS → Allow',instruction:'Select SMS and choose Allow.',image:'sms',alt:'Example SMS permission screen with Allow highlighted.'},
  gmail:{title:'Gmail alert access',label:'Notification access → Paisa',instruction:'Tap Retry Permission to open Notification access. Select Paisa, then turn on access.',image:'alert-access',alt:'Example notification access screen with the Paisa access switch highlighted.'},
  reminders:{title:'Paisa notifications',label:'Notifications → Allow notifications',instruction:'Select Notifications and turn on Allow notifications.',image:'reminders',alt:'Example app notifications screen with Allow notifications highlighted.'}
 };
 function permissionGuideImage(name,alt){
  return `<img class="permission-guide-image" src="permission-guide/${name}.webp" alt="${esc(alt)}" width="560" height="176">`;
 }
 let helpPermission='';
 function permissionHelp(source){
  const details=permissionHelpDetails[source];
  if(!native||!details)return;
  helpPermission=source;
  const sdk=data.androidSdk||0;
  const restricted=source==='gmail'&&sdk>=33||source==='sms'&&sdk>=35;
  showSheet(details.title,`
   <p class="sheet-note setup-intro">Android Settings examples. Labels may vary by phone.</p>
   ${restricted?`<details class="permission-restriction">
    <summary>Android says “Restricted setting”</summary>
    <p class="sheet-note">Open Paisa’s App info. Tap the three-dot menu and choose <strong>Allow restricted settings</strong> if shown. Follow Android’s confirmation for Paisa.</p>
    ${permissionGuideImage('restricted','Example App info menu with Allow restricted settings highlighted.')}
    ${source==='gmail'?'<button type="button" class="text-btn" id="permissionAppInfo">Open App Info</button>':''}
   </details>`:''}
   <ol class="permission-steps">
    ${source==='gmail'?'':`<li><strong>Open Paisa’s App info</strong><p>Use the button below, or go to Android Settings → Apps → Paisa.</p>${permissionGuideImage('app-info','Example Paisa App info screen.')}</li>`}
    <li><strong>${details.label}</strong><p>${details.instruction}</p>${permissionGuideImage(details.image,details.alt)}</li>
    <li><strong>Return to Paisa</strong><p>Tap <strong>Retry Permission</strong> to check access.</p></li>
   </ol>
   ${source==='sms'&&sdk>=29?'<p class="permission-note">If SMS access is missing or unavailable, the installer or your device policy may restrict it. You can use Gmail alerts or add payments manually.</p>':''}`,
    (source==='gmail'?'':'<button type="button" class="secondary" id="permissionAppInfo">Open App Info</button>')+
    '<button type="button" class="primary" id="retryPermission">Retry Permission</button>','');
  formMode='permissionHelp';
  styleSetupSheet(true);
 }
 function requestTrackingPermission(source){
  if(!native)return;
  if(source==='sms'){bridge.setupSms();return;}
  if(source==='reminders'){bridge.notificationPermission();return;}
  if(data.captureWorkspace===false)throw Error('Notification tracking is assigned to another workspace. Open that workspace to enable Gmail alerts.');
  const emailApps=[...new Set([...data.settings.emailApps,'com.google.android.gm'])];
  saveConfig({emailApps,captureNotifications:true});
  if(!data.notificationAccess)bridge.setupGmail();
  else refreshTrackingSetup();
 }
 function settings(){showSheet('Settings',`<div class="settings-menu">${[['sync','Account & sync','Local mode · optional Google sync'],['accounts','Accounts','Cash & account-wise history'],['budgets','Budgets','Monthly limits & salary-day cycle'],['subscriptions','Subscriptions','Recurring payments & next renewals'],['tracking','Tracking & reminders','SMS, Gmail & selected bank alerts'],['data','Backup & export','Encrypted backup, restore & reports']].map(([p,t,s])=>`<button type="button" class="menu-item" data-menu="${p}"><span><strong>${t}</strong><span class="meta">${s}</span></span>${icon('next')}</button>`).join('')}</div><p class="sheet-note">Paisa 1.2.5 · Data stays on this phone.</p>`,'','SETTINGS');}
 function noteTagMarkup(note){return C.noteTags(note,8,true).map(tag=>`<span class="note-tag">#${esc(tag.label)}</span>`).join('');}
 function frequentNotes(entries){
  const used=new Map();
  for(const entry of entries){
   const note=(entry.note||'').trim();
   if(!note)continue;
   const key=note.normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
   const item=used.get(key)||{count:0,note,date:0};
   item.count++;
   if(entry.date>=item.date){item.note=note;item.date=entry.date;}
   used.set(key,item);
  }
  return [...used.values()].sort((a,b)=>b.count-a.count||b.date-a.date).slice(0,3).map(item=>item.note);
 }
 function noteSuggestions(id){
  const entries=C.active(data.entries),notes=frequentNotes(entries),tags=C.tagIndex(entries).slice(0,5);
  const button=(value,label,tag='')=>`<button type="button" class="suggestion-chip" data-note-field="${id}" data-note-suggestion="${esc(value)}" data-note-tag="${esc(tag)}">${esc(label)}</button>`;
  return `${notes.length?`<div class="entry-suggestions"><strong>Most used notes</strong><div class="suggestion-list">${notes.map(note=>button(note,note)).join('')}</div></div>`:''}
   ${tags.length?`<div class="entry-suggestions"><strong>Most used tags</strong><div class="suggestion-list">${tags.map(tag=>button('#'+tag.label,'#'+tag.label,tag.key)).join('')}</div></div>`:''}`;
 }
 function insertNoteSuggestion(button){
  const field=$(button.dataset.noteField),suggestion=button.dataset.noteSuggestion,tag=button.dataset.noteTag;
  if(!field)return;
  const current=field.value.trimEnd();
  if(current===suggestion||tag&&C.noteTags(current,Infinity,true).some(item=>item.key===tag))return;
  const next=current?current+(tag?' ':'\n')+suggestion:suggestion;
  if(next.length>field.maxLength){$('formError').textContent='This suggestion would make the note too long.';return;}
  field.value=next;
  field.dispatchEvent(new Event('input',{bubbles:true}));
  $('formError').textContent='';
  field.focus();
  field.setSelectionRange(next.length,next.length);
 }
 function categorySuggestions(entry,choices){
  const allowed=new Set(choices),counts=new Map();
  for(const row of C.active(data.entries)){
   if(!row.pending&&row.kind===entry.kind&&allowed.has(row.category))counts.set(row.category,(counts.get(row.category)||0)+1);
  }
  const frequent=[...counts].sort(([a,an],[b,bn])=>bn-an||a.localeCompare(b)).map(([category])=>category);
  const remembered=entry.kind==='expense'&&entry.source!=='Manual'&&entry.merchantKey
   ?S.rows(data.rules).find(rule=>rule.id===entry.merchantKey&&!rule.deleted)?.category:'';
  const validRemembered=remembered&&remembered!=='Unsorted'?remembered:'';
  return [...new Set([validRemembered,...frequent].filter(Boolean))].slice(0,3);
 }
 function categoryOptions(entry){
  const extra=entry.kind==='income'?incomeCategories:[];
  const choices=[...new Set([...categories(),...extra,entry.category])].filter(c=>c&&c!=='Unsorted');
  const suggested=categorySuggestions(entry,choices);
  const placeholder=entry.category==='Unsorted'||!entry.category?'<option value="Unsorted" selected>Choose a category</option>':'';
  return placeholder+(suggested.length?`<optgroup label="Suggested">${options(suggested,entry.category)}</optgroup>`:'')+options(choices.filter(c=>!suggested.includes(c)),entry.category);
 }
 function reviewCategories(entry){
  const choices=entry.kind==='income'?incomeCategories:categories();
  const suggested=categorySuggestions(entry,choices);
  const buttons=categories=>categories.map(category=>`<button type="button" class="secondary" data-quick="${esc(category)}" data-id="${esc(entry.id)}">${esc(category)}</button>`).join('');
  return `${suggested.length?`<section class="entry-suggestions review-category-suggestions"><strong>Suggested categories</strong><div class="fields-two">${buttons(suggested)}</div></section>`:''}
   <div class="fields-two">${buttons(choices.filter(category=>!suggested.includes(category)))}</div>`;
 }
 function noteField(id,note=''){
  return `<details class="note-field" ${note?'open':''}><summary>Notes & tags <span class="muted">(optional)</span></summary><label>Note<textarea id="${id}" rows="3" maxlength="1000" aria-describedby="${id}Help formError" placeholder="For example: Lunch with a friend, or Petrol #travel">${esc(note)}</textarea></label><p class="sheet-note" id="${id}Help">Notes are searchable. Tap a suggestion or type # to add a tag.</p><div class="note-tags" id="${id}Tags" aria-live="polite">${noteTagMarkup(note)}</div>${noteSuggestions(id)}</details>`;
 }
 function rememberField(e,id){if(e.source==='Manual'||e.kind!=='expense'||!e.merchantKey)return '';return `<label class="check-label" id="rememberLabel"><input type="checkbox" id="${id}" ${e.remembered?'checked':''}>Suggest this category for this person / merchant next time</label>`;}
 function remember(row,on){if(on===undefined||row.source==='Manual'||row.kind!=='expense'||!row.merchantKey)return;if(native){bridge.remember(row.id,row.category,on);read();}else{const e=data.entries.find(e=>e.id===row.id);if(e)e.remembered=on;if(window.PaisaCloud){data.rules=window.PaisaSyncCore.rows(data.rules).filter(r=>r.id!==row.merchantKey);if(on)data.rules.push({id:row.merchantKey,category:row.category});}persist();}render();}
 function transferOffer(e){const other=C.transferMatch(data.entries,e);return other?`<section class="ledger"><h3>Matching bank entry</h3><p class="sheet-note">Same bank reference and amount in ${esc(other.account)}. If both accounts belong to you, link them as one own transfer.</p><button type="button" class="secondary block" data-transferreview="${esc(e.id)}">Review own transfer</button></section>`:'';}
 function transferReview(id){const first=data.entries.find(e=>e.id===id),second=C.transferMatch(data.entries,first);if(!second)throw Error('Matching entry is no longer available');const debit=first.kind==='expense'?first:second,credit=first.kind==='income'?first:second;showSheet('Are both accounts yours?',`<p class="hero-amount numeric">${money(debit.amount)}</p><p>From ${esc(debit.account)}<br>To ${esc(credit.account)}</p><p class="sheet-note">These alerts share the same bank reference. Confirm only if this was a transfer between your own accounts. Linking removes the expense and income from totals, keeps both source records and can be undone.</p>`,`<button type="button" class="primary" data-transferconfirm="${esc(first.id)}" data-other="${esc(second.id)}">Yes, link own transfer</button><button type="button" class="secondary" data-transfercancel="true">Keep as recorded</button>`,'REVIEW MATCH');}
 function review(e){if(e.captureReview){showSheet('Confirm SMS entry',`<p class="sheet-note">This older entry no longer matches a supported completed bank payment. It is excluded from totals until you confirm it. Check the original SMS before keeping it.</p><p class="hero-amount numeric">${money(e.amount)}</p><p>${esc(e.title)} · ${esc(e.account)}${transactionTime(e.date)}</p>`,`<button type="button" class="primary" data-reviewcapture="${esc(e.id)}">Keep / edit transaction</button><button type="button" class="secondary danger" data-dismisscapture="${esc(e.id)}">Remove entry</button>`,'RECHECKED SMS');return;}if(e.duplicateOf){const original=data.entries.find(x=>x.id===e.duplicateOf);showSheet('Same payment?',`<p class="sheet-note">Two sources may describe one payment. Possible match is excluded from totals until you decide.</p><div class="compare-record"><h3>${esc(original?.title||'Original entry')}</h3><p>${money(original?.amount||0)} · ${esc(original?.source)}${transactionTime(original?.date)}</p></div><div class="compare-record"><h3>${esc(e.title)}</h3><p>${money(e.amount)} · ${esc(e.source)}${transactionTime(e.date)}</p></div>`,`<button type="button" class="primary" data-resolvedup="${esc(e.id)}" data-keep="false">Same payment: merge</button><button type="button" class="secondary" data-resolvedup="${esc(e.id)}" data-keep="true">Keep separate</button>`,'REVIEW POSSIBLE MATCH');return;}if(!['expense','income','refund'].includes(e.kind)){edit(e);return;}showSheet('What was it for?',`<div><p class="hero-amount numeric">${money(e.amount)}</p><p class="muted">${esc(e.title)} · ${esc(e.account)}${transactionTime(e.date)}</p></div>${noteField('qNote',e.note)}${reviewCategories(e)}${transferOffer(e)}${rememberField(e,'qRemember')}`,`<button type="button" class="secondary block" id="reviewDetails" data-id="${esc(e.id)}">Loan / repayment / transfer / details</button>`,'PAYMENT DETECTED');}
 function edit(original={},preset={}){
  const e={amount:0,kind:'expense',title:'',category:'Other',accountId:bankId(),person:'',loanId:'',cardId:'',subId:'',billId:'',toAccountId:'',date:Date.now(),source:'Manual',pending:false,note:'',merchantKey:'',...original,...preset};e.originalKind=original.kind;if(original.id)e._editBase=C.editableEntry(original);
  const loans=C.loanPositions(data.entries.filter(x=>x.id!==e.id||!['receive','repay'].includes(x.kind))).filter(l=>l.remaining>0||l.id===e.loanId);
  showSheet(e.id?'Edit entry':'New entry',`<label>Amount (₹)<input id="fAmount" class="amount-input numeric" inputmode="decimal" value="${e.amount?(e.amount/100).toFixed(e.amount%100?2:0):''}" placeholder="0" required></label>${noteField('fNote',e.note)}<label>Name / description <span class="muted">(optional)</span><input id="fTitle" value="${esc(e.title)}" maxlength="100" placeholder="For example: Lunch, salary, Alice"></label><div class="fields-two"><label>Transaction type<select id="fKind">${Object.entries(C.TYPES).map(([k,v])=>`<option value="${k}" ${k===e.kind?'selected':''}>${v}</option>`).join('')}</select></label><label>Payment account<select id="fAccount">${accountOptions(e.accountId)}</select></label></div><label id="categoryLabel">Category<select id="fCategory">${categoryOptions(e)}</select></label><label id="toAccountLabel">Destination account<select id="fToAccount">${accountOptions(e.toAccountId,null,true)}</select></label><label id="personLabel">Person name<input id="fPerson" value="${esc(e.person)}" maxlength="80" placeholder="Who is this loan or repayment with?"></label><label id="loanLabel">Original loan <span class="muted">(optional)</span><select id="fLoan"><option value="">Person total · oldest loans first</option>${loans.map(l=>`<option value="${esc(l.id)}" data-loankind="${l.kind}" ${l.id===e.loanId?'selected':''}>${esc(l.person)} · ${l.kind==='lend'?'To receive':'To repay'} · ${money(l.remaining)}</option>`).join('')}</select></label><label id="billLabel">Card statement<select id="fBill"><option value="">Not linked</option>${data.bills.filter(b=>b.kind!=='utility').map(b=>`<option value="${esc(b.id)}" ${b.id===e.cardId?'selected':''}>${esc(b.name)} · ${money(C.billRemaining(b,data.entries.filter(x=>x.id!==e.id)))}</option>`).join('')}</select></label><details id="expenseLinks" ${e.subId||e.billId?'open':''}><summary>Link a bill / subscription <span class="muted">(optional)</span></summary><div class="stack spaced"><label>Utility bill<select id="fUtility"><option value="">Not linked</option>${data.bills.filter(b=>b.kind==='utility').map(b=>`<option value="${esc(b.id)}" ${b.id===e.billId?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label><label>Subscription<select id="fSub"><option value="">Not linked</option>${data.subscriptions.map(s=>`<option value="${esc(s.id)}" ${s.id===e.subId?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label></div></details><div class="fields-two"><label>Date<input id="fDate" type="date" value="${C.day(e.date)}" max="${C.day(Date.now())}" required></label><label>Time<input id="fTime" type="time" value="${timeForInput(e.date)}" required></label></div>${transferOffer(e)}${rememberField(e,'fRemember')}<p class="sheet-note" id="typeNote"></p>`,`${e.id?'<button type="button" class="secondary danger" id="deleteEntry">Delete</button>':''}<button type="submit" class="primary">Save entry</button>`,e.source==='Manual'?'QUICK ENTRY':'CAPTURED PAYMENT');formMode='entry';editing=e;updateKind();
 }
 function updateKind(){const k=$('fKind').value;for(const [id,show] of [['categoryLabel',['expense','refund','income'].includes(k)],['toAccountLabel',['transfer','card_payment'].includes(k)],['personLabel',['lend','borrow','receive','repay'].includes(k)],['loanLabel',['receive','repay'].includes(k)],['billLabel',k==='card_payment'],['expenseLinks',k==='expense']])$(id).hidden=!show;if($('rememberLabel'))$('rememberLabel').hidden=k!=='expense';if($('fLoan'))for(const o of $('fLoan').options)if(o.value)o.hidden=o.dataset.loankind!==(k==='receive'?'lend':'borrow');$('typeNote').textContent=k==='transfer'?'Own-account and ATM transfers are excluded from income and spending.':k==='card_payment'?'This is money out. The original card purchase already counted as spending.':k==='receive'||k==='repay'?'Linked to a loan, rather than regular income or spending.':k==='lend'||k==='borrow'?'Recorded under Loans, rather than regular income or spending.':'';}
 function billForm(b={}){const e={name:'',amount:0,due:C.day(Date.now()+7*86400000),kind:'card',accountId:'',...b};showSheet(e.id?'Edit bill':'Statement / utility bill',`<label>Name<input id="bName" value="${esc(e.name)}" maxlength="80" required placeholder="HDFC bill / Electricity"></label><label>Bill type<select id="bKind">${options(['card','utility'],e.kind)}</select></label><label>Amount still on this statement (₹)<input id="bAmount" inputmode="decimal" value="${e.amount?e.amount/100:''}" required></label><label>Due date<input id="bDue" type="date" value="${e.due}" required></label><label>Related account <span class="muted">(optional)</span><select id="bAccount">${accountOptions(e.accountId,null,true)}</select></label><p class="sheet-note">Reminders do not pay the bill or create a spend. Link an actual payment when paid.</p>`,'<button class="primary" type="submit">Save bill</button>','BILL REMINDER');formMode='bill';editing=e;}
 function subForm(s={}){const e={name:'',amount:0,cycle:'monthly',nextDue:C.day(Date.now()+7*86400000),category:'Subscriptions',accountId:bankId(),active:true,merchantKey:'',...s};showSheet(e.id?'Edit subscription':'New subscription',`<label>Name<input id="sName" value="${esc(e.name)}" maxlength="80" required placeholder="Spotify / Rent"></label><div class="fields-two"><label>Amount (₹)<input id="sAmount" inputmode="decimal" value="${e.amount?e.amount/100:''}" required></label><label>Cycle<select id="sCycle">${options(['monthly','weekly','yearly'],e.cycle)}</select></label></div><label>Next due date<input id="sDue" type="date" value="${e.nextDue}" required></label><div class="fields-two"><label>Category<select id="sCategory">${options(categories(),e.category)}</select></label><label>Account<select id="sAccount">${accountOptions(e.accountId)}</select></label></div><label class="check-label"><input id="sActive" type="checkbox" ${e.active?'checked':''}>Active renewal reminders</label><p class="sheet-note">The schedule predicts a date; it never creates a paid expense by itself.</p>`,'<button class="primary" type="submit">Save subscription</button>','RECURRING BILL');formMode='sub';editing=e;}
 function accountForm(a={}){const e={name:'',type:'bank',opening:0,openingAt:Date.now(),...a};const dateTime=n=>n?new Date(n-new Date(n).getTimezoneOffset()*60000).toISOString().slice(0,16):'';showSheet(e.id?'Account / balance':'New account',`<label>Account name<input id="aName" value="${esc(e.name)}" maxlength="80" required placeholder="HDFC salary / Cash wallet"></label><label>Type<select id="aType">${options(['bank','cash','credit'],e.type)}</select></label><label>Opening balance / card amount owed (₹)<input id="aOpening" inputmode="decimal" value="${Math.abs(e.opening)/100}" required></label><label>Balance as of <span class="muted">(blank = all recorded history)</span><input id="aDate" type="datetime-local" value="${dateTime(e.openingAt)}"></label>${e.snapshot!==undefined?'<label class="check-label"><input id="aClearSnapshot" type="checkbox">Use this corrected balance instead of the last SMS balance</label>':''}<p class="sheet-note">Card amount owed is stored as a liability. A balance correction does not create income.</p>`,'<button class="primary" type="submit">Save account</button>','ACCOUNTS');formMode='account';editing=e;}
 function budgetCycleForm(){
  showSheet('Monthly cycle',`<label>Month starts on day<input id="cycleDay" type="number" min="1" max="31" value="${data.settings.cycleStartDay}" required></label><p class="sheet-note">For a 25th–24th cycle, enter 25. Shorter months use their last day when needed.</p>`,'<button type="submit" class="primary">Save cycle</button>','BUDGET');
  formMode='budgetCycle';
 }
 function budgetForm(budget){
  const type=budget?.type||(data.settings.monthBudget>0?'category':'overall'),choices=[['overall','Overall'],['category','Category'],['note','Note or tag']];
  showSheet(budget?'Edit budget':'Add budget',`
   <label>Amount (₹)<input id="budgetLimit" inputmode="decimal" value="${budget?budget.limit/100:''}" placeholder="0" required></label>
   <label>Budget type<select id="budgetType">${choices.map(([id,label])=>`<option value="${id}" ${type===id?'selected':''}>${label}</option>`).join('')}</select></label>
   <label id="budgetCategoryLabel">Category<select id="budgetCategory">${options(categories(),budget?.type==='category'?budget.id:'Food')}</select></label>
   <div id="budgetNoteField"><label>Note phrase or tag<input id="budgetNote" type="text" maxlength="80" value="${esc(budget?.type==='note'?budget.name:'')}" placeholder="Weekend trip or #fuel" aria-describedby="budgetNoteHint"></label><p class="sheet-note" id="budgetNoteHint">Use a phrase from your notes, or start with # to match a tag.</p></div>`,
   `${budget?'<button type="button" class="secondary danger" id="removeBudget">Remove</button>':''}<button type="submit" class="primary">Save budget</button>`,'BUDGET');
  formMode='budget';editing=budget||null;updateBudgetFields();
 }
 function updateBudgetFields(){
  const type=$('budgetType').value;
  $('budgetCategoryLabel').hidden=$('budgetCategory').disabled=type!=='category';
  $('budgetNoteField').hidden=$('budgetNote').disabled=type!=='note';
  $('budgetNote').required=type==='note';
 }
 function applyBudgetChange(type,id,limit){
  if(window.PaisaCloud)read();
  let monthBudget=data.settings.monthBudget;
  const categoryBudgets=Object.assign(Object.create(null),data.settings.categoryBudgets);
  if(editing){
   const previous=editing.type==='overall'?monthBudget:categoryBudgets[editing.id];
   if(previous!==editing.limit)throw Error('This budget changed. Reopen it to continue.');
   if(editing.type==='overall')monthBudget=0;
   else delete categoryBudgets[editing.id];
  }
  if(limit>0){
   if(type==='overall'){
    if(monthBudget>0)throw Error('An overall budget already exists. Edit it in Budget.');
    monthBudget=limit;
   }else{
    if(categoryBudgets[id]>0)throw Error('A budget already exists for this selection. Edit it in Budget.');
    categoryBudgets[id]=limit;
   }
  }
  saveConfig({monthBudget,categoryBudgets});close();notice(limit?'Budget saved':'Budget removed');
 }
 function linkForm(type,id){const target=type==='loan'?C.loanPositions(data.entries).find(l=>l.id===id):data[type==='sub'?'subscriptions':'bills'].find(e=>e.id===id),left=type==='loan'?target.remaining:type==='bill'?C.billRemaining(target,data.entries):target.amount;const kinds=type==='loan'?(target.kind==='lend'?['income','receive']:['expense','repay']):type==='bill'&&target.kind!=='utility'?['expense','card_payment']:['expense'];const rows=C.active(data.entries).filter(e=>kinds.includes(e.kind)&&!e.loanId&&!e.subId&&!e.cardId&&!e.billId&&e.id!==id&&e.amount<=left);showSheet('Link an existing payment',`<p class="sheet-note">Choose the real payment already captured or entered. It will be linked in place; no duplicate transaction is added.</p><label>Existing payment<select id="linkEntry" required><option value="">Select payment</option>${rows.map(e=>`<option value="${esc(e.id)}">${esc(e.title)} · ${money(e.amount)} · ${C.day(e.date)}</option>`).join('')}</select></label>${rows.length?'':'<p class="sheet-note">No matching unlinked payment available.</p>'}`,'<button type="submit" class="primary">Link payment</button><button type="button" class="secondary" id="linkManual">Record manually</button>','ORIGINAL PAYMENT');formMode='link';editing={type,target};}
 function manualPayment(type,target){close();if(type==='loan')edit({}, {kind:target.kind==='lend'?'receive':'repay',person:target.person,loanId:target.id,amount:target.remaining,title:target.person+' repayment'});else if(type==='sub')edit({}, {kind:'expense',title:target.name,amount:target.amount,category:target.category,accountId:target.accountId||bankId(),subId:target.id});else edit({}, {kind:target.kind==='utility'?'expense':'card_payment',title:target.name+' payment',amount:C.billRemaining(target,data.entries),category:'Bills',accountId:bankId(),cardId:target.kind==='utility'?'':target.id,billId:target.kind==='utility'?target.id:'',toAccountId:target.kind==='utility'?'':target.accountId||''});}
 function emailForm(text=''){showSheet('Import bank email',`<label>Bank email text<textarea id="emailText" rows="7" maxlength="200000" placeholder="Paste the payment email; do not include an OTP">${esc(text)}</textarea></label><p id="emailPreview" class="sheet-note">Full email text is processed locally and is not retained. Preview first.</p>`,'<button type="button" class="secondary" id="previewEmail">Preview payment</button><button type="submit" class="primary" id="importEmailButton" disabled>Import</button>','EMAIL TRACKING');formMode='email';}
 function passwordForm(restore){showSheet(restore?'Restore encrypted backup':'Create encrypted backup',`<label>Backup password<input id="backupPassword" type="password" minlength="8" autocomplete="${restore?'current-password':'new-password'}" required></label>${restore?'':'<label>Confirm password<input id="backupConfirm" type="password" minlength="8" autocomplete="new-password" required></label>'}<p class="sheet-note">At least 8 characters. Password is not saved. ${restore?'The selected backup will be validated before replacement confirmation.':'Keep this password separately; without it the backup cannot be opened.'}</p>`,`<button type="submit" class="primary">${restore?'Choose backup file':'Choose save location'}</button>`,'YOUR DATA');formMode=restore?'restore':'backup';}

 function dateRangeForm(){
  const [start,end]=period==='custom'?C.range(period,anchor,data.settings.cycleStartDay,customDates):C.range(period==='all'?'month':period,anchor,data.settings.cycleStartDay);
  const from=customDates.from||C.day(start),to=customDates.to||C.day(Math.min(end-1,Date.now()));
  showSheet('Choose date range',`<div class="fields-two"><label>From<input id="rangeFrom" type="date" min="2000-01-01" value="${from}" required></label><label>To<input id="rangeTo" type="date" min="2000-01-01" value="${to}" required></label></div><p class="sheet-note">Both dates are included. This range applies to Home totals, Activity, search results and account history.</p>`,'<button type="button" class="secondary" id="cancelRange">Cancel</button><button type="submit" class="primary">Apply date range</button>','REPORTING PERIOD');
  formMode='dateRange';
 }
 function trackingConfig(){return {captureNotifications:$('tEnabled').checked,emailApps:$('tGmail').checked?['com.google.android.gm']:[],bankApps:[...document.querySelectorAll('[data-bankapp]:checked')].flatMap(b=>bankApps.find(x=>x[1]===b.dataset.bankapp).slice(1)).concat(($('tCustom')?.value||'').split(',').map(p=>p.trim()).filter(Boolean))};}
 function exportCsv(){if(native){bridge.exportCsv();notice('Preparing CSV…');return;}const columns=['date','amount','kind','title','category','account','person','source','note','loanId'];const rows=[columns.join(','),...C.active(data.entries).map(e=>columns.map(k=>{let s=String(k==='date'?new Date(e.date).toISOString():k==='amount'?(e.amount/100).toFixed(2):e[k]||'');if(k!=='amount'&&/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(','))];const url=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'})),link=document.createElement('a');link.href=url;link.download='paisa-preview.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function bulk(operation,category=''){const ids=[...selected];if(!ids.length)throw Error('Select at least one entry');if(native)finish(call('bulk',JSON.stringify({ids,operation,category})),operation==='delete'?'Selected entries deleted':'Categories updated');else{const patches=ids.map(id=>{const row=C.clone(data.entries.find(e=>e.id===id));if(operation==='delete')row.deleted=true;else{if(!['expense','income','refund'].includes(row.kind))throw Error('Select spends/income for category correction');row.category=category;row.pending=false;row.userEdited=true;delete row.captureReview;}return {table:'entries',row};});finish({undoId:localCommit(operation==='delete'?'Bulk delete':'Bulk category correction',patches)},'Selected entries updated');}}
 function resolveDuplicate(id,keep){if(native)finish(call('resolveDuplicate',JSON.stringify({id,keep})),'Match reviewed');else{const row=C.clone(data.entries.find(e=>e.id===id));if(keep)delete row.duplicateOf;else row.deleted=true;finish({undoId:localCommit('Resolve duplicate',[{table:'entries',row}])},'Match reviewed');}close();if(keep){const row=data.entries.find(e=>e.id===id);if(row?.pending)review(row);}}
 document.addEventListener('click',event=>{const webLink=event.target.closest('[data-openweb]');if(webLink&&native){event.preventDefault();bridge.openWeb();return;}const b=event.target.closest('button');if(!b)return;try{
  if(b.dataset.reportFormat){downloadReport(b.dataset.reportFormat);return;}
  if(b.dataset.permissionHelp){permissionHelp(b.dataset.permissionHelp);return;}
  if(b.dataset.cloud){cloudAction(b.dataset.cloud,b.dataset.revision);return;}
  if(b.dataset.nav){go(b.dataset.nav);return;}if(b.dataset.go){go(b.dataset.go);return;}if(b.dataset.menu){close();go(b.dataset.menu);return;}if(b.dataset.undo){undo(b.dataset.undo);return;}
  if(b.dataset.period){if(b.dataset.period==='custom'){dateRangeForm();return;}period=b.dataset.period;anchor=Date.now();selected.clear();render();return;}
  if(b.dataset.tag){query=b.dataset.tag;go('activity');return;}
  if(b.dataset.shift){if(period==='all'||period==='custom')return;const d=new Date(anchor),n=Number(b.dataset.shift);if(period==='month'){const [start]=C.range(period,anchor,data.settings.cycleStartDay);const current=new Date(start),next=new Date(current.getFullYear(),current.getMonth()+n,1);next.setDate(Math.min(data.settings.cycleStartDay,new Date(next.getFullYear(),next.getMonth()+1,0).getDate()));next.setHours(12,0,0,0);anchor=+next;}else{d.setDate(d.getDate()+n*(period==='week'?7:1));anchor=+d;}selected.clear();render();return;}
  if(b.dataset.pending){onlyPending=b.dataset.pending==='true';selected.clear();render();return;}
  if(b.dataset.entry&&data.entries.find(e=>e.id===b.dataset.entry)?.syncHold){go('needs');return;}if(b.dataset.entry){const e=data.entries.find(x=>x.id===b.dataset.entry);if(!e)throw Error('Entry not found');if(selecting&&page==='activity'){if(selected.has(e.id))selected.delete(e.id);else selected.add(e.id);render();}else e.pending||e.duplicateOf?review(e):edit(e);return;}
  if(b.dataset.transfercancel){close();return;}
  if(b.dataset.transferreview){transferReview(b.dataset.transferreview);return;}
  if(b.dataset.transferconfirm){const firstId=b.dataset.transferconfirm,secondId=b.dataset.other;const result=native?call('linkTransfer',JSON.stringify({firstId,secondId})):{undoId:localCommit('Link own-account transfer',C.transferPatches(data.entries,firstId,secondId))};close();finish(result,'Own transfer linked');return;}
  if(b.dataset.reviewcapture){edit(data.entries.find(e=>e.id===b.dataset.reviewcapture));return;}
  if(b.dataset.dismisscapture){const e=data.entries.find(x=>x.id===b.dataset.dismisscapture);if(native)finish(call('remove',e.id),'Entry removed');else finish({undoId:localCommit('Remove unconfirmed SMS',[{table:'entries',row:{...e,deleted:true}}])},'Entry removed');close();return;}
  if(b.dataset.noteSuggestion){insertNoteSuggestion(b);return;}
  if(b.dataset.quick){const e=data.entries.find(x=>x.id===b.dataset.id),row={...e,_editBase:C.editableEntry(e),category:b.dataset.quick,note:$('qNote').value.trim(),pending:false};const enabled=$('qRemember')?.checked;saveRow(row,'Category saved.');remember(row,enabled);close();return;}
  if(b.dataset.loan){loanFocus=b.dataset.loan;go('loan');return;}
  if(b.dataset.settle){const l=C.loanPositions(data.entries).find(l=>l.id===b.dataset.settle);manualPayment('loan',l);return;}
  if(b.dataset.linkloan){linkForm('loan',b.dataset.linkloan);return;}if(b.dataset.linkbill){linkForm('bill',b.dataset.linkbill);return;}if(b.dataset.linksub){linkForm('sub',b.dataset.linksub);return;}
  if(b.dataset.paybill){manualPayment('bill',data.bills.find(x=>x.id===b.dataset.paybill));return;}if(b.dataset.editbill){billForm(data.bills.find(x=>x.id===b.dataset.editbill));return;}
  if(b.dataset.editsub){subForm(data.subscriptions.find(x=>x.id===b.dataset.editsub));return;}if(b.dataset.candidate){subForm(C.recurringCandidates(data)[Number(b.dataset.candidate)]);return;}
  if(b.dataset.syncReview){resolveSyncReview(b.dataset.syncReview,b.dataset.choice);return;}
  if(b.dataset.editSyncReview){const r=syncReviewRows().find(x=>x.id===b.dataset.editSyncReview),candidate=r?.changes.find(c=>c.table==='entries')?.row;if(candidate)edit({...candidate,_syncReviewId:r.id});return;}
  if(b.dataset.localRecovery){if(native){call('recoverLocal',b.dataset.localRecovery);read();render();notice('Records recovered');}else window.PaisaCloud.recoverLocal(b.dataset.localRecovery).catch(e=>notice(e.message));return;}
  if(b.dataset.undoCombine){if(native){call('resolveSync',JSON.stringify({id:b.dataset.undoCombine,action:'undo'}));read();render();}else window.PaisaCloud.undoCombine(b.dataset.undoCombine).catch(e=>notice(e.message));return;}
  if(b.dataset.restoreDeleted){if(native){call('restoreDeleted',b.dataset.restoreDeleted);read();render();}else{const row=data.entries.find(e=>e.id===b.dataset.restoreDeleted);if(row)saveRow({...row,deleted:false},'Record restored');}return;}
  if(b.dataset.history){accountFilter=b.dataset.history;period='all';onlyPending=false;go('activity');return;}if(b.dataset.editaccount){accountForm(account(b.dataset.editaccount));return;}
  if(b.dataset.linkBank){linkBankForm(account(b.dataset.linkBank));return;}
  if(b.dataset.recheckCard){call('recheckCardReceipts',b.dataset.recheckCard);notice('Checking saved card receipts…');return;}
  if(b.dataset.editbudget){const budget=C.budgetStatus(data).find(row=>row.id===b.dataset.editbudget&&row.type===b.dataset.budgetType);if(budget)budgetForm(budget);return;}if(b.dataset.resolvedup){resolveDuplicate(b.dataset.resolvedup,b.dataset.keep==='true');return;}
  switch(b.id){
   case'previewSmsRepair':previewSmsRepair();break;
   case'applySmsRepair':applySmsRepair();break;
   case'reviewCapturedOnly':onlyPending=true;period='all';go('activity');break;
   case'accountSettings':close(true);settings();break;
   case'accountManageSync':close(true);go('sync');break;
   case'profileConnect':if(native)cloudAction('connect');else prepareAccountGoogle();break;
   case'profileFinishLogin':cloudAction('openLogin');break;
   case'profileCancelLogin':cloudAction('disconnect');break;
   case'accountRefreshProfile':if(native)cloudAction('profile');else window.PaisaCloud.startSignIn($('accountProfileMount')).catch(e=>notice(e.message));break;
   case'accountSignOut':cloudAction('disconnect');break;
   case'accountSyncNow':{const view=window.PaisaAccount.presentation(accountStatus());if(view.action==='setup'||view.action==='review'){close(true);go(view.action==='review'&&!accountStatus().accountMismatch&&!accountStatus().cloudCleared?'needs':'sync');}else cloudAction(view.action==='resume'?'resume':'sync');break;}
   case'exportReport':reportForm();break;case'closeReport':close();break;
   case'editRange':dateRangeForm();break;case'cancelRange':close();break;case'clearSearch':query='';selected.clear();render();break;case'settings':profilePanel();break;case'addEntry':edit();break;case'closeSheet':close();break;case'viewAll':onlyPending=false;go('activity');break;case'reviewAll':query='';accountFilter='';onlyPending=true;go('activity');break;
   case'reviewDetails':{const e=data.entries.find(x=>x.id===b.dataset.id);edit(e,{note:$('qNote').value});break;}
   case'addDebt':edit({}, {kind:'lend'});break;case'addBill':billForm();break;case'addSub':subForm();break;case'addAccount':accountForm();break;case'monthlyBudget':budgetCycleForm();break;case'addBudget':budgetForm();break;case'removeBudget':applyBudgetChange(editing.type,editing.id,0);break;
   case'linkManual':{const {type,target}=editing;manualPayment(type,target);break;}
   case'toggleSelect':$('notice').style.display='none';selecting=!selecting;selected.clear();render();break;
   case'selectVisible':document.querySelectorAll('[data-entry]').forEach(row=>selected.add(row.dataset.entry));render();break;
   case'bulkCategory':showSheet('Correct selected categories',`<p class="sheet-note">${selected.size} selected. Notes and amounts stay as recorded. Undo is available.</p><label>Category<select id="bulkValue">${options(categories(),'Other')}</select></label>`,'<button class="primary" type="submit">Apply to selected</button>','BULK CORRECTION');formMode='bulk';break;
   case'bulkDelete':if(confirm(`Delete ${selected.size} selected entries? Undo will be available.`))bulk('delete');break;
   case'deleteEntry':if(confirm('Delete this entry? Linked repayment consistency is checked.')){if(native)finish(call('remove',editing.id),'Entry deleted');else finish({undoId:localCommit('Delete entry',[{table:'entries',row:{...editing,deleted:true}}])},'Entry deleted');close();}break;
   case'filterAccounts':showSheet('Account filter',`<label>Account<select id="accountFilterValue">${'<option value="">All accounts</option>'+accountOptions(accountFilter)}</select></label>`,'<button class="primary" type="submit">Apply filter</button>','ACTIVITY');formMode='filter';break;
   case'clearAccount':accountFilter='';render();break;
   case'openTrackingSetup':if(native)trackingSetup();break;
   case'permissionAppInfo':if(native)bridge.openPaisaAppInfo();break;
   case'retryPermission':if(native){const source=helpPermission;trackingSetup();requestTrackingPermission(source);}break;
   case'setupRestoreGoogle':if(native){
    if(!data.trackingSetupMode){bridge.chooseTrackingSetup('restore');read();}
    cloudAction(data.cloud?.connected?'sync':data.cloud?.pairCode?'openLogin':'connect');
   }break;
   case'setupContinueLocal':if(native){bridge.chooseTrackingSetup('local');read();trackingSetup();}break;
   case'setupSms':case'retrySetupSms':requestTrackingPermission('sms');break;
   case'setupImportSms':if(native){bridge.importSms();notice('Importing supported bank SMS…');}break;
   case'setupGmail':requestTrackingPermission('gmail');break;
   case'setupReminders':requestTrackingPermission('reminders');break;
   case'skipTrackingSetup':case'finishTrackingSetup':close();break;
   case'enableSms':if(native)bridge.permissions();else notice('SMS access is available in the Android APK');break;
   case'importSms':if(native){bridge.importSms();notice('Importing supported bank SMS…');}else notice('SMS import is available on Android');break;
   case'syncBackup':go('data');break;
   case'connectGoogle':cloudAction('connect');break;case'cloudSafetyExport':passwordForm(false);formMode='cloudSafety';break;case'cloudOtherSafetyExport':passwordForm(false);formMode='cloudOtherSafety';break;
   case'saveSyncPreference':{const preference=$('syncGoogle').checked?'google':'local',cloud=C.syncStatus(data.settings,data.cloud);if(preference==='local'&&(cloud.connected||cloud.pairCode)){cloudAction('disconnect');break;}saveConfig({syncPreference:preference});notice(preference==='google'?'Preference saved. Connect an account to enable sync.':'Local mode selected.');break;}
   case'saveTracking':saveConfig(trackingConfig());notice('Selected capture apps saved');break;
   case'enableNotificationAccess':{const cfg=trackingConfig();cfg.captureNotifications=true;saveConfig(cfg);if(native)bridge.notificationAccess();else notice('Android notification access is required on your phone');break;}
   case'enableNotifications':if(native)bridge.notificationPermission();else notice('Reminder notifications run in the Android app');break;
   case'saveReminders':saveConfig({reminders:$('tReminders').checked});notice('Reminder preference saved');break;
   case'emailPaste':emailForm();break;case'emailFile':if(native)bridge.pickEmail();else notice('Share/import an email file in the Android app');break;
   case'previewEmail':if(native){const r=call('previewEmail',$('emailText').value);$('emailPreview').textContent=`${money(r.amount)} · ${r.kind} · ${r.title}. Review the imported entry after saving.`;$('importEmailButton').disabled=false;}else notice('Email parsing is provided by the Android app, not this browser preview');break;
   case'exportSafetyBackup':if(native)bridge.exportSafetyBackup();break;case'backupExport':passwordForm(false);break;case'backupRestore':passwordForm(true);break;case'exportCsv':exportCsv();break;
  }
 }catch(e){if($('sheet').open)$('formError').textContent=e.message;else notice(e.message);}});
 $('sheet').addEventListener('close',()=>{
  $('sheet').classList.remove('account-closing');$('settings').setAttribute('aria-expanded','false');
  if(formMode==='trackingSetup'||formMode==='trackingRestore'){
   formMode='';
   if(native)bridge.finishTrackingSetup();
  }
 });
 $('sheet').addEventListener('cancel',event=>{if(formMode==='profile'||formMode==='permissionHelp'){event.preventDefault();close();}});
 document.addEventListener('error',event=>{const image=event.target;if(image.matches?.('img[data-profile-avatar]')){const fallback=image.parentElement.querySelector('.profile-initials');if(fallback)fallback.hidden=false;image.remove();}},true);
 $('entryForm').addEventListener('submit',event=>{event.preventDefault();try{
  if(formMode==='dateRange'){const dates={from:$('rangeFrom').value,to:$('rangeTo').value};C.range('custom',anchor,data.settings.cycleStartDay,dates);customDates=dates;period='custom';selected.clear();close();render();$('main').scrollTop=0;}
  else if(formMode==='entry'){
   const old=editing,kind=$('fKind').value,loanId=['receive','repay'].includes(kind)?$('fLoan').value:'',loan=C.loanPositions(data.entries.filter(e=>e.id!==old.id||!['receive','repay'].includes(e.kind))).find(l=>l.id===loanId);
   if(['receive','repay'].includes(kind)&&!loanId&&!$('fPerson').value.trim())throw Error('Enter a person name or select the original loan.');
   if(old.pending&&['expense','refund','income'].includes(kind)&&$('fCategory').value==='Unsorted')throw Error('Choose a category to finish reviewing this payment.');
   const day=$('fDate').value,time=$('fTime').value;
   const date=C.day(old.date)===day&&timeForInput(old.date)===time?old.date:+new Date(day+'T'+time);
   const row={...old,amount:C.paise($('fAmount').value),kind,title:$('fTitle').value.trim()||C.TYPES[kind],note:$('fNote').value.trim(),category:['expense','refund','income'].includes(kind)?$('fCategory').value:kind==='card_payment'?'Card bill':'Transfers / Loans',accountId:$('fAccount').value,toAccountId:['transfer','card_payment'].includes(kind)?$('fToAccount').value:'',person:['lend','borrow','receive','repay'].includes(kind)?(loan?.person||$('fPerson').value.trim()):'',loanId,cardId:kind==='card_payment'?$('fBill').value:'',billId:kind==='expense'?$('fUtility').value:'',subId:kind==='expense'?$('fSub').value:'',date,pending:false};delete row.originalKind;if(old.id)row._editBase=old._editBase||C.editableEntry(old);
   if(!Number.isFinite(date)||date>Date.now()+86400000)throw Error('Choose a valid date and time.');if(kind==='transfer')row.unresolvedTransfer=false;if(kind!=='transfer'||row.date!==old.date||row.toAccountId!==old.toAccountId)delete row.creditDate;
   const enabled=$('fRemember')?.checked;if(old._syncReviewId){const edited={...row};delete edited._syncReviewId;delete edited._editBase;delete edited.syncHold;delete edited.syncCandidateFor;resolveSyncReview(old._syncReviewId,'edit',edited);}else{saveRow(row);remember(row,enabled);}close();
  }else if(formMode==='bill'){saveEntity('bills',{...editing,name:$('bName').value.trim(),amount:C.paise($('bAmount').value),due:$('bDue').value,kind:$('bKind').value,accountId:$('bAccount').value});close();}
  else if(formMode==='sub'){const due=$('sDue').value;saveEntity('subscriptions',{...editing,name:$('sName').value.trim(),amount:C.paise($('sAmount').value),cycle:$('sCycle').value,nextDue:due,anchorDay:due===editing.nextDue?(editing.anchorDay||Number(due.slice(-2))):Number(due.slice(-2)),category:$('sCategory').value,accountId:$('sAccount').value,active:$('sActive').checked});close();}
  else if(formMode==='account'){const type=$('aType').value,value=$('aOpening').value.trim(),n=value==='0'?0:C.paise(value),row={...editing,name:$('aName').value.trim(),type,opening:type==='credit'?-n:n,openingAt:$('aDate').value?+new Date($('aDate').value):0,clearSnapshot:!!$('aClearSnapshot')?.checked};if(row.clearSnapshot){delete row.snapshot;delete row.snapshotAt;}saveEntity('accounts',row);close();}
  else if(formMode==='bankLink'){
   const sourceId=editing.id,destinationId=$('linkBankTarget').value;
   if(native){call('linkBankAccounts',JSON.stringify({sourceId,destinationId}));close();finish(null,'Bank accounts linked.');}
   else if(window.PaisaCloud){
    const button=$('confirmBankLink');button.disabled=true;
    window.PaisaCloud.linkBankAccounts(sourceId,destinationId).then(()=>{close();read();finish(null,'Bank accounts linked.');}).catch(error=>{$('formError').textContent=error.message;}).finally(()=>button.disabled=false);
   }else{data=S.compose(data,window.PaisaSafeSync.linkBankAccounts(data,sourceId,destinationId));persist();close();finish(null,'Bank accounts linked.');}
  }
  else if(formMode==='budgetCycle'){const cycle=Number($('cycleDay').value);if(!Number.isInteger(cycle)||cycle<1||cycle>31)throw Error('Choose a month start day from 1 to 31.');saveConfig({cycleStartDay:cycle});close();notice('Monthly cycle saved');}
  else if(formMode==='budget'){
   const type=$('budgetType').value,limit=C.paise($('budgetLimit').value);
   const id=type==='note'?C.noteBudgetKey($('budgetNote').value):type==='category'?$('budgetCategory').value:'total';
   applyBudgetChange(type,id,limit);
  }
  else if(formMode==='bulk'){bulk('category',$('bulkValue').value);close();}
  else if(formMode==='filter'){accountFilter=$('accountFilterValue').value;close();selected.clear();render();}
  else if(formMode==='link'){const e=data.entries.find(e=>e.id===$('linkEntry').value);if(!e)throw Error('Select an existing payment');const {type,target}=editing,row={...e};if(type==='loan'){row.kind=target.kind==='lend'?'receive':'repay';row.person=target.person;row.loanId=target.id;row.cardId='';row.subId='';row.billId='';}else if(type==='sub'){row.kind='expense';row.subId=target.id;row.category=target.category;}else if(target.kind==='utility'){row.kind='expense';row.billId=target.id;row.category='Bills';}else{row.kind='card_payment';row.cardId=target.id;row.toAccountId=target.accountId||'';}saveRow(row,'Existing payment linked; no extra entry added.');close();}
  else if(formMode==='email'){if(!native)throw Error('Use the Android app for email import');const imported=call('importEmail',$('emailText').value);read();close();if(imported.recordType==='bill'){go('cards');notice('Bill reminder imported. Check its due date.');}else{go('activity');onlyPending=true;period='all';render();notice('Email payment imported. Review its purpose.');}}
  else if(['backup','restore','cloudSafety','cloudOtherSafety'].includes(formMode)){const password=$('backupPassword').value;if(password.length<8)throw Error('At least 8 characters required');if(formMode!=='restore'&&password!==$('backupConfirm').value)throw Error('Passwords do not match');const restore=formMode==='restore',safety=formMode==='cloudSafety'||formMode==='cloudOtherSafety',otherSafety=formMode==='cloudOtherSafety';$('backupPassword').value='';if($('backupConfirm'))$('backupConfirm').value='';if(native){if(safety)bridge.exportCloudSafety(password);else if(restore)bridge.restoreBackup(password);else bridge.exportBackup(password);}else if(window.PaisaCloud&&!restore){Promise.resolve(safety?window.PaisaCloud.exportSafety(password,otherSafety):window.PaisaCloud.downloadBackup(data,password)).catch(e=>notice(e.message));}else throw Error('Restore encrypted files in the Android app, or use a saved cloud copy here.');close();notice(restore?'Choose your encrypted backup…':'Encrypting full backup…');}
 }catch(e){$('formError').textContent=e.message;}});
 document.addEventListener('change',event=>{try{
  if(event.target.id==='entrySort'){
   if(!Object.hasOwn(entryOrders,event.target.value))return;
   entryOrder=event.target.value;
   if(page==='home')$('homeEntries').innerHTML=homeEntries(cycleRows());
   if(page==='activity')refreshSearchResults();
   return;
  }
  if(event.target.id==='budgetType')updateBudgetFields();if(event.target.id==='fKind'||event.target.id==='fAccount')updateKind();if(event.target.id==='fLoan'){const l=C.loanPositions(data.entries.filter(e=>e.id!==editing.id||!['receive','repay'].includes(e.kind))).find(l=>l.id===event.target.value);if(l)$('fPerson').value=l.person;}if(event.target.id==='fBill'){const bill=data.bills.find(b=>b.id===event.target.value);if(bill?.accountId)$('fToAccount').value=bill.accountId;}}catch(e){$('formError').textContent=e.message;}});
 document.addEventListener('keydown',event=>{if(event.target.id==='searchEntries'&&event.key==='Enter'){event.preventDefault();event.target.blur();$('searchSummary')?.scrollIntoView({block:'start'});}});
 document.addEventListener('input',event=>{if(event.target.id==='searchEntries'){query=event.target.value;selected.clear();refreshSearchResults();}if(['qNote','fNote'].includes(event.target.id)){const tags=$(event.target.id+'Tags');if(tags)tags.innerHTML=noteTagMarkup(event.target.value);}if(event.target.id==='emailText'&&$('importEmailButton'))$('importEmailButton').disabled=true;});
 document.querySelector('.wordmark').addEventListener('click',event=>{event.preventDefault();go('home');});
 $('sheet').addEventListener('click',event=>{if(event.target===$('sheet')){const r=$('sheet').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
 window.paisaRefresh=()=>{try{read();render();}catch(e){notice(e.message);}};window.paisaNotice=notice;window.paisaOpen=id=>{const e=data.entries.find(e=>e.id===id);if(e)e.pending||e.duplicateOf?review(e):edit(e);};window.paisaImportText=text=>{read();emailForm(text);};window.paisaBack=()=>{if($('sheet').open){close();return true;}if(page!=='home'){go('home');return true;}return false;};
 $('demoBanner').hidden=native||!!window.PaisaWeb;read();render();window.paisaGoSync=()=>go('sync');window.paisaGoBudget=()=>go('budgets');if(native&&data.offerTrackingSetup===true)initialTrackingSetup();
})();
