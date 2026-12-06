package co.jym.contable;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.Constraints;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.NumberFormat;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Revisa cada cierto tiempo el script de correo del usuario (en su propia cuenta de Google)
 * y, si hay movimientos nuevos, los deja en la cola local y muestra una notificación.
 * No usa permisos sensibles: solo internet y notificaciones.
 */
public class CorreoWorker extends Worker {
    static final String PREFS = "jym_detect";
    static final String CANAL = "movimientos_banco";
    static final String TRABAJO = "jym_correo";

    public CorreoWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

    static void programar(Context ctx, int minutos) {
        WorkManager wm = WorkManager.getInstance(ctx);
        if (minutos <= 0) { wm.cancelUniqueWork(TRABAJO); return; }
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest r = new PeriodicWorkRequest.Builder(CorreoWorker.class, Math.max(15, minutos), TimeUnit.MINUTES)
            .setConstraints(c).build();
        wm.enqueueUniquePeriodicWork(TRABAJO, ExistingPeriodicWorkPolicy.UPDATE, r);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String url = sp.getString("correoUrl", "");
        boolean imap = "imap".equals(sp.getString("correoModo", ""));
        if (url.isEmpty() && !imap) return Result.success();
        long desde = sp.getLong("correoDesde", System.currentTimeMillis());
        try {
            JSONArray items;
            if (imap) {
                java.util.List<String> extra = new java.util.ArrayList<>();
                try { JSONArray a = new JSONArray(sp.getString("remitentes", "[]")); for (int i = 0; i < a.length(); i++) extra.add(a.getString(i)); } catch (Exception ignored) {}
                try {
                    items = MailReader.leer(ctx, desde, extra);
                } catch (javax.mail.AuthenticationFailedException e) {
                    sp.edit().putString("correoError", "auth").apply();
                    return Result.success(); // la contraseña cambió: no reintentar hasta que el usuario la actualice
                }
                sp.edit().remove("correoError").apply();
            } else {
                String sep = url.contains("?") ? "&" : "?";
                JSONObject r = new JSONObject(get(url + sep + "desde=" + desde));
                if (!r.optBoolean("ok")) return Result.success();
                items = r.optJSONArray("items");
            }
            if (items == null || items.length() == 0) return Result.success();
            JSONArray q = new JSONArray(sp.getString("queue", "[]"));
            Set<String> enCola = new HashSet<>();
            for (int i = 0; i < q.length(); i++) enCola.add(q.getJSONObject(i).optString("id"));
            Set<String> avisados = new HashSet<>(sp.getStringSet("avisados", new HashSet<>()));
            long max = desde;
            for (int i = 0; i < items.length(); i++) {
                JSONObject it = items.getJSONObject(i);
                String id = it.optString("id");
                max = Math.max(max, it.optLong("ts"));
                if (!enCola.contains(id)) { q.put(it); enCola.add(id); }
                if (!avisados.contains(id)) { avisar(ctx, it); avisados.add(id); }
            }
            if (avisados.size() > 300) avisados.clear();
            sp.edit().putString("queue", q.toString()).putLong("correoDesde", max).putStringSet("avisados", avisados).apply();
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }

    private static String get(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Accept", "application/json");
        // Apps Script responde con una redirección a googleusercontent.com
        int code = c.getResponseCode();
        if (code >= 300 && code < 400) {
            String loc = c.getHeaderField("Location");
            c.disconnect();
            return get(loc);
        }
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String l;
            while ((l = br.readLine()) != null) sb.append(l);
        }
        return sb.toString();
    }

    private static final Pattern MONTO = Pattern.compile("(?:\\$|COP)\\s?(\\d[\\d.,]*)");
    private static final Pattern MONTO2 = Pattern.compile("(?i)\\b(?:recibiste|enviaste|pagaste|compraste|transferiste|retiraste|valor(?: enviado| recibido)?:?)\\s*(?:por\\s*)?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d{4,})");
    private static final Pattern SALE = Pattern.compile("(?i)valor enviado|tu env[ií]o|enviaste|compraste|pagaste|transferiste|retiraste|compra por|pago (de|a|por)\\b");
    private static final Pattern ENTRA = Pattern.compile("(?i)recibi(ste|do|ó)|te (enviaron|consignaron)|abono|consignaci|ingreso|te lleg");

    static double monto(String t) {
        Matcher m = MONTO.matcher(t);
        String raw = m.find() ? m.group(1) : null;
        if (raw == null) { Matcher m2 = MONTO2.matcher(t); if (m2.find()) raw = m2.group(1); }
        if (raw == null) return 0;
        raw = raw.replaceAll("[.,]+$", "");
        int last = Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(','));
        try {
            if (last >= 0 && raw.length() - last - 1 == 2) return Double.parseDouble(raw.substring(0, last).replaceAll("[.,]", "") + "." + raw.substring(last + 1));
            return Double.parseDouble(raw.replaceAll("[.,]", ""));
        } catch (Exception e) { return 0; }
    }

    private static void avisar(Context ctx, JSONObject it) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        String texto = it.optString("text"), banco = it.optString("app", "Banco");
        double v = monto(texto);
        boolean sale = SALE.matcher(texto).find(), entra = !sale && ENTRA.matcher(texto).find();
        NumberFormat nf = NumberFormat.getNumberInstance(new Locale("es", "CO"));
        nf.setMaximumFractionDigits(0);
        String valor = v > 0 ? "$" + nf.format(v) : "";
        String titulo = entra ? "Te llegó " + valor + " · " + banco : (valor.isEmpty() ? "Nuevo movimiento · " + banco : "Salieron " + valor + " · " + banco);
        String cuerpo = texto.length() > 160 ? texto.substring(0, 160) + "…" : texto;

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Movimientos de tus bancos", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Pagos y dinero recibido que llegan al correo de tus bancos");
            ch.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("jym_detect", it.optString("id"));
        int nid = it.optString("id").hashCode();
        PendingIntent pi = PendingIntent.getActivity(ctx, nid, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // En la pantalla bloqueada no se muestra el valor ni el comercio
        NotificationCompat.Builder pub = new NotificationCompat.Builder(ctx, CANAL)
            .setSmallIcon(icono(ctx)).setContentTitle("JyM Contable").setContentText("Nuevo movimiento por clasificar");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CANAL)
            .setSmallIcon(icono(ctx))
            .setColor(0xFF2F49D1)
            .setContentTitle(titulo)
            .setContentText("Toca para clasificarlo")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(cuerpo + "\nToca para clasificarlo"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(pub.build())
            .setGroup("jym_mov")
            .setAutoCancel(true)
            .setContentIntent(pi);
        try { NotificationManagerCompat.from(ctx).notify(nid, b.build()); } catch (SecurityException ignored) {}
    }

    private static int icono(Context ctx) {
        int id = ctx.getResources().getIdentifier("ic_stat_jym", "drawable", ctx.getPackageName());
        return id != 0 ? id : ctx.getApplicationInfo().icon;
    }
}
