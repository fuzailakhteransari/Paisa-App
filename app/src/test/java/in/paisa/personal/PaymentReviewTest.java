package in.paisa.personal;

import android.Manifest;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33)
public class PaymentReviewTest {
    private static final String SENDER = "VM-HDFCBK-S";
    private Application app;
    private long date;

    @Before public void allowNotifications() {
        app = RuntimeEnvironment.getApplication();
        date = System.currentTimeMillis();
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
    }

    @Test public void rememberedPayeeStillPromptsForEachNewPayment() throws Exception {
        String first = outgoing("Example Store", "100000000061");
        String second = outgoing("Example Store", "100000000062");
        String key = SmsParser.parse(SENDER, first, date).merchantKey;
        try (Store store = new Store(app)) {
            store.remember(key, "Other", true);
        }
        assertTrue(SmsReceiver.ingest(app, SENDER, first, date, true));
        assertTrue(SmsReceiver.ingest(app, SENDER, second, date + 1000, true));
        assertFalse(SmsReceiver.ingest(app, SENDER, first, date, true));
        assertPending("100000000061");
        assertPending("100000000062");
        try (Store store = new Store(app)) {
            assertEquals("Other", store.learned(key));
        }
        assertEquals(2, notifications().getActiveNotifications().length);
        for (android.service.notification.StatusBarNotification posted : notifications().getActiveNotifications()) {
            assertEquals("What was it for? Tap to review.",
                posted.getNotification().extras.getCharSequence(Notification.EXTRA_TEXT).toString());
        }
    }

    @Test public void familiarMerchantAndIncomingPaymentBothNeedReview() throws Exception {
        assertTrue(SmsReceiver.ingest(app, SENDER, outgoing("Example Cafe", "100000000063"), date, true));
        assertTrue(SmsReceiver.ingest(app, SENDER,
            "INR 15.42 credited to A/c XX4242 from Example Person. UPI Ref 100000000064.", date + 1000, true));
        assertPending("100000000063");
        assertPending("100000000064");
        assertEquals(2, notifications().getActiveNotifications().length);
    }

    @Test public void historicalImportWaitsForReviewSilently() throws Exception {
        assertTrue(Capture.importSms(app, "local", SENDER,
            outgoing("Example Cafe", "100000000065"), date, date));
        assertPending("100000000065");
        assertEquals(0, notifications().getActiveNotifications().length);
    }

    private void assertPending(String reference) throws Exception {
        try (Store store = new Store(app)) {
            org.json.JSONArray entries = store.entries();
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.getJSONObject(i);
                if (!entry.optString("reference").equals(reference)) continue;
                assertEquals("Unsorted", entry.getString("category"));
                assertEquals("", entry.getString("note"));
                assertTrue(entry.getBoolean("pending"));
                return;
            }
        }
        fail("Expected captured payment");
    }

    private NotificationManager notifications() {
        return app.getSystemService(NotificationManager.class);
    }

    private static String outgoing(String merchant, String reference) {
        return "INR 20.50 debited from A/c XX4242 to " + merchant + ". UPI Ref " + reference + ".";
    }
}
