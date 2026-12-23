import { useState } from 'react'
import { supabase } from './App'
import { makePdf } from './pdf'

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
      items: s.sale_items.map(i => `${i.products.name} x ${i.qty}`).join('; '),
      total: Number(s.total)
    }))
  }

  async function pdf() {
    const list = await load()
    if (!list) return
    const sum = list.reduce((a, r) => a + r.total, 0)
    const doc = await makePdf([
      `Sales from ${from} to ${to}`,
      ...list.map(r => [`${r.date}, ${r.customer}: ${r.items}`, `Rs ${r.total}`]),
      ['Total', `Rs ${sum}`]
    ], 210)
    doc.save(`report-${from}-to-${to}.pdf`)
  }

  async function csv() {
    const list = await load()
    if (!list) return
    const cell = v => `"${String(v).replace(/^([=+@])/, "'$1").replaceAll('"', '""')}"`
    const text = [['Date', 'Customer', 'Items', 'Total'], ...list.map(Object.values)]
      .map(row => row.map(cell).join(',')).join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }))
    link.download = `report-${from}-to-${to}.csv`
    link.click()
  }

  return (
    <div className="form">
      <label>From <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>To <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
      <button onClick={pdf}>Export PDF</button>
      <button onClick={csv}>Export CSV</button>
    </div>
  )
}