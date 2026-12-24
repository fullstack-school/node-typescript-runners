export const ROLES = ['admin', 'member'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;

export type Role = (typeof ROLES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: Date;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  createdAt: Date;
}

export interface Task {
  id: string;
  projectId: string;
  assigneeId: string | null;
  title: string;
  /** Calendar date, YYYY-MM-DD. */
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt: Date;
}
