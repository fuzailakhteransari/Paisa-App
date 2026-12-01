package in.paisa.personal;

import java.util.*;
import java.util.regex.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** Conservative, offline parser. Unsupported formats are left for manual entry. */
public final class SmsParser {
    public static final int REVISION=4;
    public static final class Parsed {
        public long amount;
        public String kind, title, account, category, reference, fingerprint, merchantKey, bank, accountId, cardAccountId="";
        public Long balance;
        public String transferTarget="", previousFingerprint="";
        public boolean cashWithdrawal;
        public boolean pending;
    }
    private static final String MONEY="(?:\\b(?:INR|Rs)\\s*[.:]?|₹)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)(?![0-9,.][0-9])";
    private static final String CONTEXT="\\b(?:bank|a/c|ac|acct|account|upi|card|imps|neft|rtgs|wallet|rupay)\\b";
    private static final String EVENT="credited|received|refunded|deposited|reversed|debited|deducted|spent|paid|sent|purchased|withdrawn";
    private static final String POSTED=EVENT+"|used|cr\\.?|dr\\.?|credit(?=\\s+(?:with|by|for|transaction))|debit(?=\\s+(?:with|by|for|transaction))";
    private static final String LINK="(?:\\s+(?:for|by|with|of|amount|txn|transaction|is|was|has|been|successfully)){0,5}\\s*[:=-]?\\s*";
    private static final Pattern MONEY_BEFORE_EVENT=Pattern.compile(MONEY+LINK+"\\b("+POSTED+")(?!\\w)",Pattern.CASE_INSENSITIVE);
    private static final Pattern MONEY_AFTER_EVENT=Pattern.compile("\\b("+POSTED+")(?!\\w)"+LINK+MONEY,Pattern.CASE_INSENSITIVE);
    private static final Pattern BALANCE_LABEL=Pattern.compile(
        "\\b(?:(?:avl|avbl|aval|avail|available|clear|clr|current|final|updated|remaining|closing)\\.?\\s*)?(?:bal(?:ance)?|lmt|limit)\\.?\\s*(?:is\\s*)?[:=-]?\\s*$",
        Pattern.CASE_INSENSITIVE);
    private static Matcher match(String p,String s) { return Pattern.compile(p,Pattern.CASE_INSENSITIVE).matcher(s); }
    private static String group(String p,String s,String fallback) { Matcher m=match(p,s); return m.find()?m.group(1).trim():fallback; }

    public static boolean supportedSender(String sender){return BankSources.recognized(sender);}
    static boolean financialContext(String text){
        return text!=null&&(match(CONTEXT,text).find()||!BankSources.mentioned(text).equals(BankSources.UNKNOWN));
    }

    private static final class Posting {
        final String event;
        final String amount;
        final int start;
        Posting(String event,String amount,int start){
            String action=event.toLowerCase(Locale.ROOT);
            switch (action) {
                case "credit": case "cr": case "cr.": this.event="credited";break;
                case "debit": case "dr": case "dr.": this.event="debited";break;
                case "used": this.event="spent";break;
                default: this.event=action;
            }
            this.amount=amount;
            this.start=start;
        }
    }

