import { useEffect, useState } from 'react'
import { supabase } from './App'
import { sendPdf } from './pdf'
import Export from './Export'

export default function Report() {
  const [sales, setSales] = useState([])
  const [products, setProducts] = useState([])
  const [phone, setPhone] = useState(localStorage.getItem('ownerPhone') || '')

  async function load() {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const [s, p] = await Promise.all([
      supabase.from('sales').select('total,sale_items(qty,products(name,unit))').gte('created_at', start.toISOString()),
      supabase.from('products').select('*').eq('active', true).order('name')
    ])
    if (s.error || p.error) return alert((s.error || p.error).message)
    setSales(s.data)
    setProducts(p.data)
  }
  useEffect(() => { load() }, [])

  const total = sales.reduce((sum, s) => sum + Number(s.total), 0)
  const sold = {}
  for (const s of sales) for (const i of s.sale_items) {
    const key = `${i.products.name} (${i.products.unit})`
    sold[key] = (sold[key] || 0) + Number(i.qty)
  }
  const top = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const low = products.filter(p => Number(p.stock) <= Number(p.low_stock))

  async function addStock(p) {
    const qty = Number(window.prompt(`How much new stock of ${p.name} (${p.unit})?`))
    if (!(qty > 0)) return
    const { error } = await supabase.rpc('add_stock', { p_id: p.id, p_qty: qty })
    if (error) alert(error.message)
    else load()
  }

  const rows = [
    new Date().toLocaleDateString('en-GB'),
    ['Sales', `Rs ${total} (${sales.length} bills)`],
    'Top items', ...top.map(([name, qty]) => [name, Math.round(qty * 1000) / 1000]),
    'Low stock', ...low.map(p => [p.name, `${Number(p.stock)} ${p.unit}`])
  ]
  const number = phone.replace(/\D/g, '').replace(/^0/, '92')

  return (
    <>
      <h1>Today's report</h1>
      <p className="total">Rs {total.toLocaleString()} from {sales.length} bills</p>
      <div className="form">
        <input inputMode="tel" placeholder="Owner's mobile" value={phone}
          onChange={e => { setPhone(e.target.value); localStorage.setItem('ownerPhone', e.target.value) }} />
        {/^923\d{9}$/.test(number) && (
          <button className="primary" onClick={() => sendPdf(number, 'Aaj ki report', rows)}>Send PDF report on WhatsApp</button>
        )}
      </div>
      <Export />
      <h2>Top items</h2>
      {top.map(([name, qty]) => <p key={name}>{name}: {Math.round(qty * 1000) / 1000}</p>)}
      <h2>Stock</h2>
      <div className="table">
        <table>
          <tbody>
            {[...low, ...products.filter(p => !low.includes(p))].map(p => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td className={low.includes(p) ? 'low' : ''}>{Number(p.stock)} {p.unit}{low.includes(p) && ' (low)'}</td>
                <td><button onClick={() => addStock(p)}>Add stock</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}