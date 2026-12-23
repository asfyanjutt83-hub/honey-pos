// Downloads a list of objects as a file that opens in Excel
export function exportCsv(name, rows) {
  if (!rows.length) return alert('Nothing to export')
  const cell = v => `"${String(v ?? '').replace(/^([=+@])/, "'$1").replaceAll('"', '""')}"`
  const head = Object.keys(rows[0])
  const text = [head, ...rows.map(r => head.map(k => r[k]))].map(line => line.map(cell).join(',')).join('\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }))
  link.download = `${name}-${new Date().toLocaleDateString('en-CA')}.csv`
  link.click()
}