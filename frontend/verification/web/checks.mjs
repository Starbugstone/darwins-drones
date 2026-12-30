import assert from 'node:assert/strict'

// The server must have refused the page itself. A cached page or another refused file doesn't count.
export function checkRefused(status, requests) {
  assert.equal(status, 429, 'The reload must be refused')
  assert.deepEqual(requests.map(({ path, status }) => status + ' ' + path), ['429 /index.html'],
    'The server must refuse the page, and nothing else may ask')
}

// The integrity value covers the checkpoint and every saved field except the name, look and visible count.
export function checkRestored(before, after) {
  assert(before.id && before.integrity && before.total > 0, 'No bot was saved before the reload')
  assert.deepEqual(after, before, 'The saved bot changed')
}

export function checkAdvanced(before, after) {
  assert.equal(after.id, before.id, 'Another bot was trained')
  assert.equal(after.total, before.total + 1, 'The bot must gain exactly one generation')
  assert.notEqual(after.integrity, before.integrity, 'The new generation was not saved')
}
