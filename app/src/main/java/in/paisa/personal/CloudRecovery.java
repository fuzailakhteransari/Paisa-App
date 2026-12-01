package in.paisa.personal;
import android.content.*;import org.json.*;import java.util.*;

/** Owner/workspace scoped authenticated snapshots. Database workspaces never rotate away. */
public final class CloudRecovery {
 public static synchronized void save(Context c,JSONObject state,String owner,String reason,boolean pinned)throws Exception{
  CloudVault v=new CloudVault(c);JSONObject index=v.read("recovery-index");JSONArray records=index.optJSONArray("records");if(records==null)records=new JSONArray();String id="recovery-"+SafeSync.hash(UUID.randomUUID().toString());long now=System.currentTimeMillis();
  v.write(id,new JSONObject().put("state",state).put("owner",owner).put("reason",reason).put("created",now));records.put(new JSONObject().put("id",id).put("owner",owner).put("reason",reason).put("created",now).put("pinnedUntil",pinned?now+30L*86400000:0));JSONArray kept=new JSONArray();int recent=0;for(int i=records.length()-1;i>=0;i--){JSONObject r=records.getJSONObject(i);if(recent++<5||r.optLong("pinnedUntil")>now)kept.put(r);else v.remove(r.getString("id"));}v.write("recovery-index",new JSONObject().put("records",kept));
 }
 public static JSONArray list(Context c)throws Exception{JSONArray rows=new CloudVault(c).read("recovery-index").optJSONArray("records");return rows==null?new JSONArray():rows;}
 public static JSONObject read(Context c,String id,String owner)throws Exception{JSONObject r=new CloudVault(c).read(id);if(!r.has("state")||!r.optString("owner").equals(owner))throw new IllegalArgumentException("This recovery copy belongs to a different workspace");return r.getJSONObject("state");}
 public static void switchAccount(MainActivity host,JSONObject session)throws Exception{
  String uid=session.getJSONObject("user").getString("id");CloudVault oldVault=new CloudVault(host);JSONObject old=oldVault.read("meta");String bound=CloudSync.workspaceOwner(old);if(!bound.isEmpty())Store.claim(host,bound);
  try(Store store=new Store(host)){save(host,store.backup(),bound,"Before switching account",true);}CloudJobs.cancel(host);old.remove("token");old.remove("user");old.remove("pair");old.put("enabled",false);oldVault.write("meta",old);Store.activate(host,uid);
  CloudVault next=new CloudVault(host);JSONObject m=next.read("meta");m.put("token",session.getString("token")).put("user",session.getJSONObject("user")).put("error","").put("boundId",uid).put("boundEmail",session.getJSONObject("user").getString("email")).put("enabled",true).put("paused",false);next.write("meta",m);try(Store ignored=new Store(host)){}host.getSystemService(android.app.NotificationManager.class).cancelAll();host.refresh();CloudSync.kick(host);
 }
}
