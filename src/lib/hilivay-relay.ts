// Relais Hilivay (lecture seule) : fonctions pures du route handler `app/api/hilivay/[provider]/[...path]`.
// Autonome (aucun import de l'app) : copié tel quel dans les autres SaaS du Portfolio Hilivay.
import { createHash, timingSafeEqual } from 'node:crypto'

/** Seuls chemins amont joignables : 2 par prestataire, en GET. Tout le reste → null (404). */
const UPSTREAMS: Record<string, { base: string; paths: readonly string[] }> = {
  stripe: { base: 'https://api.stripe.com', paths: ['v1/balance_transactions', 'v1/subscriptions'] },
  whop: { base: 'https://api.whop.com', paths: ['api/v1/payments', 'api/v1/memberships'] },
}

/** Segment refusé : vide, `.`, `..`, ou contenant `/`, `\` ou `%` (après le décodage de Next : rien d'encodé deux fois). */
const isUnsafeSegment = (s: unknown) => typeof s !== 'string' || s === '' || s === '.' || s === '..' || /[/\\%]/.test(s)

/** URL amont (sans requête) si `provider` + `path` désignent exactement un chemin autorisé, sinon null. */
export function resolveRelayTarget(provider: string, path: string[]): string | null {
  if (!Object.prototype.hasOwnProperty.call(UPSTREAMS, provider)) return null
  if (!Array.isArray(path) || path.length === 0 || path.some(isUnsafeSegment)) return null
  const { base, paths } = UPSTREAMS[provider]
  const joined = path.join('/')
  return paths.includes(joined) ? `${base}/${joined}` : null
}

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest()

/**
 * `Authorization: Bearer <token>` exact. Comparaison à temps constant sur les empreintes SHA-256 (longueur fixe) :
 * ni le contenu ni la longueur du jeton ne fuient. Jeton attendu vide ou absent → toujours refusé.
 */
export function isAuthorized(header: string | null, token: string | undefined): boolean {
  if (!token || !header || !header.startsWith('Bearer ')) return false
  return timingSafeEqual(digest(header.slice('Bearer '.length)), digest(token))
}
