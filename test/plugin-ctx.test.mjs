// Regression test: the host apply() must never touch an undeclared service via
// ctx.<name> — under Cordis' reflect proxy that throws "cannot get property X
// without inject" and kills the whole plugin tree at load. Optional services
// must be resolved with ctx.get('X'). This test fakes the proxy behaviour.
import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'

/** Fake Cordis ctx: property access to anything but builtins throws, like the reflect proxy. */
function fakeCtx(services) {
  const builtins = new Set(['logger', 'effect', 'get', 'fiber', 'name'])
  const target = {
    logger: { info() {}, warn() {} },
    get(name) { return services[name] },
    effect(fn, label) { const d = fn(); return d },
    fiber: { state: 0 },
  }
  return new Proxy(target, {
    get(t, prop) {
      if (typeof prop === 'symbol') return Reflect.get(t, prop)
      if (builtins.has(prop)) return Reflect.get(t, prop)
      throw new Error('cannot get property "' + String(prop) + '" without inject')
    },
  })
}

test('apply() tolerates missing webServer (headless-like ctx)', () => {
  const ctx = fakeCtx({})
  apply(ctx) // must not throw
  assert.ok(true)
})

test('apply() registers the API route when webServer exists', () => {
  const registered = []
  const ctx = fakeCtx({
    webServer: { register: (route) => { registered.push(route.path); return () => {} } },
  })
  apply(ctx)
  assert.deepEqual(registered, ['/api/workspace-default-dir'])
})
