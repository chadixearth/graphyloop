// geo-docs.test.mjs — verifies multi-page SEO, AEO & GEO docs build and audit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocs } from '../scripts/build-docs.mjs';
import { auditGeo } from '../scripts/geo-audit.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('buildDocs --check passes with zero stale files', () => {
  const res = buildDocs({ repoRoot: REPO_ROOT, check: true });
  assert.equal(res.ok, true, `stale docs: ${res.stale.join(', ')}`);
  assert.ok(res.total >= 35, `expected >= 35 generated doc files, got ${res.total}`);
});

test('geo-audit scores 100/100 across all HTML pages, Markdown mirrors, llms-full.txt, sitemap, and robots.txt', () => {
  const res = auditGeo(REPO_ROOT);
  assert.equal(res.ok, true, `GEO audit issues:\n${res.issues.join('\n')}`);
  assert.equal(res.score, 100);
  assert.ok(res.pages >= 15, `expected >= 15 multi-page HTML pages, got ${res.pages}`);
});

test('llms-full.txt and comparison pages exist and cover key 2026 harnesses and workflows', () => {
  const full = readFileSync(path.join(REPO_ROOT, 'docs', 'llms-full.txt'), 'utf8');
  for (const term of ['Workflow v4', 'Antigravity', 'Skydive', '2026-07-28', 'Superpowers', 'BMAD', 'Spec Kit', '0.013 ms']) {
    assert.ok(full.includes(term), `docs/llms-full.txt missing "${term}"`);
  }
  assert.ok(existsSync(path.join(REPO_ROOT, 'docs', 'assets', 'social-preview.png')));
});
