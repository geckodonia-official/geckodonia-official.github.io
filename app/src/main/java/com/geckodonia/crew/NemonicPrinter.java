package com.geckodonia.crew;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.WebView;

import com.mangoslab.nemonicsdk.INPrinterControllerCallback;
import com.mangoslab.nemonicsdk.INPrinterScanControllerCallback;
import com.mangoslab.nemonicsdk.NPrintInfo;
import com.mangoslab.nemonicsdk.NPrinter;
import com.mangoslab.nemonicsdk.NPrinterController;
import com.mangoslab.nemonicsdk.NPrinterScanController;
import com.mangoslab.nemonicsdk.constants.NConnectState;
import com.mangoslab.nemonicsdk.constants.NPrintImageLength;
import com.mangoslab.nemonicsdk.constants.NPrintQuality;
import com.mangoslab.nemonicsdk.constants.NPrinterType;
import com.mangoslab.nemonicsdk.constants.NResult;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 네모닉(MANGOSLAB) MIP-001L 라벨 프린터를 WebView 페이지에 직접 연결한다.
 *
 * 공식 Android SDK(NemonicSdk.aar 2.0.0)의 NPrinterScanController(스캔) /
 * NPrinterController(연결·출력)를 감싸고, 결과는 window.__gcNemonic(JSON) 콜백으로
 * 페이지에 돌려준다. 페이지 쪽 얇은 래퍼는 crew/nemonic.js.
 */
class NemonicPrinter implements INPrinterControllerCallback, INPrinterScanControllerCallback {

    private static final String PREF = "nemonic";
    private static final String KEY_PRINTER = "printer";
    private static final int SCAN_MS = 12000;
    private static final int CONNECT_WAIT_MS = 20000;
    private static final int PRINT_TIMEOUT_MS = 90000;

    private final Activity activity;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private NPrinterController controller;
    private NPrinterScanController scanner;
    private NPrinter printer;
    private boolean scanning;
    private boolean connecting;
    private boolean printing;
    private String printId = "0";
    private int printSeq = 0;

    private final Map<String, JSONObject> found = java.util.Collections.synchronizedMap(new LinkedHashMap<String, JSONObject>());
    private boolean permissionResultPending;

    NemonicPrinter(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    /* ------------------------------------------------------------------ */
    /* 상태                                                                */
    /* ------------------------------------------------------------------ */

    JSONObject status() {
        JSONObject o = new JSONObject();
        try {
            o.put("available", true);
            o.put("sdk", "2.0.0");
            boolean perm = hasPermissions();
            o.put("permissions", perm);
            o.put("bluetooth", perm && bluetoothEnabled());
            o.put("scanning", scanning);
            o.put("connecting", connecting);
            o.put("printing", printing);
            o.put("state", controller == null ? NConnectState.DISCONNECTED.getValue()
                    : safeState(controller));
            o.put("connected", isConnected());
            NPrinter p = printer != null ? printer : savedPrinter();
            o.put("printer", p == null ? JSONObject.NULL : printerJson(p));
            o.put("saved", savedPrinter() != null ? printerJson(savedPrinter()) : JSONObject.NULL);
        } catch (Exception e) {
            try {
                o.put("available", true);
            } catch (Exception ignored) {
            }
        }
        return o;
    }

    private int safeState(NPrinterController c) {
        try {
            return c.getConnectState();
        } catch (Exception e) {
            return NConnectState.DISCONNECTED.getValue();
        }
    }

    private boolean isConnected() {
        return controller != null && safeState(controller) == NConnectState.CONNECTED.getValue();
    }

    private JSONObject printerJson(NPrinter p) {
        JSONObject o = new JSONObject();
        try {
            o.put("name", p.getName());
            o.put("mac", p.getMacAddress());
            o.put("type", p.getType() != null ? p.getType().name() : "NEMONIC_LABEL");
            o.put("label", p.isLabel());
        } catch (Exception ignored) {
        }
        return o;
    }

    /* ------------------------------------------------------------------ */
    /* 권한                                                                */
    /* ------------------------------------------------------------------ */

    private String[] neededPermissions() {
        if (Build.VERSION.SDK_INT >= 31) {
            return new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};
        }
        if (Build.VERSION.SDK_INT >= 29) {
            return new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        }
        return new String[]{Manifest.permission.ACCESS_COARSE_LOCATION};
    }

