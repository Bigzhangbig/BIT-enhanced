// ==UserScript==
// @name         BIT-本硕博一体化-考试安排-下载日历
// @namespace    http://tampermonkey.net/
// @version      0.3.3
// @description  生成未完成考试的 iCalendar 文件并下载
// @license      GPL-3.0-or-later
// @supportURL   https://github.com/YDX-2147483647/BIT-enhanced/issues
// @author       Y.D.X.
// @match        http://jxzxehallapp.bit.edu.cn/jwapp/sys/studentWdksapApp/*default/index.do
// @match        http://jxzxehallapp.bit.edu.cn/jwapp/sys/studentWdksapApp/*default/index.do*
// @match        https://jxzxehallapp.bit.edu.cn/jwapp/sys/studentWdksapApp/*default/index.do
// @match        https://jxzxehallapp.bit.edu.cn/jwapp/sys/studentWdksapApp/*default/index.do*
// @grant        none
// ==/UserScript==

(function () {
  'use strict'

  /**
   * 等待元素出现
   * @param {string} selector 元素的 CSS 选择器
   * @param {number} interval 单位为 ms
   * @returns {Promise<HTMLElement>}
   */
  function wait_until_presence (selector, interval) {
    return new Promise((resolve, reject) => {
      const check = setInterval(function () {
        if (document.querySelector(selector)) {
          clearInterval(check)
          resolve(document.querySelector(selector))
        }
      }, interval)
    })
  }

  /**
   * 左补零，最多补一位
   * @param {number} number
   * @returns {string}
   */
  function pad (number) {
    if (number < 10) {
      return '0' + number.toString()
    }
    return number.toString()
  }
  function iCal_UTC_time_format (date) {
    // https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Date/toISOString#description
    return date.getUTCFullYear() +
            pad(date.getUTCMonth() + 1) +
            pad(date.getUTCDate()) +
            'T' + pad(date.getUTCHours()) +
            pad(date.getUTCMinutes()) +
            pad(date.getUTCSeconds()) +
            'Z'
  }
  function filename_date_format (date) {
    return [date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate())].join('')
  }

  function trim_course_name (name) {
    // 这是从 python 改过来的
    name = name.replace(/^\d{9}\[(.+)\]$/, '$1') // 去除课程编号
    name = name.replace(/\s/g, '')
    name = name.replace(/.+\//, '') // "体育/"
    name = name.replace(/[A-E]/, '')
    name = name.replace(/[Ⅰ-Ⅻ]/, match => match.codePointAt() - 'Ⅰ'.codePointAt() + 1)
    name = name.replace(/I{1,3}/, match => match.length)
    name = name.replace(/[(（].+[)）]/, '')
    return name
  }
  function trim_place_name (name) {
    // 这是从 python 改过来的
    if (name === '良乡工程训练中心') {
      return '工训楼'
    }

    name = name.replace(/^([综理])教楼/, '$1教')
    name = name.replace('良乡', '')
    name = name.replace(/^(文[一二三四])楼/, '$1')
    name = name.replace(/^文教([南北])楼/, '文$1')
    name = name.replace(/[一二三四五六七]层([0-9])/, '$1')
    name = name.replace(/教?室$/, '')
    return name
  }

  function icsText (value) {
    return value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&')
  }

  function get_detail (card, title) {
    const node = card.querySelector('.bh-mt-16 >  div:nth-child(1) > div:first-child > span')
    const time = node && (node.textContent || node.childNodes[1]?.textContent)
    const range = time && time.match(/(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*[-–—至]\s*(\d{1,2}:\d{2})(?!\d)/)
    if (!title || !range) return null

    const [, day, from, to] = range
    const beijing = value => new Date(day + 'T' + value.padStart(5, '0') + ':00+08:00')
    const start = beijing(from)
    const end = beijing(to)
    if (!(end > start) || new Date(start.getTime() + 8 * 3600000).toISOString().slice(0, 10) !== day) return null
    const place = card.querySelector('.bh-mt-16 >  div:nth-child(2) span')?.textContent || ''
    const id = card.dataset?.examId || title.replace(/\s/g, '') + ':' + start.toISOString()
    return {
      summary: '期末考试：' + trim_course_name(title),
      location: trim_place_name(place),
      uid: encodeURIComponent(id) + '@exam.bit.edu.cn',
      start,
      end
    }
  }

  function generate_iCal () {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YDX//BIT iCalendar//']
    const skipped = []
    const stamp = iCal_UTC_time_format(new Date())
    document.querySelectorAll(tests_to_take).forEach((card, i) => {
      const title = card.querySelector('h3')?.textContent?.trim()
      const detail = get_detail(card, title)
      if (!detail) {
        skipped.push(title || ('第 ' + (i + 1) + ' 项'))
        return
      }
      lines.push(
        'BEGIN:VEVENT',
        'SUMMARY:' + icsText(detail.summary),
        'DTSTART:' + iCal_UTC_time_format(detail.start),
        'DTEND:' + iCal_UTC_time_format(detail.end),
        'DTSTAMP:' + stamp,
        'UID:' + detail.uid,
        'LOCATION:' + icsText(detail.location),
        'END:VEVENT'
      )
    })
    if (skipped.length) alert('以下考试的课程或时间无法识别，未导出，请核对：\n' + skipped.join('\n'))
    if (!lines.includes('BEGIN:VEVENT')) return ''
    lines.push('END:VCALENDAR', '')
    return lines.join('\r\n')
  }

  function create_download_btn () {
    const btn = document.createElement('a')
    btn.innerText = '🡇下载'
    btn.download = `考试安排-${filename_date_format(new Date())}.ics`
    document.querySelector(tests_to_take_btn).children[1].children[0].appendChild(btn)

    btn.addEventListener('click', event => {
      const ics = generate_iCal()
      if (!ics) {
        event.preventDefault()
        return
      }
      if (btn.href) URL.revokeObjectURL(btn.href)
      const blob = new Blob([ics], { type: 'text/calendar' })
      btn.href = URL.createObjectURL(blob)
    })
  }

  const tests_to_take_btn = '#wdksap-wkks-btn' // 我的考试安排-未考考试-button
  const tests_to_take = tests_to_take_btn + ' ~ .wdksap-wkks-content .scenes-cbrt-card-view'

  wait_until_presence(tests_to_take_btn, 1000).then(create_download_btn)
})()
