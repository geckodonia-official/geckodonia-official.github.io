package com.geckodonia.crew;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {

    /** 앱 버전 — 로그인 화면(UA 표시)과 지원 요청에 그대로 쓰인다. */
    static final String APP_VERSION = "1.1.4";

    private static final String START_URL = "https://geckodonia-official.github.io/crew/";
    private static final String HOME_HOST = "geckodonia-official.github.io";
    /** 같은 사이트의 딥링크(intent://)로 들어올 때 앱 안에서 바로 여는 주소 접두사 */
    private static final String DEEP_LINK_PREFIX = "https://geckodonia-official.github.io/";

    private static final int REQ_FILE = 1001;
    private static final int REQ_CAMERA_CAPTURE = 1002;
    private static final int REQ_PERMISSION = 1003;
    static final int REQ_NEMONIC_PERMISSION = 1004;

    private static final long SPLASH_MAX_MS = 12000L;

    private FrameLayout root;
    private View splash;
    private WebView web;
    private PrinterHost printer;
    private ProgressBar progress;
    private LinearLayout errorView;
    private TextView errorDetail;

    private boolean webStarted;
    private String pendingLink;

    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraOutputUri;
    private PermissionRequest pendingPermissionRequest;

    /** 지난 실행이 시작 직후 죽었을 때 다음 실행을 가벼운 모드(웹뷰만)로 띄운다. */
    private boolean safeMode;
    private static final String PREF_UI = "ui";
    private static final String KEY_SAFE = "safe_mode";
    private static final String KEY_CRASH = "last_crash";
    private static final String KEY_VERSION = "app_version";

    /**
     * 시작 순서를 바꾼 이유(2026-12-12, v1.1.4):
     *   예전에는 onCreate 안에서 곧바로 WebView 를 만들었다. 첫 실행에서는 WebView(크로미움)를
     *   새로 띄우는 데 몇 초가 걸리는데, 그동안 창이 입력을 처리하지 못해 손가락을 대면
     *   '게코도니아 크루이(가) 응답하지 않음'(ANR)이 떴다.
     *   지금은 ① 가벼운 시작 화면을 먼저 띄우고(터치를 직접 소비한다) ② 첫 화면이 그려진 뒤
     *   WebView 를 만든다. 프린터 SDK 도 실제 출력을 누를 때만 만든다(PrinterHost).
     */
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        pendingLink = deepLink(getIntent());
        /* 새 버전으로 올라오면 지난 버전의 '안전 모드' 표시를 한 번 지운다.
           (업데이트 후에도 안전 모드에 남아 프린터가 빠진 채로 뜨는 일을 막는다.
            다시 시작 크래시가 나면 방어 기구가 또 안전 모드로 돌린다) */
        try {
            String seen = prefs().getString(KEY_VERSION, null);
            if (!APP_VERSION.equals(seen)) {
                prefs().edit()
                        .putString(KEY_VERSION, APP_VERSION)
                        .remove(KEY_SAFE)
                        .remove(KEY_CRASH)
                        .apply();
            }
        } catch (Throwable ignored) {
        }
        safeMode = prefs().getBoolean(KEY_SAFE, false);

        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.brand_dark));
        splash = buildSplashView();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        try {
            AnrWatch.start(this);
        } catch (Throwable ignored) {
        }

        /* 첫 프레임이 그려진 뒤에 무거운 준비(WebView)를 시작한다. */
        root.post(this::startWeb);
    }

    private android.content.SharedPreferences prefs() {
        return getSharedPreferences(PREF_UI, MODE_PRIVATE);
    }

    /* ------------------------------------------------------------------ */
    /* 시작 화면 · 웹뷰 기동                                                */
    /* ------------------------------------------------------------------ */

    /** 앱을 켜자마자 보이는 가벼운 화면. 터치를 직접 받아 두어 입력이 밀리지 않는다. */
    private View buildSplashView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getColor(R.color.brand_dark));
        box.setClickable(true);
        box.setFocusable(true);

        TextView title = new TextView(this);
        title.setText("게코도니아 크루");
        title.setTextColor(getColor(R.color.brand_text));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);

        TextView sub = new TextView(this);
        sub.setText("여는 중…  ·  앱 v" + APP_VERSION);
        sub.setTextColor(getColor(R.color.brand_text_dim));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        sub.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(8);

        box.addView(title);
        box.addView(sub, subLp);
        return box;
    }

    private void hideSplash() {
        try {
            if (splash != null && root != null && splash.getParent() == root) {
                root.removeView(splash);
            }
            splash = null;
        } catch (Throwable ignored) {
        }
    }

    /** 첫 화면이 그려진 뒤 한 번만 불린다. 여기서부터 WebView 준비가 시작된다. */
    private void startWeb() {
        if (webStarted || isFinishing()) return;
        webStarted = true;

        try {
            if (safeMode) buildSafeWorkspace(true);
            else buildWorkspace();
        } catch (Throwable first) {
            recordCrash("startWeb", first);
            try {
                safeMode = true;
                prefs().edit().putBoolean(KEY_SAFE, true).apply();
                resetRoot();
                buildSafeWorkspace(true);
            } catch (Throwable second) {
                recordCrash("safeMode", second);
                showFatal(second);
            }
        }

        /* 웹뷰가 늦게 떠도 시작 화면에 갇히지 않도록 시간 제한을 둔다. */
        if (root != null) {
            root.postDelayed(() -> {
                if (splash != null && web != null) hideSplash();
            }, SPLASH_MAX_MS);
        }

        showAnrReportIfAny();
    }

    private void resetRoot() {
        if (root == null) return;
        try {
            root.removeAllViews();
        } catch (Throwable ignored) {
        }
        web = null;
        progress = null;
        errorView = null;
        errorDetail = null;
        splash = buildSplashView();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /** 정상 화면 구성 (WebView + 진행바 + 오류 화면). 프린터는 아직 만들지 않는다. */
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void buildWorkspace() {
        if (root == null) return;
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        WebView view = createWebView();
        view.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        configureWebView(view);
        web = view;

        progress = buildProgressBar();
        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);

        root.addView(view);
        root.addView(progress);
        root.addView(errorView);

        loadStart(view);
    }

    /**
     * 안전 모드 — 지난 실행이 시작 직후 죽었을 때. 프린터 브리지를 아예 쓰지 않고
     * WebView 만 띄운다. (라벨 PNG 저장·화면 사용은 그대로, 네모닉 직접 출력만 빠진다)
     */
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void buildSafeWorkspace(boolean showBanner) {
        if (root == null) return;
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        WebView view = createWebView();
        view.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        configureWebView(view);
        web = view;

        progress = buildProgressBar();
        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);

        root.addView(view);
        root.addView(progress);
        root.addView(errorView);

        if (showBanner) {
            String last = prefs().getString(KEY_CRASH, "");
            if (last != null && !last.isEmpty()) {
                TextView banner = new TextView(this);
                banner.setText("안전 모드로 열렸습니다 · 지난 오류: " + last
                        + "\n(높이면 닫히고 정상 모드로 다시 시작합니다)");
                banner.setTextColor(Color.parseColor("#0B0B0B"));
                banner.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
                banner.setBackgroundColor(Color.parseColor("#8CE03C"));
                banner.setPadding(dp(10), dp(6), dp(10), dp(6));
                FrameLayout.LayoutParams bLp = new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
                banner.setLayoutParams(bLp);
                banner.setOnClickListener(v -> {
                    try {
                        prefs().edit().putBoolean(KEY_SAFE, false).remove(KEY_CRASH).apply();
                    } catch (Throwable ignored) {
                    }
                    recreate();
                });
                root.addView(banner);
            }
        }

        loadStart(view);
    }

    private void loadStart(WebView view) {
        if (view == null) return;
        if (pendingLink != null) {
            view.loadUrl(pendingLink);
            pendingLink = null;
        } else {
            view.loadUrl(START_URL);
        }
    }

    private ProgressBar buildProgressBar() {
        ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgress(0);
        bar.setProgressTintList(ColorStateList.valueOf(getColor(R.color.brand_lime)));
        bar.setBackgroundColor(Color.TRANSPARENT);
        bar.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP));
        bar.setVisibility(View.GONE);
        /* 진행바가 페이지 터치를 가로채지 않도록 */
        bar.setClickable(false);
        bar.setFocusable(false);
        return bar;
    }

    /* ------------------------------------------------------------------ */
    /* 지난 '응답 없음' 기록 안내                                           */
    /* ------------------------------------------------------------------ */

    private void showAnrReportIfAny() {
        if (root == null) return;
        final String report;
        try {
            String stack = AnrWatch.lastReport(this);
            report = (stack != null && !stack.isEmpty()) ? stack : AnrWatch.lastExit(this);
        } catch (Throwable t) {
            return;
        }
        if (report == null || report.isEmpty()) return;

        TextView bar = new TextView(this);
        bar.setText("지난번 '응답 없음' 기록이 있습니다 · 탭하면 복사");
        bar.setTextColor(Color.parseColor("#0B0B0B"));
        bar.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        bar.setBackgroundColor(Color.parseColor("#FFD24A"));
        bar.setPadding(dp(10), dp(6), dp(10), dp(6));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        bar.setLayoutParams(lp);
        bar.setOnClickListener(v -> {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("게코도니아 크루 응답없음 기록", report));
                toast("기록을 복사했습니다 · 센터장님께 그대로 보내 주세요");
            } catch (Throwable ignored) {
            }
            try {
                root.removeView(bar);
            } catch (Throwable ignored) {
            }
            AnrWatch.clear(MainActivity.this);
        });
        root.addView(bar);
    }

    /** 크래시 원인을 저장한다 (다음 실행 배너·지원 요청에 사용). */
    private void recordCrash(String where, Throwable t) {
        try {
            String text = android.text.format.DateFormat.format("yyyy-MM-dd HH:mm:ss", System.currentTimeMillis())
                    + " [" + where + "] " + describe(t);
            prefs().edit().putString(KEY_CRASH, text).apply();
        } catch (Throwable ignored) {
        }
        try {
            File dir = getExternalFilesDir(null);
            if (dir != null) {
                File out = new File(dir, "crew-last-crash.txt");
                FileOutputStream fos = new FileOutputStream(out, false);
                fos.write((describe(t) + "\n\n" + stackText(t)).getBytes("UTF-8"));
                fos.close();
            }
        } catch (Throwable ignored) {
        }
    }

    private static String describe(Throwable t) {
        if (t == null) return "알 수 없는 오류";
        String s = t.getClass().getName();
        if (t.getMessage() != null && !t.getMessage().isEmpty()) s += ": " + t.getMessage();
        Throwable cause = t.getCause();
        if (cause != null && cause != t) {
            s += "\n← " + cause.getClass().getName();
            if (cause.getMessage() != null && !cause.getMessage().isEmpty()) s += ": " + cause.getMessage();
        }
        return s;
    }

    private static String stackText(Throwable t) {
        if (t == null) return "";
        java.io.StringWriter sw = new java.io.StringWriter();
        t.printStackTrace(new java.io.PrintWriter(sw));
        return sw.toString();
    }

    /**
     * WebView 없이 원인을 보여 주는 화면. 여기까지 오면 앱은 살아 있고,
     * 사용자가 화면을 캡처해 보내면 원인을 바로 알 수 있다.
     */
    private void showFatal(Throwable t) {
        try {
            final String text = describe(t) + "\n\n" + stackText(t);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(Color.parseColor("#0B0B0B"));
            box.setPadding(dp(22), dp(44), dp(22), dp(22));

            TextView title = new TextView(this);
            title.setText("앱을 시작하지 못했습니다");
            title.setTextColor(Color.parseColor("#F2F2EF"));
            title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
            title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);
            box.addView(title);

            final TextView detail = new TextView(this);
            detail.setText("아래 [복사]를 눌러 센터장님께 그대로 보내 주세요.\nAndroid System WebView 업데이트·인터넷 연결도 확인해 주세요.\n\n"
                    + describe(t));
            detail.setTextColor(Color.parseColor("#A9A9A3"));
            detail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            detail.setPadding(0, dp(14), 0, dp(14));
            detail.setTextIsSelectable(true);
            box.addView(detail);

            Button copy = new Button(this);
            copy.setText("복사");
            copy.setAllCaps(false);
            copy.setOnClickListener(v -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("게코도니아 크루 오류", text));
                    toast("오류 내용을 복사했습니다");
                } catch (Throwable ignored) {
                }
            });
            box.addView(copy);

            Button retry = new Button(this);
            retry.setText("다시 시도");
            retry.setAllCaps(false);
            retry.setOnClickListener(v -> {
                try {
                    prefs().edit().putBoolean(KEY_SAFE, true).apply();
                } catch (Throwable ignored) {
                }
                recreate();
            });
            box.addView(retry);

            Button browser = new Button(this);
            browser.setText("브라우저로 열기");
            browser.setAllCaps(false);
            browser.setOnClickListener(v -> openInBrowser());
            box.addView(browser);

            setContentView(box);
        } catch (Throwable ignored) {
            /* 여기서 또 실패하면 더 할 수 있는 게 없다. */
        }
    }

    /** 크루 포털을 다른 브라우저 앱으로 연다 (이 앱이 다시 받지 않도록 제외). */
    private void openInBrowser() {
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(START_URL));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(view, "브라우저 선택");
            chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS,
                    new android.content.ComponentName[]{new android.content.ComponentName(this, MainActivity.class)});
            startActivity(chooser);
        } catch (Throwable t) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(START_URL))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Throwable ignored) {
                toast("브라우저를 열지 못했습니다");
            }
        }
    }

    /** WebView 생성만 따로 떼어 알기 쉬운 오류로 바꿔 준다. */
    private WebView createWebView() {
        try {
            WebView view = new WebView(this);
            view.setBackgroundColor(getColor(R.color.brand_dark));
            view.setOverScrollMode(View.OVER_SCROLL_NEVER);
            return view;
        } catch (Throwable t) {
            throw new IllegalStateException("WebView를 만들지 못했습니다 (Android System WebView 설치·업데이트 확인): "
                    + describe(t), t);
        }
    }

    /**
     * 브라우저의 「📱 크루 앱으로 열어 네모닉 출력」 링크(intent://…;scheme=https;package=com.geckodonia.crew)
     * 로 전달된 https://geckodonia-official.github.io/… URL 이면 그 주소를 돌려준다.
     */
    private static String deepLink(Intent intent) {
        if (intent == null) return null;
        Uri data = intent.getData();
        if (data == null) return null;
        String url = data.toString();
        if (url == null || !url.startsWith(DEEP_LINK_PREFIX)) return null;
        return url;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String link = deepLink(intent);
        if (link == null) return;
        if (web != null) {
            if (errorView != null) errorView.setVisibility(View.GONE);
            hideSplash();
            web.loadUrl(link);
        } else {
            pendingLink = link;
        }
    }

    /* ------------------------------------------------------------------ */
    /* WebView 설정                                                        */
    /* ------------------------------------------------------------------ */

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void configureWebView(WebView view) {
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setGeolocationEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " GeckodoniaCrewApp/" + APP_VERSION);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
        }
        CookieManager.getInstance().setAcceptCookie(true);

        /* 입력(이름·PIN)이 바로 먹도록 초점을 받을 수 있게 둔다. */
        view.setFocusable(true);
        view.setFocusableInTouchMode(true);
        view.requestFocus();

        view.addJavascriptInterface(new NativeBridge(), "GeoCrew");
        view.setWebViewClient(new CrewWebClient());
        view.setWebChromeClient(new CrewChromeClient());
        view.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) ->
                handleDownload(url, userAgent, contentDisposition, mimetype));
    }

    /** 프린터 브리지 — 실제로 프린터를 쓸 때만 만든다. */
    private PrinterHost printer() {
        if (printer == null) printer = new PrinterHost(this, web);
        return printer;
    }

    private class CrewWebClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleUrl(request.getUrl());
        }

        @SuppressWarnings("deprecation")
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUrl(Uri.parse(url));
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            if (errorView != null) errorView.setVisibility(View.GONE);
            if (progress != null) {
                progress.setVisibility(View.VISIBLE);
                progress.setProgress(5);
            }
        }

        /** 첫 화면이 그려지면 시작 화면을 내린다. */
        @Override
        public void onPageCommitVisible(WebView view, String url) {
            super.onPageCommitVisible(view, url);
            hideSplash();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (view != web) return;
            if (progress != null) progress.setVisibility(View.GONE);
            hideSplash();
            injectNativeHelpers(view);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame()) {
                hideSplash();
                showError(error != null ? String.valueOf(error.getDescription()) : null);
            }
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            // API 23+ 경로(onReceivedError(WebView, WebResourceRequest, WebResourceError))에서 처리한다.
        }

        /**
         * WebView 를 그리는 프로세스(렌더러)가 죽었을 때. 그대로 두면 화면이 얼어붙어
         * "터치가 안 된다"가 되므로, WebView 를 새로 만들어 다시 연다.
         */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            boolean crashed = detail == null || detail.didCrash();
            try {
                if (root != null && view.getParent() == root) root.removeView(view);
                view.destroy();
            } catch (Throwable ignored) {
            }
            if (web == view) {
                web = null;
                progress = null;
                errorView = null;
                errorDetail = null;
            }
            if (isFinishing()) return true;
            toast(crashed ? "화면을 다시 불러옵니다" : "메모리가 부족해 화면을 다시 엽니다");
            try {
                resetRoot();
                if (safeMode) buildSafeWorkspace(false);
                else buildWorkspace();
            } catch (Throwable t) {
                try {
                    safeMode = true;
                    resetRoot();
                    buildSafeWorkspace(false);
                } catch (Throwable ignored) {
                }
            }
            return true;
        }
    }

    /**
     * http/https 는 앱 안에서, tel:/mailto:/intent: 등은 외부 앱으로 넘긴다.
     */
    private boolean handleUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (scheme.equals("http") || scheme.equals("https") || scheme.isEmpty()) {
            return false; // 앱 안에서 (뒤로가기로 복귀)
        }
        if (scheme.equals("javascript") || scheme.equals("data") || scheme.equals("blob")
                || scheme.equals("about") || scheme.equals("content")) {
            return false;
        }
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            Intent intent;
            if ("intent".equalsIgnoreCase(uri.getScheme())) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            toast("이 링크를 열 수 있는 앱이 없습니다");
        }
    }

    /* ------------------------------------------------------------------ */
    /* Chrome 클라이언트: 카메라 권한 · 파일 선택 · 진행률 · 지오로케이션     */
    /* ------------------------------------------------------------------ */

    private class CrewChromeClient extends WebChromeClient {

        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (progress == null) return;
            /* 페이지 로딩 중에는 이 콜백이 아주 자주 온다. 매번 보이기/값 바꾸기를 하면
               그만큼 메인 스레드가 레이아웃을 다시 하므로, 5% 단위로만 갱신한다. */
            if (newProgress >= 100) {
                if (progress.getVisibility() != View.GONE) progress.setVisibility(View.GONE);
                return;
            }
            if (progress.getVisibility() != View.VISIBLE) progress.setVisibility(View.VISIBLE);
            if (newProgress - progress.getProgress() >= 5) progress.setProgress(newProgress);
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> grantWebPermission(request));
        }

        /* ---------------- JS 대화상자 (alert/confirm/prompt) ----------------
         * WebView 는 기본적으로 alert()/confirm() 을 처리하지 않아, 페이지의
         * 「로그아웃할까요?」 같은 확인창이 뜨지 않고 아무 일도 일어나지 않는다.
         * 안드로이드 다이얼로그로 그대로 띄워 준다.
         */

        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
            } catch (Throwable t) {
                result.cancel();
                return false;
            }
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
            } catch (Throwable t) {
                result.cancel();
                return false;
            }
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                  final JsPromptResult result) {
            try {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue == null ? "" : defaultValue);
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
            } catch (Throwable t) {
                result.cancel();
                return false;
            }
            return true;
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            pendingPermissionRequest = null;
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin,
                                                       android.webkit.GeolocationPermissions.Callback callback) {
            callback.invoke(origin, true, false);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;

            boolean capture = false;
            try {
                capture = params.isCaptureEnabled();
            } catch (Throwable ignored) {
            }

            if (capture && launchCameraCapture()) {
                return true;
            }
            return launchFilePicker(params);
        }
    }

    /** getUserMedia(카메라/마이크) 요청을 CAMERA 권한 확인 후 자동 승인한다. */
    private void grantWebPermission(PermissionRequest request) {
        if (request == null) return;
        String[] resources = request.getResources();
        boolean needsCamera = false;
        boolean needsMic = false;
        for (String r : resources) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) needsCamera = true;
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) needsMic = true;
        }
        if (needsCamera && checkSelfPermission(android.Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            pendingPermissionRequest = request;
            List<String> ask = new ArrayList<>();
            ask.add(android.Manifest.permission.CAMERA);
            if (needsMic && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                ask.add(android.Manifest.permission.RECORD_AUDIO);
            }
            requestPermissions(ask.toArray(new String[0]), REQ_PERMISSION);
            return;
        }
        try {
            request.grant(resources);
        } catch (Exception e) {
            try {
                request.deny();
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NEMONIC_PERMISSION) {
            if (printer != null) printer.onPermissionResult();
            return;
        }
        if (requestCode != REQ_PERMISSION) return;
        PermissionRequest pending = pendingPermissionRequest;
        pendingPermissionRequest = null;
        if (pending == null) return;
        boolean granted = checkSelfPermission(android.Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            List<String> grantedResources = new ArrayList<>();
            for (String r : pending.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)
                        && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                        != PackageManager.PERMISSION_GRANTED) {
                    continue;
                }
                grantedResources.add(r);
            }
            try {
                pending.grant(grantedResources.toArray(new String[0]));
            } catch (Exception e) {
                try {
                    pending.deny();
                } catch (Exception ignored) {
                }
            }
        } else {
            try {
                pending.deny();
            } catch (Exception ignored) {
            }
            toast("카메라 권한이 필요합니다 · 설정에서 허용해 주세요");
        }
    }

    private boolean launchCameraCapture() {
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (intent.resolveActivity(getPackageManager()) == null) return false;
        File dir = new File(getCacheDir(), "shared");
        if (!dir.exists() && !dir.mkdirs()) return false;
        File out = new File(dir, "crew-cam-" + System.currentTimeMillis() + ".jpg");
        cameraOutputUri = FileShareProvider.uriFor(out);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, cameraOutputUri);
        intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        List<ResolveInfo> targets = getPackageManager()
                .queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
        for (ResolveInfo ri : targets) {
            grantUriPermission(ri.activityInfo.packageName, cameraOutputUri,
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        try {
            startActivityForResult(intent, REQ_CAMERA_CAPTURE);
            return true;
        } catch (Exception e) {
            cameraOutputUri = null;
            return false;
        }
    }

    private boolean launchFilePicker(WebChromeClient.FileChooserParams params) {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        String[] mimes = normalizeAcceptTypes(params != null ? params.getAcceptTypes() : null);
        if (mimes.length == 1) {
            intent.setType(mimes[0]);
        } else if (mimes.length > 1) {
            intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes);
        }
        try {
            if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
        } catch (Throwable ignored) {
        }
        try {
            startActivityForResult(Intent.createChooser(intent, "파일 선택"), REQ_FILE);
            return true;
        } catch (Exception e) {
            clearFileCallback(null);
            toast("파일을 고를 앱을 찾지 못했습니다");
            return false;
        }
    }

    private String[] normalizeAcceptTypes(String[] accepts) {
        if (accepts == null) return new String[0];
        List<String> out = new ArrayList<>();
        for (String a : accepts) {
            if (a == null) continue;
            for (String piece : a.split(",")) {
                String t = piece.trim();
                if (t.isEmpty() || t.equals("*/*")) continue;
                if (!out.contains(t)) out.add(t);
            }
        }
        return out.toArray(new String[0]);
    }

    private void clearFileCallback(Uri[] value) {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(value);
            filePathCallback = null;
        }
        cameraOutputUri = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    result = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        result[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            clearFileCallback(result);
        } else if (requestCode == REQ_CAMERA_CAPTURE) {
            Uri shot = cameraOutputUri;
            Uri[] result = null;
            if (resultCode == RESULT_OK && shot != null) {
                result = new Uri[]{shot};
            }
            clearFileCallback(result);
        }
    }

    /* ------------------------------------------------------------------ */
    /* JS 브리지: 인쇄 · 클립보드 · blob 저장 · 네모닉                        */
    /* ------------------------------------------------------------------ */

    private class NativeBridge {
        @JavascriptInterface
        public void printPage() {
            runOnUiThread(MainActivity.this::printCurrentPage);
        }

        @JavascriptInterface
        public void copyText(String text) {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("게코도니아 크루", text));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void saveBlob(String dataUrl, String mime, String fileName) {
            try {
                MainActivity.this.saveDataUrl(dataUrl, mime, fileName);
            } catch (Exception e) {
                runOnUiThread(() -> toast("파일을 저장하지 못했습니다"));
            }
        }

        @JavascriptInterface
        public void saveDataUrl(String dataUrl, String mime, String fileName) {
            try {
                MainActivity.this.saveDataUrl(dataUrl, mime, fileName);
            } catch (Exception e) {
                runOnUiThread(() -> toast("파일을 저장하지 못했습니다"));
            }
        }

        /* ---------------- 네모닉(MIP-001L) 블루투스 직결 ----------------
         * 상태 조회는 SDK 없이 답하고, 실제 동작에서만 PrinterHost 가 SDK 를 만든다.
         */

        @JavascriptInterface
        public String nemonicStatus() {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().status();
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }

        @JavascriptInterface
        public String nemonicScan() {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().scan(false);
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }

        @JavascriptInterface
        public void nemonicStopScan() {
            try {
                if (printer != null) printer.stopScan();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public String nemonicConnect(String name, String mac, String type) {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().connect(name, mac, type);
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }

        @JavascriptInterface
        public String nemonicConnectSaved() {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().connectSaved();
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }

        @JavascriptInterface
        public void nemonicDisconnect() {
            try {
                if (printer != null) printer.disconnect();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void nemonicForget() {
            try {
                if (printer != null) printer.forget();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public String nemonicRequestPermissions() {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().requestPermissions();
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }

        @JavascriptInterface
        public String nemonicPrintBase64(String dataUrl, String quality, int copies, boolean dither) {
            try {
                if (safeMode) return NO_PRINTER;
                return printer().printBase64(dataUrl, quality, copies, dither);
            } catch (Throwable t) {
                return NO_PRINTER;
            }
        }
    }

    private static final String NO_PRINTER =
            "{\"ok\":false,\"available\":false,\"message\":\"이 모드에서는 네모닉 출력을 쓸 수 없습니다\"}";

    private String lastSaveKey;
    private long lastSaveAt;

    /** DownloadListener 와 JS 브리지가 같은 파일을 두 번 저장하지 않도록 막는다. */
    private boolean isDuplicateSave(String dataUrl, String fileName) {
        String key = (fileName == null ? "" : fileName) + "|" + (dataUrl == null ? 0 : dataUrl.length())
                + "|" + (dataUrl == null || dataUrl.length() < 96 ? dataUrl : dataUrl.substring(0, 96));
        long now = System.currentTimeMillis();
        boolean dup = key.equals(lastSaveKey) && now - lastSaveAt < 2000;
        lastSaveKey = key;
        lastSaveAt = now;
        return dup;
    }

    private void injectNativeHelpers(WebView view) {
        String js = "(function(){"
                + "try{"
                + "  var op=window.print;"
                + "  window.print=function(){try{GeoCrew.printPage();}catch(e){try{op.call(window);}catch(e2){}}};"
                + "}catch(e){}"
                + "try{"
                + "  if(navigator.clipboard){"
                + "    navigator.clipboard.writeText=function(t){try{GeoCrew.copyText(String(t));return Promise.resolve();}catch(e){return Promise.reject(e);}};"
                + "  }"
                + "}catch(e){}"
                + "try{"
                + "  window.__geoCrewBlobDownload=function(url,name){"
                + "    try{fetch(url).then(function(r){return r.blob();}).then(function(b){"
                + "      var fr=new FileReader();"
                + "      fr.onload=function(){try{GeoCrew.saveBlob(String(fr.result),b.type||'',name||'');}catch(e){}};"
                + "      fr.readAsDataURL(b);"
                + "    }).catch(function(){});}catch(e){}"
                + "  };"
                + "}catch(e){}"
                + "try{"
                + "  if(!window.__geoCrewDlHook){"
                + "    window.__geoCrewDlHook=1;"
                + "    document.addEventListener('click',function(ev){"
                + "      try{"
                + "        var t=ev.target;"
                + "        var a=(t&&t.closest)?t.closest('a[download]'):null;"
                + "        if(!a)return;"
                + "        var href=a.getAttribute('href')||'';"
                + "        var name=a.getAttribute('download')||'';"
                + "        if(href.indexOf('data:')===0){ev.preventDefault();ev.stopPropagation();GeoCrew.saveDataUrl(href,'',name);}"
                + "        else if(href.indexOf('blob:')===0){ev.preventDefault();ev.stopPropagation();window.__geoCrewBlobDownload(href,name);}"
                + "      }catch(e){}"
                + "    },true);"
                + "  }"
                + "}catch(e){}"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    private void printCurrentPage() {
        try {
            PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
            if (pm == null || web == null) {
                toast("인쇄 기능을 사용할 수 없습니다");
                return;
            }
            String job = "게코도니아 크루";
            PrintAttributes attrs = new PrintAttributes.Builder().build();
            pm.print(job, web.createPrintDocumentAdapter(job), attrs);
        } catch (Exception e) {
            toast("인쇄를 열지 못했습니다 · PNG 저장을 사용해 주세요");
        }
    }

    /* ------------------------------------------------------------------ */
    /* 다운로드                                                            */
    /* ------------------------------------------------------------------ */

    private void handleDownload(String url, String userAgent, String contentDisposition, String mimetype) {
        if (url == null) return;
        String lower = url.toLowerCase();
        if (lower.startsWith("data:")) {
            try {
                saveDataUrl(url, mimetype, URLUtil.guessFileName(url, contentDisposition, mimetype));
            } catch (Exception e) {
                toast("파일을 저장하지 못했습니다");
            }
            return;
        }
        if (lower.startsWith("blob:")) {
            String name = URLUtil.guessFileName(url, contentDisposition, mimetype);
            if (name == null || name.startsWith("downloadfile")) {
                name = "geckodonia-" + System.currentTimeMillis() + guessExtension(mimetype);
            }
            String js = "try{window.__geoCrewBlobDownload(" + JSONObject.quote(url) + ","
                    + JSONObject.quote(name) + ");}catch(e){}";
            if (web != null) web.evaluateJavascript(js, null);
            return;
        }
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.addRequestHeader("User-Agent", userAgent);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) req.addRequestHeader("Cookie", cookie);
            String name = URLUtil.guessFileName(url, contentDisposition, mimetype);
            req.setTitle(name);
            req.setDescription("게코도니아 크루 다운로드");
            req.setMimeType(mimetype);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "Geckodonia/" + name);
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) {
                openExternal(Uri.parse(url));
                return;
            }
            dm.enqueue(req);
            toast("다운로드를 시작합니다 · Download/Geckodonia/" + name);
        } catch (Exception e) {
            openExternal(Uri.parse(url));
        }
    }

    private String guessExtension(String mime) {
        if (mime == null) return ".bin";
        if (mime.contains("png")) return ".png";
        if (mime.contains("jpeg") || mime.contains("jpg")) return ".jpg";
        if (mime.contains("pdf")) return ".pdf";
        if (mime.contains("svg")) return ".svg";
        if (mime.contains("zip")) return ".zip";
        if (mime.contains("csv")) return ".csv";
        return ".bin";
    }

    /** data:...;base64,XXX 를 저장한다. (라벨 PNG 등) */
    private void saveDataUrl(String dataUrl, String mimeHint, String fileName) throws Exception {
        if (dataUrl == null || !dataUrl.startsWith("data:")) throw new IllegalArgumentException("not data url");
        if (isDuplicateSave(dataUrl, fileName)) return;
        int comma = dataUrl.indexOf(',');
        if (comma < 0) throw new IllegalArgumentException("bad data url");
        String meta = dataUrl.substring(5, comma);
        String payload = dataUrl.substring(comma + 1);
        boolean base64 = meta.toLowerCase().contains("base64");
        String mime = mimeHint;
        int semi = meta.indexOf(';');
        String metaMime = semi >= 0 ? meta.substring(0, semi) : meta;
        if (metaMime != null && metaMime.contains("/")) mime = metaMime;
        if (mime == null || mime.isEmpty() || mime.equals("text/plain")) {
            if (fileName != null && fileName.toLowerCase().endsWith(".png")) mime = "image/png";
        }
        byte[] bytes = base64
                ? Base64.decode(payload, Base64.DEFAULT)
                : URLDecoder.decode(payload, "UTF-8").getBytes("UTF-8");

        String name = fileName != null && !fileName.trim().isEmpty() ? fileName.trim() : null;
        if (name == null || name.startsWith("downloadfile") || name.startsWith("data:")) {
            name = "geckodonia-" + System.currentTimeMillis() + guessExtension(mime);
        }
        name = name.replaceAll("[\\\\/:*?\"<>|]+", "_");

        SaveResult saved = writeToPublicStorage(bytes, mime, name);
        if (saved != null) {
            runOnUiThread(() -> toast("저장했습니다 · " + saved.label));
        } else {
            runOnUiThread(() -> toast("파일을 저장하지 못했습니다"));
        }
    }

    private static class SaveResult {
        final String label;
        final Uri uri;

        SaveResult(String label, Uri uri) {
            this.label = label;
            this.uri = uri;
        }
    }

    private SaveResult writeToPublicStorage(byte[] bytes, String mime, String name) {
        boolean isImage = mime != null && mime.startsWith("image/");
        String sub = isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS;
        String relPath = sub + "/Geckodonia";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime != null ? mime : "application/octet-stream");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);
                Uri collection = isImage
                        ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                        : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri target = getContentResolver().insert(collection, values);
                if (target == null) return null;
                try (OutputStream os = getContentResolver().openOutputStream(target)) {
                    if (os == null) return null;
                    os.write(bytes);
                }
                return new SaveResult(relPath + "/" + name, target);
            }
            File dir = new File(Environment.getExternalStoragePublicDirectory(sub), "Geckodonia");
            if (!dir.exists() && !dir.mkdirs()) return null;
            File out = new File(dir, name);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(bytes);
            }
            MediaScannerConnection.scanFile(this, new String[]{out.getAbsolutePath()},
                    new String[]{mime != null ? mime : "application/octet-stream"}, null);
            return new SaveResult(relPath + "/" + name, Uri.fromFile(out));
        } catch (Exception e) {
            return null;
        }
    }

    /* ------------------------------------------------------------------ */
    /* 오류 화면 · 뒤로가기 · 유틸                                          */
    /* ------------------------------------------------------------------ */

    private LinearLayout buildErrorView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getColor(R.color.brand_dark));
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        TextView title = new TextView(this);
        title.setText(R.string.error_title);
        title.setTextColor(getColor(R.color.brand_text));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);

        TextView body = new TextView(this);
        body.setText(R.string.error_body);
        body.setTextColor(getColor(R.color.brand_text_dim));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyLp.topMargin = dp(10);

        errorDetail = new TextView(this);
        errorDetail.setTextColor(getColor(R.color.brand_text_dim));
        errorDetail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        errorDetail.setGravity(Gravity.CENTER);
        errorDetail.setVisibility(View.GONE);
        LinearLayout.LayoutParams detailLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        detailLp.topMargin = dp(8);

        Button retry = new Button(this);
        retry.setText(R.string.error_retry);
        retry.setAllCaps(false);
        retry.setTextColor(Color.BLACK);
        retry.setBackgroundTintList(ColorStateList.valueOf(getColor(R.color.brand_lime)));
        LinearLayout.LayoutParams retryLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        retryLp.topMargin = dp(22);
        retry.setPadding(dp(28), dp(10), dp(28), dp(10));
        retry.setOnClickListener(v -> {
            if (errorView != null) errorView.setVisibility(View.GONE);
            if (progress != null) progress.setVisibility(View.VISIBLE);
            if (web != null) web.loadUrl(START_URL);
        });

        box.addView(title);
        box.addView(body, bodyLp);
        box.addView(errorDetail, detailLp);
        box.addView(retry, retryLp);
        return box;
    }

    private void showError(String detail) {
        if (progress != null) progress.setVisibility(View.GONE);
        if (errorView == null) return;
        errorView.setVisibility(View.VISIBLE);
        if (detail != null && !detail.isEmpty() && errorDetail != null) {
            errorDetail.setText(detail);
            errorDetail.setVisibility(View.VISIBLE);
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_DOWN) {
            if (errorView != null && errorView.getVisibility() == View.VISIBLE) {
                if (web != null && web.canGoBack()) {
                    errorView.setVisibility(View.GONE);
                    web.goBack();
                    return true;
                }
                return super.onKeyDown(keyCode, event);
            }
            if (web != null && web.canGoBack()) {
                web.goBack();
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (errorView != null && errorView.getVisibility() == View.VISIBLE) {
            errorView.setVisibility(View.GONE);
            if (web != null && web.canGoBack()) {
                web.goBack();
                return;
            }
        }
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (printer != null) {
            printer.release();
            printer = null;
        }
        if (web != null) {
            web.setWebChromeClient(null);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value,
                getResources().getDisplayMetrics()));
    }
}