    boolean hasPermissions() {
        for (String p : neededPermissions()) {
            if (activity.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private String[] missingPermissions() {
        List<String> out = new ArrayList<>();
        for (String p : neededPermissions()) {
            if (activity.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) out.add(p);
        }
        return out.toArray(new String[0]);
    }

    /** JS에서 부를 때: 부족한 권한을 요청하고, 결과는 이벤트로 알린다. */
    JSONObject requestPermissions() {
        JSONObject o = new JSONObject();
        try {
            if (hasPermissions()) {
                o.put("ok", true);
                o.put("granted", true);
                return o;
            }
            String[] missing = missingPermissions();
            permissionResultPending = true;
            o.put("ok", true);
            o.put("granted", false);
            ui.post(() -> {
                try {
                    activity.requestPermissions(missing, MainActivity.REQ_NEMONIC_PERMISSION);
                } catch (Throwable ignored) {
                    permissionResultPending = false;
                }
            });
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("message", String.valueOf(e.getMessage()));
            } catch (Exception ignored) {
            }
        }
        return o;
    }

    void onPermissionResult() {
        if (!permissionResultPending) return;
        permissionResultPending = false;
        JSONObject o = new JSONObject();
        try {
            o.put("type", "permission");
            o.put("granted", hasPermissions());
        } catch (Exception ignored) {
        }
        emit(o);
    }

    private boolean bluetoothEnabled() {
        try {
            BluetoothManager bm = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
            return adapter != null && adapter.isEnabled();
        } catch (Exception e) {
            return false;
        }
    }

    /* ------------------------------------------------------------------ */
    /* 컨트롤러 준비                                                        */
    /* ------------------------------------------------------------------ */

    private NPrinterController controller() {
        if (controller == null) {
            controller = new NPrinterController(activity, this);
            try {
                controller.setPrintTimeout(false, PRINT_TIMEOUT_MS);
            } catch (Throwable ignored) {
            }
        }
        return controller;
    }

    /* ------------------------------------------------------------------ */
    /* 스캔                                                                */
    /* ------------------------------------------------------------------ */

    JSONObject scan(boolean restart) {
        JSONObject o = new JSONObject();
        try {
            if (!hasPermissions()) {
                o.put("ok", false);
                o.put("result", NResult.BLUETOOTH_NO_PERMISSION);
                o.put("message", "블루투스 권한이 필요합니다");
                requestPermissions();
                emitStatus();
                return o;
            }
            if (!bluetoothEnabled()) {
                o.put("ok", false);
                o.put("result", NResult.BLUETOOTH_DISABLED);
                o.put("message", "블루투스가 꺼져 있습니다");
                return o;
            }
            if (scanning && !restart) {
                o.put("ok", true);
                o.put("scanning", true);
                return o;
            }
            found.clear();
            ui.post(() -> startScanOnUi());
            o.put("ok", true);
            o.put("scanning", true);
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("message", String.valueOf(e.getMessage()));
            } catch (Exception ignored) {
            }
        }
        return o;
    }

    private void startScanOnUi() {
        try {
            if (scanner == null) scanner = new NPrinterScanController(activity, this);
            if (scanner.isInScan()) scanner.stopScan();
            int r = scanner.startScan();
            if (r != NResult.OK) {
                scanning = false;
                emitEvent("scan-error", r);
                return;
            }
            scanning = true;
            emitEvent("scan-start", NResult.OK);
            ui.removeCallbacks(stopScanRunnable);
            ui.postDelayed(stopScanRunnable, SCAN_MS);
        } catch (Throwable t) {
            scanning = false;
            emitEvent("scan-error", NResult.SCAN_FAILED);
        }
    }

    private final Runnable stopScanRunnable = () -> stopScan();

    void stopScan() {
        ui.post(() -> {
            ui.removeCallbacks(stopScanRunnable);
            try {
                if (scanner != null && scanner.isInScan()) scanner.stopScan();
            } catch (Throwable ignored) {
            }
            scanning = false;
            emitEvent("scan-end", NResult.OK);
        });
    }

    @Override
    public void deviceFound(NPrinter p) {
        if (p == null || p.isEmpty()) return;
        String mac = p.getMacAddress();
        if (mac == null) return;
        JSONObject o = printerJson(p);
        found.put(mac, o);
        JSONObject ev = new JSONObject();
        try {
            ev.put("type", "printer");
            ev.put("printer", o);
        } catch (Exception ignored) {
        }
        emit(ev);
    }

    /* ------------------------------------------------------------------ */
    /* 연결                                                                */
    /* ------------------------------------------------------------------ */

    JSONObject connect(String name, String mac, String typeName) {
        JSONObject o = new JSONObject();
        try {
            NPrinter target = buildPrinter(name, mac, typeName);
            if (target == null) {
                o.put("ok", false);
                o.put("result", NResult.INVALID_PRINTER_NAME);
                o.put("message", "프린터 정보가 올바르지 않습니다");
                return o;
            }
            if (isConnected() && printer != null && mac != null && mac.equalsIgnoreCase(printer.getMacAddress())) {
                o.put("ok", true);
                o.put("connected", true);
                o.put("printer", printerJson(printer));
                return o;
            }
            if (connecting) {
                o.put("ok", false);
                o.put("result", NResult.ALREADY_CONNECTED);
                o.put("message", "연결 중입니다");
                return o;
            }
            connecting = true;
            printer = target;
            ui.post(() -> connectOnUi(target, true));
            o.put("ok", true);
            o.put("pending", true);
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("message", String.valueOf(e.getMessage()));
            } catch (Exception ignored) {
            }
        }
        return o;
    }

