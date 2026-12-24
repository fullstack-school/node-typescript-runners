import { z } from 'zod';
import { ValidationError } from '../errors.ts';

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  );
}

/** Trimmed, non-empty text that Postgres can store (it rejects NUL characters). */
export const text = (maxLength: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maxLength)
    .refine((value) => !value.includes('\0'), 'must not contain NUL characters');

const queryInteger = (max: number) =>
  z.string().regex(/^\d+$/, 'must be a positive integer').transform(Number).pipe(z.number().int().min(1).max(max));

export const pagination = {
  page: queryInteger(1_000_000).default(1),
  limit: queryInteger(100).default(20),
};
