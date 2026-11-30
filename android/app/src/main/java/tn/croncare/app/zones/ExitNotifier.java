package tn.croncare.app.zones;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import tn.croncare.app.MainActivity;
import tn.croncare.app.R;

/**
 * Alarme locale immédiate (#119, ADR-0020) : la personne sait aussitôt qu'une sortie de zone a été détectée et que ses
 * proches vont être prévenus, même sans réseau. Textes fournis traduits par l'application (configure).
 */
final class ExitNotifier {

    private static final String CHANNEL_ID = "croncare_zone_exit";
    // Distinct des rappels, de la vérification (2_000_000_001), du SOS (2_000_000_101 et 2_000_000_102).
    private static final int NOTIFICATION_ID = 2_000_000_103;

    private ExitNotifier() {}

    static void show(Context ctx) {
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return;
        }
        String title = ZoneStore.get(ctx, "exitTitle");
        String body = ZoneStore.get(ctx, "exitBody");
        String channelName = ZoneStore.get(ctx, "channelName");
        if (title == null || body == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(
                    new NotificationChannel(
                        CHANNEL_ID,
                        channelName == null ? title : channelName,
                        NotificationManager.IMPORTANCE_HIGH
                    )
                );
            }
        }
        PendingIntent open = PendingIntent.getActivity(
            ctx,
            0,
            new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationManagerCompat.from(ctx).notify(
            NOTIFICATION_ID,
            new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_icon)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build()
        );
    }
}
