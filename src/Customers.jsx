import { useEffect, useState } from 'react'
import { supabase } from './App'
import { exportCsv } from './csv'
import { exportTablePdf, sendPdf } from './pdf'
import ExportMenu from './ExportMenu'
import HoldDeleteButton from './HoldDeleteButton'

const types = ['all', 'new', 'regular', 'monthly', 'occasional']
const MONTH_MS = 30 * 24 * 60 * 60 * 1000

const isMonthAgo = lastVisit => {
  if (!lastVisit) return false
  const t = new Date(lastVisit).getTime()
  return Number.isFinite(t) && Date.now() - t >= MONTH_MS
}

export default function Customers({ admin }) {
  const [list, setList] = useState([])
  const [type, setType] = useState('all')
  const [search, setSearch] = useState('')
  const [info, setInfo] = useState(null)
  const [infoLoading, setInfoLoading] = useState(false)

  useEffect(() => {
    supabase.from('customer_types').select('*').order('name')
      .then(({ data, error }) => error ? alert(error.message) : setList(data))
  }, [])

  async function remove(c) {
    const { error } = await supabase.from('customers').delete().eq('id', c.id)
    if (error) alert(error.message)
    else setList(all => all.filter(x => x.id !== c.id))
  }

  const [form, setForm] = useState(null)

  async function save(e) {
    e.preventDefault()
    const phone = form.phone.replace(/\D/g, '').replace(/^0/, '92')
    if (!/^923\d{9}$/.test(phone)) return alert('Check mobile number')
    const changes = { name: form.name.trim(), phone }
    const { error } = await supabase.from('customers').update(changes).eq('id', form.id)
    if (error) return alert(error.code === '23505' ? 'Another customer has this number' : error.message)
    setList(all => all.map(c => c.id === form.id ? { ...c, ...changes } : c))
    setForm(null)
  }

  async function viewInfo(c) {
    setInfo({ customer: c, sales: [], totalSpent: 0 })
    setInfoLoading(true)
    const { data, error } = await supabase
      .from('sales')
      .select('id,total,created_at,sale_items(qty,price,products(name,unit))')
      .eq('customer_id', c.id)
      .order('created_at', { ascending: false })
    setInfoLoading(false)
    if (error) return alert(error.message)
    const sales = data || []
    const totalSpent = sales.reduce((sum, s) => sum + Number(s.total), 0)
    setInfo({ customer: c, sales, totalSpent })
  }

  const q = search.trim().toLowerCase()
  const qDigits = q.replace(/\D/g, '')
  const qIntl = qDigits.startsWith('0') ? `92${qDigits.slice(1)}` : qDigits

  const shown = list.filter(c => {
    if (type !== 'all' && c.type !== type) return false
    if (!q) return true
    const textMatch = `${c.name} ${c.phone}`.toLowerCase().includes(q)
    const phoneMatch = qDigits && (c.phone.includes(qDigits) || (qIntl && c.phone.includes(qIntl)))
    return textMatch || phoneMatch
  })

  const reminder = c => {
    const text = `Assalam o Alaikum${c.name === 'Customer' ? '' : ` ${c.name}`}, Shakoria Dawa Khana se. Agar aap ko dobara kisi cheez ki zaroorat ho to humein message karein. Shukriya!`
    sendPdf(c.phone, text, [text])
  }

  return (
    <>
      <h1>Customers</h1>
      {form && (
        <form onSubmit={save} className="form">
          <input required placeholder="Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <input required inputMode="tel" placeholder="Mobile" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <button className="primary">Save changes</button>
          <button type="button" onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}
      <div className="form">
        <ExportMenu
          onCsv={() => exportCsv('customers', shown.map(c => ({ name: c.name, mobile: c.phone, type: c.type, last_visit: c.last_visit?.slice(0, 10) })))}
          onPdf={() => exportTablePdf(
            'SHAKORIA DAWAKHANA POS — Customers',
            `${shown.length} customers (${type})`,
            [
              { label: 'Name', width: 0.34 },
              { label: 'Mobile', width: 0.28 },
              { label: 'Type', width: 0.18 },
              { label: 'Last Visit', width: 0.20 }
            ],
            shown.map(c => [
              c.name,
              c.phone,
              c.type,
              c.last_visit ? new Date(c.last_visit).toLocaleDateString('en-GB') : '-'
            ]),
            `customers-${new Date().toLocaleDateString('en-CA')}.pdf`
          )}
        />
        <input placeholder="Search name or 0300..." value={search} onChange={e => setSearch(e.target.value)} />
        {types.map(t => (
          <button key={t} className={type === t ? 'primary' : ''} onClick={() => setType(t)}>
            {t} ({t === 'all' ? list.length : list.filter(c => c.type === t).length})
          </button>
        ))}
      </div>
      <div className="table">
        <table>
          <thead><tr><th>Name</th><th>Mobile</th><th>Type</th><th>Last visit</th><th></th></tr></thead>
          <tbody>
            {shown.map(c => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.phone}</td>
                <td>{c.type}</td>
                <td>{c.last_visit ? new Date(c.last_visit).toLocaleDateString('en-GB') : '-'}</td>
                <td>
                  <button onClick={() => viewInfo(c)}>View info</button>{' '}
                  {isMonthAgo(c.last_visit) && <><button onClick={() => reminder(c)}>Send reminder</button>{' '}</>}
                  <button onClick={() => { setForm({ id: c.id, name: c.name, phone: c.phone }); window.scrollTo(0, 0) }}>Edit</button>{' '}
                  {admin && <HoldDeleteButton onDelete={() => remove(c)} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {info && (
        <div className="modal-backdrop" onClick={() => setInfo(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="panel-head">
              <h2>{info.customer.name}</h2>
              <button type="button" onClick={() => setInfo(null)}>✕</button>
            </div>
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              <div className="kpi-card">
                <span className="kpi-label">Mobile</span>
                <strong className="kpi-value kpi-sm">{info.customer.phone}</strong>
                <span className="kpi-sub">Type: {info.customer.type}</span>
              </div>
              <div className="kpi-card accent-gold">
                <span className="kpi-label">Total Purchases</span>
                <strong className="kpi-value kpi-sm">{info.sales.length} bills</strong>
                <span className="kpi-sub">Last: {info.customer.last_visit ? new Date(info.customer.last_visit).toLocaleDateString('en-GB') : '-'}</span>
              </div>
              <div className="kpi-card accent-leaf">
                <span className="kpi-label">Total Spent</span>
                <strong className="kpi-value kpi-sm">Rs {info.totalSpent.toLocaleString()}</strong>
                <span className="kpi-sub">Lifetime value</span>
              </div>
            </div>
            {infoLoading ? (
              <p className="muted">Loading purchase history...</p>
            ) : !info.sales.length ? (
              <p className="muted">No purchases recorded yet.</p>
            ) : (
              <div className="table" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table>
                  <thead><tr><th>Date</th><th>Receipt</th><th>Items</th><th>Total</th></tr></thead>
                  <tbody>
                    {info.sales.map(s => (
                      <tr key={s.id}>
                        <td>{new Date(s.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                        <td><code>SK-{String(s.id).slice(0, 6).toUpperCase()}</code></td>
                        <td>{(s.sale_items || []).map(i => `${i.products?.name ?? 'Item'} × ${i.qty}`).join(', ')}</td>
                        <td><strong>Rs {Number(s.total).toLocaleString()}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
