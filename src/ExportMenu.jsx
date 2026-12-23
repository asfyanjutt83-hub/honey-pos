import { useRef, useState } from 'react'

export default function ExportMenu({ onCsv, onPdf }) {
  const [open, setOpen] = useState(false)
  const timer = useRef(null)

  const enter = () => {
    clearTimeout(timer.current)
  }

  const leave = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(false), 180)
  }

  return (
    <div
      className={`export-wrap ${open ? 'open' : ''}`}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <button type="button" className={open ? 'primary' : ''} onClick={() => setOpen(v => !v)}>
        Export
      </button>
      <div className="export-opts">
        <button type="button" onClick={() => { setOpen(false); onCsv() }}>CSV</button>
        <button type="button" onClick={() => { setOpen(false); onPdf() }}>PDF</button>
      </div>
    </div>
  )
}
