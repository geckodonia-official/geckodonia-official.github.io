package com.geckodonia.crew;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.io.File;
import java.io.FileOutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 메인(UI) 스레드 감시기 + 지난 실행 사고 기록.
 *
 * 앱이 '응답하지 않음'(ANR)으로 멈췄을 때 무슨 일이 있었는지 알 수 있도록,
 *   · 1초마다 메인 스레드에 신호를 보내고,
 *   · 4초 넘게 메인 스레드가 그 신호를 처리하지 못하면 그 순간의 메인 스레드 스택을 남긴다.
 * 기록은 SharedPreferences(ui/last_anr)와 files/crew-anr.txt 에 남고,
 * 다음 실행에서 화면 위에 한 줄로 알려 준다(탭하면 복사).
 *
 * 또 Android 11(API 30)+ 에서는 시스템이 남긴 종료 사유(ApplicationExitInfo)도 읽어
 * ANR·저메모리·크래시 여부를 같이 기록한다.
 */
final class AnrWatch {

    private static final String PREF = "ui";
    private static final String KEY_ANR = "last_anr";
    private static final String KEY_EXIT = "last_exit";
    private static final long PING_MS = 1000L;
    private static final int STRIKES = 4;          /* 4초 무응답이면 기록 */
    private static final long REPORT_GAP_MS = 60000L; /* 기록은 1분에 한 번까지 */
    private static volatile boolean started;

    private AnrWatch() {
    }

    static void start(Activity activity) {
        if (started) return;
        started = true;
        final Context app = activity.getApplicationContext();
        final Handler ui = new Handler(Looper.getMainLooper());

        Thread thread = new Thread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 30) Exit.reasons(app);
            } catch (Throwable ignored) {
            }
            int missed = 0;
            long lastReport = 0L;
            while (true) {
                final AtomicBoolean beat = new AtomicBoolean(false);
                ui.post(() -> beat.set(true));
                try {
                    Thread.sleep(PING_MS);
                } catch (InterruptedException e) {
                    return;
                }
                if (beat.get()) {
                    missed = 0;
                    continue;
                }
                missed++;
                if (missed < STRIKES) continue;
                missed = 0;
                long now = System.currentTimeMillis();
                if (now - lastReport < REPORT_GAP_MS) continue;
                lastReport = now;
                try {
                    record(app, stackOf(ui.getLooper().getThread()));
                } catch (Throwable ignored) {
                }
            }
        }, "crew-anr-watch");
        thread.setDaemon(true);
        thread.start();
    }

    private static String stackOf(Thread target) {
        StringBuilder sb = new StringBuilder();
        try {
            StackTraceElement[] st = target.getStackTrace();
            int n = 0;
            for (StackTraceElement e : st) {
                sb.append("    at ").append(e.toString()).append('\n');
                if (++n >= 40) break;
            }
        } catch (Throwable ignored) {
        }
        return sb.toString();
    }

    private static void record(Context app, String stack) {
        String stamp = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.KOREA).format(new Date());
        String head = stamp + " · 메인 스레드 4초 이상 무응답\n";
        String body = head + stack;

        try {
            SharedPreferences p = app.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            p.edit().putString(KEY_ANR, body).apply();
        } catch (Throwable ignored) {
        }
        try {
            File dir = app.getExternalFilesDir(null);
            if (dir == null) dir = app.getFilesDir();
            File out = new File(dir, "crew-anr.txt");
            FileOutputStream fos = new FileOutputStream(out, true);
            fos.write((body + "\n").getBytes("UTF-8"));
            fos.close();
        } catch (Throwable ignored) {
        }
    }

    /** 다음 실행에서 보여 줄 지난 무응답 기록 (없으면 null). */
    static String lastReport(Context context) {
        try {
            return context.getSharedPreferences(PREF, Context.MODE_PRIVATE).getString(KEY_ANR, null);
        } catch (Throwable t) {
            return null;
        }
    }

    /** 시스템이 남긴 마지막 종료 사유 (ANR·저메모리 등). */
    static String lastExit(Context context) {
        try {
            return context.getSharedPreferences(PREF, Context.MODE_PRIVATE).getString(KEY_EXIT, null);
        } catch (Throwable t) {
            return null;
        }
    }

    static void clear(Context context) {
        try {
            context.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
                    .remove(KEY_ANR)
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    /** Android 11+ 종료 사유 조회. 이 클래스는 API 30 이상에서만 로딩된다. */
    private static final class Exit {
        static void reasons(Context app) {
            try {
                ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
                if (am == null) return;
                List<ApplicationExitInfo> list =
                        am.getHistoricalProcessExitReasons(app.getPackageName(), 0, 8);
                if (list == null) return;
                for (ApplicationExitInfo info : list) {
                    int reason = info.getReason();
                    if (reason != ApplicationExitInfo.REASON_ANR
                            && reason != ApplicationExitInfo.REASON_LOW_MEMORY
                            && reason != ApplicationExitInfo.REASON_CRASH
                            && reason != ApplicationExitInfo.REASON_CRASH_NATIVE
                            && reason != ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE) {
                        continue;
                    }
                    String when = new SimpleDateFormat("MM-dd HH:mm", Locale.KOREA)
                            .format(new Date(info.getTimestamp()));
                    String text = when + " · " + reasonName(reason);
                    CharSequence desc = info.getDescription();
                    if (desc != null && desc.length() > 0) text += " · " + desc;
                    app.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
                            .putString(KEY_EXIT, text).apply();
                    return;
                }
            } catch (Throwable ignored) {
            }
        }

        private static String reasonName(int reason) {
            switch (reason) {
                case ApplicationExitInfo.REASON_ANR:
                    return "ANR(응답 없음)";
                case ApplicationExitInfo.REASON_LOW_MEMORY:
                    return "메모리 부족";
                case ApplicationExitInfo.REASON_CRASH:
                    return "자바 크래시";
                case ApplicationExitInfo.REASON_CRASH_NATIVE:
                    return "네이티브 크래시";
                case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE:
                    return "자원 과다 사용";
                default:
                    return "종료(" + reason + ")";
            }
        }
    }
}
