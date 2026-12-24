import { useEffect, useState } from 'react'
import { supabase } from './App'
import { exportCsv } from './csv'
import { exportTablePdf, sendPdf } from './pdf'
import ExportMenu from './ExportMenu'

const types = ['all', 'new', 'regular', 'monthly', 'occasional']

export default function Customers({ admin }) {
  const [list, setList] = useState([])
  const [type, setType] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    supabase.from('customer_types').select('*').order('name')
      .then(({ data, error }) => error ? alert(error.message) : setList(data))
  }, [])

  async function remove(c) {
    if (!window.confirm(`Delete customer ${c.name}? Old bills will stay.`)) return
    const { error } = await supabase.from('customers').delete().eq('id', c.id)
    if (error) alert(error.message)
    else setList(all => all.filter(x => x.id !== c.id))
  }

  const [form, setForm] = useState(null)

  async function save(e) {
    e.preventDefault()
    const phone = form.phone.replace(/\D/g, '').replace(/^0/, '92')
    if (!/^923\d{9}$/.test(phone)) return alert('Check mobile number')
    const changes = { name: form.name.trim(), phone }
    const { error } = await supabase.from('customers').update(changes).eq('id', form.id)
    if (error) return alert(error.code === '23505' ? 'Another customer has this number' : error.message)
    setList(all => all.map(c => c.id === form.id ? { ...c, ...changes } : c))
    setForm(null)
  }

  const shown = list.filter(c =>
    (type === 'all' || c.type === type) &&
    `${c.name} ${c.phone}`.toLowerCase().includes(search.toLowerCase()))

  const reminder = c => {
    const text = `Assalam o Alaikum${c.name === 'Customer' ? '' : ` ${c.name}`}, Shakoria Dawa Khana se. Agar aap ko dobara kisi cheez ki zaroorat ho to humein message karein. Shukriya!`
    sendPdf(c.phone, text, [text])
  }

  return (
    <>
      <h1>Customers</h1>
      {form && (
        <form onSubmit={save} className="form">
          <input required placeholder="Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <input required inputMode="tel" placeholder="Mobile" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <button className="primary">Save changes</button>
          <button type="button" onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}
      <div className="form">
        <ExportMenu
          onCsv={() => exportCsv('customers', shown.map(c => ({ name: c.name, mobile: c.phone, type: c.type, last_visit: c.last_visit?.slice(0, 10) })))}
          onPdf={() => exportTablePdf(
            'SHAKORIA DAWAKHANA POS — Customers',
            `${shown.length} customers (${type})`,
            [
              { label: 'Name', width: 0.34 },
              { label: 'Mobile', width: 0.28 },
              { label: 'Type', width: 0.18 },
              { label: 'Last Visit', width: 0.20 }
            ],
            shown.map(c => [
              c.name,
              c.phone,
              c.type,
              c.last_visit ? new Date(c.last_visit).toLocaleDateString('en-GB') : '-'
            ]),
            `customers-${new Date().toLocaleDateString('en-CA')}.pdf`
          )}
        />
        <input placeholder="Search name or number" value={search} onChange={e => setSearch(e.target.value)} />
        {types.map(t => (
          <button key={t} className={type === t ? 'primary' : ''} onClick={() => setType(t)}>
            {t} ({t === 'all' ? list.length : list.filter(c => c.type === t).length})
          </button>
        ))}
      </div>
      <div className="table">
        <table>
          <thead><tr><th>Name</th><th>Mobile</th><th>Type</th><th>Last visit</th><th></th></tr></thead>
          <tbody>
            {shown.map(c => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.phone}</td>
                <td>{c.type}</td>
                <td>{c.last_visit ? new Date(c.last_visit).toLocaleDateString('en-GB') : '-'}</td>
                <td><button onClick={() => reminder(c)}>Send reminder</button>{' '}
                  <button onClick={() => { setForm({ id: c.id, name: c.name, phone: c.phone }); window.scrollTo(0, 0) }}>Edit</button>{' '}
                  {admin && <button onClick={() => remove(c)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}