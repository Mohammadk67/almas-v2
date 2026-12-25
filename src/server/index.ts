import { Hono } from 'hono';
import { D1DbAdapter } from './db/adapter';
import type { AppVariables, Env } from './env';
import { dbMiddleware, sessionMiddleware } from './middleware/auth';
import { auditRoutes } from './routes/audit';
import { authRoutes } from './routes/auth';
import { backupRoutes } from './routes/backups';
import { dictionaryRoutes } from './routes/dictionaries';
import { rigRoutes } from './routes/rigs';
import { spatialRoutes } from './routes/spatial';
import { staffRoutes } from './routes/staff';
import { userRoutes } from './routes/users';
import { workshopRoutes } from './routes/workshops';
import { createBackupSnapshot } from './services/backup';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use('/api/*', dbMiddleware, sessionMiddleware);

app.get('/api/v1/health', (c) => {
  return c.json({ status: 'ok', service: 'almas-v2', phase: 2, timestamp: new Date().toISOString() });
});

app.route('/api/v1/auth', authRoutes);
app.route('/api/v1/workshops', workshopRoutes);
app.route('/api/v1/users', userRoutes);
app.route('/api/v1/audit', auditRoutes);
app.route('/api/v1/backups', backupRoutes);
app.route('/api/v1/rigs', rigRoutes);
app.route('/api/v1/spatial-points', spatialRoutes);
app.route('/api/v1/staff', staffRoutes);
app.route('/api/v1/dictionaries', dictionaryRoutes);

app.all('/api/*', (c) => {
  return c.json({ error: 'NOT_FOUND', message: 'مسیر API یافت نشد.' }, 404);
});

app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const db = new D1DbAdapter(env.DB);
        await createBackupSnapshot(db, 'AUTO', null);
      })()
    );
  }
};