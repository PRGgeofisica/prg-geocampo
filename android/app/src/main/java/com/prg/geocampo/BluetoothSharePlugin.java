package com.prg.geocampo;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.util.List;

@CapacitorPlugin(name = "BluetoothShare")
public class BluetoothSharePlugin extends Plugin {

    @PluginMethod
    public void sendFile(PluginCall call) {
        String fileName = call.getString("fileName", "proyecto.prgproj.zip");
        String base64Data = call.getString("base64Data", "");
        String mimeType = call.getString("mimeType", "application/zip");
        boolean preferBluetooth = Boolean.TRUE.equals(call.getBoolean("preferBluetooth", true));

        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            File outFile = new File(getContext().getCacheDir(), fileName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
            }

            String authority = getContext().getPackageName() + ".fileprovider";
            Uri uri = FileProvider.getUriForFile(getContext(), authority, outFile);

            Intent baseIntent = new Intent(Intent.ACTION_SEND);
            baseIntent.setType(mimeType);
            baseIntent.putExtra(Intent.EXTRA_STREAM, uri);
            baseIntent.putExtra(Intent.EXTRA_SUBJECT, fileName);
            baseIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            if (preferBluetooth) {
                PackageManager pm = getContext().getPackageManager();
                List<ResolveInfo> resInfo = pm.queryIntentActivities(baseIntent, PackageManager.MATCH_DEFAULT_ONLY);
                for (ResolveInfo ri : resInfo) {
                    String pkg = ri.activityInfo.packageName;
                    if (pkg != null && pkg.toLowerCase().contains("bluetooth")) {
                        Intent btIntent = new Intent(baseIntent);
                        btIntent.setPackage(pkg);
                        btIntent.setClassName(pkg, ri.activityInfo.name);
                        getContext().grantUriPermission(pkg, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        getActivity().startActivity(btIntent);
                        call.resolve();
                        return;
                    }
                }
            }

            // Fallback to system chooser (shows Bluetooth, Quick Share, Nearby, etc.)
            Intent chooser = Intent.createChooser(baseIntent, "Enviar proyecto por Bluetooth / Quick Share");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo abrir Bluetooth: " + e.getMessage());
        }
    }
}
