import { useState } from "react";
import { Linking } from "react-native";
import { Text } from "../../i18n";
import { ActionButton } from "../../ui/ActionButton";

export function WorkPhotoLink({ url, label = "View work photo" }: { url?: string; label?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || !/^https:\/\//i.test(url)) return null;
  return <>
    <ActionButton variant="quick" responsiveStyles={{}} onPress={() => {
      setFailed(false);
      void Linking.openURL(url).catch(() => setFailed(true));
    }}>{label}</ActionButton>
    {failed && <Text accessibilityRole="alert">Cannot open photo.</Text>}
  </>;
}
