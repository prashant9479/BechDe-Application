import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  formatOtpCountdown,
  friendlyAuthError,
  parseOAuthCallbackUrl,
  validateIndianMobileDigits,
} from '@/lib/authHelpers';

WebBrowser.maybeCompleteAuthSession();

type AuthMethod = 'sms' | 'email_otp' | 'password';

export default function LoginScreen() {
  const { bottomInset, maxContentWidth } = useResponsiveLayout();

  const [method, setMethod] = useState<AuthMethod>('email_otp');
  const [passwordSubMode, setPasswordSubMode] = useState<'login' | 'signup'>('login');

  // Shared identity fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // SMS OTP fields
  const [phoneInput, setPhoneInput] = useState('');
  const [smsOtp, setSmsOtp] = useState('');
  const [smsSent, setSmsSent] = useState(false);

  // Email OTP fields
  const [emailOtp, setEmailOtp] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);

  // Loading & cooldown state
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer((prev) => Math.max(prev - 1, 0)), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const handleMethodSwitch = (next: AuthMethod) => {
    setMethod(next);
    setSmsSent(false);
    setEmailOtpSent(false);
    setSmsOtp('');
    setEmailOtp('');
    setResendTimer(0);
  };

  const handleGoogleSignIn = async () => {
    if (!supabase || !isSupabaseConfigured) {
      Alert.alert(
        'Configure Supabase',
        'Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env first.'
      );
      return;
    }

    setGoogleBusy(true);
    try {
      const redirectTo = makeRedirectUri({
        scheme: 'bechde',
        path: 'auth/callback',
      });

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) throw error;
      if (!data?.url) throw new Error('Unable to open Google sign-in.');

      const authResult = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (authResult.type !== 'success' || !authResult.url) {
        return;
      }

      const { code, accessToken, refreshToken, errorDescription } = parseOAuthCallbackUrl(
        authResult.url
      );

      if (errorDescription) {
        throw new Error(errorDescription);
      }

      if (code) {
        const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exErr) throw exErr;
        router.replace('/(tabs)');
        return;
      }

      if (accessToken && refreshToken) {
        const { error: sessErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessErr) throw sessErr;
        router.replace('/(tabs)');
        return;
      }

      throw new Error('Could not complete Google authentication.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      Alert.alert('Google Sign-In', friendlyAuthError(raw, 'google'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSendSmsOtp = async () => {
    if (!supabase || !isSupabaseConfigured) {
      Alert.alert('Configure Supabase', 'Supabase keys missing in .env.');
      return;
    }
    const cleanDigits = validateIndianMobileDigits(phoneInput);
    if (!cleanDigits) {
      Alert.alert('Invalid Mobile Number', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }
    const e164Phone = `+91${cleanDigits}`;

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: e164Phone,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      setSmsSent(true);
      setResendTimer(30);
      Alert.alert('SMS OTP Sent', `Enter the 6-digit code sent to ${e164Phone}.`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Could not send SMS OTP.';
      Alert.alert('SMS OTP Notice', friendlyAuthError(raw, 'sms'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySmsOtp = async () => {
    if (!supabase) return;
    const cleanDigits = validateIndianMobileDigits(phoneInput);
    if (!cleanDigits) {
      Alert.alert('Invalid Mobile Number', 'Re-enter your 10-digit mobile number.');
      return;
    }
    const code = smsOtp.trim();
    if (code.length < 6) {
      Alert.alert('Enter 6-Digit Code', 'Please enter the complete 6-digit SMS OTP.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: `+91${cleanDigits}`,
        token: code,
        type: 'sms',
      });
      if (error) throw error;
      router.replace('/(tabs)');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Verification failed.';
      Alert.alert('OTP Verification Failed', friendlyAuthError(raw, 'sms'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (!supabase || !isSupabaseConfigured) {
      Alert.alert('Configure Supabase', 'Supabase keys missing in .env.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      setEmailOtpSent(true);
      setResendTimer(30);
      Alert.alert('Code Sent', `Check ${cleanEmail} for your 6-digit BechDe login code.`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to send OTP email.';
      Alert.alert('Email OTP Failed', friendlyAuthError(raw, 'email'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (!supabase) return;
    const cleanEmail = email.trim().toLowerCase();
    const code = emailOtp.trim();
    if (code.length < 6) {
      Alert.alert('Enter 6-Digit Code', 'Enter the 6-digit code from your email.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'email',
      });
      if (error) throw error;
      router.replace('/(tabs)');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Verification failed.';
      Alert.alert('Email OTP Failed', friendlyAuthError(raw, 'email'));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (!supabase || !isSupabaseConfigured) {
      Alert.alert('Configure Supabase', 'Supabase keys missing in .env.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Weak Password', 'Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (passwordSubMode === 'signup') {
        if (name.trim().length < 2) {
          Alert.alert('Name Required', 'Enter your full name.');
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { name: name.trim() } },
        });
        if (error) throw error;
        if (data.session) {
          router.replace('/(tabs)');
        } else {
          Alert.alert(
            'Confirm Your Email',
            'Account created! Open the confirmation link in your email or sign in via Email OTP.'
          );
          setPasswordSubMode('login');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
        router.replace('/(tabs)');
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      Alert.alert('Sign-In Failed', friendlyAuthError(raw, 'password'));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!supabase) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      Alert.alert('Enter Email First', 'Type your account email above to receive a reset link.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
      if (error) throw error;
      Alert.alert('Reset Link Sent', `Check ${cleanEmail} to reset your password.`);
    } catch (err) {
      Alert.alert('Reset Failed', err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: OLX_COLORS.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: Math.max(bottomInset, 28) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
          {/* Brand Welcome Header */}
          <View style={styles.logoBox}>
            <Image
              source={require('../../../assets/icon.png')}
              style={styles.brandIcon}
              contentFit="cover"
            />
            <Text style={styles.logoText}>Welcome to BechDe</Text>
            <Text style={styles.logoSub}>
              Sign in fast to post ads, chat & unlock local deals
            </Text>
          </View>

          {/* 1-Tap Google OAuth Button */}
          <Pressable
            onPress={handleGoogleSignIn}
            disabled={googleBusy || busy}
            style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.88 }]}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
          >
            {googleBusy ? (
              <ActivityIndicator color={OLX_COLORS.teal} />
            ) : (
              <>
                <View style={styles.googleBadge}>
                  <Text style={styles.googleG}>G</Text>
                </View>
                <Text style={styles.googleText}>Continue with Google</Text>
                <View style={styles.fastestPill}>
                  <Text style={styles.fastestText}>FASTEST</Text>
                </View>
              </>
            )}
          </Pressable>

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>OR SIGN IN WITH</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Method Selector Tabs */}
          <View style={styles.tabs}>
            {(
              [
                { id: 'sms', label: 'SMS OTP', icon: 'call-outline' },
                { id: 'email_otp', label: 'Email OTP', icon: 'mail-outline' },
                { id: 'password', label: 'Password', icon: 'key-outline' },
              ] as const
            ).map((tab) => {
              const active = method === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => handleMethodSwitch(tab.id)}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={15}
                    color={active ? '#FFFFFF' : OLX_COLORS.muted}
                  />
                  <Text
                    style={[styles.tabText, active && styles.tabTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Main Auth Form Card */}
          <View style={styles.card}>
            {method === 'sms' && (
              <>
                {!smsSent ? (
                  <>
                    <Text style={styles.cardHeading}>Sign In with Mobile Number</Text>
                    <Text style={styles.cardHint}>
                      We will send a one-time 6-digit verification SMS to your Indian number.
                    </Text>

                    <Text style={styles.label}>Mobile Number</Text>
                    <View style={styles.phoneRow}>
                      <View style={styles.countryBox}>
                        <Text style={styles.countryText}>🇮🇳 +91</Text>
                      </View>
                      <TextInput
                        value={phoneInput}
                        onChangeText={setPhoneInput}
                        placeholder="98765 43210"
                        placeholderTextColor={OLX_COLORS.mutedLight}
                        keyboardType="phone-pad"
                        maxLength={14}
                        style={styles.phoneInput}
                      />
                    </View>

                    <Pressable onPress={handleSendSmsOtp} disabled={busy} style={styles.submitBtn}>
                      {busy ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.submitText}>Send SMS OTP</Text>
                      )}
                    </Pressable>
                  </>
                ) : (
                  <>
                    <View style={styles.sentHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardHeading}>Enter SMS Code</Text>
                        <Text style={styles.cardHint}>
                          Sent to +91{validateIndianMobileDigits(phoneInput) ?? phoneInput}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          setSmsSent(false);
                          setSmsOtp('');
                        }}
                      >
                        <Text style={styles.changeLink}>Change</Text>
                      </Pressable>
                    </View>

                    <TextInput
                      value={smsOtp}
                      onChangeText={setSmsOtp}
                      placeholder="••••••"
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      keyboardType="number-pad"
                      maxLength={6}
                      style={styles.otpInput}
                    />

                    <Pressable
                      onPress={handleVerifySmsOtp}
                      disabled={busy}
                      style={styles.submitBtn}
                    >
                      {busy ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.submitText}>Verify & Continue</Text>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={handleSendSmsOtp}
                      disabled={resendTimer > 0 || busy}
                      style={styles.resendRow}
                    >
                      <Text
                        style={[styles.resendText, resendTimer > 0 && { color: OLX_COLORS.mutedLight }]}
                      >
                        {resendTimer > 0
                          ? `Resend SMS OTP in ${formatOtpCountdown(resendTimer)}`
                          : 'Resend SMS OTP'}
                      </Text>
                    </Pressable>
                  </>
                )}
              </>
            )}

            {method === 'email_otp' && (
              <>
                {!emailOtpSent ? (
                  <>
                    <Text style={styles.cardHeading}>Instant Email OTP Login</Text>
                    <Text style={styles.cardHint}>
                      No password needed — get a 6-digit login code straight to your inbox.
                    </Text>

                    <Text style={styles.label}>Email Address</Text>
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="you@example.com"
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      style={styles.input}
                    />

                    <Pressable
                      onPress={handleSendEmailOtp}
                      disabled={busy}
                      style={styles.submitBtn}
                    >
                      {busy ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.submitText}>Send 6-Digit Email Code</Text>
                      )}
                    </Pressable>
                  </>
                ) : (
                  <>
                    <View style={styles.sentHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardHeading}>Check Your Inbox</Text>
                        <Text style={styles.cardHint} numberOfLines={1}>
                          Code sent to {email.trim().toLowerCase()}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          setEmailOtpSent(false);
                          setEmailOtp('');
                        }}
                      >
                        <Text style={styles.changeLink}>Edit</Text>
                      </Pressable>
                    </View>

                    <TextInput
                      value={emailOtp}
                      onChangeText={setEmailOtp}
                      placeholder="••••••"
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      keyboardType="number-pad"
                      maxLength={6}
                      style={styles.otpInput}
                    />

                    <Pressable
                      onPress={handleVerifyEmailOtp}
                      disabled={busy}
                      style={styles.submitBtn}
                    >
                      {busy ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.submitText}>Verify & Sign In</Text>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={handleSendEmailOtp}
                      disabled={resendTimer > 0 || busy}
                      style={styles.resendRow}
                    >
                      <Text
                        style={[styles.resendText, resendTimer > 0 && { color: OLX_COLORS.mutedLight }]}
                      >
                        {resendTimer > 0
                          ? `Resend code in ${formatOtpCountdown(resendTimer)}`
                          : 'Resend Email Code'}
                      </Text>
                    </Pressable>
                  </>
                )}
              </>
            )}

            {method === 'password' && (
              <>
                <View style={styles.subToggleRow}>
                  <Pressable
                    onPress={() => setPasswordSubMode('login')}
                    style={[
                      styles.subToggleBtn,
                      passwordSubMode === 'login' && styles.subToggleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.subToggleText,
                        passwordSubMode === 'login' && styles.subToggleTextActive,
                      ]}
                    >
                      Sign In
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPasswordSubMode('signup')}
                    style={[
                      styles.subToggleBtn,
                      passwordSubMode === 'signup' && styles.subToggleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.subToggleText,
                        passwordSubMode === 'signup' && styles.subToggleTextActive,
                      ]}
                    >
                      Create Account
                    </Text>
                  </Pressable>
                </View>

                {passwordSubMode === 'signup' && (
                  <View style={styles.field}>
                    <Text style={styles.label}>Full Name</Text>
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder="e.g., Aarav Sharma"
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      style={styles.input}
                    />
                  </View>
                )}

                <View style={styles.field}>
                  <Text style={styles.label}>Email Address</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@example.com"
                    placeholderTextColor={OLX_COLORS.mutedLight}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>

                <View style={styles.field}>
                  <View style={styles.passLabelRow}>
                    <Text style={styles.label}>Password</Text>
                    {passwordSubMode === 'login' && (
                      <Pressable onPress={handleForgotPassword}>
                        <Text style={styles.forgotText}>Forgot password?</Text>
                      </Pressable>
                    )}
                  </View>
                  <View style={styles.passRow}>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Minimum 6 characters"
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      secureTextEntry={!showPassword}
                      style={[styles.input, { flex: 1, borderWidth: 0 }]}
                    />
                    <Pressable onPress={() => setShowPassword((v) => !v)} style={{ padding: 10 }}>
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={OLX_COLORS.muted}
                      />
                    </Pressable>
                  </View>
                </View>

                <Pressable
                  onPress={handlePasswordSubmit}
                  disabled={busy}
                  style={styles.submitBtn}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitText}>
                      {passwordSubMode === 'signup' ? 'Create Free Account' : 'Sign In'}
                    </Text>
                  )}
                </Pressable>
              </>
            )}
          </View>

          <Text style={styles.legalNote}>
            By continuing, you agree to BechDe{' '}
            <Text style={styles.link} onPress={() => router.push('/legal/terms')}>
              Terms of Service
            </Text>{' '}
            and{' '}
            <Text style={styles.link} onPress={() => router.push('/legal/privacy')}>
              Privacy Policy
            </Text>
            .
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 22, flexGrow: 1 },
  logoBox: { alignItems: 'center', marginBottom: 20 },
  brandIcon: {
    width: 72,
    height: 72,
    borderRadius: 18,
    marginBottom: 10,
  },
  logoText: { fontSize: 24, fontWeight: '900', color: OLX_COLORS.teal },
  logoSub: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 4, textAlign: 'center' },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
    elevation: 1,
  },
  googleBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleG: { fontSize: 14, fontWeight: '900', color: '#2563EB' },
  googleText: { fontSize: 15, fontWeight: '800', color: OLX_COLORS.teal },
  fastestPill: {
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  fastestText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.teal },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: OLX_COLORS.border },
  dividerLabel: { fontSize: 10, fontWeight: '800', color: OLX_COLORS.mutedLight, letterSpacing: 0.6 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    padding: 4,
    gap: 4,
    marginBottom: 14,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: RADIUS.sm,
  },
  tabActive: { backgroundColor: OLX_COLORS.teal },
  tabText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.muted },
  tabTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    padding: 16,
  },
  cardHeading: { fontSize: 16, fontWeight: '900', color: OLX_COLORS.teal },
  cardHint: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 3, marginBottom: 14, lineHeight: 17 },
  field: { marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal, marginBottom: 6 },
  passLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  forgotText: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.blue, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: OLX_COLORS.teal,
    backgroundColor: '#FFFFFF',
  },
  phoneRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  countryBox: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: OLX_COLORS.canvas,
  },
  countryText: { fontSize: 14, fontWeight: '800', color: OLX_COLORS.teal },
  phoneInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '700',
    color: OLX_COLORS.teal,
    backgroundColor: '#FFFFFF',
  },
  sentHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  changeLink: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.blue, paddingVertical: 2 },
  otpInput: {
    borderWidth: 1.5,
    borderColor: OLX_COLORS.teal,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 22,
    fontWeight: '900',
    color: OLX_COLORS.teal,
    letterSpacing: 8,
    textAlign: 'center',
    backgroundColor: '#F8FAFC',
  },
  resendRow: { marginTop: 12, alignItems: 'center', paddingVertical: 4 },
  resendText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.blue },
  subToggleRow: {
    flexDirection: 'row',
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.sm,
    padding: 3,
    marginBottom: 14,
  },
  subToggleBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: RADIUS.sm },
  subToggleBtnActive: { backgroundColor: '#FFFFFF', elevation: 1 },
  subToggleText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.muted },
  subToggleTextActive: { fontWeight: '900', color: OLX_COLORS.teal },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    backgroundColor: '#FFFFFF',
  },
  submitBtn: {
    backgroundColor: OLX_COLORS.teal,
    paddingVertical: 14,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    marginTop: 14,
  },
  submitText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  legalNote: {
    fontSize: 12,
    color: OLX_COLORS.muted,
    textAlign: 'center',
    marginTop: 18,
    lineHeight: 18,
  },
  link: { color: OLX_COLORS.blue, fontWeight: '700' },
});
