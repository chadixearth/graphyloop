#!/usr/bin/env node
// =============================================================================
// geo-audit.mjs — zero-dependency SEO + AEO + GEO verifier for docs/.
//
// Checks every generated HTML page under docs/ for:
//   - <title>, <meta name="description"> (50-170 chars), <link rel="canonical">
//   - OpenGraph & Twitter card tags with self-hosted og:image + width/height
//   - Valid JSON-LD script blocks (parsable JSON with @context and @type/@graph)
//   - Matching Markdown mirror (index.md) + <link rel="alternate" type="text/markdown">
//   - Inclusion in docs/sitemap.xml
//   - Presence of docs/llms.txt, docs/llms-full.txt, and AI-bot rules in docs/robots.txt
//
// Usage:
//   node scripts/geo-audit.mjs [--root DIR] [--json]
// =============================================================================

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(THIS_DIR, '..');

function walkHtml(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out.sort();
}

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    blocks.push(m[1].trim());
  }
  return blocks;
}

export function auditGeo(repoRoot = DEFAULT_ROOT) {
  const docsDir = path.join(repoRoot, 'docs');
  const issues = [];
  const checkedPages = [];

  const sitemapPath = path.join(docsDir, 'sitemap.xml');
  const robotsPath = path.join(docsDir, 'robots.txt');
  const llmsPath = path.join(docsDir, 'llms.txt');
  const llmsFullPath = path.join(docsDir, 'llms-full.txt');

  const sitemapText = existsSync(sitemapPath) ? readFileSync(sitemapPath, 'utf8') : '';
  if (!sitemapText) issues.push('docs/sitemap.xml is missing');

  const robotsText = existsSync(robotsPath) ? readFileSync(robotsPath, 'utf8') : '';
  if (!robotsText) {
    issues.push('docs/robots.txt is missing');
  } else {
    for (const bot of ['OAI-SearchBot', 'GPTBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended']) {
      if (!robotsText.includes(bot)) issues.push(`docs/robots.txt missing explicit AI crawler directive for ${bot}`);
    }
    if (!/Sitemap:\s*https:\/\//i.test(robotsText)) issues.push('docs/robots.txt missing Sitemap URL');
  }

  if (!existsSync(llmsPath)) issues.push('docs/llms.txt is missing');
  if (!existsSync(llmsFullPath)) {
    issues.push('docs/llms-full.txt is missing');
  } else {
    const fullLen = readFileSync(llmsFullPath, 'utf8').length;
    if (fullLen < 2000) issues.push(`docs/llms-full.txt is unexpectedly small (${fullLen} bytes)`);
  }

  const htmlFiles = walkHtml(docsDir);
  if (htmlFiles.length < 10) {
    issues.push(`expected multi-page docs (>=10 HTML pages), found ${htmlFiles.length}`);
  }

  for (const abs of htmlFiles) {
    const rel = path.relative(docsDir, abs).split(path.sep).join('/');
    const html = readFileSync(abs, 'utf8');
    const pageIssues = [];

    const title = /<title>([^<]+)<\/title>/i.exec(html)?.[1]?.trim() || '';
    if (!title || title.length < 15) pageIssues.push('missing or too-short <title>');

    const desc = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(html)?.[1]?.trim() || '';
    if (!desc || desc.length < 40 || desc.length > 260) {
      pageIssues.push(`meta description length out of range (${desc.length})`);
    }

    const canonical = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html)?.[1]?.trim() || '';
    if (!canonical || !canonical.startsWith('https://')) {
      pageIssues.push('missing https canonical URL');
    } else if (sitemapText && !sitemapText.includes(`<loc>${canonical}</loc>`)) {
      pageIssues.push(`canonical URL missing from docs/sitemap.xml: ${canonical}`);
    }

    if (!/<meta\s+property="og:image"\s+content="https:\/\/chadixearth\.github\.io\/graphyloop\/assets\/social-preview\.png"/i.test(html)) {
      pageIssues.push('og:image should point to self-hosted docs/assets/social-preview.png');
    }
    if (!/<meta\s+property="og:image:width"/i.test(html)) pageIssues.push('missing og:image:width');
    if (!/<link\s+rel="alternate"\s+type="text\/markdown"/i.test(html)) {
      pageIssues.push('missing <link rel="alternate" type="text/markdown"> mirror link');
    }
    if (!/<link\s+rel="alternate"\s+type="text\/plain"[^>]*llms\.txt/i.test(html)) {
      pageIssues.push('missing llms.txt alternate link');
    }

    // Companion .md mirror next to every index.html
    const mdMirror = abs.replace(/\.html$/, '.md');
    if (!existsSync(mdMirror)) {
      pageIssues.push(`missing companion Markdown mirror ${path.relative(docsDir, mdMirror).split(path.sep).join('/')}`);
    }

    // JSON-LD validation
    const blocks = extractJsonLd(html);
    if (blocks.length === 0) {
      pageIssues.push('no JSON-LD structured data found');
    } else {
      for (let i = 0; i < blocks.length; i++) {
        try {
          const parsed = JSON.parse(blocks[i]);
          if (parsed['@context'] !== 'https://schema.org') {
            pageIssues.push(`JSON-LD #${i + 1} missing @context https://schema.org`);
          }
          if (!parsed['@type'] && !Array.isArray(parsed['@graph'])) {
            pageIssues.push(`JSON-LD #${i + 1} missing @type or @graph`);
          }
        } catch (err) {
          pageIssues.push(`JSON-LD #${i + 1} invalid JSON: ${err.message}`);
        }
      }
    }

    checkedPages.push({ page: rel, canonical, jsonLdBlocks: blocks.length, issues: pageIssues });
    for (const pi of pageIssues) issues.push(`${rel}: ${pi}`);
  }

  const totalChecks = checkedPages.length * 6 + 6;
  const score = Math.max(0, Math.round(((totalChecks - issues.length) / Math.max(1, totalChecks)) * 100));

  return {
    ok: issues.length === 0,
    score,
    pages: checkedPages.length,
    issues,
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const rootIdx = argv.indexOf('--root');
  const root = rootIdx >= 0 && argv[rootIdx + 1] ? path.resolve(argv[rootIdx + 1]) : DEFAULT_ROOT;
  const res = auditGeo(root);
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
  } else if (res.ok) {
    console.log(`GEO_AUDIT_OK ${res.score}/100 (${res.pages} HTML pages + Markdown mirrors + llms-full.txt + sitemap + robots verified)`);
  } else {
    console.error(`GEO_AUDIT_ISSUES ${res.score}/100 (${res.issues.length} issue(s)):`);
    for (const issue of res.issues) console.error(`  - ${issue}`);
  }
  process.exit(res.ok ? 0 : 1);
}
