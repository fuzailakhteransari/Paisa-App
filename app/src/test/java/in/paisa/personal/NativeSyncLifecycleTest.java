package in.paisa.personal;

import android.content.*;import android.net.*;
import org.json.*;import org.junit.*;import static org.junit.Assert.*;
import org.junit.runner.RunWith;import org.robolectric.*;import org.robolectric.annotation.*;import org.robolectric.shadow.api.Shadow;
import javax.crypto.*;import javax.crypto.spec.SecretKeySpec;
import java.io.*;import java.net.*;import java.nio.charset.StandardCharsets;import java.util.*;import java.util.zip.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

/** Exercises the actual SQLite/vault/orchestration code; only transport and keystore key lookup are simulated. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk=28,instrumentedPackages={"in.paisa.personal"},shadows={NativeSyncLifecycleTest.VaultKey.class,NativeSyncLifecycleTest.NetworkState.class,NativeSyncLifecycleTest.SyncOrigin.class})
public class NativeSyncLifecycleTest {
 @Implements(value=CloudSync.class,isInAndroidSdk=false) public static class SyncOrigin {
  @Implementation protected static String origin(){return "https://paisa.example";}
 }
 @Implements(value=CloudVault.class,isInAndroidSdk=false) public static class VaultKey {
  @RealObject CloudVault real;static boolean failBase;
  @Implementation protected SecretKey key(){return new SecretKeySpec(new byte[32],"AES");}
  @Implementation protected void write(String name,JSONObject value)throws Exception{if(name.equals("base")&&failBase){failBase=false;throw new IOException("Synthetic termination before baseline write");}Shadow.directlyOn(real,CloudVault.class,"write",from(String.class,name),from(JSONObject.class,value));}
 }
 @Implements(ConnectivityManager.class) public static class NetworkState {
  static boolean connected=true;
  @Implementation protected Network getActiveNetwork(){return connected?org.robolectric.util.ReflectionHelpers.callConstructor(Network.class,from(int.class,1)):null;}
  @Implementation protected NetworkCapabilities getNetworkCapabilities(Network n){if(!connected)return null;NetworkCapabilities caps=new NetworkCapabilities();org.robolectric.util.ReflectionHelpers.callInstanceMethod(caps,"addCapability",from(int.class,NetworkCapabilities.NET_CAPABILITY_INTERNET));org.robolectric.util.ReflectionHelpers.callInstanceMethod(caps,"addCapability",from(int.class,NetworkCapabilities.NET_CAPABILITY_VALIDATED));return caps;}
 }
 private static final class FakeCloud {
  long revision;JSONObject state;String encoded="";Map<String,JSONObject> stages=new HashMap<>(),operations=new HashMap<>();boolean loseAck,failMeta;int reads;
  JSONObject head()throws Exception{return new JSONObject().put("revision",revision).put("generation","synthetic-generation").put("minWriter",2).put("clearedAt",0).put("parts",encoded.isEmpty()?0:1).put("bytes",encoded.length()).put("updated",1234567890000L).put("entryCount",state==null?0:SyncCore.count(state)).put("history",new JSONArray());}
  JSONObject request(String action,Map<String,String> query,JSONObject body)throws Exception{
   if(action.equals("session"))return new JSONObject().put("user",new JSONObject().put("id","alice").put("email","alice@example.test").put("name","Alice Example").put("picture",""));
   if(action.equals("meta")){if(failMeta)throw new IOException("Synthetic network failure");return head();}
   if(action.equals("operation.status")){JSONObject result=operations.get(query.get("id"));return result==null?new JSONObject().put("committed",false):new JSONObject(result.toString()).put("committed",true);}
   if(action.equals("upload.begin")){String id=UUID.randomUUID().toString();stages.put(id,new JSONObject(body.toString()).put("data",""));return new JSONObject().put("id",id);}
   if(action.equals("upload.part")){JSONObject stage=stages.get(body.getString("id"));stage.put("data",stage.getString("data")+body.getString("data"));return new JSONObject().put("ok",true);}
   if(action.equals("upload.commit")){JSONObject stage=stages.get(body.getString("id"));if(stage.getLong("baseRevision")!=revision)throw new IllegalStateException("Synthetic revision conflict");encoded=stage.getString("data");try(GZIPInputStream input=new GZIPInputStream(new ByteArrayInputStream(android.util.Base64.decode(encoded,android.util.Base64.DEFAULT)));ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=input.read(b))!=-1)out.write(b,0,n);state=SafeSync.incomingSnapshot(new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8)));}revision++;JSONObject ack=head();operations.put(stage.getString("operationId"),ack);if(loseAck){loseAck=false;throw new IOException("Synthetic acknowledgement loss after commit");}return ack;}
   if(action.equals("read")){reads++;if(query.containsKey("part"))return new JSONObject().put("data",encoded);JSONObject result=head();java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");StringBuilder hash=new StringBuilder();for(byte v:digest.digest(encoded.getBytes(StandardCharsets.UTF_8)))hash.append(String.format("%02x",v));return result.put("hash",hash.toString());}
   return new JSONObject().put("ok",true);
  }
 }
 private static final class Connection extends HttpURLConnection {
  final FakeCloud cloud;final ByteArrayOutputStream sent=new ByteArrayOutputStream();byte[] reply;IOException failure;
  Connection(URL url,FakeCloud c){super(url);cloud=c;}
  @Override public void connect(){}@Override public void disconnect(){}@Override public boolean usingProxy(){return false;}@Override public OutputStream getOutputStream(){return sent;}
  @Override public int getResponseCode()throws IOException{if(reply==null&&failure==null){try{Map<String,String> q=new HashMap<>();for(String p:url.getQuery().split("&")){String[] a=p.split("=",2);q.put(a[0],a.length>1?URLDecoder.decode(a[1],"UTF-8"):"");}JSONObject body=sent.size()==0?new JSONObject():new JSONObject(new String(sent.toByteArray(),StandardCharsets.UTF_8));reply=cloud.request(q.get("action"),q,body).toString().getBytes(StandardCharsets.UTF_8);}catch(IOException e){failure=e;}catch(Exception e){failure=new IOException(e);}}if(failure!=null)throw failure;return 200;}
  @Override public InputStream getInputStream()throws IOException{getResponseCode();return new ByteArrayInputStream(reply);}@Override public InputStream getErrorStream(){return new ByteArrayInputStream("{}".getBytes(StandardCharsets.UTF_8));}
 }
 private JSONObject row(String id)throws Exception{return new JSONObject().put("id",id).put("amount",1700).put("kind","expense").put("title","Example purchase").put("category","Other").put("accountId","cash").put("date",1795176000000L).put("pending",false).put("note","").put("source","Manual");}
 private void add(Context c,String id)throws Exception{try(Store store=new Store(c)){store.commit("Example entry",new JSONArray().put(new JSONObject().put("table","entries").put("row",row(id))));}}
 @Test public void linkedAccountRoutesNewAlertsAndRepairsOnlyMatchedReceipts()throws Exception{
  Context context=RuntimeEnvironment.getApplication();
  long date=1795176000000L;
  String bank="bank:hdfc-bank:2222",card="bank:hdfc-bank:1111",legacy="bank:hdfc-bank:3333";
  String withdrawal="INR 500.00 withdrawn from HDFC Bank Card 1111. Avl Bal: INR 9500.00.";
  assertTrue(Capture.ingest(context,"AX-HDFCBK-S",withdrawal,date,"SMS",false));
  try(Store store=new Store(context)){
   store.put("accounts",new JSONObject().put("id",bank).put("name","Example HDFC account").put("type","bank").put("opening",0).put("openingAt",0));
   JSONObject before=store.backup();
   JSONObject linked=SafeSync.linkBankAccounts(before,card,bank);
   store.applyCloud(before,SyncCore.compose(before,linked));
  }
  String deposit="INR 100.00 credited to HDFC Bank A/c XX2222 from Example. Avl Bal: INR 9600.00.";
  assertTrue(Capture.ingest(context,"AX-HDFCBK-S",deposit,date+1000,"SMS",false));
  assertFalse(Capture.ingest(context,"AX-HDFCBK-S",withdrawal,date,"SMS",false));
  String receipt="Dear HDFC Bank Cardmember, payment of Rs.350.00 was credited to your Card 3333.";
  try(Store store=new Store(context)){
   String target=SafeSync.accountTarget(store.syncMetadata(),bank);
   assertEquals(target,SafeSync.accountTarget(store.syncMetadata(),card));
   assertEquals(960000,store.get("accounts",target).getLong("snapshot"));
   assertEquals(2,store.entries().length());
   for(int i=0;i<store.entries().length();i++)assertEquals(target,store.entries().getJSONObject(i).getString("accountId"));
   String fingerprint=SmsParser.previousFingerprint("AX-HDFCBK-S",receipt,date);
   assertFalse(fingerprint.isEmpty());
   store.put("accounts",new JSONObject().put("id",legacy).put("name","Example old card row").put("type","bank").put("opening",0).put("openingAt",0));
   store.add(row("legacy-receipt").put("date",date).put("accountId",legacy).put("source","SMS").put("amount",35000).put("kind","income").put("pending",true),fingerprint);
  }
  assertTrue(Capture.recheckCardReceipt(context,"AX-HDFCBK-S",receipt,date,date,legacy,Store.activeKey(context)));
  assertFalse(Capture.recheckCardReceipt(context,"AX-HDFCBK-S",receipt,date,date,legacy,Store.activeKey(context)));
  try(Store store=new Store(context)){
   JSONObject repaired=store.find("legacy-receipt");
   assertEquals("card_payment",repaired.getString("kind"));
   assertEquals("credit:hdfc-bank:3333",repaired.getString("toAccountId"));
   assertEquals("bank:default",repaired.getString("accountId"));
   assertEquals(3,store.entries().length());
   Ledger.validate(store.backup());
  }
 }
 @Test public void realStoreAndJournalSurviveFaultsAndWorkspaceChanges()throws Exception{
  Context c=RuntimeEnvironment.getApplication();FakeCloud cloud=new FakeCloud();URL.setURLStreamHandlerFactory(protocol->protocol.equals("https")?new URLStreamHandler(){protected URLConnection openConnection(URL url){return new Connection(url,cloud);}}:null);
  CloudVault v=new CloudVault(c);v.write("meta",new JSONObject().put("token",String.join("",Collections.nCopies(64,"a"))).put("user",new JSONObject().put("id","alice").put("email","alice@example.test").put("name","Alice Example")).put("enabled",true).put("syncConsent",2));
  add(c,"initial");assertFalse(CloudSync.run(c,""));assertEquals(1,cloud.revision);try(Store store=new Store(c)){assertEquals(1,store.entries().length());}assertEquals("alice",v.read("meta").getString("boundId"));
  int before=cloud.reads;CloudSync.run(c,"");assertEquals("Idle sync must not download the ledger",before,cloud.reads);
  add(c,"ack-lost");cloud.loseAck=true;assertTrue(CloudSync.run(c,""));assertTrue(v.exists("pending"));long committed=cloud.revision;add(c,"during-recovery");CloudSync.run(c,"");assertFalse(v.exists("pending"));assertTrue(cloud.revision>=committed);try(Store store=new Store(c)){assertNotNull(store.find("ack-lost"));assertNotNull(store.find("during-recovery"));assertEquals(3,store.entries().length());}
  add(c,"baseline-fault");VaultKey.failBase=true;CloudSync.run(c,"");assertTrue(v.exists("pending"));CloudSync.run(c,"");assertFalse(v.exists("pending"));try(Store store=new Store(c)){assertEquals(4,store.entries().length());}
  cloud.failMeta=true;CloudSync.run(c,"");try(Store store=new Store(c)){assertEquals("Network failures cannot replace the ledger",4,store.entries().length());}cloud.failMeta=false;
  try(Store store=new Store(c)){CloudRecovery.save(c,store.backup(),"alice","Pinned one",true);CloudRecovery.save(c,store.backup(),"alice","Pinned two",true);}JSONArray recoveries=CloudRecovery.list(c);assertTrue(recoveries.length()>=2);String recovery=recoveries.getJSONObject(0).getString("id");assertEquals(4,CloudRecovery.read(c,recovery,"alice").getJSONArray("entries").length());
  java.io.File aliceSafety=Store.safetyFile(c);Store.activate(c,"bob");assertNotEquals(aliceSafety,Store.safetyFile(c));try(Store store=new Store(c)){assertEquals(0,store.entries().length());}assertFalse(new CloudVault(c).exists("meta"));add(c,"bob-only");assertEquals("local",Store.captureKey(c));try(Store original=new Store(c,Store.captureKey(c))){assertNotNull(original.find("initial"));assertNull(original.find("bob-only"));}Store.activate(c,"alice");try(Store store=new Store(c)){assertEquals(4,store.entries().length());assertNull(store.find("bob-only"));}assertEquals("alice",new CloudVault(c).read("meta").getString("boundId"));
  assertEquals("alice",CloudSync.workspaceOwner(new JSONObject().put("boundId","").put("claimedId","alice")));
  try(Store store=new Store(c)){JSONObject captured=row("capture-a").put("source","SMS").put("fingerprint","synthetic-native-capture");store.add(captured,"synthetic-native-capture");JSONObject original=store.backup(),local=SyncCore.snapshot(original),remote=SyncCore.snapshot(original);remote.getJSONArray("entries").put(new JSONObject(captured.toString()).put("id","capture-b"));JSONObject merged=SafeSync.reconcile(SyncCore.snapshot(original),local,remote);store.applyCloud(original,SyncCore.compose(original,merged));JSONObject undo=SafeSync.undoCombine(store.backup(),"capture-b"),beforeUndo=store.backup();store.applyCloud(beforeUndo,SyncCore.compose(beforeUndo,undo));assertEquals("Explicit consolidation undo keeps both records and a replay identity",6,store.backup().getJSONArray("entries").length());store.delete("capture-a");store.delete("capture-b");}
  CloudSync.disconnect(c);try(Store store=new Store(c)){assertEquals(4,store.entries().length());}assertFalse(new CloudVault(c).read("meta").has("token"));assertEquals("alice",new CloudVault(c).read("meta").getString("boundId"));
 }
}
