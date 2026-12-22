import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { supabase } from './App'

const today = () => new Date().toLocaleDateString('en-CA') // 2026-12-23
const amount = i => Math.round(i.qty * i.price * 100) / 100

export default function Sales() {
  const [day, setDay] = useState(today)
  const [sales, setSales] = useState([])
  const [bill, setBill] = useState(null)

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

  function print(s) {
    flushSync(() => setBill(s))
    window.print()
  }

  function whatsapp(s) {
    const text = [
      '*Shakoria Dawa Khana*',
      ...s.sale_items.map(i => `${i.products.name}: ${i.qty} ${i.products.unit} = Rs ${amount(i)}`),
      `*Total: Rs ${s.total}*`,
      'Shukriya!'
    ].join('\n')
    return `https://wa.me/${s.customers.phone}?text=${encodeURIComponent(text)}`
  }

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
                    <button onClick={() => print(s)}>Print</button>{' '}
                    {s.customers && <a href={whatsapp(s)} target="_blank" rel="noreferrer">WhatsApp</a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {bill && (
        <div className="receipt">
          <h3>Shakoria Dawa Khana</h3>
          <p>{new Date(bill.created_at).toLocaleString('en-PK')}<br />{bill.customers?.name}</p>
          {bill.sale_items.map(i => (
            <div key={i.id} className="row">
              <span>{i.products.name} ({i.qty} {i.products.unit})</span><span>{amount(i)}</span>
            </div>
          ))}
          <div className="row"><strong>Total</strong><strong>Rs {bill.total}</strong></div>
          <p>Shukriya!</p>
        </div>
      )}
    </>
  )
}