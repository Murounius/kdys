package tr.kdys.client;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Sıfır harici bağımlılıkla (AndroidX FileProvider gerektirmeden)
 * indirilen KDYS güncelleme APK dosyasını Android Paket Yükleyiciye sunar.
 */
public class ApkUpdateProvider extends ContentProvider {
    public static final String AUTHORITY = "tr.kdys.client.apkprovider";
    public static final String APK_FILE_NAME = "kdys-update.apk";

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (getContext() == null) throw new FileNotFoundException("Context null");
        File apkFile = new File(getContext().getCacheDir(), APK_FILE_NAME);
        if (!apkFile.exists()) {
            throw new FileNotFoundException("APK bulunamadi: " + apkFile.getAbsolutePath());
        }
        return ParcelFileDescriptor.open(apkFile, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
