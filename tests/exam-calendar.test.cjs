const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const test = require('node:test')
const assert = require('node:assert/strict')

const script = fs.readFileSync(path.join(__dirname, '../TamperMonkey/BIT-本硕博一体化-考试安排-下载日历.user.js'), 'utf8')
function card (title, time) {
  return {
    querySelector (sel) {
      return {
        textContent: sel === 'h3' ? title : sel.includes('nth-child(2)') ? 'A,1' : time,
        childNodes: [{}, { textContent: time }]
      }
    }
  }
}

function render (cards) {
  const warnings = []
  const ctx = { document: { querySelectorAll: () => cards }, alert: value => warnings.push(value) }
  vm.runInNewContext(script.replace('wait_until_presence(tests_to_take_btn, 1000).then(create_download_btn)',
    'globalThis.generate = generate_iCal'), ctx)
  return { generate: ctx.generate, warnings }
}

test('a malformed row does not hide exams; Beijing times are exported in UTC', () => {
  const { generate, warnings } = render([
    card('课甲', '2026-12-14 14:30-16:30（星期一）'),
    card('课乙', '待定'),
    card('课丙', '2026-12-14 10:00-12:00(星期一)')
  ])
  const ics = generate()
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2)
  assert.match(ics, /DTSTART[^:]*:20261214T063000Z/)
  assert.equal(warnings.length, 1)
  assert.ok(warnings[0].includes('课乙'))
})

test('UID does not change across exports and distinct courses remain distinct', () => {
  const { generate } = render(['甲', '乙'].map(name => card(name, '2026-12-14 14:30-16:30(星期一)')))
  const ids = () => generate().match(/^UID:.+$/gm)
  const first = ids()
  assert.deepEqual(ids(), first)
  assert.equal(new Set(first).size, 2)
})
