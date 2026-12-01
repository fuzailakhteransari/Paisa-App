/* Local report snapshots. All totals use the same accounting rules as Activity. */
(function(root){
 'use strict';
 const C=typeof module==='object'&&module.exports?require('./finance.js'):root.PaisaCore;
 const clean=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
 const money=value=>'₹'+new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value/100);
 const stamp=value=>new Date(value).toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const explanation='Net spending includes refunds. Loans, repayments, card bill payments and own transfers are separate. Unconfirmed captures and possible duplicates are excluded from totals.';
 const metrics=[['Net spending','expense'],['Income','income'],['Money in','moneyIn'],['Money out','moneyOut'],['Money lent','lent'],['Money borrowed','borrowed'],['Repayments received','received'],['Loan repayments','repaid'],['Card bill payments','cardPayments'],['Own transfers','transfers']];
 function createReport(data,options={}){
  const {period='month',anchor=Date.now(),customDates={},query='',accountId='',onlyPending=false}=options;
  const settings=data.settings||{},[from,to]=C.range(period,anchor,settings.cycleStartDay||1,customDates);
  const accountName=id=>clean(data.accounts?.find(a=>a.id===id)?.name||id||'');
  const matches=(data.entries||[]).filter(e=>!e.deleted&&C.inRange(e,period,anchor,settings.cycleStartDay||1,customDates)&&(!onlyPending||e.pending||e.duplicateOf)&&(!accountId||e.accountId===accountId||e.toAccountId===accountId)&&C.matchesQuery(e,query)).sort((a,b)=>b.date-a.date||String(a.id).localeCompare(String(b.id)));
  const counted=new Set(C.active(matches).map(e=>e.id));
  const totals={...C.searchSummary(matches),...C.stats(matches,'all',anchor,settings,data.accounts||[])};
  const rows=matches.map(e=>({
   date:e.date,type:C.TYPES[e.kind]||clean(e.kind),title:clean(e.title),category:clean(e.category),
   account:accountName(e.accountId)||clean(e.account),destination:accountName(e.toAccountId),person:clean(e.person),note:clean(e.note),
   tags:C.noteTags(e.note).map(t=>'#'+t.label).join(' '),amount:e.amount,counted:counted.has(e.id),
   status:e.duplicateOf?'Possible duplicate':e.captureReview?'Unconfirmed capture':e.pending?'Category pending':'Recorded'
  }));
  const filters=[accountId?'Account: '+accountName(accountId):'All accounts',onlyPending?'Review pending':'All payments',query.trim()?'Search: '+clean(query.trim()):''].filter(Boolean);
  const periodLabel=clean(options.periodLabel|| (period==='all'?'All recorded history':C.day(from)+' to '+C.day(to-1)));
  return {period:periodLabel,query:clean(query.trim()),filters:filters.join(' · '),created:Date.now(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Local time',
   filename:'paisa-report-'+(period==='all'?'all-history':C.day(from)+'-to-'+C.day(to-1)),rows,totals,
   excluded:rows.length-counted.size,categories:Object.entries(totals.categories).sort((a,b)=>b[1]-a[1]),explanation};
 }
 function excelDate(ms){const d=new Date(ms);return new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds()));}
 async function xlsx(report,ExcelJS){
  const book=new ExcelJS.Workbook();book.creator='Paisa';book.created=new Date(report.created);
  const summary=book.addWorksheet('Summary',{views:[{showGridLines:false}]}),details=book.addWorksheet('Transactions',{views:[{state:'frozen',ySplit:6}]});
  const green='194F43',muted='52665F',pale='EAF0EA';
  summary.columns=[{width:38},{width:24},{width:20},{width:20},{width:16}];
  function merged(sheet,row,text,last=5){sheet.mergeCells(row,1,row,last);const cell=sheet.getCell(row,1);cell.value=clean(text);cell.alignment={vertical:'middle',wrapText:true};return cell;}
  const heading=merged(summary,1,'paisa. | Activity report');heading.font={size:21,bold:true,color:{argb:green}};summary.getRow(1).height=36;
  merged(summary,2,report.period).font={size:13,bold:true};
  merged(summary,3,report.filters);summary.getRow(3).height=30;
  merged(summary,4,'Created '+stamp(report.created)+' · '+report.timeZone).font={size:10,color:{argb:muted}};
  merged(summary,6,report.rows.length+' matching entries · '+report.totals.count+' counted · '+report.excluded+' excluded from totals');
  summary.getRow(6).height=30;
  summary.addRow(['Measure','Amount (INR)']);
  for(const [label,key] of metrics)summary.addRow([label,report.totals[key]/100]);
  for(let n=8;n<=17;n++)summary.getCell(n,2).numFmt='"₹" #,##0.00;[Red]-"₹" #,##0.00';
  const noteRow=19;merged(summary,noteRow,report.explanation);summary.getRow(noteRow).height=44;
  merged(summary,20,'Reports are readable files, not full app backups.');
  summary.getRow(22).values=['Category','Net spending (INR)'];
  if(!report.categories.length)summary.getCell('A23').value='No expenses in this view';
  report.categories.forEach(([category,amount],index)=>{summary.getRow(23+index).values=[clean(category),amount/100];summary.getCell(23+index,2).numFmt='"₹" #,##0.00;[Red]-"₹" #,##0.00';});
  const widths=[23,24,32,20,28,28,22,55,38,19,26,18];
  details.columns=widths.map(width=>({width}));
  merged(details,1,'paisa. | Transactions',12).font={size:18,bold:true,color:{argb:green}};details.getRow(1).height=32;
  merged(details,2,report.period,12);merged(details,3,report.filters,12);details.getRow(3).height=30;
  merged(details,4,'Dates: '+report.timeZone+'. Amounts are positive; Type indicates their purpose and direction.',12);
  details.getRow(6).values=['Date & time','Type','Merchant / description','Category','Account','Destination account','Person','Note','Tags','Amount (INR)','Status','Included in totals'];
  for(const e of report.rows){const values=[excelDate(e.date),e.type,e.title,e.category,e.account,e.destination,e.person,e.note,e.tags,e.amount/100,e.status,e.counted?'Yes':'No'],row=details.addRow(values);const lines=values.map((value,i)=>typeof value==='string'?value.split(/\r\n|\r|\n/).reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/Math.max(8,widths[i]-2))),0):1);row.height=Math.min(409,Math.max(32,16*(1+Math.max(...lines))));row.getCell(1).numFmt='dd mmm yyyy hh:mm';row.getCell(10).numFmt='"₹" #,##0.00';row.alignment={vertical:'top',wrapText:true};if(!e.counted)row.font={color:{argb:muted}};}
  details.autoFilter={from:{row:6,column:1},to:{row:6+report.rows.length,column:12}};
  for(const [sheet,numbers] of [[summary,[7,22]],[details,[6]]])for(const n of numbers){sheet.getRow(n).height=30;sheet.getRow(n).eachCell(cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:green}};cell.font={bold:true,color:{argb:'FFFFFF'}};cell.alignment={vertical:'middle',wrapText:true};});}
  for(const sheet of [summary,details]){sheet.properties.defaultRowHeight=22;sheet.pageSetup={paperSize:9,orientation:sheet===details?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0};sheet.headerFooter={oddFooter:'&LPaisa&RPage &P of &N'};}
  summary.getRow(8).fill={type:'pattern',pattern:'solid',fgColor:{argb:pale}};
  details.pageSetup.printTitlesRow='1:6';
  return new Uint8Array(await book.xlsx.writeBuffer());
 }
 // Keep Indic clusters in a font that supports shaping, including mixed English/Hindi notes.
 function pdfText(value){return clean(value).split(/([\u0900-\u097f\u200c\u200d]+)/u).filter(Boolean).map(text=>({text,font:/[\u0900-\u097f]/u.test(text)?'Devanagari':'Body'}));}
 function pdfDefinition(report){
  const cell=(value,extra={})=>({text:pdfText(value),...extra}),heading=text=>cell(text,{style:'section',margin:[0,18,0,8]});
  const table=(widths,body)=>({table:{headerRows:1,widths,body},layout:{hLineWidth:()=>0.5,vLineWidth:()=>0,hLineColor:()=>'#dce4df',paddingLeft:()=>7,paddingRight:()=>7,paddingTop:()=>7,paddingBottom:()=>7,fillColor:row=>row===0?'#194f43':row%2===0?'#f3f6f2':null}});
  const header=text=>cell(text,{color:'#ffffff',bold:true});
  const categories=report.categories.length?table(['*',110],[[header('Category'),header('Net spending (INR)')],...report.categories.map(([label,amount])=>[cell(label),cell(money(amount),{alignment:'right'})])]):cell('No expenses in this view.',{color:'#52665f'});
  const transactions=report.rows.length?table([88,'*',82],[[header('Date / type'),header('Payment details'),header('Amount (INR)')],...report.rows.map(e=>[
   {stack:[cell(stamp(e.date)),cell(e.type,{color:'#52665f',margin:[0,4,0,0]})]},
   {stack:[cell(e.title||'Payment',{bold:true}),cell([e.category,e.account].filter(Boolean).join(' · '),{color:'#52665f',margin:[0,3,0,0]}),...(e.destination?[cell('To: '+e.destination)]:[]),...(e.person?[cell('Person: '+e.person)]:[]),...(e.note?[cell(e.note,{margin:[0,5,0,0]})]:[]),...(e.tags?[cell(e.tags,{color:'#52665f',margin:[0,3,0,0]})]:[])]},
   {stack:[cell(money(e.amount),{bold:true,alignment:'right'}),cell(e.status+(e.counted?'':' · excluded'),{fontSize:8,color:'#52665f',margin:[0,5,0,0],alignment:'right'})]}
  ])]):cell('No transactions match these filters.');
  // Keep ordinary receipts together; unusually long multiline notes can span pages.
  if(report.rows.length)transactions.table.dontBreakRows=report.rows.every(e=>e.note.split(/\r\n|\r|\n/).length<=20&&[e.title,e.category,e.account,e.destination,e.person,e.note,e.tags].join('').length<=2000);
  return {pageSize:'A4',pageMargins:[32,42,32,40],defaultStyle:{font:'Body',fontSize:9,color:'#18382f',lineHeight:1.2},
   info:{title:'Paisa activity report - '+report.period,author:'Paisa',subject:'Filtered transaction report'},
   header:()=>cell('paisa.  |  Activity report',{fontSize:10,color:'#194f43',margin:[32,16,32,0]}),
   footer:(page,pages)=>({columns:[cell('Created '+stamp(report.created),{color:'#52665f',fontSize:8}),cell(page+' / '+pages,{alignment:'right',fontSize:8,color:'#52665f'})],margin:[32,12,32,0]}),
   styles:{section:{fontSize:13,bold:true,color:'#194f43'}},
   content:[cell(report.period,{fontSize:21,bold:true,margin:[0,4,0,8]}),cell(report.filters,{color:'#52665f',margin:[0,0,0,5]}),cell(report.timeZone+' · '+report.rows.length+' matching entries · '+report.totals.count+' counted · '+report.excluded+' excluded',{fontSize:8,color:'#52665f'}),
    heading('Summary'),table(['*',105,'*',105],[[header('Measure'),header('Amount (INR)'),header('Measure'),header('Amount (INR)')],...Array.from({length:5},(_,i)=>{const a=metrics[i*2],b=metrics[i*2+1];return [cell(a[0]),cell(money(report.totals[a[1]]),{alignment:'right'}),cell(b[0]),cell(money(report.totals[b[1]]),{alignment:'right'})];})]),
    cell(report.explanation,{fontSize:8,color:'#52665f',margin:[0,10,0,0]}),heading('Category breakdown'),categories,heading('Transactions'),transactions,
    cell('Amounts are positive; transaction type indicates direction. Reports are readable files, not full app backups.',{fontSize:8,color:'#52665f',margin:[0,12,0,0]})]};
 }
 async function pdf(report,pdfMake){return new Uint8Array(await pdfMake.createPdf(pdfDefinition(report)).getBuffer());}
 const scripts=new Map();
 function loadScript(src){if(!scripts.has(src))scripts.set(src,new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>{scripts.delete(src);script.remove();reject(Error('Report tools could not load. Reconnect once or update the app, then retry.'));};document.head.append(script);}));return scripts.get(src);}
 async function generate(report,format){
  if(format==='xlsx'){await loadScript('vendor/exceljs.min.js');return xlsx(report,root.ExcelJS);}
  if(format==='pdf'){await loadScript('vendor/pdfmake.min.js');await loadScript('vendor/report-fonts.js');return pdf(report,root.pdfMake);}
  throw Error('Choose Excel or PDF.');
 }
 const api={createReport,xlsx,pdf,pdfDefinition,generate,metrics,explanation};
 if(typeof module==='object'&&module.exports)module.exports=api;root.PaisaReports=api;
})(typeof window!=='undefined'?window:globalThis);
