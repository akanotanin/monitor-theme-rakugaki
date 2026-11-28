// 明细浮层那条「手绘滑块」的验收（2026-11-29，站长截图报「悬浮层的滑动条画风和主题不符」）。
//
// 用法：node tools/verify_scrollbar.mjs
//   只跑本机：起静态服务器伺服 dist/ + 桩 /api/*。**不接 baseUrl** —— 判据要固定台数
//   （28 台才滚得起来、7 台是站长截图那档「只长一点点」、4 台刚好装得下），真 hub 上有几台
//   不由这条护栏说了算。
//
// 判据分四类：
//   ① 原生滚动条确实收起了：scrollbar-width: none、槽宽 0 —— 不是「画得淡」，是不画；
//   ② 手绘轨道的几何跟滚动位置对得上：只在能滚时出现、拇指是固定尺度的小把手（见
//      --detail-thumb-max，2026-11-29 第二轮：七八台时按比例算会顶满整条轨道）、贴顶/贴底，
//      滚到底时渐隐遮罩同时收起（两者是同一个滚动区上的两种提示，不能一个在说「还有」、
//      另一个已经到底）；
//   ③ 不挡字：金额列右沿离轨道左沿还有 2px 以上，且滚动区的右内边距锁在 20px
//      （= 改前 10px 内边距 + 10px 滚动条槽，右缘宽度守恒，金额列不会被挤成省略号）；
//   ④ 交互没被画坏：拖得动、滚轮落在轨道上滚的是这一节（不是背后的页面）、键盘照样滚、
//      读屏与 Tab 顺序里不出现这条装饰。
// 另外两条状态题：内容装得下时不画轨道；暗色下滑块描边对纸底 ≥ 3:1（WCAG 1.4.11）。
//
// 为什么不用 `--hide-scrollbars`（其它护栏都带）：这条护栏判的就是「原生滚动条在不在」，
// 藏起来量等于什么都没量。
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { assertDistFresh } from './_dist-fresh.mjs'
import { findChrome } from './_chrome.mjs'
assertDistFresh()

const PORT = 5239
const SHOT_DIR = process.env.SHOT_DIR || ''
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' }

const GB = 1024 ** 3
const KB = 1024
const metrics = (over) => ({
  uptime: 400000, cpu: 5, load: [0.1, 0.2, 0.3], mem_total: 2 * GB, mem_used: 1 * GB,
  swap_total: 0, swap_used: 0, disk_total: 40 * GB, disk_used: 10 * GB,
  net_rx: 0, net_tx: 0, total_rx: 0, total_tx: 0, month_rx: 0, month_tx: 0,
  tcp: 10, udp: 2, procs: 100, ...over,
})
/** 第 i 台：名字、价格、到期、今日流量都各不相同（预算浮层要按金额排序、流量浮层要按流量排序）。 */
function nodeAt(i) {
  const online = i % 10 !== 0
  return {
    id: i, name: `Node ${String(i).padStart(3, '0')}`, sort: i, public: true, online,
    country: ['JP', 'US', 'DE'][i % 3], group: ['美国', '欧洲', '亚洲'][i % 3],
    last_seen: Math.floor(Date.now() / 1000) - 5,
    metrics: online ? metrics({ cpu: (i * 7) % 100, net_rx: ((i % 9) + 1) * 64 * KB, net_tx: ((i % 5) + 1) * 32 * KB }) : null,
    os: 'Debian 12', kernel: '6.1.0', arch: 'x86_64', virt: 'kvm', cpu_name: 'Xeon',
    cpu_cores: 2, mem_total: 2 * GB, swap_total: 0, disk_total: 40 * GB,
    agent_version: '1.4.0',
    price: 3 + (i % 17) * 2.5, currency: i % 2 ? 'USD' : 'EUR', billing_cycle: 'monthly',
    expires_at: i % 4 === 0 ? null : Math.floor(Date.now() / 1000) + (5 + (i % 40)) * 86400,
    traffic_limit: 0, traffic_mode: 'sum', traffic_reset_day: 1,
    total_rx: i * GB, total_tx: i * GB, month_rx: 0, month_tx: 0, month_start: '',
    day_rx: (41 - i) * 0.37 * GB, day_tx: (41 - i) * 0.11 * GB,
  }
}
// 台数要能在一次进程里换（28 台滚得起来 / 4 台刚好装得下）——桩服务器留一个只给护栏用的开关。
let nodeCount = 28
const nodesNow = () => Array.from({ length: nodeCount }, (_, k) => nodeAt(k + 1))
/** 今日流量的峰值：按北京时间构造（与渲染口径一致，UTC runner 上不会偏 8 小时）。 */
function peaksFor(id) {
  const bj = new Date(Date.now() + 8 * 3600_000)
  const at = (h, m) => Math.floor(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate(), h, m, 0, 0) / 1000) - 8 * 3600
  return [
    { ts: at(1, 0), net_rx: 1 * KB, net_tx: 1 * KB, net_rx_max: (id % 7 + 1) * 1024 * KB, net_tx_max: (id % 5 + 1) * 1024 * KB },
    { ts: at(2, 0), net_rx: 1 * KB, net_tx: 1 * KB, net_rx_max: 512 * KB, net_tx_max: 256 * KB },
  ]
}

