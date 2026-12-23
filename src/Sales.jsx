import { useEffect, useState } from 'react'
import { supabase } from './App'
import { sendPdf, receiptRows, printReceipt } from './pdf'

const today = () => new Date().toLocaleDateString('en-CA') // 2026-12-23
const amount = i => Math.round(i.qty * i.price * 100) / 100

export default function Sales({ admin }) {
  const [day, setDay] = useState(today)
  const [sales, setSales] = useState([])

  useEffect(() => {
    if (!day) return
    const start = new Date(day + 'T00:00:00')
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    supabase.from('sales')
      .select('id,total,created_at,customers(name,phone),sale_items(id,qty,price,products(name,unit))')
      .gte('created_at', start.toISOString())
      .lt('created_at', end.toISOString())
      .order('created_at', { ascending: false })
      .then(({ data, error }) => error ? alert(error.message) : setSales(data))
  }, [day])

  const total = sales.reduce((sum, s) => sum + Number(s.total), 0)

  async function remove(s) {
    if (!window.confirm(`Delete bill of Rs ${s.total}? This cannot be undone.`)) return
    const { error } = await supabase.rpc('delete_sale', { p_id: s.id })
    if (error) return alert(error.message)
    setSales(list => list.filter(x => x.id !== s.id))
  }

  const rows = s => receiptRows(
    new Date(s.created_at).toLocaleString('en-PK'),
    s.customers?.name,
    s.sale_items.map(i => ({ name: i.products.name, qty: i.qty, unit: i.products.unit, amount: amount(i) })),
    s.total
  )

  const whatsapp = s => sendPdf(s.customers.phone, 'Shakoria Dawa Khana: aap ki receipt', rows(s))

  return (
    <>
      <div className="noprint">
        <h1>Sales</h1>
        <div className="form">
          <input type="date" value={day} onChange={e => setDay(e.target.value)} />
          <span className="total">Rs {total.toLocaleString()} from {sales.length} bills</span>
        </div>
        <div className="table">
          <table>
            <thead><tr><th>Time</th><th>Customer</th><th>Items</th><th>Total</th><th></th></tr></thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id}>
                  <td>{new Date(s.created_at).toLocaleTimeString('en-PK', { timeStyle: 'short' })}</td>
                  <td>{s.customers?.name ?? 'Walk-in'}</td>
                  <td>{s.sale_items.map(i => `${i.products.name} × ${i.qty}`).join(', ')}</td>
                  <td>Rs {s.total}</td>
                  <td>
                    <button onClick={() => printReceipt(rows(s))}>Print</button>{' '}
                    {s.customers && <button onClick={() => whatsapp(s)}>Send PDF</button>}{' '}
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