package in.paisa.personal;

import android.Manifest;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.provider.Settings;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity.PermissionsRequest;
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

            host.openNotificationAccess();
            assertEquals(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS, shadowOf(host).getNextStartedActivity().getAction());
            assertFalse(host.hasNotificationAccess());
            NotificationManager notifications = host.getSystemService(NotificationManager.class);
            shadowOf(notifications).setNotificationListenerAccessGranted(new ComponentName(host, CaptureService.class), true);
            assertTrue(host.hasNotificationAccess());
        }
    }
}
