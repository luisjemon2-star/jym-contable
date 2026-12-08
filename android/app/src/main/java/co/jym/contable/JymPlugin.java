package co.jym.contable;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.MediaStore;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.annotation.ActivityCallback;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.File;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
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
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Jym")
public class JymPlugin extends Plugin {
    private PluginCall nfcCall;
    private String launchDetect;

    @Override
    public void load() {
        Activity a = getActivity();
        if (a != null && a.getIntent() != null && (addShared(a.getIntent()) || fromNotif(a.getIntent()))) a.setIntent(new Intent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (addShared(intent) || fromNotif(intent)) {
            JSObject d = new JSObject();
            d.put("id", launchDetect);
            notifyListeners("detectTap", d, true);
        }
    }

    // ---------- Leer facturas ----------
    /** Código QR de la factura electrónica, con el lector de Google (no necesita permiso de cámara). */
    @PluginMethod
    public void scanQr(PluginCall call) {
        try {
            GmsBarcodeScannerOptions opts = new GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE, Barcode.FORMAT_PDF417, Barcode.FORMAT_DATA_MATRIX)
                .enableAutoZoom()
                .build();
            GmsBarcodeScanner sc = GmsBarcodeScanning.getClient(getActivity(), opts);
            sc.startScan()
                .addOnSuccessListener(b -> {
                    JSObject r = new JSObject();
                    r.put("text", b.getRawValue() == null ? "" : b.getRawValue());
                    call.resolve(r);
                })
                .addOnCanceledListener(() -> call.reject("Cancelado", "cancel"))
                .addOnFailureListener(e -> call.reject(String.valueOf(e.getMessage()), "error"));
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "error");
        }
    }

    private Uri fotoUri;

    /** Foto de la factura con la cámara del celular; el texto se reconoce en el celular (ML Kit). */
    @PluginMethod
    public void scanFoto(PluginCall call) {
        try {
            File f = new File(getContext().getCacheDir(), "factura.jpg");
            fotoUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT, fotoUri);
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, i, "fotoResult");
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "error");
        }
    }

    @ActivityCallback
    private void fotoResult(PluginCall call, ActivityResult res) {
        if (call == null) return;
        if (res.getResultCode() != Activity.RESULT_OK) { call.reject("Cancelado", "cancel"); return; }
        try {
            InputImage img = InputImage.fromFilePath(getContext(), fotoUri);
            TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).process(img)
                .addOnSuccessListener(t -> {
                    JSObject r = new JSObject();
                    r.put("text", t.getText());
                    // Cada línea con sus 4 esquinas: la app rearma los renglones como en el papel
                    JSArray lines = new JSArray();
                    for (com.google.mlkit.vision.text.Text.TextBlock b : t.getTextBlocks()) {
                        for (com.google.mlkit.vision.text.Text.Line l : b.getLines()) {
                            android.graphics.Point[] cp = l.getCornerPoints();
                            if (cp == null || cp.length < 4) continue;
                            JSObject o = new JSObject();
                            o.put("t", l.getText());
                            JSArray pts = new JSArray();
                            for (android.graphics.Point q : cp) { JSArray xy = new JSArray(); xy.put(q.x); xy.put(q.y); pts.put(xy); }
                            o.put("p", pts);
                            lines.put(o);
                        }
                    }
                    r.put("lines", lines);
                    call.resolve(r);
                    try { new File(getContext().getCacheDir(), "factura.jpg").delete(); } catch (Exception ignored) {}
                })
                .addOnFailureListener(e -> call.reject(String.valueOf(e.getMessage()), "error"));
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "error");
        }
    }

    /** Toque en la notificación de un movimiento traído del correo. */
    private boolean fromNotif(Intent intent) {
        if (intent == null) return false;
        String id = intent.getStringExtra("jym_detect");
        if (id == null || id.isEmpty()) return false;
        launchDetect = id;
        return true;
    }

    /** Configura la revisión del correo en segundo plano: {url, desde, minutos}. minutos 0 la apaga. */
    @PluginMethod
    public void setCorreo(PluginCall call) {
        SharedPreferences.Editor e = prefs().edit();
        if (call.hasOption("url")) e.putString("correoUrl", call.getString("url", ""));
        if (call.hasOption("modo")) e.putString("correoModo", call.getString("modo", ""));
        if (call.hasOption("remitentes")) {
            try { e.putString("remitentes", call.getArray("remitentes", new JSArray()).toString()); } catch (Exception ignored) {}
        }
        if (call.hasOption("desde")) {
            long d = call.getLong("desde", 0L);
            if (d > prefs().getLong("correoDesde", 0L)) e.putLong("correoDesde", d);
        }
        if (call.hasOption("reset")) e.putLong("correoDesde", call.getLong("reset", 0L));
        e.apply();
        if (call.hasOption("minutos")) {
            int m = call.getInt("minutos", 0);
            if (prefs().getString("correoUrl", "").isEmpty() && !"imap".equals(prefs().getString("correoModo", ""))) m = 0;
            CorreoWorker.programar(getContext(), m);
        }
        call.resolve();
    }

    // ---------- Correo propio (IMAP con contraseña de aplicación) ----------
    @PluginMethod
    public void mailConnect(PluginCall call) {
        String email = call.getString("email", "").trim().toLowerCase();
        String pass = call.getString("password", "").replaceAll("\\s+", "");
        String host = call.getString("host", "");
        if (!email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+") || pass.isEmpty()) { call.reject("Escribe tu correo y la contraseña de aplicación", "datos"); return; }
        final String h = (host == null || host.trim().isEmpty()) ? MailReader.hostPara(email) : host.trim();
        new Thread(() -> {
            try {
                MailReader.conectar(getContext(), email, pass, h);
                JSObject r = new JSObject();
                r.put("email", email);
                r.put("host", h);
                call.resolve(r);
            } catch (javax.mail.AuthenticationFailedException e) {
                call.reject(String.valueOf(e.getMessage()), "auth");
            } catch (Exception e) {
                Throwable c = e;
                while (c.getCause() != null) c = c.getCause();
                String code = (c instanceof java.net.UnknownHostException) ? "host" : (c instanceof java.net.SocketTimeoutException || c instanceof java.net.ConnectException) ? "red" : "otro";
                call.reject(String.valueOf(c.getMessage()), code);
            }
        }).start();
    }

    @PluginMethod
    public void mailStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("email", MailReader.emailGuardado(getContext()));
        r.put("host", MailReader.hostGuardado(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void mailDisconnect(PluginCall call) {
        MailReader.olvidar(getContext());
        prefs().edit().remove("correoModo").remove("correoUrl").remove("avisados").apply();
        CorreoWorker.programar(getContext(), 0);
        call.resolve();
    }

    @PluginMethod
    public void mailFetch(PluginCall call) {
        long desde = call.getLong("desde", 0L);
        List<String> extra = new ArrayList<>();
        try { JSArray a = call.getArray("remitentes", new JSArray()); for (int i = 0; i < a.length(); i++) extra.add(a.getString(i)); } catch (Exception ignored) {}
        new Thread(() -> {
            try {
                JSONArray items = MailReader.leer(getContext(), desde, extra);
                JSObject r = new JSObject();
                r.put("items", new JSArray(items.toString()));
                call.resolve(r);
            } catch (javax.mail.AuthenticationFailedException e) {
                call.reject(String.valueOf(e.getMessage()), "auth");
            } catch (Exception e) {
                Throwable c = e;
                while (c.getCause() != null) c = c.getCause();
                call.reject(String.valueOf(c.getMessage()), (c instanceof java.net.UnknownHostException || c instanceof java.net.SocketTimeoutException || c instanceof java.net.ConnectException) ? "red" : "otro");
            }
        }).start();
    }

    /** Texto compartido desde un SMS, un correo o el aviso de un banco (menú Compartir → JyM Contable). */
    private boolean addShared(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return false;
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        try {
            JSONArray q = new JSONArray(prefs().getString("queue", "[]"));
            JSONObject o = new JSONObject();
            String id = UUID.randomUUID().toString();
            o.put("id", id);
            o.put("ts", System.currentTimeMillis());
            o.put("pkg", "compartido");
            o.put("app", "Compartido");
            o.put("title", subject == null ? "" : subject);
            o.put("text", text.length() > 2000 ? text.substring(0, 2000) : text);
            q.put(o);
            prefs().edit().putString("queue", q.toString()).apply();
            launchDetect = id;
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("jym_detect", android.content.Context.MODE_PRIVATE);
    }

    // ---------- Avisos compartidos (cola local) ----------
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
