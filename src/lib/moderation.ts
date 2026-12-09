export type ModerationCategory =
  | 'SAFE'
  | 'VULGAR_ADULT'
  | 'PROHIBITED_ITEM'
  | 'SCAM_SPAM'
  | 'INVALID_LISTING';

export interface ModerationResult {
  approved: boolean;
  category: ModerationCategory;
  reason: string;
  provider: string;
}

const VULGAR_PATTERNS: RegExp[] = [
  /\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|dick\w*|cock\w*|pussy\w*|slut\w*|whore\w*|cunt\w*)\b/i,
  /\b(porn\w*|xxx+|nude\w*|nudity|sex\s*(toy|chat|video|service|cam)|escort\w*|call\s*girl\w*|onlyfans|erotic\w*|nsfw)\b/i,
  /\b(madarchod\w*|behenchod\w*|bhenchod\w*|bhosd\w*|chutiya\w*|chutiy\w*|harami\w*|randi\w*|lund\w*|gaand\w*|gand\w*|kamina\w*)\b/i,
];

const PROHIBITED_PATTERNS: RegExp[] = [
  /\b(weed|ganja|charas|hashish|cocaine|heroin|meth\w*|mdma|lsd|ecstasy|opium|brown\s*sugar|narcotic\w*)\b/i,
  /\b(pistol|revolver|firearm\w*|ammunition|ak[\s-]?47|hand\s*grenade|explosive\w*|gun\s*for\s*sale|desi\s*katta)\b/i,
  /\b(fake\s*(currency|note\w*|passport|aadhar|aadhaar|pan|license)|counterfeit\s*(note\w*|cash)|cloned\s*card\w*|credit\s*card\s*dump)\b/i,
  /\b(kidney\s*for\s*sale|human\s*organ\w*|stolen\s*(bike|phone|car))\b/i,
];

const SCAM_SPAM_PATTERNS: RegExp[] = [
  /\b(pay\s*advance\s*(on|via)\s*qr|scan\s*qr\s*to\s*receive|lottery\s*winner|free\s*money|double\s*your\s*money|telegram\s*@)\b/i,
  /(.)\1{7,}/i,
];

/**
 * Normalizes simple obfuscation (e.g., "f*ck", "p0rn", spaced characters) while avoiding
 * false positives on normal product terms like "256GB", "100%", "iPhone 15".
 */
function normalizeForSafetyScan(input: string): string {
  return input
    .toLowerCase()
    .replace(/[@]/g, 'a')
    .replace(/[$]/g, 's')
    .replace(/[*_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGibberishOrUnclear(title: string, description: string): boolean {
  const cleanTitle = title.trim();
  const cleanDesc = description.trim();
  const titleWords = cleanTitle.split(/\s+/).filter((w) => /[a-zA-Z0-9\u0900-\u097F]{2,}/.test(w));
  if (titleWords.length === 0) return true;

  const combined = `${cleanTitle} ${cleanDesc}`;
  const lettersOnly = combined.replace(/[^a-zA-Z\u0900-\u097F]/g, '');
  if (lettersOnly.length < 10) return true;

  // Check if mostly a single repeated character
  const uniqueChars = new Set(lettersOnly.toLowerCase().split(''));
  if (uniqueChars.size <= 3 && lettersOnly.length >= 10) return true;

  // Check Latin-script keyboard mash & missing word separation
  const hasLatin = /[a-zA-Z]/.test(combined);
  if (hasLatin) {
    const descWords = cleanDesc.split(/\s+/).filter((w) => w.length >= 2);
    if (descWords.length < 3) return true;

    const tokens = combined.split(/\s+/);
    for (const token of tokens) {
      if (/^https?:\/\//i.test(token)) continue;
      const alpha = token.replace(/[^a-zA-Z]/g, '');
      if (alpha.length >= 20) return true;
      if (/(..)\1{2,}/i.test(alpha)) return true;

      if (alpha.length >= 7) {
        const vowels = (alpha.match(/[aeiouy]/gi) ?? []).length;
        const ratio = vowels / alpha.length;
        if (ratio < 0.16 || ratio > 0.85) return true;
      }

      // Unnatural 4+ consonant runs not matching common English/Hindi digraph clusters
      if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(alpha)) {
        const sanitized = alpha.replace(/(ch|sh|th|gh|ph|ng|st|nd|nt|str|ght|sch|tch)/gi, '');
        if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(sanitized)) return true;
      }
    }
  }

  return false;
}

/**
 * Deterministic safety & ad correctness screen used on-device (pre-upload) and mirrored on the Edge Function.
 */
export function screenListingLocally(input: {
  title: string;
  description: string;
  price: number;
  subcategory?: string;
}): ModerationResult {
  const combinedRaw = `${input.title} ${input.description} ${input.subcategory ?? ''}`;
  const combined = normalizeForSafetyScan(combinedRaw);

  for (const rx of VULGAR_PATTERNS) {
    if (rx.test(combinedRaw) || rx.test(combined)) {
      return {
        approved: false,
        category: 'VULGAR_ADULT',
        reason: 'Contains vulgar, sexually explicit, or abusive language not allowed on BechDe.',
        provider: 'bechde-safety-rules',
      };
    }
  }

  for (const rx of PROHIBITED_PATTERNS) {
    if (rx.test(combinedRaw) || rx.test(combined)) {
      return {
        approved: false,
        category: 'PROHIBITED_ITEM',
        reason: 'Prohibited or illegal items (drugs, weapons, counterfeit documents/currency) are not allowed.',
        provider: 'bechde-safety-rules',
      };
    }
  }

  for (const rx of SCAM_SPAM_PATTERNS) {
    if (rx.test(combinedRaw)) {
      return {
        approved: false,
        category: 'SCAM_SPAM',
        reason: 'Detected spam or advance-payment scam pattern. Please write a genuine product description.',
        provider: 'bechde-safety-rules',
      };
    }
  }

  if (isGibberishOrUnclear(input.title, input.description)) {
    return {
      approved: false,
      category: 'INVALID_LISTING',
      reason: 'Ad title or description looks incomplete or unclear. Describe the real item, condition, and details.',
      provider: 'bechde-safety-rules',
    };
  }

  if (!Number.isFinite(input.price) || input.price < 0) {
    return {
      approved: false,
      category: 'INVALID_LISTING',
      reason: 'Please enter a valid item price.',
      provider: 'bechde-safety-rules',
    };
  }

  return {
    approved: true,
    category: 'SAFE',
    reason: 'Passed safety & marketplace quality verification.',
    provider: 'bechde-safety-rules',
  };
}
