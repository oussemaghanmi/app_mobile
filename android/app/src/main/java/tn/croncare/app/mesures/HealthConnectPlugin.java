package tn.croncare.app.mesures;

import android.content.ActivityNotFoundException;
import android.content.Context;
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
import android.net.Uri;
import android.os.Build;
import android.os.OutcomeReceiver;
import android.provider.Settings;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;

/**
 * Import Health Connect (#124, ADR-0026) : lit, au premier plan et pour les seuls types accordés, les mesures que les
 * montres et appareils de la personne ont écrites dans Health Connect.
 *
 * <p>Écrit sur l'API Health Connect intégrée à Android 14 et plus ({@code android.health.connect}) : aucune dépendance,
 * aucun plugin tiers. Avant Android 14, l'extension se dit indisponible (l'application Health Connect séparée exigerait
 * la bibliothèque Jetpack, écartée pour l'instant). Lecture seule ; aucune valeur n'est écrite dans les journaux ;
 * aucun accès réseau : la vue web envoie les lignes à la base, qui vérifie le consentement.
 *
 * <p>Les unités sont celles que fournit Health Connect (mmol/L, °C, kg, mmHg, bpm, %) ; la vue web ne convertit rien.
 */
@CapacitorPlugin(
    name = "HealthConnect",
    permissions = {
        @Permission(alias = "heart_rate", strings = { "android.permission.health.READ_HEART_RATE" }),
        @Permission(alias = "blood_pressure", strings = { "android.permission.health.READ_BLOOD_PRESSURE" }),
        @Permission(alias = "blood_glucose", strings = { "android.permission.health.READ_BLOOD_GLUCOSE" }),
        @Permission(alias = "oxygen_saturation", strings = { "android.permission.health.READ_OXYGEN_SATURATION" }),
        @Permission(alias = "body_temperature", strings = { "android.permission.health.READ_BODY_TEMPERATURE" }),
        @Permission(alias = "body_weight", strings = { "android.permission.health.READ_WEIGHT" })
    }
)
public class HealthConnectPlugin extends Plugin {

    /** Code du registre measurement_types → permission de lecture Health Connect. */
    private static final Map<String, String> PERMISSIONS = new LinkedHashMap<>();

    static {
        PERMISSIONS.put("heart_rate", "android.permission.health.READ_HEART_RATE");
        PERMISSIONS.put("blood_pressure", "android.permission.health.READ_BLOOD_PRESSURE");
        PERMISSIONS.put("blood_glucose", "android.permission.health.READ_BLOOD_GLUCOSE");
        PERMISSIONS.put("oxygen_saturation", "android.permission.health.READ_OXYGEN_SATURATION");
        PERMISSIONS.put("body_temperature", "android.permission.health.READ_BODY_TEMPERATURE");
        PERMISSIONS.put("body_weight", "android.permission.health.READ_WEIGHT");
    }