const serveFile = (res, path) => {
  const file = join('dist', normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, ''))
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'] })
    return res.end(readFileSync('dist/index.html'))
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(readFileSync(file))
}
const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const path = url.pathname
  const json = (body) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)) }
  if (path.startsWith('/__count/')) { nodeCount = Number(path.slice('/__count/'.length)) || 28; return json({ nodeCount }) }
  if (path.startsWith('/api/')) {
    if (path === '/api/me') return json({ authed: false, github: false, public_page: true, site: `http://127.0.0.1:${PORT}`, site_name: '滚动条校验' })
    if (path === '/api/nodes') return json({ nodes: nodesNow() })
    if (path.endsWith('/config')) return json({})
    if (path === '/api/version') return json({ version: '1.4.0' })
    if (/^\/api\/nodes\/\d+\/metrics/.test(path)) {
      const id = Number(path.split('/')[3])
      return json({ metrics: url.searchParams.get('series') === 'metrics' ? peaksFor(id) : [], ping: [], probes: {}, loss: {} })
    }
    return json({})
  }
  serveFile(res, path)
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))

/* ------------------------------------------------------------------ 浏览器 */

let chrome, dbgPort, wsUrl = null
for (let attempt = 0; attempt < 2 && !wsUrl; attempt++) {
  dbgPort = 9970 + Math.floor(Math.random() * 60)
  chrome?.kill()
  chrome = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${dbgPort}`, '--remote-allow-origins=*',
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1100,860',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--user-data-dir=' + (process.env.TEMP || process.env.LOCALAPPDATA || '/tmp') + '/scrollbar-' + dbgPort + '-' + Date.now(), 'about:blank'], { stdio: 'ignore' })
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl } catch { /* 等 Chrome 起来 */ }
    if (!wsUrl) await sleep(300)
  }
}
if (!wsUrl) throw new Error('Chrome 起不来：先清一遍测试实例的 user-data-dir（scrollbar-*）')

let id = 0
const pending = new Map()
const ws = new WebSocket(wsUrl)
await new Promise((r) => { ws.onopen = r })
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value
await send('Runtime.enable'); await send('Page.enable')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 860, deviceScaleFactor: 1, mobile: false })

let pass = 0, fail = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); if (ok) pass++; else fail++ }
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra })
const frame = () => sleep(120)

/** 开机并等卡片出来。 */
async function boot(dark = false) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] })
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
  for (let i = 0; i < 80; i++) {
    await sleep(300)
    if (await js(`document.querySelectorAll('[data-node-card]').length > 0`)) break
  }
  await js(`window.scrollTo(0, 0)`)
  await sleep(300)
}

/** 打开某一块读数（默认「月度预算」）的浮层，等峰值行不再「读取中」。 */
async function openPop(title) {
  await js(`(async () => {
    const b = [...document.querySelectorAll('[tabindex="0"]')].find((x) => x.innerText.startsWith(${JSON.stringify(title)}))
    if (!b) return 'no-block'
    document.activeElement?.blur?.()
    await new Promise((r) => setTimeout(r, 60))
    window.scrollTo(0, 0)
    b.focus()
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 100))
      const d = b.querySelector('[data-budget-detail]')
      if (d && !/读取中/.test(d.innerText)) break
    }
    return 'ok'
  })()`)
  await sleep(350)
  return js(`(() => {
    const b = [...document.querySelectorAll('[tabindex="0"]')].find((x) => x.innerText.startsWith(${JSON.stringify(title)}))
    return !!b?.querySelector('[data-budget-detail]')
  })()`)
}

/** 量一份几何：浮层 / 滚动区 / 轨道 / 拇指，外加滚动条槽宽与 padding。 */
const GEO = (title) => js(`(() => {
  const b = [...document.querySelectorAll('[tabindex="0"]')].find((x) => x.innerText.startsWith(${JSON.stringify(title)}))
  const pop = b?.querySelector('[data-budget-detail]')
  if (!pop) return null
  const sc = pop.querySelector('[data-detail-scroll]')
  const rail = pop.querySelector('[data-detail-rail]')
  const thumb = pop.querySelector('[data-detail-thumb]')
  const cs = getComputedStyle(sc)
  // 颜色一律读成 sRGB：color-mix() 在计算样式里序列化成 oklab()，字符串比不得，交给浏览器算。
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const toRGB = (color) => { ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3) }
  const r = (el) => { if (!el) return null; const g = el.getBoundingClientRect(); return { x: +g.left.toFixed(1), y: +g.top.toFixed(1), w: +g.width.toFixed(1), h: +g.height.toFixed(1), right: +g.right.toFixed(1), bottom: +g.bottom.toFixed(1) } }
  const rows = [...pop.querySelectorAll('[data-budget-row], [data-traffic-row]')]
  // 「字的最右沿」：取行里最后一个单元格的盒右沿（金额/读数那一列就是它）。
  const textRight = rows.reduce((mx, row) => Math.max(mx, row.lastElementChild ? row.lastElementChild.getBoundingClientRect().right : 0), 0)
  return JSON.stringify({
    pop: r(pop), sc: r(sc), rail: r(rail), thumb: r(thumb),
    railVisible: rail ? getComputedStyle(rail).visibility : null,
    thumbMax: rail ? (parseFloat(getComputedStyle(rail).getPropertyValue("--detail-thumb-max")) || 0) : 0,
    railHiddenToSR: rail ? rail.getAttribute('aria-hidden') : null,
    railTabIndex: rail ? rail.tabIndex : null,
    scrollableAttr: rail ? rail.hasAttribute('data-detail-scrollable') : null,
    draggingAttr: rail ? rail.hasAttribute('data-dragging') : null,
    scrollbarWidth: cs.scrollbarWidth,
    scrollbarColor: cs.scrollbarColor,
    gutter: sc.offsetWidth - sc.clientWidth,
    padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight),
    scrollTop: Math.round(sc.scrollTop), scrollH: sc.scrollHeight, clientH: sc.clientHeight,
    more: sc.hasAttribute('data-detail-more'),
    scTabIndex: sc.tabIndex,
    textRight: +textRight.toFixed(1),
    thumbBorder: thumb ? getComputedStyle(thumb).borderTopColor : null,
    thumbBorderRGB: thumb ? toRGB(getComputedStyle(thumb).borderTopColor) : null,
    accent2RGB: (() => { const p = document.createElement('span'); p.style.color = 'var(--accent-2)'; document.body.appendChild(p); const c = toRGB(getComputedStyle(p).color); p.remove(); return c })(),
    thumbContrast: (() => {
      if (!thumb) return null
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
      const under = getComputedStyle(pop).backgroundColor
      ctx.globalAlpha = 1; ctx.fillStyle = under; ctx.fillRect(0, 0, 1, 1)
      const bg = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
      const fg = toRGB(getComputedStyle(thumb).borderTopColor)
      const a = lum(fg), c = lum(bg)
      return Math.round(((Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)) * 100) / 100
    })(),
    pageY: Math.round(window.scrollY),
  })
})()`)

const geoOf = async (title) => JSON.parse(await GEO(title))
const shot = async (name) => {
  if (!SHOT_DIR) return
  mkdirSync(SHOT_DIR, { recursive: true })
  const g = await js(`(() => {
    const pop = document.querySelector('[data-budget-detail]'); if (!pop) return 'null'
    const g = pop.getBoundingClientRect(); return JSON.stringify({ x: Math.round(g.left + scrollX), y: Math.round(g.top + scrollY), w: Math.round(g.width), h: Math.round(g.height) })
  })()`)
  if (g === 'null') return
  const box = JSON.parse(g)
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 16), width: box.w + 48, height: box.h + 32, scale: 2 } })
  if (res.result?.data) { writeFileSync(join(SHOT_DIR, `${name}.png`), Buffer.from(res.result.data, 'base64')); console.log(`    已拍 ${join(SHOT_DIR, `${name}.png`)}`) }
}

/* ------------------------------------------------------- 一、28 台：「月度预算」浮层 */

await boot(false)
check('浮层开得出来', await openPop('月度预算'))
let g = await geoOf('月度预算')

check('原生滚动条收起：scrollbar-width 是 none', g?.scrollbarWidth === 'none', `scrollbarWidth=${g?.scrollbarWidth}`)
check('原生滚动条收起：滚动条槽宽 0', g?.gutter === 0, `槽宽 ${g?.gutter}px`)
check('右缘 20px 让给手绘轨道（= 旧 10px 内边距 + 10px 滚动条槽，文字宽度不变）',
  Math.abs((g?.padR ?? 0) - 20) < 0.5, `padding-right=${g?.padR}px`)
check('内容比窗口长（真的在滚）', !!g && g.scrollH > g.clientH + 40, `scrollH=${g?.scrollH} / clientH=${g?.clientH}`)
check('手绘轨道出现（能滚才有）', g?.railVisible === 'visible' && g?.scrollableAttr === true, `visibility=${g?.railVisible} scrollable=${g?.scrollableAttr}`)
check('轨道是装饰：aria-hidden、不进 Tab 顺序',
  g?.railHiddenToSR === 'true' && g?.railTabIndex === -1 && g?.scTabIndex === 0,
  `aria-hidden=${g?.railHiddenToSR} tabIndex=${g?.railTabIndex} / 滚动区 tabIndex=${g?.scTabIndex}`)

const wantLen = g ? Math.max(18, Math.min((g.rail.h * g.clientH) / g.scrollH, g.rail.h * 0.42, g.thumbMax)) : 0
check('拇指长度 = 可见比例的封顶值（±2px）', !!g && Math.abs(g.thumb.h - wantLen) <= 2,
  `拇指 ${g?.thumb.h}px，应约 ${wantLen.toFixed(1)}px（上限 ${g?.thumbMax}px）`)
check('拇指不再铺满轨道（≤ 轨道的 20%）', !!g && g.thumb.h <= g.rail.h * 0.2,
  `拇指 ${g?.thumb.h}px / 轨道 ${g?.rail.h}px`)
check('滑块贴顶（scrollTop=0）', !!g && Math.abs(g.thumb.y - g.rail.y) <= 1,
  `thumb.top=${g?.thumb.y} rail.top=${g?.rail.y}`)
check('金额列不压到轨道下（字右沿 < 轨道左沿）', !!g && g.textRight <= g.rail.x - 2,
  `字右沿 ${g?.textRight} / 轨道左沿 ${g?.rail.x}`)

// 悬停：描边走陶土橙（--accent-2），这是「能拖」的视觉反馈。
// 指针不要移开浮层 —— Block 是 `pointerleave` 关浮层的，移开就啥也量不到了。
await mouse('mouseMoved', g.thumb.x + g.thumb.w / 2, g.thumb.y + Math.min(g.thumb.h / 2, 40))
await sleep(300)                                  // 描边的 transition 是 .15s，等它走完再量颜色
const hover = await geoOf('月度预算')
const sameRGB = (a, b) => Array.isArray(a) && Array.isArray(b) && a.every((v, i) => Math.abs(v - b[i]) <= 2)
check('悬停滑轨：描边变成陶土橙', sameRGB(hover?.thumbBorderRGB, hover?.accent2RGB),
  `悬停描边 rgb(${hover?.thumbBorderRGB}) / accent-2 rgb(${hover?.accent2RGB})`)

// 拖拽：按住滑块往下拖 40px → 滚动区跟着走、页面不动
const startTop = g.scrollTop
const cx = g.thumb.x + g.thumb.w / 2
const cy = g.thumb.y + Math.min(g.thumb.h / 2, 40)
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
await sleep(100)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy + 40, button: 'left', buttons: 1 })
await frame(); await frame()
const dragged = await geoOf('月度预算')
check('拖滑块：滚动区跟着走', !!dragged && dragged.scrollTop > startTop + 20,
  `scrollTop ${startTop} → ${dragged?.scrollTop}`)
check('拖滑块：拖动中有「抓着」状态（data-dragging）', dragged?.draggingAttr === true, `dragging=${dragged?.draggingAttr}`)
check('拖滑块：页面本身不跟着滚', dragged?.pageY === 0, `window.scrollY=${dragged?.pageY}`)
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy + 40, button: 'left', buttons: 0, clickCount: 1 })
await frame()

// 滚轮落在轨道上：滚这一节，不滚页面
const beforeWheel = await geoOf('月度预算')
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: beforeWheel.rail.x + beforeWheel.rail.w / 2, y: beforeWheel.rail.y + 40, deltaX: 0, deltaY: 240, button: 'none' })
await frame(); await frame()
const wheeled = await geoOf('月度预算')
check('滚轮落在轨道上：滚的是这一节', wheeled.scrollTop > beforeWheel.scrollTop + 100,
  `scrollTop ${beforeWheel.scrollTop} → ${wheeled.scrollTop}`)
check('滚轮落在轨道上：背后页面不动', wheeled.pageY === 0, `window.scrollY=${wheeled.pageY}`)

// 键盘：聚焦滚动区后方向键照旧能滚
await js(`(async () => {
  const sc = document.querySelector('[data-detail-scroll]')
  sc.scrollTop = 0
  sc.focus()
  await new Promise((r) => setTimeout(r, 100))
})()`)
const beforeKey = await geoOf('月度预算')
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40, key: 'ArrowDown', code: 'ArrowDown' })
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40, key: 'ArrowDown', code: 'ArrowDown' })
await frame(); await frame()
const keyed = await geoOf('月度预算')
check('键盘：方向键仍能滚这一节', keyed.scrollTop > beforeKey.scrollTop, `scrollTop ${beforeKey.scrollTop} → ${keyed.scrollTop}`)

// 滚到底：拇指贴底、渐隐撤掉
await js(`(() => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = sc.scrollHeight })()`)
await frame(); await frame()
const bottom = await geoOf('月度预算')
check('滚到底：拇指贴底（±2px）', !!bottom && Math.abs(bottom.thumb.bottom - bottom.rail.bottom) <= 2,
  `thumb.bottom=${bottom?.thumb.bottom} rail.bottom=${bottom?.rail.bottom}`)
check('滚到底：渐隐遮罩同时收起', bottom?.more === false, `data-detail-more=${bottom?.more}`)
check('滚到底：拇指比贴顶时长（位置真的在动）', !!bottom && Math.abs(bottom.thumb.y - bottom.rail.y) > 30,
  `thumb.top ${g.thumb.y} → ${bottom.thumb.y}`)
await shot('scrollbar-budget-bottom')

/* --------------------------------------------------------- 二、「今日流量」浮层同一套 */

check('今日流量浮层也开了', await openPop('今日流量'))
const t = await geoOf('今日流量')
check('今日流量：同样有手绘轨道、同样收起原生槽', t?.railVisible === 'visible' && t?.gutter === 0,
  `visibility=${t?.railVisible} 槽宽=${t?.gutter}`)
const wantTraffic = t ? Math.max(18, Math.min((t.rail.h * t.clientH) / t.scrollH, t.rail.h * 0.42, t.thumbMax)) : 0
check('今日流量：拇指同样按封顶规则（±2px）', !!t && Math.abs(t.thumb.h - wantTraffic) <= 2,
  `拇指 ${t?.thumb.h}px，应约 ${wantTraffic.toFixed(1)}px（上限 ${t?.thumbMax}px）`)

/* --------------------------------------------------------------- 三、暗色 */

await boot(true)
check('暗色：浮层开得出来', await openPop('月度预算'))
const dk = await geoOf('月度预算')
check('暗色：轨道与滑块都在', dk?.railVisible === 'visible' && dk?.scrollbarWidth === 'none', `visibility=${dk?.railVisible}`)
check('暗色：滑块描边对纸底 ≥ 3:1', (dk?.thumbContrast ?? 0) >= 3, `对比度 ${dk?.thumbContrast}:1`)
await shot('scrollbar-dark')

/* ------------------------------ 四、7 台那档（站长截图那台测试站）：把手不许铺满轨道 */

await fetch(`http://127.0.0.1:${PORT}/__count/7`)
await boot(false)
check('7 台：浮层开得出来', await openPop('今日流量'))
const seven = await geoOf('今日流量')
check('7 台：复现「只比窗口长一点点」那档', !!seven && seven.scrollH > seven.clientH && seven.scrollH - seven.clientH <= 40,
  `scrollH=${seven?.scrollH} / clientH=${seven?.clientH}`)
