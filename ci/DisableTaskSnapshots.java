// Runs only in the shell of the disposable API 37 emulator, outside the app.
// The ranchu graphics driver aborts system_server when the launcher reads a
// task thumbnail. Look up the platform method by name because Binder IDs vary.
public final class DisableTaskSnapshots {
    public static void main(String[] args) throws ReflectiveOperationException {
        Object binder = Class.forName("android.os.ServiceManager")
                .getMethod("getService", String.class).invoke(null, "window");
        Object window = Class.forName("android.view.IWindowManager$Stub")
                .getMethod("asInterface", Class.forName("android.os.IBinder")).invoke(null, binder);
        Class.forName("android.view.IWindowManager")
                .getMethod("setTaskSnapshotEnabled", boolean.class).invoke(window, false);
    }
}
