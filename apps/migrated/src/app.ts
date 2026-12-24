import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.ts';
import { errorHandler, routeNotFound } from './middleware/errorHandler.ts';
import { HealthRepository } from './repositories/healthRepository.ts';
import { ProjectRepository } from './repositories/projectRepository.ts';
import { TaskRepository } from './repositories/taskRepository.ts';
import { UserRepository } from './repositories/userRepository.ts';
import { authRoutes } from './routes/authRoutes.ts';
import { healthRoutes } from './routes/healthRoutes.ts';
import { projectRoutes } from './routes/projectRoutes.ts';
import { AuthService } from './services/authService.ts';
import { ProjectService } from './services/projectService.ts';
import { TaskService } from './services/taskService.ts';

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
