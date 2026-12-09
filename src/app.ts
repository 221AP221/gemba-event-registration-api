import compression from 'compression';
import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import path from 'path';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { loadOpenApiDocument } from './docs/swagger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { rateLimiter } from './middleware/rateLimiter';
import { adminRouter } from './routes/admin.routes';
import { eventRouter } from './routes/event.routes';
import { healthRouter } from './routes/health.routes';
import { usersRouter } from './routes/users.routes';
import { logger } from './utils/logger';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      // Relaxed to allow the bundled static test UI (public/index.html),
      // which loads GSAP from cdnjs and a font from Google Fonts and uses
      // inline <style>/<script>. The JSON API itself ignores CSP.
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'script-src': ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
        },
      },
    }),
  );
  app.use(cors());
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));
  app.use(rateLimiter);

  app.use('/health', healthRouter);

  // Static landing page (public/index.html) at '/', and the hand-built
  // glass-UI test panel (public/app.html) at '/app' — both served same-origin
  // so the panel can call the API with no CORS/config needed.
  app.get('/app', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'app.html')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const openApiDocument = loadOpenApiDocument();
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.get('/openapi.json', (_req, res) => res.json(openApiDocument));

  app.use('/api/v1/events', eventRouter);
  // Unversioned alias, matching the assignment's literal paths
  // (POST /events, GET /events/{id}, POST /events/{id}/registrations).
  app.use('/events', eventRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/users', usersRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
