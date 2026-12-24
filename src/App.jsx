import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import Billing from './Billing'
import Sales from './Sales'
import Report from './Report'
import Customers from './Customers'
import Dashboard from './Dashboard'
import './App.css'
import { exportCsv } from './csv'
import { exportTablePdf } from './pdf'
import { consumePairingParamsFromUrl } from './printBridge'
import { uploadPhoto } from './photo'
import ExportMenu from './ExportMenu'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

// Keeps staff logged in when the app is opened without internet
function savedSession() {
  try {
    const key = Object.keys(localStorage).find(k => k.endsWith('-auth-token'))
    return key ? JSON.parse(localStorage.getItem(key)) : null
  } catch {
    return null
  }
}

const blank = { size: '', price: '', stock: '' }
const empty = { name: '', name_ur: '', unit: 'piece', sizes: [blank] }

function ThemeToggle({ theme, toggle, floating }) {
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      className={`theme-toggle ${dark ? 'is-dark' : ''} ${floating ? 'floating' : ''}`}
      onClick={toggle}
      aria-label={`Switch to ${dark ? 'light' : 'dark'} theme`}
      title={`Switch to ${dark ? 'light' : 'dark'} theme`}
    >
      <span className="toggle-track">
        <span className="toggle-knob">{dark ? '🌙' : '☀️'}</span>
      </span>
      <span className="toggle-label">{dark ? 'Dark' : 'Light'}</span>
    </button>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [page, setPage] = useState('bill')
  const [menuOpen, setMenuOpen] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'))

  useEffect(() => {
    consumePairingParamsFromUrl().catch(err => console.warn('QR pairing skipped:', err?.message || err))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? savedSession()))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s ?? savedSession()))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return
    supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle()
      .then(({ data }) => {
        if (data) localStorage.setItem('shopSettings', JSON.stringify(data))
      })
  }, [session])

  if (!session) return <Login theme={theme} toggleTheme={toggleTheme} />
  const admin = session.user.app_metadata?.role === 'owner'
  const tab = (id, label) => (
    <button className={page === id ? 'on' : ''} onClick={() => { setPage(id); setMenuOpen(false) }}>{label}</button>
  )
  return (
    <div className="shell">
      <button
        type="button"
        className={`mobile-menu-btn ${menuOpen ? 'open' : ''}`}
        aria-label="Toggle menu"
        onClick={() => setMenuOpen(v => !v)}
      >
        <span /><span /><span />
      </button>
      {menuOpen && <div className="side-backdrop" onClick={() => setMenuOpen(false)} />}
      <nav className={`side ${menuOpen ? 'open' : ''}`}>
        <span className="handle">☰</span>
        <div className="profile">
          <span className="avatar">{session.user.email[0].toUpperCase()}</span>
          <div><strong>{session.user.email.split('@')[0]}</strong><small>{admin ? 'Admin' : 'Employee'}</small></div>
          <button className="out" title="Logout" aria-label="Logout" onClick={() => window.confirm('Logout?') && supabase.auth.signOut()}>⏻</button>
        </div>
        <ThemeToggle theme={theme} toggle={toggleTheme} />
        <h2>SHAKORIA DAWAKHANA POS</h2>
        {tab('bill', 'New bill')}
        {tab('sales', 'Sales')}
        {tab('customers', 'Customers')}
        {tab('products', 'Stock')}
        {admin && tab('report', 'Report')}
        {admin && tab('dashboard', 'Dashboard')}
      </nav>
      <main className="page">
        {page === 'bill' && <Billing />}
        {page === 'sales' && <Sales admin={admin} />}
        {page === 'report' && admin && <Report />}
        {page === 'dashboard' && admin && <Dashboard user={session.user} />}
        {page === 'customers' && <Customers admin={admin} />}
        {page === 'products' && <Products user={session.user} />}
      </main>
    </div>
  )
}

function Login({ theme, toggleTheme }) {
  const [email, setEmail] = useState(localStorage.getItem('email') || '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  async function login(e) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return alert(error.message)
    if (remember) localStorage.setItem('email', email)
    else localStorage.removeItem('email')
  }
  return (
    <div className="welcome">
      <ThemeToggle theme={theme} toggle={toggleTheme} floating />
      <form onSubmit={login} className="login">
        <img src="/icon.svg" alt="" width="72" height="72" />
        <h1>SHAKORIA DAWAKHANA POS</h1>
        <input name="email" type="email" autoComplete="username" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        <input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
        <label><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show password</label>
        <label><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember my email</label>
        <button className="primary">Login</button>
      </form>
    </div>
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
  useEffect(() => {
    const timer = setTimeout(() => { load() }, 0)
    return () => clearTimeout(timer)
  }, [])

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
      <h1>Stock</h1>
      <div className="form">
        <ExportMenu
          onCsv={() => exportCsv('stock', list.map(p => ({ product: p.name, size: p.size, price: p.price, unit: p.unit, stock: p.stock })))}
          onPdf={() => exportTablePdf(
            'SHAKORIA DAWAKHANA POS — Stock Report',
            `Generated on ${new Date().toLocaleDateString('en-GB')} · ${list.length} active products`,
            [
              { label: 'Product', width: 0.42 },
              { label: 'Size', width: 0.14 },
              { label: 'Price (Rs)', width: 0.16 },
              { label: 'Stock', width: 0.16 },
              { label: 'Status', width: 0.12 }
            ],
            list.map(p => [
              p.name,
              p.size || '-',
              `Rs ${p.price}`,
              `${Number(p.stock)} ${p.unit}`,
              Number(p.stock) <= Number(p.low_stock) ? 'LOW' : 'OK'
            ]),
            `stock-${new Date().toLocaleDateString('en-CA')}.pdf`
          )}
        />
      </div>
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