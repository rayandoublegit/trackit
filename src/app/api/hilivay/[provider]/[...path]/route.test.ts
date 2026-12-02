import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const fetchMock = vi.fn()
const TOKEN = 'relay-token-123'

const call = (provider: string, path: string[], init: { auth?: string | null; query?: string; headers?: Record<string, string> } = {}) => {
  const headers = new Headers(init.headers)
  const auth = init.auth === undefined ? `Bearer ${TOKEN}` : init.auth
  if (auth !== null) headers.set('authorization', auth)
  const req = new Request(`http://x/api/hilivay/${provider}/${path.join('/')}${init.query ?? ''}`, { headers })
  return GET(req, { params: Promise.resolve({ provider, path }) })
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response('{"data":[]}', { status: 200, headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('HILIVAY_RELAY_TOKEN', TOKEN)
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
  vi.stubEnv('WHOP_API_KEY', 'whop_test_x')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('GET /api/hilivay/[provider]/[...path]', () => {
  it('404 sans HILIVAY_RELAY_TOKEN, même avec un en-tête', async () => {
    vi.stubEnv('HILIVAY_RELAY_TOKEN', '')
    expect((await call('stripe', ['v1', 'subscriptions'], { auth: 'Bearer ' })).status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('401 : jeton faux de même longueur, absent, vide ou passé en paramètre ; jamais d’appel amont', async () => {
    const wrong = TOKEN.slice(0, -1) + 'X'
    expect((await call('stripe', ['v1', 'subscriptions'], { auth: `Bearer ${wrong}` })).status).toBe(401)
    expect((await call('stripe', ['v1', 'subscriptions'], { auth: null })).status).toBe(401)
    expect((await call('stripe', ['v1', 'subscriptions'], { auth: 'Bearer ' })).status).toBe(401)
    expect((await call('stripe', ['v1', 'subscriptions'], { auth: null, query: `?token=${TOKEN}` })).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('401 avant tout contrôle de chemin (pas d’énumération sans jeton)', async () => {
    expect((await call('stripe', ['v1', 'charges'], { auth: null })).status).toBe(401)
  })

  it('404 hors liste blanche ou clé du prestataire absente', async () => {
    expect((await call('stripe', ['v1', 'charges'])).status).toBe(404)
    expect((await call('stripe', ['v1', 'subscriptions', '..', 'charges'])).status).toBe(404)
    expect((await call('gitlab', ['x'])).status).toBe(404)
    vi.stubEnv('WHOP_API_KEY', '')
    expect((await call('whop', ['api', 'v1', 'memberships'])).status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('Stripe : GET amont avec la clé de l’app, requête et Stripe-Version transmises, seuls en-têtes', async () => {
    const res = await call('stripe', ['v1', 'balance_transactions'], {
      query: '?limit=100&created[gte]=1700000000&expand[]=data.source',
      headers: { 'stripe-version': '2024-06-20', cookie: 'a=b', 'x-forwarded-for': '1.2.3.4' },
    })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"data":[]}')
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.stripe.com/v1/balance_transactions?limit=100&created[gte]=1700000000&expand[]=data.source')
    expect(init.method).toBe('GET')
    expect(init.cache).toBe('no-store')
    expect(init.redirect).toBe('error')
    expect(Object.fromEntries(new Headers(init.headers))).toEqual({ authorization: 'Bearer sk_test_x', 'stripe-version': '2024-06-20' })
  })

  it('Whop : clé Whop, sans Stripe-Version', async () => {
    await call('whop', ['api', 'v1', 'memberships'], { query: '?company_id=biz_1&first=50', headers: { 'stripe-version': '2024-06-20' } })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.whop.com/api/v1/memberships?company_id=biz_1&first=50')
    expect(Object.fromEntries(new Headers(init.headers))).toEqual({ authorization: 'Bearer whop_test_x' })
  })

  it('statut amont non-2xx transmis tel quel (401, 403, 429)', async () => {
    for (const status of [401, 403, 429]) {
      fetchMock.mockResolvedValueOnce(new Response('{"error":{"type":"x"}}', { status }))
      const res = await call('stripe', ['v1', 'subscriptions'])
      expect(res.status).toBe(status)
      expect(await res.text()).toBe('{"error":{"type":"x"}}')
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  })

  it('amont injoignable → 502, sans détail', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const res = await call('stripe', ['v1', 'subscriptions'])
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'upstream_unreachable' })
  })
})
