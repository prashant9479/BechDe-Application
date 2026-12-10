import test from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, haversineKm, isSafeMediaUrl, slugifyTitle } from '../src/lib/format.ts';
import { DEFAULT_CATEGORIES } from '../src/lib/categories.ts';
import {
  FREE_AD_LIMIT,
  PRO_PLAN,
  buildUpiPaymentUrl,
  computeQuotaSummary,
  isValidUtr,
} from '../src/lib/subscription.ts';
import { screenListingLocally } from '../src/lib/moderation.ts';
import { computeResponsiveMetrics } from '../src/lib/layoutMetrics.ts';
import {
  formatOtpCountdown,
  friendlyAuthError,
  parseOAuthCallbackUrl,
  validateIndianMobileDigits,
} from '../src/lib/authHelpers.ts';
import {
  STUDIO_PRESETS,
  buildImageDataUri,
  getStudioPreset,
} from '../src/lib/studioEnhancer.ts';
import {
  countUrgentAdminItems,
  filterAdminUsers,
} from '../src/lib/adminHelpers.ts';
import {
  isValidUuid,
  listingInputSchema,
  normalizeIndianPhone,
  offerAmountSchema,
  profileUpdateSchema,
  reportInputSchema,
} from '../src/lib/validation.ts';

test('formatINR formats Indian Rupees with en-IN grouping', () => {
  assert.equal(formatINR(125000), '₹1,25,000');
  assert.equal(formatINR(54500), '₹54,500');
  assert.equal(formatINR(-10), '₹0');
});

test('slugifyTitle creates URL-safe slug with unique suffix', () => {
  const slug = slugifyTitle('Royal Enfield Classic 350!');
  assert.match(slug, /^royal-enfield-classic-350-[a-z0-9]{5}$/);
});

test('haversineKm calculates approximate distance between Indore localities', () => {
  const km = haversineKm(22.7533, 75.8937, 22.7244, 75.8839);
  assert.ok(km > 2 && km < 5, `Expected ~3.4 km, got ${km}`);
});

