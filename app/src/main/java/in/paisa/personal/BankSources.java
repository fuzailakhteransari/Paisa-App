package in.paisa.personal;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Issuer names and exact SMS sender IDs. A recognized sender still needs a posted transaction. */
final class BankSources {
    static final String UNKNOWN = "Bank";
    private static final Map<String, String> SENDERS = new HashMap<>();
    private static final Map<String, String> NAMES = new HashMap<>();
    private static final Pattern NAME_PATTERN;
    private static final Pattern ID = Pattern.compile("[A-Z0-9-]{3,24}");
    private static final Pattern PREFIX = Pattern.compile("^[A-Z]{2}-");
    private static final Pattern SUFFIX = Pattern.compile("-[STPG]$");

    static {
        add("Airtel Payments Bank", "AIRBNK", "Airtel Payments Bank");
        add("Amazon Pay", "JUSPAY AMZPAY", "Amazon Pay|Apay Wallet");
        add("American Express", "AMEX AMEXIN", "American Express|Amex");
        add("AU Small Finance Bank", "AUBANK", "AU Small Finance Bank|AU Bank");
        add("Axis Bank", "AXISBK AXISBANK AXIS", "Axis Bank|Axis");
        add("Bandhan Bank", "BANDHAN BNDHAN", "Bandhan Bank");
        add("Bank of Baroda", "BOBSMS BOBTXN BOB", "Bank of Baroda");
        add("Bank of India", "BOIIND BOI", "Bank of India");
        add("Canara Bank", "CANBNK CANBANK CANARA", "Canara Bank|CanaraBank|Canara");
        add("Cashfree", "CSHFRE", "Cashfree");
        add("Central Bank of India", "CENTBK", "Central Bank of India|CBoI");
        add("City Union Bank", "CUBANK", "City Union Bank");
        add(UNKNOWN, "BANKALERT CRED", "");
        add("DBS Bank", "DBS DBSBNK", "DBS Bank|digibank by DBS|DBS");
        add("Department of Post", "DOPBNK", "Department of Post|India Post Savings");
        add("Dhanlaxmi Bank", "DHANBK", "Dhanlaxmi Bank|DhanlaxmiBank");
        add("Equitas Small Finance Bank", "EQUTAS", "Equitas Small Finance Bank|Equitas");
        add("Federal Bank", "FEDBNK", "Federal Bank");
        add("Greater Bank", "GREATERBNK", "Greater Bank");
        add("HDFC Bank", "HDFCBK HDFCBN HDFCBANK HDFC HDFC-BK", "HDFC Bank|HDFC");
        add("HDFC Mutual Fund", "HDFCMF HDFCMF-AC", "HDFC Mutual Fund");
        add("HSBC Bank", "HSBC HSBCIN", "HSBC Bank|HSBC");
        add("ICICI Bank", "ICICIB ICICIS ICICIBANK ICICI ICICIT", "ICICI Bank|ICICI");
        add("IDBI Bank", "IDBIBK", "IDBI Bank");
        add("IDFC First Bank", "IDFCFB IDFCBANK IDFC", "IDFC First Bank|IDFCFIRST Bank|IDFC");
        add("India Post Payments Bank", "IPBMSG", "India Post Payments Bank|IPPB");
        add("Indian Bank", "INDIANBK INDIANBANK", "Indian Bank");
        add("Indian Overseas Bank", "IOB IOBCHN", "Indian Overseas Bank|IOB");
        // INDBNK is ambiguous without a name in the alert. Keep its historical default.
        add("IndusInd Bank", "INDBNK INDUSIND INDUSINDBK INDUSINDBANK", "IndusInd Bank|IndusInd");
        add("Jammu and Kashmir Bank", "JKBANK JKB JKBANKL", "Jammu and Kashmir Bank|J&K Bank|JK Bank");
        add("Jana Small Finance Bank", "JANABK", "Jana Small Finance Bank|Jana SFB");
        add("Jio Payments Bank", "JIOPBS", "Jio Payments Bank");
        add("JioPay", "JIOPAY", "JioPay");
        add("Jupiter", "JTEDGE", "Jupiter|Edge CSB Bank");
        add("Karnataka Bank", "KBLBNK", "Karnataka Bank|KarnatakaBank");
        add("Kerala Bank", "KELBNK", "Kerala Bank");
        add("Kerala Gramin Bank", "KGBANK KERALAGR", "Kerala Gramin Bank");
        add("Kotak Bank", "KOTAKB KOTAKBANK KOTAK", "Kotak Mahindra Bank|Kotak Bank|Kotak");
        add("LazyPay", "LZYPAY LAZYPAY", "LazyPay");
        add("Navi Mutual Fund", "NAVAMC", "Navi Mutual Fund");
        add("NSDL Payments Bank", "NSDLPB", "NSDL Payments Bank|NSDLPB");
        add("OneCard", "ONECRD ONECARD", "OneCard");
        add("PhonePe Wallet", "PHONPE", "PhonePe Wallet");
        add("Pluxee", "PLUXEE", "Pluxee");
        add("PNB", "PNBSMS PNBBNK PNB PNBCRD", "Punjab National Bank|PNB");
        add("Punjab & Sind Bank", "PSBANK", "Punjab & Sind Bank|Punjab and Sind Bank");
        add("Saraswat Co-operative Bank", "SARBNK", "Saraswat Co-operative Bank|Saraswat Bank");
        add("SBI", "SBIBNK SBIINB SBIUPI SBIYNO SBI SBICRD ATMSBI", "State Bank of India|SBI Cards|SBI");
        add("Slice", "SLICE", "Slice");
        add("South Indian Bank", "SIBSMS", "South Indian Bank");
        add("Standard Chartered Bank", "SCBANK STANCHART STANDARDCHARTERED", "Standard Chartered Bank|Standard Chartered");
        add("Suryoday Small Finance Bank", "SSFBNK", "Suryoday Small Finance Bank|Suryoday SFB");
        add("SVC Co-operative Bank", "SVC SVCBNK", "SVC Co-operative Bank|SVC Bank");
        add("Tamilnad Mercantile Bank", "TMBANK", "Tamilnad Mercantile Bank");
        add("UCO Bank", "UCOBNK UCOBANK", "UCO Bank");
        add("Union Bank", "UNIONB UNIONBANK", "Union Bank of India|Union Bank");
        add("Utkarsh Small Finance Bank", "UTKSPR UTKARSH UTKSFB", "Utkarsh Small Finance Bank|Utkarsh Bank|Utkarsh SuperCard");
        add("Yes Bank", "YESBNK YESBANK", "Yes Bank|YesBank");
        // Prefer the specific name at the same starting position, e.g. HDFC Mutual Fund.
        String alternatives = NAMES.keySet().stream()
            .sorted(java.util.Comparator.comparingInt(String::length).reversed())
            .map(Pattern::quote).collect(java.util.stream.Collectors.joining("|"));
        NAME_PATTERN = Pattern.compile("(?<![a-z0-9_@.])(?:" + alternatives + ")(?![a-z0-9_@])", Pattern.CASE_INSENSITIVE);
    }

