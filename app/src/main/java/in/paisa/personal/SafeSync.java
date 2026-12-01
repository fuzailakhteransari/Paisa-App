package in.paisa.personal;

import org.json.*;
import java.util.*;
import java.text.Normalizer;

/** Finance-aware reconciliation around the existing three-way merge. No clock-based winners. */
public final class SafeSync {
 private static final String[] LINKS={"loanId","transferPairId","transferLinkedTo","duplicateOf"};
 private static final String[] MONEY="amount kind accountId toAccountId loanId person cardId billId subId date creditDate duplicateOf captureReview unresolvedTransfer transferPairId transferLinkedTo syncHold syncCandidateFor".split(" ");
 private static JSONObject cp(JSONObject v)throws Exception{return new JSONObject(v.toString());}
 private static Object cpv(Object v)throws Exception{return v instanceof JSONObject?cp((JSONObject)v):v instanceof JSONArray?new JSONArray(v.toString()):v==null?JSONObject.NULL:v;}
 private static JSONArray rows(JSONObject s,String key){JSONArray a=s.optJSONArray(key);return a==null?new JSONArray():a;}
 private static List<JSONObject> list(JSONArray a)throws Exception{List<JSONObject> out=new ArrayList<>();for(int i=0;i<a.length();i++)out.add(a.getJSONObject(i));return out;}
 private static JSONObject find(JSONArray a,String id)throws Exception{for(JSONObject r:list(a))if(r.optString("id").equals(id))return r;return null;}
 private static JSONObject upsert(JSONArray a,JSONObject row)throws Exception{for(int i=0;i<a.length();i++)if(a.getJSONObject(i).optString("id").equals(row.optString("id"))){a.put(i,row);return row;}a.put(row);return row;}
 private static JSONObject meta(JSONObject s)throws Exception{return s.getJSONObject("sync");}
 private static boolean eq(Object a,Object b)throws Exception{return SyncCore.same(a==null?JSONObject.NULL:a,b==null?JSONObject.NULL:b);}
 private static boolean incoming(JSONObject e){return Arrays.asList("income","borrow","receive","refund").contains(e.optString("kind"));}
 private static String norm(String s){return Normalizer.normalize(s,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+","");}
 public static String hash(String s){try{StringBuilder out=new StringBuilder();for(byte b:java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)))out.append(String.format(Locale.ROOT,"%02x",b));return out.toString();}catch(Exception e){throw new IllegalStateException(e);}}

