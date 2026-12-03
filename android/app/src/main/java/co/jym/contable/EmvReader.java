package co.jym.contable;

import android.nfc.tech.IsoDep;
import java.io.ByteArrayOutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * Lee una tarjeta sin contacto (EMV) solo para identificarla: devuelve la franquicia y los
 * últimos 4 dígitos. El número completo se descarta en memoria y nunca se guarda ni se envía.
 * No es posible pagar con estos datos: las llaves del chip no salen de la tarjeta.
 */
public class EmvReader {
    public static class Result {
        public String last4;
        public String brand;
    }

    private static final String[][] AIDS = {
        {"A0000000031010", "Visa"}, {"A0000000032010", "Visa Electron"}, {"A0000000041010", "Mastercard"},
        {"A0000000043060", "Maestro"}, {"A00000002501", "American Express"}, {"A0000001523010", "Discover"}
    };

    public static Result read(IsoDep iso) throws Exception {
        iso.connect();
        iso.setTimeout(5000);
        try {
            List<String> aids = new ArrayList<>();
            byte[] ppse = iso.transceive(select("2PAY.SYS.DDF01".getBytes("US-ASCII")));
            if (ok(ppse)) for (byte[] a : findAll(body(ppse), 0x4F)) aids.add(hex(a));
            for (String[] k : AIDS) if (!aids.contains(k[0])) aids.add(k[0]);
            for (String aid : aids) {
                byte[] r = iso.transceive(select(unhex(aid)));
                if (!ok(r)) continue;
                Result res = new Result();
                res.brand = brand(aid);
                String pan = panFrom(body(r));
                if (pan == null) {
                    byte[] pdol = find(body(r), 0x9F38);
                    byte[] gpo = iso.transceive(gpo(pdol));
                    if (ok(gpo)) {
                        byte[] g = body(gpo);
                        pan = panFrom(g);
                        if (pan == null) pan = readAfl(iso, afl(g));
                    }
                }
                if (pan == null) pan = brute(iso);
                if (pan != null && pan.length() >= 4) {
                    res.last4 = pan.substring(pan.length() - 4);
                    return res;
                }
            }
            return null;
        } finally {
            try { iso.close(); } catch (Exception ignored) {}
        }
    }

    private static String brand(String aid) {
        for (String[] k : AIDS) if (aid.startsWith(k[0])) return k[1];
        if (aid.startsWith("A000000003")) return "Visa";
        if (aid.startsWith("A000000004")) return "Mastercard";
        return "Tarjeta";
    }

