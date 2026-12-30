import { useEffect, useRef, useState } from 'react'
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
import HoldDeleteButton from './HoldDeleteButton'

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
  const [session, setSession] = useState(() => savedSession())
  const [authReady, setAuthReady] = useState(() => Boolean(savedSession()))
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
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? savedSession())
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s ?? savedSession())
      setAuthReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return
    supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle()
      .then(({ data }) => {
        if (data) localStorage.setItem('shopSettings', JSON.stringify(data))
      })
  }, [session])

  if (!authReady) return <div className="welcome" />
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
        {tab('report', 'Report')}
        {admin && tab('dashboard', 'Dashboard')}
      </nav>
      <main className="page">
        {page === 'bill' && <Billing />}
        {page === 'sales' && <Sales admin={admin} />}
        {page === 'report' && <Report />}
        {page === 'dashboard' && admin && <Dashboard user={session.user} />}
        {page === 'customers' && <Customers admin={admin} />}
        {page === 'products' && <Products user={session.user} />}
      </main>
    </div>
  )
}

function Login({ theme, toggleTheme }) {
  const [email, setEmail] = useState(() => localStorage.getItem('email') || '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  async function login(e) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return alert(error.message)
    if (remember) localStorage.setItem('email', email)
    else localStorage.removeItem('email')
  }
  return (
    <div className="welcome">
      <ThemeToggle theme={theme} toggle={toggleTheme} floating />
      <form onSubmit={login} className="login">
        <div className="login-brand">
          <img src="/icon.svg" alt="" width="64" height="64" />
          <h1>SHAKORIA DAWAKHANA POS</h1>
          <p className="muted">Sign in to your counter</p>
        </div>
        <input name="email" type="email" autoComplete="username" required placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} />
        <div className="pw-wrap">
          <input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
          <button type="button" className="pw-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
            {show ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            )}
          </button>
        </div>
        <label className="remember-row"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember my email</label>
        <button className="primary" disabled={busy}>{busy ? 'Signing in...' : 'Login'}</button>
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
  const [search, setSearch] = useState('')
  const nameInput = useRef(null)
  const fileInput = useRef(null)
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
    if (fileInput.current) fileInput.current.value = ''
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
      const size = String(s.size ?? '').trim()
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
    const { error } = await supabase.from('products').update({ active: false }).eq('id', p.id)
    if (error) alert(error.message)
    else load()
  }
  function edit(p) {
    const base = p.size && p.name.endsWith(` (${p.size})`) ? p.name.slice(0, -(` (${p.size})`.length)) : p.name
    setEditId(p.id)
    setPhoto(null)
    setForm({
      name: base,
      name_ur: p.name_ur ?? '',
      unit: p.unit || 'piece',
      sizes: [{ size: p.size ?? '', price: String(p.price ?? ''), stock: String(p.stock ?? '') }]
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
    setTimeout(() => nameInput.current?.focus(), 150)
  }

  return (
    <>
      <div className="report-head" style={{ marginBottom: 16 }}>
        <div>
          <h1>Stock</h1>
          <p className="muted">{list.length} active products · {list.filter(p => Number(p.stock) <= Number(p.low_stock)).length} low stock</p>
        </div>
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

      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-head">
          <h2>{editId ? 'Edit Product' : 'Add New Product'}</h2>
          {editId && <button type="button" onClick={reset}>Cancel Edit</button>}
        </div>
        <form onSubmit={save} className="form" style={{ marginBottom: 0 }}>
          <input ref={nameInput} required placeholder="Name" value={form.name} onChange={set('name')} />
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
          <label>Picture <input ref={fileInput} type="file" accept="image/*" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
          <button className="primary">{editId ? 'Save changes' : 'Add product'}</button>
        </form>
      </section>

      <div className="table">
        <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--leaf)' }}>
          <input
            className="search"
            style={{ marginBottom: 0 }}
            placeholder="Search stock by name or Urdu..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <table>
          <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th></th></tr></thead>
          <tbody>
            {list
              .filter(p => `${p.name} ${p.name_ur ?? ''}`.toLowerCase().includes(search.toLowerCase()))
              .map(p => (
              <tr key={p.id}>
                <td>{p.image_url && <img className="thumb" src={p.image_url} crossOrigin="anonymous" alt="" />} {p.name} <span className="ur">{p.name_ur}</span></td>
                <td>Rs {p.price} / {p.unit}</td>
                <td className={Number(p.stock) <= Number(p.low_stock) ? 'low' : ''}>
                  {Number(p.stock)}{Number(p.stock) <= Number(p.low_stock) && ' (low)'}
                </td>
                <td>
                  <button type="button" onClick={() => edit(p)}>Edit</button>{' '}
                  {owner && <HoldDeleteButton onDelete={() => remove(p)} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}