package co.jym.contable;

import android.content.Context;
import android.content.SharedPreferences;
import android.text.Html;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import com.sun.mail.imap.IMAPFolder;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.regex.Pattern;
import javax.mail.Address;
import javax.mail.Folder;
import javax.mail.Message;
import javax.mail.Multipart;
import javax.mail.Part;
import javax.mail.Session;
import javax.mail.Store;
import javax.mail.internet.InternetAddress;
import javax.mail.search.AndTerm;
import javax.mail.search.ComparisonTerm;
import javax.mail.search.FromStringTerm;
import javax.mail.search.OrTerm;
import javax.mail.search.ReceivedDateTerm;
import javax.mail.search.SearchTerm;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lee directamente (IMAP, solo lectura) los correos de alertas de los bancos en el buzón del usuario.
 * El correo y la contraseña de aplicación se guardan cifrados en el celular (Android Keystore)
 * y nunca se entregan a la parte web de la app.
 */
public class MailReader {
    /** Palabras del remitente que identifican bancos y billeteras de Colombia, con su nombre visible. */
    static final String[][] BANCOS = {
        {"bancolombia", "Bancolombia"}, {"bbva", "BBVA"}, {"nequi", "Nequi"}, {"daviplata", "Daviplata"},
        {"davivienda", "Davivienda"}, {"breb", "Bre-B"}, {"bancodebogota", "Banco de Bogotá"},
        {"bancodeoccidente", "Banco de Occidente"}, {"bancopopular", "Banco Popular"}, {"avvillas", "AV Villas"},
        {"colpatria", "Scotiabank Colpatria"}, {"scotiabank", "Scotiabank Colpatria"}, {"itau", "Itaú"},
        {"bancofalabella", "Banco Falabella"}, {"fundaciongruposocial", "Banco Caja Social"}, {"bancocajasocial", "Banco Caja Social"},
        {"lulobank", "Lulo Bank"}, {"nu.com.co", "Nu"}, {"nubank", "Nu"}, {"rappipay", "RappiPay"}, {"rappi.com", "RappiPay"},
        {"movii", "Movii"}, {"dale.com.co", "Dale"}, {"bancoagrario", "Banco Agrario"}, {"bancow", "Banco W"},
        {"pibank", "Pibank"}, {"serfinanza", "Serfinanza"}, {"finandina", "Finandina"}, {"bancoomeva", "Bancoomeva"},
        {"bancamia", "Bancamía"}, {"mibanco", "Mibanco"}, {"tuya", "Tuya"}, {"confiar", "Confiar"}, {"coltefinanciera", "Coltefinanciera"},
    };
    private static final Pattern ES_MOVIMIENTO = Pattern.compile("(?i)compr|pag[oóa]|transfer|env[ií]|recibi|retir|avance|abono|consignaci|bre-b|llave|d[eé]bito|movimiento|transacci");
    private static final Pattern ES_PUBLICIDAD = Pattern.compile("(?i)promoci|oferta|sorteo|\\bgana\\b|descubre|beneficio|extracto|actualiza tus datos|encuesta|preaprobad|invitaci|black friday|cyber|c[oó]digo de (verificaci|seguridad)|clave din[aá]mica");

