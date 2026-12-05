import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { Hono } from 'hono';
import { api } from './routes/api';
import { internal } from './routes/internal';

const app = new Hono();
app.route('/api', api);
app.route('/internal', internal);

app.get('/api/health', (c) => c.json({ status: 'ok', game: 'civic-shift' }));

// Direct QA reset lives at /internal/qa-reset (mounted above).

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
