import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.ts';
import { errorHandler, notFound } from './middleware/error-handler.ts';
import { ProjectRepository } from './repositories/project-repository.ts';
import { TaskRepository } from './repositories/task-repository.ts';
import { UserRepository } from './repositories/user-repository.ts';
import { authRoutes } from './routes/auth-routes.ts';
import { healthRoutes } from './routes/health-routes.ts';
import { projectRoutes } from './routes/project-routes.ts';
import { taskRoutes } from './routes/task-routes.ts';
import { AuthService, type AuthOptions } from './services/auth-service.ts';
import { ProjectService } from './services/project-service.ts';
import { TaskService } from './services/task-service.ts';

export function createApp(pool: Pool, authOptions: AuthOptions): Express {
  const projectRepository = new ProjectRepository(pool);
  const auth = new AuthService(new UserRepository(pool), authOptions);
  const projects = new ProjectService(projectRepository);
  const tasks = new TaskService(new TaskRepository(pool), projectRepository);

  const app = express();
  app.disable('x-powered-by');

  app.use('/health', healthRoutes(pool));

  // Authentication comes before body parsing so anonymous requests are rejected cheaply.
  app.use('/projects', authenticate(auth));
  app.use(express.json());
  app.use('/auth', authRoutes(auth));
  app.use('/projects', projectRoutes(projects));
  app.use('/projects/:projectId/tasks', taskRoutes(tasks));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
