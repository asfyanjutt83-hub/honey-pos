import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import Billing from './Billing'
import Sales from './Sales'
import Report from './Report'
import Customers from './Customers'
import './App.css'
import { uploadPhoto } from './photo'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

// Keeps staff logged in when the app is opened without internet
function savedSession() {
  const key = Object.keys(localStorage).find(k => k.endsWith('-auth-token'))
  return key ? JSON.parse(localStorage.getItem(key)) : null
}

const blank = { size: '', price: '', stock: '' }
const empty = { name: '', name_ur: '', unit: 'piece', sizes: [blank] }

export default function App() {
  const [session, setSession] = useState(null)
  const [page, setPage] = useState('bill')
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? savedSession()))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s ?? savedSession()))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!session) return <Login />
  const admin = session.user.app_metadata?.role === 'owner'
  const tab = (id, label) => (
    <button className={page === id ? 'on' : ''} onClick={() => setPage(id)}>{label}</button>
  )
  return (
    <div className="shell">
      <nav className="side">
        <h2>Shakoria Dawa Khana</h2>
        {tab('bill', 'New bill')}
        {tab('sales', 'Sales')}
        {tab('customers', 'Customers')}
        {tab('products', 'Products')}
        {admin && tab('report', 'Report')}
        <button className="out" onClick={() => supabase.auth.signOut()}>Logout</button>
      </nav>
      <main className="page">
        {page === 'bill' && <Billing />}
        {page === 'sales' && <Sales admin={admin} />}
        {page === 'report' && admin && <Report />}
        {page === 'customers' && <Customers admin={admin} />}
        {page === 'products' && <Products user={session.user} />}
      </main>
    </div>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  async function login(e) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) alert(error.message)
  }
  return (
    <form onSubmit={login} className="login">
      <h1>Shakoria Dawa Khana</h1>
      <input type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
      <input type="password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
      <button className="primary">Login</button>
    </form>
  )
}

function Products({ user }) {
  const owner = user.app_metadata?.role === 'owner'
  const [list, setList] = useState([])
  const [form, setForm] = useState(empty)
  const [editId, setEditId] = useState(null)
  const [photo, setPhoto] = useState(null)
  const set = key => e => setForm({ ...form, [key]: e.target.value })

  async function load() {
    const { data, error } = await supabase.from('products').select('*').eq('active', true).order('name')
    if (error) alert(error.message)
    else setList(data)
  }
  useEffect(() => { load() }, [])

  function reset() {
    setForm(empty)
    setEditId(null)
    setPhoto(null)
  }
  const setSize = (n, key, value) => setForm({ ...form, sizes: form.sizes.map((s, i) => i === n ? { ...s, [key]: value } : s) })
  async function save(e) {
    e.preventDefault()
    const name = form.name.trim()
    let image_url
    try {
      image_url = photo ? await uploadPhoto(photo) : list.find(p => p.name.split(' (')[0] === name)?.image_url
    } catch (err) {
      return alert('Picture not uploaded: ' + err.message)
    }
    const rows = form.sizes.map(s => {
      const size = s.size.trim()
      return {
        name: size ? `${name} (${size})` : name, size: size || null,
        name_ur: form.name_ur, unit: form.unit, price: Number(s.price), stock: Number(s.stock),
        ...(image_url && { image_url })
      }
    })
    const table = supabase.from('products')
    const { error } = editId ? await table.update(rows[0]).eq('id', editId) : await table.insert(rows)
    if (error) return alert(error.message)
    reset()
    load()
  }
  async function remove(p) {
    if (!window.confirm(`Remove ${p.name}?`)) return
    const { error } = await supabase.from('products').update({ active: false }).eq('id', p.id)
    if (error) alert(error.message)
    else load()
  }
  function edit(p) {
    setEditId(p.id)
    setForm({
      name: p.size ? p.name.replace(` (${p.size})`, '') : p.name, name_ur: p.name_ur ?? '', unit: p.unit,
      sizes: [{ size: p.size ?? '', price: p.price, stock: p.stock }]
    })
    window.scrollTo(0, 0)
  }

  return (
    <>
      <h1>Products</h1>
        <form onSubmit={save} className="form">
          <input required placeholder="Name" value={form.name} onChange={set('name')} />
          <input className="ur" dir="rtl" placeholder="اردو نام" value={form.name_ur} onChange={set('name_ur')} />
          <select value={form.unit} onChange={set('unit')}>
            <option value="piece">Piece</option>
            <option value="kg">Kg</option>
          </select>
          {form.sizes.map((s, n) => (
            <div key={n} className="form size">
              <input placeholder="Size, e.g. 250g" value={s.size} required={form.sizes.length > 1} onChange={e => setSize(n, 'size', e.target.value)} />
              <input required type="number" min="0" step="0.01" placeholder="Price (Rs)" value={s.price} onChange={e => setSize(n, 'price', e.target.value)} />
              <input required type="number" step="0.001" placeholder="Stock" value={s.stock} onChange={e => setSize(n, 'stock', e.target.value)} />
              {form.sizes.length > 1 && <button type="button" onClick={() => setForm({ ...form, sizes: form.sizes.filter((_, i) => i !== n) })}>✕</button>}
            </div>
          ))}
          {!editId && <button type="button" onClick={() => setForm({ ...form, sizes: [...form.sizes, blank] })}>+ Add size</button>}
          <label>Picture <input key={photo ? 'on' : 'off'} type="file" accept="image/*" onChange={e => setPhoto(e.target.files[0] ?? null)} /></label>
          <button className="primary">{editId ? 'Save changes' : 'Add product'}</button>
          {editId && <button type="button" onClick={reset}>Cancel</button>}
        </form>
      <div className="table">
        <table>
          <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th></th></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id}>
                <td>{p.image_url && <img className="thumb" src={p.image_url} crossOrigin="anonymous" alt="" />} {p.name} <span className="ur">{p.name_ur}</span></td>
                <td>Rs {p.price} / {p.unit}</td>
                <td className={Number(p.stock) <= Number(p.low_stock) ? 'low' : ''}>
                  {Number(p.stock)}{Number(p.stock) <= Number(p.low_stock) && ' (low)'}
                </td>
                <td>
                  <button onClick={() => edit(p)}>Edit</button>{' '}
                  {owner && <button onClick={() => remove(p)}>Remove</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}