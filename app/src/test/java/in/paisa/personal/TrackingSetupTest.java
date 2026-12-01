package in.paisa.personal;

import android.Manifest;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Looper;
import android.provider.Settings;
import android.provider.Telephony;
import java.time.ZonedDateTime;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity.PermissionsRequest;
import org.robolectric.shadows.ShadowContentResolver;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=28)
public class TrackingSetupTest {
    @Test public void setupIsForFreshLauncherOpensAndDismissalPersists() throws Exception {
        try (ActivityController<MainActivity> activity = Robolectric.buildActivity(
                 MainActivity.class, new Intent(Intent.ACTION_MAIN)).create()) {
            MainActivity host = activity.get();
            PackageInfo installation = shadowOf(host.getPackageManager()).getInternalMutablePackageInfo(host.getPackageName());
            installation.firstInstallTime = 100;
            installation.lastUpdateTime = 200;
            assertFalse(host.shouldOfferTrackingSetup());
            installation.lastUpdateTime = 100;
            assertTrue(host.shouldOfferTrackingSetup());

            host.setIntent(new Intent(Intent.ACTION_SEND));
            assertFalse(host.shouldOfferTrackingSetup());
            host.setIntent(new Intent(Intent.ACTION_MAIN));
            host.finishTrackingSetup();
            assertFalse(host.shouldOfferTrackingSetup());
        }
        try (ActivityController<MainActivity> restart = Robolectric.buildActivity(
                 MainActivity.class, new Intent(Intent.ACTION_MAIN)).create()) {
            assertFalse(restart.get().shouldOfferTrackingSetup());
        }
    }