    JSONObject connectSaved() {
        JSONObject o = new JSONObject();
        NPrinter saved = savedPrinter();
        if (saved == null) {
            try {
                o.put("ok", false);
                o.put("result", NResult.NO_SELECTED_PRINTER);
                o.put("message", "저장된 프린터가 없습니다");
            } catch (Exception ignored) {
            }
            return o;
        }
        return connect(saved.getName(), saved.getMacAddress(),
                saved.getType() != null ? saved.getType().name() : "NEMONIC_LABEL");
    }

    private void connectOnUi(NPrinter target, boolean remember) {
        try {
            NPrinterController c = controller();
            if (safeState(c) != NConnectState.DISCONNECTED.getValue()) {
                try {
                    c.disconnect();
                } catch (Throwable ignored) {
                }
            }
            int r = c.connect(target);
            connecting = false;
            JSONObject ev = new JSONObject();
            ev.put("type", "connect");
            ev.put("result", r);
            ev.put("ok", r == NResult.OK);
            ev.put("message", messageOf(r));
            ev.put("state", safeState(c));
            if (r == NResult.OK) {
                printer = target;
                if (remember) savePrinter(target);
                ev.put("printer", printerJson(target));
            }
            emit(ev);
        } catch (Throwable t) {
            connecting = false;
            emitEvent("connect-error", NResult.CONNECT_ERROR);
        }
    }

    void disconnect() {
        ui.post(() -> {
            try {
                if (controller != null) controller.disconnect();
            } catch (Throwable ignored) {
            }
            printing = false;
            emitEvent("disconnect", NResult.OK);
        });
    }

