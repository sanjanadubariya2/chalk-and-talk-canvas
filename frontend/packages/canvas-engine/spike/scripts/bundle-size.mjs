// Builds each bundle entry as a production library bundle and reports raw and gzip sizes of the
// JavaScript emitted. Run from the package: pnpm --filter @cat/canvas-engine spike:bundle-size
import { build } from 'vite';
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const spikeDir = fileURLToPath(new URL('..', import.meta.url));

const results = {};
for (const name of ['pixi', 'konva']) {
  const outDir = join(spikeDir, 'dist-bundle', name);
  rmSync(outDir, { recursive: true, force: true });
  await build({
    configFile: false,
    root: spikeDir,
    logLevel: 'silent',
    build: {
      outDir,
      minify: true,
      lib: { entry: join(spikeDir, 'bundle-entries', `${name}.ts`), formats: ['es'], fileName: name },
      rollupOptions: { output: { codeSplitting: false } },
    },
  });
  let raw = 0;
  let gz = 0;
  for (const f of readdirSync(outDir).filter((f) => f.endsWith('.js'))) {
    const buf = readFileSync(join(outDir, f));
    raw += buf.length;
    gz += gzipSync(buf, { level: 9 }).length;
  }
  results[name] = { rawKB: +(raw / 1024).toFixed(1), gzipKB: +(gz / 1024).toFixed(1) };
}
console.log(JSON.stringify(results, null, 2));
