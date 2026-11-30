package tn.croncare.app.zones;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;

/** Les zones du système sont effacées au redémarrage (et à la mise à jour) : on les réenregistre (#119). */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;
        if (!ZoneStore.isConfigured(context) || !hasBackgroundLocation(context)) return;
        PendingResult pending = goAsync();
        Geofences.register(context, ZoneStore.zones(context)).addOnCompleteListener(t -> pending.finish());
    }

    static boolean hasBackgroundLocation(Context ctx) {
        boolean fine =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED;
        if (!fine) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true;
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }
}
