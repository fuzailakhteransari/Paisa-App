package in.paisa.personal;
import android.content.Context;
import org.json.*;
import java.util.concurrent.*;

/** Profile pixels are private presentation data, never part of financial backups. */
public final class CloudProfile {
 private static final ExecutorService PHOTOS=Executors.newSingleThreadExecutor();
 private static volatile boolean loading;
 public static String image(CloudVault vault,JSONObject user){try{JSONObject saved=vault.read("avatar");return saved.optString("owner").equals(user.optString("id"))&&saved.optString("picture").equals(user.optString("picture"))?saved.optString("image"):"";}catch(Exception ignored){return "";}}
 public static synchronized void refresh(Context context,JSONObject identity){
  if(loading||identity.optString("id").isEmpty()||identity.optString("picture").isEmpty())return;
  final Context c=context.getApplicationContext();final String owner=identity.optString("id"),picture=identity.optString("picture");
  try{JSONObject saved=new CloudVault(c).read("avatar");if(saved.optString("owner").equals(owner)&&saved.optString("picture").equals(picture)&&System.currentTimeMillis()-saved.optLong("checkedAt")<(saved.optString("image").isEmpty()?300000:86400000))return;}catch(Exception ignored){}
  loading=true;PHOTOS.execute(()->{try{
   CloudVault vault=new CloudVault(c);JSONObject meta=vault.read("meta");if(meta.optString("token").isEmpty()||meta.optJSONObject("user")==null||!meta.optJSONObject("user").optString("id").equals(owner))return;
   JSONObject reply=CloudSync.profileRequest(meta);if(!owner.equals(reply.optString("owner"))||!picture.equals(reply.optString("picture")))return;
   String image=reply.optString("image");if(image.length()>750000||!image.isEmpty()&&!image.matches("data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+"))return;
   if(image.isEmpty()){JSONObject cached=vault.read("avatar");if(owner.equals(cached.optString("owner"))&&picture.equals(cached.optString("picture")))image=cached.optString("image");}
   JSONObject current=vault.read("meta"),user=current.optJSONObject("user");if(current.optString("token").isEmpty()||user==null||!owner.equals(user.optString("id"))||!picture.equals(user.optString("picture")))return;
   vault.write("avatar",new JSONObject().put("owner",owner).put("picture",picture).put("image",image).put("checkedAt",System.currentTimeMillis()));CloudSync.profileChanged(c);
  }catch(Exception ignored){}finally{loading=false;}});
 }
}
