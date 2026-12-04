import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { parseTrustProxy } from '../../src/config/env.js';

describe('TRUST_PROXY Configuration', () => {
  it('ignores X-Forwarded-For when TRUST_PROXY is false', async () => {
    const appUntrusted = createApp('false');
    expect(appUntrusted.get('trust proxy')).toBe(false);

    const probeApp = express();
    probeApp.set('trust proxy', appUntrusted.get('trust proxy'));
    probeApp.get('/__ip-check', (req, res) => {
      res.json({ ip: req.ip });
    });

    const res = await request(probeApp)
      .get('/__ip-check')
      .set('X-Forwarded-For', '203.0.113.42');

    expect(res.status).toBe(200);
    expect(res.body.ip).not.toBe('203.0.113.42');
  });

  it('honors X-Forwarded-For when TRUST_PROXY is true / 1', async () => {
    const appTrusted = createApp('1');
    expect(appTrusted.get('trust proxy')).toBe(1);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('loopback')).toBe('loopback');

    const probeApp = express();
    probeApp.set('trust proxy', appTrusted.get('trust proxy'));
    probeApp.get('/__ip-check', (req, res) => {
      res.json({ ip: req.ip });
    });

    const res = await request(probeApp)
      .get('/__ip-check')
      .set('X-Forwarded-For', '203.0.113.42');

    expect(res.status).toBe(200);
    expect(res.body.ip).toBe('203.0.113.42');
  });
});
