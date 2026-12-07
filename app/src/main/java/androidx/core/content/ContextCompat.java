package androidx.core.content;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Process;

/**
 * 네모닉 SDK(NemonicSdk.aar)가 참조하는 androidx.core.content.ContextCompat 의 최소 구현.
 *
 * 이 앱은 AndroidX 전체를 넣지 않고 aapt2 + javac + d8 로만 빌드한다.
 * SDK 는 ContextCompat.checkSelfPermission(Context, String) 한 메서드만 사용하므로
 * (NPrinterScanController 의 권한 점검) 동일 동작을 플랫폼 API 로 직접 구현한다.
 * minSdk 24 이상이므로 Context.checkPermission 이 항상 존재한다.
 */
public final class ContextCompat {

    private ContextCompat() {
    }

    public static int checkSelfPermission(Context context, String permission) {
        if (context == null || permission == null) return PackageManager.PERMISSION_DENIED;
        return context.checkPermission(permission, Process.myPid(), Process.myUid());
    }
}
