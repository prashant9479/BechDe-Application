import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { PNG } from 'npm:pngjs@7';

type StudioPresetId = 'studio_white' | 'soft_gray' | 'warm_desk' | 'teal_spotlight';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const PRESET_CONFIG: Record<
  StudioPresetId,
  {
    promptBackdrop: string;
    topRgb: [number, number, number];
    bottomRgb: [number, number, number];
    glowRgb: [number, number, number];
  }
> = {
  studio_white: {
    promptBackdrop:
      'clean bright pure white seamless e-commerce photography studio sweep with soft natural contact shadow underneath',
    topRgb: [255, 255, 255],
    bottomRgb: [236, 241, 246],
    glowRgb: [255, 255, 255],
  },
  soft_gray: {
    promptBackdrop:
      'minimal neutral matte light-gray photography studio backdrop with balanced diffused lighting and soft shadow',
    topRgb: [241, 245, 249],
    bottomRgb: [203, 213, 225],
    glowRgb: [255, 255, 255],
  },
  warm_desk: {
    promptBackdrop:
      'warm sunlit minimalist cream-and-sand tabletop studio surface with soft natural shadow and clean blurred backdrop',
    topRgb: [254, 243, 199],
    bottomRgb: [245, 214, 167],
    glowRgb: [255, 251, 235],
  },
  teal_spotlight: {
    promptBackdrop:
      'sleek deep dark-teal luxury product showcase spotlight gradient with soft radial center glow',
    topRgb: [0, 62, 69],
    bottomRgb: [0, 24, 28],
    glowRgb: [35, 229, 219],
  },
};

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Alpha-composites exact untouched transparent foreground PNG pixels over a smooth radial studio backdrop.
 * Zero pixel alteration to opaque subject regions.
 */
function compositeForegroundOnStudioPng(cutoutBytes: Uint8Array, preset: StudioPresetId): string {
  const src = PNG.sync.read(cutoutBytes);
  const { width, height, data } = src;
  const cfg = PRESET_CONFIG[preset];
  const out = new PNG({ width, height });

  const cx = width / 2;
  const cy = height * 0.46;
  const maxDist = Math.hypot(cx, cy) || 1;

  for (let y = 0; y < height; y++) {
    const tY = y / Math.max(height - 1, 1);
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const alpha = data[idx + 3] / 255;

      // Studio radial + vertical backdrop
      const d = Math.hypot(x - cx, y - cy) / maxDist;
      const radialGlow = Math.max(0, 1 - d * 1.15) * 0.28;

      const bgR = cfg.topRgb[0] * (1 - tY) + cfg.bottomRgb[0] * tY;
      const bgG = cfg.topRgb[1] * (1 - tY) + cfg.bottomRgb[1] * tY;
      const bgB = cfg.topRgb[2] * (1 - tY) + cfg.bottomRgb[2] * tY;

      const studioR = Math.min(255, bgR * (1 - radialGlow) + cfg.glowRgb[0] * radialGlow);
      const studioG = Math.min(255, bgG * (1 - radialGlow) + cfg.glowRgb[1] * radialGlow);
      const studioB = Math.min(255, bgB * (1 - radialGlow) + cfg.glowRgb[2] * radialGlow);

      // Subtle grounded drop shadow below foreground mask
      let shadowAlpha = 0;
      if (alpha < 0.9 && y > 14) {
        const shadowIdx = ((y - 14) * width + x) * 4;
        const srcAlphaAbove = data[shadowIdx + 3] / 255;
        if (srcAlphaAbove > 0.35) {
          shadowAlpha = 0.14 * srcAlphaAbove * (1 - alpha);
        }
      }

      const shadowedR = studioR * (1 - shadowAlpha);
      const shadowedG = studioG * (1 - shadowAlpha);
      const shadowedB = studioB * (1 - shadowAlpha);

      out.data[idx] = Math.round(data[idx] * alpha + shadowedR * (1 - alpha));
      out.data[idx + 1] = Math.round(data[idx + 1] * alpha + shadowedG * (1 - alpha));
      out.data[idx + 2] = Math.round(data[idx + 2] * alpha + shadowedB * (1 - alpha));
      out.data[idx + 3] = 255;
    }
  }

  const buf = PNG.sync.write(out);
  return uint8ToBase64(new Uint8Array(buf));
}

