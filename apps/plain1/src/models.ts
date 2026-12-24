export const ROLES = ['admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface User {
  id: string;
  email: string;
  role: Role;
  createdAt: Date;
}

export interface Project {
  id: string;
  name: string;
  ownerId: string;
  createdAt: Date;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  /** Calendar date, YYYY-MM-DD. */
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PageRequest {
  page: number;
  limit: number;
}

export interface Page<T> {
  data: T[];
  pagination: PageRequest & { total: number; totalPages: number };
}

export function toPage<T>({ page, limit }: PageRequest, data: T[], total: number): Page<T> {
  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}
