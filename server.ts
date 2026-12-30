import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { apiLimiter } from './server/middleware/rateLimit.ts';
import totpRoutes from './server/routes/totp.ts';
import documentRoutes from './server/routes/documents.ts';
import { isUsingEphemeralKey } from './server/utils/crypto.ts';

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview embedding and Google Sign-In popups
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: false,
    })
  );

  // Restricted CORS (no wildcard origin on authenticated routes)
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (process.env.APP_URL) {
    configuredOrigins.push(process.env.APP_URL.trim());
  }

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      if (!origin) {
        callback(null, { origin: true });
        return;
      }

      const forwardedHost = req.header('X-Forwarded-Host') || req.header('Host') || '';
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        callback(null, { origin: false });
        return;
      }

      const isAllowed =
        (forwardedHost && originHost === forwardedHost) ||
        configuredOrigins.includes(origin) ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:');

      callback(null, {
        origin: isAllowed,
        credentials: false,
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Vault-Session'],
        methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      });
    })
  );

  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '512kb' }));

  // Global rate limiter for API routes
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      encryption: 'AES-256-GCM',
      totp: 'RFC 6238',
      ephemeralKeyNotice: isUsingEphemeralKey,
    });
  });

  app.use('/api/totp', totpRoutes);
  app.use('/api/documents', documentRoutes);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler (never leaks stack traces or internals)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 10 MB maximum upload limit.' });
        return;
      }
      res.status(400).json({ error: 'Invalid file upload request.' });
      return;
    }

    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }

    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Secure Personal Document Locker running on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
