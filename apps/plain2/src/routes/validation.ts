import { z } from 'zod';
import { ValidationError } from '../errors.ts';

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  );
}

/** Trimmed, non-empty text. PostgreSQL text cannot hold NUL characters, so reject them here. */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'), 'Must not contain NUL characters');

export const projectParams = z.object({ projectId: z.guid() });
