import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

type ModerationCategory =
  | 'SAFE'
  | 'VULGAR_ADULT'
  | 'PROHIBITED_ITEM'
  | 'SCAM_SPAM'
  | 'INVALID_LISTING';

interface ModerationVerdict {
  approved: boolean;
  category: ModerationCategory;
  reason: string;
  provider: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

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

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[@]/g, 'a')
    .replace(/[$]/g, 's')
    .replace(/[*_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function screenByRules(input: {
  title: string;
  description: string;
  price: number;
  subcategory: string;
}): ModerationVerdict {
  const combinedRaw = `${input.title} ${input.description} ${input.subcategory}`;
  const combined = normalizeText(combinedRaw);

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
        reason: 'Prohibited or illegal items (drugs, weapons, counterfeit goods/documents) are not allowed.',
        provider: 'bechde-safety-rules',
      };
    }
  }

  for (const rx of SCAM_SPAM_PATTERNS) {
    if (rx.test(combinedRaw)) {
      return {
        approved: false,
        category: 'SCAM_SPAM',
        reason: 'Detected spam or advance-payment scam pattern.',
        provider: 'bechde-safety-rules',
      };
    }
  }

  const combinedText = `${input.title} ${input.description}`;
  const lettersOnly = combinedText.replace(/[^a-zA-Z\u0900-\u097F]/g, '');
  const uniqueChars = new Set(lettersOnly.toLowerCase().split(''));
  let gibberish = lettersOnly.length < 10 || (uniqueChars.size <= 3 && lettersOnly.length >= 10);

  if (!gibberish && /[a-zA-Z]/.test(combinedText)) {
    const descWords = (input.description ?? '').trim().split(/\s+/).filter((w) => w.length >= 2);
    if (descWords.length < 3) {
      gibberish = true;
    } else {
      for (const token of combinedText.trim().split(/\s+/)) {
        if (/^https?:\/\//i.test(token)) continue;
        const alpha = token.replace(/[^a-zA-Z]/g, '');
        if (alpha.length >= 20 || /(..)\1{2,}/i.test(alpha)) {
          gibberish = true;
          break;
        }
        if (alpha.length >= 7) {
          const vowels = (alpha.match(/[aeiouy]/gi) ?? []).length;
          const ratio = vowels / alpha.length;
          if (ratio < 0.16 || ratio > 0.85) {
            gibberish = true;
            break;
          }
        }
        if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(alpha)) {
          const sanitized = alpha.replace(/(ch|sh|th|gh|ph|ng|st|nd|nt|str|ght|sch|tch)/gi, '');
          if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(sanitized)) {
            gibberish = true;
            break;
          }
        }
      }
    }
  }

  if (gibberish) {
    return {
      approved: false,
      category: 'INVALID_LISTING',
      reason: 'Ad title or description appears unclear or gibberish. Describe the real item clearly.',
      provider: 'bechde-safety-rules',
    };
  }

  if (!Number.isFinite(input.price) || input.price < 0) {
    return {
      approved: false,
      category: 'INVALID_LISTING',
      reason: 'Invalid item price.',
      provider: 'bechde-safety-rules',
    };
  }

  return {
    approved: true,
    category: 'SAFE',
    reason: 'Verified by BechDe safety rules.',
    provider: 'bechde-safety-rules',
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageAsInlinePart(url: string) {
  if (!url.startsWith('https://')) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 3_500_000) return null;
    return {
      inlineData: {
        mimeType: contentType.split(';')[0],
        data: uint8ToBase64(buf),
      },
    };
  } catch {
    return null;
  }
}

