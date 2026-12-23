import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'
import { supabase } from './App'

// A row is a text, or [left, right]. Drawn as a picture so Urdu shows correctly.
export async function makePdf(rows, width = 80) {
  let pdf
  for (let from = 0; from < rows.length; from += 30) {
    const box = document.createElement('div')
    box.style.cssText = `position:fixed;left:-9999px;top:0;width:${width * 4}px;padding:16px;background:#fff;color:#000;font:14px Arial`
    for (const row of ['Shakoria Dawa Khana', ...rows.slice(from, from + 30)]) {
      const line = document.createElement('div')
      line.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px dashed #999'
      for (const text of [].concat(row)) {
        const part = document.createElement('span')
        part.textContent = text
        line.append(part)
      }
      box.append(line)
    }
    document.body.append(box)
    const canvas = await html2canvas(box, { scale: 2 })
    box.remove()
    const height = canvas.height * width / canvas.width
    const side = width > height ? 'l' : 'p'
    if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [width, height], orientation: side })
    else pdf.addPage([width, height], side)
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height)
  }
  return pdf
}

export const receiptRows = (date, customer, lines, total) => [
  date, customer || 'Walk-in',
  ...lines.map(l => [`${l.name} (${l.qty} ${l.unit})`, `Rs ${l.amount}`]),
  ['Total', `Rs ${total}`], 'Shukriya!'
]

// Uploads the PDF privately and opens WhatsApp with its link
export async function sendPdf(number, message, rows) {
  const tab = window.open('', '_blank') // opened first so the browser does not block it
  try {
    const pdf = await makePdf(rows)
    const path = `${crypto.randomUUID()}.pdf`
    const files = supabase.storage.from('receipts')
    const up = await files.upload(path, pdf.output('blob'), { contentType: 'application/pdf' })
    if (up.error) throw up.error
    const { data, error } = await files.createSignedUrl(path, 60 * 60 * 24 * 365)
    if (error) throw error
    tab.location = `https://wa.me/${number}?text=${encodeURIComponent(`${message}\n${data.signedUrl}`)}`
  } catch (e) {
    tab?.close()
    alert('Could not send PDF: ' + e.message)
  }
}