    private static void add(String name, String ids, String names) {
        for (String id : ids.split(" ")) SENDERS.put(id, name);
        if (!names.isEmpty()) for (String alias : names.split("\\|")) NAMES.put(alias.toUpperCase(Locale.ROOT), name);
    }

    static String senderId(String value) {
        if (value == null || value.length() > 24) return "";
        String upper = value.toUpperCase(Locale.ROOT);
        if (!ID.matcher(upper).matches()) return "";
        return SUFFIX.matcher(PREFIX.matcher(upper).replaceFirst("")).replaceFirst("");
    }

    static boolean recognized(String sender) {
        return SENDERS.containsKey(senderId(sender));
    }

    static String mentioned(String text) {
        Matcher name = NAME_PATTERN.matcher(text);
        return name.find() ? NAMES.get(name.group().toUpperCase(Locale.ROOT)) : UNKNOWN;
    }

    static String issuer(String sender, String body) {
        String id = senderId(sender);
        String senderBank = SENDERS.getOrDefault(id, UNKNOWN);
        if (senderBank.equals(UNKNOWN)) return mentioned(body);
        if (id.equals("INDBNK") && mentioned(body).equals("Indian Bank")) return "Indian Bank";
        return senderBank;
    }

    static boolean creditCardSender(String sender) {
        switch (senderId(sender)) {
            case "AMEX": case "AMEXIN": case "SBICRD": case "PNBCRD":
            case "ONECARD": case "ONECRD": case "JTEDGE": case "UTKSPR":
                return true;
            default:
                return false;
        }
    }
}