test('isSafeMediaUrl allows https/local URIs and blocks http/javascript schemes', () => {
  assert.equal(isSafeMediaUrl('https://cdn.example.com/ad.jpg'), true);
  assert.equal(isSafeMediaUrl('file:///data/user/0/photo.jpg'), true);
  assert.equal(isSafeMediaUrl('http://insecure.example.com/ad.jpg'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
});

test('normalizeIndianPhone normalizes 10-digit and +91 formats', () => {
  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('+919876543210'), '+919876543210');
});

test('All 6 marketplace categories define dynamic attribute schemas', () => {
  assert.equal(DEFAULT_CATEGORIES.length, 6);
  for (const cat of DEFAULT_CATEGORIES) {
    assert.ok(cat.subcategories.length > 0);
    assert.ok(cat.attributeSchema.length > 0);
  }
});

test('Validation schemas enforce listing, profile, offer, and report constraints', () => {
  const validListing = listingInputSchema.safeParse({
    title: 'iPhone 15 128GB Blue',
    description: 'Mint condition with original box and invoice.',
    price: 54000,
    isNegotiable: true,
    showPhone: false,
    condition: 'Like New',
    categoryId: 'cat-mobiles-tablets',
    subcategory: 'Smartphones',
    attributes: { brand: 'Apple', storage: '128 GB' },
    images: ['https://example.com/a.jpg'],
    state: 'Madhya Pradesh',
    city: 'Indore',
    locality: 'Vijay Nagar',
    latitude: 22.7533,
    longitude: 75.8937,
  });
  assert.equal(validListing.success, true);

  assert.equal(offerAmountSchema.safeParse(0).success, false);
  assert.equal(offerAmountSchema.safeParse(45000).success, true);

  assert.equal(
    profileUpdateSchema.safeParse({
      name: 'Aarav',
      phone: '9876543210',
      city: 'Indore',
      state: 'Madhya Pradesh',
    }).success,
    true
  );

  assert.equal(
    reportInputSchema.safeParse({
      reason: 'Fraud / Scam Attempt',
      details: 'Asking for advance QR scan',
    }).success,
    true
  );
});

test('Free tier enforces 3 ads limit and BechDe Pro ₹59 unlocks extra ads + top boosts', () => {
  assert.equal(FREE_AD_LIMIT, 3);
  assert.equal(PRO_PLAN.priceInr, 59);

  const freeAtLimit = computeQuotaSummary(3, null);
  assert.equal(freeAtLimit.totalAdLimit, 3);
  assert.equal(freeAtLimit.adsRemaining, 0);
  assert.equal(freeAtLimit.boostQuota, 0);
  assert.equal(freeAtLimit.boostsRemaining, 0);
  assert.equal(freeAtLimit.hasActivePlan, false);

  const proActive = computeQuotaSummary(3, {
    extraAdQuota: PRO_PLAN.extraAdQuota,
    boostQuota: PRO_PLAN.boostQuota,
    boostsUsed: 1,
    expiresAt: '2027-01-01T00:00:00Z',
  });
  assert.equal(proActive.hasActivePlan, true);
  assert.equal(proActive.totalAdLimit, 8);
  assert.equal(proActive.adsRemaining, 5);
  assert.equal(proActive.boostsRemaining, 1);

  const upiUrl = buildUpiPaymentUrl('bechde@upi', 'BechDe', 'Pro Monthly');
  assert.ok(upiUrl.startsWith('upi://pay?'));
  assert.ok(upiUrl.includes('am=59'));
  assert.ok(upiUrl.includes('cu=INR'));

  assert.equal(isValidUtr('412345678901'), true);
  assert.equal(isValidUtr('123'), false);
});

test('AI pre-moderation rejects vulgar, prohibited, scam, and gibberish ads while approving real ads', () => {
  const cleanAd = screenListingLocally({
    title: 'iPhone 15 128GB Blue Mint Condition',
    description: 'Selling my 8-month-old iPhone 15 with original box, cable, and bill in Vijay Nagar.',
    price: 52000,
    subcategory: 'Smartphones',
  });
  assert.equal(cleanAd.approved, true);
  assert.equal(cleanAd.category, 'SAFE');

  const vulgarAd = screenListingLocally({
    title: 'Cheap phone fuck off scammers',
    description: 'Some random vulgar listing text for testing safety filter.',
    price: 5000,
  });
  assert.equal(vulgarAd.approved, false);
  assert.equal(vulgarAd.category, 'VULGAR_ADULT');

  const hindiVulgar = screenListingLocally({
    title: 'Second hand bike madarchod',
    description: 'Clean condition bike selling urgent today.',
    price: 25000,
  });
  assert.equal(hindiVulgar.approved, false);
  assert.equal(hindiVulgar.category, 'VULGAR_ADULT');

  const prohibited = screenListingLocally({
    title: 'Fresh ganja and weed delivery',
    description: 'DM on whatsapp for fast home delivery tonight.',
    price: 2000,
  });
  assert.equal(prohibited.approved, false);
  assert.equal(prohibited.category, 'PROHIBITED_ITEM');

  const scamSpam = screenListingLocally({
    title: 'aaaaaaaaaaaaaaa',
    description: 'bbbbbbbbbbbbbbb',
    price: 100,
  });
  assert.equal(scamSpam.approved, false);
  assert.equal(scamSpam.category, 'SCAM_SPAM');

  const invalid = screenListingLocally({
    title: '12345 67890',
    description: '99999 88888 77777',
    price: 100,
  });
  assert.equal(invalid.approved, false);
  assert.equal(invalid.category, 'INVALID_LISTING');

  const keyboardMash = screenListingLocally({
    title: 'Gvhbubuvyvyfyg',
    description: 'Cvuh8j7 yvuguhuhuhuhugrdtgug6drfyhyg6g',
    price: 8855,
  });
  assert.equal(keyboardMash.approved, false);
  assert.equal(keyboardMash.category, 'INVALID_LISTING');

  const genuineCarAd = screenListingLocally({
    title: 'Maruti Suzuki Swift VXi 2019',
    description: 'Single owner petrol car in good condition with service history and valid insurance.',
    price: 465000,
    subcategory: 'Cars',
  });
  assert.equal(genuineCarAd.approved, true);
});

test('computeResponsiveMetrics adapts grid columns, card widths, and carousel height across screen sizes', () => {
  const smallPhone = computeResponsiveMetrics(320, 568);
  assert.equal(smallPhone.isCompact, true);
  assert.equal(smallPhone.gridColumns, 2);
  assert.equal(smallPhone.gridGap, 8);
  assert.equal(smallPhone.cardWidth, 148);
  assert.equal(smallPhone.carouselHeight, 210);

  const regularPhone = computeResponsiveMetrics(412, 915);
  assert.equal(regularPhone.isCompact, false);
  assert.equal(regularPhone.gridColumns, 2);
  assert.equal(regularPhone.gridGap, 10);
  assert.equal(regularPhone.cardWidth, 191);
  assert.ok(regularPhone.carouselHeight >= 300 && regularPhone.carouselHeight <= 340);

  const tablet = computeResponsiveMetrics(800, 1280);
  assert.equal(tablet.isTablet, true);
  assert.equal(tablet.gridColumns, 3);
  assert.equal(tablet.gridContainerWidth, 800);
  assert.equal(tablet.cardWidth, 253);
  assert.equal(tablet.carouselHeight, 340);
});

test('authHelpers parses Google OAuth PKCE/implicit callbacks and validates Indian SMS numbers', () => {
  const pkce = parseOAuthCallbackUrl('bechde://auth/callback?code=abc-123-xyz');
  assert.equal(pkce.code, 'abc-123-xyz');

  const implicit = parseOAuthCallbackUrl(
    'bechde://auth/callback#access_token=tok1&refresh_token=ref2'
  );
  assert.equal(implicit.accessToken, 'tok1');
  assert.equal(implicit.refreshToken, 'ref2');

  const errCb = parseOAuthCallbackUrl(
    'bechde://auth/callback?error_description=Access+denied+by+user'
  );
  assert.equal(errCb.errorDescription, 'Access denied by user');

  assert.equal(validateIndianMobileDigits('98765 43210'), '9876543210');
  assert.equal(validateIndianMobileDigits('+91 9876543210'), '9876543210');
  assert.equal(validateIndianMobileDigits('1234567890'), null);
  assert.equal(formatOtpCountdown(30), '0:30');
  assert.ok(friendlyAuthError('Unsupported provider', 'google').includes('Google Sign-In'));
});

test('studioEnhancer exposes studio presets and builds safe image data URIs', () => {
  assert.equal(STUDIO_PRESETS.length, 4);
  assert.equal(getStudioPreset('warm_desk').label, 'Warm Oak');
  assert.equal(getStudioPreset('unknown').id, 'studio_white');
  assert.equal(
    buildImageDataUri('abc123', 'image/png'),
    'data:image/png;base64,abc123'
  );
  assert.equal(
    buildImageDataUri('data:image/jpeg;base64,xyz'),
    'data:image/jpeg;base64,xyz'
  );
});

test('adminHelpers computes urgent pending queue counts and filters users safely', () => {
  assert.equal(
    countUrgentAdminItems({
      totalUsers: 12,
      verifiedUsers: 4,
      bannedUsers: 0,
      activeListings: 10,
      pendingListings: 2,
      rejectedListings: 1,
      pendingSubscriptions: 1,
      activeSubscriptions: 3,
      openReports: 4,
    }),
    7
  );
  assert.equal(countUrgentAdminItems(null), 0);

  const users = [
    {
      id: '1',
      name: 'Prashant',
      email: 'psdangi947@gmail.com',
      phone: '+919876543210',
      city: 'Indore',
      role: 'ADMIN' as const,
      isVerified: true,
      isBanned: false,
      listingCount: 3,
      createdAt: '2026-12-08T14:28:00Z',
    },
    {
      id: '2',
      name: 'Aarav Sharma',
      email: 'seller.indore@bechde.in',
      phone: null,
      city: 'Bhopal',
      role: 'USER' as const,
      isVerified: true,
      isBanned: false,
      listingCount: 4,
      createdAt: '2026-12-08T12:52:00Z',
    },
  ];
  assert.equal(filterAdminUsers(users, 'psdangi').length, 1);
  assert.equal(filterAdminUsers(users, 'bhopal')[0]?.id, '2');
  assert.equal(filterAdminUsers(users, '').length, 2);
});

test('isValidUuid strictly accepts UUIDs and blocks PostgREST filter injection payloads', () => {
  assert.equal(isValidUuid('11111111-2222-3333-4444-555555555555'), true);
  assert.equal(isValidUuid('  AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE  '), true);
  assert.equal(isValidUuid('1234,id.neq.0'), false);
  assert.equal(isValidUuid("'; DROP TABLE profiles; --"), false);
  assert.equal(isValidUuid(''), false);
});
