package co.jym.contable;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JymPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
