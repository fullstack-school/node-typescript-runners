import { ForbiddenError, NotFoundError } from '../errors/errors.ts';
import type { Project, ProjectRepository } from '../repositories/projectRepository.ts';
import type { User } from '../repositories/userRepository.ts';

export class ProjectService {
  private readonly projects: ProjectRepository;

  constructor(projects: ProjectRepository) {
    this.projects = projects;
  }

  create(actor: User, input: { name: string }): Promise<Project> {
    return this.projects.create({ name: input.name, ownerId: actor.id });
  }

  async get(id: string): Promise<Project> {
    const project = await this.projects.findById(id);
    if (!project) throw new NotFoundError('Project not found');
    return project;
  }

  async delete(actor: User, id: string): Promise<void> {
    const project = await this.get(id);
    if (actor.role !== 'admin' && project.ownerId !== actor.id) {
      throw new ForbiddenError('Only an admin or the project owner can delete a project');
    }
    if (!(await this.projects.delete(id))) throw new NotFoundError('Project not found');
  }
}
