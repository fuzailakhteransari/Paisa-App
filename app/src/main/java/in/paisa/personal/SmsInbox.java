package in.paisa.personal;

import android.content.Context;
import android.database.Cursor;
import android.provider.Telephony;

/** Reads the Android SMS inbox on a worker thread and reuses normal capture and deduplication. */
final class SmsInbox {
    static int scan(Context context, String workspace, long since, int limit) {
        String[] columns = {"address", "body", "date", "date_sent"};
        try (Cursor inbox = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                columns, "date>=?", new String[]{Long.toString(since)}, "date DESC")) {
            if (inbox == null) throw new IllegalStateException("SMS inbox is unavailable");
            int changed = 0;
            for (int read = 0; read < limit && inbox.moveToNext(); read++) {
                String sender = inbox.getString(0);
                if (!SmsParser.supportedSender(sender)) continue;
                long received = inbox.getLong(2), sent = inbox.getLong(3);
                if (Capture.importSms(context, workspace, sender, inbox.getString(1),
                        sent > 0 ? sent : received, received)) changed++;
            }
            return changed;
        }
    }
}
