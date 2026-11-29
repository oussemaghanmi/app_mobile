package tn.croncare.app.zones;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Surveillance des zones de sécurité sur Android (#119, ADR-0020, ADR-0021). L'application, après l'écran
 * d'information et le consentement, demande la position pendant l'utilisation puis « Toujours » (exigée par les zones
 * du système), donne la clé de surveillance et les zones actives ; le système signale ensuite sorties et retours même
 * application fermée (GeofenceReceiver). Arrêt : zones retirées, envois en attente annulés, réglages effacés.
 */
@CapacitorPlugin(
    name = "ZoneMonitor",
    permissions = {
        @Permission(
            alias = "location",
            strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
        ),
        @Permission(alias = "background", strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION }),
    }
)
public class ZoneMonitorPlugin extends Plugin {

    private boolean fineGranted() {
        return (
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private JSObject statusObject() {
        JSObject o = new JSObject();
        o.put("configured", ZoneStore.isConfigured(getContext()));
        o.put("zones", ZoneStore.zones(getContext()).size());
        o.put("foreground", fineGranted());
        o.put("background", BootReceiver.hasBackgroundLocation(getContext()));
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    /** Étape 1 : position précise pendant l'utilisation (les zones du système exigent la position précise). */
    @PluginMethod
    public void requestForeground(PluginCall call) {
        if (fineGranted()) {
            call.resolve(statusObject());
        } else {
            requestPermissionForAlias("location", call, "onPermission");
        }
    }

    /** Étape 2 : « Toujours autoriser ». À partir d'Android 11, le système ouvre la page de réglage de l'application. */
    @PluginMethod
    public void requestBackground(PluginCall call) {
        if (!fineGranted()) {
            call.reject("foreground_first", "foreground_first");
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || BootReceiver.hasBackgroundLocation(getContext())) {
            call.resolve(statusObject());
        } else {
            requestPermissionForAlias("background", call, "onPermission");
        }
    }

    @PermissionCallback
    private void onPermission(PluginCall call) {
        call.resolve(statusObject());
    }

    private static List<ZoneStore.Zone> parseZones(JSArray arr) throws JSONException {
        List<ZoneStore.Zone> zones = new ArrayList<>();
        if (arr == null) return zones;
        for (int i = 0; i < arr.length() && zones.size() < Geofences.MAX_ZONES; i++) {
            JSONObject z = arr.getJSONObject(i);
            zones.add(new ZoneStore.Zone(z.getString("id"), z.getDouble("lat"), z.getDouble("lng"), (float) z.getDouble("radius")));
        }
        return zones;
    }

    private void register(PluginCall call, List<ZoneStore.Zone> zones) {
        ZoneStore.saveZones(getContext(), zones);
        Geofences.register(getContext(), zones)
            .addOnSuccessListener(v -> call.resolve(statusObject()))
            // Position désactivée dans le téléphone, services Google absents… : la surveillance ne tourne pas.
            .addOnFailureListener(e -> call.reject("unavailable", "unavailable"));
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!BootReceiver.hasBackgroundLocation(getContext())) {
            call.reject("permission", "permission");
            return;
        }
        String url = call.getString("url");
        String anonKey = call.getString("anonKey");
        String key = call.getString("key");
        if (url == null || anonKey == null || key == null) {
            call.reject("invalid", "invalid");
            return;
        }
        List<ZoneStore.Zone> zones;
        try {
            zones = parseZones(call.getArray("zones"));
        } catch (JSONException e) {
            call.reject("invalid", "invalid");
            return;
        }
        ZoneStore.saveConfig(
            getContext(),
            url,
            anonKey,
            key,
            call.getString("exitTitle", ""),
            call.getString("exitBody", ""),
            call.getString("channelName", "")
        );
        register(call, zones);
    }

    /** Zones actives modifiées (ajout, retrait) pendant que la surveillance tourne. */
    @PluginMethod
    public void updateZones(PluginCall call) {
        if (!ZoneStore.isConfigured(getContext()) || !BootReceiver.hasBackgroundLocation(getContext())) {
            call.resolve(statusObject());
            return;
        }
        try {
            register(call, parseZones(call.getArray("zones")));
        } catch (JSONException e) {
            call.reject("invalid", "invalid");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ZoneEventWorker.cancelAll(getContext());
        ZoneStore.clear(getContext());
        Geofences.removeAll(getContext()).addOnCompleteListener(t -> call.resolve(statusObject()));
    }
}
