// 手绘滚动条的验收：明细浮层（2026-11-29，站长截图报「悬浮层的滑动条画风和主题不符」）
// + 地区列表（2026-12-19，站长截图报「滑动条风格没有统一」—— 地区列表还露着系统细条）。
//
// 用法：node tools/verify_scrollbar.mjs
//   只跑本机：起静态服务器伺服 dist/ + 桩 /api/*。**不接 baseUrl** —— 判据要固定台数
//   （28 台才滚得起来、7 台是站长截图那档「只长一点点」、4 台刚好装得下），真 hub 上有几台
//   不由这条护栏说了算。夹具的 28 台铺在 20 个城市上：明细浮层按流量排序、地区列表按
//   地区聚合，两边都长到能滚（7 台 / 4 台那两档地区列表装得下，正好验证「不滚不画轨道」）。
//
// 判据分四类：
//   ① 原生滚动条确实收起了：scrollbar-width: none、槽宽 0 —— 不是「画得淡」，是不画；
//   ② 手绘轨道的几何跟滚动位置对得上：只在能滚时出现、拇指是固定尺度的小把手（见
//      --ink-thumb-max，2026-11-29 第二轮：七八台时按比例算会顶满整条轨道）、贴顶/贴底，
//      滚到底时渐隐遮罩同时收起（两者是同一个滚动区上的两种提示，不能一个在说「还有」、
//      另一个已经到底）；
//   ③ 不挡字：金额列右沿离轨道左沿还有 2px 以上，且滚动区的右内边距锁在 20px
//      （= 改前 10px 内边距 + 10px 滚动条槽，右缘宽度守恒，金额列不会被挤成省略号）；
//   ④ 交互没被画坏：拖得动、滚轮落在轨道上滚的是这一节（不是背后的页面）、键盘照样滚、
//      读屏与 Tab 顺序里不出现这条装饰。
//   地区列表用同一套判据（.globe-rows 上的 data-ink-* 锚点），另加两条：轨道在滚动区
//   外面（不随内容滚走）、地区行的台数列不压到轨道下。
//   另测横向条带（分组标签 / 顶栏图标带）不画原生滚动条、粗指针下轨道不拦触摸、页面
//   最外层也换成同一套手绘轨道（固定贴右缘、--page-gutter 保住布局宽度、可拖/可滚轮/可点）、
//   暗色下地区列表的胶带同样分得出来，以及极端长列表里滑块下限（JS 与 CSS 同源）
//   不会让滚到底的滑块顶出轨道。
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
/** 第 i 台：城市、价格、到期、今日流量都各不相同（预算浮层要按金额排序、流量浮层要按流量排序，
 *  地区列表要够长才能滚 —— 20 个城市轮着铺，28 台时接近两列铺满）。 */
