package tr.gov.kurum.kdys.kiosk;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * KDYS Android TV & Tablet Native Kiosk Uygulaması
 * - Otomatik Sunucu IP Keşfi (/api/screens/discover paralel /24 tarayıcı)
 * - Gerçek Donanım MAC Adresi / Kalıcı Cihaz MAC Eşleştirmesi (?mac=XX:XX...)
 * - Acil Durum Sabit Cihaz Kodu Modu (?device=KDYS-DINE-01)
 * - Sol üst köşeye 5 dokunuş veya Kumanda MENU tuşu ile 1453 PIN Korumalı Yönetici Menüsü
 * - Tam Ekran Immersive Kiosk & Ekran Uyku Önleyici (FLAG_KEEP_SCREEN_ON)
 */
public class MainActivity extends Activity {

    private static final String PREFS_NAME = "KdysKioskPrefs";
    private static final String KEY_SERVER_IP = "server_ip";
    private static final String KEY_PIN = "kiosk_pin";
    private static final String KEY_MAC = "hardware_mac";
    private static final String KEY_MODE = "connection_mode"; // AUTO_MAC veya FIXED_DEVICE
    private static final String KEY_FIXED_CODE = "fixed_device_code";

    private WebView webView;
    private SharedPreferences prefs;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private int cornerTapCount = 0;
    private long lastTapTime = 0;
    private boolean isDiscovering = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Ekranın kapanmasını ve uykuya geçmesini engelle
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_FULLSCREEN |
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD |
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);

        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        enableImmersiveFullscreen();

        FrameLayout rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#070b14"));

        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);

        webView.setBackgroundColor(Color.parseColor("#070b14"));
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    // Ana sayfa yüklenemediyse sunucu IP'si değişmiş olabilir -> Otomatik ağ taraması başlat!
                    triggerAutoDiscoveryAndLoad(true);
                }
            }
        });

        // Sol üst köşeye 5 dokunuş algılayıcı (PIN menüsünü açar)
        webView.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_DOWN) {
                int w = v.getWidth();
                int h = v.getHeight();
                if (event.getX() < w * 0.20f && event.getY() < h * 0.20f) {
                    long now = System.currentTimeMillis();
                    if (now - lastTapTime > 2500) {
                        cornerTapCount = 0;
                    }
                    cornerTapCount++;
                    lastTapTime = now;
                    if (cornerTapCount >= 5) {
                        cornerTapCount = 0;
                        showPinDialog();
                    }
                }
            }
            return false;
        });

        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(rootLayout);

        // Başlangıçta sunucu IP'sini doğrula / keşfet ve yayını başlat
        triggerAutoDiscoveryAndLoad(false);
    }

    private void enableImmersiveFullscreen() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    @Override
    public void onBackPressed() {
        // Kiosk modunda Geri tuşu ile çıkışı engelle; 5 tıklama ile PIN sor
        Toast.makeText(this, "KDYS Kiosk Kilitli (Yönetici Menüsü için Sol Üst Köşeye 5 Kez Dokunun)", Toast.LENGTH_SHORT).show();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // Android TV kumandasında MENU veya INFO tuşuna basılırsa PIN ekranını aç
        if (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_INFO || keyCode == KeyEvent.KEYCODE_SETTINGS) {
            showPinDialog();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private String getSavedPin() {
        return prefs.getString(KEY_PIN, "1453");
    }

    private String getSavedServerIp() {
        return prefs.getString(KEY_SERVER_IP, "10.100.1.49");
    }

    private String getHardwareOrPersistentMac() {
        String cached = prefs.getString(KEY_MAC, null);
        try {
            List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
            for (NetworkInterface nif : interfaces) {
                if (nif.isLoopback()) continue;
                String name = nif.getName().toLowerCase();
                if (!name.startsWith("eth") && !name.startsWith("wlan")) continue;
                byte[] macBytes = nif.getHardwareAddress();
                if (macBytes != null && macBytes.length == 6) {
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < macBytes.length; i++) {
                        sb.append(String.format("%02X%s", macBytes[i], (i < macBytes.length - 1) ? ":" : ""));
                    }
                    String macStr = sb.toString();
                    if (!"02:00:00:00:00:00".equals(macStr) && !"00:00:00:00:00:00".equals(macStr)) {
                        prefs.edit().putString(KEY_MAC, macStr).apply();
                        return macStr;
                    }
                }
            }
        } catch (Exception ignored) {}

        if (cached != null && !cached.isEmpty()) return cached;

        // Android 10+ MAC gizliliği varsa ANDROID_ID tabanlı deterministik değişmez MAC üret
        String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        if (androidId == null || androidId.length() < 8) androidId = "A1B2C3D4";
        androidId = androidId.toUpperCase().replaceAll("[^0-9A-F]", "0") + "00000000";
        String generated = String.format("E4:5F:%s:%s:%s:%s",
                androidId.substring(0, 2),
                androidId.substring(2, 4),
                androidId.substring(4, 6),
                androidId.substring(6, 8));
        prefs.edit().putString(KEY_MAC, generated).apply();
        return generated;
    }

    private String buildTargetUrl(String serverIp) {
        String mac = getHardwareOrPersistentMac();
        String mode = prefs.getString(KEY_MODE, "AUTO_MAC");
        String fixedCode = prefs.getString(KEY_FIXED_CODE, "KDYS-DINE-01");
        if ("FIXED_DEVICE".equals(mode)) {
            return "http://" + serverIp + "/player/?device=" + fixedCode + "&mac=" + mac;
        }
        return "http://" + serverIp + "/player/?mac=" + mac;
    }

    private boolean probeKdysServer(String ip, int timeoutMs) {
        if (ip == null || ip.trim().isEmpty()) return false;
        HttpURLConnection conn = null;
        try {
            URL url = new URL("http://" + ip.trim() + "/api/screens/discover");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestMethod("GET");
            if (conn.getResponseCode() == 200) {
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
                return sb.toString().contains("\"KDYS\"");
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return false;
    }

    private List<String> getLocalSubnetPrefixes(String savedIp) {
        List<String> prefixes = new ArrayList<>();
        try {
            List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
            for (NetworkInterface nif : interfaces) {
                if (nif.isLoopback() || !nif.isUp()) continue;
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip != null && ip.contains(".")) {
                            String prefix = ip.substring(0, ip.lastIndexOf('.'));
                            if (!prefixes.contains(prefix)) prefixes.add(prefix);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        if (savedIp != null && savedIp.contains(".")) {
            String p = savedIp.substring(0, savedIp.lastIndexOf('.'));
            if (!prefixes.contains(p)) prefixes.add(p);
        }
        return prefixes;
    }

    private void triggerAutoDiscoveryAndLoad(boolean forceScan) {
        if (isDiscovering) return;
        isDiscovering = true;

        new Thread(() -> {
            String savedIp = getSavedServerIp();
            String discoveredIp = null;

            if (!forceScan && probeKdysServer(savedIp, 1300)) {
                discoveredIp = savedIp;
            } else {
                List<String> prefixes = getLocalSubnetPrefixes(savedIp);
                for (String prefix : prefixes) {
                    ExecutorService pool = Executors.newFixedThreadPool(48);
                    List<Callable<String>> tasks = new ArrayList<>();
                    for (int i = 1; i <= 254; i++) {
                        final String candidate = prefix + "." + i;
                        tasks.add(() -> probeKdysServer(candidate, 1150) ? candidate : null);
                    }
                    try {
                        List<Future<String>> results = pool.invokeAll(tasks, 4, TimeUnit.SECONDS);
                        for (Future<String> fut : results) {
                            if (fut.isDone() && !fut.isCancelled()) {
                                String res = fut.get();
                                if (res != null) {
                                    discoveredIp = res;
                                    break;
                                }
                            }
                        }
                    } catch (Exception ignored) {
                    } finally {
                        pool.shutdownNow();
                    }
                    if (discoveredIp != null) break;
                }
            }

            final String finalIp = (discoveredIp != null) ? discoveredIp : savedIp;
            if (discoveredIp != null) {
                prefs.edit().putString(KEY_SERVER_IP, discoveredIp).apply();
            }

            mainHandler.post(() -> {
                isDiscovering = false;
                String targetUrl = buildTargetUrl(finalIp);
                webView.loadUrl(targetUrl);
            });
        }).start();
    }

    private void showPinDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("🔒 KDYS Ekran Güvenlik Kilidi");
        builder.setMessage("MAC: " + getHardwareOrPersistentMac() + "\nSunucu IP: " + getSavedServerIp() + "\n\nYönetici PIN kodunu giriniz:");

        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setHint("••••");
        builder.setView(input);

        builder.setPositiveButton("GİRİŞ", (dialog, which) -> {
            String entered = input.getText().toString().trim();
            if (entered.equals(getSavedPin())) {
                showAdminMenuDialog();
            } else {
                Toast.makeText(this, "❌ Hatalı PIN Kodu!", Toast.LENGTH_SHORT).show();
            }
        });
        builder.setNegativeButton("Vazgeç", (dialog, which) -> dialog.dismiss());
        builder.show();
    }

    private void showAdminMenuDialog() {
        String mac = getHardwareOrPersistentMac();
        String ip = getSavedServerIp();
        String mode = prefs.getString(KEY_MODE, "AUTO_MAC");
        String fixedCode = prefs.getString(KEY_FIXED_CODE, "KDYS-DINE-01");
        String modeLabel = "FIXED_DEVICE".equals(mode) ? ("ACİL SABİT (" + fixedCode + ")") : "OTOMATİK IP + MAC";

        String[] items = new String[]{
                "📡 Sunucu IP Otomatik Tara / Değiştir (" + ip + ")",
                "🔄 Mod Değiştir [" + modeLabel + "]",
                "⚡ Yayını Yeniden Yükle",
                "🔑 PIN Şifresini Değiştir",
                "🏠 Android Ana Ekranına / Ayarlara Çık"
        };

        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("🛠️ KDYS Yönetici Menüsü (MAC: " + mac + ")");
        builder.setItems(items, (dialog, which) -> {
            switch (which) {
                case 0:
                    showServerIpDialog();
                    break;
                case 1:
                    showModeSwitchDialog();
                    break;
                case 2:
                    triggerAutoDiscoveryAndLoad(false);
                    break;
                case 3:
                    showChangePinDialog();
                    break;
                case 4:
                    finish();
                    break;
            }
        });
        builder.setNegativeButton("Yayına Dön", null);
        builder.show();
    }

    private void showServerIpDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("📡 Sunucu IP Keşfi & Ayarı");
        builder.setMessage("Sunucu IP adresini manuel girebilir veya 'Ağda Otomatik Bul' butonuna basabilirsiniz:");

        final EditText ipInput = new EditText(this);
        ipInput.setText(getSavedServerIp());
        builder.setView(ipInput);

        builder.setPositiveButton("Kaydet ve Bağlan", (d, w) -> {
            String newIp = ipInput.getText().toString().trim();
            if (!newIp.isEmpty()) {
                prefs.edit().putString(KEY_SERVER_IP, newIp).apply();
                webView.loadUrl(buildTargetUrl(newIp));
            }
        });
        builder.setNeutralButton("🔍 Ağda Otomatik Bul", (d, w) -> {
            Toast.makeText(this, "Yerel ağda KDYS sunucusu taranıyor...", Toast.LENGTH_SHORT).show();
            triggerAutoDiscoveryAndLoad(true);
        });
        builder.setNegativeButton("İptal", null);
        builder.show();
    }

    private void showModeSwitchDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("🔄 Bağlantı Modu Seçimi");

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(40, 20, 40, 10);

        final EditText codeInput = new EditText(this);
        codeInput.setHint("Acil Sabit Cihaz Kodu (Örn: KDYS-DINE-01)");
        codeInput.setText(prefs.getString(KEY_FIXED_CODE, "KDYS-DINE-01"));
        layout.addView(codeInput);

        builder.setView(layout);
        builder.setPositiveButton("✅ Otomatik MAC Eşleştirme (Önerilen)", (d, w) -> {
            prefs.edit().putString(KEY_MODE, "AUTO_MAC").apply();
            webView.loadUrl(buildTargetUrl(getSavedServerIp()));
        });
        builder.setNeutralButton("🆘 Acil Durum Sabit Kod Modu", (d, w) -> {
            String code = codeInput.getText().toString().trim().toUpperCase();
            if (code.isEmpty()) code = "KDYS-DINE-01";
            prefs.edit().putString(KEY_MODE, "FIXED_DEVICE").putString(KEY_FIXED_CODE, code).apply();
            webView.loadUrl(buildTargetUrl(getSavedServerIp()));
        });
        builder.setNegativeButton("İptal", null);
        builder.show();
    }

    private void showChangePinDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("🔑 Yeni PIN Kodu Belirle");
        final EditText pinInput = new EditText(this);
        pinInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        pinInput.setHint("En az 4 haneli yeni PIN");
        builder.setView(pinInput);
        builder.setPositiveButton("Kaydet", (d, w) -> {
            String newPin = pinInput.getText().toString().trim();
            if (newPin.length() >= 4) {
                prefs.edit().putString(KEY_PIN, newPin).apply();
                Toast.makeText(this, "✓ PIN başarıyla güncellendi: " + newPin, Toast.LENGTH_SHORT).show();
            }
        });
        builder.setNegativeButton("İptal", null);
        builder.show();
    }
}
