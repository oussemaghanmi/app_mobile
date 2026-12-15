package tn.croncare.app.sante;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.BloodGlucoseRecord;
import android.health.connect.datatypes.BloodPressureRecord;
import android.health.connect.datatypes.BodyTemperatureRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.OxygenSaturationRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.WeightRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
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

    private static final int MAX_PAGES = 10;
    private static final int PAGE_SIZE = 1000;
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
        Intent intent = new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
            .putExtra(Intent.EXTRA_PACKAGE_NAME, getContext().getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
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

    @RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private void readAll(PluginCall call, List<String> types, Instant start) {
        HealthConnectManager hcm = getContext().getSystemService(HealthConnectManager.class);
        if (hcm == null) {
            call.reject("unavailable", "unavailable");
            return;
        }
        JSArray out = new JSArray();
        Instant end = Instant.now();
        try {
            for (String type : types) {
                Class<? extends Record> cls = recordClass(type);
                if (cls != null) readType(hcm, cls, type, start, end, out);
            }
        } catch (Exception e) {
            call.reject("read_failed", "read_failed");
            return;
        }
        JSObject result = new JSObject();
        result.put("records", out);
        call.resolve(result);
    }

    @RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private static Class<? extends Record> recordClass(String type) {
        switch (type) {
            case "heart_rate":
                return HeartRateRecord.class;
            case "blood_pressure":
                return BloodPressureRecord.class;
            case "blood_glucose":
                return BloodGlucoseRecord.class;
            case "oxygen_saturation":
                return OxygenSaturationRecord.class;
            case "body_temperature":
                return BodyTemperatureRecord.class;
            case "body_weight":
                return WeightRecord.class;
            default:
                return null;
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private <T extends Record> void readType(
        HealthConnectManager hcm,
        Class<T> cls,
        String type,
        Instant start,
        Instant end,
        JSArray out
    ) throws Exception {
        long pageToken = -1;
        for (int page = 0; page < MAX_PAGES; page++) {
            ReadRecordsRequestUsingFilters.Builder<T> builder = new ReadRecordsRequestUsingFilters.Builder<>(cls)
                .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(end).build())
                .setPageSize(PAGE_SIZE);
            if (pageToken != -1) builder.setPageToken(pageToken);
            ReadRecordsResponse<T> response = readBlocking(hcm, builder.build());
            for (T r : response.getRecords()) addRecord(type, r, out);
            pageToken = response.getNextPageToken();
            if (pageToken == -1) break;
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private <T extends Record> ReadRecordsResponse<T> readBlocking(
        HealthConnectManager hcm,
        ReadRecordsRequestUsingFilters<T> request
    ) throws Exception {
        final Object lock = new Object();
        final Object[] result = new Object[2];
        hcm.readRecords(
            request,
            Runnable::run,
            new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                @Override
                public void onResult(ReadRecordsResponse<T> r) {
                    synchronized (lock) {
                        result[0] = r;
                        lock.notifyAll();
                    }
                }

                @Override
                public void onError(@NonNull HealthConnectException e) {
                    synchronized (lock) {
                        result[1] = e;
                        lock.notifyAll();
                    }
                }
            }
        );
        synchronized (lock) {
            long deadline = System.currentTimeMillis() + 30_000;
            while (result[0] == null && result[1] == null) {
                long left = deadline - System.currentTimeMillis();
                if (left <= 0) throw new Exception("timeout");
                lock.wait(left);
            }
        }
        if (result[1] != null) throw (Exception) result[1];
        @SuppressWarnings("unchecked")
        ReadRecordsResponse<T> response = (ReadRecordsResponse<T>) result[0];
        return response;
    }

    /**
     * Une mesure normalisée : type CrohnCare, référence stable (pour le dédoublonnage), application d'origine, heure,
     * valeurs et unité. Aucune coordonnée, aucun nom de personne.
     */
    @RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private static void addRecord(String type, Record r, JSArray out) {
        String id = r.getMetadata().getId();
        String origin = r.getMetadata().getDataOrigin().getPackageName();
        if (r instanceof HeartRateRecord) {
            List<HeartRateRecord.HeartRateSample> samples = ((HeartRateRecord) r).getSamples();
            for (int i = 0; i < samples.size(); i++) {
                HeartRateRecord.HeartRateSample s = samples.get(i);
                out.put(item(type, id + "#" + i, origin, s.getTime(), s.getBeatsPerMinute(), null, "bpm"));
            }
        } else if (r instanceof BloodPressureRecord) {
            BloodPressureRecord b = (BloodPressureRecord) r;
            out.put(
                item(
                    type,
                    id,
                    origin,
                    b.getTime(),
                    b.getSystolic().getInMillimetersOfMercury(),
                    b.getDiastolic().getInMillimetersOfMercury(),
                    "mmHg"
                )
            );
        } else if (r instanceof BloodGlucoseRecord) {
            BloodGlucoseRecord g = (BloodGlucoseRecord) r;
            out.put(item(type, id, origin, g.getTime(), g.getLevel().getInMillimolesPerLiter(), null, "mmol/L"));
        } else if (r instanceof OxygenSaturationRecord) {
            OxygenSaturationRecord o = (OxygenSaturationRecord) r;
            out.put(item(type, id, origin, o.getTime(), o.getPercentage().getValue(), null, "%"));
        } else if (r instanceof BodyTemperatureRecord) {
            BodyTemperatureRecord t = (BodyTemperatureRecord) r;
            out.put(item(type, id, origin, t.getTime(), t.getTemperature().getInCelsius(), null, "°C"));
        } else if (r instanceof WeightRecord) {
            WeightRecord w = (WeightRecord) r;
            out.put(item(type, id, origin, w.getTime(), w.getWeight().getInGrams() / 1000.0, null, "kg"));
        }
    }

    private static JSObject item(String type, String id, String origin, Instant time, double v1, Double v2, String unit) {
        JSObject o = new JSObject();
        o.put("type", type);
        o.put("id", id);
        o.put("origin", origin);
        o.put("time", time.toString());
        o.put("value1", v1);
        if (v2 != null) o.put("value2", (double) v2);
        o.put("unit", unit);
        return o;
    }
}
