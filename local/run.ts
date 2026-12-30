import { writeFile } from 'node:fs/promises'
import { withLocalModel, version, weightsHash } from './runtime.ts'
import { model } from './adapter.ts'
import { measure, cases, type Case } from './measure.ts'
const mode = process.argv[2] ?? 'invoice'
if (!cases.includes(mode as Case) && mode !== 'suite')
  throw Error('Choose suite or ' + cases.join(', '))

console.log('Local inference · ' + model + ' · AI Connect · no wallet or remote API')
const results = await withLocalModel(async (session) => {
  const results = []
  for (const id of mode === 'suite' ? cases : [mode as Case]) {
    console.log('\n' + id)
    const sample = await measure(session, id, console.log)
    console.log(
      sample.report
        ? JSON.stringify(sample.report)
        : 'Rejected · ' + sample.attempts.at(-1)?.failure,
    )
    results.push(sample)
  }
  return results
})
const record = {
  kind: 'local-inference',
  version: 1,
  model,
  weightsHash,
  runtime: process.env.LAB_LLAMA_SERVER ? 'user-supplied' : 'llama.cpp ' + version,
  results,
}
const path = '.review/local-' + mode + '.json'
await writeFile(path, JSON.stringify(record, null, 2) + '\n')
console.log(
  '\n' +
    results.filter((r) => r.status === 'complete').length +
    '/' +
    results.length +
    ' verified · ' +
    path,
)
if (results.some((r) => r.status !== 'complete')) process.exitCode = 1