    private static byte[] select(byte[] name) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(0x00); o.write(0xA4); o.write(0x04); o.write(0x00); o.write(name.length);
        o.write(name, 0, name.length); o.write(0x00);
        return o.toByteArray();
    }

    private static byte[] gpo(byte[] pdol) {
        byte[] data = pdolData(pdol);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(0x80); o.write(0xA8); o.write(0x00); o.write(0x00); o.write(data.length + 2);
        o.write(0x83); o.write(data.length); o.write(data, 0, data.length); o.write(0x00);
        return o.toByteArray();
    }

    // Llena el PDOL con valores de terminal genéricos (monto 0, Colombia, fecha de hoy)
    private static byte[] pdolData(byte[] pdol) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        if (pdol == null) return o.toByteArray();
        int i = 0;
        while (i < pdol.length) {
            int tag = pdol[i++] & 0xFF;
            if ((tag & 0x1F) == 0x1F) { tag = (tag << 8) | (pdol[i++] & 0xFF); while ((tag & 0x80) != 0 && i < pdol.length && (pdol[i - 1] & 0x80) != 0) { tag = (tag << 8) | (pdol[i++] & 0xFF); } }
            if (i >= pdol.length) break;
            int len = pdol[i++] & 0xFF;
            byte[] v = new byte[len];
            byte[] src = null;
            switch (tag) {
                case 0x9F66: src = new byte[]{0x36, 0x00, 0x40, 0x00}; break;
                case 0x9F1A: case 0x5F2A: src = new byte[]{0x01, 0x70}; break;
                case 0x9A: src = unhex(new SimpleDateFormat("yyMMdd", Locale.US).format(new Date())); break;
                case 0x9F37: src = new byte[len]; new Random().nextBytes(src); break;
                case 0x9F35: src = new byte[]{0x22}; break;
                default: break;
            }
            if (src != null) System.arraycopy(src, 0, v, Math.max(0, len - src.length), Math.min(len, src.length));
            o.write(v, 0, len);
        }
        return o.toByteArray();
    }

    private static byte[] afl(byte[] gpo) {
        byte[] a = find(gpo, 0x94);
        if (a != null) return a;
        if (gpo.length > 4 && (gpo[0] & 0xFF) == 0x80) {
            int len = gpo[1] & 0xFF;
            if (len > 2 && gpo.length >= 2 + len) {
                byte[] r = new byte[len - 2];
                System.arraycopy(gpo, 4, r, 0, len - 2);
                return r;
            }
        }
        return null;
    }

    private static String readAfl(IsoDep iso, byte[] afl) throws Exception {
        if (afl == null) return null;
        for (int i = 0; i + 3 < afl.length; i += 4) {
            int sfi = (afl[i] & 0xFF) >> 3, first = afl[i + 1] & 0xFF, last = afl[i + 2] & 0xFF;
            for (int rec = first; rec <= last && rec > 0; rec++) {
                byte[] r = iso.transceive(new byte[]{0x00, (byte) 0xB2, (byte) rec, (byte) ((sfi << 3) | 4), 0x00});
                if (ok(r)) { String p = panFrom(body(r)); if (p != null) return p; }
            }
        }
        return null;
    }

    private static String brute(IsoDep iso) throws Exception {
        for (int sfi = 1; sfi <= 4; sfi++)
            for (int rec = 1; rec <= 5; rec++) {
                byte[] r = iso.transceive(new byte[]{0x00, (byte) 0xB2, (byte) rec, (byte) ((sfi << 3) | 4), 0x00});
                if (ok(r)) { String p = panFrom(body(r)); if (p != null) return p; }
            }
        return null;
    }

    private static String panFrom(byte[] data) {
        byte[] pan = find(data, 0x5A);
        if (pan != null) return hex(pan).replace("F", "");
        byte[] t2 = find(data, 0x57);
        if (t2 != null) { String s = hex(t2); int d = s.indexOf('D'); if (d > 0) return s.substring(0, d); }
        return null;
    }

    private static boolean ok(byte[] r) {
        return r != null && r.length >= 2 && (r[r.length - 2] & 0xFF) == 0x90 && r[r.length - 1] == 0x00;
    }

    private static byte[] body(byte[] r) {
        byte[] b = new byte[Math.max(0, r.length - 2)];
        System.arraycopy(r, 0, b, 0, b.length);
        return b;
    }

    // ---- TLV ----
    private static byte[] find(byte[] data, int want) {
        List<byte[]> l = new ArrayList<>();
        walk(data, want, l, true);
        return l.isEmpty() ? null : l.get(0);
    }

    private static List<byte[]> findAll(byte[] data, int want) {
        List<byte[]> l = new ArrayList<>();
        walk(data, want, l, false);
        return l;
    }

    private static void walk(byte[] d, int want, List<byte[]> out, boolean first) {
        int i = 0;
        while (i < d.length) {
            if ((d[i] & 0xFF) == 0x00 || (d[i] & 0xFF) == 0xFF) { i++; continue; }
            int start = i;
            int tag = d[i++] & 0xFF;
            boolean constructed = (tag & 0x20) != 0;
            if ((tag & 0x1F) == 0x1F) {
                if (i >= d.length) return;
                tag = (tag << 8) | (d[i] & 0xFF);
                while ((d[i] & 0x80) != 0 && i + 1 < d.length) { i++; tag = (tag << 8) | (d[i] & 0xFF); }
                i++;
            }
            if (i >= d.length) return;
            int len = d[i++] & 0xFF;
            if (len == 0x81) { if (i >= d.length) return; len = d[i++] & 0xFF; }
            else if (len == 0x82) { if (i + 1 >= d.length) return; len = ((d[i] & 0xFF) << 8) | (d[i + 1] & 0xFF); i += 2; }
            if (i + len > d.length || len < 0) return;
            byte[] v = new byte[len];
            System.arraycopy(d, i, v, 0, len);
            if (tag == want) { out.add(v); if (first) return; }
            if (constructed) { walk(v, want, out, first); if (first && !out.isEmpty()) return; }
            i += len;
            if (i <= start) return;
        }
    }

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02X", x));
        return s.toString();
    }

    static byte[] unhex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        return b;
    }
}
