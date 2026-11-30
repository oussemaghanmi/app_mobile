package tn.croncare.app.zones;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingEvent;

/**
 * Transition de zone reçue du système, application fermée ou non (#119). Rien n'est envoyé d'ici : la transition est
 * confiée à WorkManager (ZoneEventWorker), qui attend le réseau et réessaie. Aucune coordonnée n'est journalisée.
 */
public class GeofenceReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ZoneStore.isConfigured(context)) return;
        GeofencingEvent event = GeofencingEvent.fromIntent(intent);
        if (event == null || event.hasError() || event.getTriggeringGeofences() == null) return;
        String transition;
        int type = event.getGeofenceTransition();
        if (type == Geofence.GEOFENCE_TRANSITION_EXIT) {
            transition = "exit";
        } else if (type == Geofence.GEOFENCE_TRANSITION_ENTER) {
            transition = "return";
        } else {
            return;
        }
        for (Geofence g : event.getTriggeringGeofences()) {
            ZoneEventWorker.enqueue(context, g.getRequestId(), transition);
        }
        if ("exit".equals(transition)) ExitNotifier.show(context);
    }
}
