package tn.croncare.app.sos;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import tn.croncare.app.MainActivity;
import tn.croncare.app.R;

/**
 * Service d'avant-plan de type « position » (#139) : garde le suivi actif quand l'écran se verrouille pendant une
 * alerte SOS, avec une notification permanente visible. S'arrête quand la personne arrête l'alerte.
 * Utilise LocationManager (pas de dépendance aux services Google).
 */
public class SosLocationService extends Service implements LocationListener {

    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_CHANNEL = "channelName";
    private static final String CHANNEL_ID = "croncare_sos_location";
    // Distinct des identifiants des rappels et de la vérification « Allez-vous bien ? ».
    private static final int NOTIFICATION_ID = 2_000_000_101;
    /** Intervalle entre deux positions demandées au système (le JS limite déjà l'envoi à une toutes les 20 s). */
    private static final long MIN_TIME_MS = 10_000L;

    private LocationManager locationManager;
    private boolean listening = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String body = intent != null ? intent.getStringExtra(EXTRA_BODY) : null;
        String channelName = intent != null ? intent.getStringExtra(EXTRA_CHANNEL) : null;
        createChannel(channelName == null || channelName.isEmpty() ? "SOS" : channelName);

        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(content)
            .build();

        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0
            );
        } catch (RuntimeException e) {
            SosLocationPlugin.emitError("unavailable");
            stopSelf();
            return START_NOT_STICKY;
        }
        startListening();
        // Pas de redémarrage automatique : une alerte arrêtée par le système ne doit pas reprendre en silence.
        return START_NOT_STICKY;
    }

    private void createChannel(String name) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, name, NotificationManager.IMPORTANCE_HIGH);
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
    }

    private void startListening() {
        if (listening) return;
        locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (locationManager == null) {
            fail("unavailable");
            return;
        }
        boolean any = false;
        try {
            for (String provider : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER }) {
                if (locationManager.isProviderEnabled(provider)) {
                    locationManager.requestLocationUpdates(provider, MIN_TIME_MS, 0f, this, Looper.getMainLooper());
                    any = true;
                }
            }
        } catch (SecurityException e) {
            fail("denied");
            return;
        } catch (IllegalArgumentException e) {
            // fournisseur absent sur cet appareil : on garde ceux qui ont répondu
        }
        if (!any) {
            fail("unavailable");
            return;
        }
        listening = true;
    }

    private void fail(String code) {
        SosLocationPlugin.emitError(code);
        stopSelf();
    }

    @Override
    public void onLocationChanged(@NonNull Location location) {
        SosLocationPlugin.emitPosition(location);
    }

    // Méthodes abstraites avant Android 11 : les implémenter évite une erreur sur les anciens appareils.
    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(@NonNull String provider) {}

    @Override
    public void onProviderDisabled(@NonNull String provider) {}

    @Override
    public void onDestroy() {
        if (locationManager != null && listening) locationManager.removeUpdates(this);
        listening = false;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
