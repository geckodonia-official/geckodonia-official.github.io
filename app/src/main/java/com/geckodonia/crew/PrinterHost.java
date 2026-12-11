package com.geckodonia.crew;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.WebView;

import org.json.JSONObject;

/**
 * 네모닉(프린터) 브리지의 얇은 앞단.
 *
 * 앱을 켤 때 프린터 SDK 를 한 글자도 건드리지 않기 위한 계층이다.
 *   - 페이지가 부르는 상태 조회(nemonicStatus)만으로는 SDK 클래스(NemonicPrinter·NPrinterController)를
 *     만들지 않고, 안드로이드 기본 API 만으로 답한다(권한·블루투스·저장된 프린터).
 *   - 스캔·연결·출력처럼 실제로 프린터를 쓰는 순간에만 Impl 안에서 SDK 객체를 만든다.
 *
 * 이렇게 하면 첫 실행에서 SDK 클래스 검증·블루투스 바인딩이 메인 스레드를 잡지 않아
 * '게코도니아 크루이(가) 응답하지 않음'(ANR) 위험이 크게 줄어든다.
 */
class PrinterHost {

    private final Activity activity;
    private final WebView web;
    private Impl impl;

    PrinterHost(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    /** SDK 타입은 이 안에서만 쓴다 — 클래스 로딩도 실제로 프린터를 쓸 때 일어난다. */
    private static final class Impl {
        private final NemonicPrinter np;

        Impl(Activity activity, WebView web) {
            np = new NemonicPrinter(activity, web);
        }
    }

    private Impl impl() {
        if (impl == null) impl = new Impl(activity, web);
        return impl;
    }

    boolean created() {
        return impl != null;
    }

    /* ------------------------------------------------------------------ */
    /* 읽기 전용 — SDK 없이 답한다                                          */
    /* ------------------------------------------------------------------ */

    String status() {
        if (impl != null) {
            try {
                return impl.np.status().toString();
            } catch (Throwable ignored) {
                /* 아래 가벼운 상태로 대신한다 */
            }
        }
        return lightStatus(activity).toString();
    }

    /** 프린터를 아직 만들지 않은 상태에서도 페이지가 쓸 수 있는 최소 상태. */
    static JSONObject lightStatus(Activity activity) {
        JSONObject o = new JSONObject();
        try {
            boolean perm = hasPermissions(activity);
            o.put("available", true);
            o.put("sdk", "2.0.0");
            o.put("deferred", true);
            o.put("permissions", perm);
            o.put("bluetooth", perm && bluetoothEnabled(activity));
            o.put("scanning", false);
            o.put("connecting", false);
            o.put("printing", false);
            o.put("connected", false);
            o.put("state", -1);
            o.put("printer", JSONObject.NULL);
            o.put("saved", savedPrinterJson(activity));
        } catch (Throwable ignored) {
        }
        return o;
    }

    private static Object savedPrinterJson(Activity activity) {
        try {
            SharedPreferences sp = activity.getSharedPreferences("nemonic", Context.MODE_PRIVATE);
            String raw = sp.getString("printer", null);
            if (raw == null || raw.trim().isEmpty()) return JSONObject.NULL;
            return new JSONObject(raw);
        } catch (Throwable t) {
            return JSONObject.NULL;
        }
    }

    private static boolean hasPermissions(Activity activity) {
        try {
            for (String p : neededPermissions()) {
                if (activity.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
            }
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static String[] neededPermissions() {
        if (Build.VERSION.SDK_INT >= 31) {
            return new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};
        }
        if (Build.VERSION.SDK_INT >= 29) {
            return new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        }
        return new String[]{Manifest.permission.ACCESS_COARSE_LOCATION};
    }

    private static boolean bluetoothEnabled(Activity activity) {
        try {
            BluetoothManager bm = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
            return adapter != null && adapter.isEnabled();
        } catch (Throwable t) {
            return false;
        }
    }

    /* ------------------------------------------------------------------ */
    /* 실제 동작 — 이때 SDK 가 만들어진다                                   */
    /* ------------------------------------------------------------------ */

    String scan(boolean restart) {
        try {
            return impl().np.scan(restart).toString();
        } catch (Throwable t) {
            return error("프린터 검색을 시작하지 못했습니다");
        }
    }

    void stopScan() {
        try {
            if (impl != null) impl.np.stopScan();
        } catch (Throwable ignored) {
        }
    }

    String connect(String name, String mac, String type) {
        try {
            return impl().np.connect(name, mac, type).toString();
        } catch (Throwable t) {
            return error("프린터에 연결하지 못했습니다");
        }
    }

    String connectSaved() {
        try {
            return impl().np.connectSaved().toString();
        } catch (Throwable t) {
            return error("프린터에 연결하지 못했습니다");
        }
    }

    void disconnect() {
        try {
            if (impl != null) impl.np.disconnect();
        } catch (Throwable ignored) {
        }
    }

    void forget() {
        try {
            if (impl != null) impl.np.forget();
        } catch (Throwable ignored) {
        }
    }

    String requestPermissions() {
        try {
            return impl().np.requestPermissions().toString();
        } catch (Throwable t) {
            return error("권한을 요청하지 못했습니다");
        }
    }

    String printBase64(String dataUrl, String quality, int copies, boolean dither) {
        try {
            return impl().np.printBase64(dataUrl, quality, copies, dither).toString();
        } catch (Throwable t) {
            return error("출력을 시작하지 못했습니다");
        }
    }

    void onPermissionResult() {
        try {
            if (impl != null) impl.np.onPermissionResult();
        } catch (Throwable ignored) {
        }
    }

    void release() {
        try {
            if (impl != null) impl.np.release();
        } catch (Throwable ignored) {
        }
        impl = null;
    }

    private static String error(String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            o.put("message", message);
        } catch (Throwable ignored) {
        }
        return o.toString();
    }
}