    static SharedPreferences sec(Context c) throws Exception {
        MasterKey k = new MasterKey.Builder(c).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build();
        return EncryptedSharedPreferences.create(c, "jym_mail", k,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
    }

    static String hostPara(String email) {
        String d = email.substring(email.indexOf('@') + 1).toLowerCase(Locale.ROOT);
        if (d.equals("gmail.com") || d.equals("googlemail.com")) return "imap.gmail.com";
        if (d.startsWith("yahoo.") || d.startsWith("ymail.") || d.startsWith("rocketmail.")) return "imap.mail.yahoo.com";
        if (d.equals("icloud.com") || d.equals("me.com") || d.equals("mac.com")) return "imap.mail.me.com";
        if (d.equals("outlook.com") || d.equals("hotmail.com") || d.equals("live.com") || d.startsWith("outlook.") || d.startsWith("hotmail.")) return "outlook.office365.com";
        if (d.equals("aol.com")) return "imap.aol.com";
        if (d.equals("zoho.com")) return "imap.zoho.com";
        return "imap." + d; // correos de empresa: se puede cambiar en la app
    }

    static Store abrir(String host, String email, String pass) throws Exception {
        Properties p = new Properties();
        p.put("mail.store.protocol", "imaps");
        p.put("mail.imaps.host", host);
        p.put("mail.imaps.port", "993");
        p.put("mail.imaps.ssl.enable", "true");
        p.put("mail.imaps.ssl.checkserveridentity", "true");
        p.put("mail.imaps.connectiontimeout", "20000");
        p.put("mail.imaps.timeout", "40000");
        p.put("mail.imaps.partialfetch", "false");
        Session s = Session.getInstance(p);
        Store st = s.getStore("imaps");
        st.connect(host, 993, email, pass);
        return st;
    }

    /** Gmail guarda todo en la carpeta con atributo \All (Todos); así se leen también los correos archivados o filtrados. */
    static Folder carpeta(Store st) throws Exception {
        try {
            for (Folder f : st.getDefaultFolder().list("*")) {
                if (f instanceof IMAPFolder && Arrays.asList(((IMAPFolder) f).getAttributes()).contains("\\All")) return f;
            }
        } catch (Exception ignored) {}
        return st.getFolder("INBOX");
    }

    /** Prueba la conexión; si funciona, guarda los datos cifrados. Lanza la excepción del servidor si no. */
    static void conectar(Context c, String email, String pass, String host) throws Exception {
        Store st = abrir(host, email, pass);
        try {
            Folder f = carpeta(st);
            f.open(Folder.READ_ONLY);
            f.close(false);
        } finally {
            st.close();
        }
        sec(c).edit().putString("email", email).putString("pass", pass).putString("host", host).apply();
    }

    static String emailGuardado(Context c) {
        try { return sec(c).getString("email", ""); } catch (Exception e) { return ""; }
    }

    static String hostGuardado(Context c) {
        try { return sec(c).getString("host", ""); } catch (Exception e) { return ""; }
    }

    static void olvidar(Context c) {
        try { sec(c).edit().clear().apply(); } catch (Exception ignored) {}
        c.getSharedPreferences("jym_mail", Context.MODE_PRIVATE).edit().clear().apply();
    }

    /** Devuelve los correos de bancos recibidos después de "desde" (máx. 30 días atrás). */
    static JSONArray leer(Context c, long desde, List<String> extra) throws Exception {
        SharedPreferences s = sec(c);
        String email = s.getString("email", ""), pass = s.getString("pass", ""), host = s.getString("host", "");
        JSONArray out = new JSONArray();
        if (email.isEmpty() || pass.isEmpty()) return out;
        long piso = System.currentTimeMillis() - 30L * 24 * 3600 * 1000;
        long d0 = Math.max(desde, piso);
        List<String> rem = new ArrayList<>();
        for (String[] b : BANCOS) rem.add(b[0]);
        if (extra != null) for (String x : extra) if (x != null && !x.trim().isEmpty()) rem.add(x.trim().toLowerCase(Locale.ROOT));
        SearchTerm[] de = new SearchTerm[rem.size()];
        for (int i = 0; i < rem.size(); i++) de[i] = new FromStringTerm(rem.get(i));
        SearchTerm t = new AndTerm(new ReceivedDateTerm(ComparisonTerm.GE, new Date(d0 - 24L * 3600 * 1000)), new OrTerm(de));

        Store st = abrir(host, email, pass);
        try {
            Folder f = carpeta(st);
            f.open(Folder.READ_ONLY);
            Message[] ms = f.search(t);
            int ini = Math.max(0, ms.length - 100);
            for (int i = ini; i < ms.length; i++) {
                Message m = ms[i];
                Date fecha = m.getReceivedDate() != null ? m.getReceivedDate() : m.getSentDate();
                if (fecha == null || fecha.getTime() <= desde) continue;
                String deTxt = remitente(m).toLowerCase(Locale.ROOT);
                String banco = null;
                for (String[] b : BANCOS) if (deTxt.contains(b[0])) { banco = b[1]; break; }
                if (banco == null) banco = nombreRemitente(m);
                String asunto = m.getSubject() == null ? "" : m.getSubject();
                String texto = limpiar(texto(m));
                if (texto.length() > 1500) texto = texto.substring(0, 1500);
                if (!texto.matches("(?s).*\\d.*") || !ES_MOVIMIENTO.matcher(asunto + " " + texto).find() || ES_PUBLICIDAD.matcher(asunto).find()) continue;
                String[] mid = m.getHeader("Message-ID");
                JSONObject o = new JSONObject();
                o.put("id", "m" + hash((mid != null && mid.length > 0 ? mid[0] : "") + fecha.getTime() + asunto));
                o.put("ts", fecha.getTime());
                o.put("app", banco);
                o.put("pkg", "correo");
                o.put("title", asunto);
                o.put("text", texto);
                out.put(o);
            }
            f.close(false);
        } finally {
            st.close();
        }
        return out;
    }

    private static String remitente(Message m) {
        try {
            Address[] a = m.getFrom();
            return a == null ? "" : InternetAddress.toString(a);
        } catch (Exception e) { return ""; }
    }

    private static String nombreRemitente(Message m) {
        try {
            Address[] a = m.getFrom();
            if (a != null && a.length > 0 && a[0] instanceof InternetAddress) {
                InternetAddress ia = (InternetAddress) a[0];
                return ia.getPersonal() != null ? ia.getPersonal() : ia.getAddress();
            }
        } catch (Exception ignored) {}
        return "Correo";
    }

    /** Texto del correo: prefiere text/plain; si solo hay HTML, lo convierte a texto. */
    static String texto(Part p) throws Exception {
        if (p.isMimeType("text/plain")) return String.valueOf(p.getContent());
        if (p.isMimeType("text/html")) return deHtml(String.valueOf(p.getContent()));
        if (p.isMimeType("multipart/*")) {
            Multipart mp = (Multipart) p.getContent();
            String html = null;
            for (int i = 0; i < mp.getCount(); i++) {
                Part b = mp.getBodyPart(i);
                if (Part.ATTACHMENT.equalsIgnoreCase(b.getDisposition())) continue;
                if (b.isMimeType("text/plain")) { String s = String.valueOf(b.getContent()); if (!s.trim().isEmpty()) return s; }
                else if (b.isMimeType("text/html") && html == null) html = deHtml(String.valueOf(b.getContent()));
                else if (b.isMimeType("multipart/*")) { String s = texto(b); if (!s.trim().isEmpty()) return s; }
            }
            return html == null ? "" : html;
        }
        return "";
    }

    static String deHtml(String h) {
        h = h.replaceAll("(?is)<(style|script|head)[^>]*>.*?</\\1>", " ");
        h = h.replaceAll("(?i)<br\\s*/?>|</(p|div|tr|td|li|h\\d)>", "\n");
        return Html.fromHtml(h, Html.FROM_HTML_MODE_LEGACY).toString();
    }

    static String limpiar(String s) {
        return s.replace(' ', ' ').replaceAll("￼", " ").replaceAll("https?://\\S+", " ").replaceAll("\\s+", " ").trim();
    }

    private static String hash(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-1").digest(s.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 10; i++) sb.append(String.format("%02x", d[i]));
            return sb.toString();
        } catch (Exception e) { return Integer.toHexString(s.hashCode()); }
    }
}
