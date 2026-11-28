import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { InMemoryQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { MockStoragePresigner } from './lib/s3.js';
import { InMemoryMusicRepository } from './repositories/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function exportOpenApiSpec() {
  const config = loadConfig({ ...process.env, PUBLIC_API_URL: 'https://music.example.com' });
  const app = createApp({
    config,
    repo: new InMemoryMusicRepository(),
    queues: new InMemoryQueueDispatcher(),
    storage: new MockStoragePresigner(),
    realtime: new RealtimeHub(),
  });

  const res = await app.request('/openapi.json');
  if (!res.ok) {
    throw new Error(`Failed to render /openapi.json: ${res.status}`);
  }
  const specJson = await res.json();
  const contractsDir = path.resolve(__dirname, '../../../packages/contracts');

  const jsonPath = path.join(contractsDir, 'openapi.json');
  const yamlPath = path.join(contractsDir, 'openapi.yaml');

  await fs.writeFile(jsonPath, `${JSON.stringify(specJson, null, 2)}\n`, 'utf8');
  await fs.writeFile(yamlPath, YAML.stringify(specJson), 'utf8');

  console.log(`[openapi] Exported OpenAPI 3.1 spec -> ${yamlPath}`);
}

exportOpenApiSpec().catch((err) => {
  console.error('[openapi] Export failed:', err);
  process.exit(1);
});