check('7 台：把手仍是小把手（≤ 上限 +1px、≤ 轨道 15%）',
  !!seven && seven.thumb.h <= seven.thumbMax + 1 && seven.thumb.h <= seven.rail.h * 0.15,
  `拇指 ${seven?.thumb.h}px（上限 ${seven?.thumbMax}px）/ 轨道 ${seven?.rail.h}px`)
await js(`(() => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = sc.scrollHeight })()`)
await frame(); await frame()
const sevenEnd = await geoOf('今日流量')
check('7 台：滚到底把手贴底（封顶不许够不着底）',
  !!sevenEnd && Math.abs(sevenEnd.thumb.bottom - sevenEnd.rail.bottom) <= 2,
  `thumb.bottom=${sevenEnd?.thumb.bottom} rail.bottom=${sevenEnd?.rail.bottom}`)
await shot('scrollbar-seven')

/* ------------------------------------------- 五、内容装得下（4 台）：不该画轨道 */

await fetch(`http://127.0.0.1:${PORT}/__count/4`)
await boot(false)
check('4 台：浮层开得出来', await openPop('月度预算'))
const fits = await geoOf('月度预算')
check('4 台：内容装得下（不滚）', !!fits && fits.scrollH <= fits.clientH + 2, `scrollH=${fits?.scrollH} / clientH=${fits?.clientH}`)
check('4 台：不画轨道', fits?.railVisible === 'hidden' && fits?.scrollableAttr === false,
  `visibility=${fits?.railVisible} scrollable=${fits?.scrollableAttr}`)
await shot('scrollbar-fits')

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
