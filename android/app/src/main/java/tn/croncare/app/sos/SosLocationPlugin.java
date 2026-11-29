package tn.croncare.app.sos;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Partage de position pendant une alerte SOS (#139, ADR-0020), quand l'écran est verrouillé.
 *
 * <p>Démarre un service d'avant-plan de type « position » APRÈS un geste de la personne, application visible :
 * aucune position en arrière-plan (ACCESS_BACKGROUND_LOCATION) n'est demandée. Les positions sont transmises à la
 * vue web, qui les envoie (même chemin que sur le web). Aucune coordonnée n'est écrite dans les journaux.
 */
@CapacitorPlugin(
    name = "SosLocation",
    permissions = {
        @Permission(
            alias = "location",
            strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
        )
    }
)
public class SosLocationPlugin extends Plugin {

    private static SosLocationPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }

    /** La position approximative suffit : Android 12+ laisse la personne refuser la position précise. */
    private static boolean hasLocation(Context ctx) {
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED
        );
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (hasLocation(getContext())) {
            startService(call);
        } else {
            requestPermissionForAlias("location", call, "onLocationPermission");
        }
    }

    @PermissionCallback
    private void onLocationPermission(PluginCall call) {
        if (hasLocation(getContext())) {
            startService(call);
        } else {
            call.reject("denied", "denied");
        }
    }

    private void startService(PluginCall call) {
        Intent intent = new Intent(getContext(), SosLocationService.class);
        intent.putExtra(SosLocationService.EXTRA_TITLE, call.getString("title", ""));
        intent.putExtra(SosLocationService.EXTRA_BODY, call.getString("body", ""));
        intent.putExtra(SosLocationService.EXTRA_CHANNEL, call.getString("channelName", ""));
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (RuntimeException e) {
            // Android 12+ refuse un service d'avant-plan démarré hors d'un moment visible.
            call.reject("unavailable", "unavailable");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), SosLocationService.class));
        call.resolve();
    }

    static void emitPosition(Location l) {
        SosLocationPlugin p = instance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("lat", l.getLatitude());
        o.put("lng", l.getLongitude());
        if (l.hasAccuracy()) o.put("accuracy", (double) l.getAccuracy());
        p.notifyListeners("position", o);
    }

    static void emitError(String code) {
        SosLocationPlugin p = instance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("code", code);
        p.notifyListeners("error", o);
    }
}
