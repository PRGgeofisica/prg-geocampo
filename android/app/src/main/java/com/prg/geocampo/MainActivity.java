package com.prg.geocampo;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GnssTelemetryPlugin.class);
        registerPlugin(BluetoothSharePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
