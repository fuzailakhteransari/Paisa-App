package in.paisa.personal;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.*;
import android.webkit.JavascriptInterface;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import java.time.*;

public class NativeBridge {
 private final MainActivity host;private final ExecutorService worker;
 public NativeBridge(MainActivity h,ExecutorService w){host=h;worker=w;}
 private String error(Exception e){return "{\"ok\":false,\"error\":"+JSONObject.quote(e.getMessage()==null?"Please try again":e.getMessage())+"}";}
 private String text(JSONObject o,String key,int length){String s=o.optString(key,"").trim();if(s.length()>length)throw new IllegalArgumentException(key+" is too long");return s;}
 private boolean granted(String p){return host.checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;}
 private JSONObject patch(String table,JSONObject row)throws Exception{return new JSONObject().put("table",table).put("row",row);}
 @JavascriptInterface public String restoreDeleted(String id){try(Store store=new Store(host)){JSONObject row=store.find(id);if(row==null||!row.optBoolean("deleted")||!row.optString("duplicateOf").isEmpty()||!row.optString("transferLinkedTo").isEmpty())throw new IllegalArgumentException("This archived record must be recovered with its linked payment");row.put("deleted",false);return store.commit("Restore deleted record",new JSONArray().put(patch("entries",row))).toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String linkBankAccounts(String raw){
  try(Store store=new Store(host)){
   JSONObject input=new JSONObject(raw),current=store.backup();
   JSONObject next=SafeSync.linkBankAccounts(current,input.getString("sourceId"),input.getString("destinationId"));
   String owner=CloudSync.workspaceOwner(new CloudVault(host).read("meta"));
   CloudRecovery.save(host,current,owner,"Before linking bank accounts",true);
   store.applyCloud(current,SyncCore.compose(current,next));
   CloudJobs.changed(host);
   host.refresh();
   return "{\"ok\":true}";
  }catch(Exception e){return error(e);}
 }
 @JavascriptInterface public String recheckCardReceipts(String accountId){
  if(!Store.captureIsActive(host)||!granted(Manifest.permission.READ_SMS))return error(new IllegalStateException("Enable SMS tracking for this workspace first."));
  if(!accountId.matches("bank:[a-z0-9-]+:\\d{4}"))return error(new IllegalArgumentException("Choose a bank row with a matching card."));
  String workspace=Store.activeKey(host);
  worker.execute(()->{
   int corrected=0;
   try(Cursor sms=host.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,new String[]{"address","body","date","date_sent"},null,null,"date DESC")){
    if(sms!=null)while(sms.moveToNext()){
     if(!workspace.equals(Store.activeKey(host))||!workspace.equals(Store.captureKey(host)))break;
     long received=sms.getLong(2),sent=sms.getLong(3);
     if(Capture.recheckCardReceipt(host,sms.getString(0),sms.getString(1),sent>0?sent:received,received,accountId,workspace))corrected++;
    }
    host.tell(corrected>0?corrected+" card receipts corrected. Reviewed entries were kept.":"No matching unreviewed card receipts were found. Check the remaining entries individually.");
    host.refresh();
   }catch(Exception e){host.tell("Could not finish checking SMS. Saved entries are safe.");}
  });
  return "{\"ok\":true}";
 }
 @JavascriptInterface public String resolveSync(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw),current=store.backup(),next=in.optString("action").equals("undo")?SafeSync.undoCombine(current,in.getString("id")):SafeSync.resolve(current,in.getString("id"),in.getString("choice"),in.optJSONObject("edited"));CloudRecovery.save(host,current,new CloudVault(host).read("meta").optString("boundId"),"Before resolving a review",false);store.applyCloud(current,SyncCore.compose(current,next));host.refresh();CloudSync.kick(host);return new JSONObject().put("ok",true).toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String recoverLocal(String id){try(Store store=new Store(host)){JSONObject current=store.backup(),m=new CloudVault(host).read("meta"),saved=CloudRecovery.read(host,id,m.optString("boundId")),next=SafeSync.recover(current,saved);CloudRecovery.save(host,current,m.optString("boundId"),"Before recovering local records",true);store.applyCloud(current,SyncCore.compose(current,next));host.refresh();CloudSync.kick(host);return new JSONObject().put("ok",true).toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String getData(){try(Store store=new Store(host)){
  JSONObject state=store.snapshot();JSONArray entries=store.entries();for(int i=0;i<entries.length();i++){JSONObject e=entries.getJSONObject(i);String key=e.optString("merchantKey",e.optString("source").equals("SMS")?SmsParser.nameKey(e.optString("title")):"");e.put("merchantKey",key).put("note",e.optString("note")).put("remembered",!store.learned(key).isEmpty());}
  JSONArray recentlyDeleted=new JSONArray();JSONArray all=store.read("entries",true);for(int i=0;i<all.length();i++){JSONObject e=all.getJSONObject(i);if(e.optBoolean("deleted")&&e.optString("duplicateOf").isEmpty()&&e.optString("transferLinkedTo").isEmpty())recentlyDeleted.put(e);}JSONObject undo=store.lastUndo();return state.put("recentlyDeleted",recentlyDeleted).put("entries",entries).put("safetyBackup",Store.safetyFile(host).isFile()).put("cloud",CloudSync.status(host)).put("workspaceKey",Store.activeKey(host)).put("captureWorkspace",Store.captureIsActive(host)).put("native",true).put("sms",granted(Manifest.permission.RECEIVE_SMS)).put("readSms",granted(Manifest.permission.READ_SMS)).put("notifications",host.getSystemService(NotificationManager.class).areNotificationsEnabled()).put("notificationAccess",host.hasNotificationAccess()).put("offerTrackingSetup",host.shouldOfferTrackingSetup()).put("trackingSetupMode",host.trackingSetupMode()).put("setupSmsScan",host.setupSmsScanStatus()).put("setupSmsBackfill",host.setupSmsBackfillAvailable()).put("androidSdk",android.os.Build.VERSION.SDK_INT).put("undo",undo==null?JSONObject.NULL:new JSONObject().put("id",undo.optString("id")).put("label",undo.optString("label"))).toString();
 }catch(Exception e){return error(e);}}
 private JSONObject cleanEntry(Store store,JSONObject in)throws Exception{
  String id=text(in,"id",120);JSONObject old=id.isEmpty()?null:store.find(id);if(!id.isEmpty()&&old==null)throw new IllegalArgumentException("Entry not found");
  if(old!=null&&in.optJSONObject("_editBase")!=null&&!SyncCore.same(SyncCore.editBaseline(old),in.getJSONObject("_editBase")))throw new IllegalArgumentException("This entry changed while you were editing. Reopen it before saving.");JSONObject row=old==null?new JSONObject():new JSONObject(old.toString());String kind=text(in,"kind",30),accountId=text(in,"accountId",120);JSONObject account=store.get("accounts",accountId);if(account==null)throw new IllegalArgumentException("Choose a payment account");
  row.put("id",id.isEmpty()?UUID.randomUUID().toString():id).put("amount",Ledger.amount(in,"amount",false)).put("kind",kind).put("title",text(in,"title",100)).put("category",text(in,"category",40)).put("person",text(in,"person",80)).put("note",text(in,"note",1000)).put("accountId",accountId).put("account",account.optString("name")).put("toAccountId",text(in,"toAccountId",120)).put("loanId",Ledger.isRepayment(kind)?text(in,"loanId",120):"").put("cardId",kind.equals("card_payment")?text(in,"cardId",120):"").put("subId",kind.equals("expense")?text(in,"subId",120):"").put("date",in.getLong("date")).put("pending",false).put("source",old==null?"Manual":old.optString("source","Manual"));
  row.put("billId",kind.equals("expense")?text(in,"billId",120):"");if(!row.optString("billId").isEmpty()&&store.get("bills",row.optString("billId"))==null)throw new IllegalArgumentException("Linked bill not found");
  if(kind.equals("transfer"))row.put("unresolvedTransfer",false);else if(!kind.equals("card_payment"))row.put("toAccountId","");
  if(old!=null&&(!kind.equals("transfer")||old.optLong("date")!=row.optLong("date")||!old.optString("toAccountId").equals(row.optString("toAccountId"))))row.remove("creditDate");
  row.remove("captureReview");row.put("userEdited",true);
  return row;
 }
 @JavascriptInterface public String save(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw),old=store.find(in.optString("id")),row=cleanEntry(store,in);JSONArray patches=new JSONArray().put(patch("entries",row));String subId=row.optString("subId");if(!subId.isEmpty()&&(old==null||!subId.equals(old.optString("subId")))){JSONObject sub=store.get("subscriptions",subId);if(sub==null)throw new IllegalArgumentException("Subscription not found");sub.put("nextDue",Ledger.nextDue(sub,row.getLong("date"))).put("lastPaidAt",row.getLong("date"));patches.put(patch("subscriptions",sub));}JSONObject out=store.commit(old==null?"Add entry":"Edit entry",patches);host.getSystemService(NotificationManager.class).cancel(row.getString("id").hashCode());Reminders.schedule(host);worker.execute(()->Reminders.check(host));return out.toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String remove(String id){try(Store store=new Store(host)){JSONObject row=store.find(id);if(row==null)throw new IllegalArgumentException("Entry not found");return store.commit("Delete entry",new JSONArray().put(patch("entries",row.put("deleted",true)))).toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String bulk(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw);JSONArray ids=in.getJSONArray("ids"),patches=new JSONArray();if(ids.length()<1||ids.length()>500)throw new IllegalArgumentException("Select 1–500 entries");Set<String> seen=new HashSet<>();String operation=in.getString("operation"),category=text(in,"category",40);for(int i=0;i<ids.length();i++){String id=ids.getString(i);if(!seen.add(id))continue;JSONObject row=store.find(id);if(row==null||row.optBoolean("deleted"))throw new IllegalArgumentException("One selected record no longer exists");if(operation.equals("delete"))row.put("deleted",true);else if(operation.equals("category")){if(category.isEmpty())throw new IllegalArgumentException("Choose a category");if(!Arrays.asList("expense","refund","income").contains(row.optString("kind")))throw new IllegalArgumentException("Choose expenses/income for category correction");row.put("category",category).put("pending",false).put("userEdited",true);row.remove("captureReview");}else throw new IllegalArgumentException("Unknown bulk action");patches.put(patch("entries",row));}JSONObject result=store.commit(operation.equals("delete")?"Bulk delete":"Bulk category correction",patches);worker.execute(()->Reminders.check(host));return result.toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String undo(String id){try(Store store=new Store(host)){store.undo(id);worker.execute(()->Reminders.check(host));return "{\"ok\":true}";}catch(Exception e){return error(e);}}
 @JavascriptInterface public String linkTransfer(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw);return store.commit("Link own-account transfer",TransferLink.patches(store.entries(),in.getString("firstId"),in.getString("secondId"))).toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String resolveDuplicate(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw),row=store.find(in.getString("id"));if(row==null||row.optString("duplicateOf").isEmpty())throw new IllegalArgumentException("No duplicate to review");JSONArray changes=new JSONArray();if(in.optBoolean("keep")){row.remove("duplicateOf");changes.put(patch("entries",row));}else{JSONObject original=store.find(row.getString("duplicateOf"));if(original==null||original.optBoolean("deleted"))throw new IllegalArgumentException("Original entry no longer exists");String note=original.optString("note"),newNote=row.optString("note");if(!newNote.isEmpty()&&!note.contains(newNote))original.put("note",(note.isEmpty()?"":note+"\n")+newNote);JSONArray sources=original.optJSONArray("sources");if(sources==null)sources=new JSONArray().put(original.optString("source"));sources.put(row.optString("source"));original.put("sources",sources);changes.put(patch("entries",original)).put(patch("entries",row.put("deleted",true)));}JSONObject result=store.commit("Resolve duplicate",changes);worker.execute(()->Reminders.check(host));return result.toString();}catch(Exception e){return error(e);}}
 @JavascriptInterface public String saveEntity(String raw){try(Store store=new Store(host)){
  JSONObject in=new JSONObject(raw),x=in.getJSONObject("row");String table=in.getString("table"),id=text(x,"id",120);JSONObject old=id.isEmpty()?null:store.get(table,id);if(!id.isEmpty()&&old==null)throw new IllegalArgumentException("Record not found");JSONObject row=new JSONObject().put("id",id.isEmpty()?UUID.randomUUID().toString():id).put("name",text(x,"name",80));
  if(table.equals("accounts")){row.put("type",text(x,"type",10));long opening=new java.math.BigDecimal(x.get("opening").toString()).longValueExact();if(Math.abs(opening)>Ledger.MAX)throw new IllegalArgumentException("Invalid opening balance");row.put("opening",opening).put("openingAt",x.optLong("openingAt",0));if(old!=null&&old.has("snapshot")&&!x.optBoolean("clearSnapshot"))row.put("snapshot",old.get("snapshot")).put("snapshotAt",old.optLong("snapshotAt"));}
  else if(table.equals("bills")){row.put("amount",Ledger.amount(x,"amount",false)).put("due",text(x,"due",10)).put("kind",x.optString("kind","card")).put("accountId",text(x,"accountId",120));}
  else if(table.equals("subscriptions")){String due=text(x,"nextDue",10);row.put("amount",Ledger.amount(x,"amount",false)).put("nextDue",due).put("cycle",text(x,"cycle",10)).put("anchorDay",x.optInt("anchorDay",LocalDate.parse(due).getDayOfMonth())).put("category",text(x,"category",40)).put("accountId",text(x,"accountId",120)).put("active",x.optBoolean("active",true)).put("merchantKey",text(x,"merchantKey",120));if(old!=null&&old.has("lastPaidAt"))row.put("lastPaidAt",old.optLong("lastPaidAt"));}
  else throw new IllegalArgumentException("Unknown entity");JSONObject result=store.commit("Save "+table,new JSONArray().put(patch(table,row)));Reminders.schedule(host);return result.toString();
 }catch(Exception e){return error(e);}}
 @JavascriptInterface public String saveBill(String raw){try{return saveEntity(new JSONObject().put("table","bills").put("row",new JSONObject(raw)).toString());}catch(Exception e){return error(e);}}
 @JavascriptInterface public String saveSettings(String raw){try(Store store=new Store(host)){JSONObject in=new JSONObject(raw),cfg=store.settings();for(String key:Arrays.asList("cycleStartDay","monthBudget","categoryBudgets","reminders","captureNotifications","bankApps","emailApps","syncPreference"))if(in.has(key))cfg.put(key,in.get(key));for(String key:Arrays.asList("bankApps","emailApps")){JSONArray packages=cfg.optJSONArray(key);if(packages==null||packages.length()>50)throw new IllegalArgumentException("Check selected notification apps");for(int i=0;i<packages.length();i++)if(!packages.getString(i).matches("[a-zA-Z0-9_.]{3,120}"))throw new IllegalArgumentException("Invalid app package");}JSONObject snapshot=store.snapshot().put("settings",cfg);Ledger.validate(snapshot);store.setSettings(cfg);Reminders.schedule(host);worker.execute(()->Reminders.check(host));return "{\"ok\":true}";}catch(Exception e){return error(e);}}
 @JavascriptInterface public void remember(String id,String category,boolean enabled){try(Store store=new Store(host)){JSONObject row=store.find(id);if(row==null||row.optString("source").equals("Manual")||!row.optString("kind").equals("expense")||category.length()>40)return;store.remember(row.optString("merchantKey"),category,enabled);}catch(Exception ignored){}}
 @JavascriptInterface public void openWeb(){if(CloudSync.configured())host.runOnUiThread(()->host.startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(CloudSync.origin()+"/"))));}
 @JavascriptInterface public String cloudAction(String action,long revision){CloudSync.action(host,action,revision);return "{\"ok\":true}";}
 @JavascriptInterface public void exportCloudSafety(String password){char[] secret=password.toCharArray();worker.execute(()->{try{host.exportDocument(BackupCipher.encrypt(CloudSync.safety(host),secret),"application/octet-stream","Paisa-before-sync.paisabackup",false);}catch(Exception e){host.tell(e.getMessage());}finally{Arrays.fill(secret,'\0');}});}
 @JavascriptInterface public void permissions(){host.requestSms();}
 @JavascriptInterface public void setupSms(){host.requestSetupSms();}
 @JavascriptInterface public void openPaisaAppInfo(){host.openPaisaAppInfo();}
 @JavascriptInterface public void chooseTrackingSetup(String mode){host.chooseTrackingSetup(mode);}
 @JavascriptInterface public String repairSmsReviews(String expected){
  try(Store store=new Store(host)){
   JSONObject before=store.backup();
   String token=SafeSync.hash(SyncCore.canonical(SyncCore.snapshot(before)));
   if(!expected.isEmpty()&&!token.equals(expected))throw new IllegalStateException("Records changed. Preview the repair again.");
   JSONObject repair=SafeSync.repairSmsReviews(before);
   if(!expected.isEmpty()&&repair.getInt("copies")>0){
    CloudRecovery.save(host,before,new CloudVault(host).read("meta").optString("boundId"),"Before repairing repeated SMS",false);
    store.applyCloud(before,SyncCore.compose(before,repair.getJSONObject("state")));
    host.refresh();
    CloudSync.kick(host);
   }
   return new JSONObject().put("ok",true).put("token",token)
    .put("copies",repair.getInt("copies")).put("reviews",repair.getInt("reviews")).toString();
  }catch(Exception e){return error(e);}
 }
 @JavascriptInterface public void setupGmail(){host.openNotificationAccess();}
 @JavascriptInterface public void finishTrackingSetup(){host.finishTrackingSetup();}
 @JavascriptInterface public void notificationAccess(){host.requestNotificationAccess();}
 @JavascriptInterface public void notificationPermission(){host.requestNotificationPermission();}
 @JavascriptInterface public void importSms(){
  if(!Store.captureIsActive(host)){host.tell("SMS tracking belongs to your other workspace. Switch back or enable tracking here first.");return;}
  if(!granted(Manifest.permission.READ_SMS)){host.tell("Enable SMS permission first");return;}
  String workspace=Store.activeKey(host);
  worker.execute(()->{
   try{
    int count=SmsInbox.scan(host,workspace,System.currentTimeMillis()-30L*86400000L,10000);
    host.tell(count+" records added or rechecked; review pending entries");
    host.refresh();
    if(count>0)Reminders.check(host);
   }catch(Exception e){host.tell("Import stopped; saved records are safe. Retry is safe.");}
  });
 }
 @JavascriptInterface public String previewEmail(String text){try{String body=EmailText.decode(text);if(!EmailText.hasFinancialContext(body))throw new IllegalArgumentException("No bank/account/card context found in this email");long date=System.currentTimeMillis();SmsParser.Parsed p=EmailText.transaction(body,date);if(p!=null)return new JSONObject().put("ok",true).put("amount",p.amount).put("kind",p.kind).put("title",p.title).put("recordType","transaction").toString();JSONObject bill=NoticeParser.bill(body,"BANKALERT",date);if(bill!=null)return new JSONObject().put("ok",true).put("amount",bill.getLong("amount")).put("kind","bill reminder").put("title",bill.getString("name")).put("recordType","bill").toString();throw new IllegalArgumentException("No supported transaction or bill found. Try the full bank email text.");}catch(Exception e){return error(e);}}
 @JavascriptInterface public String importEmail(String text){try{String body=EmailText.decode(text);JSONObject preview=new JSONObject(previewEmail(body));if(!preview.optBoolean("ok"))return preview.toString();boolean added=Capture.ingest(host,"BANKALERT",body,System.currentTimeMillis(),"Email",false);host.refresh();if(added)worker.execute(()->Reminders.check(host));return added?new JSONObject().put("ok",true).put("recordType",preview.optString("recordType")).toString():"{\"ok\":false,\"error\":\"Already imported or no supported payment found\"}";}catch(Exception e){return error(e);}}
 @JavascriptInterface public void pickEmail(){host.pickDocument("email",null);}
 @JavascriptInterface public void exportSafetyBackup(){worker.execute(()->{try{java.io.File f=Store.safetyFile(host);if(!f.isFile()||f.length()>32*1024*1024)throw new IllegalArgumentException("No valid safety copy available");try(java.io.FileInputStream in=new java.io.FileInputStream(f);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){byte[] block=new byte[8192];int n;while((n=in.read(block))!=-1)out.write(block,0,n);host.exportDocument(out.toByteArray(),"application/octet-stream","Paisa-before-restore.paisabackup",false);}}catch(Exception e){host.tell(e.getMessage());}});}
 @JavascriptInterface public void exportBackup(String password){char[] secret=password.toCharArray();worker.execute(()->{try(Store store=new Store(host)){byte[] bytes=BackupCipher.encrypt(store.backup().toString().getBytes(StandardCharsets.UTF_8),secret);host.exportDocument(bytes,"application/octet-stream","Paisa-"+LocalDate.now()+".paisabackup",true);}catch(Exception e){host.tell(e.getMessage());}finally{Arrays.fill(secret,'\0');}});}
 @JavascriptInterface public void restoreBackup(String password){if(password.length()<8){host.tell("Enter the backup password, at least 8 characters");return;}host.pickDocument("restore",password.toCharArray());}
 @JavascriptInterface public String exportReport(String format,String name,String encoded){
  try{
   if(!format.equals("xlsx")&&!format.equals("pdf"))throw new IllegalArgumentException("Choose Excel or PDF");
   if(name==null||!name.matches("paisa-report-[a-zA-Z0-9-]+\\."+format))throw new IllegalArgumentException("Invalid report name");
   if(encoded==null||encoded.length()>24*1024*1024)throw new IllegalArgumentException("Report is too large; choose a shorter date range");
   byte[] bytes=android.util.Base64.decode(encoded,android.util.Base64.DEFAULT);
   if(bytes.length<5||bytes.length>16*1024*1024)throw new IllegalArgumentException("Invalid report size");
   if(format.equals("pdf")&&!(bytes[0]=='%'&&bytes[1]=='P'&&bytes[2]=='D'&&bytes[3]=='F'&&bytes[4]=='-')||format.equals("xlsx")&&!(bytes[0]=='P'&&bytes[1]=='K'))throw new IllegalArgumentException("Invalid report file");
   host.exportDocument(bytes,format.equals("xlsx")?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/pdf",name,false);
   return "{\"ok\":true}";
  }catch(Exception e){return error(e);}
 }
 @JavascriptInterface public void exportCsv(){worker.execute(()->{try(Store store=new Store(host)){StringBuilder out=new StringBuilder("Date,Amount INR,Type,Description,Category,Account,Person,Source,Note,Loan ID,Destination account\r\n");JSONArray entries=store.entries();for(int i=0;i<entries.length();i++){JSONObject e=entries.getJSONObject(i);if(!Ledger.active(e))continue;String[] values={Instant.ofEpochMilli(e.optLong("date")).atZone(ZoneId.systemDefault()).toLocalDateTime().toString(),java.math.BigDecimal.valueOf(e.optLong("amount"),2).toPlainString(),e.optString("kind"),e.optString("title"),e.optString("category"),e.optString("account"),e.optString("person"),e.optString("source"),e.optString("note"),e.optString("loanId"),e.optString("toAccountId")};for(int j=0;j<values.length;j++){if(j>0)out.append(',');String value=values[j];if(j!=1&&value.matches("^[=+@-].*"))value="'"+value;out.append('"').append(value.replace("\"","\"\"")).append('"');}out.append("\r\n");}host.exportDocument(out.toString().getBytes(StandardCharsets.UTF_8),"text/csv","paisa-transactions.csv",false);}catch(Exception e){host.tell("Export failed: "+e.getMessage());}});}
}