const CITIES = [
  ['Tokyo', 'JP'], ['Seoul', 'KR'], ['Paris', 'FR'], ['London', 'GB'], ['Frankfurt', 'DE'],
  ['New York', 'US'], ['Los Angeles', 'US'], ['Singapore', 'SG'], ['Sydney', 'AU'], ['Mumbai', 'IN'],
  ['Dubai', 'AE'], ['Zurich', 'CH'], ['Helsinki', 'FI'], ['Moscow', 'RU'], ['Hong Kong', 'HK'],
  ['Amsterdam', 'NL'], ['Toronto', 'CA'], ['Madrid', 'ES'], ['Vienna', 'AT'], ['Stockholm', 'SE'],
]
function nodeAt(i) {
  const [city, cc] = CITIES[i % CITIES.length]
  const online = i % 10 !== 0
  return {
    id: i, name: `Node ${city} ${String(i).padStart(3, '0')}`, sort: i, public: true, online,
    country: cc, group: ['美国', '欧洲', '亚洲'][i % 3],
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
  const toRGBOn = (color, bg) => { ctx.globalAlpha = 1; ctx.fillStyle = bg; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3) }
  const toRGB = (color) => toRGBOn(color, '#fff')
  const r = (el) => { if (!el) return null; const g = el.getBoundingClientRect(); return { x: +g.left.toFixed(1), y: +g.top.toFixed(1), w: +g.width.toFixed(1), h: +g.height.toFixed(1), right: +g.right.toFixed(1), bottom: +g.bottom.toFixed(1) } }
  const rows = [...pop.querySelectorAll('[data-budget-row], [data-traffic-row]')]
  // 「字的最右沿」：取行里最后一个单元格的盒右沿（金额/读数那一列就是它）。
  const textRight = rows.reduce((mx, row) => Math.max(mx, row.lastElementChild ? row.lastElementChild.getBoundingClientRect().right : 0), 0)
  return JSON.stringify({
    pop: r(pop), sc: r(sc), rail: r(rail), thumb: r(thumb),
    railVisible: rail ? getComputedStyle(rail).visibility : null,
    thumbMin: rail ? (parseFloat(getComputedStyle(rail).getPropertyValue("--ink-thumb-min")) || 0) : 0,
    thumbMax: rail ? (parseFloat(getComputedStyle(rail).getPropertyValue("--ink-thumb-max")) || 0) : 0,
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
    thumbBgRGB: thumb ? toRGBOn(getComputedStyle(thumb).backgroundColor, getComputedStyle(pop).backgroundColor) : null,
    thumbBorderRGB: thumb ? toRGB(getComputedStyle(thumb).borderTopColor) : null,
    accent2RGB: (() => { const p = document.createElement('span'); p.style.color = 'var(--accent-2)'; document.body.appendChild(p); const c = toRGB(getComputedStyle(p).color); p.remove(); return c })(),
    // 滑块「合成到底色上」之后与底色的亮度差（0-255）：胶带是半透明的，用亮度差判它看得见。
    thumbLumDiff: (() => {
      if (!thumb) return null
      const lum = (c) => Math.round((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]))
      const bg = toRGBOn('transparent', getComputedStyle(pop).backgroundColor)
      const fg = toRGBOn(getComputedStyle(thumb).backgroundColor, getComputedStyle(pop).backgroundColor)
      return Math.abs(lum(fg) - lum(bg))
    })(),
    pageY: Math.round(window.scrollY),
  })
})()`)

const geoOf = async (title) => JSON.parse(await GEO(title))

/** 地区列表（.globe-rows）那条手绘滚动条的几何：与明细浮层同一套 data-ink-* 锚点。 */
const globeGeo = async () => JSON.parse(await js(`(() => {
  const panel = document.querySelector('.globe-panel')
  const sc = panel?.querySelector('.globe-rows')
  const rail = panel?.querySelector('[data-ink-rail]')
  const thumb = panel?.querySelector('[data-ink-thumb]')
  if (!panel || !sc || !rail || !thumb) return JSON.stringify(null)
  const cs = getComputedStyle(sc)
  const r = (el) => { const g = el.getBoundingClientRect(); return { x: +g.left.toFixed(1), y: +g.top.toFixed(1), w: +g.width.toFixed(1), h: +g.height.toFixed(1), right: +g.right.toFixed(1), bottom: +g.bottom.toFixed(1) } }
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const toRGBOn = (color, bg) => { ctx.globalAlpha = 1; ctx.fillStyle = bg; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3) }
  const lum = (c) => Math.round((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]))
  // 台数那一列的最右沿：与 rail 左沿比，判「不挡字」。
  // 只看滚动区里的地区行（「全部」那行在滚动区外、贴着面板内边距，不归轨道管）。
  const textRight = [...sc.querySelectorAll('.globe-reg b')].reduce((mx, b) => Math.max(mx, b.getBoundingClientRect().right), 0)
  return JSON.stringify({
    sc: r(sc), rail: r(rail), thumb: r(thumb),
    railVisible: getComputedStyle(rail).visibility,
    scrollableAttr: rail.hasAttribute('data-ink-scrollable'),
    scrollbarWidth: cs.scrollbarWidth,
    gutter: sc.offsetWidth - sc.clientWidth,
    scrollTop: Math.round(sc.scrollTop), scrollH: sc.scrollHeight, clientH: sc.clientHeight,
    thumbMin: parseFloat(getComputedStyle(rail).getPropertyValue('--ink-thumb-min')) || 0,
    thumbMax: parseFloat(getComputedStyle(rail).getPropertyValue('--ink-thumb-max')) || 0,
    textRight: +textRight.toFixed(1),
    railOutsideScroller: !sc.contains(rail) && rail.parentElement === sc.parentElement,
    railHiddenToSR: rail.getAttribute('aria-hidden'),
    railTabIndex: rail.tabIndex,
    scTabIndex: sc.tabIndex,
    pageY: Math.round(window.scrollY),
    thumbLumDiff: (() => {
      const bg = getComputedStyle(panel).backgroundColor
      return Math.abs(lum(toRGBOn(getComputedStyle(thumb).backgroundColor, bg)) - lum(toRGBOn('transparent', bg)))
    })(),
  })
})()`))

/** 页面最外层那条手绘滚动条（PageScrollRail）的几何与布局占位。 */
const pageGeo = async () => JSON.parse(await js(`(() => {
  const rail = document.querySelector('[data-page-rail]')
  const thumb = rail?.querySelector('[data-ink-thumb]')
  if (!rail || !thumb) return JSON.stringify(null)
  const r = (el) => { const g = el.getBoundingClientRect(); return { x: +g.left.toFixed(1), y: +g.top.toFixed(1), w: +g.width.toFixed(1), h: +g.height.toFixed(1), right: +g.right.toFixed(1), bottom: +g.bottom.toFixed(1) } }
  const cs = getComputedStyle(rail)
  const rootCs = getComputedStyle(document.documentElement)
  const doc = document.documentElement
  return JSON.stringify({
    rail: r(rail), thumb: r(thumb),
    railVisible: cs.visibility,
    scrollableAttr: rail.hasAttribute('data-ink-scrollable'),
    rootScrollbarWidth: rootCs.scrollbarWidth,
    rootGutter: doc.offsetWidth - doc.clientWidth,
    pageGutterVar: rootCs.getPropertyValue('--page-gutter').trim(),
    bodyPadRight: getComputedStyle(document.body).paddingRight,
    thumbMin: parseFloat(cs.getPropertyValue('--ink-thumb-min')) || 0,
    thumbMax: parseFloat(cs.getPropertyValue('--ink-thumb-max')) || 0,
    innerW: window.innerWidth, innerH: window.innerHeight,
    scrollH: doc.scrollHeight, scrollY: Math.round(window.scrollY),
    railHiddenToSR: rail.getAttribute('aria-hidden'),
    railTabIndex: rail.tabIndex,
    railPointerEvents: cs.pointerEvents,
  })
})()`))

/** 方旗（瑞士 CH）：卡片（Country）与地区行（RegionFlag）都应是「外槽不变宽 + 正方形框」。 */
const squareFlagGeo = async () => JSON.parse(await js(`(() => {
  const r = (el) => { if (!el) return null; const g = el.getBoundingClientRect(); return { w: +g.width.toFixed(1), h: +g.height.toFixed(1) } }
  const cardSlot = document.querySelector('[data-node-card] .country-flag-slot')
  const cardImg = cardSlot?.querySelector('img[src="/flags/CH.svg"]')
  const cardFrame = cardImg?.closest('.flag-square')
  const region = [...document.querySelectorAll('.globe-rows .globe-reg')].find((b) => (b.textContent || '').includes('Zurich'))
  const globeSlot = region?.querySelector('.globe-reg-flag-slot')
  const globeImg = globeSlot?.querySelector('img[src="/flags/CH.svg"]')
  const globeFrame = globeImg?.closest('.flag-square')
  return JSON.stringify({
    card: {
      slot: r(cardSlot), frame: r(cardFrame),
      frameOverflow: cardFrame ? getComputedStyle(cardFrame).overflow : null,
      imgScaled: cardImg ? getComputedStyle(cardImg).transform !== 'none' : false,
      imgCover: cardImg ? getComputedStyle(cardImg).objectFit : null,
    },
    globe: {
      slot: r(globeSlot), frame: r(globeFrame),
      frameOverflow: globeFrame ? getComputedStyle(globeFrame).overflow : null,
      imgScaled: globeImg ? getComputedStyle(globeImg).transform !== 'none' : false,
      imgCover: globeImg ? getComputedStyle(globeImg).objectFit : null,
    },
  })
})()`))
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

/* --- 地区列表：2026-12-19 起与明细浮层同一套手绘胶带（此前露的是 UA 系统细条） --- */
const gl = await globeGeo()
check('地区列表：原生滚动条收起（scrollbar-width: none）', gl?.scrollbarWidth === 'none', `scrollbarWidth=${gl?.scrollbarWidth}`)
check('地区列表：滚动条槽宽 0', gl?.gutter === 0, `槽宽 ${gl?.gutter}px`)
check('地区列表：比窗口长（真的在滚）', !!gl && gl.scrollH > gl.clientH + 20, `scrollH=${gl?.scrollH} / clientH=${gl?.clientH}`)
check('地区列表：手绘轨道出现（能滚才有）', gl?.railVisible === 'visible' && gl?.scrollableAttr === true,
  `visibility=${gl?.railVisible} scrollable=${gl?.scrollableAttr}`)
check('地区列表：轨道在滚动区外面（不随内容滚走）', gl?.railOutsideScroller === true)
check('地区列表：轨道是装饰（aria-hidden、不进 Tab 顺序），行按钮本身仍是键盘入口',
  gl?.railHiddenToSR === 'true' && gl?.railTabIndex === -1 && gl?.scTabIndex === -1,
  `aria-hidden=${gl?.railHiddenToSR} tabIndex=${gl?.railTabIndex} / 滚动区 tabIndex=${gl?.scTabIndex}`)
const wantGlobeLen = gl ? Math.max(gl.thumbMin, Math.min((gl.rail.h * gl.clientH) / gl.scrollH, gl.rail.h * 0.42, gl.thumbMax)) : 0
check('地区列表：拇指长度同样是封顶的胶带（±2px）', !!gl && Math.abs(gl.thumb.h - wantGlobeLen) <= 2,
  `拇指 ${gl?.thumb.h}px，应约 ${wantGlobeLen.toFixed(1)}px（上限 ${gl?.thumbMax}px）`)
check('地区列表：滑块贴顶（scrollTop=0）', !!gl && Math.abs(gl.thumb.y - gl.rail.y) <= 1,
  `thumb.top=${gl?.thumb.y} rail.top=${gl?.rail.y}`)
check('地区列表：台数列不压到轨道下（字右沿 ≤ 轨道左沿 - 2px）', !!gl && gl.textRight <= gl.rail.x - 2,
  `字右沿 ${gl?.textRight} / 轨道左沿 ${gl?.rail.x}`)
// 拖地区列表的滑块：滚动区跟着走、页面不动
{
  const cx = gl.thumb.x + gl.thumb.w / 2
  const cy = gl.thumb.y + Math.min(gl.thumb.h / 2, 40)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy + 40, button: 'left', buttons: 1 })
  await frame(); await frame()
  const draggedG = await globeGeo()
  check('地区列表：拖滑块，滚动区跟着走', !!draggedG && draggedG.scrollTop > gl.scrollTop + 15,
    `scrollTop ${gl.scrollTop} → ${draggedG?.scrollTop}`)
  check('地区列表：拖滑块时页面不跟着滚', draggedG?.pageY === 0, `window.scrollY=${draggedG?.pageY}`)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy + 40, button: 'left', buttons: 0, clickCount: 1 })
  await frame()
  await js(`(() => { const sc = document.querySelector('.globe-rows'); sc.scrollTop = 0; return true })()`)
  await frame()
}
// 点轨道空白处：滑块当把手，点到哪跳到哪（不是翻页）
{
  const cx = gl.rail.x + gl.rail.w / 2
  const cy = gl.rail.y + gl.rail.h * 0.7
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 })
  await frame(); await frame()
  const jumped = await globeGeo()
  check('地区列表：点在轨道空白处跳到对应位置',
    !!jumped && jumped.scrollTop > 30 && jumped.scrollTop < jumped.scrollH - jumped.clientH - 4,
    `scrollTop ${gl.scrollTop} → ${jumped?.scrollTop}`)
  await js(`(() => { const sc = document.querySelector('.globe-rows'); sc.scrollTop = 0; return true })()`)
  await frame()
}
// 方旗（瑞士 CH）：卡片与地区行都用正方形框，外槽尺寸保持不变
{
  const sf = await squareFlagGeo()
  check('方旗（CH）：卡片外槽仍是 24×18、里面是 18×18 正方形框（裁掉透明留白）',
    sf?.card?.slot?.w === 24 && sf?.card?.slot?.h === 18 && sf?.card?.frame?.w === 18 && sf?.card?.frame?.h === 18 &&
    sf?.card.frameOverflow === 'hidden' && sf?.card.imgScaled && sf?.card.imgCover === 'cover',
    JSON.stringify(sf?.card))
  check('方旗（CH）：地区行外槽仍是 16×12、里面是 12×12 正方形框（名字列不被挤动）',
    sf?.globe?.slot?.w === 16 && sf?.globe?.slot?.h === 12 && sf?.globe?.frame?.w === 12 && sf?.globe?.frame?.h === 12 &&
    sf?.globe.frameOverflow === 'hidden' && sf?.globe.imgScaled && sf?.globe.imgCover === 'cover',
    JSON.stringify(sf?.globe))
}
// 横向条带：分组标签行与顶栏图标带都不画原生滚动条
{
  const strips = JSON.parse(await js(`(() => {
    const t = document.querySelector('.tab-strip'); const h = document.querySelector('.header-tools')
    return JSON.stringify({ tab: t ? getComputedStyle(t).scrollbarWidth : 'missing', header: h ? getComputedStyle(h).scrollbarWidth : 'missing' })
  })()`))
  check('横向条带：分组标签行 / 顶栏图标带不画原生滚动条',
    strips.tab === 'none' && strips.header === 'none', JSON.stringify(strips))
}
// 页面最外层：原生根滚动条收起，换同一套手绘轨道（固定右缘 + --page-gutter 保住布局宽度）
const pg = await pageGeo()
check('页面最外层：手绘轨道挂出来了（能滚才有）', pg?.railVisible === 'visible' && pg?.scrollableAttr === true,
  `visibility=${pg?.railVisible} scrollable=${pg?.scrollableAttr}`)
check('页面最外层：原生根滚动条收起（scrollbar-width: none、根槽宽 0）',
  pg?.rootScrollbarWidth === 'none' && pg?.rootGutter === 0,
  `scrollbarWidth=${pg?.rootScrollbarWidth} 根槽宽=${pg?.rootGutter}px`)
check('页面最外层：隐藏原生条后 body 用 --page-gutter 保留同宽（不横向跳）',
  !!pg && Math.abs(parseFloat(pg.bodyPadRight) - parseFloat(pg.pageGutterVar)) < 0.1,
  `padding-right=${pg?.bodyPadRight} / --page-gutter=${pg?.pageGutterVar}`)
check('页面最外层：页面确实比窗口长（真的在滚）', !!pg && pg.scrollH > pg.innerH + 20,
  `scrollH=${pg?.scrollH} / innerH=${pg?.innerH}`)
check('页面最外层：轨道固定在视口右缘内、不越出页面',
  !!pg && pg.rail.x >= 0 && pg.rail.right <= pg.innerW + 0.5 && Math.abs(pg.rail.right - (pg.innerW - 1)) <= 1,
  `rail x=${pg?.rail.x} right=${pg?.rail.right} innerW=${pg?.innerW}`)
const wantPageLen = pg ? Math.max(pg.thumbMin, Math.min((pg.rail.h * pg.innerH) / pg.scrollH, pg.rail.h * 0.42, pg.thumbMax)) : 0
check('页面最外层：拇指长度套同一套规则（±2px）', !!pg && Math.abs(pg.thumb.h - wantPageLen) <= 2,
  `拇指 ${pg?.thumb.h}px，应约 ${wantPageLen.toFixed(1)}px（下限 ${pg?.thumbMin} / 上限 ${pg?.thumbMax}）`)
check('页面最外层：滑块贴顶（scrollY=0）', !!pg && Math.abs(pg.thumb.y - pg.rail.y) <= 1,
  `thumb.top=${pg?.thumb.y} rail.top=${pg?.rail.y}`)
check('页面最外层：轨道是装饰（aria-hidden、不进 Tab 顺序）',
  pg?.railHiddenToSR === 'true' && pg?.railTabIndex === -1,
  `aria-hidden=${pg?.railHiddenToSR} tabIndex=${pg?.railTabIndex}`)
// 拖页面滑块：页面跟着滚
{
  const cx = pg.thumb.x + pg.thumb.w / 2
  const cy = pg.thumb.y + Math.min(pg.thumb.h / 2, 40)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy + 40, button: 'left', buttons: 1 })
  await frame(); await frame()
  const draggedP = await pageGeo()
  check('页面最外层：拖滑块，页面跟着滚', !!draggedP && draggedP.scrollY > pg.scrollY + 15,
    `scrollY ${pg.scrollY} → ${draggedP?.scrollY}`)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy + 40, button: 'left', buttons: 0, clickCount: 1 })
  await frame()
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
}
// 滚轮落在页面轨道上
{
  const beforeWheel = await pageGeo()
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pg.rail.x + pg.rail.w / 2, y: pg.rail.y + pg.rail.h * 0.5, deltaX: 0, deltaY: 240, button: 'none' })
  await frame(); await frame()
  const afterWheel = await pageGeo()
  check('页面最外层：滚轮落在轨道上，页面跟着滚', !!afterWheel && afterWheel.scrollY > beforeWheel.scrollY + 100,
    `scrollY ${beforeWheel.scrollY} → ${afterWheel?.scrollY}`)
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
}
// 点页面轨道空白处：跳到对应位置
{
  const cx = pg.rail.x + pg.rail.w / 2
  const cy = pg.rail.y + pg.rail.h * 0.7
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 })
  await frame(); await frame()
  const jumpedP = await pageGeo()
  check('页面最外层：点在轨道空白处跳到对应位置',
    !!jumpedP && jumpedP.scrollY > 50 && jumpedP.scrollY < jumpedP.scrollH - jumpedP.innerH - 10,
    `scrollY ${pg.scrollY} → ${jumpedP?.scrollY}`)
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
}
// 触屏（pointer: coarse）：轨道只当位置指示，pointer-events: none 不拦触摸滚动
{
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await sleep(120)
  const coarse = JSON.parse(await js(`(() => {
    const g = document.querySelector('.globe-panel [data-ink-rail]')
    const p = document.querySelector('[data-page-rail]')
    return JSON.stringify({
      coarse: matchMedia('(pointer: coarse)').matches,
      globePe: g ? getComputedStyle(g).pointerEvents : null,
      pagePe: p ? getComputedStyle(p).pointerEvents : null,
    })
  })()`))
  check('触屏（pointer: coarse）：内部与页面轨道都只当位置指示，不拦原生触摸滚动',
    coarse.coarse === true && coarse.globePe === 'none' && coarse.pagePe === 'none', JSON.stringify(coarse))
  await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await sleep(80)
}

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

const wantLen = g ? Math.max(g.thumbMin, Math.min((g.rail.h * g.clientH) / g.scrollH, g.rail.h * 0.42, g.thumbMax)) : 0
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
const diffRGB = (a, b) => (Array.isArray(a) && Array.isArray(b)) ? a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) : 0
check('悬停滑轨：滑块颜色有可见反馈', diffRGB(hover?.thumbBgRGB, g?.thumbBgRGB) >= 18,
  `常态 rgb(${g?.thumbBgRGB}) → 悬停 rgb(${hover?.thumbBgRGB})`)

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
const wantTraffic = t ? Math.max(t.thumbMin, Math.min((t.rail.h * t.clientH) / t.scrollH, t.rail.h * 0.42, t.thumbMax)) : 0
check('今日流量：拇指同样按封顶规则（±2px）', !!t && Math.abs(t.thumb.h - wantTraffic) <= 2,
  `拇指 ${t?.thumb.h}px，应约 ${wantTraffic.toFixed(1)}px（上限 ${t?.thumbMax}px）`)

/* --------------------------------------------------------------- 三、暗色 */

await boot(true)
const dkGlobe = await globeGeo()
const dkPage = await pageGeo()
check('暗色：页面最外层手绘轨道同样在、原生根槽仍收起',
  dkPage?.railVisible === 'visible' && dkPage?.rootScrollbarWidth === 'none' && dkPage?.rootGutter === 0,
  `visibility=${dkPage?.railVisible} scrollbarWidth=${dkPage?.rootScrollbarWidth} 根槽宽=${dkPage?.rootGutter}px`)
check('暗色：地区列表同样有手绘轨道、同样收起原生槽',
  dkGlobe?.railVisible === 'visible' && dkGlobe?.scrollbarWidth === 'none',
  `visibility=${dkGlobe?.railVisible} scrollbarWidth=${dkGlobe?.scrollbarWidth}`)
check('暗色：地区列表的胶带在深纸上分得出来（亮度差 ≥ 4）', (dkGlobe?.thumbLumDiff ?? 0) >= 4,
  `亮度差 ${dkGlobe?.thumbLumDiff}/255`)
check('暗色：浮层开得出来', await openPop('月度预算'))
const dk = await geoOf('月度预算')
check('暗色：轨道与滑块都在', dk?.railVisible === 'visible' && dk?.scrollbarWidth === 'none', `visibility=${dk?.railVisible}`)
check('暗色：滑块在深纸上分得出来（亮度差 ≥ 4）', (dk?.thumbLumDiff ?? 0) >= 4, `亮度差 ${dk?.thumbLumDiff}/255`)
await shot('scrollbar-dark')

/* ------------------------------ 四、小机群那档（浮层只比窗口长一点点）：把手不许铺满轨道 */

await fetch(`http://127.0.0.1:${PORT}/__count/7`)
await boot(false)
check('夹具 7 台：浮层开得出来', await openPop('今日流量'))
const seven = await geoOf('今日流量')
check('夹具 7 台：复现「只比窗口长一点点」那档', !!seven && seven.scrollH > seven.clientH && seven.scrollH - seven.clientH <= 40,
  `scrollH=${seven?.scrollH} / clientH=${seven?.clientH}`)
