import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'
import QRCode from 'qrcode'
import { getBridgeConfig, submitPrintJob } from './printBridge'

// Default shop details (overridden by Admin Dashboard shop_settings if saved)
const DEFAULT_SHOP = {
  name: 'SHAKORIA DAWAKHANA POS',
  tag: 'Pure Golden Honey & Herbal Products',
  tag_ur: 'خالص شہد اور قدرتی جڑی بوٹیاں',
  address: 'Canal Road, Tahta Pull, Street No. 19, Farooqabad, Faisalabad',
  phone: '+92 323 7284877',
  thanks_en: 'Shukriya! Phir tashreef laye.',
  thanks_ur: 'شکریہ ! پھر تشریف لائیے۔',
  qr_url: 'https://pure-golden-honey.ai.studio/',
  qr_label_en: 'Scan to visit our online store',
  qr_label_ur: 'آن لائن اسٹور کے لیے اسکین کریں',
  footer: 'Cash on delivery available all over Pakistan',
  public_url: import.meta.env.VITE_PUBLIC_URL || '',
  delivery_fee: 250,
  tcs_slip: true,
  paper_mm: 80
}

export function getShop() {
  try {
    const saved = JSON.parse(localStorage.getItem('shopSettings') || 'null')
    if (!saved) return DEFAULT_SHOP
    const clean = Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== null && v !== undefined))
    return { ...DEFAULT_SHOP, ...clean }
  } catch {
    return DEFAULT_SHOP
  }
}

const RULE = 'border-top:1.5px solid #000;margin:6px 0'
const THICK = 'border-top:2px solid #000;margin:6px 0'
const COLUMNS = 'display:grid;grid-template-columns:1fr 44px 48px 58px;gap:4px;text-align:right;padding:3px 0;align-items:start'
const URDU_FONT = '"Jameel Noori Nastaleeq","Noto Nastaliq Urdu","Noto Naskh Arabic",Tahoma,Arial,sans-serif'

function el(text, css) {
  const node = document.createElement('div')
  node.textContent = text
  node.style.cssText = css
  return node
}

function htmlNode(markup, css = '') {
  const node = document.createElement('div')
  node.innerHTML = markup
  if (css) node.style.cssText = css
  return node
}

const EMBLEM_SVG = `
<svg width="48" height="40" viewBox="0 0 64 52" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M18 46C9 39 7 25 13 14" stroke="#000" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M46 46C55 39 57 25 51 14" stroke="#000" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M32 34C32 22 25 12 16 11C16 21 22 30 32 34Z" fill="#000"/>
  <path d="M32 30C32 18 39 8 48 6C48 16 42 25 32 30Z" fill="#000"/>
  <path d="M32 32V44" stroke="#000" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M41 33C41 33 46 39 46 43C46 45.8 43.8 48 41 48C38.2 48 36 45.8 36 43C36 39 41 33 41 33Z" fill="#000"/>
</svg>`

const PIN_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="#000" style="flex-shrink:0;vertical-align:middle"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`
const PHONE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="#000" style="flex-shrink:0;vertical-align:middle"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z"/></svg>`

function qr(url) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' })
  const size = modules.size
  let rects = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules.get(y, x)) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`
    }
  }
  const frame = el('', 'display:inline-block;border:2px solid #000;border-radius:8px;padding:6px;margin:8px auto 4px;background:#fff;line-height:0')
  frame.innerHTML = `<svg width="96" height="96" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#000">${rects}</g></svg>`
  return frame
}

function columns(cells, css = '') {
  const line = el('', COLUMNS + ';' + css)
  cells.forEach((cell, i) => {
    const align = i ? 'text-align:right;white-space:nowrap' : 'text-align:left'
    line.append(el(String(cell), align))
  })
  return line
}

