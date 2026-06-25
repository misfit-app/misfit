import data from '../src/data/inspiration_library.json' with { type: 'json' };

const CONCURRENCY = 32;
const TIMEOUT_MS = 10000;

async function check(url) {
  const ctl = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let res = await fetch(url, { method: 'HEAD', signal: ctl, redirect: 'follow' });
    if (!res.ok || res.status === 405) {
      res = await fetch(url, { method: 'GET', signal: ctl, redirect: 'follow' });
    }
    return res.ok;
  } catch {
    return false;
  }
}

const results = { item: { ok: 0, fail: 0 }, inspiration: { ok: 0, fail: 0 } };
let done = 0;
const total = data.length;

async function worker(queue) {
  while (queue.length) {
    const entry = queue.shift();
    const ok = await check(entry.image_url);
    const bucket = results[entry.library] ?? (results[entry.library] = { ok: 0, fail: 0 });
    bucket[ok ? 'ok' : 'fail']++;
    done++;
    if (done % 50 === 0) console.log(`  progress: ${done}/${total}`);
  }
}

const queue = [...data];
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue)));

const totalOk = Object.values(results).reduce((s, r) => s + r.ok, 0);
const totalFail = Object.values(results).reduce((s, r) => s + r.fail, 0);
const pct = (n, d) => d === 0 ? '0.0' : (100 * n / d).toFixed(1);

console.log('\n=== Inspiration Library Image Health ===');
console.log(`Total entries:    ${total}`);
console.log(`Loaded OK:        ${totalOk}`);
console.log(`Failed:           ${totalFail}`);
console.log(`Failure rate:     ${pct(totalFail, total)}%`);
console.log('\nBy library:');
for (const [lib, r] of Object.entries(results)) {
  const sub = r.ok + r.fail;
  console.log(`  ${lib.padEnd(12)} total=${sub}  ok=${r.ok}  fail=${r.fail}  failure_rate=${pct(r.fail, sub)}%`);
}
