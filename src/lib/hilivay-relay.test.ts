import { describe, expect, it } from 'vitest'
import { isAuthorized, resolveRelayTarget } from './hilivay-relay'

describe('resolveRelayTarget', () => {
  it('chemins autorisés → URL amont sans requête', () => {
    expect(resolveRelayTarget('stripe', ['v1', 'balance_transactions'])).toBe('https://api.stripe.com/v1/balance_transactions')
    expect(resolveRelayTarget('stripe', ['v1', 'subscriptions'])).toBe('https://api.stripe.com/v1/subscriptions')
    expect(resolveRelayTarget('whop', ['api', 'v1', 'payments'])).toBe('https://api.whop.com/api/v1/payments')
    expect(resolveRelayTarget('whop', ['api', 'v1', 'memberships'])).toBe('https://api.whop.com/api/v1/memberships')
  })

  it('tout le reste → null', () => {
    expect(resolveRelayTarget('stripe', ['v1', 'charges'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', 'subscriptions', '..', 'charges'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', '%2e%2e'])).toBeNull()
    expect(resolveRelayTarget('gitlab', ['x'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', 'subscriptions', ''])).toBeNull()
  })

  it('pièges d’encodage et de découpage → null', () => {
    expect(resolveRelayTarget('stripe', ['v1/subscriptions'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', 'subscriptions', 'sub_1'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', '.', 'subscriptions'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['', 'v1', 'subscriptions'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1', 'subscriptions%2F..'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['v1\\subscriptions'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['V1', 'subscriptions'])).toBeNull()
    expect(resolveRelayTarget('whop', ['v1', 'balance_transactions'])).toBeNull()
    expect(resolveRelayTarget('stripe', ['api', 'v1', 'payments'])).toBeNull()
    expect(resolveRelayTarget('constructor', ['x'])).toBeNull()
    expect(resolveRelayTarget('__proto__', ['x'])).toBeNull()
    expect(resolveRelayTarget('stripe', [])).toBeNull()
  })
})

describe('isAuthorized', () => {
  it('jeton exact seulement', () => {
    expect(isAuthorized('Bearer abc', 'abc')).toBe(true)
    expect(isAuthorized('Bearer abd', 'abc')).toBe(false)
    expect(isAuthorized(null, 'abc')).toBe(false)
    expect(isAuthorized('Bearer ', '')).toBe(false)
    expect(isAuthorized('Bearer abc', undefined)).toBe(false)
  })

  it('schéma et longueur stricts', () => {
    expect(isAuthorized('abc', 'abc')).toBe(false)
    expect(isAuthorized('Basic abc', 'abc')).toBe(false)
    expect(isAuthorized('Bearer abcd', 'abc')).toBe(false)
    expect(isAuthorized('Bearer ab', 'abc')).toBe(false)
    expect(isAuthorized('Bearer  abc', 'abc')).toBe(false)
  })
})
