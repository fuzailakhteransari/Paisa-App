package in.paisa.personal;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=28)
public class BudgetWarningTest {
    private static final String PREFIX = "paisa:budget:v1:note-or-tag-text-selector:";

    private JSONObject entry(String id, long amount, long date, String category, String note) throws Exception {
        return new JSONObject().put("id", id).put("amount", amount).put("kind", "expense")
            .put("date", date).put("title", "Sample purchase").put("category", category).put("note", note)
            .put("account", "Bank").put("accountId", "bank:default").put("source", "Manual");
    }

    @Test public void matchesOnlyActiveExpensesAndRefundsInTheCycle() throws Exception {
        long now = 1795000000000L;
        long[] cycle = Ledger.cycle(now, 10);
        JSONObject limits = new JSONObject().put("Food", 10000)
            .put(PREFIX + "weekend trip", 10000).put(PREFIX + "#fuel", 10000);
        JSONObject settings = new JSONObject().put("monthBudget", 20000).put("categoryBudgets", limits);
        JSONArray entries = new JSONArray()
            .put(entry("food", 9000, cycle[0], "Food", "Weekend TRIP"))
            .put(entry("fuel", 9100, cycle[1] - 1, "Travel", "Sample refill #Petrol"))
            .put(entry("refund", 100, now, "Travel", "#fuel").put("kind", "refund"))
            .put(entry("other-note", 10000, now, "Other", "Weekend trips").put("kind", "income"))
            .put(entry("older", 10000, cycle[0] - 1, "Other", "Weekend trip #fuel"))
            .put(entry("later", 10000, cycle[1], "Other", "Weekend trip #fuel"))
            .put(entry("duplicate", 10000, now, "Other", "Weekend trip #fuel").put("duplicateOf", "food"));
        List<String> low = BudgetLimits.low(settings, entries, cycle);
        assertTrue(low.contains("overall"));
        assertTrue(low.contains("limit:Food"));
        assertTrue(low.contains("limit:" + PREFIX + "weekend trip"));
        assertTrue(low.contains("limit:" + PREFIX + "#fuel"));
        entries.getJSONObject(0).put("note", "Weekend trips");
        assertFalse(BudgetLimits.low(settings, entries, cycle).contains("limit:" + PREFIX + "weekend trip"));
    }

    @Test public void nativeReminderPostsExactTextAtTenPercentAndDeduplicates() throws Exception {
        Application app = RuntimeEnvironment.getApplication();
        NotificationManager manager = app.getSystemService(NotificationManager.class);
        long now = System.currentTimeMillis();
        try (Store store = new Store(app)) {
            JSONObject settings = store.settings().put("reminders", true).put("monthBudget", 10000);
            store.setSettings(settings);
            store.put("entries", entry("first", 8999, now, "Food", "Sample lunch"));
            Reminders.check(app);
            assertNull(shadowOf(manager).getNotification(7101));

            store.put("entries", entry("second", 1, now, "Food", "Sample extra"));
            Reminders.check(app);
            Notification warning = shadowOf(manager).getNotification(7101);
            assertNotNull(warning);
            assertEquals("Your budget is running low. Please spend carefully.", warning.extras.getCharSequence(Notification.EXTRA_TEXT).toString());
            manager.cancel(7101);
            Reminders.check(app);
            assertNull(shadowOf(manager).getNotification(7101));
        }
    }
}