check('夹具 7 台：把手仍是小把手（≤ 上限 +1px、≤ 轨道 20%）',
  !!seven && seven.thumb.h <= seven.thumbMax + 1 && seven.thumb.h <= seven.rail.h * 0.20,
  `拇指 ${seven?.thumb.h}px（上限 ${seven?.thumbMax}px）/ 轨道 ${seven?.rail.h}px`)
await js(`(() => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = sc.scrollHeight })()`)
await frame(); await frame()
const sevenEnd = await geoOf('今日流量')
check('夹具 7 台：滚到底把手贴底（封顶不许够不着底）',
  !!sevenEnd && Math.abs(sevenEnd.thumb.bottom - sevenEnd.rail.bottom) <= 2,
  `thumb.bottom=${sevenEnd?.thumb.bottom} rail.bottom=${sevenEnd?.rail.bottom}`)
await shot('scrollbar-seven')

/* ------------------------------------------- 五、内容装得下（4 台）：不该画轨道 */

await fetch(`http://127.0.0.1:${PORT}/__count/4`)
await boot(false)
const fitsGlobe = await globeGeo()
check('4 台：地区列表也装得下（不滚）', !!fitsGlobe && fitsGlobe.scrollH <= fitsGlobe.clientH + 2,
  `scrollH=${fitsGlobe?.scrollH} / clientH=${fitsGlobe?.clientH}`)
