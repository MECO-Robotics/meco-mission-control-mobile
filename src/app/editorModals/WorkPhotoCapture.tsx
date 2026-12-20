import { Camera, CameraView } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Image } from "react-native";
import { Text } from "../../i18n";
import { discardCapture } from "../../services/workLogPhoto";
import { ActionButton } from "../../ui/ActionButton";

export function WorkPhotoCapture({ uri, change }: { uri?: string; change: (uri?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  useEffect(() => () => { if (uri) discardCapture(uri); }, [uri]);

  async function capture() {
    if (busy.current) return;
    busy.current = true;
    setError("");
    try {
      if (!open) {
        if ((await Camera.requestCameraPermissionsAsync()).granted) setOpen(true);
        else setError("Allow camera access to add a photo.");
        return;
      }
      const view = camera.current;
      const shot = await view?.takePictureAsync({ quality: 0.65 });
      if (!shot) throw new Error();
      if (camera.current !== view) return discardCapture(shot.uri);
      change(shot.uri);
      setOpen(false);
    } catch {
      setError("Camera unavailable. Retry or log without a photo.");
    } finally {
      busy.current = false;
    }
  }

  return <>
    {open && <CameraView style={{ height: 270 }} ref={camera} onMountError={() => {
      setOpen(false);
      setError("Camera unavailable.");
    }} />}
    {uri && <Image accessibilityLabel="Work photo preview" source={{ uri }} style={{ height: 220 }} resizeMode="contain" />}
    <ActionButton variant="quick" responsiveStyles={{}} onPress={uri ? () => change() : capture}>
      {uri ? "Remove photo" : open ? "Take photo" : "Add work photo"}
    </ActionButton>
    {open && <ActionButton variant="quick" responsiveStyles={{}} onPress={() => setOpen(false)}>Cancel camera</ActionButton>}
    {error && <Text accessibilityRole="alert">{error}</Text>}
  </>;
}
