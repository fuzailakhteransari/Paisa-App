package in.paisa.personal;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity {
 private static final int SMS_PERMISSION=10, SETUP_SMS_PERMISSION=12;
 private static boolean setupSmsRunning;
 private final Handler cloudUpdates=new Handler(Looper.getMainLooper());private final Runnable cloudTick=new Runnable(){public void run(){CloudSync.kick(MainActivity.this);cloudUpdates.postDelayed(this,30000);}};
 private WebView web;private SafeAreaLayout safeArea;private boolean loaded=false,documentOpen=false,backupExport=false,openBudget=false;
 private android.net.ConnectivityManager paisaConnectivity;private android.net.ConnectivityManager.NetworkCallback networkChanges;private boolean lastNetworkOnline;
 private String requestedId="",pendingEmail="",documentMode="";private byte[] documentBytes;private char[] restorePassword;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private final Handler updates=new Handler(Looper.getMainLooper());private final Runnable refreshTask=()->refresh();private final BroadcastReceiver changes=new BroadcastReceiver(){@Override public void onReceive(Context c,Intent i){if("in.paisa.DATA_CHANGED".equals(i.getAction())){updates.removeCallbacks(refreshTask);updates.postDelayed(refreshTask,250);}}};
 @Override public void onCreate(Bundle saved){
  super.onCreate(saved);
  IntentFilter changesFilter=new IntentFilter("in.paisa.DATA_CHANGED");
  if(Build.VERSION.SDK_INT>=33)registerReceiver(changes,changesFilter,Context.RECEIVER_NOT_EXPORTED);else registerLegacyChanges(changesFilter);
  getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN|android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
  getWindow().setStatusBarColor(Color.rgb(247,248,244));getWindow().setNavigationBarColor(Color.rgb(247,248,244));
  getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
  web=new WebView(this);web.setBackgroundColor(Color.rgb(247,248,244));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(false);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.addJavascriptInterface(new NativeBridge(this,worker),"PaisaAndroid");
  web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}@Override public void onPageFinished(WebView v,String url){loaded=true;refresh();}});
  safeArea=new SafeAreaLayout(this);safeArea.setBackgroundColor(Color.rgb(247,248,244));
  safeArea.addView(web,new android.widget.FrameLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,android.view.ViewGroup.LayoutParams.MATCH_PARENT));
  setContentView(safeArea);safeArea.post(safeArea::requestApplyInsets);
  readIntent(getIntent());web.loadUrl("file:///android_asset/index.html");Reminders.schedule(this);watchConnectivity();
 }
 private void watchConnectivity(){
  paisaConnectivity=getSystemService(android.net.ConnectivityManager.class);if(paisaConnectivity==null)return;
  networkChanges=new android.net.ConnectivityManager.NetworkCallback(){
   @Override public void onCapabilitiesChanged(android.net.Network network,android.net.NetworkCapabilities caps){runOnUiThread(()->{if(isDestroyed())return;boolean online=CloudSync.online(MainActivity.this);refresh();if(online&&!lastNetworkOnline)CloudSync.kick(MainActivity.this);lastNetworkOnline=online;});}
   @Override public void onLost(android.net.Network network){runOnUiThread(()->{if(isDestroyed())return;lastNetworkOnline=CloudSync.online(MainActivity.this);refresh();});}
  };try{paisaConnectivity.registerDefaultNetworkCallback(networkChanges);}catch(RuntimeException ignored){networkChanges=null;}
 }
 // API 26–32 do not implement RECEIVER_NOT_EXPORTED; a signature permission protects this fallback.
 @android.annotation.SuppressLint("UnspecifiedRegisterReceiverFlag")
 private void registerLegacyChanges(IntentFilter filter){registerReceiver(changes,filter,"in.paisa.personal.permission.INTERNAL",null);}
 private void readIntent(Intent intent){openBudget=intent.getBooleanExtra("openBudget",false);requestedId=intent.getStringExtra("entryId");String action=intent.getAction();if(Intent.ACTION_SEND.equals(action)){String text=intent.getStringExtra(Intent.EXTRA_TEXT);if(text!=null)pendingEmail=text.substring(0,Math.min(text.length(),200000));else if(intent.getParcelableExtra(Intent.EXTRA_STREAM)!=null){android.net.Uri uri=intent.getParcelableExtra(Intent.EXTRA_STREAM);if("content".equals(uri.getScheme()))worker.execute(()->{try{pendingEmail=new String(read(uri,200000),StandardCharsets.UTF_8);refresh();}catch(Exception e){tell("Could not read shared email text");}});}}}
 @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);readIntent(intent);refresh();}
 @Override protected void onResume(){super.onResume();if(safeArea!=null)safeArea.requestApplyInsets();resumeSetupSmsScan();refresh();CloudSync.kick(this);cloudUpdates.removeCallbacks(cloudTick);cloudUpdates.postDelayed(cloudTick,30000);if(!worker.isShutdown())worker.execute(()->Reminders.check(this));}
 @Override public void onConfigurationChanged(android.content.res.Configuration configuration){super.onConfigurationChanged(configuration);if(safeArea!=null)safeArea.requestApplyInsets();}
 @Override protected void onPause(){cloudUpdates.removeCallbacks(cloudTick);super.onPause();}
 @Override protected void onDestroy(){updates.removeCallbacks(refreshTask);if(paisaConnectivity!=null&&networkChanges!=null)try{paisaConnectivity.unregisterNetworkCallback(networkChanges);}catch(RuntimeException ignored){}unregisterReceiver(changes);worker.shutdown();if(restorePassword!=null)Arrays.fill(restorePassword,'\0');if(web!=null)web.destroy();super.onDestroy();}
 @Override public void onBackPressed(){web.evaluateJavascript("window.paisaBack && window.paisaBack()",v->{if(!"true".equals(v))super.onBackPressed();});}
 public void refresh(){if(!loaded)return;runOnUiThread(()->{web.evaluateJavascript("window.paisaRefresh && window.paisaRefresh()",null);if(openBudget){openBudget=false;web.evaluateJavascript("window.paisaGoBudget && window.paisaGoBudget()",null);}if(requestedId!=null&&!requestedId.isEmpty()){String id=requestedId;requestedId="";web.evaluateJavascript("window.paisaOpen && window.paisaOpen("+JSONObject.quote(id)+")",null);}if(!pendingEmail.isEmpty()){String text=pendingEmail;pendingEmail="";web.evaluateJavascript("window.paisaImportText && window.paisaImportText("+JSONObject.quote(text)+")",null);}});}
 public void tell(String message){runOnUiThread(()->{if(loaded)web.evaluateJavascript("window.paisaNotice && window.paisaNotice("+JSONObject.quote(message==null?"Please try again":message)+")",null);});}
 private SharedPreferences trackingSetup(){return getSharedPreferences("paisa-onboarding",MODE_PRIVATE);}
 String trackingSetupMode(){return trackingSetup().getString("trackingMode","");}
 void chooseTrackingSetup(String mode){
  if(mode.equals("restore")||mode.equals("local"))trackingSetup().edit().putString("trackingMode",mode).apply();
 }
 boolean shouldOfferTrackingSetup(){
  if(!Intent.ACTION_MAIN.equals(getIntent().getAction())
    || trackingSetup().getBoolean("trackingIntroSeen",trackingSetup().getBoolean("trackingComplete",false)))return false;
  try{
   android.content.pm.PackageInfo info=getPackageManager().getPackageInfo(getPackageName(),0);
   return info.firstInstallTime==info.lastUpdateTime;
  }catch(PackageManager.NameNotFoundException e){return false;}
 }
 void finishTrackingSetup(){
  trackingSetup().edit().putBoolean("trackingIntroSeen",true).apply();
 }
 boolean setupSmsBackfillAvailable(){
  return trackingSetup().getString("smsScanState","").isEmpty()||setupSmsScanStatus().equals("failed");
 }
 public void requestSms(){
  runOnUiThread(()->new AlertDialog.Builder(this).setTitle("Automatic SMS tracking")
   .setMessage("SMS permission provides inbox access. Supported financial messages are processed on this phone; OTPs and personal messages are not uploaded or retained. Permission is optional. You can still add entries manually.")
   .setPositiveButton("Allow SMS",(d,w)->requestSmsAccess()).setNegativeButton("Later",null).show());
 }
 void requestSmsAccess(){
  runOnUiThread(()->askForSmsPermissions(SMS_PERMISSION));
 }
 void requestSetupSms(){
  runOnUiThread(()->{
   if(!setupSmsBackfillAvailable()){
    askForSmsPermissions(SMS_PERMISSION);
    return;
   }
   JSONObject cloud=CloudSync.status(this);
   boolean restoring=cloud.optLong("lastSyncAt")==0
    &&(shouldOfferTrackingSetup()&&trackingSetupMode().equals("restore")
       ||!cloud.optString("pairCode").isEmpty()
       ||cloud.optBoolean("connected")&&cloud.optBoolean("enabled")&&!cloud.optBoolean("accountMismatch")&&!cloud.optBoolean("cloudCleared"));
   if(restoring){
    tell("Finish restoring your Google records before scanning SMS.");
    return;
   }
   trackingSetup().edit().putString("smsPermissionWorkspace",Store.activeKey(this)).apply();
   askForSmsPermissions(SETUP_SMS_PERMISSION);
  });
 }
 void openPaisaAppInfo(){
  runOnUiThread(()->{
   Intent details=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
    android.net.Uri.fromParts("package",getPackageName(),null));
   try{startActivity(details);}
   catch(ActivityNotFoundException unavailable){tell("Open Android Settings, then Apps, then Paisa.");}
  });
 }
 private void askForSmsPermissions(int request){
  ArrayList<String> missing=new ArrayList<>();
  for(String permission:new String[]{Manifest.permission.RECEIVE_SMS,Manifest.permission.READ_SMS})
   if(checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)missing.add(permission);
  if(missing.isEmpty()){
   finishSmsPermissionRequest(request);
   refresh();
  }else requestPermissions(missing.toArray(new String[0]),request);
 }
 private void finishSmsPermissionRequest(int request){
  SharedPreferences setup=trackingSetup();
  if(request==SETUP_SMS_PERMISSION){
   String workspace=setup.getString("smsPermissionWorkspace","");
   setup.edit().remove("smsPermissionWorkspace").apply();
   if(!workspace.equals(Store.activeKey(this)))return;
  }
  boolean receive=checkSelfPermission(Manifest.permission.RECEIVE_SMS)==PackageManager.PERMISSION_GRANTED;
  boolean read=checkSelfPermission(Manifest.permission.READ_SMS)==PackageManager.PERMISSION_GRANTED;
  if(receive||read)Store.captureHere(this);
  if(read&&request==SETUP_SMS_PERMISSION&&beginSetupSmsScan())return;
  tell(receive&&read?"SMS tracking is enabled.":receive?"New SMS tracking is on. Inbox import needs SMS read access.":read?"SMS import is available. Live tracking needs SMS receive access.":"SMS tracking is off. You can still add payments manually.");
 }
 String setupSmsScanStatus(){
  SharedPreferences setup=trackingSetup();
  return Store.activeKey(this).equals(setup.getString("smsScanWorkspace",""))?setup.getString("smsScanState",""):"";
 }
 private boolean beginSetupSmsScan(){
  SharedPreferences setup=trackingSetup();
  String state=setup.getString("smsScanState","");
  if(state.equals("complete")||state.equals("scanning"))return false;
  String workspace=Store.activeKey(this);
  if(state.equals("failed")&&!workspace.equals(setup.getString("smsScanWorkspace","")))return false;
  long since=state.equals("failed")?setup.getLong("smsScanSince",0):ZonedDateTime.now().minusMonths(2).toInstant().toEpochMilli();
  setup.edit().putLong("smsScanSince",since).putString("smsScanWorkspace",workspace)
   .putString("smsScanState","scanning").apply();
  resumeSetupSmsScan();
  return true;
 }
 private void resumeSetupSmsScan(){
  if(setupSmsRunning||!setupSmsScanStatus().equals("scanning")||!Store.captureIsActive(this))return;
  SharedPreferences setup=trackingSetup();
  if(checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED){
   setup.edit().putString("smsScanState","failed").apply();
   return;
  }
  setupSmsRunning=true;
  Context context=getApplicationContext();
  String workspace=setup.getString("smsScanWorkspace","");
  long since=setup.getLong("smsScanSince",0);
  worker.execute(()->{
   String state="failed";
   try{
    if(since<=0)throw new IllegalStateException("Missing SMS import date");
    int changed=SmsInbox.scan(context,workspace,since,Integer.MAX_VALUE);
    state="complete";
    if(changed>0)Reminders.check(context);
   }catch(Exception ignored){
    // The existing capture identities make retries safe after a partially completed scan.
   }
   final String result=state;
   runOnUiThread(()->{
    setup.edit().putString("smsScanState",result).apply();
    setupSmsRunning=false;
    context.sendBroadcast(new Intent("in.paisa.DATA_CHANGED").setPackage(context.getPackageName()));
    if(!isDestroyed()&&workspace.equals(Store.activeKey(this)))tell(result.equals("complete")
     ?"SMS scan complete. Review captured entries in Paisa."
     :"SMS scan stopped. You can retry in Tracking & reminders.");
   });
  });
 }
 public void requestNotificationPermission(){
  runOnUiThread(()->{
   if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},11);
   }else if(!getSystemService(NotificationManager.class).areNotificationsEnabled()){
    try{startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
    catch(ActivityNotFoundException e){tell("Open Android settings to allow Paisa alerts.");}
   }else tell("Paisa alerts are enabled.");
  });
 }
 public void requestNotificationAccess(){runOnUiThread(()->new AlertDialog.Builder(this).setTitle("Bank & Gmail payment alerts").setMessage("Android notification access is broad. Paisa filters only the apps you selected, processes supported financial alerts locally, and ignores other notifications. Gmail tracking uses visible payment-email alerts; it does not log in to or sync your mailbox. Truncated alerts can be missed.").setPositiveButton("Open Android settings",(d,w)->openNotificationAccess()).setNegativeButton("Later",null).show());}
 void openNotificationAccess(){
  runOnUiThread(()->{
   if(Build.VERSION.SDK_INT>=30){
    String component=new ComponentName(this,CaptureService.class).flattenToString();
    Intent detail=new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
     .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,component);
    try{startActivity(detail);return;}
    catch(ActivityNotFoundException ignored){/* Some devices only provide the notification-access list. */}
   }
   try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}
   catch(ActivityNotFoundException e){tell("Open Android settings and look for Notification access.");}
  });
 }
 boolean hasNotificationAccess(){
  ComponentName listener=new ComponentName(this,CaptureService.class);
  if(Build.VERSION.SDK_INT>=27)return getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(listener);
  String enabled=Settings.Secure.getString(getContentResolver(),"enabled_notification_listeners");
  if(enabled!=null)for(String value:enabled.split(":"))if(listener.equals(ComponentName.unflattenFromString(value)))return true;
  return false;
 }
 public void exportDocument(byte[] bytes,String mime,String name,boolean isBackup){runOnUiThread(()->{if(documentOpen){tell("Finish the current file picker first");return;}documentOpen=true;documentMode="export";documentBytes=bytes;backupExport=isBackup;try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name),20);}catch(Exception e){documentOpen=false;documentBytes=null;tell("No file picker available");}});}
 public void pickDocument(String mode,char[] password){runOnUiThread(()->{if(documentOpen){if(password!=null)Arrays.fill(password,'\0');tell("Finish the current file picker first");return;}documentOpen=true;documentMode=mode;restorePassword=password;try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),21);}catch(Exception e){documentOpen=false;if(password!=null)Arrays.fill(password,'\0');tell("No file picker available");}});}
 private byte[] read(android.net.Uri uri,int max)throws Exception{try(InputStream input=getContentResolver().openInputStream(uri);ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] bytes=new byte[8192];int n;while((n=input.read(bytes))!=-1){if(output.size()+n>max)throw new IllegalArgumentException("File is too large");output.write(bytes,0,n);}return output.toByteArray();}}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request!=20&&request!=21)return;documentOpen=false;String mode=documentMode;char[] password=restorePassword;restorePassword=null;byte[] bytes=documentBytes;documentBytes=null;boolean wasBackup=backupExport;backupExport=false;if(result!=RESULT_OK||data==null||data.getData()==null){if(password!=null)Arrays.fill(password,'\0');return;}android.net.Uri uri=data.getData();
  worker.execute(()->{try{
   if(mode.equals("export")){if(bytes==null)throw new IllegalArgumentException("Export interrupted; try again");try(OutputStream out=getContentResolver().openOutputStream(uri)){out.write(bytes);}if(wasBackup)try(Store store=new Store(this)){JSONObject cfg=store.settings().put("lastBackupAt",System.currentTimeMillis());store.setSettings(cfg);}tell(wasBackup?"Encrypted backup saved. Keep the password safe.":"File saved");refresh();}
   else if(mode.equals("email")){pendingEmail=EmailText.decode(new String(read(uri,200000),StandardCharsets.UTF_8));refresh();}
   else if(mode.equals("restore")){byte[] encrypted=read(uri,32*1024*1024);JSONObject restored=new JSONObject(new String(BackupCipher.decrypt(encrypted,password),StandardCharsets.UTF_8));Ledger.validate(restored);if(restored.optInt("version")!=3)throw new IllegalArgumentException("Unsupported backup version");char[] secret=password.clone();runOnUiThread(()->new AlertDialog.Builder(this).setTitle("Restore this backup?").setMessage("Google sync will stop. Missing records will be recovered from "+restored.optJSONArray("entries").length()+" backed-up records. Newer records remain; deleted records need individual confirmation. A protected recovery copy is saved first.").setPositiveButton("Restore",(d,w)->worker.execute(()->{try{CloudSync.beforeManualRestore(this);restored.getJSONObject("settings").put("syncPreference","local");}catch(Exception e){tell("Restore stopped: "+e.getMessage());Arrays.fill(secret,'\0');return;}try(Store store=new Store(this)){boolean done=false;for(int attempt=0;attempt<3;attempt++){JSONObject before=store.backup();byte[] safety=BackupCipher.encrypt(before.toString().getBytes(StandardCharsets.UTF_8),secret);android.util.AtomicFile file=new android.util.AtomicFile(Store.safetyFile(this));FileOutputStream out=file.startWrite();try{out.write(safety);file.finishWrite(out);}catch(Exception failure){file.failWrite(out);throw failure;}try{JSONObject merged=SafeSync.recover(before,restored);store.applyCloud(before,SyncCore.compose(before,merged));done=true;break;}catch(java.util.ConcurrentModificationException changed){tell("New payment arrived; refreshing the safety copy…");}}if(!done)throw new IllegalArgumentException("Payments kept arriving during restore. Current data is safe; retry when idle.");Reminders.schedule(this);tell("Backup records recovered. Newer records were preserved.");refresh();}catch(Exception e){tell("Restore failed: "+e.getMessage());}finally{Arrays.fill(secret,'\0');}})).setNegativeButton("Cancel",(d,w)->Arrays.fill(secret,'\0')).setOnCancelListener(d->Arrays.fill(secret,'\0')).show());}
  }catch(Exception e){tell(e.getMessage());}finally{if(password!=null)Arrays.fill(password,'\0');}});
 }
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
  super.onRequestPermissionsResult(request,permissions,grants);
  if(request==SMS_PERMISSION||request==SETUP_SMS_PERMISSION)finishSmsPermissionRequest(request);
  if(request==11){
   boolean allowed=getSystemService(NotificationManager.class).areNotificationsEnabled();
   tell(allowed?"Paisa alerts are enabled.":"Paisa alerts are off.");
   if(allowed&&!worker.isShutdown())worker.execute(()->Reminders.check(this));
  }
  Reminders.schedule(this);refresh();
 }
}
