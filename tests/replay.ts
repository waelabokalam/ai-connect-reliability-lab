import { fixtures, documentFor, challenges, type Challenge } from '../src/invoice.ts'
import { Run, profiles, faults } from '../src/run.ts'
import assert from 'node:assert/strict'
const [id = 'dev-03-digit-drop', scenario = 'Disconnect', name = 'Sequential', probe = 'none'] =
  process.argv.slice(2)
const fixture = fixtures.find((f) => f.fixture_id === id),
  provider = profiles.find((p) => p === name),
  fault = faults.find((f) => f === scenario)
assert(
  fixture && provider && fault && Object.hasOwn(challenges, probe),
  'Expected fixture ID, failure, provider and instruction variant',
)
const options = { provider, fault, input: documentFor(fixture, probe as Challenge), instant: true }
async function replay() {
  const run = new Run(options)
  await run.execute()
  if (run.status === 'interrupted') await run.execute()
  assert.equal(run.status, 'complete')
  return {
    mode: 'simulation',
    id,
    scenario,
    name,
    probe,
    events: run.entries.map(({ attempt, at, phase, label }) => ({ attempt, at, phase, label })),
    executions: run.ledger.executions,
    hits: run.ledger.hits,
    decision: run.decision,
  }
}
const result = await replay()
assert.deepEqual(await replay(), result)
console.log(JSON.stringify(result, null, 2))
