import { NotFoundError } from '../errors.js';
import type { ProjectRepository } from '../repositories/project-repository.js';
import type { NewTask, TaskRepository } from '../repositories/task-repository.js';
import type { Task, TaskStatus } from '../types.js';

export interface TaskPage {
  data: Task[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly projects: ProjectRepository,
  ) {}

  create(task: NewTask): Promise<Task> {
    return this.tasks.create(task);
  }

  async list(
    projectId: string,
    options: { status?: TaskStatus | undefined; page: number; limit: number },
  ): Promise<TaskPage> {
    if (!(await this.projects.findById(projectId))) throw new NotFoundError('Project not found');
    const { status, page, limit } = options;
    const { tasks, total } = await this.tasks.list({ projectId, status, limit, offset: (page - 1) * limit });
    return { data: tasks, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }
}
