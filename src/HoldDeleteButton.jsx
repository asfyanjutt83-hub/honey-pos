import { useRef, useState } from 'react'

function playTrashSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    // Short descending "crumple/drop" tone + filtered noise burst
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(240, now)
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.16)
    gain.gain.setValueAtTime(0.18, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.18)

    const bufSize = Math.floor(ctx.sampleRate * 0.12)
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize)
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 900
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.12, now)
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    noise.connect(filter)
    filter.connect(nGain)
    nGain.connect(ctx.destination)
    noise.start(now)
    setTimeout(() => ctx.close().catch(() => {}), 300)
  } catch {
    // ignore audio errors if blocked
  }
}

export default function HoldDeleteButton({ onDelete, label = 'Delete' }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(null)

  function start() {
    clearTimeout(timer.current)
    setHolding(true)
    timer.current = setTimeout(() => {
      setHolding(false)
      playTrashSound()
      onDelete()
    }, 900)
  }

  function cancel() {
    clearTimeout(timer.current)
    setHolding(false)
  }

  return (
    <button
      type="button"
      className={`hold-del ${holding ? 'holding' : ''}`}
      title="Hold to delete"
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
    >
      <span className="hold-fill" />
      <span className="hold-text">{holding ? 'Hold...' : label}</span>
    </button>
  )
}
