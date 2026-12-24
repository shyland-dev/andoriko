import { apiErrorSchema, healthSchema } from '@andoriko/contracts';
import { applyD1Migrations } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from './app';
import { HttpError } from './http/errors';

const HEALTH_URL = 'https://mail.example.com/api/health';

beforeEach(async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/health', () => {
  it('confere o banco e os arquivos pelo Worker publicado', async () => {
    const response = await exports.default.fetch(HEALTH_URL);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(healthSchema.parse(await response.json())).toEqual({
      status: 'ok',
      checks: { database: 'ok', storage: 'ok' },
    });
  });

  it('acusa banco sem migrations', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await createApp().request(HEALTH_URL, {}, { ...env, DB: env.EMPTY_DB });
    expect(response.status).toBe(503);
    expect(healthSchema.parse(await response.json()).checks).toEqual({
      database: 'unavailable',
      storage: 'ok',
    });
  });

  it('acusa falha nos arquivos sem mostrar o motivo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { head: () => Promise.reject(new Error('detalhe interno')) };
    const response = await createApp().request(HEALTH_URL, {}, { ...env, RAW: broken });
    const body = await response.text();
    expect(response.status).toBe(503);
    expect(body).not.toContain('detalhe interno');
    expect(healthSchema.parse(JSON.parse(body)).checks.storage).toBe('unavailable');
  });
});

describe('erros', () => {
  it('responde rota desconhecida no formato padrão', async () => {
    const response = await exports.default.fetch('https://mail.example.com/api/nada');
    expect(response.status).toBe(404);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not_found');
  });

  it('não responde com configuração inválida', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await createApp().request(HEALTH_URL, {}, { ...env, APP_URL: 'errado' });
    expect(response.status).toBe(500);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('internal_error');
    expect(log).toHaveBeenCalledOnce();
  });

  it('mostra o erro esperado e esconde o inesperado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = createApp();
    app.get('/esperado', () => {
      throw new HttpError(409, 'conflict', 'Já existe');
    });
    app.get('/inesperado', () => {
      throw new Error('detalhe interno');
    });

    const expected = await app.request('/esperado', {}, env);
    expect(expected.status).toBe(409);
    expect(await expected.json()).toEqual({ error: { code: 'conflict', message: 'Já existe' } });

    const unexpected = await app.request('/inesperado', {}, env);
    expect(unexpected.status).toBe(500);
    expect(await unexpected.text()).not.toContain('detalhe interno');
  });
});
