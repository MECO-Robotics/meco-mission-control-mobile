import { SafeAreaView, useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import type { Dispatch, SetStateAction } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";

import { Text } from "../../i18n";
import type { MobileAuthErrorState } from "../../data/api";
import type { PublicAuthConfig } from "../../types/domain";
import { colors, loginColors } from "../../theme";
import { loginScreenStyles as styles } from "./loginScreenStyles";

type LoginScreenProps = {
  authCode: string;
  authConfig: PublicAuthConfig | null;
  authEmail: string;
  authError: string | null;
  authNotice: string | null;
  hasRequestedEmailCode: boolean;
  isAuthenticating: boolean;
  isDarkModeEnabled: boolean;
  isDevBypassAvailable: boolean;
  setAuthCode: Dispatch<SetStateAction<string>>;
  setAuthEmail: Dispatch<SetStateAction<string>>;
  setAuthError: Dispatch<SetStateAction<string | null>>;
  setAuthErrorState: Dispatch<SetStateAction<MobileAuthErrorState | null>>;
  setAuthNotice: Dispatch<SetStateAction<string | null>>;
  setHasRequestedEmailCode: Dispatch<SetStateAction<boolean>>;
  signInWithDevBypass: () => void;
  signInWithEmail: () => void;
};

type LoginActionButtonProps = {
  disabled: boolean;
  label: string;
  onPress: () => void;
  scaleLogin: (value: number) => number;
};

function LoginActionButton({ disabled, label, onPress, scaleLogin }: LoginActionButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.sendButton,
        styles.inlineSendButton,
        {
          minHeight: scaleLogin(36),
          minWidth: scaleLogin(78),
          paddingHorizontal: scaleLogin(10),
        },
      ]}
    >
      <Text style={[styles.sendButtonText, { fontSize: scaleLogin(12) }]}>{label}</Text>
    </Pressable>
  );
}