// Monochrome pure-black receipt design used for both thermal printer and PDF
function slip(rows) {
  const SHOP = getShop()
  const box = el('', 'width:272px;margin:0 auto;padding:8px 6px;background:#fff;color:#000;font:12.5px/1.4 Arial,sans-serif;text-align:center')

  // Header emblem + Shop name + Outlined pill tagline + Crisp Urdu tagline (no extra side lines)
  box.append(
    htmlNode(EMBLEM_SVG, 'line-height:0;margin:2px 0'),
    el(SHOP.name.toUpperCase(), 'font:700 20px/1.15 Georgia,"Times New Roman",serif;letter-spacing:0.5px;margin-top:2px'),
    ...(SHOP.tag ? [el(SHOP.tag, 'display:inline-block;border:1.5px solid #000;color:#000;font-size:10.5px;font-weight:700;padding:2px 10px;border-radius:99px;margin:4px auto 2px')] : []),
    ...(SHOP.tag_ur ? [el(SHOP.tag_ur, `font-family:${URDU_FONT};font-size:13px;font-weight:700;line-height:1.6;margin:2px 0;direction:rtl`)] : [])
  )

  const hasItems = rows.some(r => r && typeof r === 'object' && !Array.isArray(r) && r.name)
  let inItems = false
  let subtotal = 0
  let discount = 0
  let delivery = 0

  for (const row of rows) {
    if (row && typeof row === 'object' && !Array.isArray(row) && row.name) {
      if (!inItems) {
        box.append(
          el('', RULE),
          columns(['Item', 'Qty', 'Rate', 'Amount'], 'font-weight:700'),
          el('', RULE)
        )
      }
      inItems = true
      const unit = row.unit === 'piece' ? 'pc' : row.unit
      const rate = Math.round((row.amount / row.qty) * 100) / 100
      subtotal += Number(row.amount) || 0
      box.append(columns([
        row.name,
        `${Number(row.qty)} ${unit}`,
        rate.toLocaleString('en-PK'),
        Number(row.amount).toLocaleString('en-PK')
      ], 'font-size:12.5px;padding:3px 0'))
    } else if (Array.isArray(row)) {
      if (row[0] === '__discount') {
        discount = Number(row[1]) || 0
        continue
      }
      if (row[0] === '__delivery') {
        delivery = Number(row[1]) || 0
        continue
      }
      const isTotal = row[0] === 'Total'
      if (isTotal) {
        if (hasItems) {
          const roundedSub = Math.round(subtotal * 100) / 100
          box.append(el('', RULE))
          const subRow = el('', 'display:flex;justify-content:space-between;align-items:baseline;padding:2px 0;font-size:12.5px')
          subRow.append(el('Subtotal', 'font-weight:700'), el(`Rs. ${roundedSub.toLocaleString('en-PK')}`, 'font-weight:700'))
          box.append(subRow)

          if (delivery > 0) {
            const delRow = el('', 'display:flex;justify-content:space-between;align-items:baseline;padding:2px 0;font-size:12.5px')
            delRow.append(el('Delivery Charges', 'font-weight:700'), el(`Rs. ${delivery.toLocaleString('en-PK')}`, 'font-weight:700'))
            box.append(delRow)
          }

          if (discount > 0) {
            const discRow = el('', 'display:flex;justify-content:space-between;align-items:baseline;padding:2px 0;font-size:12.5px')
            discRow.append(el('Discount', 'font-weight:700'), el(`- Rs. ${discount.toLocaleString('en-PK')}`, 'font-weight:700'))
            box.append(discRow)
          }
        }
        box.append(el('', THICK))
        const totalText = String(row[1]).replace(/^Rs\.?\s*/i, 'Rs. ')
        const totalLine = el('', 'display:flex;justify-content:space-between;align-items:center;padding:4px 0;font-size:17px;font-weight:700')
        totalLine.append(
          el('TOTAL', 'font-size:17px;font-weight:700'),
          el(totalText, 'font-size:19px;font-weight:700')
        )
        box.append(totalLine, el('', THICK))
      } else {
        const line = el('', 'display:flex;justify-content:space-between;gap:10px;text-align:left;padding:1.5px 0;font-size:12px')
        line.append(el(`${row[0]}:`, 'font-weight:700;min-width:68px'), el(String(row[1]), 'text-align:right;font-weight:700;flex:1'))
        box.append(line)
      }
    } else if (row) {
      box.append(el(String(row), 'padding:2px 0;font-size:12px'))
    }
  }

  // Bilingual Thank You + Address + Phone + QR (no extra side lines)
  box.append(
    ...(SHOP.thanks_en ? [el(SHOP.thanks_en, 'font:italic 700 13px/1.3 Arial,sans-serif;margin-top:6px')] : []),
    ...(SHOP.thanks_ur ? [el(SHOP.thanks_ur, `font-family:${URDU_FONT};font-size:14px;font-weight:700;line-height:1.6;margin-bottom:4px;direction:rtl`)] : []),
    htmlNode(`${PIN_SVG} <span>${SHOP.address}</span>`, 'display:flex;align-items:center;justify-content:center;gap:5px;font-size:11px;line-height:1.35;margin:3px 0'),
    htmlNode(`${PHONE_SVG} <span>${SHOP.phone}</span>`, 'display:flex;align-items:center;justify-content:center;gap:5px;font-size:13.5px;font-weight:700;margin:3px 0')
  )

  const qrUrl = SHOP.qr_url || DEFAULT_SHOP.qr_url
  box.append(
    qr(qrUrl),
    ...(SHOP.qr_label_en ? [el(SHOP.qr_label_en, 'font-size:11px;font-weight:700;margin-top:2px')] : []),
    ...(SHOP.qr_label_ur ? [el(SHOP.qr_label_ur, `font-family:${URDU_FONT};font-size:12px;font-weight:700;line-height:1.6;direction:rtl`)] : []),
    el('POS System by AMB Enterprise', 'font-size:10px;font-weight:700;margin-top:6px;padding-top:4px;border-top:1px dashed #000')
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
    const canvas = await html2canvas(box, { scale: 3, backgroundColor: '#ffffff' })
    box.remove()
    const height = (canvas.height * width) / canvas.width
    const side = width > height ? 'l' : 'p'
    if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [width, height], orientation: side })
    else pdf.addPage([width, height], side)
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height)
  }
  return pdf
}

