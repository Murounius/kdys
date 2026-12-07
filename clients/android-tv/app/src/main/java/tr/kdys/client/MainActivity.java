package tr.kdys.client;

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
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Bitmap;
import android.net.Uri;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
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
 * KDYS Android & Google TV Bağımsız Uygulaması
 * - Web tarayıcı gerektirmeden doğrudan açılır.
 * - Tam Ekran Modu veya Pencere (Üst Araç Çubuklu Normal) Modu arasında anında geçiş.
 * - Yayın Ekranı (Player) veya Yönetim Paneli (Admin) modu.
 * - Otomatik Sunucu IP Keşfi (/24 paralel tarama), Donanım MAC Eşleştirme, Acil Sabit Mod.
 * - Google TV / Android TV kumandası (MENU / INFO / SETTINGS veya Sol Üst 5 Dokunuş) ile 1453 PIN Menüsü.
 */
public class MainActivity extends Activity {

    private static final String PREFS_NAME = "KdysClientPrefs";
    private static final String KEY_SERVER_IP = "server_ip";
    private static final String KEY_PIN = "kiosk_pin";
    private static final String KEY_MAC = "hardware_mac";
    private static final String KEY_MODE = "connection_mode";   // AUTO_MAC | FIXED_DEVICE
    private static final String KEY_APP_VIEW = "app_view";      // player | admin
    private static final String KEY_FULLSCREEN = "is_fullscreen";
    private static final String KEY_FIXED_CODE = "fixed_device_code";

    private WebView webView;
    private WebView youtubeOverlayWebView;
    private FrameLayout webContainer;
    private LinearLayout windowTopBar;
    private TextView topBarTitle;
    private SharedPreferences prefs;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private int cornerTapCount = 0;
    private long lastTapTime = 0;
    private boolean isDiscovering = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        LinearLayout rootColumn = new LinearLayout(this);
        rootColumn.setOrientation(LinearLayout.VERTICAL);
        rootColumn.setBackgroundColor(Color.parseColor("#14181E"));

        // Pencere Modu Üst Çubuğu (Tam ekran kapatıldığında görünür)
        windowTopBar = new LinearLayout(this);
        windowTopBar.setOrientation(LinearLayout.HORIZONTAL);
        windowTopBar.setBackgroundColor(Color.parseColor("#1F6E6C"));
        windowTopBar.setPadding(24, 14, 24, 14);
        windowTopBar.setGravity(Gravity.CENTER_VERTICAL);

        topBarTitle = new TextView(this);
        topBarTitle.setText("KDYS Ekran");
        topBarTitle.setTextColor(Color.WHITE);
        topBarTitle.setTextSize(15f);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        windowTopBar.addView(topBarTitle, titleLp);

        Button btnFull = makeTopBarButton("Tam Ekran", v -> setFullscreenMode(true));
        Button btnMenu = makeTopBarButton("Ayarlar", v -> showPinDialog());
        windowTopBar.addView(btnFull);
        windowTopBar.addView(btnMenu);