    void forget() {
        activity.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit().remove(KEY_PRINTER).apply();
        emitStatus();
    }

    private NPrinter buildPrinter(String name, String mac, String typeName) {
        if (name == null || name.trim().isEmpty()) return null;
        String m = mac == null ? "" : mac.trim().toUpperCase();
        if (!m.isEmpty() && !NPrinter.checkMacAddress(m)) return null;
        NPrinterType type = NPrinterType.NEMONIC_LABEL;
        if (typeName != null && !typeName.trim().isEmpty()) {
            try {
                type = NPrinterType.valueOf(typeName.trim().toUpperCase());
            } catch (Throwable ignored) {
            }
        }
        return new NPrinter(type, name.trim(), m);
    }

    private void savePrinter(NPrinter p) {
        try {
            activity.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
                    .putString(KEY_PRINTER, printerJson(p).toString()).apply();
        } catch (Exception ignored) {
        }
    }

    private NPrinter savedPrinter() {
        try {
            SharedPreferences sp = activity.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            String raw = sp.getString(KEY_PRINTER, null);
            if (raw == null) return null;
            JSONObject o = new JSONObject(raw);
            return buildPrinter(o.optString("name", null), o.optString("mac", null),
                    o.optString("type", "NEMONIC_LABEL"));
        } catch (Exception e) {
            return null;
        }
    }

    /* ------------------------------------------------------------------ */
    /* 출력                                                                */
    /* ------------------------------------------------------------------ */

