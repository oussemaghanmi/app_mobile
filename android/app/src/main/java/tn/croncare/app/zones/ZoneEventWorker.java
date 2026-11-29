package tn.croncare.app.zones;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Envoi d'une transition de zone à l'Edge Function zone-event (#119, ADR-0021), avec la clé de surveillance.
 * WorkManager garde la demande hors connexion (file persistante, survit au redémarrage), attend le réseau et réessaie ;
 * les transitions d'une même zone partent dans l'ordre (chaîne unique par zone).
 */
public class ZoneEventWorker extends Worker {

    private static final String ZONE = "zone";
    private static final String TRANSITION = "transition";

    public ZoneEventWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void enqueue(Context ctx, String zoneId, String transition) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(ZoneEventWorker.class)
            .setInputData(new Data.Builder().putString(ZONE, zoneId).putString(TRANSITION, transition).build())
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork("zone-" + zoneId, ExistingWorkPolicy.APPEND_OR_REPLACE, request);
    }

    static void cancelAll(Context ctx) {
        for (ZoneStore.Zone z : ZoneStore.zones(ctx)) {
            WorkManager.getInstance(ctx).cancelUniqueWork("zone-" + z.id);
        }
    }

    /** Réussite : 2xx. Refus définitif (clé révoquée, zone désactivée, requête invalide) : 4xx sauf 408 et 429. */
    static Result classify(int status) {
        if (status >= 200 && status < 300) return Result.success();
        if (status == 408 || status == 429 || status >= 500) return Result.retry();
        return Result.failure();
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        String url = ZoneStore.get(ctx, "url");
        String anonKey = ZoneStore.get(ctx, "anonKey");
        String key = ZoneStore.get(ctx, "key");
        String zone = getInputData().getString(ZONE);
        String transition = getInputData().getString(TRANSITION);
        // Surveillance arrêtée ou déconnexion entre-temps : rien à envoyer.
        if (url == null || anonKey == null || key == null || zone == null || transition == null) return Result.failure();

        HttpURLConnection conn = null;
        try {
            byte[] body = new JSONObject()
                .put("key", key)
                .put("zone_id", zone)
                .put("transition", transition)
                .toString()
                .getBytes(StandardCharsets.UTF_8);
            conn = (HttpURLConnection) new URL(url.replaceAll("/+$", "") + "/functions/v1/zone-event").openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(30_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + anonKey);
            conn.setRequestProperty("apikey", anonKey);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body);
            }
            return classify(conn.getResponseCode());
        } catch (IOException e) {
            return Result.retry();
        } catch (JSONException e) {
            return Result.failure();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
