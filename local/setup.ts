import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { checksum, executable, version, weights, weightsHash } from './runtime.ts'

// Opt-in, pinned downloads only. Never called by CI, the web app, or npm install.
async function install(url: string, path: string, sha: string) {
  if (!existsSync(path)) {
    const part = path + '.part'
    execFileSync(
      'curl',
      ['-q', '--fail', '--location', '--proto', '=https', '--retry', '2', '--output', part, url],
      { stdio: 'inherit' },
    )
    if ((await checksum(part)) !== sha) throw Error('Download failed integrity check.')
    await rename(part, path)
  } else if ((await checksum(path)) !== sha) throw Error('Local file failed integrity check.')
}
const dir = dirname(weights)
await mkdir(dir, { recursive: true })
if (!process.env.LAB_LLAMA_SERVER) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64')
    throw Error('Set LAB_LLAMA_SERVER to an installed llama-server executable. See docs/LOCAL.md.')
  const archive = dir + '/runtime.tgz'
  await install(
    'https://github.com/ggml-org/llama.cpp/releases/download/' +
      version +
      '/llama-' +
      version +
      '-bin-macos-arm64.tar.gz',
    archive,
    '1f3ff55d96f0bf6ebdeba9d8d95f1af4055633d1a5705ff3d761eb779c1a87e6',
  )
  execFileSync('tar', ['-xzf', archive, '-C', dir])
  if (!existsSync(executable)) throw Error('Missing llama-server in archive')
}
await install(
  'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf',
  weights,
  weightsHash,
)
console.log('Verified local Qwen3 weights. Run npm run local.')
