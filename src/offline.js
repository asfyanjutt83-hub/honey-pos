import { supabase } from './App'

const KEY = 'pendingBills'
export const pending = () => JSON.parse(localStorage.getItem(KEY) || '[]')
function store(list) {
  localStorage.setItem(KEY, JSON.stringify(list))
  window.dispatchEvent(new Event('pending'))
}
export const keep = bill => store([...pending().filter(b => b.id !== bill.id), bill])
export const offline = e => !navigator.onLine || /fetch|network/i.test(e.message)

// Saves one bill online. The same id is never billed twice.
export async function send(bill) {
  let customer = null
  if (bill.number) {
    const found = await supabase.from('customers').select('id').eq('phone', bill.number).maybeSingle()
    if (found.error) throw found.error
    customer = found.data
    if (customer && bill.name) await supabase.from('customers').update({ name: bill.name }).eq('id', customer.id)
    if (!customer) {
      const made = await supabase.from('customers')
        .insert({ name: bill.name || 'Customer', phone: bill.number }).select('id').single()
      if (made.error) throw made.error
      customer = made.data
    }
  }
  const { data, error } = await supabase.rpc('create_sale', {
    p_id: bill.id, p_customer: customer?.id ?? null, p_items: bill.items
  })
  if (error) throw error
  return data
}

let busy = false
export async function sync() {
  if (busy || !navigator.onLine) return
  busy = true
  try {
    for (const bill of pending()) {
      try {
        await send(bill)
        store(pending().filter(b => b.id !== bill.id))
      } catch (e) {
        console.error('Bill not uploaded', e)
      }
    }
  } finally {
    busy = false
  }
}
window.addEventListener('online', sync)
setInterval(sync, 30000)