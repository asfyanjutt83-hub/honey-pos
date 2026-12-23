import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './App'
import Export from './Export'

const todayStr = () => new Date().toLocaleDateString('en-CA')

export default function Report() {
  const [range, setRange] = useState('today')
  const [sales, setSales] = useState([])
  const [products, setProducts] = useState([])
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (activeRange = range) => {
    setLoading(true)
    const start = new Date(todayStr() + 'T00:00:00')
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    if (activeRange === 'week') start.setDate(start.getDate() - 6)
    if (activeRange === 'month') start.setDate(1)

    const [s, p, c] = await Promise.all([
      supabase
        .from('sales')
        .select('id,total,created_at,sale_items(qty,price,products(name,unit))')
        .gte('created_at', start.toISOString())
        .lt('created_at', end.toISOString())
        .order('created_at', { ascending: true }),
      supabase.from('products').select('*').eq('active', true).order('name'),
      supabase.from('customer_types').select('type')
    ])

    setLoading(false)
    if (s.error || p.error || c.error) {
      return alert((s.error || p.error || c.error).message)
    }
    setSales(s.data || [])
    setProducts(p.data || [])
    setCustomers(c.data || [])
  }, [range])

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      if (active) load(range)
    }, 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [load, range])

  const analytics = useMemo(() => {
    const totalRevenue = sales.reduce((sum, s) => sum + Number(s.total), 0)
    const billCount = sales.length
    const avgBill = billCount ? Math.round(totalRevenue / billCount) : 0

    const itemMap = {}
    const trendMap = {}

    for (const s of sales) {
      const dt = new Date(s.created_at)
      const bucket = range === 'today'
        ? `${String(dt.getHours()).padStart(2, '0')}:00`
        : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      if (!trendMap[bucket]) trendMap[bucket] = { label: bucket, total: 0, count: 0 }
      trendMap[bucket].total += Number(s.total)
      trendMap[bucket].count += 1

      for (const i of s.sale_items || []) {
        const name = i.products?.name ?? 'Unknown'
        const unit = i.products?.unit ?? ''
        const key = `${name} (${unit})`
        if (!itemMap[key]) itemMap[key] = { name, unit, qty: 0, revenue: 0 }
        itemMap[key].qty += Number(i.qty)
        itemMap[key].revenue += Number(i.qty) * Number(i.price ?? 0)
      }
    }

    const topItems = Object.values(itemMap)
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 8)
    const maxItemRev = topItems[0]?.revenue || 1

    const trend = Object.values(trendMap)
    const maxTrend = Math.max(...trend.map(t => t.total), 1)

    const lowStock = products.filter(p => Number(p.stock) <= Number(p.low_stock))
    const healthyStock = products.filter(p => Number(p.stock) > Number(p.low_stock))

    const custCounts = { new: 0, regular: 0, monthly: 0, occasional: 0 }
    for (const c of customers) {
      if (custCounts[c.type] !== undefined) custCounts[c.type] += 1
    }

    return {
      totalRevenue,
      billCount,
      avgBill,
      topItems,
      maxItemRev,
      trend,
      maxTrend,
      lowStock,
      healthyStock,
      custCounts
    }
  }, [sales, products, customers, range])

  async function addStock(p) {
    const qty = Number(window.prompt(`How much new stock of ${p.name} (${p.unit})?`))
    if (!(qty > 0)) return
    const { error } = await supabase.rpc('add_stock', { p_id: p.id, p_qty: qty })
    if (error) alert(error.message)
    else load(range)
  }

  const rangeLabel = range === 'today' ? 'Today' : range === 'week' ? 'Last 7 Days' : 'This Month'

  return (
    <div className="report-page">
      <div className="report-head">
        <div>
          <h1>Analytics &amp; Report</h1>
          <p className="muted">Showing performance for <strong>{rangeLabel}</strong></p>
        </div>
        <div className="form" style={{ margin: 0 }}>
          {[
            ['today', 'Today'],
            ['week', 'This Week'],
            ['month', 'This Month']
          ].map(([id, label]) => (
            <button key={id} className={range === id ? 'primary' : ''} onClick={() => setRange(id)}>{label}</button>
          ))}
          <button onClick={() => load(range)} disabled={loading}>{loading ? 'Refreshing...' : '↻ Refresh'}</button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card accent-green">
          <span className="kpi-label">Total Revenue</span>
          <strong className="kpi-value">Rs {analytics.totalRevenue.toLocaleString()}</strong>
          <span className="kpi-sub">{analytics.billCount} bills completed</span>
        </div>
        <div className="kpi-card accent-gold">
          <span className="kpi-label">Average Bill</span>
          <strong className="kpi-value">Rs {analytics.avgBill.toLocaleString()}</strong>
          <span className="kpi-sub">Per transaction</span>
        </div>
        <div className="kpi-card accent-leaf">
          <span className="kpi-label">Top Product</span>
          <strong className="kpi-value kpi-sm">{analytics.topItems[0]?.name ?? '—'}</strong>
          <span className="kpi-sub">
            {analytics.topItems[0] ? `${Math.round(analytics.topItems[0].qty * 1000) / 1000} ${analytics.topItems[0].unit} · Rs ${Math.round(analytics.topItems[0].revenue).toLocaleString()}` : 'No sales yet'}
          </span>
        </div>
        <div className={`kpi-card ${analytics.lowStock.length ? 'accent-red' : 'accent-green'}`}>
          <span className="kpi-label">Low Stock Alerts</span>
          <strong className="kpi-value">{analytics.lowStock.length}</strong>
          <span className="kpi-sub">Out of {products.length} active products</span>
        </div>
      </div>

      <div className="analytics-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>{range === 'today' ? 'Hourly Sales' : 'Daily Sales Trend'}</h2>
            <span className="muted">{analytics.trend.length} intervals</span>
          </div>
          {!analytics.trend.length ? (
            <p className="muted">No sales recorded in this period.</p>
          ) : (
            <div className="bar-list">
              {analytics.trend.map(t => (
                <div key={t.label} className="bar-row">
                  <span className="bar-label">{t.label}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${Math.max(4, Math.round((t.total / analytics.maxTrend) * 100))}%` }} />
                  </div>
                  <span className="bar-val">Rs {t.total.toLocaleString()} <small className="muted">({t.count})</small></span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Top Selling Products</h2>
            <span className="muted">By revenue</span>
          </div>
          {!analytics.topItems.length ? (
            <p className="muted">No items sold in this period.</p>
          ) : (
            <div className="bar-list">
              {analytics.topItems.map((item, idx) => (
                <div key={`${item.name}-${item.unit}`} className="bar-row">
                  <span className="bar-label" title={item.name}>{idx + 1}. {item.name}</span>
                  <div className="bar-track">
                    <div className="bar-fill gold" style={{ width: `${Math.max(4, Math.round((item.revenue / analytics.maxItemRev) * 100))}%` }} />
                  </div>
                  <span className="bar-val">
                    Rs {Math.round(item.revenue).toLocaleString()} <small className="muted">({Math.round(item.qty * 1000) / 1000} {item.unit})</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="analytics-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Customer Segments</h2>
            <span className="muted">{customers.length} total</span>
          </div>
          <div className="seg-grid">
            {Object.entries(analytics.custCounts).map(([seg, count]) => (
              <div key={seg} className="seg-pill">
                <span className="seg-name">{seg}</span>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Export Reports</h2>
            <span className="muted">PDF &amp; CSV downloads</span>
          </div>
          <Export />
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Stock Health &amp; Restock</h2>
          <span className="muted">{analytics.lowStock.length} low · {analytics.healthyStock.length} healthy</span>
        </div>
        <div className="table">
          <table>
            <thead>
              <tr><th>Product</th><th>Current Stock</th><th>Low Threshold</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {[...analytics.lowStock, ...analytics.healthyStock].map(p => {
                const isLow = Number(p.stock) <= Number(p.low_stock)
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td className={isLow ? 'low' : ''}>{Number(p.stock)} {p.unit}</td>
                    <td>{Number(p.low_stock)} {p.unit}</td>
                    <td><span className={`badge ${isLow ? 'badge-red' : 'badge-green'}`}>{isLow ? 'Low Stock' : 'In Stock'}</span></td>
                    <td><button onClick={() => addStock(p)}>+ Add stock</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
