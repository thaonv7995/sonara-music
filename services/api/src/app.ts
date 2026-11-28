import { OpenAPIHono } from '@hono/zod-openapi';
import { verifyMediaSignature } from '@music/audio-core/server';
import { apiReference } from '@scalar/hono-api-reference';
import { cors } from 'hono/cors';
import { type AppDependencies, createV2Router } from './routes/v2.js';

export function createApp(deps: AppDependencies) {
  const app = new OpenAPIHono();

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'Range'],
      exposeHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
    }),
  );

  // Register JWT Bearer security scheme for swift-openapi-generator & Scalar UI
  app.openAPIRegistry.registerComponent('securitySchemes', 'BearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Short-lived HS256 JWT access token returned by /api/v2/auth/login or /refresh',
  });

  // Liveness & readiness probe
  app.get('/healthz', (c) =>
    c.json({
      status: 'ok',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
    }),
  );

  // Caddy forward_auth / Media signature verification endpoint
  app.get('/internal/verify-media', (c) => {
    const requestedPath = c.req.header('x-original-media-path') ?? c.req.query('path') ?? '';
    const exp = Number(c.req.query('exp') ?? '0');
    const uidRaw = c.req.query('uid') ?? 'anon';
    const pfx = c.req.query('pfx') ?? '';
    const sig = c.req.query('sig') ?? '';

    const valid = verifyMediaSignature({
      secret: deps.config.mediaSigningSecret,
      requestedObjectPath: requestedPath,
      resourcePrefix: pfx,
      expiresAtUnixSec: exp,
      userId: uidRaw === 'anon' ? null : Number(uidRaw),
      signature: sig,
    });

    if (!valid) {
      return c.json({ code: 'INVALID_MEDIA_SIGNATURE', message: 'Forbidden media token' }, 403);
    }
    return c.body(null, 204);
  });

  // Mount v2 API
  app.route('/api/v2', createV2Router(deps));

  // OpenAPI 3.1.0 Specification & Interactive Reference
  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: {
      title: 'Personal Music Platform API',
      version: '2.0.0',
      description:
        'Next-generation Personal Music Streaming, Apple CMAF HLS/ALAC Delivery, Cross-Device Handoff & AI Audio DSP API.',
    },
    servers: [{ url: deps.config.publicApiUrl, description: 'Primary Edge Gateway' }],
  });

  app.get(
    '/docs',
    apiReference({
      spec: { url: '/openapi.json' },
      pageTitle: 'Personal Music v2 API Reference',
    }),
  );

  return app;
}
