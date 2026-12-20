import test from 'node:test'
import assert from 'node:assert/strict'
import { fixtureRoute, measureWebsite } from './browser-probe.ts'

test('the browser probe samples isolated pages and releases failed visits', async () => {
  const sizes = []
  let closed = 0
  const open = async () => ({
    page: {
      on(event, fn) { assert.equal(event, 'pageerror'); fn() },
      setViewportSize({ width }) { sizes.push(width) },
      goto() {},
      evaluate() { return { loadMs: 500, overflowPx: 0, missingAlt: 0 } },
      getByRole(role, options) {
        assert.deepEqual(options, { name: '', exact: true })
        return { count: () => Number(role === 'button') }
      }
    },
    close: async () => { closed++ }
  })
  const url = 'http://127.0.0.1:5000/'
  await assert.rejects(measureWebsite('https://example.org', open), /loopback/)
  const result = await measureWebsite(url, open)
  assert.deepEqual(sizes, [1440,1440,1440,390,390,390])
  assert.equal(closed, 6)
  assert.equal(result.desktop[0].pageErrors, 1)
  assert.equal(result.mobile[2].unnamedControls, 1)
  await assert.rejects(measureWebsite(url, async () => {
    const visit = await open()
    visit.page.goto = () => { throw Error('lost preview') }
    return visit
  }), /lost preview/)
  assert.equal(closed, 7)
})

test('the dashboard route only forwards the preview origin and replays GitHub phases locally', async () => {
  const preview = 'http://127.0.0.1:5000/'
  const replay = { phase: 'initial', requests: [] }
  const route = fixtureRoute(preview, replay)
  function request(url, method = 'GET', headers = {}) {
    return route({
      request: () => ({ url: () => url, method: () => method, headers: () => headers }),
      continue: () => 'preview', abort: () => 'blocked', fulfill: response => response
    })
  }
  const pulls = 'https://api.github.com/repos/octo-demo/ship-kit/pulls'
  assert.equal(await request(preview + 'main.js'), 'preview')
  assert.equal(await request('https://example.com'), 'blocked')
  assert.equal(await request(pulls, 'PUT'), 'blocked')
  assert.equal(await request(pulls, 'GET', { authorization: 'private' }), 'blocked')
  assert.equal((await request(pulls, 'OPTIONS')).status, 204)
  assert.equal((await request(pulls)).status, 200)
  replay.phase = 'limited'
  assert.equal((await request(pulls)).status, 403)
  replay.phase = 'recovered'
  assert.equal((await request(pulls)).json[0].number, 18)
  assert.equal((await request('https://api.github.com/unknown')).status, 404)
  assert.doesNotMatch(JSON.stringify(replay.requests), /private/)
})