// Small TCS parcel slip for Online orders
function tcsSlip(rows, customerPhone = '') {
  const SHOP = getShop()
  const box = el('', 'width:272px;margin:0 auto;padding:6px;background:#fff;color:#000;font:12px/1.35 Arial,sans-serif;text-align:left')
  box.append(
    el('TCS PARCEL SLIP', 'text-align:center;font-size:15px;font-weight:700;border:2px solid #000;padding:3px 6px;margin-bottom:4px'),
    el(SHOP.name, 'text-align:center;font-size:11px;font-weight:700;margin-bottom:4px'),
    el('', THICK)
  )

  const meta = (label, val) => {
    const row = el('', 'display:flex;justify-content:space-between;gap:8px;padding:1.5px 0')
    row.append(el(`${label}:`, 'font-weight:700'), el(String(val), 'text-align:right;font-weight:700'))
    return row
  }

  let totalText = ''
  const items = []
  for (const r of rows) {
    if (r && typeof r === 'object' && !Array.isArray(r) && r.name) {
      const unit = r.unit === 'piece' ? 'pc' : r.unit
      items.push(`${r.name} × ${Number(r.qty)} ${unit}`)
    } else if (Array.isArray(r)) {
      if (r[0] === 'Total') totalText = String(r[1]).replace(/^Rs\.?\s*/i, 'Rs. ')
      else if (r[0] === 'Receipt' || r[0] === 'Date' || r[0] === 'Customer') box.append(meta(r[0], r[1]))
    }
  }
  if (customerPhone) box.append(meta('Mobile', customerPhone))
  if (items.length) {
    box.append(el('', RULE), el('Items:', 'font-weight:700;margin-bottom:2px'), el(items.join(', '), 'font-size:11.5px'))
  }
  box.append(
    el('', THICK),
    el(`COD AMOUNT: ${totalText}`, 'text-align:center;font-size:16px;font-weight:700;padding:3px 0'),
    el('', THICK),
    el(`From: ${SHOP.phone}`, 'text-align:center;font-size:11px;font-weight:700')
  )
  return box
}

