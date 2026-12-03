import { isIsoDate } from '@fairvoyage/shared';
import { z } from 'zod';

// zod schemas shared by several routes. Route-specific body schemas live next to their routes.

export const isoDateSchema = z.string().refine(isIsoDate, 'Use a date like 2027-06-14');

export const dateWindowSchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((window) => window.from <= window.to, { message: 'The trip has to end on or after its first day', path: ['to'] });

export const currencySchema = z.enum(['USD', 'EUR', 'CHF']);

export const moneySchema = z.object({
  amount: z.number().finite().nonnegative().max(1_000_000),
  currency: currencySchema,
  per: z.enum(['night', 'trip', 'person', 'one-way']).optional(),
});

/** Only http(s) links, so nothing like javascript: URLs ever reaches the UI. */
export const httpUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .url()
  .refine((url) => /^https?:\/\//i.test(url), 'Only http and https links are allowed');

export const linkPreviewSchema = z.object({
  url: httpUrlSchema,
  site: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  priceText: z.string().trim().max(60).optional(),
  caption: z.string().trim().max(500).optional(),
});

export const wishTypeSchema = z.enum(['budget', 'dates', 'pace', 'diet', 'mustDo', 'avoid', 'stayStyle', 'destination', 'other']);

export const wishValueSchema = z
  .object({
    money: moneySchema.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    maxPerDay: z.number().int().min(1).max(10).optional(),
    diet: z.string().trim().max(40).optional(),
    place: z.string().trim().max(80).optional(),
    text: z.string().trim().max(200).optional(),
  })
  .strict();

export const ideaCategorySchema = z.enum(['stay', 'food', 'sight', 'activity', 'transport', 'other']);

/** Plan version in a URL (":v"). */
export const versionSchema = z.coerce.number().int().positive();