 private static String pair(String a,String b){return a.compareTo(b)<0?a+"|"+b:b+"|"+a;}
 private static JSONObject issue(JSONObject state,String kind,JSONObject details)throws Exception{JSONObject body=cp(details).put("kind",kind);String sig=SyncCore.canonical(body),id="review:"+hash(sig);JSONArray reviews=meta(state).getJSONArray("reviews");JSONObject old=find(reviews,id);if(old!=null&&!old.optString("signature").equals(sig))throw new IllegalStateException("Review identity collision. Records were preserved.");if(old!=null)return old;return upsert(reviews,cp(details).put("id",id).put("kind",kind).put("status","open").put("signature",sig));}
 private static boolean compatible(JSONObject a,JSONObject b){String ab=a.optString("bank"),bb=b.optString("bank");return a.optLong("amount")==b.optLong("amount")&&incoming(a)==incoming(b)&&!a.optString("kind").equals("transfer")&&!b.optString("kind").equals("transfer")&&a.optString("accountId").equals(b.optString("accountId"))&&(ab.isEmpty()||bb.isEmpty()||ab.equals("Bank")||bb.equals("Bank")||ab.equals(bb));}
 private static JSONObject stripHold(JSONObject row)throws Exception{JSONObject v=cp(row);v.remove("syncHold");v.remove("syncCandidateFor");return v;}
 private static boolean exact(JSONObject a,JSONObject b,Map<String,Set<String>> fps){if(!compatible(a,b))return false;Set<String> af=fps.getOrDefault(a.optString("id"),Collections.emptySet()),bf=fps.getOrDefault(b.optString("id"),Collections.emptySet());for(String f:af)if(bf.contains(f))return true;String ref=a.optString("reference"),account=a.optString("accountId");return ref.matches("[a-zA-Z0-9]{6,80}")&&ref.equalsIgnoreCase(b.optString("reference"))&&!account.equals("bank:default")&&!account.endsWith(":unknown")&&Math.abs(a.optLong("date")-b.optLong("date"))<=7*86400000L;}
 private static Map<String,Set<String>> fingerprints(JSONObject... states)throws Exception{Map<String,Set<String>> out=new HashMap<>();for(JSONObject state:states){for(JSONObject row:list(rows(state,"seen")))out.computeIfAbsent(row.optString("entryId"),k->new LinkedHashSet<>()).add(row.optString("fingerprint"));for(JSONObject e:list(rows(state,"entries")))if(!e.optString("fingerprint").isEmpty())out.computeIfAbsent(e.optString("id"),k->new LinkedHashSet<>()).add("SMS:"+e.optString("fingerprint"));}return out;}
 private static String target(JSONObject s,String table,String id)throws Exception{Set<String> seen=new HashSet<>();for(;;){JSONObject next=null;for(JSONObject a:list(meta(s).getJSONArray("aliases")))if(!a.optBoolean("reversed")&&a.optString("table").equals(table)&&a.optString("id").equals(id)){next=a;break;}if(next==null)return id;if(!seen.add(id))throw new IllegalStateException("Account/record alias cycle. Records are preserved.");id=next.getString("target");}}
 private static void remap(JSONObject s)throws Exception{for(JSONObject e:list(s.getJSONArray("entries"))){for(String k:new String[]{"accountId","toAccountId"})if(!e.optString(k).isEmpty())e.put(k,target(s,"accounts",e.getString(k)));for(String k:LINKS)if(!e.optString(k).isEmpty())e.put(k,target(s,"entries",e.getString(k)));for(String k:new String[]{"cardId","billId"})if(!e.optString(k).isEmpty())e.put(k,target(s,"bills",e.getString(k)));if(!e.optString("subId").isEmpty())e.put("subId",target(s,"subscriptions",e.getString("subId")));}for(String table:new String[]{"bills","subscriptions"})for(JSONObject r:list(s.getJSONArray(table)))if(!r.optString("accountId").isEmpty())r.put("accountId",target(s,"accounts",r.getString("accountId")));TreeMap<String,String> map=new TreeMap<>();for(JSONObject row:list(s.getJSONArray("seen"))){String id=target(s,"entries",row.getString("entryId")),fp=row.getString("fingerprint");if(map.containsKey(fp)&&!map.get(fp).equals(id))throw new IllegalStateException("Captured-payment identity still needs review");map.put(fp,id);}JSONArray seen=new JSONArray();for(Map.Entry<String,String> e:map.entrySet())seen.put(new JSONObject().put("fingerprint",e.getKey()).put("entryId",e.getValue()));s.put("seen",seen);}
 private static boolean combine(JSONObject s,JSONObject a,JSONObject b,Set<String> baseIds,boolean force)throws Exception{
  if(!compatible(a,b))return false;String ai=a.getString("id"),bi=b.getString("id");JSONObject keep=baseIds.contains(ai)&&!baseIds.contains(bi)?a:baseIds.contains(bi)&&!baseIds.contains(ai)?b:ai.compareTo(bi)<0?a:b,drop=keep==a?b:a,original=cp(drop),other=cp(keep),preferred=keep.optBoolean("userEdited")&&!drop.optBoolean("userEdited")?keep:drop.optBoolean("userEdited")&&!keep.optBoolean("userEdited")?drop:keep;
  for(String k:new String[]{"kind","loanId","cardId","billId","subId","toAccountId"})if(!keep.optString(k).isEmpty()&&!drop.optString(k).isEmpty()&&!keep.optString(k).equals(drop.optString(k))&&keep.optBoolean("userEdited")&&drop.optBoolean("userEdited")&&!force){issue(s,"repeat",new JSONObject().put("a",cp(a)).put("b",cp(b)).put("reason","Same payment identifiers, different payment details").put("confirmed",true));return false;}
  if(preferred!=keep)for(String k:new String[]{"kind","category","person","loanId","cardId","billId","subId","toAccountId","pending","userEdited"})if(preferred.has(k))keep.put(k,cpv(preferred.get(k)));
  for(String k:new String[]{"reference","bank","merchantKey","loanId","cardId","billId","subId","person","title","category"})if(keep.optString(k).isEmpty()&&!drop.optString(k).isEmpty())keep.put(k,cpv(drop.get(k)));
  String note=keep.optString("note"),more=drop.optString("note");if(!more.isEmpty()&&!note.contains(more)){String joined=note.isEmpty()?more:note+"\n"+more;if(joined.length()<=1000)keep.put("note",joined);else issue(s,"metadata",new JSONObject().put("table","entries").put("entityId",keep.getString("id")).put("field","note").put("kept",note).put("options",new JSONArray().put(note).put(more)).put("label",keep.optString("title")).put("reason","Both notes preserved; combined note exceeds the limit"));}
  if(!keep.optString("category").isEmpty()&&!drop.optString("category").isEmpty()&&!keep.optString("category").equals(drop.optString("category"))&&keep.optBoolean("userEdited")&&drop.optBoolean("userEdited")){List<String> cats=new ArrayList<>(Arrays.asList(keep.optString("category"),drop.optString("category")));Collections.sort(cats);issue(s,"metadata",new JSONObject().put("table","entries").put("entityId",keep.getString("id")).put("field","category").put("kept",keep.optString("category")).put("options",new JSONArray(cats)).put("label",keep.optString("title")).put("reason","Different categories affect reports and budgets"));}
  if(force){keep.remove("syncHold");keep.remove("syncCandidateFor");}TreeSet<String> sources=new TreeSet<>();for(JSONObject r:new JSONObject[]{keep,drop}){JSONArray array=r.optJSONArray("sources");if(array!=null)for(int i=0;i<array.length();i++)if(!array.optString(i).isEmpty())sources.add(array.getString(i));if(!r.optString("source").isEmpty())sources.add(r.getString("source"));}keep.put("sources",new JSONArray(sources)).put("pending",keep.optBoolean("pending")&&drop.optBoolean("pending"));drop.put("deleted",true).put("duplicateOf",keep.getString("id"));drop.remove("syncHold");upsert(meta(s).getJSONArray("aliases"),new JSONObject().put("id",drop.getString("id")).put("table","entries").put("target",keep.getString("id")).put("original",original).put("keptBefore",other).put("keptAfter",cp(keep)));return true;
 }
 private static Set<String> ids(JSONArray a)throws Exception{Set<String> s=new HashSet<>();for(JSONObject e:list(a))s.add(e.getString("id"));return s;}
 private static final String IDENTITY_CONFLICT="Captured identity has incompatible records";
 private static final String[] REPLAY_FIELDS={"loanId","person","cardId","billId","subId","toAccountId","transferPairId","transferLinkedTo","syncCandidateFor"};
 private static boolean differentReferences(JSONObject a,JSONObject b){
  String first=a.optString("reference"),second=b.optString("reference");
  return !first.isEmpty()&&!second.isEmpty()&&!first.equalsIgnoreCase(second);
 }
 private static boolean pristineSms(JSONObject row){
  if(!row.optString("source").equals("SMS")||!Arrays.asList("expense","income","refund").contains(row.optString("kind"))
    ||row.optBoolean("deleted")||row.optBoolean("userEdited")||!row.optString("duplicateOf").isEmpty()
    ||!row.optString("note").isEmpty()||!row.optString("captureReview").isEmpty()||row.optBoolean("unresolvedTransfer")
    ||row.optLong("creditDate")!=0||!row.optString("originalKind").isEmpty())return false;
  for(String field:REPLAY_FIELDS)if(!row.optString(field).isEmpty())return false;
  return true;
 }
 private static Set<String> linkedEntries(JSONObject state)throws Exception{
  Set<String> linked=new HashSet<>();
  for(JSONObject row:list(state.getJSONArray("entries")))if(!row.optBoolean("deleted"))
   for(String field:LINKS)if(!row.optString(field).isEmpty())linked.add(row.getString(field));
  return linked;
 }
 private static void discardReplay(JSONObject state,JSONObject drop,JSONObject keep)throws Exception{
  JSONObject original=stripHold(drop);
  drop.put("deleted",true).put("duplicateOf",keep.getString("id"));
  drop.remove("syncHold");
  upsert(meta(state).getJSONArray("aliases"),new JSONObject().put("id",drop.getString("id")).put("table","entries")
   .put("target",keep.getString("id")).put("original",original).put("keptBefore",cp(keep)).put("keptAfter",cp(keep)));
 }
 private static int settleDuplicateReviews(JSONObject state)throws Exception{
  int count=0;
  for(JSONObject review:list(meta(state).getJSONArray("reviews"))){
   JSONObject a=review.optJSONObject("a"),b=review.optJSONObject("b");
   if(!review.optString("status").equals("open")||!review.optString("kind").equals("repeat")||a==null||b==null)continue;
   if(target(state,"entries",a.getString("id")).equals(target(state,"entries",b.getString("id")))){
    review.put("status","resolved");
    count++;
   }
  }
  return count;
 }
 private static boolean unchangedReplay(JSONObject row,JSONObject saved,Set<String> linked){
  return pristineSms(row)&&!linked.contains(row.optString("id"))&&row.optLong("amount")==saved.optLong("amount")
   &&row.optLong("date")==saved.optLong("date")&&row.optString("kind").equals(saved.optString("kind"))
   &&row.optString("reference").equals(saved.optString("reference"));
 }
 public static JSONObject repairSmsReviews(JSONObject input)throws Exception{
  JSONObject state=SyncCore.snapshot(input);
  Map<String,JSONObject> byId=new HashMap<>();
  for(JSONObject row:list(state.getJSONArray("entries")))byId.put(row.getString("id"),row);
  Set<String> linked=linkedEntries(state),excluded=new HashSet<>();
  for(JSONObject decision:list(meta(state).getJSONArray("decisions")))
   if(decision.optString("choice").equals("separate"))excluded.add(decision.optString("pair"));
  Map<String,Set<String>> matches=new LinkedHashMap<>();
  for(JSONObject review:list(meta(state).getJSONArray("reviews"))){
   if(!review.optString("status").equals("open")||!review.optString("kind").equals("repeat")||!review.optString("reason").equals(IDENTITY_CONFLICT))continue;
   JSONObject oldA=review.optJSONObject("a"),oldB=review.optJSONObject("b");
   if(oldA==null||oldB==null)continue;
   String aId=oldA.optString("id"),bId=oldB.optString("id");
   JSONObject a=byId.get(aId),b=byId.get(bId);
   if(a==null||b==null||a==b||excluded.contains(pair(aId,bId))||differentReferences(a,b)
     ||!a.optString("duplicateOf").isEmpty()||!b.optString("duplicateOf").isEmpty())continue;
   JSONObject drop=unchangedReplay(a,oldA,linked)?a:unchangedReplay(b,oldB,linked)?b:null;
   if(drop==null)continue;
   JSONObject keep=drop==a?b:a;
   if(keep.optBoolean("syncHold")||!keep.optString("captureReview").isEmpty())continue;
   matches.computeIfAbsent(drop.getString("id"),key->new HashSet<>()).add(keep.getString("id"));
  }
  int copies=0,reviews=0;
  for(Map.Entry<String,Set<String>> candidate:matches.entrySet()){
   if(candidate.getValue().size()!=1)continue;
   String keep=candidate.getValue().iterator().next();
   if(matches.containsKey(keep))continue;
   discardReplay(state,byId.get(candidate.getKey()),byId.get(keep));
   copies++;
  }
  if(copies>0){
   remap(state);
   reviews=settleDuplicateReviews(state);
   validate(state);
  }
  return new JSONObject().put("state",state).put("copies",copies).put("reviews",reviews);
 }
 private static void collapseFreshSms(JSONObject state,JSONObject base,JSONObject local,JSONObject remote,
    Map<String,Set<String>> fp,Set<String> excluded)throws Exception{
  Set<String> localIds=ids(local.getJSONArray("entries")),oldIds=ids(base.getJSONArray("entries")),remoteIds=ids(remote.getJSONArray("entries"));
  Set<String> linked=linkedEntries(state);
  Map<String,Set<JSONObject>> saved=new HashMap<>();
  List<JSONObject> entries=list(state.getJSONArray("entries"));
  for(JSONObject row:entries)if(remoteIds.contains(row.getString("id"))&&!row.optBoolean("syncHold")
     &&row.optString("duplicateOf").isEmpty()&&row.optString("captureReview").isEmpty())
   for(String key:fp.getOrDefault(row.getString("id"),Collections.emptySet()))
    if(key.startsWith("SMS:"))saved.computeIfAbsent(key,x->new HashSet<>()).add(row);
  for(JSONObject row:entries){
   String id=row.getString("id");
   if(!localIds.contains(id)||oldIds.contains(id)||remoteIds.contains(id)||!pristineSms(row)||linked.contains(id))continue;
   Set<JSONObject> candidates=new HashSet<>();
   for(String key:fp.getOrDefault(id,Collections.emptySet()))candidates.addAll(saved.getOrDefault(key,Collections.emptySet()));
   if(candidates.size()!=1)continue;
   JSONObject keep=candidates.iterator().next();
   boolean raw=fp.getOrDefault(id,Collections.emptySet()).stream().anyMatch(key->key.startsWith("SMS:raw:")
    &&fp.getOrDefault(keep.optString("id"),Collections.emptySet()).contains(key));
   if(!differentReferences(row,keep)&&!excluded.contains(pair(id,keep.getString("id")))
      &&(raw||compatible(row,keep)||keep.optBoolean("userEdited")||keep.optBoolean("deleted")||keep.optString("kind").equals("transfer")))
    discardReplay(state,row,keep);
  }
 }
 private static void deduplicate(JSONObject s,JSONObject base,JSONObject local,JSONObject remote)throws Exception{
  Map<String,Set<String>> fp=fingerprints(base,local,remote,s);Map<String,List<JSONObject>> groups=new LinkedHashMap<>();Set<String> baseIds=ids(base.getJSONArray("entries")),rejected=new HashSet<>();for(JSONObject d:list(meta(s).getJSONArray("decisions")))if(d.optString("choice").equals("separate"))rejected.add(d.optString("pair"));
  remap(s);
  collapseFreshSms(s,base,local,remote,fp,rejected);
  for(JSONObject e:list(s.getJSONArray("entries"))){if(!e.optString("duplicateOf").isEmpty()||e.optBoolean("syncHold"))continue;List<String> keys=new ArrayList<>();for(String f:fp.getOrDefault(e.getString("id"),Collections.emptySet()))keys.add("fp:"+f);if(!e.optString("reference").isEmpty())keys.add("ref:"+e.getString("reference").toLowerCase(Locale.ROOT)+":"+e.optLong("amount")+":"+incoming(e)+":"+e.optString("accountId"));for(String key:keys)groups.computeIfAbsent(key,k->new ArrayList<>()).add(e);}
  for(List<JSONObject> rs:groups.values()){rs.sort(Comparator.comparing(e->e.optString("id")));for(int i=0;i<rs.size();i++){JSONObject a=rs.get(i);if(!a.optString("duplicateOf").isEmpty())continue;for(int j=i+1;j<rs.size();j++){JSONObject b=rs.get(j);if(!a.optString("duplicateOf").isEmpty()||!b.optString("duplicateOf").isEmpty()||rejected.contains(pair(a.getString("id"),b.getString("id"))))continue;if(exact(a,b,fp))combine(s,a,b,baseIds,false);}}}
  LinkedHashMap<String,String> unique=new LinkedHashMap<>();for(JSONObject src:new JSONObject[]{base,local,remote})for(JSONObject row:list(src.getJSONArray("seen"))){String id=target(s,"entries",row.getString("entryId")),fingerprint=row.getString("fingerprint"),old=unique.get(fingerprint);if(old!=null&&!old.equals(id)){JSONObject a=find(s.getJSONArray("entries"),old),b=find(s.getJSONArray("entries"),id);if(a!=null&&b!=null)issue(s,"repeat",new JSONObject().put("a",cp(a)).put("b",cp(b)).put("reason","Captured identity has incompatible records").put("confirmed",false));continue;}unique.put(fingerprint,id);}JSONArray seen=new JSONArray();for(Map.Entry<String,String> r:unique.entrySet())seen.put(new JSONObject().put("fingerprint",r.getKey()).put("entryId",r.getValue()));s.put("seen",seen);remap(s);
  Set<String> freshLocal=ids(local.getJSONArray("entries")),freshRemote=ids(remote.getJSONArray("entries"));freshLocal.removeAll(baseIds);freshRemote.removeAll(baseIds);Map<String,List<JSONObject>> buckets=new LinkedHashMap<>();for(JSONObject e:list(s.getJSONArray("entries")))if(Ledger.active(e)){String k=e.optLong("amount")+":"+incoming(e)+":"+e.optString("accountId")+":"+(e.optLong("date")/86400000L);buckets.computeIfAbsent(k,x->new ArrayList<>()).add(e);}
  List<JSONObject[]> proposed=new ArrayList<>();for(List<JSONObject> rs:buckets.values()){if(rs.size()>20)continue;for(int i=0;i<rs.size();i++)for(int j=i+1;j<Math.min(rs.size(),i+30);j++){JSONObject a=rs.get(i),b=rs.get(j);boolean cross=freshLocal.contains(a.optString("id"))&&freshRemote.contains(b.optString("id"))||freshLocal.contains(b.optString("id"))&&freshRemote.contains(a.optString("id")),mixed=!a.optString("source").equals(b.optString("source"))&&(a.optString("source").equals("Manual")||b.optString("source").equals("Manual"));String ak=norm(a.optString("merchantKey",a.optString("title"))),bk=norm(b.optString("merchantKey",b.optString("title")));if((a.optBoolean("inboxImport")||b.optBoolean("inboxImport"))&&differentReferences(a,b)||(!cross&&!mixed)||rejected.contains(pair(a.getString("id"),b.getString("id")))||!compatible(a,b)||!a.optString("kind").equals(b.optString("kind"))||Math.abs(a.optLong("date")-b.optLong("date"))>180000||ak.isEmpty()||!ak.equals(bk))continue;proposed.add(new JSONObject[]{a,b});}}Map<String,Integer> counts=new HashMap<>();for(JSONObject[] rs:proposed)for(JSONObject e:rs)counts.put(e.getString("id"),counts.getOrDefault(e.getString("id"),0)+1);for(JSONObject[] rs:proposed)if(counts.get(rs[0].getString("id"))==1&&counts.get(rs[1].getString("id"))==1&&open(s).length()<100){
   JSONObject replay=null;
   for(int i=0;i<2;i++)if(rs[i].optBoolean("inboxImport")&&pristineSms(rs[i])&&freshLocal.contains(rs[i].getString("id"))
    &&freshRemote.contains(rs[1-i].getString("id"))){replay=rs[i];break;}
   if(replay!=null)replay.put("syncHold",true);
   issue(s,"repeat",new JSONObject().put("a",cp(rs[0])).put("b",cp(rs[1]))
    .put("reason",replay==null?"Similar payments; both recorded payments remain counted until you decide":"An imported SMS is held outside totals until you confirm the payment.")
    .put("confirmed",false));
  }
  List<JSONObject> accounts=new ArrayList<>();for(JSONObject a:list(s.getJSONArray("accounts")))if(!a.optBoolean("deleted")&&!a.optString("id").endsWith(":unknown")&&!Arrays.asList("cash","bank:default").contains(a.optString("id")))accounts.add(a);for(int i=0;i<accounts.size();i++)for(int j=i+1;j<accounts.size();j++){JSONObject a=accounts.get(i),b=accounts.get(j);if(a.optString("type").equals(b.optString("type"))&&norm(a.optString("name")).equals(norm(b.optString("name")))&&!rejected.contains(pair(a.getString("id"),b.getString("id"))))issue(s,"account",new JSONObject().put("a",cp(a)).put("b",cp(b)).put("reason","Similar account names. Confirm identity before combining balances."));}
  settleDuplicateReviews(s);
 }
 private static JSONObject validate(JSONObject s)throws Exception{Ledger.validate(s);for(String table:SyncCore.TABLES){Set<String> seen=new HashSet<>();for(JSONObject r:list(s.getJSONArray(table)))if(r.optString("id").isEmpty()||r.optString("id").length()>120||!seen.add(r.getString("id")))throw new IllegalArgumentException("Invalid or repeated cloud record ID");}return s;}
 private static JSONObject preserveInvalid(JSONObject merged,JSONObject remote)throws Exception{
  try{validate(merged);return merged;}catch(Exception ignored){}
  JSONObject result=SyncCore.snapshot(remote);result.put("sync",cp(meta(merged))).put("seen",new JSONArray(merged.getJSONArray("seen").toString()));Map<String,List<JSONObject>> groups=new LinkedHashMap<>();for(String table:SyncCore.TABLES)for(JSONObject row:list(merged.getJSONArray(table))){JSONObject old=find(remote.getJSONArray(table),row.getString("id"));if(eq(row,old))continue;String key=table+":"+row.getString("id");if(table.equals("entries")){String kind=row.optString("kind");if(Arrays.asList("lend","borrow","receive","repay").contains(kind))key="loan:"+norm(row.optString("person"));else if(!row.optString("billId").isEmpty()||!row.optString("cardId").isEmpty())key="bill:"+row.optString("billId",row.optString("cardId"));else if(kind.equals("transfer")||!row.optString("transferLinkedTo").isEmpty())key="transfer:"+row.optString("transferLinkedTo",row.getString("id"));}else if(table.equals("bills"))key="bill:"+row.getString("id");groups.computeIfAbsent(key,k->new ArrayList<>()).add(new JSONObject().put("table",table).put("row",cp(row)));}
  for(List<JSONObject> changes:groups.values()){JSONObject trial=SyncCore.snapshot(result);for(JSONObject c:changes)upsert(trial.getJSONArray(c.getString("table")),cp(c.getJSONObject("row")));try{validate(trial);for(JSONObject c:changes)upsert(result.getJSONArray(c.getString("table")),cp(c.getJSONObject("row")));}catch(Exception error){JSONArray kept=new JSONArray();String label="Linked records";for(JSONObject c:changes){kept.put(new JSONObject().put("table",c.getString("table")).put("row",cpv(find(result.getJSONArray(c.getString("table")),c.getJSONObject("row").getString("id")))));if(label.equals("Linked records")&&c.getString("table").equals("entries"))label=c.getJSONObject("row").optString("title");}JSONObject r=issue(result,"integrity",new JSONObject().put("changes",new JSONArray(changes)).put("kept",kept).put("reason",error.getMessage().toLowerCase(Locale.ROOT).matches(".*(loan|repay).*")?"Repayments exceed or do not match the recorded loan. Check the payments and original loan.":error.getMessage().toLowerCase(Locale.ROOT).contains("bill")?"Payments do not match the recorded bill. Check the bill and payment amounts.":"These linked changes need review before they can be counted.").put("label",label));for(JSONObject c:changes)if(c.getString("table").equals("entries")&&!c.getJSONObject("row").optBoolean("deleted")){JSONObject held=cp(c.getJSONObject("row"));held.put("id",find(remote.getJSONArray("entries"),held.getString("id"))==null?held.getString("id"):"held:"+hash(r.getString("id")+":"+held.getString("id"))).put("syncHold",true).put("syncCandidateFor",c.getJSONObject("row").getString("id"));upsert(result.getJSONArray("entries"),held);}}}
  validate(result);return result;
 }
 public static JSONObject reconcile(JSONObject baseInput,JSONObject localInput,JSONObject remoteInput)throws Exception{
  JSONObject base=SyncCore.snapshot(baseInput),local=SyncCore.snapshot(localInput),remote=SyncCore.snapshot(remoteInput);SyncCore.Result merge=SyncCore.merge(base,local,remote,"remote");JSONObject state=merge.state;
  for(JSONObject c:list(merge.conflicts))if(!c.optString("table").equals("seen")&&!Arrays.asList("createdBy","updatedBy","updatedAt","editVersion").contains(c.optString("field"))){List<Object> options=new ArrayList<>(Arrays.asList(c.opt("local"),c.opt("remote")));options.sort((a,b)->{try{return SyncCore.canonical(a).compareTo(SyncCore.canonical(b));}catch(Exception e){throw new IllegalStateException(e);}});issue(state,"edit",new JSONObject().put("table",c.getString("table")).put("entityId",c.getString("id")).put("field",c.getString("field")).put("base",cpv(c.opt("base"))).put("options",new JSONArray(options)).put("kept",cpv(c.opt("remote"))).put("label",c.optString("label")));}
  deduplicate(state,base,local,remote);JSONObject safe=preserveInvalid(state,remote);for(JSONObject r:list(meta(safe).getJSONArray("reviews")))if(r.optString("status").equals("open"))for(JSONObject d:list(meta(safe).getJSONArray("decisions")))if(d.optString("id").equals(r.optString("id"))&&d.optString("signature").equals(r.optString("signature"))&&!d.optBoolean("disputed"))r.put("status","resolved");for(String k:new String[]{"reviews","aliases","decisions"}){List<JSONObject> values=list(meta(safe).getJSONArray(k));values.sort(Comparator.comparing(x->x.optString("id")));meta(safe).put(k,new JSONArray(values));}return validate(SyncCore.snapshot(safe));
 }
 private static Object at(JSONObject state,JSONObject r)throws Exception{JSONObject row=r.optString("table").equals("settings")?state.getJSONObject("settings"):find(state.getJSONArray(r.getString("table")),r.getString("entityId"));String field=r.optString("field");if(field.equals("$record"))return row==null?JSONObject.NULL:row;if(field.equals("$accounting")){JSONObject out=new JSONObject();if(row!=null)for(String k:MONEY)if(row.has(k))out.put(k,cpv(row.get(k)));return out;}return row==null?JSONObject.NULL:cpv(row.opt(field));}
 private static void assign(JSONObject s,JSONObject r,Object value)throws Exception{String table=r.getString("table"),field=r.getString("field");JSONObject row=table.equals("settings")?s.getJSONObject("settings"):find(s.getJSONArray(table),r.getString("entityId"));if(field.equals("$record")){if(value instanceof JSONObject)upsert(s.getJSONArray(table),cp((JSONObject)value));return;}if(row==null)throw new IllegalArgumentException("Record changed. Open review again.");if(field.equals("$accounting")){for(String k:MONEY)row.remove(k);JSONObject v=(JSONObject)value;Iterator<String> keys=v.keys();while(keys.hasNext()){String k=keys.next();row.put(k,cpv(v.get(k)));}}else if(value==null||value==JSONObject.NULL)row.remove(field);else row.put(field,cpv(value));}
 public static String accountTarget(JSONObject sync,String id)throws Exception{
  if(sync.optJSONArray("aliases")==null)return id;
  return target(new JSONObject().put("sync",sync),"accounts",id);
 }
 public static JSONObject linkBankAccounts(JSONObject input,String sourceId,String destinationId)throws Exception{
  JSONObject state=SyncCore.snapshot(input);
  JSONArray accounts=state.getJSONArray("accounts");
  JSONObject source=find(accounts,sourceId),destination=find(accounts,destinationId);
  if(source==null||destination==null||source.optBoolean("deleted")||destination.optBoolean("deleted")
      ||!source.optString("type").equals("bank")||!destination.optString("type").equals("bank")
      ||sourceId.equals(destinationId)||sourceId.equals("bank:default")||destinationId.equals("bank:default")){
   throw new IllegalArgumentException("Choose two active entries for the same bank account.");
  }
  JSONObject keep=sourceId.compareTo(destinationId)<0?source:destination,drop=keep==source?destination:source;
  JSONObject original=cp(drop),keptBefore=cp(keep),retained=cp(destination);
  long sourceDate=source.optLong(source.has("snapshot")?"snapshotAt":"openingAt");
  long destinationDate=destination.optLong(destination.has("snapshot")?"snapshotAt":"openingAt");
  JSONObject balance=sourceDate>destinationDate?source:destination;
  for(String key:new String[]{"opening","openingAt","snapshot","snapshotAt"}){
   if(balance.has(key))retained.put(key,balance.get(key));else retained.remove(key);
  }
  String id=keep.getString("id");
  retained.put("id",id);
  upsert(accounts,retained);
  drop.put("deleted",true);
  JSONObject sync=meta(state);
  JSONArray moves=new JSONArray();
  for(String table:new String[]{"entries","bills","subscriptions"})for(JSONObject row:list(state.getJSONArray(table))){
   JSONArray fields=new JSONArray();
   if(drop.getString("id").equals(row.optString("accountId")))fields.put("accountId");
   if(table.equals("entries")&&drop.getString("id").equals(row.optString("toAccountId")))fields.put("toAccountId");
   if(fields.length()>0)moves.put(new JSONObject().put("table",table).put("id",row.getString("id")).put("fields",fields));
  }
  JSONObject priorLink=find(sync.getJSONArray("aliases"),drop.getString("id"));
  int linkVersion=priorLink==null?1:priorLink.optInt("linkVersion")+1;
  upsert(sync.getJSONArray("aliases"),new JSONObject().put("id",drop.getString("id")).put("table","accounts")
      .put("target",id).put("original",original).put("keptBefore",keptBefore).put("keptAfter",cp(retained)).put("bankLink",true).put("moves",moves).put("linkVersion",linkVersion));
  remap(state);
  for(JSONObject row:list(state.getJSONArray("entries")))if(row.optString("accountId").equals(id))row.put("account",retained.getString("name"));
  Set<String> linked=new HashSet<>(Arrays.asList(sourceId,destinationId));
  for(JSONObject review:list(sync.getJSONArray("reviews"))){
   JSONObject a=review.optJSONObject("a"),b=review.optJSONObject("b");
   if(review.optString("kind").equals("account")&&a!=null&&b!=null&&linked.contains(a.optString("id"))&&linked.contains(b.optString("id")))review.put("status","resolved");
  }
  return validate(state);
 }
 public static JSONObject resolve(JSONObject input,String id,String choice,JSONObject edited)throws Exception{
  JSONObject s=SyncCore.snapshot(input),r=find(meta(s).getJSONArray("reviews"),id);if(r==null||!r.optString("status").equals("open"))throw new IllegalArgumentException("This review changed. Refresh and try again.");String kind=r.getString("kind");
  if(choice.equals("dismiss")&&Arrays.asList("edit","metadata","repeat","account").contains(kind)){}else if(kind.equals("edit")||kind.equals("metadata")){if(!eq(at(s,r),r.opt("kept")))throw new IllegalArgumentException("This record changed after review opened. Sync and review the latest values.");if(!Arrays.asList("first","second").contains(choice))throw new IllegalArgumentException("Choose one of the displayed values");assign(s,r,r.getJSONArray("options").opt(choice.equals("first")?0:1));}
  else if(kind.equals("repeat")){JSONObject a=find(s.getJSONArray("entries"),r.getJSONObject("a").getString("id")),b=find(s.getJSONArray("entries"),r.getJSONObject("b").getString("id"));if(a==null||b==null||!eq(stripHold(a),stripHold(r.getJSONObject("a")))||!eq(stripHold(b),stripHold(r.getJSONObject("b"))))throw new IllegalArgumentException("These payments changed. Sync before reviewing them.");JSONObject held=a.optBoolean("syncHold")&&a.optBoolean("inboxImport")&&pristineSms(a)?a:b.optBoolean("syncHold")&&b.optBoolean("inboxImport")&&pristineSms(b)?b:null;if(choice.equals("same")){if(held!=null&&compatible(a,b))discardReplay(s,held,held==a?b:a);else if(!combine(s,a,b,new HashSet<>(),true))throw new IllegalArgumentException("Different payment accounts, amounts or directions. Review details first.");remap(s);}else if(choice.equals("separate")){if(held!=null)held.remove("syncHold");}else throw new IllegalArgumentException("Choose same payment or two payments");}
  else if(kind.equals("account")){JSONObject a=find(s.getJSONArray("accounts"),r.getJSONObject("a").getString("id")),b=find(s.getJSONArray("accounts"),r.getJSONObject("b").getString("id"));if(!eq(a,r.getJSONObject("a"))||!eq(b,r.getJSONObject("b")))throw new IllegalArgumentException("Account balances changed. Sync and reopen this review.");if(choice.equals("separate")){}else if(Arrays.asList("first","second").contains(choice)){JSONObject selected=cp(choice.equals("first")?a:b),keep=a.getString("id").compareTo(b.getString("id"))<0?a:b,drop=keep==a?b:a,before=cp(keep);for(String key:SyncCore.FIELDS[1].split(" "))if(!key.equals("id"))keep.remove(key);Iterator<String> fields=selected.keys();while(fields.hasNext()){String key=fields.next();if(!key.equals("id"))keep.put(key,cpv(selected.get(key)));}keep.put("deleted",false);upsert(meta(s).getJSONArray("aliases"),new JSONObject().put("id",drop.getString("id")).put("table","accounts").put("target",keep.getString("id")).put("original",cp(drop)).put("keptBefore",before).put("keptAfter",cp(keep)));drop.put("deleted",true);remap(s);}else throw new IllegalArgumentException("Choose which account balance to retain, or keep accounts separate");}
  else if(kind.equals("integrity")){if(choice.equals("apply")||choice.equals("edit")){JSONArray changes=r.getJSONArray("changes"),kept=r.getJSONArray("kept");for(int i=0;i<changes.length();i++){JSONObject c=changes.getJSONObject(i);JSONObject existing=find(s.getJSONArray(c.getString("table")),c.getJSONObject("row").getString("id"));if(existing!=null&&existing.optBoolean("syncHold"))existing=null;if(!eq(existing,kept.getJSONObject(i).opt("row")))throw new IllegalArgumentException("Related records changed. Sync and review again.");JSONObject row=cp(c.getJSONObject("row"));if(choice.equals("edit")&&edited!=null&&c.getString("table").equals("entries")){Iterator<String> keys=edited.keys();while(keys.hasNext()){String k=keys.next();if(!k.equals("id"))row.put(k,cpv(edited.get(k)));}}upsert(s.getJSONArray(c.getString("table")),row);}}else if(!choice.equals("keep"))throw new IllegalArgumentException("Choose recorded data or review the pending change");for(JSONObject e:list(s.getJSONArray("entries")))if(e.optBoolean("syncHold"))for(JSONObject c:list(r.getJSONArray("changes")))if(c.getJSONObject("row").getString("id").equals(e.optString("syncCandidateFor")))e.put("deleted",true);}
  else if(kind.equals("recovery")){JSONObject current=find(s.getJSONArray(r.getString("table")),r.getString("entityId"));if(choice.equals("restore")){if(current!=null&&!current.optBoolean("deleted"))throw new IllegalArgumentException("This record has already changed. Review its current details.");upsert(s.getJSONArray(r.getString("table")),cp(r.getJSONObject("row")));}else if(!choice.equals("keep"))throw new IllegalArgumentException("Choose restore record or keep deleted");}else throw new IllegalArgumentException("Unsupported review item. Update Paisa.");for(JSONObject pending:list(meta(s).getJSONArray("reviews")))if(pending.optString("kind").equals("integrity")&&pending.optString("status").equals("open")){boolean resolved=true;for(JSONObject change:list(pending.getJSONArray("changes"))){if(!change.optString("table").equals("entries")){resolved=false;break;}String key=change.getJSONObject("row").getString("id");JSONObject record=find(s.getJSONArray("entries"),key);if(record==null||(!Ledger.active(record)&&record.optString("duplicateOf").isEmpty()))resolved=false;for(JSONObject e:list(s.getJSONArray("entries")))if(e.optBoolean("syncHold")&&e.optString("syncCandidateFor").equals(key))resolved=false;}if(resolved){pending.put("status","resolved");upsert(meta(s).getJSONArray("decisions"),new JSONObject().put("id",pending.getString("id")).put("signature",pending.getString("signature")).put("choice","resolved-payment"));}}r.put("status","resolved");upsert(meta(s).getJSONArray("decisions"),new JSONObject().put("id",r.getString("id")).put("signature",r.getString("signature")).put("choice",choice).put("pair",r.has("a")&&r.has("b")?pair(r.getJSONObject("a").getString("id"),r.getJSONObject("b").getString("id")):""));validate(s);return s;
 }
 public static JSONObject recover(JSONObject input,JSONObject backup)throws Exception{JSONObject s=SyncCore.snapshot(input),old=SyncCore.snapshot(backup);for(String table:SyncCore.TABLES)for(JSONObject row:list(old.getJSONArray(table))){JSONObject existing=find(s.getJSONArray(table),row.getString("id"));if(existing==null)s.getJSONArray(table).put(cp(row));else if(existing.optBoolean("deleted")&&!row.optBoolean("deleted"))issue(s,"recovery",new JSONObject().put("table",table).put("entityId",row.getString("id")).put("row",cp(row)).put("label",row.optString("title",row.optString("name"))).put("reason","Explicitly restore this deleted record from backup"));}TreeMap<String,JSONObject> seen=new TreeMap<>();for(JSONObject src:new JSONObject[]{s,old})for(JSONObject r:list(src.getJSONArray("seen")))seen.put(r.getString("fingerprint"),r);s.put("seen",new JSONArray(seen.values()));return reconcile(input,s,input);}
 public static JSONArray open(JSONObject s)throws Exception{JSONArray out=new JSONArray();for(JSONObject r:list(rows(s.optJSONObject("sync")==null?new JSONObject():s.getJSONObject("sync"),"reviews")))if(r.optString("status").equals("open"))out.put(r);return out;}
 public static JSONObject incomingSnapshot(JSONObject raw)throws Exception{if(raw.optInt("version")!=3||raw.optJSONObject("sync")!=null&&raw.getJSONObject("sync").optInt("format")>2)throw new IllegalArgumentException("Update Paisa to continue syncing safely.");Set<String> top=new HashSet<>(Arrays.asList("version","sync","entries","accounts","bills","subscriptions","rules","seen","settings","createdAt"));Iterator<String> keys=raw.keys();while(keys.hasNext())if(!top.contains(keys.next()))throw new IllegalArgumentException("Unsupported cloud schema. Update Paisa before syncing.");for(int i=0;i<SyncCore.TABLES.length;i++){Set<String> fields=new HashSet<>(Arrays.asList(SyncCore.FIELDS[i].split(" ")));for(JSONObject row:list(rows(raw,SyncCore.TABLES[i]))){Iterator<String> names=row.keys();while(names.hasNext())if(!fields.contains(names.next()))throw new IllegalArgumentException("Unsupported shared payment fields. Update Paisa.");}}return validate(SyncCore.snapshot(raw));}
 private static void undoBankMoves(JSONObject state,JSONObject alias)throws Exception{
  String source=alias.getString("id"),target=alias.getString("target");
  for(JSONObject move:list(alias.getJSONArray("moves"))){
   JSONObject row=find(state.getJSONArray(move.getString("table")),move.getString("id"));
   JSONArray fields=move.getJSONArray("fields");
   for(int i=0;i<fields.length();i++){
    String field=fields.getString(i);
    if(row==null||!target.equals(row.optString(field)))throw new IllegalArgumentException("Payment accounts changed after linking. Review those entries first.");
    row.put(field,source);
   }
  }
  for(JSONObject row:list(state.getJSONArray("entries"))){
   if(row.optString("accountId").equals(source))row.put("account",alias.getJSONObject("original").getString("name"));
   if(row.optString("accountId").equals(target))row.put("account",alias.getJSONObject("keptBefore").getString("name"));
  }
 }
 public static JSONObject undoCombine(JSONObject input,String id)throws Exception{JSONObject s=SyncCore.snapshot(input),a=find(meta(s).getJSONArray("aliases"),id);if(a==null||a.optBoolean("reversed"))throw new IllegalArgumentException("No consolidation to undo");JSONArray table=s.getJSONArray(a.getString("table"));JSONObject kept=find(table,a.getString("target")),drop=find(table,id);if(!eq(kept,a.getJSONObject("keptAfter"))||drop==null||!drop.optBoolean("deleted"))throw new IllegalArgumentException("These records changed after combining. Review them instead of overwriting later edits.");if(a.optBoolean("bankLink"))undoBankMoves(s,a);
  upsert(table,cp(a.getJSONObject("keptBefore")));upsert(table,cp(a.getJSONObject("original")));a.put("reversed",true);if(a.optBoolean("bankLink"))a.put("linkVersion",a.optInt("linkVersion")+1);for(JSONObject r:list(s.getJSONArray("seen")))if(!a.getJSONObject("original").optString("fingerprint").isEmpty()&&r.optString("fingerprint").equals("SMS:"+a.getJSONObject("original").getString("fingerprint")))r.put("entryId",id);upsert(meta(s).getJSONArray("decisions"),new JSONObject().put("id","split:"+id).put("choice","separate").put("pair",pair(id,a.getString("target"))));validate(s);return s;}
}