async function tryRemoveBg(
  apiKey: string,
  imageBytes: Uint8Array,
  mimeType: string,
  preset: StudioPresetId
): Promise<{ enhancedBase64: string; mimeType: string; provider: string } | null> {
  try {
    const form = new FormData();
    form.append('image_file', new Blob([imageBytes], { type: mimeType }), 'product.jpg');
    form.append('size', 'auto');
    form.append('format', 'png');

    const res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': apiKey },
      body: form,
    });
    if (!res.ok) return null;
    const cutout = new Uint8Array(await res.arrayBuffer());
    return {
      enhancedBase64: compositeForegroundOnStudioPng(cutout, preset),
      mimeType: 'image/png',
      provider: 'removebg-subject-lock',
    };
  } catch {
    return null;
  }
}

async function tryHuggingFaceRmbg(
  hfToken: string,
  cleanBase64: string,
  mimeType: string,
  preset: StudioPresetId
): Promise<{
  enhancedBase64?: string;
  mimeType?: string;
  provider?: string;
  creditsRequired?: boolean;
}> {
  try {
    const res = await fetch(
      'https://router.huggingface.co/fal-ai/fal-ai/bria/background/remove',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image_url: `data:${mimeType};base64,${cleanBase64}`,
        }),
      }
    );
    if (res.status === 402) {
      return { creditsRequired: true };
    }
    if (!res.ok) return {};
    const json = (await res.json()) as { image?: { url?: string } };
    const cutoutUrl = json?.image?.url;
    if (!cutoutUrl) return {};
    const imgRes = await fetch(cutoutUrl);
    if (!imgRes.ok) return {};
    const cutout = new Uint8Array(await imgRes.arrayBuffer());
    return {
      enhancedBase64: compositeForegroundOnStudioPng(cutout, preset),
      mimeType: 'image/png',
      provider: 'hf-rmbg2-subject-lock',
    };
  } catch {
    return {};
  }
}

