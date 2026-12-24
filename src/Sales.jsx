import { useEffect, useState } from 'react'
import { supabase } from './App'
import { exportCsv } from './csv'
import { exportTablePdf, makePdf, receiptRows, printReceiptSilent } from './pdf'
import { retryBridgeJob } from './printBridge'
import ExportMenu from './ExportMenu'

const today = () => new Date().toLocaleDateString('en-CA') // 2026-12-23
const amount = i => Math.round(i.qty * i.price * 100) / 100

export default function Sales({ admin }) {
  const [day, setDay] = useState(today)
  const [range, setRange] = useState('today')
  const [sales, setSales] = useState([])
  const [reprintState, setReprintState] = useState(null)

  useEffect(() => {
    if (!day) return
    const start = new Date((range === 'date' ? day : today()) + 'T00:00:00')
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    if (range === 'week') start.setDate(start.getDate() - 6)
    if (range === 'month') start.setDate(1)
    supabase.from('sales')
      .select('id,total,created_at,customers(name,phone),sale_items(id,qty,price,products(name,unit))')
      .gte('created_at', start.toISOString())
      .lt('created_at', end.toISOString())
      .order('created_at', { ascending: false })
      .then(({ data, error }) => error ? alert(error.message) : setSales(data))
  }, [day, range])

  const total = sales.reduce((sum, s) => sum + Number(s.total), 0)

  async function remove(s) {
    if (!window.confirm(`Delete bill of Rs ${s.total}? This cannot be undone.`)) return
    const { error } = await supabase.rpc('delete_sale', { p_id: s.id })
    if (error) return alert(error.message)
    setSales(list => list.filter(x => x.id !== s.id))
  }

  const rows = s => receiptRows(
    new Date(s.created_at),
    s.customers?.name,
    s.sale_items.map(i => ({ name: i.products?.name ?? 'Item', qty: i.qty, unit: i.products?.unit ?? 'piece', amount: amount(i) })),
    s.total,
    `SK-${String(s.id).slice(0, 6).toUpperCase()}`
  )

  async function reprintSale(s, existingKey) {
    const receiptNo = `SK-${String(s.id).slice(0, 6).toUpperCase()}`
    const key = existingKey || `sales-reprint-${s.id}-${Date.now()}`
    setReprintState({ status: 'printing', receiptNo, jobId: null, error: '', sale: s, idempotencyKey: key })
    try {
      const res = await printReceiptSilent(rows(s), {
        receiptNo,
        source: 'sales_reprint',
        idempotencyKey: key,
      })
      setReprintState({
        status: 'completed',
        receiptNo,
        jobId: res.job?.job_id || null,
        error: '',
        sale: s,
        idempotencyKey: key,
      })
    } catch (err) {
      setReprintState({
        status: 'failed',
        receiptNo,
        jobId: err.job?.job_id || null,
        error: err.message || 'Print failed',
        sale: s,
        idempotencyKey: key,
      })
    }
  }

  async function retryReprint() {
    if (!reprintState) return
    if (reprintState.jobId) {
      setReprintState(r => ({ ...r, status: 'printing', error: '' }))
      try {
        const job = await retryBridgeJob(reprintState.jobId)
        if (job.status === 'failed') throw new Error(job.error_message || 'Printer failed')
        setReprintState(r => ({ ...r, status: 'completed', error: '' }))
      } catch (err) {
        setReprintState(r => ({ ...r, status: 'failed', error: err.message || 'Retry failed' }))
      }
      return
    }
    await reprintSale(reprintState.sale, reprintState.idempotencyKey)
  }

  async function viewPdf(s) {
    const tab = window.open('', '_blank')
    try {
      const doc = await makePdf(rows(s))
      const url = URL.createObjectURL(doc.output('blob'))
      tab.location = url
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      tab?.close()
      alert('Could not open PDF: ' + e.message)
    }
  }

  return (
    <>
      <div className="noprint">
        <h1>Sales</h1>
        <div className="form">
          {['today', 'week', 'month'].map(r => (
            <button key={r} className={range === r ? 'primary' : ''} onClick={() => setRange(r)}>{r[0].toUpperCase() + r.slice(1)}</button>
          ))}
          <input type="date" value={day} onChange={e => { setDay(e.target.value); setRange('date') }} />
          <ExportMenu
            onCsv={() => exportCsv('sales', sales.map(s => ({
              date: new Date(s.created_at).toLocaleString('en-GB'),
              customer: s.customers?.name ?? 'Walk-in',
              mobile: s.customers?.phone,
              items: s.sale_items.map(i => `${i.products?.name ?? 'Item'} x ${i.qty}`).join('; '),
              total: s.total
            })))}
            onPdf={() => exportTablePdf(
              'SHAKORIA DAWAKHANA POS — Sales',
              `${range.toUpperCase()} · ${sales.length} bills · Total Rs ${total.toLocaleString()}`,
              [
                { label: 'Date & Time', width: 0.24 },
                { label: 'Customer', width: 0.20 },
                { label: 'Items', width: 0.42 },
                { label: 'Total', width: 0.14 }
              ],
              sales.map(s => [
                new Date(s.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }),
                s.customers?.name ?? 'Walk-in',
                s.sale_items.map(i => `${i.products?.name ?? 'Item'} x ${i.qty}`).join(', '),
                `Rs ${s.total}`
              ]),
              `sales-${new Date().toLocaleDateString('en-CA')}.pdf`
            )}
          />
          <span className="total">Rs {total.toLocaleString()} from {sales.length} bills</span>
        </div>
        {reprintState && (
          <div className="panel" style={{ marginBottom: 12, padding: '10px 14px' }}>
            {reprintState.status === 'printing' && <span>Printing {reprintState.receiptNo} silently...</span>}
            {reprintState.status === 'completed' && <span>Printed {reprintState.receiptNo} successfully.</span>}
            {reprintState.status === 'failed' && (
              <span>
                Print failed for {reprintState.receiptNo}: {reprintState.error}{' '}
                <button type="button" onClick={retryReprint}>Retry Print</button>
              </span>
            )}
          </div>
        )}
        <div className="table">
          <table>
            <thead><tr><th>Time</th><th>Customer</th><th>Items</th><th>Total</th><th></th></tr></thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id}>
                  <td>{new Date(s.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td>{s.customers?.name ?? 'Walk-in'}</td>
                  <td>{s.sale_items.map(i => `${i.products?.name ?? 'Item'} × ${i.qty}`).join(', ')}</td>
                  <td>Rs {s.total}</td>
                  <td>
                    <button onClick={() => reprintSale(s)}>Print</button>{' '}
                    <button onClick={() => viewPdf(s)}>View PDF</button>{' '}
                    {admin && <button onClick={() => remove(s)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}