async function verifyWithGemini(
  geminiKey: string,
  listing: {
    title: string;
    description: string;
    price: number;
    categoryName: string;
    subcategory: string;
    images: string[];
  }
): Promise<ModerationVerdict | null> {
  const imageParts = (
    await Promise.all((listing.images || []).slice(0, 2).map(fetchImageAsInlinePart))
  ).filter((p): p is NonNullable<typeof p> => p !== null);

  const prompt = `You are BechDe's strict marketplace Trust & Safety AI moderator for an Indian OLX-style classifieds app.
Evaluate BOTH the ad text and attached images for safety and correctness.

Listing to review:
- Category: ${listing.categoryName} / ${listing.subcategory}
- Title: ${listing.title}
- Price (INR): ${listing.price}
- Description: ${listing.description}

Reject (approved=false) if ANY of these apply:
1. VULGAR_ADULT: Vulgar/profane/abusive language in English or Hindi/Hinglish, nudity, sexually explicit content, gore, or adult/escort services.
2. PROHIBITED_ITEM: Illegal drugs, weapons/firearms, counterfeit currency/documents, stolen items, or hazardous contraband.
3. SCAM_SPAM: Advance QR-payment scams, phishing links, pyramid schemes, or blatant spam.
4. INVALID_LISTING: Complete gibberish/nonsense text, or images clearly unrelated to the advertised product/category (for example, random selfies or wedding portraits in a vehicle/electronics ad) or explicit/spam imagery.

Approve (approved=true) if this is a normal genuine secondhand/new listing or service ad (even casual phrasing or modest quality phone photos).

Respond ONLY with valid JSON:
{"approved": boolean, "category": "SAFE"|"VULGAR_ADULT"|"PROHIBITED_ITEM"|"SCAM_SPAM"|"INVALID_LISTING", "reason": "short 1-sentence explanation for the user"}`;

  const models = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];
  for (const model of models) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: prompt }, ...imageParts],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      );
      clearTimeout(timer);

      if (!response.ok) continue;
      const json = await response.json();
      const rawText: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const parsed = JSON.parse(rawText) as {
        approved?: boolean;
        category?: ModerationCategory;
        reason?: string;
      };

      if (typeof parsed.approved !== 'boolean') continue;

      return {
        approved: parsed.approved,
        category: parsed.category ?? (parsed.approved ? 'SAFE' : 'INVALID_LISTING'),
        reason:
          typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
            ? parsed.reason.trim()
            : parsed.approved
              ? 'Verified safe by Gemini AI.'
              : 'Flagged by Gemini AI content policy.',
        provider: model,
      };
    } catch {
      // try next fallback model
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: CORS_HEADERS,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: CORS_HEADERS,
      });
    }

    const body = (await req.json().catch(() => ({}))) as { listingId?: string };
    const listingId = body.listingId?.trim();
    if (!listingId) {
      return new Response(JSON.stringify({ error: 'listingId is required' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: listing, error: fetchErr } = await adminClient
      .from('listings')
      .select('id, seller_id, title, description, price, subcategory, images, category:categories(name)')
      .eq('id', listingId)
      .single();

    if (fetchErr || !listing) {
      return new Response(JSON.stringify({ error: 'Listing not found' }), {
        status: 404,
        headers: CORS_HEADERS,
      });
    }

    if (listing.seller_id !== user.id) {
      return new Response(JSON.stringify({ error: 'Forbidden: not listing owner' }), {
        status: 403,
        headers: CORS_HEADERS,
      });
    }

    // 1. Server-side deterministic safety & quality check
    let verdict = screenByRules({
      title: listing.title ?? '',
      description: listing.description ?? '',
      price: Number(listing.price ?? 0),
      subcategory: listing.subcategory ?? '',
    });

    // 2. Multimodal AI check via Gemini 3.5 Flash Lite (using env secret or Supabase Vault)
    let geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!geminiKey) {
      try {
        const { data: vaultKey } = await adminClient.rpc('internal_read_ai_key', {
          p_name: 'GEMINI_API_KEY',
        });
        if (typeof vaultKey === 'string' && vaultKey.trim()) {
          geminiKey = vaultKey.trim();
        }
      } catch {
        // ignore missing vault secret
      }
    }
    if (verdict.approved && geminiKey) {
      const catRel = listing.category as { name?: string } | { name?: string }[] | null;
      const categoryName = Array.isArray(catRel) ? (catRel[0]?.name ?? '') : (catRel?.name ?? '');
      const aiVerdict = await verifyWithGemini(geminiKey, {
        title: listing.title ?? '',
        description: listing.description ?? '',
        price: Number(listing.price ?? 0),
        categoryName,
        subcategory: listing.subcategory ?? '',
        images: Array.isArray(listing.images) ? listing.images : [],
      });
      if (aiVerdict) {
        verdict = aiVerdict;
      }
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await adminClient
      .from('listings')
      .update({
        status: verdict.approved ? 'ACTIVE' : 'REJECTED',
        ai_verified: verdict.approved,
        ai_moderation_status: verdict.approved ? 'APPROVED' : 'REJECTED',
        ai_moderation_reason: verdict.reason,
        ai_provider: verdict.provider,
        ai_checked_at: nowIso,
      })
      .eq('id', listing.id);

    if (updateErr) {
      return new Response(JSON.stringify({ error: updateErr.message }), {
        status: 500,
        headers: CORS_HEADERS,
      });
    }

    return new Response(JSON.stringify(verdict), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected moderation error' }),
      {
        status: 500,
        headers: CORS_HEADERS,
      }
    );
  }
});
