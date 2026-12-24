import type { TaskRepository } from '../repositories/task-repository.ts';
import type { Task } from '../types.ts';
import type { CreateTaskInput, ListTasksInput } from '../validation.ts';
import type { ProjectService } from './project-service.ts';

export interface TaskPage {
  data: Task[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export class TaskService {
  readonly #tasks: TaskRepository;
  readonly #projects: ProjectService;

  constructor(tasks: TaskRepository, projects: ProjectService) {
    this.#tasks = tasks;
    this.#projects = projects;
  }

  async create(projectId: string, input: CreateTaskInput): Promise<Task> {
    await this.#projects.get(projectId);
    return this.#tasks.create({ projectId, ...input });
  }

  async list(projectId: string, { status, page, limit }: ListTasksInput): Promise<TaskPage> {
    await this.#projects.get(projectId);
    const filter = { projectId, status };
    const [data, total] = await Promise.all([
      this.#tasks.list(filter, { limit, offset: (page - 1) * limit }),
      this.#tasks.count(filter),
    ]);
    return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }
}
