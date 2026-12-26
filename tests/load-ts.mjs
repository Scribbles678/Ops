/**
 * Bundle one of the app's own TypeScript modules and import it: the tests run the real
 * code, never a copy. Written under node_modules, so what it imports from there resolves.
 */
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

export async function loadTs(path) {
  const outfile = `${ROOT}node_modules/.cache/tests/${createHash('sha1').update(ROOT + path + process.pid).digest('hex').slice(0, 12)}.mjs`
  await build({ entryPoints: [ROOT + path], bundle: true, format: 'esm', platform: 'node', packages: 'external', outfile, logLevel: 'silent' })
  return import(pathToFileURL(outfile).href)
}
