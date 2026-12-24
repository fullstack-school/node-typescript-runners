import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { ProjectRepository } from './repositories/project-repository.js';
import { TaskRepository } from './repositories/task-repository.js';
import { UserRepository } from './repositories/user-repository.js';
import { authRoutes } from './routes/auth-routes.js';
import { healthRoutes } from './routes/health-routes.js';
import { projectRoutes } from './routes/project-routes.js';
import { AuthService, type AuthOptions } from './services/auth-service.js';
import { ProjectService } from './services/project-service.js';
import { TaskService } from './services/task-service.js';

export function createApp(pool: Pool, options: AuthOptions): Express {
  const projectRepository = new ProjectRepository(pool);
  const auth = new AuthService(new UserRepository(pool), options);
  const projects = new ProjectService(projectRepository);
  const tasks = new TaskService(new TaskRepository(pool), projectRepository);

  const app = express();
  app.disable('x-powered-by');

  app.use('/health', healthRoutes(pool));
  app.use('/auth', express.json(), authRoutes(auth));
  // Authenticate before reading the body.
  app.use('/projects', authenticate(auth), express.json(), projectRoutes(projects, tasks));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
