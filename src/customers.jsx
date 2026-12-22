import { useEffect, useState } from 'react'
import { supabase } from './App'

const types = ['all', 'new', 'regular', 'monthly', 'occasional']

export default function Customers() {
  const [list, setList] = useState([])
  const [type, setType] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    supabase.from('customer_types').select('*').order('name')
      .then(({ data, error }) => error ? alert(error.message) : setList(data))
  }, [])

  const shown = list.filter(c =>
    (type === 'all' || c.type === type) &&
    `${c.name} ${c.phone}`.toLowerCase().includes(search.toLowerCase()))

  const reminder = c => {
    const text = `Assalam o Alaikum ${c.name}, Shakoria Dawa Khana se. Agar aap ko dobara kisi cheez ki zaroorat ho to humein message karein. Shukriya!`
    return `https://wa.me/${c.phone}?text=${encodeURIComponent(text)}`
  }

  return (
    <>
      <h1>Customers</h1>
      <div className="form">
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
                <td><a href={reminder(c)} target="_blank" rel="noreferrer">Send reminder</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}