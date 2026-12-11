package com.geckodonia.crew;

import android.app.Application;
import android.content.SharedPreferences;

import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * 앱 전역 예외 처리기.
 *
 * 시작 직후(8초 안)에 죽는 경우는 다음 실행을 '안전 모드'(WebView만)로 띄우도록
 * 표시하고, 원인을 SharedPreferences + 외부 files 폴더(crew-last-crash.txt)에 남긴다.
 * 어디서 죽어도 사용자가 앱을 다시 켜면 화면에 원인이 보이거나, 최소한 앱이 뜬다.
 */
public class CrewApp extends Application {

    private static final long STARTED_AT = System.currentTimeMillis();
    private static final long STARTUP_WINDOW_MS = 8000L;

    @Override
    public void onCreate() {
        super.onCreate();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                StringWriter sw = new StringWriter();
                error.printStackTrace(new PrintWriter(sw));
                String trace = sw.toString();

                boolean startup = System.currentTimeMillis() - STARTED_AT < STARTUP_WINDOW_MS;
                SharedPreferences p = getSharedPreferences("ui", MODE_PRIVATE);
                SharedPreferences.Editor ed = p.edit()
                        .putString("last_crash", "[" + error.getClass().getSimpleName() + "] "
                                + String.valueOf(error.getMessage()));
                if (startup) ed.putBoolean("safe_mode", true);
                ed.apply();

                try {
                    File dir = getExternalFilesDir(null);
                    if (dir != null) {
                        FileOutputStream fos = new FileOutputStream(new File(dir, "crew-last-crash.txt"), false);
                        fos.write(trace.getBytes("UTF-8"));
                        fos.close();
                    }
                } catch (Throwable ignored) {
                }
            } catch (Throwable ignored) {
            }
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }
}
