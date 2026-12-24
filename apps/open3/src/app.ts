import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler, routeNotFound } from './middleware/errorHandler.js';
import { HealthRepository } from './repositories/healthRepository.js';
import { ProjectRepository } from './repositories/projectRepository.js';
import { TaskRepository } from './repositories/taskRepository.js';
import { UserRepository } from './repositories/userRepository.js';
import { authRoutes } from './routes/authRoutes.js';
import { healthRoutes } from './routes/healthRoutes.js';
import { projectRoutes } from './routes/projectRoutes.js';
import { AuthService } from './services/authService.js';
import { ProjectService } from './services/projectService.js';
import { TaskService } from './services/taskService.js';

export interface AppOptions {
  pool: Pool;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
}

/** Wires the layers together. Does not listen, so tests can drive it directly. */
export function createApp({ pool, jwtSecret, jwtExpiresInSeconds }: AppOptions): Express {
  const auth = new AuthService(new UserRepository(pool), { jwtSecret, jwtExpiresInSeconds });
  const projects = new ProjectService(new ProjectRepository(pool));
  const tasks = new TaskService(new TaskRepository(pool), projects);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.use('/health', healthRoutes(new HealthRepository(pool)));
  app.use('/auth', authRoutes(auth));
  app.use('/projects', authenticate(auth), projectRoutes(projects, tasks));

  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}
