package es.carniceriarodri.bluebal;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.UUID;
import org.json.JSONObject;

// Puente entre el JavaScript de Mostrador (ble_shim.js) y el Bluetooth real del
// teléfono. Solo entiende lo que Mostrador necesita para imprimir en la 420B:
// buscar el aparato por su nombre, conectar y escribir los datos de la etiqueta.
// No se ha podido probar con una 420B real: revísalo con la impresora delante
// antes de usarlo a diario, y avisa de cualquier fallo para ajustarlo.
public class BleBridge {
    private final MainActivity activity;
    private final WebView webView;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;

    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic writeChar;
    private int pendingWriteCallbackId = -1;
    private BluetoothLeScanner scanner;
    private int pendingRequestId = -1;
    private String pendingDeviceName;
    private int permissionRequestCode = 9001;

    BleBridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.prefs = activity.getSharedPreferences("bluebal_ble", Context.MODE_PRIVATE);
    }

    private void toJs(String js) {
        main.post(() -> webView.evaluateJavascript(js, null));
    }

    private void resolve(int id, String json) {
        toJs("window.__bleResolve(" + id + "," + (json == null ? "null" : "'" + json.replace("'", "\\'") + "'") + ")");
    }

    private void reject(int id, String name, String message) {
        toJs("window.__bleReject(" + id + ",'" + name + "','" + message.replace("'", "\\'") + "')");
    }

    @JavascriptInterface
    public String lastDevice() {
        String id = prefs.getString("deviceId", null);
        String name = prefs.getString("deviceName", null);
        if (id == null) return null;
        try {
            return new JSONObject().put("id", id).put("name", name).toString();
        } catch (Exception e) {
            return null;
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void requestDevice(String optionsJson, int callbackId) {
        String name = "420B";
        try {
            JSONObject options = new JSONObject(optionsJson);
            if (options.has("filters")) {
                JSONObject filter = options.getJSONArray("filters").getJSONObject(0);
                if (filter.has("name")) name = filter.getString("name");
            }
        } catch (Exception ignored) {
        }
        pendingRequestId = callbackId;
        pendingDeviceName = name;

        if (!activity.hasBlePermissions()) {
            permissionRequestCode++;
            activity.requestBlePermissions(permissionRequestCode);
            return;
        }
        startScan();
    }

    void onPermissionsResult(int requestCode, int[] grantResults) {
        boolean granted = grantResults.length > 0;
        for (int r : grantResults) if (r != 0) granted = false;
        if (pendingRequestId == -1) return;
        if (!granted) {
            int id = pendingRequestId;
            pendingRequestId = -1;
            reject(id, "SecurityError", "Hace falta el permiso de Bluetooth para buscar la impresora.");
            return;
        }
        startScan();
    }

    @SuppressLint("MissingPermission")
    private void startScan() {
        BluetoothManager manager = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            int id = pendingRequestId;
            pendingRequestId = -1;
            reject(id, "NotFoundError", "Activa el Bluetooth del dispositivo e inténtalo de nuevo.");
            return;
        }
        scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) {
            int id = pendingRequestId;
            pendingRequestId = -1;
            reject(id, "NotFoundError", "Este dispositivo no admite Bluetooth de baja energía.");
            return;
        }
        ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan(null, settings, scanCallback);
        main.postDelayed(() -> {
            try {
                scanner.stopScan(scanCallback);
            } catch (Exception ignored) {
            }
            if (pendingRequestId != -1) {
                int id = pendingRequestId;
                pendingRequestId = -1;
                reject(id, "NotFoundError", "No se encontró la impresora. Enciéndela, acércala y vuelve a intentarlo.");
            }
        }, 12000);
    }

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            BluetoothDevice device = result.getDevice();
            String name = device.getName();
            if (name == null || pendingDeviceName == null || !name.contains(pendingDeviceName)) return;
            try {
                scanner.stopScan(this);
            } catch (Exception ignored) {
            }
            if (pendingRequestId == -1) return;
            prefs.edit().putString("deviceId", device.getAddress()).putString("deviceName", name).apply();
            int id = pendingRequestId;
            pendingRequestId = -1;
            toJs("window.__bleDeviceFound(" + id + ",'" + device.getAddress() + "','" + name.replace("'", "\\'") + "')");
        }
    };

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void connect(String deviceId, int callbackId) {
        BluetoothManager manager = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
        BluetoothDevice device = adapter == null ? null : adapter.getRemoteDevice(deviceId);
        if (device == null) {
            reject(callbackId, "NotFoundError", "No se pudo volver a localizar la impresora.");
            return;
        }
        gatt = device.connectGatt(activity, false, new BluetoothGattCallback() {
            @SuppressLint("MissingPermission")
            @Override
            public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    g.discoverServices();
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    writeChar = null;
                }
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt g, int status) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    reject(callbackId, "NetworkError", "No se pudo conectar con la impresora.");
                    return;
                }
                resolve(callbackId, null);
            }

            @Override
            public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic characteristic, int status) {
                if (pendingWriteCallbackId == -1) return;
                int id = pendingWriteCallbackId;
                pendingWriteCallbackId = -1;
                if (status == BluetoothGatt.GATT_SUCCESS) resolve(id, null);
                else reject(id, "NetworkError", "La impresora no respondió a un paquete de datos.");
            }
        });
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void write(String deviceId, String serviceUuid, String charUuid, String base64, boolean withResponse, int callbackId) {
        if (gatt == null) {
            reject(callbackId, "NetworkError", "Se perdió la conexión con la impresora.");
            return;
        }
        BluetoothGattService service = gatt.getService(UUID.fromString(serviceUuid));
        BluetoothGattCharacteristic characteristic = service == null ? null : service.getCharacteristic(UUID.fromString(charUuid));
        if (characteristic == null) {
            reject(callbackId, "NetworkError", "No se encontró el canal de impresión.");
            return;
        }
        characteristic.setWriteType(withResponse
                ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
        characteristic.setValue(Base64.decode(base64, Base64.DEFAULT));
        pendingWriteCallbackId = callbackId;
        writeChar = characteristic;
        if (!gatt.writeCharacteristic(characteristic)) {
            reject(callbackId, "NetworkError", "No se pudo enviar el paquete a la impresora.");
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void disconnect(String deviceId) {
        if (gatt != null) {
            gatt.disconnect();
            gatt.close();
            gatt = null;
        }
    }
}
