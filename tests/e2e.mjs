import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIST_DIR = path.resolve('dist');
const POST_PATHS = [
  '/thoughts/por-que-construi-una-fabrica-sin-rollbacks/',
  '/thoughts/widget-android-consumo-ia-29kb/',
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.xml': 'application/xml; charset=utf-8',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(rootDir, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath) || !filePath.startsWith(rootDir)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function assertViewport(browser, baseUrl, { name, width, height, spread }) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  // 1. Homepage check
  const homeRes = await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  assert.equal(homeRes?.status(), 200, `[${name}] homepage must return 200`);
  for (const postPath of POST_PATHS) {
    const postLink = page.locator(`a[href*="${postPath.replace(/\/$/, '')}"]`).first();
    assert.equal(await postLink.count(), 1, `[${name}] homepage must link to ${postPath}`);
  }

  for (const postPath of POST_PATHS) {
    await assertPostPage(page, baseUrl, postPath, { name, width, height, spread });
  }

  assert.deepEqual(errors, [], `[${name}] console/page errors detected: ${errors.join('; ')}`);
  await context.close();
}

async function assertPostPage(page, baseUrl, postPath, { name, width, height, spread }) {
  // 2. Notebook post check
  const postRes = await page.goto(`${baseUrl}${postPath}`, { waitUntil: 'networkidle' });
  assert.equal(postRes?.status(), 200, `[${name}] post page ${postPath} must return 200`);
  await page.waitForSelector('[data-leaves-layer] .diary-paper', { timeout: 5000 });

  // No horizontal overflow
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  assert.ok(
    overflow.scrollW <= overflow.clientW + 1,
    `[${name}] unexpected horizontal overflow: ${overflow.scrollW} > ${overflow.clientW}`,
  );

  // Anti-collapse geometry check (would have caught the Tailwind v4 position:relative bug!)
  const paperMetrics = await page.evaluate(() => {
    const papers = [...document.querySelectorAll('[data-leaves-layer] .diary-paper')];
    const visible = papers
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          w: rect.width,
          h: rect.height,
          pos: cs.position,
          vis: cs.visibility,
          bg: cs.backgroundColor,
        };
      })
      .filter((p) => p.vis !== 'hidden');
    const flows = [...document.querySelectorAll('[data-leaves-layer] .diary-flow')];
    const maxTextLen = Math.max(0, ...flows.map((f) => (f.textContent || '').trim().length));
    return { visibleCount: visible.length, first: visible[0] || null, maxTextLen };
  });

  assert.ok(paperMetrics.visibleCount >= 1, `[${name}] expected at least 1 visible .diary-paper`);
  assert.ok(paperMetrics.first, `[${name}] missing visible paper box`);
  assert.equal(paperMetrics.first.pos, 'absolute', `[${name}] .diary-paper must remain position:absolute`);
  assert.ok(
    paperMetrics.first.w >= 260 && paperMetrics.first.h >= 340,
    `[${name}] .diary-paper collapsed to ${paperMetrics.first.w}x${paperMetrics.first.h}`,
  );
  assert.ok(paperMetrics.maxTextLen > 100, `[${name}] notebook text missing (len=${paperMetrics.maxTextLen})`);

  // 3. Page turn interaction check
  const indicator = page.locator('[data-nav="indicator"]');
  const initialInd = (await indicator.textContent())?.trim() || '';
  assert.match(initialInd, /^1\s*\/\s*\d+$/, `[${name}] unexpected initial indicator: ${initialInd}`);

  if (!spread) {
    // Mobile: verify interactive diagonal peel drag activates flap matrix transform
    const stageBox = await page.locator('[data-notebook-stage]').boundingBox();
    assert.ok(stageBox, '[mobile] missing notebook stage');
    const startX = stageBox.x + stageBox.width * 0.85;
    const midX = stageBox.x + stageBox.width * 0.35;
    const y = stageBox.y + stageBox.height * 0.6;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(midX, y, { steps: 6 });

    const peelState = await page.evaluate(() => {
      const flap = document.querySelector('[data-fold="flap"]');
      const front = document.querySelector('[data-fold="front"]');
      return {
        flapVis: flap ? getComputedStyle(flap).visibility : 'missing',
        flapTransform: flap ? getComputedStyle(flap).transform : 'none',
        frontClip: front ? getComputedStyle(front).clipPath : 'none',
      };
    });
    assert.equal(peelState.flapVis, 'visible', '[mobile] peel flap must become visible during drag');
    assert.ok(peelState.flapTransform.startsWith('matrix('), `[mobile] expected matrix transform, got ${peelState.flapTransform}`);
    assert.ok(peelState.frontClip.startsWith('polygon('), `[mobile] expected polygon clip-path, got ${peelState.frontClip}`);

    await page.mouse.up();
    await page.waitForTimeout(650);
    const afterDrag = (await indicator.textContent())?.trim() || '';
    assert.notEqual(afterDrag, initialInd, `[mobile] indicator did not advance after drag (${afterDrag})`);
  } else {
    // Desktop: verify 3D leaf flips to -180deg and advances spread
    await page.locator('[data-nav="next"]').click();
    await page.waitForTimeout(850);
    const afterNext = (await indicator.textContent())?.trim() || '';
    assert.notEqual(afterNext, initialInd, `[desktop] indicator did not advance after next (${afterNext})`);

    await page.locator('[data-nav="prev"]').click();
    await page.waitForTimeout(850);
    const afterPrev = (await indicator.textContent())?.trim() || '';
    assert.equal(afterPrev, initialInd, `[desktop] indicator did not return after prev (${afterPrev})`);
  }

  // 4. Advance to final scrapbook page and verify images loaded
  for (let i = 0; i < 12; i++) {
    if (await page.locator('[data-nav="next"]').isDisabled()) break;
    await page.locator('[data-nav="next"]').click();
    await page.waitForTimeout(spread ? 180 : 800);
  }
  const imgStats = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('[data-leaves-layer] img')];
    return imgs.map((im) => {
      const r = im.getBoundingClientRect();
      const stage = document.querySelector('[data-notebook-stage]')?.getBoundingClientRect();
      const onStage = Boolean(
        stage && r.width > 10 && r.height > 10 && r.right > stage.left && r.left < stage.right && r.bottom > stage.top && r.top < stage.bottom
      );
      return { src: im.getAttribute('src'), complete: im.complete, w: im.naturalWidth, onStage };
    });
  });
  assert.ok(imgStats.length > 0, `[${name}] expected scrapbook images on final spread`);
  for (const im of imgStats) {
    assert.ok(im.complete && im.w > 0, `[${name}] broken image on ${postPath}: ${JSON.stringify(im)}`);
  }
  assert.ok(
    imgStats.some((im) => im.onStage),
    `[${name}] final page of ${postPath} appears blank (no scrapbook image visible on stage; indicator=${(await indicator.textContent())?.trim()})`,
  );
  const finalInd = (await indicator.textContent())?.trim() || '';
  console.log(`PASS [${name} ${width}x${height}] ${postPath} final=${finalInd} paper=${Math.round(paperMetrics.first.w)}x${Math.round(paperMetrics.first.h)} imgs=${imgStats.length}`);
}

async function main() {
  assert.ok(fs.existsSync(DIST_DIR), 'dist/ missing — run `bun run build` first');
  const { server, baseUrl } = await startStaticServer(DIST_DIR);
  const browser = await chromium.launch({ headless: true });
  try {
    await assertViewport(browser, baseUrl, { name: 'mobile', width: 390, height: 844, spread: false });
    await assertViewport(browser, baseUrl, { name: 'desktop', width: 1280, height: 800, spread: true });
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
