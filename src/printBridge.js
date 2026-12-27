const STORAGE_KEY = 'printBridgeConfig'

const isMobileBrowser = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
const isLoopbackUrl = url => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url)

export function defaultBridgeUrl() {
  return isMobileBrowser() ? '' : 'http://127.0.0.1:9100'
}

export function getBridgeConfig() {
  const defaults = {
    url: defaultBridgeUrl(),
    token: '',
    deviceId: '',
    deviceName: '',
    bridgeId: '',
    knownIps: [],
    lastPort: 9100,
    enabled: true,
    paperMm: 80,
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return defaults
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export function saveBridgeConfig(patch) {
  const next = { ...getBridgeConfig(), ...patch }
  if (typeof next.url === 'string') {
    next.url = next.url.trim().replace(/\/+$/, '')
    try {
      const parsed = new URL(next.url)
      if (parsed.port) next.lastPort = Number(parsed.port)
    } catch {
      // ignore invalid partial URL while typing
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event('print-bridge-config'))
  return next
}

export function clearBridgePairing() {
  return saveBridgeConfig({ token: '', deviceId: '', deviceName: '', bridgeId: '' })
}

async function rawFetch(url, { method = 'GET', headers = {}, body, timeoutMs = 8000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const fetchOpts = {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: controller.signal,
  }
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    fetchOpts.targetAddressSpace = isLoopbackUrl(url) ? 'loopback' : 'local'
  }
  try {
    return await fetch(url, fetchOpts)
  } finally {
    clearTimeout(timer)
  }
}

async function verifyCandidateBridge(candidateUrl, token, expectedBridgeId) {
  try {
    const res = await rawFetch(`${candidateUrl}/bridge/identity`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 350,
    })
    if (!res.ok) return null
    const info = await res.json()
    if (expectedBridgeId && info.bridge_id && info.bridge_id !== expectedBridgeId) {
      return null
    }
    return { url: candidateUrl, info }
  } catch {
    return null
  }
}

export async function discoverPairedBridge() {
  const cfg = getBridgeConfig()
  if (!cfg.token || !cfg.url || isLoopbackUrl(cfg.url)) return null

  let parsed
  try {
    parsed = new URL(cfg.url)
  } catch {
    return null
  }

  const port = Number(cfg.lastPort || parsed.port || 9100)
  const knownCandidates = []
  for (const ip of cfg.knownIps || []) {
    if (ip && ip !== '127.0.0.1') {
      const candidate = `http://${ip}:${port}`
      if (candidate !== cfg.url) knownCandidates.push(candidate)
    }
  }

  // Fast path: check previously known adapter IPs first (<350ms) before scanning /24
  if (knownCandidates.length) {
    const fastResults = await Promise.all(
      knownCandidates.map(u => verifyCandidateBridge(u, cfg.token, cfg.bridgeId))
    )
    const fastHit = fastResults.find(Boolean)
    if (fastHit) {
      saveBridgeConfig({
        url: fastHit.url,
        bridgeId: fastHit.info.bridge_id || cfg.bridgeId,
        knownIps: fastHit.info.usable_ips || cfg.knownIps,
      })
      return fastHit.url
    }
  }

  const seen = new Set([cfg.url, ...knownCandidates])
  const candidates = []
  const parts = parsed.hostname.split('.')
  if (parts.length === 4 && parts.every(p => /^\d+$/.test(p))) {
    const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`
    for (let host = 1; host <= 254; host += 1) {
      const candidate = `http://${prefix}.${host}:${port}`
      if (!seen.has(candidate)) candidates.push(candidate)
    }
  }

  const BATCH_SIZE = 32
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE)
    const results = await Promise.all(
      batch.map(u => verifyCandidateBridge(u, cfg.token, cfg.bridgeId))
    )
    const hit = results.find(Boolean)
    if (hit) {
      saveBridgeConfig({
        url: hit.url,
        bridgeId: hit.info.bridge_id || cfg.bridgeId,
        knownIps: hit.info.usable_ips || cfg.knownIps,
      })
      return hit.url
    }
  }
  return null
}