    private static Posting posting(String text, boolean card) {
        Posting best=null;
        Matcher after=MONEY_AFTER_EVENT.matcher(text);
        while(after.find()){
            if(after.group(1).equalsIgnoreCase("used")&&!card)continue;
            best=new Posting(after.group(1),after.group(2),after.start());
            break;
        }
        Matcher before=MONEY_BEFORE_EVENT.matcher(text);
        while(before.find()){
            if(best!=null&&before.start()>=best.start)break;
            if(before.group(2).equalsIgnoreCase("used")&&!card)continue;
            if(BALANCE_LABEL.matcher(text.substring(Math.max(0,before.start()-36),before.start())).find())continue;
            best=new Posting(before.group(2),before.group(1),before.start());
            break;
        }
        return best;
    }
    private static Matcher cardHeader(String text){return match("^txn\\s*[:.-]?\\s*"+MONEY
        +"\\s+on\\s+hdfc\\s+bank\\s+(?:(?:credit|debit)\\s+)?card\\s*(?:[x*]+\\s*)?(\\d{4})(?!\\d)"
        +"\\s+at\\s+(\\S{1,120})\\s+by\\s+upi\\s+(\\d{10,16})(?!\\d)"
        +"\\s+on\\s+\\d{2}-\\d{2}(?:-\\d{2,4})?\\b",text);}
    private static long transactionAmount(String text){
        Matcher m=match("(?:debited|credited|spent|paid|sent|received|refunded|deposited|deducted|transaction|payment)(?:\\s+(?:by|with|for|of|amount|is|:))*\\s*"+MONEY,text);
        if(m.find())return paise(m.group(1));
        m=match(MONEY,text);
        while(m.find()){
            String prefix=text.substring(Math.max(0,m.start()-48),m.start());
            if(!BALANCE_LABEL.matcher(prefix).find()&&!match("\\b(?:total\\s+(?:amount\\s+)?due|minimum\\s+(?:amount\\s+)?due)\\s*(?:is\\s*)?[:=-]?\\s*$",prefix).find())
                return paise(m.group(1));
        }
        return 0;
    }
    private static long paise(String amount){
        try{return new BigDecimal(amount.replace(",","")).movePointRight(2).longValueExact();}
        catch(NumberFormatException|ArithmeticException ignored){return 0;}
    }
    private static String last4(String text){
        String value=group("(?:\\ba/c|\\bac\\b|\\bacct|\\baccount|\\bcard|\\bDC\\b|\\bCC\\b)(?:\\s*(?:no\\.?|number|ending|in|with|[:.\\-]))*\\s*[xX*•]*(\\d{4,20})(?!\\d)",text,"");
        return value.length()>4?value.substring(value.length()-4):value;
    }
    private static String reference(String text){
        String ref=group("(?:UPI\\s+(?:ref(?:erence)?(?:\\s*(?:no\\.?|id|number))?|txn(?:\\s*id)?)|UTR|IMPS\\s*ref|NEFT\\s*ref|ref(?:erence)?(?:\\s*(?:no\\.?|id|number))?)\\s*[:#.-]?\\s*([A-Z0-9]{8,32})",text,"");
        if(ref.isEmpty())ref=group("\\bUPI\\s*[:#.-]?\\s*(\\d{10,16})(?!\\d)",text,"");
        if(ref.isEmpty())ref=group("\\b(?:RRN|(?:transaction|txn)\\s*id|ref(?:erence)?\\s*no\\.?\\s*/\\s*X?UTR/)\\s*[:#./-]?\\s*([A-Z0-9]{8,32})\\b",text,"");
        if(ref.isEmpty())ref=group("\\b(?:UPI/(?:DR|CR)/|IMPS/[A-Z]{2,12}/|UPI\\s+TXN\\s*:\\s*/)([A-Z]?\\d{10,16})(?!\\d)",text,"");
        return ref;
    }
    /** The old parser is only an identity adapter; none of its classifications are trusted. */
    public static String previousFingerprint(String sender,String body,long timestamp){
        PreviousSmsParser.Parsed old=PreviousSmsParser.parse(sender,body,timestamp);
        return old==null?"":old.fingerprint;
    }
    public static Parsed parse(String sender,String body,long timestamp){
        if(body==null||!supportedSender(sender))return null;
        String identityText=body.substring(0,Math.min(body.length(),20000)).replaceAll("\\s+"," ").trim();
        String text=identityText.replaceAll("[\\p{Z}\\t]+"," ").replaceAll("[\\u200b\\u200e\\ufeff]","").trim();
        String lower=text.toLowerCase(Locale.ROOT);
        if(match("\\b(?:otp|one.time.password|verification.code|failed|declined|unsuccessful|pending|scheduled|will be|to be debited|can be credited|may be credited|would be credited)\\b",lower).find())return null;
        if(match("loyalty|bonus\\s*points|top.up balance|we have received.*loan|payment request|collect request|refund initiated",lower).find())return null;
        if(match("\\b(?:not (?:yet )?(?:debited|credited|paid|processed)|would be debited|may be debited|payment link)\\b",lower).find())return null;
        if(match("\\b(?:USD|EUR|GBP|AED|PKR|NPR|BDT|SGD|JPY|CAD|AUD)\\s*[.:]?\\s*[0-9]",text).find())return null;
        if(BankSources.senderId(sender).equals("JUSPAY")&&!match("\\b(?:apay|amazon pay) wallet\\b",text).find())return null;
        boolean mandateDebit=match("^upi\\s+mandate:\\s*sent\\s*"+MONEY+".*\\bfrom\\s+hdfc\\s+bank\\s+a/c\\b.*\\bref\\s+\\d{10,16}",text).find();
        boolean autoPay=match("^autopay\\s*\\(e-mandate\\)\\s*success!.*\\btxn\\s*amt\\s*:\\s*"+MONEY+".*\\bvia\\s*:\\s*hdfc\\s+bank\\s+(?:dc|cc)\\s+\\d{4}",text).find();
        if(lower.contains("mandate")&&!mandateDebit&&!autoPay)return null;
        Matcher hdfc=cardHeader(text);boolean header=hdfc.find();String headerLast=header?hdfc.group(2):"";
        boolean headerCredit=header&&(lower.contains("credit card")||match("\\bblock\\s+cc\\s+"+headerLast+"(?!\\d)",text).find());
        boolean headerDebit=header&&(lower.contains("debit card")||match("\\bblock\\s+dc\\s+"+headerLast+"(?!\\d)",text).find());
        boolean cardSpend=header&&(headerCredit||headerDebit);
        boolean lite=match("^upi\\s+lite\\s+top-up\\s+amounting\\s+to\\s*"+MONEY+".*has been successful",text).find();
        boolean card=match("\\b(?:credit\\s*card|blkcc|block\\s+cc)\\b",text).find()
            ||headerCredit||autoPay&&match("\\bvia\\s*:\\s*hdfc\\s+bank\\s+cc\\b",lower).find()
            ||BankSources.creditCardSender(sender)&&match("\\b(?:card|ending)\\b",text).find();
        boolean cardContext=card||match("\\bcard\\b",text).find();
        String eventText=text.replaceAll("[a-zA-Z0-9.*_+\\-]+@[a-zA-Z0-9.\\-]+","<vpa>");
        Matcher verb=match("\\b("+EVENT+")\\b",eventText);
        boolean hasVerb=verb.find();
        String event=hasVerb?verb.group(1).toLowerCase(Locale.ROOT):"";
        Posting posted=posting(eventText,cardContext);
        if(posted==null&&cardContext){
            Matcher completed=match("\\b(?:txn|transaction)\\s+(?:of|for)\\s*"+MONEY
                +"\\s+(?:was |has been )?(?:made|completed|successful)\\b",eventText);
            if(completed.find())posted=new Posting("spent",completed.group(1),completed.start());
        }
        String bank=BankSources.issuer(sender,text);
        if(posted==null&&bank.equals("Kerala Bank")){
            Matcher local=match("\\ba/c\\b.{0,40}?\\b(?:credited|debited)\\s+with\\s+([0-9][0-9,]*\\.[0-9]{2})(?=\\s+on\\b)",eventText);
            if(local.find())posted=new Posting(event,local.group(1),local.start());
        }
        // A labeled amount and direction are common in bank email tables.
        if(posted==null){
            Matcher direction=match("\\b(?:transaction|txn)\\s+type\\s*[:=-]?\\s*(debit(?:ed)?|credit(?:ed)?)\\b",eventText);
            Matcher amount=match("\\b(?:transaction|txn)\\s+(?:amount|amt)\\s*[:=-]?\\s*"+MONEY,eventText);
            if(direction.find()&&amount.find())posted=new Posting(direction.group(1),amount.group(1),direction.start());
        }
        if(posted!=null&&(!hasVerb||posted.event.equals(event)||posted.start<verb.start()))event=posted.event;
        else if(posted!=null)posted=null;
        boolean credit=Arrays.asList("credited","received","refunded","deposited","reversed").contains(event);
        boolean debit=Arrays.asList("debited","deducted","spent","paid","sent","purchased","withdrawn").contains(event)||cardSpend||mandateDebit||autoPay||lite||lower.startsWith("money transfer:");
        boolean cardPay=match("payment (?:of .* )?received.*(?:card)|(?:card).*payment (?:of .* )?received|paid.*credit card bill|payment towards.*card",lower).find()
            ||match("(?:hdfc bank cardmember|credit card).*payment of.*was credited to (?:your )?card",lower).find()
            ||credit&&match("\\bpayment\\s+of\\s*"+MONEY+"\\s+(?:has been |was )?(?:successfully )?credited\\s+towards\\s+(?:your\\s+)?[^.;]{0,45}\\bcredit\\s*card\\b",text).find();
        cardPay=cardPay||debit&&match("towards\\s+(?:your\\s+)?(?:[a-z]+\\s+){0,2}credit\\s*card|to\\s+(?:your\\s+)?(?:(?:hdfc|icici|sbi|axis|kotak)\\s+)?credit\\s*card(?:\\s+bill)?",lower).find();
        if(BankSources.senderId(sender).equals("CRED")&&!cardPay)return null;
        if(!credit&&!debit&&!cardPay)return null;
        boolean billPaid=bank.equals("JioPay")&&match("\\bbill payment\\b.{1,125}\\bsuccessful\\b",text).find();
        if(!match(CONTEXT,lower).find()&&!billPaid)return null;
        long n=posted==null?transactionAmount(text):paise(posted.amount);
        if(n<=0||n>100_000_000_000L)return null;
        Parsed p=new Parsed();p.amount=n;
        boolean refund=event.equals("refunded")||event.equals("reversed");
        p.kind=cardPay?"card_payment":credit?(refund?"refund":"income"):"expense";
        String suffix=cardSpend?headerLast:last4(text);
        if(suffix.isEmpty()&&card)suffix=group("\\b(?:blockpcc|block cc|blkcc)\\s+(\\d{4})(?!\\d)",text,"");
        p.bank=bank;
        String bankKey=p.bank.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+","-");
        boolean debitCard=!card&&(autoPay||match("\\b(?:debit card|block dc)\\b",lower).find());
        p.accountId=(card&&!cardPay?"credit:":"bank:")+bankKey+":"+(suffix.isEmpty()?"unknown":suffix);
        p.account=(card&&!cardPay?"Credit card · ":"")+p.bank+(debitCard?" debit card":"")+(suffix.isEmpty()?"":" · "+suffix);
        if(cardPay&&credit&&!debit){p.cardAccountId="credit:"+bankKey+":"+(suffix.isEmpty()?"unknown":suffix);p.accountId="bank:default";p.account="Bank";p.bank="Bank";}
        String available=group("(?:av[al]*\\.?\\s*bal(?:ance)?\\.?|available\\s*balance|\\bbal(?:ance)?)\\s*[:=-]?\\s*(?:(?:INR\\.?|Rs\\.?)\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)",text,"");
        if(available.isEmpty())available=group("\\b(?:avlb|(?:(?:avl|aval|avbl|available|clear|clr|current|final|updated|remaining)\\.?\\s*)?bal(?:ance)?\\.?)\\s*(?:is\\b\\s*)?[:=]?\\s*(?:(?:INR|Rs)[.:]?\\s*)?(-?[0-9][0-9,]*(?:\\.[0-9]+)?)",text,"");
        if(!available.isEmpty()&&!card&&!cardPay)try{p.balance=new BigDecimal(available.replace(",","")).movePointRight(2).longValueExact();}catch(Exception ignored){}
        p.cashWithdrawal=debit&&!credit&&event.equals("withdrawn");
        if(p.cashWithdrawal){p.kind="transfer";p.transferTarget="cash";}
        if(lite){p.kind="transfer";p.transferTarget="wallet:upi-lite";}
        String payee=cardSpend?hdfc.group(3):"";
        String title=cardSpend?(payee.contains("*")?"UPI payment · "+payee:payee):cardPay?"Card bill payment":autoPay?group("^autopay.*?success!\\s*for\\s+(.+?)\\s+txn\\s+amt",text,"AutoPay payment")
            :group(credit?"\\bfrom\\s+([a-zA-Z0-9][a-zA-Z0-9 .@&'_-]{1,80})":"(?:\\bat\\s+|\\bto\\s+)([a-zA-Z0-9][a-zA-Z0-9 .@&'_-]{1,80})",text,credit?"Money received":"Payment");
        p.title=title.split("(?i)\\s+(?:on|via|using|ref|upi|avl|available|for|a/c|acct|account|bank|txn|transaction|bal)\\b")[0].trim();
        if(p.title.isEmpty())p.title="Payment";
        if(p.cashWithdrawal)p.title="ATM withdrawal";
        if(lite)p.title="UPI Lite top-up";
        p.merchantKey=cardSpend&&payee.contains("*")?"":merchantKey(text,p.kind,p.title);
        if(p.title.matches("(?i)^(?:a/c|ac|acct|account)\\b.*"))p.title="Recipient account";
        p.reference=cardSpend?hdfc.group(4):reference(text);
        if(p.reference.isEmpty()&&bank.equals("Department of Post"))p.reference=group("\\[(S\\d{7,20})\\]",text,"");
        p.category="Unsorted";
        if(p.kind.equals("expense")){
            if(match("\\b(swiggy|zomato|restaurant|cafe|dominos|mcdonalds)\\b",lower).find())p.category="Food";
            else if(match("\\b(uber|ola|rapido|irctc|metro)\\b",lower).find())p.category="Travel";
            else if(match("\\b(blinkit|zepto|bigbasket|dmart)\\b",lower).find())p.category="Groceries";
            else if(match("\\b(netflix|spotify|hotstar|youtube)\\b",lower).find())p.category="Subscriptions";
        }else if(p.kind.equals("card_payment"))p.category="Card bill";
        else if(p.kind.equals("transfer"))p.category="Transfer";
        p.pending=p.category.equals("Unsorted")||cardPay;
        p.fingerprint=p.reference.isEmpty()?originalMessageFingerprint(sender,identityText,timestamp):hash(p.reference+"|"+p.kind+"|"+n+"|"+suffix);
        p.previousFingerprint=previousFingerprint(sender,body,timestamp);
        return p;
    }
    static String unreferencedFingerprint(String sender,String body,long timestamp){
        String identityText=body.substring(0,Math.min(body.length(),20000)).replaceAll("\\s+"," ").trim();
        return originalMessageFingerprint(sender,identityText,timestamp);
    }
    private static String originalMessageFingerprint(String sender,String identity,long timestamp){
        return hash(sender+"|"+identity+"|"+timestamp);
    }
    public static String nameKey(String title) {
        if(title==null)return "";
        String name=title.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+"," ");
        if(name.length()<2||name.matches("(?:payment|upi(?: payment)?|money received|card bill payment|recipient account|bank|account|vpa|your.*|a/c.*|acct.*|account .*)"))return "";
        return "name:"+name;
    }
    private static String merchantKey(String text,String kind,String title) {
        if(!kind.equals("expense"))return "";
        String upi=group("(?:\\bto|\\bat|\\bpayee\\s+vpa|\\bbeneficiary\\s+vpa)\\s*[:=-]?\\s*([a-zA-Z0-9][a-zA-Z0-9._-]{1,80}@[a-zA-Z][a-zA-Z0-9.-]{1,40})",text,"");
        if(!upi.isEmpty())return "upi:"+hash(upi.toLowerCase(Locale.ROOT).replaceAll("[.,;:]+$",""));
        String recipient=group("(?:\\bto|\\bbeneficiary)\\s+(?:a/c|acct|account)(?:\\s*(?:no\\.?|number))?\\s*[:.-]?\\s*(\\d{8,20})(?!\\d)",text,"");
        if(!recipient.isEmpty())return "acct:"+hash(recipient);
        return nameKey(title);
    }
    private static String hash(String s) {
        try { byte[] bytes=MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); StringBuilder b=new StringBuilder(); for(byte x:bytes)b.append(String.format("%02x",x));return b.toString(); }
        catch(Exception e){throw new IllegalStateException(e);}
    }
}
