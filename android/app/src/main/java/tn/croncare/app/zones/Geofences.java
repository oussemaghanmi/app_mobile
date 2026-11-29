package tn.croncare.app.zones;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingClient;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.tasks.Task;
import java.util.ArrayList;
import java.util.List;

/** Enregistrement des zones dans le système (API de zones des services Google), au plus 20 (limite de la base). */
final class Geofences {

    static final int MAX_ZONES = 20;

    private Geofences() {}

    static PendingIntent pendingIntent(Context ctx) {
        Intent intent = new Intent(ctx, GeofenceReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        // Le système doit compléter l'intention avec la transition : MUTABLE requis à partir d'Android 12.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
        return PendingIntent.getBroadcast(ctx, 0, intent, flags);
    }

    /** Remplace les zones enregistrées. L'appelant a vérifié les autorisations de position. */
    @SuppressLint("MissingPermission")
    static Task<Void> register(Context ctx, List<ZoneStore.Zone> zones) {
        GeofencingClient client = LocationServices.getGeofencingClient(ctx);
        List<Geofence> list = new ArrayList<>();
        for (ZoneStore.Zone z : zones) {
            if (list.size() >= MAX_ZONES) break;
            list.add(
                new Geofence.Builder()
                    .setRequestId(z.id)
                    .setCircularRegion(z.lat, z.lng, z.radius)
                    .setExpirationDuration(Geofence.NEVER_EXPIRE)
                    .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_EXIT | Geofence.GEOFENCE_TRANSITION_ENTER)
                    .build()
            );
        }
        PendingIntent pi = pendingIntent(ctx);
        return client
            .removeGeofences(pi)
            .continueWithTask(t -> {
                if (list.isEmpty()) return t;
                GeofencingRequest request = new GeofencingRequest.Builder()
                    // Aucun déclenchement à l'enregistrement : seules les vraies sorties et les vrais retours comptent.
                    .setInitialTrigger(0)
                    .addGeofences(list)
                    .build();
                return client.addGeofences(request, pi);
            });
    }

    static Task<Void> removeAll(Context ctx) {
        return LocationServices.getGeofencingClient(ctx).removeGeofences(pendingIntent(ctx));
    }
}