    @Test public void smsRequestsSmsAndGmailOpensAndroidNotificationAccess() throws Exception {
        try (ActivityController<MainActivity> activity = Robolectric.buildActivity(
                 MainActivity.class, new Intent(Intent.ACTION_MAIN)).create()) {
            MainActivity host = activity.get();
            assertNull(shadowOf(host).getLastRequestedPermission());
            host.requestSmsAccess();
            PermissionsRequest sms = shadowOf(host).getLastRequestedPermission();
            assertNotNull(sms);
            assertEquals(10, sms.requestCode);
            assertArrayEquals(new String[]{Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS}, sms.requestedPermissions);

            host.openPaisaAppInfo();
            Intent details=shadowOf(host).getNextStartedActivity();
            assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,details.getAction());
            assertEquals("package:"+host.getPackageName(),details.getDataString());

            host.openNotificationAccess();
            assertEquals(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS, shadowOf(host).getNextStartedActivity().getAction());
            assertFalse(host.hasNotificationAccess());
            NotificationManager notifications = host.getSystemService(NotificationManager.class);
            shadowOf(notifications).setNotificationListenerAccessGranted(new ComponentName(host, CaptureService.class), true);
            assertTrue(host.hasNotificationAccess());
        }
    }

    @Test public void denyingSetupPermissionDoesNotQueryInbox() throws Exception {
        Inbox inbox = new Inbox(new Object[0][]);
        ShadowContentResolver.registerProviderInternal("sms",inbox);
        try (ActivityController<MainActivity> activity = freshActivity()) {
            MainActivity host = activity.get();
            host.requestSetupSms();
            PermissionsRequest request = shadowOf(host).getLastRequestedPermission();
            assertEquals(12,request.requestCode);
            host.onRequestPermissionsResult(request.requestCode,request.requestedPermissions,
                new int[]{PackageManager.PERMISSION_DENIED,PackageManager.PERMISSION_DENIED});
            assertTrue(host.setupSmsScanStatus().isEmpty());
            assertEquals(0,inbox.queries.get());
        }
    }

    @Test public void restoreChoiceDefersSmsPermissionUntilSync() throws Exception {
        try (ActivityController<MainActivity> activity = freshActivity()) {
            MainActivity host = activity.get();
            host.chooseTrackingSetup("restore");
            host.requestSetupSms();
            assertNull(shadowOf(host).getLastRequestedPermission());
            host.chooseTrackingSetup("local");
            host.requestSetupSms();
            assertNotNull(shadowOf(host).getLastRequestedPermission());
        }
    }

    @Test public void setupGrantAutomaticallyScansTwoMonthsOnce() throws Exception {
        ZonedDateTime now = ZonedDateTime.now();
        long recent = now.minusDays(42).toInstant().toEpochMilli();
        long old = now.minusMonths(2).minusDays(1).toInstant().toEpochMilli();
        Inbox inbox = new Inbox(new Object[][]{
            {"VM-HDFCBK-S", payment("100000000071"), recent, recent - 10000},
            {"VM-HDFCBK-S", payment("100000000072"), recent - 1000, 0L},
            {"VM-HDFCBK-S", payment("100000000073"), old, 0L},
            {"0000000000", "Fictional personal message", recent, 0L}
        });
        ShadowContentResolver.registerProviderInternal("sms", inbox);

        try (ActivityController<MainActivity> activity = freshActivity()) {
            MainActivity host = activity.get();
            assertTrue(Capture.ingest(host,"VM-HDFCBK-S",payment("100000000072"),recent - 1000,"SMS",false));
            host.finishTrackingSetup();
            assertFalse(host.shouldOfferTrackingSetup());
            assertTrue(host.setupSmsBackfillAvailable());
            host.requestSetupSms();
            PermissionsRequest request = shadowOf(host).getLastRequestedPermission();
            assertEquals(12, request.requestCode);
            assertEquals(0,inbox.queries.get());
            grantSms();
            host.onRequestPermissionsResult(request.requestCode,request.requestedPermissions,
                new int[]{PackageManager.PERMISSION_GRANTED,PackageManager.PERMISSION_GRANTED});
            awaitStatus(host,"complete");
            assertFalse(host.setupSmsBackfillAvailable());
            try (Store store = new Store(host)) {
                org.json.JSONArray rows = store.entries();
                assertEquals(2,rows.length());
                for (int i=0;i<rows.length();i++) {
                    org.json.JSONObject entry = rows.getJSONObject(i);
                    if (entry.getString("reference").equals("100000000071")) {
                        assertEquals(recent - 10000, entry.getLong("date"));
                    } else {
                        assertEquals("100000000072",entry.getString("reference"));
                    }
                }
            }
            assertEquals(1,inbox.queries.get());
            host.requestSetupSms();
            assertEquals("complete",host.setupSmsScanStatus());
            assertEquals(1,inbox.queries.get());
        }
    }

    @Test public void failedSetupScanCanRetryAfterDismissal() throws Exception {
        Inbox inbox = new Inbox(new Object[0][]);
        inbox.failFirst = true;
        ShadowContentResolver.registerProviderInternal("sms", inbox);
        grantSms();
        try (ActivityController<MainActivity> activity = freshActivity()) {
            MainActivity host = activity.get();
            host.requestSetupSms();
            awaitStatus(host,"failed");
            host.finishTrackingSetup();
        }
        try (ActivityController<MainActivity> restart = freshActivity()) {
            MainActivity host = restart.get();
            assertFalse(host.shouldOfferTrackingSetup());
            assertEquals("failed",host.setupSmsScanStatus());
            host.requestSetupSms();
            awaitStatus(host,"complete");
            assertEquals(2,inbox.queries.get());
        }
    }

    private static ActivityController<MainActivity> freshActivity() throws Exception {
        ActivityController<MainActivity> controller = Robolectric.buildActivity(
            MainActivity.class,new Intent(Intent.ACTION_MAIN)).create();
        MainActivity host = controller.get();
        PackageInfo installation = shadowOf(host.getPackageManager()).getInternalMutablePackageInfo(host.getPackageName());
        installation.lastUpdateTime = installation.firstInstallTime;
        return controller;
    }

    private static void grantSms() {
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(
            Manifest.permission.RECEIVE_SMS,Manifest.permission.READ_SMS);
    }

    private static void awaitStatus(MainActivity host,String state) throws InterruptedException {
        long deadline = System.nanoTime()+TimeUnit.SECONDS.toNanos(8);
        while (!host.setupSmsScanStatus().equals(state)&&System.nanoTime()<deadline) {
            shadowOf(Looper.getMainLooper()).idle();
            Thread.sleep(10);
        }
        assertEquals(state,host.setupSmsScanStatus());
    }

    private static String payment(String reference) {
        return "INR 12.46 debited from A/c XX4242 by UPI. UPI reference " + reference + ".";
    }

    private static final class Inbox extends ContentProvider {
        final AtomicInteger queries = new AtomicInteger();
        final Object[][] rows;
        boolean failFirst;
        Inbox(Object[][] rows) { this.rows=rows; }
        @Override public Cursor query(Uri uri,String[] columns,String selection,String[] args,String sort) {
            assertEquals(Telephony.Sms.Inbox.CONTENT_URI,uri);
            assertEquals("date>=?",selection);
            if (queries.incrementAndGet()==1&&failFirst) throw new SecurityException();
            MatrixCursor cursor = new MatrixCursor(columns);
            long cutoff = Long.parseLong(args[0]);
            for (Object[] row : rows) if ((long)row[2]>=cutoff) cursor.addRow(row);
            return cursor;
        }
        @Override public boolean onCreate() { return true; }
        @Override public String getType(Uri uri) { return null; }
        @Override public Uri insert(Uri uri,ContentValues values) { throw new UnsupportedOperationException(); }
        @Override public int delete(Uri uri,String where,String[] args) { throw new UnsupportedOperationException(); }
        @Override public int update(Uri uri,ContentValues values,String where,String[] args) { throw new UnsupportedOperationException(); }
    }
}