        rootColumn.addView(windowTopBar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT));

        webContainer = new FrameLayout(this);
        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ws.setUserAgentString("Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.clearCache(true);
        webView.setBackgroundColor(Color.parseColor("#14181E"));
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                mainHandler.post(() -> {
                    try { request.grant(request.getResources()); } catch (Exception ignored) {}
                });
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    triggerAutoDiscoveryAndLoad(true);
                }
            }
        });

        // Sol üst köşeye 5 dokunuş -> PIN Menüsü
        webView.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_DOWN) {
                if (event.getX() < v.getWidth() * 0.20f && event.getY() < v.getHeight() * 0.20f) {
                    long now = System.currentTimeMillis();
                    if (now - lastTapTime > 2500) cornerTapCount = 0;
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

        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void openNativeYoutube(final String videoId) {
                if (videoId == null || videoId.trim().isEmpty()) return;
                mainHandler.post(() -> showNativeYoutubeOverlay(videoId.trim(), 0f, 0f, 1f, 1f));
            }

            @JavascriptInterface
            public void openNativeYoutubeRect(final String videoId, final float xr, final float yr, final float wr, final float hr) {
                if (videoId == null || videoId.trim().isEmpty()) return;
                mainHandler.post(() -> showNativeYoutubeOverlay(videoId.trim(), xr, yr, wr, hr));
            }

            @JavascriptInterface
            public void closeNativeYoutube() {
                mainHandler.post(() -> hideNativeYoutubeOverlay());
            }

            @JavascriptInterface
            public void openInYoutubeTvApp(final String videoId) {
                if (videoId == null || videoId.trim().isEmpty()) return;
                mainHandler.post(() -> launchExternalYoutubeTv(videoId.trim()));
            }
        }, "KdysAndroid");

        webContainer.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        // Engelsiz YouTube Tam Ekran Katmanı (Arka planda kesintisiz akar, slayt değişince baştan başlamaz)
        youtubeOverlayWebView = new WebView(this);
        youtubeOverlayWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        WebSettings yws = youtubeOverlayWebView.getSettings();
        yws.setJavaScriptEnabled(true);
        yws.setDomStorageEnabled(true);
        yws.setDatabaseEnabled(true);
        yws.setAllowFileAccess(true);
        yws.setMediaPlaybackRequiresUserGesture(false);
        yws.setUseWideViewPort(true);
        yws.setLoadWithOverviewMode(true);
        yws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        // Cihazın kendi WebView motoruna uyumlu UA kullan (sahte Windows UA BotGuard bloğuna takılır)
        String defaultUa = WebSettings.getDefaultUserAgent(this);
        String cleanAndroidUa = (defaultUa != null && !defaultUa.isEmpty())
                ? defaultUa.replace("; wv", "").replaceAll("Version/\\d+\\.\\d+\\s*", "")
                : "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
        yws.setUserAgentString(cleanAndroidUa);
        cookieManager.setAcceptThirdPartyCookies(youtubeOverlayWebView, true);

        youtubeOverlayWebView.setBackgroundColor(Color.BLACK);
        youtubeOverlayWebView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void notifyWatchError() {
                mainHandler.post(() -> tryYoutubeEmbedFallback());
            }
        }, "KdysYtBridge");

        youtubeOverlayWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                mainHandler.post(() -> {
                    try { request.grant(request.getResources()); } catch (Exception ignored) {}
                });
            }

            @Override
            public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }
        });

        youtubeOverlayWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    return false; // WebView içinde aç
                }
                return true; // intent://, vnd.youtube: gibi dış uygulama yönlendirmelerini engelle
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(
                    "(function(){" +
                    "if(window.__kdysTvYt)return;window.__kdysTvYt=true;" +
                    "var st=document.createElement('style');" +
                    "st.innerHTML='html,body{overflow:hidden!important;background:#000!important;margin:0!important;padding:0!important;}ytd-masthead,#masthead-container,#secondary,#below,#comments,#chat,ytd-mini-guide-renderer,ytd-popup-container,ytm-mobile-topbar-renderer,.mobile-topbar-header,ytm-item-section-renderer,ytm-engagement-panel-section-list-renderer{display:none!important;}#movie_player,.html5-video-player,.player-container,.watch-below-the-player{background:#000!important;}#movie_player,.html5-video-player{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:9999!important;}video{width:100vw!important;height:100vh!important;object-fit:contain!important;}';" +
                    "document.head.appendChild(st);" +
                    "var errHits=0;" +
                    "setInterval(function(){" +
                    "  var consentBtn=document.querySelector('form[action*=\"consent\"] button, button[aria-label*=\"Accept all\"], button[aria-label*=\"Tümünü kabul et\"]');" +
                    "  if(consentBtn){consentBtn.click();}" +
                    "  var v=document.querySelector('video');" +
                    "  if(v){if(window.__kdysTvMuted){v.muted=true;}else{v.muted=false;v.volume=1;}if(v.paused)v.play().catch(function(){v.muted=true;v.play().catch(function(){});});}" +
                    "  var sk=document.querySelector('.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern');if(sk)sk.click();" +
                    "  var errEl=document.querySelector('.ytp-error,.ytp-error-content-wrap,.playable-error-container');" +
                    "  var hasErr=(errEl && errEl.offsetParent!==null);" +
                    "  if(!hasErr && (!v || v.readyState===0)){" +
                    "    var txt=(document.body && document.body.innerText)||'';" +
                    "    if(/kullanılamıyor|unavailable|not available|confirm you.?re not a bot/i.test(txt)){hasErr=true;}" +
                    "  }" +
                    "  if(hasErr){errHits++; if(errHits===3 && window.KdysYtBridge){window.KdysYtBridge.notifyWatchError();}}" +
                    "  else{errHits=0;}" +
                    "},1500);" +
                    "})();", null);
            }
        });
        youtubeOverlayWebView.setVisibility(View.GONE);
        webContainer.addView(youtubeOverlayWebView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        rootColumn.addView(webContainer, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(rootColumn);
        applyWindowMode();
        triggerAutoDiscoveryAndLoad(false);
    }

    private String currentYoutubeVideoId = "";
    private int youtubeFallbackStage = 0;

    private String buildEmbedHtmlPage(String host, String videoId) {
        boolean noCookie = host != null && host.contains("nocookie");
        String hostParam = noCookie ? "host: 'https://www.youtube-nocookie.com'," : "";
        return "<!DOCTYPE html><html><head>"
            + "<meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<meta name=\"referrer\" content=\"strict-origin-when-cross-origin\">"
            + "<style>html,body,#ytPlayer{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}iframe{border:0;width:100%;height:100%;display:block;}</style>"
            + "</head><body><div id=\"ytPlayer\"></div>"
            + "<script src=\"https://www.youtube.com/iframe_api\"></script>"
            + "<script>"
            + "var kdysPlayer=null, errSent=false;"
            + "function fireErr(){ if(errSent) return; errSent=true; if(window.KdysYtBridge) window.KdysYtBridge.notifyWatchError(); }"
            + "function onYouTubeIframeAPIReady(){"
            + "  try{"
            + "    kdysPlayer = new YT.Player('ytPlayer', {"
            + "      " + hostParam
            + "      videoId: '" + videoId + "',"
            + "      playerVars: { autoplay: 1, playsinline: 1, rel: 0, fs: 0, modestbranding: 1, origin: 'https://tr.kdys.client' },"
            + "      events: {"
            + "        onReady: function(e){ try{ if(window.__kdysTvMuted){e.target.mute();}else{e.target.unMute();e.target.setVolume(100);} e.target.playVideo(); }catch(ex){} },"
            + "        onError: function(e){ fireErr(); }"
            + "      }"
            + "    });"
            + "  }catch(ex){ fireErr(); }"
            + "}"
            + "setTimeout(function(){ if(!kdysPlayer){ fireErr(); } }, 7000);"
            + "window.__kdysSetMute = function(m){ window.__kdysTvMuted=m; try{ if(kdysPlayer){ if(m) kdysPlayer.mute(); else { kdysPlayer.unMute(); kdysPlayer.setVolume(100); kdysPlayer.playVideo(); } } }catch(ex){} };"
            + "</script></body></html>";
    }

    private void positionYoutubeOverlay(float xr, float yr, float wr, float hr) {
        if (youtubeOverlayWebView == null || webContainer == null) return;
        int cw = webContainer.getWidth();
        int ch = webContainer.getHeight();
        if (cw > 100 && ch > 100 && wr > 0.1f && hr > 0.1f) {
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                Math.round(cw * wr),
                Math.round(ch * hr));
            lp.leftMargin = Math.max(0, Math.round(cw * xr));
            lp.topMargin = Math.max(0, Math.round(ch * yr));
            youtubeOverlayWebView.setLayoutParams(lp);
        } else {
            youtubeOverlayWebView.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        }
    }

    private void showNativeYoutubeOverlay(String videoId, float xr, float yr, float wr, float hr) {
        if (youtubeOverlayWebView == null) return;
        positionYoutubeOverlay(xr, yr, wr, hr);
        youtubeOverlayWebView.setVisibility(View.VISIBLE);
        youtubeOverlayWebView.bringToFront();
        if (videoId.equals(currentYoutubeVideoId)) {
            youtubeOverlayWebView.evaluateJavascript("if(window.__kdysSetMute){window.__kdysSetMute(false);}else{window.__kdysTvMuted=false;(function(){var v=document.querySelector('video');if(v){v.muted=false;v.volume=1;if(v.paused)v.play().catch(function(){});}})();}", null);
            return;
        }
        currentYoutubeVideoId = videoId;
        youtubeFallbackStage = 0;
        // Aşama 0: Google YouTube IFrame resmi referer/origin yöntemi (Error 153 önler)
        youtubeOverlayWebView.loadDataWithBaseURL(
            "https://tr.kdys.client",
            buildEmbedHtmlPage("www.youtube.com", videoId),
            "text/html", "utf-8", null);
    }

    private void tryYoutubeEmbedFallback() {
        if (youtubeOverlayWebView == null || currentYoutubeVideoId == null || currentYoutubeVideoId.isEmpty()) return;
        if (youtubeFallbackStage == 0) {
            youtubeFallbackStage = 1;
            youtubeOverlayWebView.loadUrl("https://m.youtube.com/watch?v=" + currentYoutubeVideoId);
        } else if (youtubeFallbackStage == 1) {
            youtubeFallbackStage = 2;
            youtubeOverlayWebView.loadDataWithBaseURL(
                "https://tr.kdys.client",
                buildEmbedHtmlPage("www.youtube-nocookie.com", currentYoutubeVideoId),
                "text/html", "utf-8", null);
        } else if (youtubeFallbackStage == 2) {
            youtubeFallbackStage = 3;
            if (webView != null) {
                webView.evaluateJavascript("window.onKdysAndroidYoutubeFailed && window.onKdysAndroidYoutubeFailed();", null);
            }
        }
    }

    private void launchExternalYoutubeTv(String videoId) {
        try {
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW,
                Uri.parse("https://www.youtube.com/watch?v=" + videoId));
            intent.setPackage("com.google.android.youtube.tv");
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            try {
                android.content.Intent fallback = new android.content.Intent(android.content.Intent.ACTION_VIEW,
                    Uri.parse("https://www.youtube.com/watch?v=" + videoId));
                fallback.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(fallback);
            } catch (Exception ignored) {}
        }
    }

    private void hideNativeYoutubeOverlay() {
        if (youtubeOverlayWebView == null) return;
        youtubeOverlayWebView.evaluateJavascript("if(window.__kdysSetMute){window.__kdysSetMute(true);}else{window.__kdysTvMuted=true;(function(){var v=document.querySelector('video');if(v){v.muted=true;}})();}", null);
        youtubeOverlayWebView.setVisibility(View.GONE);
    }

    private Button makeTopBarButton(String label, View.OnClickListener listener) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor("#175755"));
        b.setPadding(24, 8, 24, 8);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.leftMargin = 12;
        b.setLayoutParams(lp);
        b.setOnClickListener(listener);
        return b;
    }

    private void setFullscreenMode(boolean fullscreen) {
        prefs.edit().putBoolean(KEY_FULLSCREEN, fullscreen).apply();
        applyWindowMode();
    }

    private void applyWindowMode() {
        boolean isFull = prefs.getBoolean(KEY_FULLSCREEN, true);
        windowTopBar.setVisibility(isFull ? View.GONE : View.VISIBLE);
        if (isFull) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            topBarTitle.setText("KDYS Ekran • " + getSavedServerIp() + " (" + getHardwareOrPersistentMac() + ")");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && prefs.getBoolean(KEY_FULLSCREEN, true)) {
            applyWindowMode();
        }
    }

    @Override
    public void onBackPressed() {
        if (!prefs.getBoolean(KEY_FULLSCREEN, true) && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        Toast.makeText(this, "Ayarlar için sol üst köşeye 5 kez dokunun veya kumandadan MENU tuşuna basın.", Toast.LENGTH_SHORT).show();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU
                || keyCode == KeyEvent.KEYCODE_INFO
                || keyCode == KeyEvent.KEYCODE_SETTINGS
                || keyCode == KeyEvent.KEYCODE_BOOKMARK) {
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

        String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        if (androidId == null || androidId.length() < 8) androidId = "A1B2C3D4";
        androidId = androidId.toUpperCase().replaceAll("[^0-9A-F]", "0") + "00000000";
        String generated = String.format("E4:5F:%s:%s:%s:%s",
                androidId.substring(0, 2), androidId.substring(2, 4),
                androidId.substring(4, 6), androidId.substring(6, 8));
        prefs.edit().putString(KEY_MAC, generated).apply();
        return generated;
    }

    private String buildTargetUrl(String serverIp) {
        String appView = prefs.getString(KEY_APP_VIEW, "player");
        if ("admin".equals(appView)) {
            return "http://" + serverIp + "/admin/";
        }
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
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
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

            if (!forceScan && probeKdysServer(savedIp, 1200)) {
                discoveredIp = savedIp;
            } else {
                for (String prefix : getLocalSubnetPrefixes(savedIp)) {
                    ExecutorService pool = Executors.newFixedThreadPool(48);
                    List<Callable<String>> tasks = new ArrayList<>();
                    for (int i = 1; i <= 254; i++) {
                        final String candidate = prefix + "." + i;
                        tasks.add(() -> probeKdysServer(candidate, 1100) ? candidate : null);
                    }
                    try {
                        for (Future<String> fut : pool.invokeAll(tasks, 4, TimeUnit.SECONDS)) {
                            if (fut.isDone() && !fut.isCancelled()) {
                                String res = fut.get();
                                if (res != null) { discoveredIp = res; break; }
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
            if (discoveredIp != null) prefs.edit().putString(KEY_SERVER_IP, discoveredIp).apply();

            mainHandler.post(() -> {
                isDiscovering = false;
                topBarTitle.setText("KDYS Ekran • " + finalIp + " (" + getHardwareOrPersistentMac() + ")");
                webView.loadUrl(buildTargetUrl(finalIp));
            });
        }).start();
    }

    private void showPinDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("KDYS Ekran Kilidi");
        builder.setMessage("MAC: " + getHardwareOrPersistentMac() + "\nSunucu: " + getSavedServerIp() + "\n\nPIN kodunu girin:");

        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setHint("••••");
        builder.setView(input);

        builder.setPositiveButton("Giriş", (dialog, which) -> {
            if (input.getText().toString().trim().equals(getSavedPin())) {
                showAdminMenuDialog();
            } else {
                Toast.makeText(this, "Hatalı PIN kodu", Toast.LENGTH_SHORT).show();
            }
        });
        builder.setNegativeButton("Vazgeç", null);
        builder.show();
    }

    private void showAdminMenuDialog() {
        boolean isFull = prefs.getBoolean(KEY_FULLSCREEN, true);
        String appView = prefs.getString(KEY_APP_VIEW, "player");
        String mode = prefs.getString(KEY_MODE, "AUTO_MAC");
        String fixedCode = prefs.getString(KEY_FIXED_CODE, "KDYS-DINE-01");

        String[] items = new String[]{
                isFull ? "Pencere Moduna Geç" : "Tam Ekran Moduna Geç",
                "admin".equals(appView) ? "Yayın Ekranı (Player) Moduna Geç" : "Yönetim Panelini Aç",
                "Sunucu IP Otomatik Tara / Değiştir (" + getSavedServerIp() + ")",
                "Bağlantı Modu: " + ("FIXED_DEVICE".equals(mode) ? "Sabit (" + fixedCode + ")" : "Otomatik MAC"),
                "Sayfayı Yenile",
                "PIN Şifresini Değiştir",
                "Uygulamadan Çık"
        };

        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("KDYS Ayarları (" + getHardwareOrPersistentMac() + ")");
        builder.setItems(items, (dialog, which) -> {
            switch (which) {
                case 0:
                    setFullscreenMode(!isFull);
                    break;
                case 1:
                    prefs.edit().putString(KEY_APP_VIEW, "admin".equals(appView) ? "player" : "admin").apply();
                    webView.loadUrl(buildTargetUrl(getSavedServerIp()));
                    break;
                case 2:
                    showServerIpDialog();
                    break;
                case 3:
                    showModeSwitchDialog();
                    break;
                case 4:
                    triggerAutoDiscoveryAndLoad(false);
                    break;
                case 5:
                    showChangePinDialog();
                    break;
                case 6:
                    finish();
                    break;
            }
        });
        builder.setNegativeButton("Kapat", null);
        builder.show();
    }

    private void showServerIpDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("Sunucu IP Ayarı");
        final EditText ipInput = new EditText(this);
        ipInput.setText(getSavedServerIp());
        builder.setView(ipInput);

        builder.setPositiveButton("Kaydet", (d, w) -> {
            String newIp = ipInput.getText().toString().trim();
            if (!newIp.isEmpty()) {
                prefs.edit().putString(KEY_SERVER_IP, newIp).apply();
                webView.loadUrl(buildTargetUrl(newIp));
            }
        });
        builder.setNeutralButton("Ağda Otomatik Bul", (d, w) -> {
            Toast.makeText(this, "Ağ taranıyor...", Toast.LENGTH_SHORT).show();
            triggerAutoDiscoveryAndLoad(true);
        });
        builder.setNegativeButton("İptal", null);
        builder.show();
    }

    private void showModeSwitchDialog() {
        AlertDialog.Builder builder = new AlertDialog.Builder(this);
        builder.setTitle("Bağlantı Modu");
        final EditText codeInput = new EditText(this);
        codeInput.setHint("Sabit Cihaz Kodu (Örn: KDYS-DINE-01)");
        codeInput.setText(prefs.getString(KEY_FIXED_CODE, "KDYS-DINE-01"));
        builder.setView(codeInput);

        builder.setPositiveButton("Otomatik MAC", (d, w) -> {
            prefs.edit().putString(KEY_MODE, "AUTO_MAC").apply();
            webView.loadUrl(buildTargetUrl(getSavedServerIp()));
        });
        builder.setNeutralButton("Sabit Cihaz Kodu", (d, w) -> {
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
        builder.setTitle("Yeni PIN Belirle");
        final EditText pinInput = new EditText(this);
        pinInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        pinInput.setHint("En az 4 haneli");
        builder.setView(pinInput);
        builder.setPositiveButton("Kaydet", (d, w) -> {
            String p = pinInput.getText().toString().trim();
            if (p.length() >= 4) {
                prefs.edit().putString(KEY_PIN, p).apply();
                Toast.makeText(this, "PIN güncellendi.", Toast.LENGTH_SHORT).show();
            }
        });
        builder.setNegativeButton("İptal", null);
        builder.show();
    }
}
