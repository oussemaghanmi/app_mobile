package tn.croncare.app.zones;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Réglages de la surveillance des zones (#119, ADR-0021), dans le stockage PRIVÉ de l'application : adresse du projet,
 * clé anon publique, clé de surveillance (capacité unique : ouvrir ou fermer un événement de zone), zones actives et
 * textes de la notification. Aucune session, aucune position n'est gardée ici.
 */
final class ZoneStore {

    private static final String PREFS = "croncare.zones";

    static final class Zone {

        final String id;
        final double lat;
        final double lng;
        final float radius;

        Zone(String id, double lat, double lng, float radius) {
            this.id = id;
            this.lat = lat;
            this.lng = lng;
            this.radius = radius;
        }
    }

    private ZoneStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void saveConfig(Context ctx, String url, String anonKey, String key, String exitTitle, String exitBody,
        String channelName) {
        prefs(ctx)
            .edit()
            .putString("url", url)
            .putString("anonKey", anonKey)
            .putString("key", key)
            .putString("exitTitle", exitTitle)
            .putString("exitBody", exitBody)
            .putString("channelName", channelName)
            .apply();
    }

    static boolean isConfigured(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return p.getString("key", null) != null && p.getString("url", null) != null;
    }

    static String get(Context ctx, String name) {
        return prefs(ctx).getString(name, null);
    }

    static void saveZones(Context ctx, List<Zone> zones) {
        JSONArray arr = new JSONArray();
        try {
            for (Zone z : zones) {
                arr.put(new JSONObject().put("id", z.id).put("lat", z.lat).put("lng", z.lng).put("radius", z.radius));
            }
        } catch (JSONException e) {
            // valeurs numériques finies : ne se produit pas
        }
        prefs(ctx).edit().putString("zones", arr.toString()).apply();
    }

    static List<Zone> zones(Context ctx) {
        List<Zone> out = new ArrayList<>();
        String raw = prefs(ctx).getString("zones", null);
        if (raw == null) return out;
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                out.add(new Zone(o.getString("id"), o.getDouble("lat"), o.getDouble("lng"), (float) o.getDouble("radius")));
            }
        } catch (JSONException e) {
            out.clear();
        }
        return out;
    }

    static void clear(Context ctx) {
        prefs(ctx).edit().clear().apply();
    }
}
