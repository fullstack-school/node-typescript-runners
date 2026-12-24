import { z } from 'zod';
import { ValidationError } from '../errors.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../models.js';

// Postgres text columns cannot store NUL characters.
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !s.includes('\0'), 'Must not contain NUL characters');

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Bodies are strict, so an unsupported field (such as "role" at signup) is
// rejected instead of being silently ignored.
export const signupBody = z.strictObject({
  email,
  name: text(100),
  password: z
    .string()
    .min(8)
    // bcrypt ignores everything past 72 bytes.
    .refine((p) => Buffer.byteLength(p) <= 72, 'Must be at most 72 bytes'),
});

export const loginBody = z.strictObject({ email, password: z.string().min(1) });

export const createProjectBody = z.strictObject({
  name: text(200),
  description: text(5000).nullable().default(null),
});

export const createTaskBody = z.strictObject({
  title: text(200),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  dueDate: z.iso
    .date()
    // Postgres has no year zero.
    .refine((d) => !d.startsWith('0000'), 'Invalid year')
    .nullable()
    .default(null),
  assigneeId: z.guid().nullable().default(null),
});

export const projectParams = z.object({ projectId: z.guid() });

export const listTasksQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    'Invalid request',
    result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  );
}