    private static final int PAGE_SIZE = 1000;
    /** Limite technique par type et par synchronisation (une montre écrit des centaines de pouls par jour). */
    private static final int MAX_PER_TYPE = 5000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private static boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE;
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdown();
    }

    @PluginMethod
    public void availability(PluginCall call) {
        String value = "unsupported";
        if (supported() && getContext().getSystemService(HealthConnectManager.class) != null) value = "available";
        JSObject o = new JSObject();
        o.put("availability", value);
        call.resolve(o);
    }

    /** Types connus parmi ceux demandés par la vue web (un type inconnu est ignoré). */
    private static List<String> knownTypes(PluginCall call) {
        List<String> out = new ArrayList<>();
        JSArray arr = call.getArray("types", new JSArray());
        try {
            for (Object o : arr.toList()) {
                if (o instanceof String && PERMISSIONS.containsKey(o) && !out.contains(o)) out.add((String) o);
            }
        } catch (JSONException e) {
            // tableau mal formé : aucun type
        }
        return out;
    }

    private List<String> granted(List<String> types) {
        List<String> out = new ArrayList<>();
        for (String t : types) {
            String perm = PERMISSIONS.get(t);
            if (ContextCompat.checkSelfPermission(getContext(), perm) == PackageManager.PERMISSION_GRANTED) out.add(t);
        }
        return out;
    }

    private static JSObject grantedResult(List<String> types) {
        JSObject o = new JSObject();
        o.put("granted", new JSArray(types));
        return o;
    }

    @PluginMethod
    public void grantedTypes(PluginCall call) {
        call.resolve(grantedResult(supported() ? granted(knownTypes(call)) : new ArrayList<>()));
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (!supported()) {
            call.reject("unsupported", "unsupported");
            return;
        }
        List<String> types = knownTypes(call);
        if (types.isEmpty()) {
            call.resolve(grantedResult(types));
            return;
        }
        requestPermissionForAliases(types.toArray(new String[0]), call, "onAccessResult");
    }

    @PermissionCallback
    private void onAccessResult(PluginCall call) {
        call.resolve(grantedResult(granted(knownTypes(call))));
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (!supported()) {
            call.reject("unsupported", "unsupported");
            return;
        }
        HealthConnectManager hcm = getContext().getSystemService(HealthConnectManager.class);
        Instant since;
        Instant until;
        try {
            since = Instant.parse(call.getString("since", ""));
            until = Instant.parse(call.getString("until", ""));
        } catch (RuntimeException e) {
            call.reject("invalid_range", "invalid_range");
            return;
        }
        if (hcm == null || !since.isBefore(until)) {
            call.reject("invalid_range", "invalid_range");
            return;
        }
        // Seulement les types accordés : un type refusé n'est jamais lu.
        List<String> types = granted(knownTypes(call));
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(since).setEndTime(until).build();
        readTypes(hcm, types, 0, range, new JSArray(), call);
    }

    @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private void readTypes(
        HealthConnectManager hcm,
        List<String> types,
        int index,
        TimeInstantRangeFilter range,
        JSArray out,
        PluginCall call
    ) {
        if (index >= types.size()) {
            JSObject o = new JSObject();
            o.put("records", out);
            call.resolve(o);
            return;
        }
        String type = types.get(index);
        Runnable next = () -> readTypes(hcm, types, index + 1, range, out, call);
        switch (type) {
            case "heart_rate":
                readPages(hcm, HeartRateRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) -> {
                    String id = r.getMetadata().getId();
                    for (HeartRateRecord.HeartRateSample s : r.getSamples()) {
                        // Une série contient plusieurs échantillons : l'instant les distingue de façon stable.
                        acc.add(record("heart_rate", id + ":" + s.getTime().toEpochMilli(), s.getBeatsPerMinute(), null, "bpm", s.getTime()));
                    }
                });
                break;
            case "blood_pressure":
                readPages(hcm, BloodPressureRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) ->
                    acc.add(
                        record(
                            "blood_pressure",
                            r.getMetadata().getId(),
                            r.getSystolic().getInMillimetersOfMercury(),
                            r.getDiastolic().getInMillimetersOfMercury(),
                            "mmHg",
                            r.getTime()
                        )
                    )
                );
                break;
            case "blood_glucose":
                readPages(hcm, BloodGlucoseRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) ->
                    acc.add(record("blood_glucose", r.getMetadata().getId(), r.getLevel().getInMillimolesPerLiter(), null, "mmol/L", r.getTime()))
                );
                break;
            case "oxygen_saturation":
                readPages(hcm, OxygenSaturationRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) ->
                    acc.add(record("oxygen_saturation", r.getMetadata().getId(), r.getPercentage().getValue(), null, "%", r.getTime()))
                );
                break;
            case "body_temperature":
                readPages(hcm, BodyTemperatureRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) ->
                    acc.add(record("body_temperature", r.getMetadata().getId(), r.getTemperature().getInCelsius(), null, "°C", r.getTime()))
                );
                break;
            case "body_weight":
                readPages(hcm, WeightRecord.class, range, -1, new int[] { 0 }, out, call, next, (r, acc) ->
                    acc.add(record("body_weight", r.getMetadata().getId(), r.getWeight().getInGrams() / 1000.0, null, "kg", r.getTime()))
                );
                break;
            default:
                next.run();
        }
    }

    /** Transforme un enregistrement Health Connect en lignes pour la vue web. */
    private interface Converter<T> {
        void convert(T record, List<JSObject> acc);
    }

    @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private <T extends Record> void readPages(
        HealthConnectManager hcm,
        Class<T> cls,
        TimeInstantRangeFilter range,
        long pageToken,
        int[] count,
        JSArray out,
        PluginCall call,
        Runnable done,
        Converter<T> converter
    ) {
        ReadRecordsRequestUsingFilters.Builder<T> builder = new ReadRecordsRequestUsingFilters.Builder<>(cls)
            .setTimeRangeFilter(range)
            .setPageSize(PAGE_SIZE);
        if (pageToken != -1) builder.setPageToken(pageToken);
        try {
            hcm.readRecords(
                builder.build(),
                executor,
                new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                    @Override
                    public void onResult(ReadRecordsResponse<T> response) {
                        List<JSObject> acc = new ArrayList<>();
                        for (T r : response.getRecords()) converter.convert(r, acc);
                        for (JSObject o : acc) {
                            if (count[0] >= MAX_PER_TYPE) break;
                            out.put(o);
                            count[0]++;
                        }
                        long next = response.getNextPageToken();
                        if (next != -1 && count[0] < MAX_PER_TYPE) {
                            readPages(hcm, cls, range, next, count, out, call, done, converter);
                        } else {
                            done.run();
                        }
                    }

                    @Override
                    public void onError(@NonNull HealthConnectException e) {
                        // Code d'erreur seulement : jamais de valeur de santé dans le message.
                        call.reject("read_failed", String.valueOf(e.getErrorCode()));
                    }
                }
            );
        } catch (RuntimeException e) {
            call.reject("read_failed", "read_failed");
        }
    }

    private static JSObject record(String type, String id, double value1, Double value2, String unit, Instant time) {
        JSObject o = new JSObject();
        o.put("type", type);
        o.put("id", id);
        o.put("value1", value1);
        if (value2 != null) o.put("value2", value2.doubleValue());
        o.put("unit", unit);
        o.put("time", time.toString());
        return o;
    }

    /** Retrait : Android retire les permissions de santé accordées quand le processus de l'application s'arrête. */
    @PluginMethod
    public void revoke(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().revokeSelfPermissionsOnKill(new ArrayList<>(PERMISSIONS.values()));
        }
        call.resolve();
    }

    /** Ouvre la gestion des permissions Health Connect de CronCare, sinon l'accueil Health Connect, sinon la fiche. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        List<Intent> intents = new ArrayList<>();
        if (supported()) {
            intents.add(new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS).putExtra(Intent.EXTRA_PACKAGE_NAME, pkg));
            intents.add(new Intent(HealthConnectManager.ACTION_HEALTH_HOME_SETTINGS));
        }
        intents.add(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)));
        for (Intent intent : intents) {
            try {
                ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                return;
            } catch (ActivityNotFoundException | SecurityException e) {
                // écran absent ou réservé au système : on essaie le suivant
            }
        }
        call.reject("unavailable", "unavailable");
    }

}
