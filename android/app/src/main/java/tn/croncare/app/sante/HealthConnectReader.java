package tn.croncare.app.sante;

import android.content.Context;
import android.content.Intent;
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
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.time.Instant;
import java.util.List;

/**
 * Lecture Health Connect (Android 14+, #124). Classe séparée de {@link HealthConnectPlugin} : elle n'est chargée que si
 * `supported()` est vrai, donc ses types android.health.connect.* ne sont jamais résolus sur un Android plus ancien.
 */
@RequiresApi(api = Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
final class HealthConnectReader {

    private static final int MAX_PAGES = 10;
    private static final int PAGE_SIZE = 1000;

    private HealthConnectReader() {}

    /** Health Connect absent du système (service introuvable). */
    static final class Unavailable extends Exception {}

    static Intent manageIntent(String packageName) {
        return new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
            .putExtra(Intent.EXTRA_PACKAGE_NAME, packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    /** Lit les mesures des types donnés, de `start` à maintenant. */
    static JSArray readAll(Context context, List<String> types, Instant start) throws Exception {
        HealthConnectManager hcm = context.getSystemService(HealthConnectManager.class);
        if (hcm == null) throw new Unavailable();
        JSArray out = new JSArray();
        Instant end = Instant.now();
        for (String type : types) {
            Class<? extends Record> cls = recordClass(type);
            if (cls != null) readType(hcm, cls, type, start, end, out);
        }
        return out;
    }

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

    private static <T extends Record> void readType(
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

    private static <T extends Record> ReadRecordsResponse<T> readBlocking(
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
