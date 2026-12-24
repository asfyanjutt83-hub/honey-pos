import { useCallback, useEffect, useState } from 'react'
import { supabase } from './App'
import { getShop, makePdf, printReceiptSilent, receiptRows } from './pdf'
import {
  checkBridgeHealth,
  clearBridgePairing,
  getBridgeConfig,
  listBridgePrinters,
  pairBridgeDevice,
  requestLocalPairingCode,
  saveBridgeConfig,
} from './printBridge'
import { pending, sync } from './offline'

export default function Dashboard({ user, onShopSaved }) {
  const [users, setUsers] = useState([])
  const [sqlMissing, setSqlMissing] = useState(false)
  const [shop, setShop] = useState(getShop)
  const [savingShop, setSavingShop] = useState(false)
  const [archived, setArchived] = useState([])
  const [activeProducts, setActiveProducts] = useState([])
  const [stats, setStats] = useState({ customers: 0, bills: 0 })
  const [queued, setQueued] = useState(() => pending())
  const [editUser, setEditUser] = useState(null)
  const [invite, setInvite] = useState({ email: '', password: '', full_name: '' })
  const [bridge, setBridge] = useState(getBridgeConfig)
  const [bridgeHealth, setBridgeHealth] = useState(null)
  const [bridgePrinters, setBridgePrinters] = useState([])
  const [pairCode, setPairCode] = useState('')
  const [deviceLabel, setDeviceLabel] = useState('')
  const [mobileCode, setMobileCode] = useState(null)
  const [bridgeMsg, setBridgeMsg] = useState('')
  const [bridgeBusy, setBridgeBusy] = useState(false)

  const loadAll = useCallback(async () => {
    const [uRes, sRes, pRes, cRes, bRes] = await Promise.all([
      supabase.rpc('admin_list_users'),
      supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('products').select('*').order('name'),
      supabase.from('customers').select('id', { count: 'exact', head: true }),
      supabase.from('sales').select('id', { count: 'exact', head: true })
    ])

    if (uRes.error) {
      if (/admin_list_users|does not exist|42883|PGRST202/i.test(uRes.error.message + (uRes.error.code || ''))) {
        setSqlMissing(true)
      } else {
        alert(uRes.error.message)
      }
    } else {
      setSqlMissing(false)
      setUsers(uRes.data || [])
    }

    if (!sRes.error && sRes.data) {
      const clean = Object.fromEntries(
        Object.entries(sRes.data).filter(([, v]) => v !== null && v !== undefined)
      )
      const merged = { ...getShop(), ...clean }
      setShop(merged)
      localStorage.setItem('shopSettings', JSON.stringify(merged))
    }

    if (!pRes.error && pRes.data) {
      setActiveProducts(pRes.data.filter(p => p.active))
      setArchived(pRes.data.filter(p => !p.active))
    }

    setStats({
      customers: cRes.count ?? 0,
      bills: bRes.count ?? 0
    })
    setQueued(pending())
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => { loadAll() }, 0)
    const refreshQueue = () => setQueued(pending())
    window.addEventListener('pending', refreshQueue)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pending', refreshQueue)
    }
  }, [loadAll])

  async function changeRole(u, nextRole) {
    if (u.id === user.id && nextRole !== 'owner') {
      if (!window.confirm('Demoting yourself will remove your Admin access after refresh. Continue?')) return
    }
    const { error } = await supabase.rpc('admin_set_user_role', { target_user_id: u.id, new_role: nextRole })
    if (error) return alert(error.message)
    loadAll()
  }

  async function toggleActive(u) {
    const next = !u.active
    if (!next && !window.confirm(`Disable ${u.email}? They will not be able to log in.`)) return
    const { error } = await supabase.rpc('admin_toggle_user_active', { target_user_id: u.id, is_active: next })
    if (error) return alert(error.message)
    loadAll()
  }

  async function saveProfileName(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('admin_update_profile', {
      target_user_id: editUser.id,
      p_full_name: editUser.full_name
    })
    if (error) return alert(error.message)
    setEditUser(null)
    loadAll()
  }

  async function createStaff(e) {
    e.preventDefault()
    const { error } = await supabase.auth.signUp({
      email: invite.email.trim(),
      password: invite.password,
      options: { data: { full_name: invite.full_name.trim() } }
    })
    if (error) return alert(error.message)
    alert('Staff account created! Note: if email confirmation is enabled in Supabase, they must confirm their email first.')
    setInvite({ email: '', password: '', full_name: '' })
    loadAll()
  }

  async function saveShop(e) {
    e.preventDefault()
    setSavingShop(true)
    const payload = {
      id: 1,
      name: shop.name.trim(),
      tag: shop.tag.trim(),
      tag_ur: (shop.tag_ur || '').trim(),
      address: shop.address.trim(),
      phone: shop.phone.trim(),
      thanks_en: (shop.thanks_en || '').trim(),
      thanks_ur: (shop.thanks_ur || '').trim(),
      qr_url: shop.qr_url.trim(),
      qr_label_en: (shop.qr_label_en || '').trim(),
      qr_label_ur: (shop.qr_label_ur || '').trim(),
      footer: shop.footer.trim(),
      public_url: (shop.public_url || '').trim().replace(/\/$/, ''),
      delivery_fee: Math.max(0, Number(shop.delivery_fee ?? 250)),
      tcs_slip: shop.tcs_slip !== false,
      paper_mm: Number(shop.paper_mm) || 80,
      updated_at: new Date().toISOString()
    }
    localStorage.setItem('shopSettings', JSON.stringify(payload))
    const { error } = await supabase.from('shop_settings').upsert(payload)
    setSavingShop(false)
    if (error) {
      alert('Saved locally, but database update failed (run supabase-admin.sql first): ' + error.message)
    } else {
      alert('Shop & receipt settings saved!')
    }
    onShopSaved?.(payload)
  }

  async function restoreProduct(p) {
    const { error } = await supabase.from('products').update({ active: true }).eq('id', p.id)
    if (error) return alert(error.message)
    loadAll()
  }

  async function updateLowStock(p) {
    const val = window.prompt(`Set low-stock alert threshold for ${p.name} (${p.unit}):`, String(p.low_stock ?? 5))
    if (val === null) return
    const num = Number(val)
    if (Number.isNaN(num) || num < 0) return alert('Enter a valid non-negative number')
    const { error } = await supabase.from('products').update({ low_stock: num }).eq('id', p.id)
    if (error) return alert(error.message)
    loadAll()
  }

  function discardPending(id) {
    if (!window.confirm('Discard this offline bill? It will NOT be uploaded.')) return
    const next = pending().filter(b => b.id !== id)
    localStorage.setItem('pendingBills', JSON.stringify(next))
    window.dispatchEvent(new Event('pending'))
  }

  async function previewReceipt() {
    localStorage.setItem('shopSettings', JSON.stringify(shop))
    const tab = window.open('', '_blank')
    try {
      const sample = receiptRows(
        new Date(),
        'Sample Customer',
        [{ name: 'Pure Honey', qty: 1, unit: 'piece', amount: 1200 }],
        1200 + Number(shop.delivery_fee ?? 250),
        'SK-SAMPLE',
        { delivery: Number(shop.delivery_fee ?? 250), discount: 0 }
      )
      const doc = await makePdf(sample, Number(shop.paper_mm) || 80)
      const url = URL.createObjectURL(doc.output('blob'))
      tab.location = url
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      tab?.close()
      alert('Could not preview receipt: ' + e.message)
    }
  }

  function updateBridge(patch) {
    const next = saveBridgeConfig(patch)
    setBridge(next)
  }

  async function refreshBridgeStatus() {
    setBridgeBusy(true)
    setBridgeMsg('')
    try {
      const h = await checkBridgeHealth(bridge.url)
      setBridgeHealth(h)
      if (bridge.token) {
        try {
          const p = await listBridgePrinters()
          setBridgePrinters(p.printers || [])
        } catch {
          setBridgePrinters([])
        }
      }
    } catch (e) {
      setBridgeHealth(null)
      setBridgePrinters([])
      setBridgeMsg(e.message)
    } finally {
      setBridgeBusy(false)
    }
  }

  async function pairDesktopOneClick() {
    setBridgeBusy(true)
    setBridgeMsg('')
    try {
      saveBridgeConfig({ url: bridge.url })
      const minted = await requestLocalPairingCode(deviceLabel || 'Desktop Chrome POS', bridge.url)
      const paired = await pairBridgeDevice(minted.pairing_code, deviceLabel || 'Desktop Chrome POS', bridge.url)
      setBridge(getBridgeConfig())
      setBridgeMsg(`Paired as ${paired.device_name}`)
      await refreshBridgeStatus()
    } catch (e) {
      setBridgeMsg(e.message)
    } finally {
      setBridgeBusy(false)
    }
  }

  async function pairWithCode(e) {
    e.preventDefault()
    if (!pairCode.trim()) return
    setBridgeBusy(true)
    setBridgeMsg('')
    try {
      saveBridgeConfig({ url: bridge.url })
      const paired = await pairBridgeDevice(pairCode.trim(), deviceLabel, bridge.url)
      setBridge(getBridgeConfig())
      setPairCode('')
      setBridgeMsg(`Paired as ${paired.device_name}`)
      await refreshBridgeStatus()
    } catch (err) {
      setBridgeMsg(err.message)
    } finally {
      setBridgeBusy(false)
    }
  }

  async function generateMobilePairCode() {
    setBridgeBusy(true)
    setBridgeMsg('')
    try {
      const minted = await requestLocalPairingCode('Mobile POS', bridge.url)
      const health = bridgeHealth || await checkBridgeHealth(bridge.url)
      setBridgeHealth(health)
      setMobileCode({ code: minted.pairing_code, lanIp: health.lan_ip })
    } catch (e) {
      setBridgeMsg(e.message)
    } finally {
      setBridgeBusy(false)
    }
  }

  async function runBridgeTestPrint() {
    setBridgeBusy(true)
    setBridgeMsg('')
    try {
      localStorage.setItem('shopSettings', JSON.stringify(shop))
      const sample = receiptRows(
        new Date(),
        'Test Customer',
        [
          { name: 'Sidr Honey 500g', qty: 1, unit: 'piece', amount: 2500 },
          { name: 'Kalonji Oil 100ml', qty: 2, unit: 'piece', amount: 1200 },
        ],
        3700,
        'SK-BRIDGE-TEST',
        { delivery: 0, discount: 0 }
      )
      const res = await printReceiptSilent(sample, {
        receiptNo: 'SK-BRIDGE-TEST',
        source: 'test',
        idempotencyKey: `test-${Date.now()}`,
      })
      setBridgeMsg(`Test print completed (${res.job?.printer_name || 'bridge'}).`)
    } catch (e) {
      setBridgeMsg(`Test print failed: ${e.message}`)
    } finally {
      setBridgeBusy(false)
    }
  }

  return (
    <div className="report-page">
      <div className="report-head">
        <div>
          <h1>Admin Dashboard</h1>
          <p className="muted">Full control over staff profiles, shop receipt settings, inventory &amp; sync</p>
        </div>
        <button onClick={loadAll}>↻ Refresh all</button>
      </div>

      {sqlMissing && (
        <div className="panel alert-warn">
          <strong>Database setup needed for Profile Management</strong>
          <p>
            Run <code>supabase-admin.sql</code> in your Supabase Dashboard → SQL Editor to enable staff profile management and synced shop settings.
          </p>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card accent-green">
          <span className="kpi-label">Staff &amp; Admins</span>
          <strong className="kpi-value">{users.length || '—'}</strong>
          <span className="kpi-sub">{users.filter(u => u.role === 'owner').length} admin(s)</span>
        </div>
        <div className="kpi-card accent-gold">
          <span className="kpi-label">Active Products</span>
          <strong className="kpi-value">{activeProducts.length}</strong>
          <span className="kpi-sub">{archived.length} archived</span>
        </div>
        <div className="kpi-card accent-leaf">
          <span className="kpi-label">Customers</span>
          <strong className="kpi-value">{stats.customers}</strong>
          <span className="kpi-sub">Total saved</span>
        </div>
        <div className={`kpi-card ${queued.length ? 'accent-red' : 'accent-green'}`}>
          <span className="kpi-label">Total Bills / Queue</span>
          <strong className="kpi-value">{stats.bills}</strong>
          <span className="kpi-sub">{queued.length} waiting offline</span>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Manage Profiles &amp; Staff</h2>
          <span className="muted">{users.length} accounts</span>
        </div>

        {editUser && (
          <form onSubmit={saveProfileName} className="form">
            <input required placeholder="Full name" value={editUser.full_name} onChange={e => setEditUser({ ...editUser, full_name: e.target.value })} />
            <button className="primary">Save name</button>
            <button type="button" onClick={() => setEditUser(null)}>Cancel</button>
          </form>
        )}

        {!sqlMissing && (
          <div className="table" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last Sign-In</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td><strong>{u.full_name || u.email.split('@')[0]}</strong></td>
                    <td>{u.email}</td>
                    <td>
                      <select
                        value={u.role}
                        onChange={e => changeRole(u, e.target.value)}
                        style={{ minHeight: 38, padding: '4px 10px' }}
                      >
                        <option value="staff">Employee (staff)</option>
                        <option value="owner">Admin (owner)</option>
                      </select>
                    </td>
                    <td>
                      <span className={`badge ${u.active ? 'badge-green' : 'badge-red'}`}>
                        {u.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td>{u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : 'Never'}</td>
                    <td>
                      <button onClick={() => setEditUser({ id: u.id, full_name: u.full_name || '' })}>Rename</button>{' '}
                      {u.id !== user.id && (
                        <button onClick={() => toggleActive(u)}>{u.active ? 'Disable' : 'Enable'}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form onSubmit={createStaff} className="form" style={{ marginBottom: 0 }}>
          <input required placeholder="Staff Name" value={invite.full_name} onChange={e => setInvite({ ...invite, full_name: e.target.value })} />
          <input required type="email" placeholder="New Staff Email" value={invite.email} onChange={e => setInvite({ ...invite, email: e.target.value })} />
          <input required type="password" minLength={6} placeholder="Password (6+ chars)" value={invite.password} onChange={e => setInvite({ ...invite, password: e.target.value })} />
          <button className="primary">+ Create Staff Account</button>
        </form>
      </section>

      <div className="analytics-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Shop &amp; Receipt Settings</h2>
            <span className="muted">Updates physical &amp; PDF bills</span>
          </div>
          <form onSubmit={saveShop} className="stack-form">
            <label>Shop Name <input required value={shop.name} onChange={e => setShop({ ...shop, name: e.target.value })} /></label>
            <label>English Tagline <input value={shop.tag} onChange={e => setShop({ ...shop, tag: e.target.value })} /></label>
            <label>Urdu Tagline <input className="ur" dir="rtl" value={shop.tag_ur || ''} onChange={e => setShop({ ...shop, tag_ur: e.target.value })} /></label>
            <label>Address <input value={shop.address} onChange={e => setShop({ ...shop, address: e.target.value })} /></label>
            <label>Phone <input value={shop.phone} onChange={e => setShop({ ...shop, phone: e.target.value })} /></label>
            <label>Thank You (English) <input value={shop.thanks_en || ''} onChange={e => setShop({ ...shop, thanks_en: e.target.value })} /></label>
            <label>Thank You (Urdu) <input className="ur" dir="rtl" value={shop.thanks_ur || ''} onChange={e => setShop({ ...shop, thanks_ur: e.target.value })} /></label>
            <label>QR Code URL <input type="url" value={shop.qr_url} onChange={e => setShop({ ...shop, qr_url: e.target.value })} /></label>
            <label>QR Label (English) <input value={shop.qr_label_en || ''} onChange={e => setShop({ ...shop, qr_label_en: e.target.value })} /></label>
            <label>QR Label (Urdu) <input className="ur" dir="rtl" value={shop.qr_label_ur || ''} onChange={e => setShop({ ...shop, qr_label_ur: e.target.value })} /></label>
            <label>Live App URL (for WhatsApp PDF links) <input type="url" placeholder="https://your-app.workers.dev" value={shop.public_url || ''} onChange={e => setShop({ ...shop, public_url: e.target.value })} /></label>
            <label>Default Delivery Charges (Rs) <input type="number" min="0" step="1" value={shop.delivery_fee ?? 250} onChange={e => setShop({ ...shop, delivery_fee: Number(e.target.value) })} /></label>
            <label className="switch-row">
              <span>Print TCS Parcel Slip for Online Orders</span>
              <button
                type="button"
                role="switch"
                aria-checked={shop.tcs_slip !== false}
                className={`switch-btn ${shop.tcs_slip !== false ? 'on' : ''}`}
                onClick={() => setShop({ ...shop, tcs_slip: !(shop.tcs_slip !== false) })}
              >
                <span className="switch-knob" />
              </button>
            </label>
            <label>Thermal Paper Size
              <select value={shop.paper_mm || 80} onChange={e => setShop({ ...shop, paper_mm: Number(e.target.value) })}>
                <option value={80}>80mm (Standard Thermal)</option>
                <option value={58}>58mm (Compact Thermal)</option>
              </select>
            </label>
            <div className="form" style={{ marginBottom: 0 }}>
              <button className="primary" disabled={savingShop}>{savingShop ? 'Saving...' : 'Save Receipt & Shop Settings'}</button>
              <button type="button" onClick={previewReceipt}>Preview Receipt PDF</button>
            </div>
          </form>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Low-Stock Thresholds &amp; Archived</h2>
            <span className="muted">{archived.length} archived</span>
          </div>
          <div className="table" style={{ maxHeight: 320, overflowY: 'auto', marginBottom: 14 }}>
            <table>
              <thead><tr><th>Active Product</th><th>Stock</th><th>Alert At</th><th></th></tr></thead>
              <tbody>
                {activeProducts.map(p => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{Number(p.stock)} {p.unit}</td>
                    <td>{Number(p.low_stock)} {p.unit}</td>
                    <td><button onClick={() => updateLowStock(p)}>Set Alert</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {archived.length > 0 && (
            <>
              <h3>Archived Products</h3>
              <div className="table">
                <table>
                  <tbody>
                    {archived.map(p => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>Rs {p.price}</td>
                        <td><button className="primary" onClick={() => restoreProduct(p)}>Restore</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Silent Thermal Printing (Print Bridge)</h2>
          <span className={`badge ${bridgeHealth?.printer_ready ? 'badge-green' : 'badge-red'}`}>
            {bridgeHealth ? (bridgeHealth.printer_ready ? `Connected · ${bridgeHealth.default_printer}` : `Degraded · ${bridgeHealth.printer_detail}`) : 'Not checked'}
          </span>
        </div>

        <div className="stack-form">
          <label>
            Bridge Address (Desktop: http://127.0.0.1:9100 · Mobile: Windows PC LAN IP)
            <input
              type="url"
              placeholder="http://127.0.0.1:9100"
              value={bridge.url}
              onChange={e => updateBridge({ url: e.target.value })}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={Boolean(bridge.enabled)}
              onChange={e => updateBridge({ enabled: e.target.checked })}
            />
            Enable Silent Print Bridge (uncheck to use browser print dialog)
          </label>
          <label>
            Thermal Paper Width
            <select
              value={bridge.paperMm || shop.paper_mm || 80}
              onChange={e => {
                const mm = Number(e.target.value)
                updateBridge({ paperMm: mm })
                setShop({ ...shop, paper_mm: mm })
              }}
            >
              <option value={80}>80mm (576 dots)</option>
              <option value={58}>58mm (384 dots)</option>
            </select>
          </label>
          <div className="form" style={{ marginBottom: 0 }}>
            <button type="button" onClick={refreshBridgeStatus} disabled={bridgeBusy}>Check Connection</button>
            <button type="button" className="primary" onClick={runBridgeTestPrint} disabled={bridgeBusy || !bridge.token}>Test Print</button>
          </div>
        </div>

        <hr style={{ margin: '14px 0', border: 0, borderTop: '1px solid #ddd' }} />

        <div className="stack-form">
          <div>
            <strong>Device Pairing:</strong>{' '}
            {bridge.token
              ? <span className="badge badge-green">Paired ({bridge.deviceName || bridge.deviceId})</span>
              : <span className="badge badge-red">Not Paired</span>}
          </div>
          <label>
            Device Name (optional)
            <input
              placeholder="Counter Chrome PC / Shop Phone"
              value={deviceLabel}
              onChange={e => setDeviceLabel(e.target.value)}
            />
          </label>
          <div className="form" style={{ marginBottom: 0 }}>
            <button type="button" className="primary" onClick={pairDesktopOneClick} disabled={bridgeBusy}>Pair This Desktop</button>
            <button type="button" onClick={generateMobilePairCode} disabled={bridgeBusy}>Generate Mobile Code</button>
            {bridge.token && (
              <button type="button" onClick={() => { setBridge(clearBridgePairing()); setBridgeMsg('Device unpaired.') }}>Unpair</button>
            )}
          </div>
          <form onSubmit={pairWithCode} className="form" style={{ marginBottom: 0 }}>
            <input
              placeholder="6-digit pairing code"
              value={pairCode}
              onChange={e => setPairCode(e.target.value)}
            />
            <button type="submit" disabled={bridgeBusy || !pairCode.trim()}>Pair with Code</button>
          </form>
          {mobileCode && (
            <p className="muted">
              Mobile LAN URL: <code>http://{mobileCode.lanIp}:9100</code> · One-time code: <strong>{mobileCode.code}</strong>
            </p>
          )}
          {bridgePrinters.length > 0 && (
            <p className="muted">
              Printers: {bridgePrinters.map(p => `${p.name} (${p.status})`).join(', ')}
            </p>
          )}
          {bridgeMsg && <p><strong>{bridgeMsg}</strong></p>}
        </div>
      </section>

      {queued.length > 0 && (
        <section className="panel">
          <div className="panel-head">
            <h2>Offline Pending Bills ({queued.length})</h2>
            <button className="primary" onClick={sync}>Retry Sync Now</button>
          </div>
          <div className="table">
            <table>
              <thead><tr><th>ID</th><th>Customer</th><th>Items</th><th>Action</th></tr></thead>
              <tbody>
                {queued.map(b => (
                  <tr key={b.id}>
                    <td><code>{b.id.slice(0, 8)}</code></td>
                    <td>{b.name || 'Walk-in'} ({b.number || 'No phone'})</td>
                    <td>{b.items?.length || 0} item(s)</td>
                    <td><button onClick={() => discardPending(b.id)}>Discard</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
