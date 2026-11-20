import { defineConfig } from '@playwright/test'

import {
  E2E_CHUNK_SIZE,
  E2E_KONG_CONTAINER,
  E2E_POSTGRES_CONTAINER,
  E2E_POSTGRES_PASSWORD,
  E2E_POSTGRES_PORT,
  E2E_REDIS_CONTAINER,
  E2E_REDIS_PORT,
} from './e2e/containers'

const BACKEND_URL = 'http://127.0.0.1:8000'
const FILE_SERVICE_URL = 'http://127.0.0.2:8000'
const KONG_URL = 'http://127.0.0.2:8080'
const REDIS_URL = `redis://127.0.0.1:${E2E_REDIS_PORT}/0`
const UPLOAD_TICKET_SECRET = 'e2e-upload-ticket-secret-0123456789-abcdef'
const POSTGRES_URL = (database: string) =>
  `postgresql+asyncpg://postgres:${E2E_POSTGRES_PASSWORD}@127.0.0.1:${E2E_POSTGRES_PORT}/${database}`

const startPostgres = [
  `docker rm -f ${E2E_POSTGRES_CONTAINER} >/dev/null 2>&1 || true`,
  `docker rm -f ${E2E_REDIS_CONTAINER} >/dev/null 2>&1 || true`,
  `docker run -d --rm --name ${E2E_REDIS_CONTAINER} -p 127.0.0.1:${E2E_REDIS_PORT}:6379 redis:7-alpine >/dev/null`,
  `docker run -d --rm --name ${E2E_POSTGRES_CONTAINER} -e POSTGRES_PASSWORD=${E2E_POSTGRES_PASSWORD} -e POSTGRES_DB=messenger -p 127.0.0.1:${E2E_POSTGRES_PORT}:5432 --tmpfs /var/lib/postgresql/data -v "$PWD/e2e/postgres-init.sql:/docker-entrypoint-initdb.d/init.sql:ro" postgres:17-alpine >/dev/null`,
].join(' && ')

const startKong = [
  `docker rm -f ${E2E_KONG_CONTAINER} >/dev/null 2>&1 || true`,
  'mkdir -p ../data/e2e-media',
  'docker build -q -f ../kong/Dockerfile -t mm-e2e-kong .. >/dev/null',
  `docker run --rm --name ${E2E_KONG_CONTAINER} --network host --add-host backend:127.0.0.1 --add-host file-service:127.0.0.2 -e KONG_PROXY_LISTEN=127.0.0.2:8080 -v "$PWD/../data/e2e-media:/var/www/media:ro" mm-e2e-kong`,
].join(' && ')

const migrateWhenReady = (alembic: string) =>
  `attempt=0; until ${alembic} upgrade head; do attempt=$((attempt + 1)); [ $attempt -ge 60 ] && exit 1; sleep 1; done`

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: KONG_URL,
    trace: 'retain-on-failure',
  },
  expect: { timeout: 15_000 },
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  webServer: [
    {
      command: `${startPostgres} && cd .. && ${migrateWhenReady('.venv/bin/alembic')} && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000`,
      url: `${BACKEND_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: POSTGRES_URL('messenger'),
        MEDIA_ROOT: './data/e2e-media',
        DEBUG: 'true',
        REDIS_URL,
        UPLOAD_TICKET_SECRET,
        STREAM_BLOCK_MS: '500',
      },
    },
    {
      command: `cd ../file-service && ${migrateWhenReady('.venv/bin/alembic')} && .venv/bin/uvicorn main:app --host 127.0.0.2 --port 8000`,
      url: `${FILE_SERVICE_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: POSTGRES_URL('file_service'),
        REDIS_URL,
        MEDIA_ROOT: '../data/e2e-media',
        CHUNKS_ROOT: '../data/e2e-uploads',
        UPLOAD_CHUNK_SIZE_BYTES: String(E2E_CHUNK_SIZE),
        UPLOAD_TICKET_SECRET,
        INTERNAL_API_KEY: 'e2e-internal-key',
        STREAM_BLOCK_MS: '500',
      },
    },
    {
      command: startKong,
      url: KONG_URL,
      reuseExistingServer: false,
      timeout: 600_000,
    },
  ],
  projects: [{ name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } }],
})
