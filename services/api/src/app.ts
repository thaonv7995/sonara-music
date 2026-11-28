import { OpenAPIHono } from '@hono/zod-openapi';
import { verifyPathEmbeddedMediaUri } from '@music/audio-core/server';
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

  // Caddy forward_auth / Path-Embedded HMAC Media signature verification endpoint
  app.get('/internal/verify-media', (c) => {
    const rawMediaPath =
      c.req.header('x-forwarded-uri') ??
      c.req.header('x-original-media-path') ??
      c.req.query('path') ??
      '';
    const result = verifyPathEmbeddedMediaUri({
      secret: deps.config.mediaSigningSecret,
      mediaRelativeUri: rawMediaPath,
    });

    if (!result.valid || !result.objectKey) {
      return c.json({ code: 'INVALID_MEDIA_SIGNATURE', message: 'Forbidden media token' }, 403);
    }
    c.header('X-Verified-S3-Key', result.objectKey);
    return c.body(null, 204);
  });

  // Mount v2 API
  app.route('/api/v2', createV2Router(deps));

  // OpenAPI 3.1.0 Specification & Interactive Reference
  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: {
      title: 'Sonara Music Platform API',
      version: '2.0.0',
      description:
        'Sonara self-hosted high-resolution music streaming, Apple CMAF HLS/ALAC delivery, playlists, lyrics, and cross-device sync API.',
    },
    servers: [{ url: deps.config.publicApiUrl, description: 'Primary Edge Gateway' }],
  });

  app.get(
    '/docs',
    apiReference({
      spec: { url: '/openapi.json' },
      pageTitle: 'Sonara API Reference',
    }),
  );

  return app;
}