function runPrintJob(box, paperMm) {
  document.querySelector('.slip')?.remove()
  document.getElementById('slip-page')?.remove()
  const contentMm = Math.max(48, paperMm - 8)
  box.style.width = `${contentMm}mm`
  box.style.position = 'fixed'
  box.style.left = '-9999px'
  box.style.top = '0'
  document.body.append(box)
  const heightMm = Math.ceil((box.getBoundingClientRect().height * 25.4) / 96) + 6
  box.style.position = ''
  box.style.left = ''
  box.style.top = ''
  box.className = 'slip'

  const style = document.createElement('style')
  style.id = 'slip-page'
  style.textContent = `@media print { @page { size: ${paperMm}mm ${heightMm}mm; margin: 0; } body > .slip { width: ${contentMm}mm !important; } }`
  document.head.append(style)
  window.print()
}

async function renderBoxToPng(box, paperMm = Number(getShop().paper_mm) || 80) {
  // Render at exact 2x CSS width so 80mm -> 576px and 58mm -> 384px with 1:1 pixel alignment
  const cssWidth = paperMm <= 60 ? 192 : 288
  box.style.width = `${cssWidth}px`
  box.style.position = 'fixed'
  box.style.left = '-9999px'
  box.style.top = '0'
  document.body.append(box)
  try {
    if (document.fonts?.ready) await document.fonts.ready
    const canvas = await html2canvas(box, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    })
    return canvas.toDataURL('image/png')
  } finally {
    box.remove()
  }
}

export async function renderReceiptPng(rows, paperMm = Number(getShop().paper_mm) || 80) {
  return renderBoxToPng(slip(rows), paperMm)
}

export async function printTcsSlipSilent(rows, phone = '', { receiptNo = '', idempotencyKey } = {}) {
  const cfg = getBridgeConfig()
  if (!cfg.enabled) {
    printTcsSlip(rows, phone)
    return { mode: 'dialog', job: null }
  }
  const paperMm = Number(getShop().paper_mm || cfg.paperMm || 80)
  const imageBase64 = await renderBoxToPng(tcsSlip(rows, phone), paperMm)
  const key = idempotencyKey || `tcs-${receiptNo || 'slip'}-${crypto.randomUUID()}`
  const job = await submitPrintJob({
    idempotencyKey: key,
    imageBase64,
    receiptNo,
    source: 'billing',
    paperWidthMm: paperMm,
  })
  if (job.status === 'failed') {
    const err = new Error(job.error_message || 'Printer failed to print TCS slip.')
    err.job = job
    throw err
  }
  return { mode: 'bridge', job }
}

export async function printReceiptSilent(
  rows,
  { tcs = false, phone = '', receiptNo = '', source = 'billing', idempotencyKey } = {}
) {
  const cfg = getBridgeConfig()
  if (!cfg.enabled) {
    printReceipt(rows, { tcs, phone })
    return { mode: 'dialog', job: null }
  }
  const shop = getShop()
  const paperMm = Number(shop.paper_mm || cfg.paperMm || 80)
  const imageBase64 = await renderReceiptPng(rows, paperMm)
  const key = idempotencyKey || `${source}-${receiptNo || 'receipt'}-${crypto.randomUUID()}`
  const job = await submitPrintJob({
    idempotencyKey: key,
    imageBase64,
    receiptNo,
    source,
    paperWidthMm: paperMm,
  })
  if (job.status === 'failed') {
    const err = new Error(job.error_message || 'Printer failed to print receipt.')
    err.job = job
    throw err
  }
  if (tcs && shop.tcs_slip !== false) {
    await printTcsSlipSilent(rows, phone, { receiptNo, idempotencyKey: `${key}-tcs` })
  }
  return { mode: 'bridge', job }
}

export function printTcsSlip(rows, phone = '') {
  const shop = getShop()
  const paperMm = Number(shop.paper_mm) || 80
  runPrintJob(tcsSlip(rows, phone), paperMm)
}

