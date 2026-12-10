export interface OAuthCallbackParams {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  errorDescription?: string;
}

/**
 * Parses PKCE `?code=...`, implicit `#access_token=...&refresh_token=...`, or error params from a callback URL.
 */
export function parseOAuthCallbackUrl(rawUrl: string): OAuthCallbackParams {
  try {
    const parsed = new URL(rawUrl);
    const query = parsed.searchParams;
    const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    const hash = new URLSearchParams(hashRaw);

    const code = query.get('code') || hash.get('code') || undefined;
    const accessToken = hash.get('access_token') || query.get('access_token') || undefined;
    const refreshToken = hash.get('refresh_token') || query.get('refresh_token') || undefined;
    const errorDescription =
      query.get('error_description') ||
      hash.get('error_description') ||
      query.get('error') ||
      hash.get('error') ||
      undefined;

    return {
      code,
      accessToken,
      refreshToken,
      errorDescription: errorDescription ? decodeURIComponent(errorDescription.replace(/\+/g, ' ')) : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Validates and extracts a clean 10-digit Indian mobile number (starting 6-9).
 */
export function validateIndianMobileDigits(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const stripped = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (/^[6-9]\d{9}$/.test(stripped)) {
    return stripped;
  }
  return null;
}

export function formatOtpCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function friendlyAuthError(
  rawMessage: string,
  channel: 'google' | 'sms' | 'email' | 'password'
): string {
  const lower = rawMessage.toLowerCase();

  if (
    channel === 'google' &&
    (lower.includes('unsupported provider') ||
      lower.includes('missing oauth secret') ||
      lower.includes('not enabled'))
  ) {
    return 'Google Sign-In needs both a Web Client ID and Client Secret in Supabase Dashboard → Authentication → Providers → Google (plus redirect URL bechde://auth/callback), or use Email OTP right below.';
  }

  if (channel === 'sms' && (lower.includes('phone') || lower.includes('sms') || lower.includes('twilio') || lower.includes('unsupported'))) {
    return 'SMS OTP provider is not configured in Supabase yet. Configure Phone / Twilio under Supabase Dashboard → Authentication → Providers, or sign in instantly via Email OTP.';
  }

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Try Email OTP for instant passwordless sign-in.';
  }

  if (lower.includes('token has expired') || lower.includes('otp_expired') || lower.includes('invalid')) {
    return 'The verification code is invalid or expired. Please request a fresh 6-digit code.';
  }

  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Too many attempts. Please wait a minute before trying again.';
  }

  return rawMessage;
}
