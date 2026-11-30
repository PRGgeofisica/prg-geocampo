package com.prg.geocampo;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.GnssStatus;
import android.location.LocationManager;
import android.location.OnNmeaMessageListener;
import android.os.Handler;
import android.os.Looper;

import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "GnssTelemetry")
public class GnssTelemetryPlugin extends Plugin {
    private LocationManager locationManager;
    private GnssStatus.Callback gnssCallback;
    private OnNmeaMessageListener nmeaListener;
    private boolean listening = false;

    private volatile int usedCount = 0;
    private volatile int visibleCount = 0;
    private volatile double latestHdop = 0.0;
    private volatile List<JSObject> latestSatellites = new ArrayList<>();

    private String mapConstellation(int type) {
        switch (type) {
            case GnssStatus.CONSTELLATION_GPS:
                return "GPS";
            case GnssStatus.CONSTELLATION_GLONASS:
                return "GLONASS";
            case GnssStatus.CONSTELLATION_GALILEO:
                return "Galileo";
            case GnssStatus.CONSTELLATION_BEIDOU:
                return "BeiDou";
            case GnssStatus.CONSTELLATION_QZSS:
                return "QZSS";
            case GnssStatus.CONSTELLATION_SBAS:
                return "SBAS";
            default:
                return "Otro";
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startListening(PluginCall call) {
        Context ctx = getContext();
        if (ActivityCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            call.resolve();
            return;
        }
        if (listening) {
            call.resolve();
            return;
        }

        locationManager = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (locationManager == null) {
            call.resolve();
            return;
        }

        Handler mainHandler = new Handler(Looper.getMainLooper());
        gnssCallback = new GnssStatus.Callback() {
            @Override
            public void onSatelliteStatusChanged(GnssStatus status) {
                int count = status.getSatelliteCount();
                int used = 0;
                List<JSObject> list = new ArrayList<>(count);
                for (int i = 0; i < count; i++) {
                    boolean inFix = status.usedInFix(i);
                    if (inFix) used++;
                    JSObject obj = new JSObject();
                    obj.put("svid", status.getSvid(i));
                    obj.put("constellation", mapConstellation(status.getConstellationType(i)));
                    obj.put("cn0DbHz", Math.round(status.getCn0DbHz(i) * 10.0) / 10.0);
                    obj.put("elevationDeg", Math.round(status.getElevationDegrees(i) * 10.0) / 10.0);
                    obj.put("azimuthDeg", Math.round(status.getAzimuthDegrees(i) * 10.0) / 10.0);
                    obj.put("usedInFix", inFix);
                    list.add(obj);
                }
                visibleCount = count;
                usedCount = used;
                latestSatellites = list;
            }
        };

        nmeaListener = (message, timestamp) -> {
            if (message == null) return;
            try {
                // Parse HDOP from GSA ($GPGSA / $GNGSA -> field 16) or GGA ($GPGGA / $GNGGA -> field 8)
                if (message.contains("GSA,")) {
                    String clean = message.split("\\*")[0];
                    String[] parts = clean.split(",");
                    if (parts.length >= 17 && !parts[16].isEmpty()) {
                        double h = Double.parseDouble(parts[16]);
                        if (h > 0 && h < 50) latestHdop = h;
                    }
                } else if (message.contains("GGA,")) {
                    String clean = message.split("\\*")[0];
                    String[] parts = clean.split(",");
                    if (parts.length >= 9 && !parts[8].isEmpty()) {
                        double h = Double.parseDouble(parts[8]);
                        if (h > 0 && h < 50) latestHdop = h;
                    }
                }
            } catch (Exception ignored) {
            }
        };

        mainHandler.post(() -> {
            try {
                locationManager.registerGnssStatusCallback(gnssCallback, mainHandler);
                locationManager.addNmeaListener(nmeaListener, mainHandler);
                listening = true;
            } catch (Exception ignored) {
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        if (locationManager != null && listening) {
            try {
                if (gnssCallback != null) locationManager.unregisterGnssStatusCallback(gnssCallback);
                if (nmeaListener != null) locationManager.removeNmeaListener(nmeaListener);
            } catch (Exception ignored) {
            }
            listening = false;
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("usedCount", usedCount);
        ret.put("visibleCount", visibleCount);
        ret.put("hdop", latestHdop);
        JSArray arr = new JSArray();
        List<JSObject> snapshot = latestSatellites;
        for (JSObject s : snapshot) {
            arr.put(s);
        }
        ret.put("satellites", arr);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        if (locationManager != null && listening) {
            try {
                if (gnssCallback != null) locationManager.unregisterGnssStatusCallback(gnssCallback);
                if (nmeaListener != null) locationManager.removeNmeaListener(nmeaListener);
            } catch (Exception ignored) {
            }
            listening = false;
        }
        super.handleOnDestroy();
    }
}