export function printReceipt(rows, { tcs = false, phone = '' } = {}) {
  const shop = getShop()
  const paperMm = Number(shop.paper_mm) || 80
  const printTcs = Boolean(tcs && shop.tcs_slip !== false)

  if (printTcs) {
    let printedSecond = false
    const printSecond = () => {
      if (printedSecond) return
      printedSecond = true
      setTimeout(() => runPrintJob(tcsSlip(rows, phone), paperMm), 250)
    }
    window.addEventListener('afterprint', printSecond, { once: true })
  }

  runPrintJob(slip(rows), paperMm)
}

export const receiptRows = (dateInput, customer, lines, total, receiptNo = '', { discount = 0, delivery = 0 } = {}) => {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput)
  const validDate = !Number.isNaN(dt.getTime())
  const dateStr = validDate ? dt.toLocaleDateString('en-GB') : String(dateInput)
  const timeStr = validDate ? dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : ''
  return [
    ...(receiptNo ? [['Receipt', receiptNo]] : []),
    ['Date', dateStr],
    ...(timeStr ? [['Time', timeStr]] : []),
    ...(customer && customer !== 'Customer' ? [['Customer', customer]] : []),
    ...lines,
    ...(delivery > 0 ? [['__delivery', delivery]] : []),
    ...(discount > 0 ? [['__discount', discount]] : []),
    ['Total', `Rs. ${Number(total).toLocaleString('en-PK')}`]
  ]
}

// Returns a WhatsApp confirmation link with receipt text (no PDF link)
export async function whatsappLink(number, message, rows) {
  const details = rows.flatMap(r => {
    if (r && typeof r === 'object' && !Array.isArray(r) && r.name) {
      return [`${r.name}: ${r.qty} ${r.unit} = Rs ${r.amount}`]
    }
    if (!Array.isArray(r)) return typeof r === 'string' && r !== message ? [r] : []
    if (r[0] === '__delivery') return [`Delivery Charges: Rs ${r[1]}`]
    if (r[0] === '__discount') return [`Discount: -Rs ${r[1]}`]
    return [r[0] === 'Total' ? `*Total: ${r[1]}*` : `${r[0]}: ${r[1]}`]
  })
  const text = [message, ...details, '', getShop().footer].filter((v, i, a) => v !== '' || a[i - 1] !== '').join('\n')
  // PC goes straight to the chat in WhatsApp Web; phones open the WhatsApp app
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent)
  const query = `phone=${number}&text=${encodeURIComponent(text)}`
  return mobile ? `whatsapp://send?${query}` : `https://web.whatsapp.com/send?${query}`
}

export async function sendPdf(number, message, rows) {
  const url = await whatsappLink(number, message, rows)
  window.open(url, '_blank')
}

// Clean A4 table PDF (for Stock and Sales Reports — no receipt headers/QR)
export function exportTablePdf(title, subtitle, headers, rows, filename) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margin = 14
  const pageWidth = 210 - margin * 2
  const colWidths = headers.map(h => (h.width || 1 / headers.length) * pageWidth)
  let y = 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(title, margin, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(subtitle, margin, y)
  y += 7

  const drawHeader = () => {
    doc.setFillColor(20, 67, 47)
    doc.rect(margin, y, pageWidth, 8, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    let x = margin + 2
    headers.forEach((h, i) => {
      doc.text(h.label, x, y + 5.5)
      x += colWidths[i]
    })
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')
    y += 10
  }

  drawHeader()
  doc.setFontSize(9.5)

  for (const row of rows) {
    const wrapped = row.map((cell, i) => doc.splitTextToSize(String(cell ?? ''), colWidths[i] - 3))
    const lines = Math.max(...wrapped.map(w => w.length))
    const rowHeight = lines * 4.5 + 3
    if (y + rowHeight > 282) {
      doc.addPage()
      y = 16
      drawHeader()
    }
    let x = margin + 2
    wrapped.forEach((textLines, i) => {
      doc.text(textLines, x, y + 3.5)
      x += colWidths[i]
    })
    doc.setDrawColor(220, 228, 222)
    doc.line(margin, y + rowHeight - 1, margin + pageWidth, y + rowHeight - 1)
    y += rowHeight
  }

  doc.save(filename)
}
