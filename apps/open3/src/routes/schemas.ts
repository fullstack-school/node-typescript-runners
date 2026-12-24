import { z } from 'zod';
import { ValidationError } from '../errors/errors.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../repositories/taskRepository.js';

/** Parses untrusted input, turning failures into a ValidationError. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  );
}

// Postgres text cannot store NUL characters.
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !s.includes('\0'), 'Must not contain NUL characters');

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const signUpBody = z.strictObject({
  email,
  name: text(100),
  password: z.string().min(8).max(128),
});

export const logInBody = z.strictObject({ email, password: z.string().min(1).max(128) });

export const projectParams = z.object({ projectId: z.uuid() });

export const createProjectBody = z.strictObject({ name: text(200) });

export const createTaskBody = z.strictObject({
  title: text(200),
  dueDate: z.iso
    .date()
    .refine((d) => !d.startsWith('0000'), 'Year must be 0001 or later')
    .nullable()
    .default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  assigneeId: z.uuid().nullable().default(null),
});

const positiveInt = (max: number) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a positive integer')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

export const listTasksQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  page: positiveInt(1_000_000).default(1),
  limit: positiveInt(100).default(20),
});
