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

const empty = { name: '', name_ur: '', unit: 'piece', price: '', stock: '' }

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
  async function save(e) {
    e.preventDefault()
    const row = {
      name: form.name, name_ur: form.name_ur, unit: form.unit,
      price: Number(form.price), stock: Number(form.stock)
    }
    try {
      if (photo) row.image_url = await uploadPhoto(photo)
    } catch (err) {
      return alert('Picture not uploaded: ' + err.message)
    }
    const table = supabase.from('products')
    const { error } = editId ? await table.update(row).eq('id', editId) : await table.insert(row)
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
    setForm({ name: p.name, name_ur: p.name_ur ?? '', unit: p.unit, price: p.price, stock: p.stock })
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
          <input required type="number" min="0" step="0.01" placeholder="Price (Rs)" value={form.price} onChange={set('price')} />
          <input required type="number" step="0.001" placeholder="Stock" value={form.stock} onChange={set('stock')} />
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