import { isAuthorized, resolveRelayTarget } from '@/lib/hilivay-relay'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ provider: string; path: string[] }> }

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' }
const fail = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: HEADERS })

/**
 * Relais en lecture seule pour le Portfolio Hilivay : `GET /api/hilivay/stripe|whop/<chemin autorisé>?<requête>` avec
 * `Authorization: Bearer <HILIVAY_RELAY_TOKEN>`. Rejoue le GET chez Stripe/Whop avec la clé de l'app (qui ne sort jamais
 * d'ici), la requête telle quelle et le seul en-tête `Stripe-Version` ; renvoie statut et corps amont, sans cache.
 * Jeton non configuré → 404 ; jeton faux ou absent → 401 ; chemin hors liste blanche ou clé absente → 404.
 * Rien n'est journalisé (ni corps, ni jeton, ni clé).
 */
export async function GET(req: Request, { params }: Ctx) {
  const token = process.env.HILIVAY_RELAY_TOKEN?.trim()
  if (!token) return fail(404, 'not_found')
  if (!isAuthorized(req.headers.get('authorization'), token)) return fail(401, 'unauthorized')
  const { provider, path } = await params
  const target = resolveRelayTarget(provider, path)
  if (!target) return fail(404, 'not_found')
  const key = (provider === 'stripe' ? process.env.STRIPE_SECRET_KEY : process.env.WHOP_API_KEY)?.trim()
  if (!key) return fail(404, 'not_found')
  const headers: Record<string, string> = { authorization: `Bearer ${key}` }
  const version = req.headers.get('stripe-version')
  if (provider === 'stripe' && version) headers['stripe-version'] = version
  try {
    // `redirect: 'error'` : la clé ne suit jamais une redirection.
    const upstream = await fetch(target + new URL(req.url).search, { method: 'GET', headers, cache: 'no-store', redirect: 'error' })
    const body = [204, 205, 304].includes(upstream.status) ? null : await upstream.text()
    return new Response(body, { status: upstream.status, headers: HEADERS })
  } catch {
    return fail(502, 'upstream_unreachable')
  }
}
