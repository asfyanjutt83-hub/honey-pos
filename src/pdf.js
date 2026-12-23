import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'

import { supabase } from './App'

// Change shop details here
const SHOP = {
  name: 'Shakoria Dawa Khana',
  tag: 'Pure Golden Honey & Herbal Products',
  address: 'Canal Road, Tahta Pull, Street No. 19, Farooqabad, Faisalabad',
  phone: '+92 323 7284877',
  footer: 'Delivery all over Pakistan by TCS (Cash on Delivery)'
}

const LINE = 'border-top:1px solid #000;margin:6px 0'
const COLUMNS = 'display:grid;grid-template-columns:1fr 46px 46px 58px;gap:4px;text-align:right;padding:3px 0'

function el(text, css) {
  const node = document.createElement('div')
  node.textContent = text
  node.style.cssText = css
  return node
}

function columns(cells, css = '') {
  const line = el('', COLUMNS + ';' + css)
  cells.forEach((text, i) => line.append(el(text, i ? 'white-space:nowrap' : 'text-align:left')))
  return line
}

// One receipt design, used for both the printer and the PDF
function slip(rows) {
  const box = el('', 'width:272px;margin:0 auto;padding:8px 4px;background:#fff;color:#000;font:13px/1.45 Arial;text-align:center')
  box.append(
    el(SHOP.name, 'font-size:22px;font-weight:700'),
    el(SHOP.tag, 'font-size:12px'),
    el('', 'border-top:3px double #000;margin:8px 0 6px')
  )
  let inItems = false
  for (const row of rows) {
    if (row.name) {
      if (!inItems) box.append(el('', LINE), columns(['Item', 'Qty', 'Rate', 'Amount'], 'font-weight:700'), el('', LINE))
      inItems = true
      const unit = row.unit === 'piece' ? 'pc' : row.unit
      const rate = Math.round(row.amount / row.qty * 100) / 100
      box.append(columns([row.name, `${Number(row.qty)} ${unit}`, rate, row.amount]))
    } else if (Array.isArray(row)) {
      const total = row[0] === 'Total'
      if (total) box.append(el('', LINE))
      const line = el('', 'display:flex;justify-content:space-between;gap:10px;text-align:left;padding:2px 0' +
        (total ? ';font-size:18px;font-weight:700' : ''))
      line.append(el(row[0], ''), el(row[1], 'text-align:right'))
      box.append(line)
      if (total) box.append(el('', LINE))
    } else {
      box.append(el(row, 'padding:2px 0'))
    }
  }
  box.append(
    el('Shukriya! Phir tashreef laiye', 'font-weight:700;margin-top:8px'),
    el('', LINE),
    el(SHOP.address, 'font-size:11px'),
    el(`Phone: ${SHOP.phone}`, 'font-size:13px;font-weight:700'),
    el(SHOP.footer, 'font-size:11px')
  )
  return box
}

export async function makePdf(rows, width = 80) {
  let pdf
  for (let from = 0; from < rows.length; from += 30) {
    const box = slip(rows.slice(from, from + 30))
    box.style.position = 'fixed'
    box.style.left = '-9999px'
    box.style.top = '0'
    if (width > 80) box.style.width = '760px'
    document.body.append(box)
    const canvas = await html2canvas(box, { scale: 3 })
    box.remove()
    const height = canvas.height * width / canvas.width
    const side = width > height ? 'l' : 'p'
    if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [width, height], orientation: side })
    else pdf.addPage([width, height], side)
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height)
  }
  return pdf
}

export function printReceipt(rows) {
  document.querySelector('.slip')?.remove()
  document.getElementById('slip-page')?.remove()
  const box = slip(rows)
  document.body.append(box)
  box.className = 'slip' // no page size set, so it starts at the top of the paper
  window.print()
}

export const receiptRows = (date, customer, lines, total) => [
  ['Date', date],
  ...lines,
  ['Total', `Rs ${total}`]
]

// Uploads the PDF and returns a WhatsApp link with the bill typed
export async function whatsappLink(number, message, rows) {
  const pdf = await makePdf(rows)
  const path = `${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}.pdf`
  const files = supabase.storage.from('receipts')
  const { error } = await files.upload(path, pdf.output('blob'), { contentType: 'application/pdf' })
  if (error) throw error
  const details = rows.flatMap(r =>
    r.name ? [`${r.name}: ${r.qty} ${r.unit} = Rs ${r.amount}`]
      : Array.isArray(r) ? [r[0] === 'Total' ? `*Total: ${r[1]}*` : `${r[0]}: ${r[1]}`] : [])
  const text = [message, ...details, '', `PDF: ${files.getPublicUrl(path).data.publicUrl}`].join('\n')
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export async function sendPdf(number, message, rows) {
  const tab = window.open('', '_blank') // opened first so the browser does not block it
  try {
    tab.location = await whatsappLink(number, message, rows)
  } catch (e) {
    tab?.close()
    alert('Could not send: ' + e.message)
  }
}