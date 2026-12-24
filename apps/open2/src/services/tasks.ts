import { NotFoundError } from '../errors.js';
import type { Task, TaskStatus } from '../models.js';
import type { ProjectRepository } from '../repositories/projects.js';
import type { NewTask, TaskRepository } from '../repositories/tasks.js';

export interface TaskPage {
  data: Task[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly projects: ProjectRepository,
  ) {}

  create(input: NewTask): Promise<Task> {
    return this.tasks.create(input);
  }

  async list(
    projectId: string,
    { status, page, limit }: { status?: TaskStatus | undefined; page: number; limit: number },
  ): Promise<TaskPage> {
    if (!(await this.projects.findById(projectId))) throw new NotFoundError('Project not found');
    const { tasks, total } = await this.tasks.list({
      projectId,
      status,
      limit,
      offset: (page - 1) * limit,
    });
    return {
      data: tasks,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}
