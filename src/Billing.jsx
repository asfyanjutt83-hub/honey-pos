import { useEffect, useState } from 'react'
import { supabase } from './App'
import { receiptRows, printReceipt, whatsappLink, getShop } from './pdf'
import { keep, offline, pending, send, sync } from './offline'

const cleanPhone = p => p.replace(/\D/g, '').replace(/^0/, '92')
const baseName = p => p.size ? p.name.replace(` (${p.size})`, '') : p.name
const lineTotal = i => Math.round(i.price * Number(i.qty) * 100) / 100

export default function Billing() {
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([])
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [orderType, setOrderType] = useState('walkin')
  const [discount, setDiscount] = useState('')
  const [saleId, setSaleId] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(null)
  const [picked, setPicked] = useState(null)
  const [waiting, setWaiting] = useState(() => pending().length)

  async function load() {
    const { data, error } = await supabase.from('products').select('*').eq('active', true).order('price')
    if (!error) {
      localStorage.setItem('products', JSON.stringify(data))
      setProducts(data)
    } else if (offline(error)) {
      setProducts(JSON.parse(localStorage.getItem('products') || '[]'))
    } else alert(error.message)
  }
  useEffect(() => {
    const count = () => setWaiting(pending().length)
    window.addEventListener('pending', count)
    load()
    sync()
    return () => window.removeEventListener('pending', count)
  }, [])

  const defaultDelivery = Number(getShop().delivery_fee ?? 250)
  const subtotal = Math.round(cart.reduce((sum, i) => sum + lineTotal(i), 0) * 100) / 100
  const deliveryFee = orderType === 'delivery' ? defaultDelivery : 0
  const discountAmt = Math.max(0, Math.min(subtotal + deliveryFee, Number(discount) || 0))
  const total = Math.max(0, Math.round((subtotal + deliveryFee - discountAmt) * 100) / 100)

  function change(next) {
    setCart(next)
    setSaleId(crypto.randomUUID())
    setDone(null)
  }
  const setQty = (id, qty) => change(cart.map(c => c.id === id ? { ...c, qty } : c))
  function step(i, dir) {
    const next = Math.round((Number(i.qty) + dir * (i.unit === 'kg' ? 0.25 : 1)) * 1000) / 1000
    if (next > 0) setQty(i.id, String(next))
  }
  function addItem(p) {
    const found = cart.find(i => i.id === p.id)
    if (found) step(found, 1)
    else change([...cart, { ...p, qty: '1' }])
  }

  async function printBill() {
    if (cart.some(i => !(Number(i.qty) > 0))) return alert('Check quantity')
    const number = cleanPhone(phone)
    if (!/^923\d{9}$/.test(number)) return alert('Enter a correct WhatsApp number, e.g. 03001234567')
    setSaving(true)
    try {
      const bill = { id: saleId, name: name.trim(), number, items: cart.map(i => ({ product_id: i.id, qty: Number(i.qty) })) }
      let amount = subtotal
      let saved = true
      try {
        amount = await send(bill)
      } catch (e) {
        if (!offline(e)) throw e
        keep(bill)
        saved = false
      }
      const finalTotal = Math.max(0, Math.round((amount + deliveryFee - discountAmt) * 100) / 100)
      const lines = cart.map(i => ({ id: i.id, name: i.name, qty: i.qty, unit: i.unit, amount: lineTotal(i) }))
      const rows = receiptRows(
        new Date(),
        name.trim(),
        lines,
        finalTotal,
        `SK-${bill.id.slice(0, 6).toUpperCase()}`,
        { discount: discountAmt, delivery: deliveryFee }
      )
      setDone({ total: finalTotal, rows, offline: !saved })
      setCart([])
      setPicked(null)
      setPhone('')
      setName('')
      setDiscount('')
      setOrderType('walkin')
      setSaleId(crypto.randomUUID())
      load()
      printReceipt(rows)
      if (saved) {
        const url = await whatsappLink(number, '*Shakoria Dawa Khana*', rows)
        setDone({ total: finalTotal, rows, url })
        window.open(url, 'whatsapp')
      }
    } catch (e) {
      alert('Problem: ' + e.message)
    } finally {
      setSaving(false)
    }
  }

  const groups = {}
  for (const p of products) (groups[baseName(p)] ??= []).push(p)
  const shown = Object.entries(groups).filter(([name, sizes]) =>
    `${name} ${sizes[0].name_ur ?? ''}`.toLowerCase().includes(search.toLowerCase()))

  function tap(name, sizes) {
    setDone(null)
    setPicked(sizes.length > 1 ? name : null)
    if (sizes.length === 1) addItem(sizes[0])
  }

  return (
    <div className="billing">
      <section>
        <h1>New bill</h1>
        <input className="search" placeholder="Search product" value={search} onChange={e => setSearch(e.target.value)} />
        {!products.length && <p>No products yet. Add them on the Stock page.</p>}
        <div className="grid">
          {shown.map(([name, sizes]) => (
            <button key={name} className={picked === name || cart.some(i => sizes.some(p => p.id === i.id)) ? 'item in' : 'item'} onClick={() => tap(name, sizes)}>
              {sizes[0].image_url && <img className="photo" src={sizes[0].image_url} crossOrigin="anonymous" alt="" />}
              <span className="ur">{sizes[0].name_ur}</span>
              <span>{name}</span>
              <span>{sizes.length > 1 ? `From Rs ${sizes[0].price}` : `Rs ${sizes[0].price}`}</span>
            </button>
          ))}
        </div>
      </section>

      <aside className="bill">
        <h2>Bill</h2>
        {groups[picked] && (
          <div className="line">
            <strong>Choose size: {picked}</strong>
            <div className="sizes">
              {groups[picked].map(p => (
                <button key={p.id} className={cart.some(i => i.id === p.id) ? 'primary' : ''} onClick={() => addItem(p)}>
                  {p.size || p.unit} · Rs {p.price}
                </button>
              ))}
            </div>
          </div>
        )}
        {!cart.length && !done && !picked && <p>Tap a product to add it.</p>}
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
                <button onClick={() => step(i, 1)}>+</button>
              </span>
              <strong>Rs {lineTotal(i)}</strong>
            </div>
          </div>
        ))}
        <div className="order-type">
          <button type="button" className={orderType === 'walkin' ? 'primary' : ''} onClick={() => setOrderType('walkin')}>Walk-in</button>
          <button type="button" className={orderType === 'delivery' ? 'primary' : ''} onClick={() => setOrderType('delivery')}>Delivery (+Rs {defaultDelivery})</button>
        </div>
        <input type="number" min="0" step="1" placeholder="Discount (Rs, optional)" value={discount} onChange={e => setDiscount(e.target.value)} />
        {(deliveryFee > 0 || discountAmt > 0) && (
          <div className="line" style={{ fontSize: 15 }}>
            <div className="row"><span>Subtotal</span><span>Rs {subtotal.toLocaleString()}</span></div>
            {deliveryFee > 0 && <div className="row"><span>Delivery Charges</span><span>Rs {deliveryFee}</span></div>}
            {discountAmt > 0 && <div className="row"><span>Discount</span><span>− Rs {discountAmt.toLocaleString()}</span></div>}
          </div>
        )}
        <div className="row total"><span>Total</span><span>Rs {total.toLocaleString()}</span></div>
        <input placeholder="Customer name (optional)" value={name} onChange={e => setName(e.target.value)} />
        <input inputMode="tel" required placeholder="WhatsApp number (required)" value={phone} onChange={e => setPhone(e.target.value)} />
        <button className="primary" disabled={!cart.length || saving || !/^923\d{9}$/.test(cleanPhone(phone))} onClick={printBill}>
          {saving ? 'Please wait...' : 'Print receipt'}
        </button>
        {done && <strong>Bill saved: Rs {done.total}</strong>}
        {done && <button onClick={() => printReceipt(done.rows)}>Print again</button>}
        {done?.url && <a className="wa" href={done.url} target="_blank" rel="noreferrer">Open WhatsApp</a>}
        {done?.offline && <p>No internet. Saved on this device, it will upload later.</p>}
        {waiting > 0 && <p className="low">{waiting} bill(s) waiting to upload</p>}
      </aside>
    </div>
  )
}