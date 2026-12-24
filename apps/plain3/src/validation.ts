import { z } from 'zod';
import { ValidationError } from './errors.ts';
import { TASK_PRIORITIES, TASK_STATUSES } from './types.ts';

/** Trimmed, non-empty text. Postgres text columns cannot store NUL characters. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'), 'Must not contain NUL characters');

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const signupBody = z.strictObject({
  email,
  name: text(100),
  password: z.string().min(8).max(128),
});

export const loginBody = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});

export const createProjectBody = z.strictObject({
  name: text(200),
});

export const createTaskBody = z.strictObject({
  title: text(200),
  dueDate: z.iso
    .date()
    .refine((value) => !value.startsWith('0000'), 'Year must be 0001 or later')
    .nullable()
    .default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  assigneeId: z.guid().nullable().default(null),
});

export const listTasksQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const projectParams = z.object({ projectId: z.guid() });

export type SignupInput = z.infer<typeof signupBody>;
export type LoginInput = z.infer<typeof loginBody>;
export type CreateProjectInput = z.infer<typeof createProjectBody>;
export type CreateTaskInput = z.infer<typeof createTaskBody>;
export type ListTasksInput = z.infer<typeof listTasksQuery>;

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      'Request validation failed',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}
