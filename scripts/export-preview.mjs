import { lstatSync } from 'node:fs';
import { mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const night = '2026-10-28';

async function previewDestination(outputPath) {
  const checkout = await realpath(fileURLToPath(new URL('../', import.meta.url)));
  const directory = await realpath(dirname(resolve(outputPath)));
  const fromCheckout = relative(checkout, directory);

  if (fromCheckout === '' || !fromCheckout.split(sep).includes('..')) {
    throw new Error('Choose an output path outside the repository');
  }

  for (let ancestor = directory; ; ancestor = dirname(ancestor)) {
    if (lstatSync(join(ancestor, '.git'), { throwIfNoEntry: false })) {
      throw new Error('Choose an output path outside the repository');
    }
    if (ancestor === dirname(ancestor)) break;
  }

  return join(directory, basename(resolve(outputPath)));
}

async function main() {
  const [baseUrl, outputPath, ...extra] = process.argv.slice(2);
  if (!baseUrl || !outputPath || extra.length > 0) {
    throw new Error('Usage: node scripts/export-preview.mjs <base-url> <output-path>');
  }

  const destination = await previewDestination(outputPath);
  const url = new URL(`/digest/${night}`, baseUrl);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (response.status !== 200) {
    throw new Error(`Digest returned HTTP ${response.status}`);
  }
  if (!/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    throw new Error('Digest response must be HTML');
  }

  const content = Buffer.from(await response.arrayBuffer());
  const temporaryDirectory = await mkdtemp(join(dirname(destination), '.rig-preview-'));
  const temporaryFile = join(temporaryDirectory, 'preview.html');
  try {
    await writeFile(temporaryFile, content, { mode: 0o600 });
    await rename(temporaryFile, destination);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
