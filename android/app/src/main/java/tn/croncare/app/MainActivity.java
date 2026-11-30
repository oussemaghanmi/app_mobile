package tn.croncare.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import tn.croncare.app.fiabilite.ReliabilityPlugin;
import tn.croncare.app.mesures.HealthConnectPlugin;
import tn.croncare.app.sos.SosLocationPlugin;
import tn.croncare.app.zones.ZoneMonitorPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Extensions natives propres à CronCare, enregistrées avant l'initialisation du pont.
        registerPlugin(SosLocationPlugin.class);
        registerPlugin(ReliabilityPlugin.class);
        registerPlugin(ZoneMonitorPlugin.class);
        registerPlugin(HealthConnectPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
