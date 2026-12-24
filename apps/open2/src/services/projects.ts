import { ForbiddenError, NotFoundError } from '../errors.js';
import type { Project, User } from '../models.js';
import type { ProjectRepository } from '../repositories/projects.js';

export class ProjectService {
  constructor(private readonly projects: ProjectRepository) {}

  create(actor: User, input: { name: string; description: string | null }): Promise<Project> {
    return this.projects.create({ ...input, ownerId: actor.id });
  }

  async delete(actor: User, projectId: string): Promise<void> {
    const project = await this.projects.findById(projectId);
    if (!project) throw new NotFoundError('Project not found');
    if (actor.role !== 'admin' && project.ownerId !== actor.id) {
      throw new ForbiddenError('Only an admin or the project owner can delete a project');
    }
    await this.projects.delete(projectId);
  }
}
