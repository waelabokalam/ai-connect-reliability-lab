import { digits, type Extract, type Verdict } from './invoice.ts'

export function Receipt({ x, ar, v }: { x: Extract; ar: boolean; v?: Verdict }) {
  const labels = ar
    ? ['الصنف', 'الكمية', 'السعر', 'المجموع', 'الإجمالي']
    : ['Item', 'Qty', 'Unit price', 'Amount', 'Total']
  return (
    <div className="paperwell">
      <div className="paper" lang={ar ? 'ar' : undefined} dir={ar ? 'rtl' : 'ltr'}>
        <div className="paperhead">
          <div>
            <strong>{x.supplier_name || '—'}</strong>
            <small dir="ltr">
              {x.invoice_number} · {digits(x.invoice_date ?? '—')}
            </small>
          </div>
          <div className="barcode" />
        </div>
        <table>
          <thead>
            <tr>
              {labels.slice(0, 4).map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {x.lines.map((l, i) => (
              <tr
                key={i}
                className={
                  v?.issues.some((issue) => issue.path.startsWith('lines[' + i + ']'))
                    ? 'marked'
                    : ''
                }
              >
                <td>{l.item_name}</td>
                <td>
                  {l.quantity} {l.unit}
                </td>
                <td>{l.unit_price}</td>
                <td>{l.line_total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="total">
          <b>{labels[4]}</b>
          <b dir="ltr">
            {x.stated_total ?? '—'} {x.currency}
          </b>
        </div>
      </div>
    </div>
  )
}
