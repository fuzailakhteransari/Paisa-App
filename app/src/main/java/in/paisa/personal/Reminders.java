package in.paisa.personal;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.*;
import java.time.*;
import java.util.*;

public class Reminders extends BroadcastReceiver {
 @Override public void onReceive(Context context,Intent intent){if(intent==null||!Arrays.asList("in.paisa.REMIND",Intent.ACTION_BOOT_COMPLETED,Intent.ACTION_MY_PACKAGE_REPLACED,Intent.ACTION_TIMEZONE_CHANGED).contains(intent.getAction()))return;final PendingResult result=goAsync();new Thread(()->{try{check(context);schedule(context);}finally{result.finish();}},"paisa-reminders").start();}
 public static void schedule(Context c){try{AlarmManager manager=c.getSystemService(AlarmManager.class);PendingIntent pi=PendingIntent.getBroadcast(c,7001,new Intent(c,Reminders.class).setAction("in.paisa.REMIND"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);LocalDateTime time=LocalDate.now().atTime(9,0);if(time.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()<=System.currentTimeMillis())time=time.plusDays(1);manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),pi);}catch(Exception ignored){}}
 public static synchronized void check(Context c){if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;try(Store store=new Store(c)){JSONObject cfg=store.settings();if(!cfg.optBoolean("reminders",true))return;JSONObject alertState=store.get("meta","reminder-alerts");if(alertState==null)alertState=new JSONObject().put("id","reminder-alerts");JSONObject stamps=alertState.optJSONObject("stamps");if(stamps==null)stamps=cfg.optJSONObject("alertStamps");if(stamps==null)stamps=new JSONObject();List<String> messages=new ArrayList<>();LocalDate today=LocalDate.now();JSONArray bills=store.bills(),entries=store.entries(),subs=store.subscriptions();
   for(int i=0;i<bills.length();i++){JSONObject b=bills.getJSONObject(i);long remaining=Ledger.remaining(b,entries);if(remaining<=0)continue;long days=LocalDate.parse(b.getString("due")).toEpochDay()-today.toEpochDay();String stage=days==0?"today":days>0&&days<=3?"soon":days<0&&(-days)%7==0?"overdue":"";String key="bill:"+b.optString("id")+":"+b.optString("due")+":"+stage;if(!stage.isEmpty()&&!stamps.has(key)){messages.add(b.optString("name")+" · ₹"+java.math.BigDecimal.valueOf(remaining,2).stripTrailingZeros().toPlainString()+" · "+(days==0?"due today":days<0?"overdue":"due "+b.optString("due")));stamps.put(key,today.toString());}}
   for(int i=0;i<subs.length();i++){JSONObject s=subs.getJSONObject(i);if(!s.optBoolean("active",true))continue;long days=LocalDate.parse(s.getString("nextDue")).toEpochDay()-today.toEpochDay();String stage=days==0?"today":days>0&&days<=2?"soon":"",key="sub:"+s.optString("id")+":"+s.optString("nextDue")+":"+stage;if(!stage.isEmpty()&&!stamps.has(key)){messages.add(s.optString("name")+" renewal · "+s.optString("nextDue"));stamps.put(key,today.toString());}}
   long[] cycle=Ledger.cycle(System.currentTimeMillis(),cfg.optInt("cycleStartDay",1));
   Set<String> warned=new HashSet<>();
   JSONArray previous=alertState.optJSONArray("budgetWarnings");
   if(previous!=null&&alertState.optLong("budgetCycle")==cycle[0]){
    for(int i=0;i<previous.length();i++)warned.add(previous.getString(i));
   }
   boolean budgetWarning=warned.addAll(BudgetLimits.low(cfg,entries,cycle));
   if(messages.isEmpty()&&!budgetWarning)return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   if(!nm.areNotificationsEnabled())return;
   nm.createNotificationChannel(new NotificationChannel("reminders","Bills, subscriptions & budgets",NotificationManager.IMPORTANCE_DEFAULT));
   if(nm.getNotificationChannel("reminders").getImportance()==NotificationManager.IMPORTANCE_NONE)return;
   if(budgetWarning){
    PendingIntent budget=PendingIntent.getActivity(c,7101,new Intent(c,MainActivity.class).putExtra("openBudget",true),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    Notification low=new Notification.Builder(c,"reminders").setSmallIcon(R.drawable.ic_paisa)
      .setContentTitle("Paisa · Budget").setContentText("Your budget is running low. Please spend carefully.")
      .setStyle(new Notification.BigTextStyle().bigText("Your budget is running low. Please spend carefully."))
      .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(budget).setAutoCancel(true).build();
    nm.notify(7101,low);
   }
   if(!messages.isEmpty()){
    PendingIntent open=PendingIntent.getActivity(c,7100,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    Notification.InboxStyle style=new Notification.InboxStyle();
    for(String line:messages)style.addLine(line);
    Notification n=new Notification.Builder(c,"reminders").setSmallIcon(R.drawable.ic_paisa).setContentTitle("Paisa · "+messages.size()+" updates")
      .setContentText(messages.get(0)).setStyle(style).setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(open).setAutoCancel(true).build();
    nm.notify(7100,n);
   }
   alertState.put("stamps",stamps).put("budgetCycle",cycle[0]).put("budgetWarnings",new JSONArray(warned));
   store.put("meta",alertState);
  }catch(Exception ignored){}
 }
}
