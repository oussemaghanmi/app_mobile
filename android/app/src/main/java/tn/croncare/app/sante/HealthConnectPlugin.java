package tn.croncare.app.sante;

import android.content.ActivityNotFoundException;
import android.content.Intent;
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
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import org.json.JSONException;

/**
 * Import des mesures depuis Health Connect (#124, ADR-0017) : LECTURE seulement, des types que la personne a choisis,
 * après l'écran d'information de l'application. API Health Connect intégrée à Android à partir d'Android 14
 * (android.health.connect) : aucune dépendance ajoutée ; plus ancien → « indisponible » (dit à la personne).
 * IMPORTANT : aucune méthode de cette classe ne doit mentionner un type android.health.connect.* (paramètre, retour,
 * lambda) : Capacitor lit toutes ses méthodes par réflexion au démarrage, et ces types n'existent pas avant Android 14
 * (plantage au lancement). Tout le code Health Connect est dans {@link HealthConnectReader}.
 * Rien n'est envoyé d'ici : les mesures lues sont rendues à l'application, qui les enregistre après dédoublonnage.
 * Aucune lecture en arrière-plan ni de l'historique au-delà de ce que la personne a autorisé.
 */
@CapacitorPlugin(
    name = "HealthConnect",
    permissions = {
        @Permission(alias = "heart_rate", strings = { "android.permission.health.READ_HEART_RATE" }),
        @Permission(alias = "blood_pressure", strings = { "android.permission.health.READ_BLOOD_PRESSURE" }),
        @Permission(alias = "blood_glucose", strings = { "android.permission.health.READ_BLOOD_GLUCOSE" }),
        @Permission(alias = "oxygen_saturation", strings = { "android.permission.health.READ_OXYGEN_SATURATION" }),
        @Permission(alias = "body_temperature", strings = { "android.permission.health.READ_BODY_TEMPERATURE" }),
        @Permission(alias = "body_weight", strings = { "android.permission.health.READ_WEIGHT" }),
    }
)
public class HealthConnectPlugin extends Plugin {

    /** Types de mesure CrohnCare (codes de measurement_types) → permission Health Connect. */
    static final Map<String, String> PERMISSIONS = new LinkedHashMap<>();

    static {
        PERMISSIONS.put("heart_rate", "android.permission.health.READ_HEART_RATE");
        PERMISSIONS.put("blood_pressure", "android.permission.health.READ_BLOOD_PRESSURE");
        PERMISSIONS.put("blood_glucose", "android.permission.health.READ_BLOOD_GLUCOSE");
        PERMISSIONS.put("oxygen_saturation", "android.permission.health.READ_OXYGEN_SATURATION");
        PERMISSIONS.put("body_temperature", "android.permission.health.READ_BODY_TEMPERATURE");
        PERMISSIONS.put("body_weight", "android.permission.health.READ_WEIGHT");
    }

    private final Executor executor = Executors.newSingleThreadExecutor();

    private static boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE;
    }

    private boolean granted(String type) {
        String p = PERMISSIONS.get(type);
        return p != null && ContextCompat.checkSelfPermission(getContext(), p) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject statusObject() {
        JSObject o = new JSObject();
        o.put("available", supported());
        if (!supported()) o.put("reason", "android_version");
        JSArray granted = new JSArray();
        if (supported()) for (String t : PERMISSIONS.keySet()) if (granted(t)) granted.put(t);
        o.put("granted", granted);
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    /** Demande la lecture des seuls types choisis par la personne (principe de Google Play). */
    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (!supported()) {
            call.resolve(statusObject());
            return;
        }
        List<String> aliases = new ArrayList<>();
        try {
            JSArray types = call.getArray("types");
            for (int i = 0; types != null && i < types.length(); i++) {
                String t = types.getString(i);
                if (PERMISSIONS.containsKey(t) && !granted(t)) aliases.add(t);
            }
        } catch (JSONException e) {
            call.reject("invalid", "invalid");
            return;
        }
        if (aliases.isEmpty()) {
            call.resolve(statusObject());
            return;
        }
        requestPermissionForAliases(aliases.toArray(new String[0]), call, "onAccess");
    }

    @PermissionCallback
    private void onAccess(PluginCall call) {
        call.resolve(statusObject());
    }

    /** Ouvre les réglages de Health Connect (retrait des autorisations par la personne). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        if (!supported()) {
            call.reject("unavailable", "unavailable");
            return;
        }
        Intent intent = HealthConnectReader.manageIntent(getContext().getPackageName());
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("unavailable", "unavailable");
        }
    }

    /** Lit les mesures des types autorisés depuis `since` (ISO 8601), jusqu'à maintenant. */
    @PluginMethod
    public void readSince(PluginCall call) {
        if (!supported()) {
            call.reject("unavailable", "unavailable");
            return;
        }
        String since = call.getString("since");
        Instant start;
        try {
            start = Instant.parse(since);
        } catch (RuntimeException e) {
            call.reject("invalid", "invalid");
            return;
        }
        List<String> types = new ArrayList<>();
        try {
            JSArray arr = call.getArray("types");
            for (int i = 0; arr != null && i < arr.length(); i++) {
                String t = arr.getString(i);
                if (granted(t)) types.add(t);
            }
        } catch (JSONException e) {
            call.reject("invalid", "invalid");
            return;
        }
        executor.execute(() -> readAll(call, types, start));
    }

    private void readAll(PluginCall call, List<String> types, Instant start) {
        if (!supported()) {
            call.reject("unavailable", "unavailable");
            return;
        }
        JSArray out;
        try {
            out = HealthConnectReader.readAll(getContext(), types, start);
        } catch (HealthConnectReader.Unavailable e) {
            call.reject("unavailable", "unavailable");
            return;
        } catch (Exception e) {
            call.reject("read_failed", "read_failed");
            return;
        }
        JSObject result = new JSObject();
        result.put("records", out);
        call.resolve(result);
    }
}