async function bridgeFetch(path, { method = 'GET', body, timeoutMs = 8000, auth = true, baseUrl, allowRediscover = true } = {}) {
  const cfg = getBridgeConfig()
  const root = (baseUrl ?? cfg.url ?? '').trim().replace(/\/+$/, '')
  if (!root) {
    throw new Error(
      isMobileBrowser()
        ? 'Bridge LAN URL is not configured. Scan the pairing QR on the PC Dashboard once.'
        : 'Print Bridge URL is not configured.'
    )
  }
  if (isMobileBrowser() && isLoopbackUrl(root)) {
    throw new Error('Mobile devices cannot use localhost. Scan the PC Dashboard QR code to pair.')
  }

  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth) {
    if (!cfg.token) {
      throw new Error('This device is not paired with Shakoria Print Bridge. Pair it in Dashboard → Print Bridge.')
    }
    headers['Authorization'] = `Bearer ${cfg.token}`
  }

  let res
  try {
    res = await rawFetch(`${root}${path}`, { method, headers, body, timeoutMs })
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Print Bridge request timed out. Use Retry Print to avoid duplicate printing.')
      timeoutErr.isTimeout = true
      throw timeoutErr
    }
    // If PC's DHCP IP changed on shop Wi-Fi, automatically rediscover the paired PC and retry
    if (allowRediscover && auth && !baseUrl && !isLoopbackUrl(root)) {
      const newRoot = await discoverPairedBridge()
      if (newRoot) {
        return bridgeFetch(path, { method, body, timeoutMs, auth, baseUrl: newRoot, allowRediscover: false })
      }
    }
    throw new Error(
      `Cannot reach Print Bridge at ${root}. Make sure the bridge is running and Local Network Access is allowed.`
    )
  }

  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!res.ok) {
    const detail = data?.detail || data?.message || text || `HTTP ${res.status}`
    const apiErr = new Error(detail)
    apiErr.status = res.status
    throw apiErr
  }

  return data
}

export async function checkBridgeHealth(baseUrl) {
  const data = await bridgeFetch('/health', { auth: false, timeoutMs: 4000, baseUrl })
  if (Array.isArray(data?.usable_ips)) {
    saveBridgeConfig({ knownIps: data.usable_ips.map(i => i.ip).filter(Boolean) })
  }
  return data
}

export function listBridgePrinters() {
  return bridgeFetch('/printers', { auth: true, timeoutMs: 5000 })
}

export function requestLocalPairingCode(label = 'POS Device', baseUrl) {
  return bridgeFetch('/pair/code', {
    method: 'POST',
    auth: false,
    body: { label },
    timeoutMs: 5000,
    baseUrl,
  })
}

export async function pairBridgeDevice(pairingCode, deviceName, baseUrl) {
  const deviceType = isMobileBrowser() ? 'mobile' : 'desktop'
  const data = await bridgeFetch('/pair', {
    method: 'POST',
    auth: false,
    body: {
      pairing_code: String(pairingCode).trim(),
      device_name: deviceName || (isMobileBrowser() ? 'Mobile POS' : 'Desktop Chrome POS'),
      device_type: deviceType,
    },
    timeoutMs: 6000,
    baseUrl,
  })
  saveBridgeConfig({
    ...(baseUrl ? { url: baseUrl } : {}),
    token: data.token,
    deviceId: data.device_id,
    deviceName: data.device_name,
    bridgeId: data.bridge_id || '',
  })
  return data
}

export async function consumePairingParamsFromUrl() {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const pairUrl = params.get('pair_url')
  const pairCode = params.get('pair_code')
  if (!pairUrl || !pairCode) return null

  // Immediately strip pairing code from URL bar so it is never bookmarked or logged
  params.delete('pair_url')
  params.delete('pair_code')
  const cleanSearch = params.toString()
  const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`
  window.history.replaceState({}, '', cleanUrl)

  return pairBridgeDevice(pairCode, isMobileBrowser() ? 'Mobile POS' : 'Desktop Chrome POS', pairUrl)
}

export function submitPrintJob({
  idempotencyKey,
  imageBase64,
  receiptNo = '',
  source = 'billing',
  paperWidthMm = 80,
  copies = 1,
}) {
  return bridgeFetch('/print', {
    method: 'POST',
    auth: true,
    timeoutMs: 15000,
    body: {
      idempotency_key: idempotencyKey,
      image_base64: imageBase64,
      receipt_no: receiptNo,
      source,
      paper_width_mm: Number(paperWidthMm) || 80,
      copies,
    },
  })
}

export function retryBridgeJob(jobId) {
  return bridgeFetch(`/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST',
    auth: true,
    timeoutMs: 15000,
  })
}

export function getBridgeJob(jobId) {
  return bridgeFetch(`/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    auth: true,
    timeoutMs: 5000,
  })
}
