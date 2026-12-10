import { z } from 'zod';

export const listingInputSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(120, 'Title max 120 characters'),
  description: z.string().trim().min(15, 'Description must be at least 15 characters').max(4000, 'Description too long'),
  price: z.number().int().min(0, 'Price cannot be negative').max(500_000_000, 'Price exceeds maximum'),
  isNegotiable: z.boolean().default(true),
  showPhone: z.boolean().default(false),
  condition: z.string().trim().max(40).default(''),
  categoryId: z.string().min(1, 'Select a category'),
  subcategory: z.string().trim().min(1, 'Select a subcategory'),
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  images: z.array(z.string().min(1)).min(1, 'Upload at least 1 photo').max(8, 'Maximum 8 photos allowed'),
  state: z.string().trim().min(2, 'State is required'),
  city: z.string().trim().min(2, 'City is required'),
  locality: z.string().trim().min(2, 'Locality is required'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  phone: z
    .string()
    .trim()
    .refine((val) => val === '' || /^(\+91)?[6-9]\d{9}$/.test(val.replace(/[\s-]/g, '')), {
      message: 'Enter a valid 10-digit Indian mobile number',
    })
    .optional(),
  bio: z.string().trim().max(300).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
});

export const offerAmountSchema = z.number().int().positive('Offer must be greater than ₹0').max(500_000_000);

export const reportInputSchema = z.object({
  reason: z.enum([
    'Fraud / Scam Attempt',
    'Prohibited or Illegal Item',
    'Duplicate / Spam Listing',
    'Wrong Category or Misleading Price',
    'Abusive Behavior in Chat',
  ]),
  details: z.string().trim().max(500).default(''),
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function normalizeIndianPhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digits)) return digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return input.trim();
}