async function tryGeminiStudioBackdrop(
  geminiKey: string,
  imageBase64: string,
  mimeType: string,
  preset: StudioPresetId,
  categoryHint: string
): Promise<{
  enhancedBase64?: string;
  mimeType?: string;
  provider?: string;
  quotaExceeded?: boolean;
}> {
  const cfg = PRESET_CONFIG[preset];
  const prompt = `Edit ONLY the background behind the main ${categoryHint || 'product'} in this photograph, placing it onto a ${cfg.promptBackdrop}.
STRICT SUBJECT-LOCK RULES:
- Keep the exact product subject, brand text, model markings, condition, scratches, stickers, proportions, colors, and camera angle 100% IDENTICAL to the original photo.
- Do NOT replace, redraw, beautify, or hallucinate any part of the item itself.
- Only replace the messy surrounding background and add realistic soft studio lighting + natural shadow beneath the item.`;

  const models = [
    'gemini-3.1-flash-image',
    'gemini-3.1-flash-lite-image',
    'gemini-2.5-flash-image',
  ];
  let quotaExceeded = false;

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(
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
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType,
                      data: imageBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT'],
              temperature: 0.2,
            },
          }),
        }
      );
      clearTimeout(timer);
      if (res.status === 429) {
        quotaExceeded = true;
        continue;
      }
      if (!res.ok) continue;
      const json = await res.json();
      const parts = (json?.candidates?.[0]?.content?.parts ?? []) as {
        inlineData?: { data?: string; mimeType?: string };
      }[];
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        return {
          enhancedBase64: imgPart.inlineData.data,
          mimeType: imgPart.inlineData.mimeType || 'image/png',
          provider: model,
        };
      }
    } catch {
      // Try next model cleanly
    }
  }
  return { quotaExceeded };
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

    const body = (await req.json().catch(() => ({}))) as {
      imageBase64?: string;
      mimeType?: string;
      preset?: StudioPresetId;
      categoryHint?: string;
    };

    const rawBase64 = (body.imageBase64 ?? '').trim();
    if (!rawBase64) {
      return new Response(JSON.stringify({ ok: false, code: 'ENHANCE_FAILED', message: 'Image data is missing.' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    const imageBytes = base64ToUint8(rawBase64);
    if (imageBytes.byteLength === 0 || imageBytes.byteLength > 5_000_000) {
      return new Response(
        JSON.stringify({ ok: false, code: 'ENHANCE_FAILED', message: 'Image must be under 5MB.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const mimeType = body.mimeType?.startsWith('image/') ? body.mimeType : 'image/jpeg';
    const preset: StudioPresetId =
      body.preset && body.preset in PRESET_CONFIG ? body.preset : 'studio_white';
    const categoryHint = (body.categoryHint ?? '').trim();

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    async function readSecret(name: string): Promise<string | undefined> {
      const envVal = Deno.env.get(name)?.trim();
      if (envVal) return envVal;
      try {
        const { data } = await adminClient.rpc('internal_read_ai_key', { p_name: name });
        return typeof data === 'string' && data.trim() ? data.trim() : undefined;
      } catch {
        return undefined;
      }
    }

    const removeBgKey = await readSecret('REMOVEBG_API_KEY');
    const hfToken = await readSecret('HF_TOKEN');
    const geminiKey = await readSecret('GEMINI_API_KEY');

    if (!removeBgKey && !hfToken && !geminiKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'AI_KEY_NEEDED',
          message:
            'AI Studio Background (Beta) needs HF_TOKEN, REMOVEBG_API_KEY, or GEMINI_API_KEY added under Supabase Edge Functions → Secrets. Your original photo remains ready to post.',
        }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    let result: { enhancedBase64: string; mimeType: string; provider: string } | null = null;
    let geminiQuotaZero = false;
    let hfCreditsRequired = false;
    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

    if (removeBgKey) {
      result = await tryRemoveBg(removeBgKey, imageBytes, mimeType, preset);
    }
    if (!result && hfToken) {
      const hf = await tryHuggingFaceRmbg(hfToken, cleanBase64, mimeType, preset);
      if (hf.enhancedBase64 && hf.provider) {
        result = {
          enhancedBase64: hf.enhancedBase64,
          mimeType: hf.mimeType || 'image/png',
          provider: hf.provider,
        };
      } else if (hf.creditsRequired) {
        hfCreditsRequired = true;
      }
    }
    if (!result && geminiKey) {
      const gem = await tryGeminiStudioBackdrop(geminiKey, cleanBase64, mimeType, preset, categoryHint);
      if (gem.enhancedBase64 && gem.provider) {
        result = {
          enhancedBase64: gem.enhancedBase64,
          mimeType: gem.mimeType || 'image/png',
          provider: gem.provider,
        };
      } else if (gem.quotaExceeded) {
        geminiQuotaZero = true;
      }
    }

    if (!result) {
      let failureMessage =
        'Studio enhancer could not process this photo right now. Please try another backdrop or keep your original photo.';
      if (hfCreditsRequired && geminiQuotaZero) {
        failureMessage =
          'Hugging Face token requires prepaid/PRO inference credits (402) and Gemini Free Tier has image quota set to 0 (429). Add a free remove.bg key (50/mo free), add Hugging Face credits, or enable Google AI billing.';
      } else if (hfCreditsRequired) {
        failureMessage =
          'Your Hugging Face token is saved, but Hugging Face returned 402 (prepaid/PRO inference credits required). Add credits or share a free remove.bg key.';
      } else if (geminiQuotaZero) {
        failureMessage =
          'Your Gemini API key is active for AI ad verification, but Google AI Studio Free Tier has image-generation quota set to 0. Enable billing on your Google AI project or add a free REMOVEBG_API_KEY.';
      }
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'ENHANCE_FAILED',
          message: failureMessage,
        }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        enhancedBase64: result.enhancedBase64,
        mimeType: result.mimeType,
        provider: result.provider,
        preset,
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'ENHANCE_FAILED',
        message: err instanceof Error ? err.message : 'Unexpected studio enhancement error.',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
});
