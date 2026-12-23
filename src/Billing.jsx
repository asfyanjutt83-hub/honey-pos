import { useEffect, useState } from 'react'
import { supabase } from './App'
import { sendPdf, receiptRows } from './pdf'
import { keep, offline, pending, send, sync } from './offline'

// 0300-1234567 -> 923001234567
function cleanPhone(p) {
  const d = p.replace(/\D/g, '')
  return d.startsWith('0') ? '92' + d.slice(1) : d
}

export default function Billing() {
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [saleId, setSaleId] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(null)

  async function load() {
    const { data, error } = await supabase.from('products').select('*').eq('active', true).order('name')
    if (!error) {
      localStorage.setItem('products', JSON.stringify(data))
      setProducts(data)
    } else if (offline(error)) {
      setProducts(JSON.parse(localStorage.getItem('products') || '[]'))
    } else alert(error.message)
  }
  const [waiting, setWaiting] = useState(() => pending().length)
  useEffect(() => {
    const count = () => setWaiting(pending().length)
    window.addEventListener('pending', count)
    load()
    sync()
    return () => window.removeEventListener('pending', count)
  }, [])

  const lineTotal = i => Math.round(i.price * Number(i.qty) * 100) / 100
  const total = cart.reduce((sum, i) => sum + lineTotal(i), 0)

  function change(next) {
    setCart(next)
    setSaleId(crypto.randomUUID())
    setDone(null)
  }
  function addItem(p) {
    if (!cart.some(i => i.id === p.id)) change([...cart, { ...p, qty: '1' }])
  }
  const setQty = (id, qty) => change(cart.map(c => c.id === id ? { ...c, qty } : c))
  function step(i, dir) {
    const size = i.unit === 'kg' ? 0.25 : 1
    const next = Math.round((Number(i.qty) + dir * size) * 1000) / 1000
    if (next > 0) setQty(i.id, String(next))
  }

  async function save() {
    if (cart.some(i => !(Number(i.qty) > 0))) return alert('Check quantity')
    const number = cleanPhone(phone)
    if (number && !/^923\d{9}$/.test(number)) return alert('Check mobile number')
    setSaving(true)
    try {
      const bill = { id: saleId, name, number, items: cart.map(i => ({ product_id: i.id, qty: Number(i.qty) })) }
      let data
      let saved = true
      try {
        data = await send(bill)
      } catch (e) {
        if (!offline(e)) throw e
        keep(bill)
        data = Math.round(total * 100) / 100
        saved = false
      }
      setDone({
        total: data,
        offline: !saved,
        date: new Date().toLocaleString('en-PK'),
        customer: name,
        lines: cart.map(i => ({ id: i.id, name: i.name, qty: i.qty, unit: i.unit, amount: lineTotal(i) })),
        number })
      setCart([])
      setName('')
      setPhone('')
      setSaleId(crypto.randomUUID())
      load()
    } catch (e) {
      alert('Not saved: ' + e.message)
    } finally {
      setSaving(false)
    }
  }

  const shown = products.filter(p => `${p.name} ${p.name_ur ?? ''}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="billing">
      <section>
        <h1>New bill</h1>
        <input className="search" placeholder="Search product" value={search} onChange={e => setSearch(e.target.value)} />
        {!products.length && <p>No products yet. Add them on the Products page.</p>}
        <div className="grid">
          {shown.map(p => (
            <button key={p.id} className={cart.some(i => i.id === p.id) ? 'item in' : 'item'} onClick={() => addItem(p)}>
              {p.image_url && <img className="photo" src={p.image_url} crossOrigin="anonymous" alt="" />}
              <span className="ur">{p.name_ur}</span>
              <span>{p.name}</span>
              <span>Rs {p.price} / {p.unit}</span>
            </button>
          ))}
        </div>
      </section>

      <aside className="bill">
        <h2>Bill</h2>
        {!cart.length && !done && <p>Tap a product to add it.</p>}
        {cart.map(i => (
          <div key={i.id} className="line">
            <div className="row">
              <strong>{i.name}</strong>
              <button aria-label={`Remove ${i.name}`} onClick={() => change(cart.filter(c => c.id !== i.id))}>✕</button>
            </div>
            <div className="row">
              <span className="qty">
                <button onClick={() => step(i, -1)}>−</button>{' '}
                <input type="number" min="0" step="any" value={i.qty} onChange={e => setQty(i.id, e.target.value)} />{' '}
                <button onClick={() => step(i, 1)}>+</button> {i.unit}
              </span>
              <strong>Rs {lineTotal(i)}</strong>
            </div>
          </div>
        ))}
        <div className="row total"><span>Total</span><span>Rs {total.toLocaleString()}</span></div>
        <input placeholder="Customer name" value={name} onChange={e => setName(e.target.value)} />
        <input inputMode="tel" placeholder="Mobile, e.g. 03001234567" value={phone} onChange={e => setPhone(e.target.value)} />
        <button className="primary" disabled={!cart.length || saving} onClick={save}>
          {saving ? 'Saving...' : 'Save bill'}
        </button>
        {done && <strong>Bill saved: Rs {done.total}</strong>}
        {done?.offline && <p>No internet. Saved on this device, it will upload later.</p>}
        {waiting > 0 && <p className="low">{waiting} bill(s) waiting to upload</p>}
        {done && <button onClick={() => window.print()}>Print receipt</button>}
        {done && (
          <div className="receipt">
            <h3>Shakoria Dawa Khana</h3>
            <p>{done.date}<br />{done.customer}</p>
            {done.lines.map(l => (
              <div key={l.id} className="row">
                <span>{l.name} ({l.qty} {l.unit})</span><span>{l.amount}</span>
              </div>
            ))}
            <div className="row"><strong>Total</strong><strong>Rs {done.total}</strong></div>
            <p>Shukriya!</p>
          </div>
        )}
        {done?.number && !done.offline && (
          <button className="primary" onClick={() => sendPdf(done.number, 'Shakoria Dawa Khana: aap ki receipt', receiptRows(done.date, done.customer, done.lines, done.total))}>Send PDF on WhatsApp</button>
        )}
      </aside>
    </div>
  )
}