import { useState } from 'react'
import { supabase } from './App'
import { exportCsv } from './csv'
import { exportTablePdf } from './pdf'
import ExportMenu from './ExportMenu'

const today = () => new Date().toLocaleDateString('en-CA')

export default function Export() {
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)

  async function load() {
    const end = new Date(to + 'T00:00:00')
    end.setDate(end.getDate() + 1)
    const { data, error } = await supabase.from('sales')
      .select('created_at,total,customers(name),sale_items(qty,products(name))')
      .gte('created_at', new Date(from + 'T00:00:00').toISOString())
      .lt('created_at', end.toISOString())
      .order('created_at').limit(1000)
    if (error) return alert(error.message)
    if (data.length === 1000) alert('Only the first 1000 bills are included. Choose fewer days.')
    return data.map(s => ({
      date: new Date(s.created_at).toLocaleString('en-GB'),
      customer: s.customers?.name ?? 'Walk-in',
      items: s.sale_items.map(i => `${i.products?.name ?? 'Item'} x ${i.qty}`).join('; '),
      total: Number(s.total)
    }))
  }

  async function pdf() {
    const list = await load()
    if (!list) return
    const sum = list.reduce((a, r) => a + r.total, 0)
    exportTablePdf(
      'SHAKORIA DAWAKHANA POS — Sales Report',
      `From ${from} to ${to} · ${list.length} bills · Total Rs ${sum.toLocaleString()}`,
      [
        { label: 'Date', width: 0.24 },
        { label: 'Customer', width: 0.20 },
        { label: 'Items', width: 0.42 },
        { label: 'Total', width: 0.14 }
      ],
      [
        ...list.map(r => [r.date, r.customer, r.items, `Rs ${r.total}`]),
        ['', '', 'Grand Total', `Rs ${sum.toLocaleString()}`]
      ],
      `report-${from}-to-${to}.pdf`
    )
  }

  async function csv() {
    const list = await load()
    if (!list) return
    exportCsv(`report-${from}-to-${to}`, list)
  }

  return (
    <>
      <div className="form" style={{ marginBottom: 10 }}>
        <label>From <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
      </div>
      <ExportMenu onCsv={csv} onPdf={pdf} />
    </>
  )
}
