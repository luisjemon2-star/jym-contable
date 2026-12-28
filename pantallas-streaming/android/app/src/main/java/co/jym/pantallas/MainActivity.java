package co.jym.pantallas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.IOException;

/** Muestra la tienda. Los archivos de la carpeta web van dentro del APK y se sirven en una dirección segura propia. */
public class MainActivity extends Activity {
    // Dominio que Google reserva para archivos locales de una app: nunca sale a internet.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ELEGIR_ARCHIVO = 1;
    private WebView web;
    private ValueCallback<Uri[]> archivo;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        int fondo = Color.rgb(6, 10, 24);
        FrameLayout raiz = new FrameLayout(this);
        raiz.setBackgroundColor(fondo);
        web = new WebView(this);
        web.setBackgroundColor(fondo);
        raiz.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        // Deja libres la barra de estado, la de navegación y el teclado.
        raiz.setOnApplyWindowInsetsListener((v, in) -> {
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String ruta = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
                if (ruta.isEmpty()) ruta = "index.html";
                try {
                    return new WebResourceResponse(tipo(ruta), "utf-8", getAssets().open(ruta));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "No encontrado", null, null);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                // WhatsApp, Netflix, Disney+ y demás enlaces se abren fuera de la app.
                String e = u.getScheme();
                if ("https".equals(e) || "http".equals(e) || "tel".equals(e) || "mailto".equals(e) || "whatsapp".equals(e)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    } catch (ActivityNotFoundException x) {
                        Toast.makeText(MainActivity.this, R.string.sin_app, Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (archivo != null) archivo.onReceiveValue(null);
                archivo = cb;
                try {
                    startActivityForResult(p.createIntent(), ELEGIR_ARCHIVO);
                    return true;
                } catch (ActivityNotFoundException e) {
                    archivo = null;
                    return false;
                }
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String tipo(String ruta) {
        if (ruta.endsWith(".html")) return "text/html";
        if (ruta.endsWith(".js")) return "text/javascript";
        if (ruta.endsWith(".png")) return "image/png";
        if (ruta.endsWith(".svg")) return "image/svg+xml";
        return "application/json";
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        super.onActivityResult(pedido, resultado, datos);
        if (pedido != ELEGIR_ARCHIVO || archivo == null) return;
        archivo.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, datos));
        archivo = null;
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.atras&&window.atras())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