    JSONObject printBase64(String dataUrl, String quality, int copies, boolean dither) {
        JSONObject o = new JSONObject();
        try {
            if (dataUrl == null || !dataUrl.startsWith("data:")) {
                o.put("ok", false);
                o.put("result", NResult.INVALID_PARAMETER);
                o.put("message", "이미지 데이터가 없습니다");
                return o;
            }
            if (!isConnected() || printer == null) {
                o.put("ok", false);
                o.put("result", NResult.NOT_CONNECTED);
                o.put("message", "프린터가 연결되어 있지 않습니다");
                return o;
            }
            if (printing) {
                o.put("ok", false);
                o.put("result", NResult.SEND_FAILED);
                o.put("message", "이전 라벨을 출력하는 중입니다");
                return o;
            }
            printId = "p" + (++printSeq);
            o.put("ok", true);
            o.put("id", printId);
            final String id = printId;
            final int n = Math.max(1, Math.min(20, copies));
            ui.post(() -> printOnUi(id, dataUrl, quality, n, dither));
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("message", String.valueOf(e.getMessage()));
            } catch (Exception ignored) {
            }
        }
        return o;
    }

    private void printOnUi(String id, String dataUrl, String quality, int copies, boolean dither) {
        printing = true;
        final int n = copies;
        final String q = quality;
        final boolean d = dither;
        /* 라벨 PNG 디코딩·축소는 큰 메모리를 쓰고 수십~수백 ms 가 걸린다.
           메인 스레드에서 하지 않고 백그라운드에서 만든 뒤, 프린터 호출만 메인에서 한다. */
        Thread worker = new Thread(() -> {
            Bitmap bmp = null;
            String failure = null;
            try {
                bmp = decode(dataUrl);
                if (bmp != null) bmp = fit(bmp);
            } catch (Throwable t) {
                failure = String.valueOf(t.getMessage());
            }
            final Bitmap prepared = bmp;
            final String reason = failure;
            ui.post(() -> {
                if (prepared == null) {
                    finishPrint(id, NResult.INVALID_PARAMETER,
                            reason != null ? reason : "이미지를 읽지 못했습니다");
                    return;
                }
                sendPrint(id, prepared, q, n, d);
            });
        }, "crew-print-decode");
        worker.setDaemon(true);
        worker.start();
    }

    /** 프린터 SDK 호출은 메인 스레드에서 한다. */
    private void sendPrint(String id, Bitmap bmp, String quality, int copies, boolean dither) {
        try {
            NPrintInfo info = new NPrintInfo(printer, bmp);
            info.setCopies(copies)
                    .setPrintQuality(qualityOf(quality))
                    .setEnableDither(dither)
                    .setEnableLastPageCut(true);
            int r = controller().print(info);
            if (r < 0) {
                finishPrint(id, r, messageOf(r));
                return;
            }
            JSONObject ev = new JSONObject();
            ev.put("type", "print");
            ev.put("phase", "start");
            ev.put("id", id);
            emit(ev);
            ui.postDelayed(() -> {
                if (printing && id.equals(printId)) {
                    finishPrint(id, NResult.TIMEOUT, "응답이 없습니다 · 프린터 전원을 확인해 주세요");
                }
            }, PRINT_TIMEOUT_MS);
        } catch (Throwable t) {
            finishPrint(id, NResult.UNKNOWN, String.valueOf(t.getMessage()));
        }
    }

    private Bitmap decode(String dataUrl) {
        try {
            int comma = dataUrl.indexOf(',');
            if (comma < 0) return null;
            String payload = dataUrl.substring(comma + 1);
            String meta = dataUrl.substring(0, comma).toLowerCase();
            byte[] bytes = meta.contains("base64")
                    ? Base64.decode(payload, Base64.DEFAULT)
                    : android.net.Uri.decode(payload).getBytes("UTF-8");
            BitmapFactory.Options opt = new BitmapFactory.Options();
            opt.inPreferredConfig = Bitmap.Config.ARGB_8888;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opt);
        } catch (Throwable t) {
            return null;
        }
    }

    /** SDK 는 폭 576px 기준으로 리사이즈한다. MIP-001L 최대 높이는 2240px. */
    private Bitmap fit(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        if (w <= 0 || h <= 0) return src;
        int targetW = NPrintImageLength.PRINT_WIDTH;
        int targetH = Math.max(1, Math.round(h * (float) targetW / w));
        if (targetH > NPrintImageLength.MAX_LENGTH) {
            targetH = NPrintImageLength.MAX_LENGTH;
        }
        if (w == targetW && h == targetH) return src;
        Bitmap out = Bitmap.createScaledBitmap(src, targetW, targetH, true);
        if (out != src) src.recycle();
        return out;
    }

    private NPrintQuality qualityOf(String q) {
        if (q == null) return NPrintQuality.MIDDLE;
        String s = q.trim().toUpperCase();
        if (s.equals("LOW_FAST") || s.equals("FAST")) return NPrintQuality.LOW_FAST;
        if (s.equals("HIGH_SLOW") || s.equals("HIGH")) return NPrintQuality.HIGH_SLOW;
        return NPrintQuality.MIDDLE;
    }

    private void finishPrint(String id, int result, String message) {
        printing = false;
        JSONObject ev = new JSONObject();
        try {
            ev.put("type", "print");
            ev.put("phase", "complete");
            ev.put("id", id);
            ev.put("result", result);
            ev.put("ok", result == NResult.OK);
            ev.put("message", message != null ? message : messageOf(result));
        } catch (Exception ignored) {
        }
        emit(ev);
    }

    /* ------------------------------------------------------------------ */
    /* SDK 콜백                                                            */
    /* ------------------------------------------------------------------ */

    @Override
    public void disconnected() {
        printing = false;
        emitEvent("disconnected", NResult.OK);
    }

    @Override
    public void printProgress(int index, int total, int result) {
        JSONObject ev = new JSONObject();
        try {
            ev.put("type", "print");
            ev.put("phase", "progress");
            ev.put("id", printId);
            ev.put("index", index);
            ev.put("total", total);
            ev.put("result", result);
        } catch (Exception ignored) {
        }
        emit(ev);
    }

    @Override
    public void printComplete(int result) {
        finishPrint(printId, result, messageOf(result));
    }

    /* ------------------------------------------------------------------ */
    /* 페이지 통신                                                          */
    /* ------------------------------------------------------------------ */

    private void emitStatus() {
        JSONObject ev = new JSONObject();
        try {
            ev.put("type", "status");
            ev.put("status", status());
        } catch (Exception ignored) {
        }
        emit(ev);
    }

    private void emitEvent(String type, int result) {
        JSONObject ev = new JSONObject();
        try {
            ev.put("type", type);
            ev.put("result", result);
            ev.put("message", messageOf(result));
        } catch (Exception ignored) {
        }
        emit(ev);
    }

    private void emit(JSONObject ev) {
        if (ev == null) return;
        final String js = "(function(){try{var f=window.__gcNemonic;if(f)f(" + JSONObject.quote(ev.toString()) + ");}catch(e){}})();";
        ui.post(() -> {
            try {
                if (web != null) web.evaluateJavascript(js, null);
            } catch (Throwable ignored) {
            }
        });
    }

    void release() {
        ui.removeCallbacksAndMessages(null);
        try {
            if (scanner != null && scanner.isInScan()) scanner.stopScan();
        } catch (Throwable ignored) {
        }
        try {
            if (controller != null && safeState(controller) != NConnectState.DISCONNECTED.getValue()) {
                controller.disconnect();
            }
        } catch (Throwable ignored) {
        }
        controller = null;
        scanner = null;
    }

    static String messageOf(int result) {
        switch (result) {
            case NResult.OK:
                return "완료";
            case NResult.TIMEOUT:
                return "시간 초과";
            case NResult.CANCELED:
                return "취소됨";
            case NResult.BATTERY_LOW:
                return "배터리가 부족합니다";
            case NResult.BATTERY_NEED_CHARGE:
                return "충전이 필요합니다";
            case NResult.PAPER_NOT_MATCHED:
                return "라벨 규격이 맞지 않습니다";
            case NResult.UNAVAILABLE_CARTRIDGE:
                return "카트리지를 확인해 주세요";
            case NResult.BLUETOOTH_UNSUPPORTED:
                return "이 기기는 블루투스를 지원하지 않습니다";
            case NResult.BLUETOOTH_DISABLED:
                return "블루투스가 꺼져 있습니다";
            case NResult.BLUETOOTH_NO_PERMISSION:
                return "블루투스 권한이 필요합니다";
            case NResult.LOCATION_NO_PERMISSION:
                return "위치 권한이 필요합니다";
            case NResult.LOCATION_DISABLED:
                return "위치 서비스를 켜 주세요";
            case NResult.SCAN_FAILED:
                return "프린터 검색에 실패했습니다";
            case NResult.NO_SELECTED_PRINTER:
                return "프린터를 먼저 선택해 주세요";
            case NResult.NOT_CONNECTED:
                return "프린터가 연결되어 있지 않습니다";
            case NResult.ALREADY_CONNECTED:
                return "이미 연결되어 있습니다";
            case NResult.NOT_FOUND:
                return "프린터를 찾지 못했습니다";
            case NResult.CONNECT_ERROR:
            case NResult.CONNECT_FAILED:
                return "프린터 연결에 실패했습니다";
            case NResult.CONNECT_SERVICE_NOT_FOUND:
                return "프린터 서비스를 찾지 못했습니다";
            case NResult.IO_SEND_ERROR:
            case NResult.SEND_FAILED:
                return "데이터 전송에 실패했습니다";
            case NResult.INVALID_PRINTER_NAME:
                return "프린터 이름이 올바르지 않습니다";
            case NResult.NOT_MATCHED_PRINTER_TYPE:
                return "프린터 종류가 맞지 않습니다";
            case NResult.INVALID_PARAMETER:
                return "잘못된 요청입니다";
            case NResult.UNKNOWN:
            default:
                return "알 수 없는 오류 (" + result + ")";
        }
    }
}
