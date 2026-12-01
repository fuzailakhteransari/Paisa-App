// Synthetic report fixtures only; no personal identities or real transactions.
const C=require('../app/src/main/assets/finance.js');
const when=day=>Date.parse('2026-11-'+day+'T12:00:00+05:30');
const entry=(id,kind,amount,extra={})=>({id,kind,amount,date:when('20'),title:'Sample payment',category:'Food',accountId:'bank:default',account:'Example Bank',note:'',person:'',source:'Manual',pending:false,...extra});
module.exports=()=>C.normalize({entries:[
 entry('food','expense',125050,{note:'=SUM(1,2)\nनमूना भोजन #Lunch',person:'Alice'}),
 entry('fuel','expense',30000,{date:when('19'),accountId:'card',category:'Travel',note:'Sample Fuel/Petrol'}),
 entry('refund','refund',5000),entry('income','income',500000,{category:'Salary'}),
 entry('lent','lend',100000,{person:'Alice'}),entry('borrowed','borrow',20000,{person:'Bob'}),
 entry('received','receive',25000,{person:'Alice',loanId:'lent'}),entry('repaid','repay',10000,{person:'Bob',loanId:'borrowed'}),
 entry('card-paid','card_payment',40000,{toAccountId:'card'}),entry('transfer','transfer',60000,{toAccountId:'cash'}),
 entry('uncategorized','expense',10000,{pending:true,category:'Unsorted',source:'SMS'}),
 entry('unconfirmed','expense',50000,{pending:true,captureReview:'Needs review',source:'SMS'}),
 entry('duplicate','expense',125050,{duplicateOf:'food',pending:true,source:'SMS'}),entry('deleted','expense',90000,{deleted:true}),
 entry('previous','expense',80000,{date:Date.parse('2026-10-31T23:59:59+05:30')}),
 entry('next','expense',70000,{date:Date.parse('2026-12-01T00:00:00+05:30')})
 ],accounts:[{id:'bank:default',name:'Example Bank',type:'bank',opening:0,openingAt:0},{id:'cash',name:'Cash',type:'cash',opening:0,openingAt:0},{id:'card',name:'Example Card',type:'credit',opening:0,openingAt:0}],settings:{cycleStartDay:1}});
