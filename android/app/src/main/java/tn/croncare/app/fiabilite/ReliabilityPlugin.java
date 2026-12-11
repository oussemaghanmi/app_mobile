package tn.croncare.app.fiabilite;

import android.app.AlarmManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Diagnostic de fiabilité (#141) : lit les réglages dont dépendent les rappels et la vérification
 * « Allez-vous bien ? », et ouvre l'écran système correspondant pour que la personne règle elle-même.
 *
 * <p>Ne demande aucune permission restreinte : en particulier PAS REQUEST_IGNORE_BATTERY_OPTIMIZATIONS (usage limité
 * par Google Play, non vérifié) ; on ouvre seulement la liste système des optimisations de batterie.
 */
@CapacitorPlugin(name = "Reliability")
public class ReliabilityPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        JSObject o = new JSObject();
        o.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            o.put("exactAlarms", am != null && am.canScheduleExactAlarms());
        } else {
            o.put("exactAlarms", true); // avant Android 12, aucune autorisation à accorder
        }
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        o.put("batteryUnrestricted", pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        o.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        o.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(o);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String target = call.getString("target", "app");
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        Intent intent;
        switch (target) {
            case "notifications":
                intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
                    : appDetails(pkg);
                break;
            case "exactAlarms":
                intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg))
                    : appDetails(pkg);
                break;
            case "battery":
                intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                break;
            default:
                intent = appDetails(pkg);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            // Certains constructeurs retirent ces écrans : on ouvre la fiche de l'application.
            try {
                ctx.startActivity(appDetails(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException e2) {
                call.reject("unavailable", "unavailable");
                return;
            }
        }
        call.resolve();
    }

    private static Intent appDetails(String pkg) {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
    }
}
