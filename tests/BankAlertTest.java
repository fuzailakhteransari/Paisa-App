package in.paisa.personal;

import org.json.JSONObject;

/** Original fixtures with fictional transactions and account details. */
public final class BankAlertTest {
    private static final long DATE = 1764504000000L;
    private static int checks;

    private static void check(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
        checks++;
    }

    private static SmsParser.Parsed expect(String sender, String body, String kind, long amount) {
        SmsParser.Parsed parsed = SmsParser.parse(sender, body, DATE);
        check(parsed != null && parsed.kind.equals(kind) && parsed.amount == amount, sender + " posted " + kind);
        return parsed;
    }

    private static void senderCoverage() {
        String[][] issuers = {
            {"AIRBNK","Airtel Payments Bank"}, {"AMEX","American Express"}, {"AUBANK","AU Small Finance Bank"},
            {"AXISBK","Axis Bank"}, {"BANDHAN","Bandhan Bank"}, {"BOBSMS","Bank of Baroda"},
            {"BOIIND","Bank of India"}, {"CANBNK","Canara Bank"}, {"CSHFRE","Cashfree"},
            {"CENTBK","Central Bank of India"}, {"CUBANK","City Union Bank"}, {"DBS","DBS Bank"},
            {"DOPBNK","Department of Post"}, {"DHANBK","Dhanlaxmi Bank"}, {"EQUTAS","Equitas Small Finance Bank"},
            {"FEDBNK","Federal Bank"}, {"GREATERBNK","Greater Bank"}, {"HDFC-BK","HDFC Bank"},
            {"HDFCMF","HDFC Mutual Fund"}, {"HSBC","HSBC Bank"}, {"ICICIT","ICICI Bank"}, {"IDBIBK","IDBI Bank"},
            {"IDFCFB","IDFC First Bank"}, {"IPBMSG","India Post Payments Bank"}, {"INDIANBK","Indian Bank"},
            {"IOBCHN","Indian Overseas Bank"}, {"INDUSIND","IndusInd Bank"}, {"JKBANK","Jammu and Kashmir Bank"},
            {"JANABK","Jana Small Finance Bank"}, {"JIOPBS","Jio Payments Bank"}, {"JTEDGE","Jupiter"},
            {"KBLBNK","Karnataka Bank"}, {"KELBNK","Kerala Bank"}, {"KGBANK","Kerala Gramin Bank"},
            {"KOTAKB","Kotak Bank"}, {"LZYPAY","LazyPay"}, {"NAVAMC","Navi Mutual Fund"},
            {"NSDLPB","NSDL Payments Bank"}, {"ONECRD","OneCard"}, {"PHONPE","PhonePe Wallet"},
            {"PLUXEE","Pluxee"}, {"PSBANK","Punjab & Sind Bank"}, {"PNBSMS","PNB"},
            {"SARBNK","Saraswat Co-operative Bank"}, {"SBICRD","SBI"}, {"SCBANK","Standard Chartered Bank"},
            {"SIBSMS","South Indian Bank"}, {"SLICE","Slice"}, {"SSFBNK","Suryoday Small Finance Bank"},
            {"SVC","SVC Co-operative Bank"}, {"TMBANK","Tamilnad Mercantile Bank"}, {"UCOBNK","UCO Bank"},
            {"UNIONB","Union Bank"}, {"UTKSFB","Utkarsh Small Finance Bank"}, {"YESBNK","Yes Bank"},
        };
        for (String[] issuer : issuers) {
            SmsParser.Parsed parsed = expect("VM-" + issuer[0] + "-S",
                "INR 32.41 debited from A/c XX4242. UPI reference 100000000019.", "expense", 3241);
            check(parsed.bank.equals(issuer[1]), issuer[0] + " issuer");
        }
        check(expect("AB-JUSPAY-S", "INR 72.60 debited from your Amazon Pay Wallet for Fictional Store.", "expense", 7260)
            .bank.equals("Amazon Pay"), "Amazon Pay wallet sender with wallet context");
        expect("JIOPAY", "Bill payment for water successful. Rs 173.50 paid. Transaction ID: BILL00004242.", "expense", 17350);
        check(expect("AD-CRED-S", "Payment of INR 380.25 was credited towards your PNB Credit Card ending 4242.",
            "card_payment", 38025).cardAccountId.equals("credit:pnb:4242"), "CRED receipt links to the card issuer");
    }

