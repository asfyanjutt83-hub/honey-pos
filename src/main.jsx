import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

document.head.insertAdjacentHTML('beforeend', '<link rel="manifest" href="/manifest.webmanifest">')
document.title = 'SHAKORIA DAWAKHANA POS'
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
}