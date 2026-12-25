import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { APP_CONFIG } from '../js/config.js';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Tên cache của Service Worker khớp phiên bản ứng dụng', () => {
  assert.ok(sw.includes(`'amlich-pwa-v${APP_CONFIG.APP_VERSION}'`));
});

test('Mọi file JS đều được cache sẵn để chạy offline', () => {
  for (const file of readdirSync(new URL('../js/', import.meta.url))) {
    assert.ok(sw.includes(`'./js/${file}'`), `thiếu ${file} trong CORE_ASSETS`);
  }
});