    private static void alertFormats() {
        SmsParser.Parsed p = expect("VM-CANBNK-T",
            "Available balance INR 6,243.15. A/c **4242: Dr. INR 27.95 by UPI. RRN: 100000000011.", "expense", 2795);
        check(p.accountId.equals("bank:canara-bank:4242") && p.reference.equals("100000000011") && p.balance == 624315L,
            "Funds, account, RRN and optional balance are distinct");
        expect("BOBSMS", "Rs:88.20 Cr. to account **4242 via IMPS. Available balance INR 441.22.", "income", 8820);
        expect("CENTBK", "NEFT: credited by Rs 8.120 to account XX4242. Your account balance is Rs. 943.11.", "income", 812);
        expect("KELBNK", "Your A/c ••4242 was debited with 132.17 on 18-Nov-2025. Balance is -57.30.", "expense", 13217);
        p = expect("JM-HDFC-BK-S", "A transaction of INR 168.32 was made using the HDFC Bank Pixel Credit Card. "
            + "Fictional Shop. UPI 100000000012. SMS BLOCKPCC 4242 for fraud reporting.", "expense", 16832);
        check(p.accountId.equals("credit:hdfc-bank:4242"), "Pixel payment enters the credit card account");
        p = expect("AX-YESBNK-S", "INR 74.29 spent on YES Bank Card X4242 at Fictional Shop. Avl Lmt: Rs 7140.00. "
            + "If you do not recognize this, SMS BLKCC 4242.", "expense", 7429);
        check(p.balance == null && p.accountId.startsWith("credit:"), "Credit limit is not a bank balance");
        p = expect("AX-INDBNK-T", "INR 25.63 sent from A/c XX4242 to Fictional Store. Indian Bank.", "expense", 2563);
        check(p.accountId.equals("bank:indian-bank:4242"), "Issuer disambiguates a shared sender");
        p = expect("VM-IDFCFB-S", "Acct XX4242: INR 32.60 debited; merchant credited. RRN 100000000014.", "expense", 3260);
        String original=SmsParser.unreferencedFingerprint("VM-IDFCFB-S",
            "Acct XX4242: INR 32.60 debited; merchant credited. RRN 100000000014.", DATE);
        String row=CapturePolicy.existingId("SMS:", "VM-IDFCFB-S",
            "Acct XX4242: INR 32.60 debited; merchant credited. RRN 100000000014.", DATE, DATE, p,
            key -> key.equals("SMS:" + original) ? "existing" : null);
        check(row.equals("existing"), "New RRN parser reuses an older text-only capture");
    }

    private static void emailFormats() throws Exception {
        String email = EmailText.decode("<div>Federal Bank</div><table>"
            + "<tr><td>Transaction type</td><td>Debit</td></tr>"
            + "<tr><td>Transaction amount</td><td>&#x20B9;&nbsp;133.26</td></tr>"
            + "<tr><td>Account</td><td>XX4242</td></tr>"
            + "<tr><td>RRN:</td><td>100000000015</td></tr>"
            + "<tr><td>Available balance</td><td>INR 759.57</td></tr></table>");
        SmsParser.Parsed p = EmailText.transaction(email, DATE);
        check(p != null && p.kind.equals("expense") && p.amount == 13326 && p.bank.equals("Federal Bank"), "HTML email table");
        SmsParser.Parsed sms = expect("VM-FEDBNK-T",
            "Rs 133.26 debited from A/c XX4242. UPI reference no. 100000000015.", "expense", 13326);
        JSONObject existing = new JSONObject().put("amount", sms.amount).put("reference", sms.reference)
            .put("kind", sms.kind).put("bank", sms.bank).put("accountId", sms.accountId);
        check(CaptureMatcher.sameReference(p, existing), "Gmail and SMS of one payment dedupe");
        String notice = "Standard Chartered Bank credit card ending 4242. Total amount due INR 311.31. Due on 22-12-2025.";
        check(EmailText.transaction(notice, DATE) == null &&
            NoticeParser.bill(notice, "BANKALERT", DATE).getString("accountId").equals("credit:standard-chartered-bank:4242"),
            "Email statement stays a bill reminder");
        check(EmailText.transaction("Newsletter: you received points worth INR 401.17", DATE) == null, "Unrelated email skipped");
    }

    private static void nonTransactions() {
        for(String body : new String[]{
            "OTP for INR 113.22 debit card payment.",
            "INR 17.85 debited from bank A/c XX4242. Transaction failed.",
            "Rs 20.40 may be debited from A/c XX4242 at a later date.",
            "INR 34.90 not paid from A/c XX4242.",
            "Available balance Rs 314.29. To check how much you spent, open the bank app.",
            "Bank A/c XX4242 current balance INR 14.21.",
            "Credit card payment link for INR 94.17.",
            "Card used for USD 74.68. Available limit INR 38001.21.",
            "Account XX4242 debited Rs 1.234.",
            "Bank received a collect request for INR 47.43.",
        }) check(SmsParser.parse("VM-FEDBNK-S", body, DATE) == null, "Non-transaction: " + body);
        check(SmsParser.parse("VM-NOTFEDBNK-S", "INR 18.75 debited from account XX4242.", DATE) == null,
            "Sender substring is not accepted");
        check(SmsParser.parse("JUSPAY", "INR 56.43 paid by card.", DATE) == null, "Unrelated payment gateway message skipped");
    }

    public static void main(String[] args) throws Exception {
        senderCoverage();
        alertFormats();
        emailFormats();
        nonTransactions();
        System.out.println(checks + " bank sender, SMS and email parsing checks passed");
    }
}
