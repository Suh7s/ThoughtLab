#!/usr/bin/env node
/**
 * ThoughtLab — Zero-dependency production & container HTTP smoke verifier.
 *
 * Usage:
 *   node scripts/smoke-check.mjs --url http://127.0.0.1:8080
 *   node scripts/smoke-check.mjs --url https://thoughtlab-6lzyed4kcq-as.a.run.app --skip-healthz --require-gemini
 */

const args = process.argv.slice(2);

function getFlagValue(flag, fallback) {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) {
    return args[idx + 1];
  }
  return fallback;
}

const baseUrl = getFlagValue('--url', 'http://127.0.0.1:8080').replace(/\/+$/, '');
const skipHealthz = args.includes('--skip-healthz');
const requireGemini = args.includes('--require-gemini');
const requireCsp = !args.includes('--no-csp');

function assert(condition, message) {
  if (!condition) {
    throw new Error(`SMOKE_FAIL: ${message}`);
  }
}

async function fetchWithRetry(url, init = undefined, attempts = 8, delayMs = 750) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fetch(url, { redirect: 'follow', ...init });
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function run() {
  console.log(`[smoke] Target: ${baseUrl}`);

  // 1. Container /healthz check (skipped on Cloud Run external URL because GFE reserves /healthz)
  if (!skipHealthz) {
    const hz = await fetchWithRetry(`${baseUrl}/healthz`);
    assert(hz.status === 200, `GET /healthz expected 200, got ${hz.status}`);
    const hzJson = await hz.json();
    assert(hzJson?.status === 'ok', `GET /healthz expected {"status":"ok"}, got ${JSON.stringify(hzJson)}`);
    console.log('[smoke] PASS GET /healthz -> 200 {"status":"ok"}');
  }

  // 2. Public /api/health + security headers
  const apiHealth = await fetchWithRetry(`${baseUrl}/api/health`);
  assert(apiHealth.status === 200, `GET /api/health expected 200, got ${apiHealth.status}`);
  const apiHealthJson = await apiHealth.json();
  assert(apiHealthJson?.status === 'ok', `GET /api/health expected {"status":"ok"}`);
  assert(
    apiHealth.headers.get('x-content-type-options') === 'nosniff',
    'Missing X-Content-Type-Options: nosniff header',
  );
  assert(
    apiHealth.headers.get('x-frame-options') === 'DENY',
    'Missing X-Frame-Options: DENY header',
  );
  const permPolicy = apiHealth.headers.get('permissions-policy') || '';
  assert(
    permPolicy.includes('microphone=(self)'),
    `Permissions-Policy must allow same-origin microphone=(self), got: ${permPolicy}`,
  );
  if (requireCsp) {
    const csp = apiHealth.headers.get('content-security-policy') || '';
    assert(csp.includes("default-src 'self'"), `Missing strict Content-Security-Policy header`);
  }
  console.log('[smoke] PASS GET /api/health + security headers');

  // 3. Capabilities + zero leaked secrets
  const cap = await fetchWithRetry(`${baseUrl}/api/capabilities`);
  assert(cap.status === 200, `GET /api/capabilities expected 200, got ${cap.status}`);
  const capText = await cap.text();
  assert(!capText.includes('GEMINI_API_KEY'), 'Capabilities response must never reference GEMINI_API_KEY');
  assert(!/AIza[0-9A-Za-z_-]{20,}/.test(capText), 'Capabilities response leaked API key pattern');
  const capJson = JSON.parse(capText);
  assert(capJson.service === 'thoughtlab', `Unexpected service name: ${capJson.service}`);
  assert(Array.isArray(capJson.experiments) && capJson.experiments.length >= 3, 'Expected >= 3 experiment families');
  const byId = new Map(capJson.experiments.map((e) => [e.id, e.status]));
  for (const family of ['projectile_motion', 'comparative_free_fall', 'inclined_plane']) {
    assert(byId.get(family) === 'implemented', `Expected ${family} to be implemented, got ${byId.get(family)}`);
  }
  if (requireGemini) {
    assert(capJson.geminiConfigured === true, 'Expected geminiConfigured: true in live production');
  }
  console.log(
    `[smoke] PASS GET /api/capabilities (model=${capJson.configuredModel}, geminiConfigured=${capJson.geminiConfigured})`,
  );

  // 4. SPA single-origin HTML check
  const spa = await fetchWithRetry(`${baseUrl}/`);
  assert(spa.status === 200, `GET / expected 200, got ${spa.status}`);
  const html = await spa.text();
  assert(html.includes('ThoughtLab') && html.includes('id="root"'), 'SPA HTML missing ThoughtLab shell');
  console.log('[smoke] PASS GET / -> 200 ThoughtLab SPA');

  // 5. Validation rejection check (zero stack traces)
  const badTurn = await fetchWithRetry(`${baseUrl}/api/tutor/turn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '' }),
  });
  assert(badTurn.status === 400, `Invalid POST /api/tutor/turn expected 400, got ${badTurn.status}`);
  const badText = await badTurn.text();
  assert(!badText.includes('at '), 'Error response must not expose stack traces');
  const badJson = JSON.parse(badText);
  assert(badJson?.error?.code === 'VALIDATION_ERROR', `Expected VALIDATION_ERROR, got ${badText}`);
  console.log('[smoke] PASS POST /api/tutor/turn validation boundary -> 400 VALIDATION_ERROR');

  console.log('[smoke] ALL CHECKS PASSED');
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
