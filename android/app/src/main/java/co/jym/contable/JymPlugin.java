package co.jym.contable;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Jym")
public class JymPlugin extends Plugin {
    private PluginCall nfcCall;
    private String launchDetect;

    @Override
    public void load() {
        Activity a = getActivity();
        if (a != null && a.getIntent() != null) launchDetect = a.getIntent().getStringExtra("jym_detect");
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        String id = intent.getStringExtra("jym_detect");
        if (id != null) {
            launchDetect = id;
            JSObject d = new JSObject();
            d.put("id", id);
            notifyListeners("detectTap", d, true);
        }
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(JymNotificationListener.PREFS, android.content.Context.MODE_PRIVATE);
    }

    // ---------- Detección de pagos ----------
    @PluginMethod
    public void detectStatus(PluginCall call) {
        Set<String> enabled = NotificationManagerCompat.getEnabledListenerPackages(getContext());
        JSObject r = new JSObject();
        r.put("permission", enabled.contains(getContext().getPackageName()));
        r.put("enabled", prefs().getBoolean("enabled", false));
        r.put("sources", new JSArray(new ArrayList<>(prefs().getStringSet("sources", new HashSet<String>()))));
        call.resolve(r);
    }

    @PluginMethod
    public void openListenerSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void setDetect(PluginCall call) {
        try {
            Set<String> s = new HashSet<>();
            JSArray arr = call.getArray("sources", new JSArray());
            for (int i = 0; i < arr.length(); i++) s.add(arr.getString(i));
            prefs().edit().putBoolean("enabled", call.getBoolean("enabled", false)).putStringSet("sources", s).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("items", new JSArray(prefs().getString("queue", "[]")));
            r.put("launch", launchDetect);
            launchDetect = null;
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void clearPending(PluginCall call) {
        try {
            JSArray ids = call.getArray("ids", new JSArray());
            Set<String> del = new HashSet<>();
            for (int i = 0; i < ids.length(); i++) del.add(ids.getString(i));
            JSONArray q = new JSONArray(prefs().getString("queue", "[]")), out = new JSONArray();
            for (int i = 0; i < q.length(); i++) { JSONObject o = q.getJSONObject(i); if (!del.contains(o.optString("id"))) out.put(o); }
            prefs().edit().putString("queue", out.toString()).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    // ---------- Apps instaladas (para elegir bancos y abrirlos) ----------
    @PluginMethod
    public void listApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> l = pm.queryIntentActivities(i, 0);
        List<JSObject> apps = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo ri : l) {
            String pkg = ri.activityInfo.packageName;
            if (seen.contains(pkg) || pkg.equals(getContext().getPackageName())) continue;
            seen.add(pkg);
            JSObject o = new JSObject();
            o.put("pkg", pkg);
            o.put("label", ri.loadLabel(pm).toString());
            apps.add(o);
        }
        Collections.sort(apps, (x, y) -> x.getString("label", "").compareToIgnoreCase(y.getString("label", "")));
        JSArray arr = new JSArray();
        for (JSObject o : apps) arr.put(o);
        JSObject r = new JSObject();
        r.put("apps", arr);
        call.resolve(r);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("pkg");
        Intent i = pkg == null ? null : getContext().getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) { call.reject("La app no está instalada"); return; }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    // ---------- NFC: identificar la tarjeta (solo franquicia y últimos 4) ----------
    @PluginMethod
    public void nfcStatus(PluginCall call) {
        NfcAdapter n = NfcAdapter.getDefaultAdapter(getContext());
        JSObject r = new JSObject();
        r.put("available", n != null);
        r.put("enabled", n != null && n.isEnabled());
        call.resolve(r);
    }

    @PluginMethod
    public void readCard(PluginCall call) {
        NfcAdapter n = NfcAdapter.getDefaultAdapter(getContext());
        if (n == null) { call.reject("Este celular no tiene NFC"); return; }
        if (!n.isEnabled()) { call.reject("Activa el NFC en los ajustes del celular"); return; }
        Activity act = getActivity();
        nfcCall = call;
        n.enableReaderMode(act, (Tag tag) -> {
            PluginCall c = nfcCall;
            nfcCall = null;
            try {
                IsoDep iso = IsoDep.get(tag);
                if (iso == null) throw new Exception("No es una tarjeta bancaria sin contacto");
                EmvReader.Result res = EmvReader.read(iso);
                if (res == null || res.last4 == null) throw new Exception("No se pudo leer la tarjeta. Intenta de nuevo sin moverla.");
                JSObject r = new JSObject();
                r.put("last4", res.last4);
                r.put("brand", res.brand);
                if (c != null) c.resolve(r);
            } catch (Exception e) {
                if (c != null) c.reject(e.getMessage());
            } finally {
                try { n.disableReaderMode(act); } catch (Exception ignored) {}
            }
        }, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS, null);
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (nfcCall == call) {
                nfcCall = null;
                try { n.disableReaderMode(act); } catch (Exception ignored) {}
                call.reject("Tiempo agotado: no se detectó ninguna tarjeta");
            }
        }, 30000);
    }

    @PluginMethod
    public void stopCard(PluginCall call) {
        NfcAdapter n = NfcAdapter.getDefaultAdapter(getContext());
        if (n != null) try { n.disableReaderMode(getActivity()); } catch (Exception ignored) {}
        if (nfcCall != null) { nfcCall.reject("Cancelado"); nfcCall = null; }
        call.resolve();
    }

    // ---------- Biometría (huella / rostro según el celular) ----------
    @PluginMethod
    public void biometryStatus(PluginCall call) {
        BiometricManager bm = BiometricManager.from(getContext());
        JSObject r = new JSObject();
        r.put("strong", bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS);
        r.put("weak", bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS);
        PackageManager pm = getContext().getPackageManager();
        r.put("face", pm.hasSystemFeature(PackageManager.FEATURE_FACE));
        r.put("fingerprint", pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT));
        call.resolve(r);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        String title = call.getString("title", "Desbloquear JyM Contable");
        String neg = call.getString("negative", "Usar PIN");
        getActivity().runOnUiThread(() -> {
            try {
                FragmentActivity fa = (FragmentActivity) getActivity();
                BiometricPrompt p = new BiometricPrompt(fa, ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        JSObject r = new JSObject();
                        r.put("ok", true);
                        call.resolve(r);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence msg) {
                        call.reject(msg.toString(), String.valueOf(code));
                    }
                });
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle("Usa tu huella o tu rostro")
                    .setNegativeButtonText(neg)
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
                    .build();
                p.authenticate(info);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    // Oculta el contenido en "apps recientes" (también bloquea capturas de pantalla)
    @PluginMethod
    public void setSecure(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }
}
