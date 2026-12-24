import type { NewTask, Task, TaskRepository, TaskStatus } from '../repositories/taskRepository.ts';
import type { ProjectService } from './projectService.ts';

export interface TaskPage {
  data: Task[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

// #region fields
export class TaskService {
  private readonly tasks: TaskRepository;
  private readonly projects: ProjectService;

  constructor(tasks: TaskRepository, projects: ProjectService) {
    this.tasks = tasks;
    this.projects = projects;
  }
  // #endregion

  async create(projectId: string, input: NewTask): Promise<Task> {
    await this.projects.get(projectId);
    return this.tasks.create(projectId, input);
  }

  async list(
    projectId: string,
    query: { status?: TaskStatus | undefined; page: number; limit: number },
  ): Promise<TaskPage> {
    await this.projects.get(projectId);
    const { page, limit, status } = query;
    const { tasks, total } = await this.tasks.list(projectId, {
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
