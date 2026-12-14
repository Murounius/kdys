package tr.kdys.client;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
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
import android.widget.VideoView;
import android.media.MediaPlayer;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import org.json.JSONObject;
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
    private FrameLayout hlsOverlayContainer;
    private VideoView nativeHlsVideoView;
    private MediaPlayer activeHlsMediaPlayer;
    private String currentHlsUrl = "";
    private FrameLayout webContainer;
    private LinearLayout windowTopBar;
    private TextView topBarTitle;
    private SharedPreferences prefs;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock screenWakeLock;
    private final BroadcastReceiver screenOnReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && Intent.ACTION_SCREEN_ON.equals(intent.getAction())) {
                try {
                    Intent i = new Intent(context, MainActivity.class);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                    context.startActivity(i);
                } catch (Exception ignored) {}
            }
        }
    };

    private int cornerTapCount = 0;
    private long lastTapTime = 0;
    private boolean isDiscovering = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                screenWakeLock = pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ON_AFTER_RELEASE, "kdys:KeepAwake");
                screenWakeLock.acquire();
            }
        } catch (Exception ignored) {}
        try {
            registerReceiver(screenOnReceiver, new IntentFilter(Intent.ACTION_SCREEN_ON));
        } catch (Exception ignored) {}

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
            public void resetNativeYoutube() {
                mainHandler.post(() -> resetAndHideYoutubeOverlay());
            }

            @JavascriptInterface
            public void openInYoutubeTvApp(final String videoId) {
                if (videoId == null || videoId.trim().isEmpty()) return;
                mainHandler.post(() -> launchExternalYoutubeTv(videoId.trim()));
            }

            @JavascriptInterface
            public void openNativeHls(final String streamUrl, final boolean muted) {
                if (streamUrl == null || streamUrl.trim().isEmpty()) return;
                mainHandler.post(() -> showNativeHlsOverlay(streamUrl.trim(), muted));
            }

            @JavascriptInterface
            public void closeNativeHls() {
                mainHandler.post(() -> hideNativeHlsOverlay());
            }

            @JavascriptInterface
            public void checkForApkUpdate() {
                mainHandler.post(() -> checkForApkUpdateAsync(true));
            }
        }, "KdysAndroid");

        webContainer.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        // Engelsiz YouTube Tam Ekran Katmanı (Arka planda kesintisiz akar, slayt değişince baştan başlamaz)
        youtubeOverlayWebView = new WebView(this);
        youtubeOverlayWebView.setLayerType(View.LAYER_TYPE_NONE, null);
        WebSettings yws = youtubeOverlayWebView.getSettings();
        yws.setJavaScriptEnabled(true);
        yws.setDomStorageEnabled(true);
        yws.setDatabaseEnabled(true);
        yws.setAllowFileAccess(true);
        yws.setTextZoom(100);
        yws.setCacheMode(WebSettings.LOAD_DEFAULT);
        yws.setMediaPlaybackRequiresUserGesture(false);
        yws.setUseWideViewPort(true);
        yws.setLoadWithOverviewMode(true);
        yws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        // Cihazın kendi WebView motoruna uyumlu UA kullan; "Mobile" ibaresini kaldırarak YouTube'un 1080p HD (Masaüstü/TV) akışı açmasını sağla
        String defaultUa = WebSettings.getDefaultUserAgent(this);
        String cleanAndroidUa = (defaultUa != null && !defaultUa.isEmpty())
                ? defaultUa.replace("; wv", "").replaceAll("Version/\\d+\\.\\d+\\s*", "").replace(" Mobile", "")
                : "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
        yws.setUserAgentString(cleanAndroidUa);
        cookieManager.setAcceptThirdPartyCookies(youtubeOverlayWebView, true);

        youtubeOverlayWebView.setBackgroundColor(Color.BLACK);
        youtubeOverlayWebView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void notifyWatchError() {
                mainHandler.post(() -> tryYoutubeEmbedFallback());
            }

            @JavascriptInterface
            public void notifyWatchReady() {
                mainHandler.post(() -> { youtubeHadError = false; });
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
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    youtubeHadError = true;
                    tryYoutubeEmbedFallback();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url == null || "about:blank".equals(url) || url.startsWith("https://tr.kdys.client")) return;
                view.evaluateJavascript(
                    "(function(){" +
                    "if(window.__kdysTvYt)return;window.__kdysTvYt=true;" +
                    "var st=document.createElement('style');" +
                    "st.innerHTML='html,body{overflow:hidden!important;background:#000!important;margin:0!important;padding:0!important;width:100vw!important;height:100vh!important;}ytd-masthead,#masthead-container,#secondary,#below,#comments,#chat,ytd-mini-guide-renderer,ytd-popup-container,ytm-mobile-topbar-renderer,.mobile-topbar-header,ytm-item-section-renderer,ytm-engagement-panel-section-list-renderer,ytm-single-column-watch-next-results-renderer,.related-chips-slot-wrapper,.watch-below-the-player,.ytp-unmute{display:none!important;}#movie_player,.html5-video-player,.player-container,#player-container-id{background:#000!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;z-index:99999!important;}video{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;object-fit:contain!important;}';" +
                    "document.head.appendChild(st);" +
                    "var errHits=0;" +
                    "setInterval(function(){" +
                    "  var consentBtn=document.querySelector('form[action*=\"consent\"] button, button[aria-label*=\"Accept all\"], button[aria-label*=\"Tümünü kabul et\"]');" +
                    "  if(consentBtn){consentBtn.click();}" +
                    "  var unmuteBtn=document.querySelector('.ytp-unmute, button[aria-label*=\"Sesi aç\"], button[aria-label*=\"Unmute\"]');" +
                    "  if(unmuteBtn && !window.__kdysTvMuted){try{unmuteBtn.click();}catch(e){}}" +
                    "  var mp=document.getElementById('movie_player');" +
                    "  if(mp && mp.setPlaybackQualityRange){try{mp.setPlaybackQualityRange('hd720','hd1080');}catch(e){}}" +
                    "  var v=document.querySelector('video');" +
                    "  if(v){v.style.setProperty('position','fixed','important');v.style.setProperty('left','0px','important');v.style.setProperty('top','0px','important');v.style.setProperty('width','100vw','important');v.style.setProperty('height','100vh','important');v.style.setProperty('object-fit','contain','important');if(v.readyState>=2 && !v.paused && window.KdysYtBridge && window.KdysYtBridge.notifyWatchReady){window.KdysYtBridge.notifyWatchReady();}if(window.__kdysTvMuted){v.muted=true;}else{v.muted=false;v.volume=1;}if(v.paused)v.play().catch(function(){v.muted=true;v.play().catch(function(){});});}" +
                    "  var sk=document.querySelector('.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern');if(sk)sk.click();" +
                    "  var errEl=document.querySelector('.ytp-error,.ytp-error-content-wrap,.playable-error-container,.ytm-player-error-renderer');" +
                    "  var hasErr=(errEl && errEl.offsetParent!==null);" +
                    "  if(!hasErr && (!v || v.readyState===0)){" +
                    "    var txt=(document.body && document.body.innerText)||'';" +
                    "    if(/bir hata oluştu|tekrar deneyin|oynatılamıyor|kullanılamıyor|unavailable|not available|something went wrong|error occurred|confirm you.?re not a bot/i.test(txt)){hasErr=true;}" +
                    "  }" +
                    "  if(hasErr){errHits++; if(errHits===3 && window.KdysYtBridge){window.KdysYtBridge.notifyWatchError();}}" +
                    "  else{errHits=0;}" +
                    "},1500);" +
                    "})();", null);
            }
        });
        youtubeOverlayWebView.setVisibility(View.INVISIBLE);
        youtubeOverlayWebView.setAlpha(0f);
        youtubeOverlayWebView.setTranslationX(-10000f);
        webContainer.addView(youtubeOverlayWebView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        // Native Donanım Hızlandırmalı HLS (.m3u8) 1080p Full HD Video Katmanı
        hlsOverlayContainer = new FrameLayout(this);
        hlsOverlayContainer.setBackgroundColor(Color.BLACK);
        hlsOverlayContainer.setVisibility(View.GONE);
        nativeHlsVideoView = new VideoView(this);
        nativeHlsVideoView.setVisibility(View.GONE);
        FrameLayout.LayoutParams vlp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT);
        vlp.gravity = Gravity.CENTER;
        hlsOverlayContainer.addView(nativeHlsVideoView, vlp);
        webContainer.addView(hlsOverlayContainer, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        rootColumn.addView(webContainer, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(rootColumn);
        applyWindowMode();
        triggerAutoDiscoveryAndLoad(false);
        schedulePeriodicApkUpdateCheck();
    }

    private String currentYoutubeVideoId = "";
    private int youtubeFallbackStage = 0;
    private boolean youtubeHadError = false;

    private String buildEmbedHtmlPage(String host, String videoId) {
        boolean noCookie = host != null && host.contains("nocookie");
        String hostParam = noCookie ? "host: 'https://www.youtube-nocookie.com'," : "";
        return "<!DOCTYPE html><html><head>"
            + "<meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no\">"
            + "<meta name=\"referrer\" content=\"strict-origin-when-cross-origin\">"
            + "<style>html,body,#ytPlayer,#ytPlayer iframe{position:fixed!important;inset:0!important;margin:0!important;padding:0!important;width:100vw!important;height:100vh!important;background:#000!important;overflow:hidden!important;border:0!important;}</style>"
            + "</head><body><div id=\"ytPlayer\"></div>"
            + "<script src=\"https://www.youtube.com/iframe_api\"></script>"
            + "<script>"
            + "var kdysPlayer=null, errSent=false;"
            + "function fireErr(){ if(errSent) return; errSent=true; if(window.KdysYtBridge) window.KdysYtBridge.notifyWatchError(); }"
            + "function forceHd(){ try{ if(!kdysPlayer) return; if(kdysPlayer.setPlaybackQualityRange) kdysPlayer.setPlaybackQualityRange('hd720','hd1080'); if(kdysPlayer.setPlaybackQuality) kdysPlayer.setPlaybackQuality('hd1080'); }catch(ex){} }"
            + "function onYouTubeIframeAPIReady(){"
            + "  try{"
            + "    kdysPlayer = new YT.Player('ytPlayer', {"
            + "      " + hostParam
            + "      width: '100%', height: '100%',"
            + "      videoId: '" + videoId + "',"
            + "      playerVars: { autoplay: 1, mute: 0, playsinline: 1, rel: 0, fs: 0, modestbranding: 1, vq: 'hd1080', origin: 'https://tr.kdys.client' },"
            + "      events: {"
            + "        onReady: function(e){ try{ forceHd(); setTimeout(forceHd, 2500); setTimeout(forceHd, 6000); if(window.__kdysTvMuted){e.target.mute();}else{e.target.unMute();e.target.setVolume(100);} e.target.playVideo(); }catch(ex){} },"
            + "        onStateChange: function(e){ if(e && e.data === 1){ forceHd(); if(!window.__kdysTvMuted){ try{ e.target.unMute(); e.target.setVolume(100); }catch(ex){} } } },"
            + "        onError: function(e){ fireErr(); }"
            + "      }"
            + "    });"
            + "  }catch(ex){ fireErr(); }"
            + "}"
            + "setTimeout(function(){ if(!kdysPlayer){ fireErr(); } }, 7000);"
            + "window.__kdysSetMute = function(m){ window.__kdysTvMuted=m; try{ if(!kdysPlayer) return; if(m){ kdysPlayer.mute(); } else { forceHd(); kdysPlayer.unMute(); kdysPlayer.setVolume(100); if(kdysPlayer.getPlayerState && kdysPlayer.getPlayerState()!==1){ kdysPlayer.playVideo(); } } }catch(ex){} };"
            + "</script></body></html>";
    }

    private int lastOverlayW = -1, lastOverlayH = -1, lastOverlayX = -1, lastOverlayY = -1;

    private void positionYoutubeOverlay(float xr, float yr, float wr, float hr) {
        if (youtubeOverlayWebView == null || webContainer == null) return;
        int cw = webContainer.getWidth();
        int ch = webContainer.getHeight();
        boolean fullCover = (wr >= 0.98f && hr >= 0.98f && xr <= 0.02f && yr <= 0.02f);
        int nw = (!fullCover && cw > 100 && ch > 100 && wr > 0.1f && hr > 0.1f) ? Math.round(cw * wr) : FrameLayout.LayoutParams.MATCH_PARENT;
        int nh = (!fullCover && cw > 100 && ch > 100 && wr > 0.1f && hr > 0.1f) ? Math.round(ch * hr) : FrameLayout.LayoutParams.MATCH_PARENT;
        int nx = (nw > 0) ? Math.max(0, Math.round(cw * xr)) : 0;
        int ny = (nh > 0) ? Math.max(0, Math.round(ch * yr)) : 0;
        if (nw == lastOverlayW && nh == lastOverlayH && nx == lastOverlayX && ny == lastOverlayY) return;
        lastOverlayW = nw; lastOverlayH = nh; lastOverlayX = nx; lastOverlayY = ny;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(nw, nh);
        lp.leftMargin = nx;
        lp.topMargin = ny;
        youtubeOverlayWebView.setLayoutParams(lp);
    }

    private void showNativeYoutubeOverlay(String videoId, float xr, float yr, float wr, float hr) {
        if (youtubeOverlayWebView == null) return;
        hideNativeHlsOverlay();
        positionYoutubeOverlay(xr, yr, wr, hr);
        youtubeOverlayWebView.setTranslationX(0f);
        youtubeOverlayWebView.setAlpha(1f);
        youtubeOverlayWebView.setVisibility(View.VISIBLE);
        youtubeOverlayWebView.bringToFront();
        if (videoId.equals(currentYoutubeVideoId) && !youtubeHadError) {
            youtubeOverlayWebView.evaluateJavascript("if(window.__kdysSetMute){window.__kdysSetMute(false);}else{window.__kdysTvMuted=false;(function(){var v=document.querySelector('video');if(v){v.muted=false;v.volume=1;if(v.paused)v.play().catch(function(){});}})();}", null);
            return;
        }
        currentYoutubeVideoId = videoId;
        youtubeFallbackStage = 0;
        youtubeHadError = false;
        // Aşama 0: Google YouTube IFrame resmi referer/origin yöntemi (Error 153 önler)
        youtubeOverlayWebView.loadDataWithBaseURL(
            "https://tr.kdys.client",
            buildEmbedHtmlPage("www.youtube.com", videoId),
            "text/html", "utf-8", null);
    }

    private void showNativeHlsOverlay(String streamUrl, boolean muted) {
        if (hlsOverlayContainer == null || nativeHlsVideoView == null) return;
        hideNativeYoutubeOverlay();
        if (streamUrl.equals(currentHlsUrl) && nativeHlsVideoView.isPlaying()) {
            hlsOverlayContainer.setTranslationX(0f);
            hlsOverlayContainer.setAlpha(1f);
            hlsOverlayContainer.setVisibility(View.VISIBLE);
            nativeHlsVideoView.setVisibility(View.VISIBLE);
            hlsOverlayContainer.bringToFront();
            try {
                if (activeHlsMediaPlayer != null) {
                    float vol = muted ? 0f : 1f;
                    activeHlsMediaPlayer.setVolume(vol, vol);
                }
            } catch (Exception ignored) {}
            return;
        }
        currentHlsUrl = streamUrl;
        // İlk gerçek video karesi gelene kadar siyah boş ekran göstermemek için şeffaf hazırla
        hlsOverlayContainer.setTranslationX(0f);
        hlsOverlayContainer.setAlpha(0f);
        hlsOverlayContainer.setVisibility(View.VISIBLE);
        nativeHlsVideoView.setVisibility(View.VISIBLE);
        try {
            nativeHlsVideoView.stopPlayback();
            nativeHlsVideoView.setVideoURI(Uri.parse(streamUrl));
            nativeHlsVideoView.setOnPreparedListener(mp -> {
                activeHlsMediaPlayer = mp;
                try {
                    float vol = muted ? 0f : 1f;
                    mp.setVolume(vol, vol);
                    mp.setLooping(false);
                    mp.setOnInfoListener((m, what, extra) -> {
                        if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                            mainHandler.post(() -> {
                                if (hlsOverlayContainer != null && hlsOverlayContainer.getVisibility() == View.VISIBLE) {
                                    hlsOverlayContainer.setAlpha(1f);
                                    hlsOverlayContainer.bringToFront();
                                }
                            });
                        }
                        return false;
                    });
                } catch (Exception ignored) {}
                nativeHlsVideoView.start();
                // Bazı cihazlarda VIDEO_RENDERING_START tetiklenmezse 350ms sonra yine görünür yap
                mainHandler.postDelayed(() -> {
                    if (hlsOverlayContainer != null && hlsOverlayContainer.getVisibility() == View.VISIBLE && hlsOverlayContainer.getAlpha() < 0.5f) {
                        hlsOverlayContainer.setAlpha(1f);
                        hlsOverlayContainer.bringToFront();
                    }
                }, 350);
            });
            nativeHlsVideoView.setOnErrorListener((mp, what, extra) -> {
                currentHlsUrl = "";
                activeHlsMediaPlayer = null;
                nativeHlsVideoView.setVisibility(View.GONE);
                hlsOverlayContainer.setVisibility(View.GONE);
                if (webView != null) {
                    webView.evaluateJavascript("window.onKdysAndroidHlsFailed && window.onKdysAndroidHlsFailed();", null);
                }
                return true;
            });
        } catch (Exception ex) {
            currentHlsUrl = "";
            nativeHlsVideoView.setVisibility(View.GONE);
            hlsOverlayContainer.setVisibility(View.GONE);
            if (webView != null) {
                webView.evaluateJavascript("window.onKdysAndroidHlsFailed && window.onKdysAndroidHlsFailed();", null);
            }
        }
    }

    private void hideNativeHlsOverlay() {
        if (hlsOverlayContainer == null || nativeHlsVideoView == null) return;
        try {
            if (activeHlsMediaPlayer != null) {
                activeHlsMediaPlayer.setVolume(0f, 0f);
            }
            nativeHlsVideoView.stopPlayback();
        } catch (Exception ignored) {}
        currentHlsUrl = "";
        activeHlsMediaPlayer = null;
        // VideoView (SurfaceView) donanim penceresini tamamen kaldirmak icin View.GONE sarttir!
        nativeHlsVideoView.setVisibility(View.GONE);
        hlsOverlayContainer.setVisibility(View.GONE);
        if (webView != null) webView.bringToFront();
    }

    private void tryYoutubeEmbedFallback() {
        if (youtubeOverlayWebView == null || currentYoutubeVideoId == null || currentYoutubeVideoId.isEmpty()) return;
        youtubeHadError = true;
        if (youtubeFallbackStage == 0) {
            youtubeFallbackStage = 1;
            youtubeOverlayWebView.loadUrl("https://www.youtube.com/watch?v=" + currentYoutubeVideoId + "&app=desktop");
        } else if (youtubeFallbackStage == 1) {
            youtubeFallbackStage = 2;
            youtubeOverlayWebView.loadDataWithBaseURL(
                "https://tr.kdys.client",
                buildEmbedHtmlPage("www.youtube-nocookie.com", currentYoutubeVideoId),
                "text/html", "utf-8", null);
        } else if (youtubeFallbackStage == 2) {
            youtubeFallbackStage = 3;
            youtubeOverlayWebView.clearCache(true);
            if (webView != null) {
                webView.evaluateJavascript("window.onKdysAndroidYoutubeFailed && window.onKdysAndroidYoutubeFailed();", null);
            }
        }
    }

    private void resetAndHideYoutubeOverlay() {
        if (youtubeOverlayWebView == null) return;
        currentYoutubeVideoId = "";
        youtubeFallbackStage = 0;
        youtubeHadError = false;
        youtubeOverlayWebView.setAlpha(0f);
        youtubeOverlayWebView.setTranslationX(-10000f);
        youtubeOverlayWebView.setVisibility(View.INVISIBLE);
        try {
            youtubeOverlayWebView.loadUrl("about:blank");
            youtubeOverlayWebView.clearCache(true);
        } catch (Exception ignored) {}
    }

    private void hideNativeYoutubeOverlay() {
        if (youtubeOverlayWebView == null) return;
        if (youtubeHadError) {
            resetAndHideYoutubeOverlay();
            return;
        }
        // View.GONE yerine ekran disina kaydirip sessize al -> Android TV WebView video yuzeyi (Surface) asla bozulmaz!
        youtubeOverlayWebView.evaluateJavascript("if(window.__kdysSetMute){window.__kdysSetMute(true);}else{window.__kdysTvMuted=true;(function(){var v=document.querySelector('video');if(v){v.muted=true;}})();}", null);
        youtubeOverlayWebView.setAlpha(0f);
        youtubeOverlayWebView.setTranslationX(-10000f);
        youtubeOverlayWebView.setVisibility(View.INVISIBLE);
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

    private int backPressCount = 0;
    private long lastBackPressTime = 0;

    @Override
    public void onBackPressed() {
        handleBackPressForPinMenu();
    }

    private void handleBackPressForPinMenu() {
        long now = System.currentTimeMillis();
        if (now - lastBackPressTime > 3000) {
            backPressCount = 0;
        }
        backPressCount++;
        lastBackPressTime = now;
        if (backPressCount >= 5) {
            backPressCount = 0;
            showPinDialog();
        } else if (backPressCount == 3) {
            Toast.makeText(this, "Ayarlar için GERİ tuşuna 2 kez daha basın...", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            handleBackPressForPinMenu();
            return true;
        }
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
                "Android TV Ayarlarını Aç",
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
                    try {
                        startActivity(new Intent(Settings.ACTION_SETTINGS));
                    } catch (Exception ignored) {}
                    break;
                case 7:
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

    // ============================================================================
    // OTOMATİK APK GÜNCELLEME (Yönetim Panelinden Yüklenen APK'yı İndir & Kur)
    // ============================================================================
    private volatile boolean isApkUpdating = false;
    private final Runnable periodicApkUpdateTask = new Runnable() {
        @Override
        public void run() {
            checkForApkUpdateAsync(false);
            mainHandler.postDelayed(this, 30 * 60 * 1000L);
        }
    };

    private void schedulePeriodicApkUpdateCheck() {
        mainHandler.removeCallbacks(periodicApkUpdateTask);
        mainHandler.postDelayed(periodicApkUpdateTask, 12000L);
    }

    private int getInstalledVersionCode() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= 28) {
                return (int) pi.getLongVersionCode();
            }
            return pi.versionCode;
        } catch (Exception e) {
            return 1;
        }
    }

    private void checkForApkUpdateAsync(final boolean fromSignal) {
        if (isApkUpdating) return;
        final String ip = getSavedServerIp();
        if (ip == null || ip.trim().isEmpty()) return;

        isApkUpdating = true;
        new Thread(() -> {
            try {
                String baseUrl = "http://" + ip.trim();
                URL metaUrl = new URL(baseUrl + "/api/screens/android-update?t=" + System.currentTimeMillis());
                HttpURLConnection conn = (HttpURLConnection) metaUrl.openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(8000);
                if (conn.getResponseCode() != 200) {
                    isApkUpdating = false;
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }
                conn.disconnect();

                JSONObject obj = new JSONObject(sb.toString());
                if (!obj.optBoolean("available", false)) {
                    isApkUpdating = false;
                    return;
                }

                final int remoteCode = obj.optInt("versionCode", 0);
                final String remoteVer = obj.optString("version", "");
                final String downloadPath = obj.optString("downloadUrl", "");
                final int localCode = getInstalledVersionCode();

                if (remoteCode <= localCode || downloadPath.isEmpty()) {
                    isApkUpdating = false;
                    return;
                }

                mainHandler.post(() -> Toast.makeText(MainActivity.this,
                        "KDYS yeni sürüm (v" + remoteVer + ") indiriliyor...", Toast.LENGTH_LONG).show());

                String apkFullUrl = downloadPath.startsWith("http") ? downloadPath : (baseUrl + downloadPath);
                URL apkUrl = new URL(apkFullUrl);
                HttpURLConnection dlConn = (HttpURLConnection) apkUrl.openConnection();
                dlConn.setConnectTimeout(10000);
                dlConn.setReadTimeout(60000);
                if (dlConn.getResponseCode() != 200) {
                    isApkUpdating = false;
                    return;
                }

                File outFile = new File(getCacheDir(), ApkUpdateProvider.APK_FILE_NAME);
                try (InputStream in = dlConn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                    out.flush();
                }
                dlConn.disconnect();

                mainHandler.post(() -> {
                    isApkUpdating = false;
                    launchApkInstaller(remoteVer);
                });
            } catch (Exception ex) {
                isApkUpdating = false;
            }
        }).start();
    }

    private void launchApkInstaller(String versionName) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                Toast.makeText(this, "Otomatik güncelleme için lütfen KDYS'ye uygulama yükleme izni verin.", Toast.LENGTH_LONG).show();
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(permIntent);
                return;
            }

            Uri apkUri = Uri.parse("content://" + ApkUpdateProvider.AUTHORITY + "/" + ApkUpdateProvider.APK_FILE_NAME);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Toast.makeText(this, "KDYS v" + versionName + " kurulumu açılıyor...", Toast.LENGTH_SHORT).show();
            startActivity(installIntent);
        } catch (Exception ex) {
            Toast.makeText(this, "APK kurulum ekranı açılamadı: " + ex.getMessage(), Toast.LENGTH_LONG).show();
        }
    }
}
