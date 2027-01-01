import { Camera, CameraView } from "expo-camera";
import { useRef, useState } from "react";
import { Text } from "../../i18n";
import type { Material } from "../../types/domain";
import { ActionButton } from "../../ui/ActionButton";

export function BinScanner({ materials, tools, onMatch }: {
  materials: Material[];
  tools: boolean;
  onMatch: (id: string) => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);

  function stop(message = "") {
    active.current = false;
    setScanning(false);
    setError(message);
  }

  async function start() {
    if (active.current) return;
    active.current = true;
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (!permission.granted) return stop("Camera access denied. Search by name or #ID.");
      setError("");
      setScanning(true);
    } catch {
      stop("Camera unavailable. Search by name or #ID.");
    }
  }

  function scan({ data }: { data: string }) {
    if (!active.current) return;
    // Read the exact label format without opening or fetching a scanned URL.
    const match = /^https?:\/\/[^/?#]+\/\?view=resources-(materials|tools)&material=([^&#]+)$/.exec(data);
    let id = "";
    try {
      if (match && (match[1] === "tools") === tools) id = decodeURIComponent(match[2].replace(/\+/g, " "));
    } catch {
      // Malformed escaping is an unrecognized label.
    }
    if (!id || !materials.some(item => item.id === id && (item.category === "tool") === tools)) {
      return stop("Unknown inventory label for this view. Scan again or search by name or #ID.");
    }
    stop();
    onMatch(id);
  }

  return <>
    <ActionButton variant="quick" responsiveStyles={{}} accessibilityRole="button"
      onPress={scanning ? () => stop() : start}>
      {scanning ? "Cancel scan" : "Scan bin"}
    </ActionButton>
    {scanning && <CameraView
      accessibilityLabel="Scan inventory QR code"
      style={{ height: 240 }}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
      onBarcodeScanned={scan}
      onMountError={() => stop("Camera unavailable. Search by name or #ID.")}
    />}
    {error ? <Text accessibilityRole="alert">{error}</Text> : null}
  </>;
}