check('4 台：地区列表不画轨道', fitsGlobe?.railVisible === 'hidden' && fitsGlobe?.scrollableAttr === false,
  `visibility=${fitsGlobe?.railVisible} scrollable=${fitsGlobe?.scrollableAttr}`)
check('4 台：浮层开得出来', await openPop('月度预算'))
const fits = await geoOf('月度预算')
check('4 台：内容装得下（不滚）', !!fits && fits.scrollH <= fits.clientH + 2, `scrollH=${fits?.scrollH} / clientH=${fits?.clientH}`)
check('4 台：不画轨道', fits?.railVisible === 'hidden' && fits?.scrollableAttr === false,
  `visibility=${fits?.railVisible} scrollable=${fits?.scrollableAttr}`)
await shot('scrollbar-fits')

/* -------------------- 六、极端长列表：下限 JS/CSS 同源，滚到底滑块不顶出轨道 -------------------- */

await js(`(() => {
  const sc = document.querySelector('.globe-rows')
  const items = [...sc.querySelectorAll('.globe-reg')]
  for (let k = 0; k < 150; k++) for (const b of items) sc.appendChild(b.cloneNode(true))
  return true
})()`)
await sleep(350)
await js(`(() => { const sc = document.querySelector('.globe-rows'); sc.scrollTop = sc.scrollHeight; return true })()`)
await frame(); await frame()
const extreme = await globeGeo()
const wantExtreme = extreme ? Math.max(extreme.thumbMin, Math.min((extreme.rail.h * extreme.clientH) / extreme.scrollH, extreme.rail.h * 0.42, extreme.thumbMax)) : 0
check('极端长列表：拇指按 JS/CSS 同一个下限画（不再被 min-height 暗中撑高）',
  !!extreme && Math.abs(extreme.thumb.h - wantExtreme) <= 2,
  `拇指 ${extreme?.thumb.h}px，应约 ${wantExtreme.toFixed(1)}px（下限 ${extreme?.thumbMin}px）`)
check('极端长列表：滚到底拇指仍贴底（±2px）',
  !!extreme && Math.abs(extreme.thumb.bottom - extreme.rail.bottom) <= 2,
  `thumb.bottom=${extreme?.thumb.bottom} rail.bottom=${extreme?.rail.bottom}`)

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
