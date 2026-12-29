import { useState } from 'react'
import { IconChevronRight } from '@tabler/icons-react'
import { fixtures, validate, baseline } from './invoice.ts'

export function Evaluation({ choose }: { choose: (i: number) => void }) {
  const [group, set] = useState('All')
  const rows = fixtures
    .map((f, i) => ({
      f,
      i,
      gate: validate(f.frozen_ocr_extract),
      minimal: baseline(f.frozen_ocr_extract),
    }))
    .filter(({ f }) => group === 'All' || group === f.split || group === f.language)
  const errors = rows.filter(({ f }) => f.ground_truth.expected_disposition !== 'READY')
  const minimalErrors = errors.filter((r) => r.minimal === 'READY').length
  const gateErrors = errors.filter((r) => r.gate.disposition === 'READY').length
  const misses = rows.filter(
    ({ f, gate }) => f.ground_truth.expected_disposition !== gate.disposition,
  ).length
  return (
    <>
      <p>
        Frozen synthetic OCR · Local rules only. A wrong-ready decision passes a document that
        should have been held.
      </p>
      <div className="filters">
        {Object.entries({
          All: 'All',
          dev: 'Dev',
          holdout: 'Holdout',
          ar: 'Arabic',
          en: 'English',
          mixed: 'Mixed',
        }).map(([id, label]) => (
          <button key={id} aria-pressed={group === id} onClick={() => set(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="compare">
        <b>Wrong-ready decisions</b>
        {[
          ['Three-field baseline', minimalErrors],
          ['Validation gate', gateErrors],
        ].map(([label, count]) => (
          <div key={label}>
            <span>{label}</span>
            <div>
              <i style={{ width: (100 * Number(count)) / rows.length + '%' }} />
            </div>
            <b>
              {count} / {rows.length}
            </b>
          </div>
        ))}
      </div>
      <p>
        {rows.length - misses} of {rows.length} decisions match the labels. Select a row to load its
        offline fixture.
      </p>
      <div className="samples">
        {rows.map(({ i, f, gate }) => (
          <button key={i} onClick={() => choose(i)}>
            <code>{f.fixture_id}</code>
            <span>{gate.disposition === 'READY' ? 'Passed' : 'Review'}</span>
            <IconChevronRight size={14} />
          </button>
        ))}
      </div>
    </>
  )
}