export function LoginScreen({
  authCode,
  authConfig,
  authEmail,
  authError,
  authNotice,
  hasRequestedEmailCode,
  isAuthenticating,
  isDarkModeEnabled,
  isDevBypassAvailable,
  setAuthCode,
  setAuthEmail,
  setAuthError,
  setAuthErrorState,
  setAuthNotice,
  setHasRequestedEmailCode,
  signInWithDevBypass,
  signInWithEmail,
}: LoginScreenProps) {
  const hostedDomain = authConfig?.hostedDomain ?? "mecorobotics.org";
  const isEmailCodeFlowAvailable = authConfig?.emailEnabled !== false;
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const height = frame.height - insets.top - insets.bottom;
  const width = frame.width - insets.left - insets.right;
  const loginScale = Math.min(
    1.45,
    Math.max(0.78, Math.min(width / 390, height / 722)),
  );
  const scaleLogin = (value: number) => Math.round(value * loginScale);
  const loginCardHeight = Math.min(height - 8, scaleLogin(722));
  const shortScreen = height < 480;
  const loginCardWidth = Math.min(width - 48, shortScreen ? 400 : scaleLogin(334));
  const logoHeight = shortScreen ? Math.round(height * 0.24) : scaleLogin(334);
  const emailInputStyle = {
    fontSize: scaleLogin(13),
    paddingVertical: scaleLogin(12),
  };

  return (
    <SafeAreaView style={[styles.screen, isDarkModeEnabled ? styles.screenDark : styles.screenLight]}>
      <StatusBar style={isDarkModeEnabled ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View
          style={[
            styles.card,
            isDarkModeEnabled ? styles.cardDark : styles.cardLight,
            {
              borderRadius: scaleLogin(29),
              minHeight: loginCardHeight,
              paddingBottom: scaleLogin(28),
              paddingHorizontal: scaleLogin(28),
              paddingTop: scaleLogin(28),
              width: loginCardWidth,
            },
          ]}
        >
          <View style={styles.badgeShadow}>
            <Image
              accessibilityLabel="Team MECO 8324 logo"
              resizeMode="contain"
              source={require("../../../assets/meco-shield.png")}
              style={[
                styles.logoImage,
                { height: logoHeight, width: Math.round(logoHeight * 304 / 334) },
              ]}
            />
          </View>

          {isEmailCodeFlowAvailable ? (
            <>
              <Text
                style={[
                  styles.title,
                  {
                    color: isDarkModeEnabled ? colors.white : colors.blue,
                    fontSize: scaleLogin(28),
                    marginBottom: scaleLogin(16),
                    marginTop: scaleLogin(14),
                  },
                ]}
              >
                Sign in with email
              </Text>

              <View
                style={[
                  styles.emailRow,
                  isDarkModeEnabled ? styles.emailRowDark : styles.emailRowLight,
                  {
                    minHeight: scaleLogin(50),
                    paddingLeft: scaleLogin(18),
                    paddingRight: scaleLogin(8),
                  },
                ]}
              >
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  editable={!isAuthenticating && !hasRequestedEmailCode}
                  keyboardType="email-address"
                  onChangeText={(value) => {
                    setAuthEmail(value);
                    setAuthCode("");
                    setAuthNotice(null);
                    setHasRequestedEmailCode(false);
                  }}
                  placeholder={`you@${hostedDomain}`}
                  placeholderTextColor={loginColors.placeholder}
                  returnKeyType="next"
                  style={[
                    styles.emailInput,
                    emailInputStyle,
                  ]}
                  textContentType="emailAddress"
                  value={authEmail}
                />
                <LoginActionButton
                  disabled={isAuthenticating}
                  label={hasRequestedEmailCode ? "Change" : isAuthenticating ? "Sending" : "Send Code"}
                  onPress={() => {
                    if (hasRequestedEmailCode) {
                      setAuthCode("");
                      setAuthError(null);
                      setAuthErrorState(null);
                      setAuthNotice(null);
                      setHasRequestedEmailCode(false);
                      return;
                    }

                    void signInWithEmail();
                  }}
                  scaleLogin={scaleLogin}
                />
              </View>

              {hasRequestedEmailCode ? (
                <View
                  style={[
                    styles.codeRow,
                    isDarkModeEnabled ? styles.emailRowDark : styles.emailRowLight,
                    {
                      marginTop: scaleLogin(10),
                      minHeight: scaleLogin(50),
                      paddingLeft: scaleLogin(18),
                      paddingRight: scaleLogin(8),
                    },
                  ]}
                >
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="one-time-code"
                    autoCorrect={false}
                    editable={!isAuthenticating}
                    keyboardType="default"
                    onChangeText={setAuthCode}
                    onSubmitEditing={signInWithEmail}
                    placeholder="Code"
                    placeholderTextColor={loginColors.placeholder}
                    returnKeyType="go"
                    style={[
                      styles.emailInput,
                      emailInputStyle,
                    ]}
                    textContentType="oneTimeCode"
                    value={authCode}
                  />
                  <LoginActionButton
                    disabled={isAuthenticating}
                    label={isAuthenticating ? "Checking" : "Verify"}
                    onPress={signInWithEmail}
                    scaleLogin={scaleLogin}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {authNotice ? (
            <Text style={[styles.noticeText, { fontSize: scaleLogin(14) }]}>
              {authNotice}
            </Text>
          ) : null}
          {authError ? (
            <Text
              style={[
                styles.errorText,
                {
                  color: isDarkModeEnabled ? loginColors.darkError : colors.orangeInk,
                  fontSize: scaleLogin(14),
                },
              ]}
            >
              {authError}
            </Text>
          ) : null}

          {isDevBypassAvailable ? (
            <Pressable
              accessibilityRole="button"
              disabled={isAuthenticating}
              onPress={signInWithDevBypass}
              style={({ pressed }) => [
                styles.devModeButton,
                {
                  gap: scaleLogin(8),
                  marginTop: "auto",
                  minHeight: scaleLogin(42),
                  paddingHorizontal: scaleLogin(14),
                },
                pressed && styles.devModeButtonPressed,
              ]}
            >
              <View
                style={[
                  styles.devModeAvatar,
                  { height: scaleLogin(22), width: scaleLogin(22) },
                ]}
              >
                <Text style={[styles.devModeAvatarText, { fontSize: scaleLogin(12) }]}>A</Text>
              </View>
              <Text style={[styles.devModeText, { fontSize: scaleLogin(13) }]}>
                {isAuthenticating ? "Signing in" : "Continue in dev mode"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
