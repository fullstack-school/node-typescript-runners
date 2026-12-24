import { NotFoundError } from '../errors.ts';
import type { Task, TaskStatus } from '../models.ts';
import type { ProjectRepository } from '../repositories/project-repository.ts';
import type { NewTask, TaskRepository } from '../repositories/task-repository.ts';

export interface TaskPage {
  data: Task[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export class TaskService {
  readonly #tasks: TaskRepository;
  readonly #projects: ProjectRepository;

  constructor(tasks: TaskRepository, projects: ProjectRepository) {
    this.#tasks = tasks;
    this.#projects = projects;
  }

  create(projectId: string, task: NewTask): Promise<Task> {
    return this.#tasks.create(projectId, task);
  }

  async list(
    projectId: string,
    { status, page, limit }: { status?: TaskStatus | undefined; page: number; limit: number },
  ): Promise<TaskPage> {
    if (!(await this.#projects.findById(projectId))) throw new NotFoundError('Project');
    const { tasks, total } = await this.#tasks.list(projectId, {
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
