package co.jym.contable;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Escucha las notificaciones de las apps que el usuario eligió (bancos, mensajes SMS, Gmail).
 * Si el texto parece un movimiento de dinero, lo guarda en una cola local y avisa con una
 * notificación propia para clasificarlo. No envía nada a internet.
 */
public class JymNotificationListener extends NotificationListenerService {
    static final String PREFS = "jym_detect";
    static final String CHANNEL = "pagos_detectados";
    private static final Pattern MONEY = Pattern.compile("(\\$|cop|COP|Cop)\\s?\\d");
    private static final Pattern AMOUNT = Pattern.compile("(?:\\$|COP|cop)\\s?([\\d][\\d.,]*)");
    private static final Pattern KEY = Pattern.compile(
        "compra|pago|pagaste|transfer|enviaste|env[ií]o|retiro|d[eé]bito|avance|recibiste|abono|consignaci|cobro|llave|bre-b|transacci|movimiento");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            String pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(getPackageName())) return;
            SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
            if (!sp.getBoolean("enabled", false)) return;
            Set<String> sources = sp.getStringSet("sources", new HashSet<String>());
            if (!sources.contains(pkg)) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle ex = n.extras;
            String title = str(ex.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(ex.getCharSequence(Notification.EXTRA_TEXT));
            String big = str(ex.getCharSequence(Notification.EXTRA_BIG_TEXT));
            String body = big.length() > text.length() ? big : text;
            String all = title + " " + body;
            if (!MONEY.matcher(all).find()) return;
            if (!KEY.matcher(all.toLowerCase(Locale.ROOT)).find()) return;

            long ts = sbn.getPostTime();
            String key = Integer.toHexString(all.hashCode());
            JSONArray q = new JSONArray(sp.getString("queue", "[]"));
            for (int i = 0; i < q.length(); i++) {
                JSONObject o = q.getJSONObject(i);
                if (key.equals(o.optString("key")) && Math.abs(ts - o.optLong("ts")) < 15 * 60 * 1000) return;
            }
            JSONObject o = new JSONObject();
            o.put("id", UUID.randomUUID().toString());
            o.put("key", key);
            o.put("ts", ts);
            o.put("pkg", pkg);
            o.put("app", appLabel(pkg));
            o.put("title", title);
            o.put("text", body);
            q.put(o);
            while (q.length() > 300) q.remove(0);
            sp.edit().putString("queue", q.toString()).apply();
            alert(o, all);
        } catch (Exception ignored) {
        }
    }

    private static String str(CharSequence c) {
        return c == null ? "" : c.toString();
    }

    private String appLabel(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    private void alert(JSONObject o, String all) throws Exception {
        Context ctx = getApplicationContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Pagos detectados", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Avisos para clasificar los movimientos detectados en tus bancos");
            nm.createNotificationChannel(ch);
        }
        Matcher m = AMOUNT.matcher(all);
        String monto = m.find() ? "$" + m.group(1).replaceAll("[.,]$", "") : "Un movimiento";
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra("jym_detect", o.getString("id"));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        int nid = Math.abs(o.getString("id").hashCode());
        PendingIntent pi = PendingIntent.getActivity(ctx, nid, i, flags);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_jym)
            .setColor(0xFF2F49D1)
            .setContentTitle(monto + " detectado en " + o.getString("app"))
            .setContentText("Toca para clasificarlo y registrarlo")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(o.optString("text") + "\nToca para clasificarlo y registrarlo."))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi);
        nm.notify(nid, b.build());
    }
}
