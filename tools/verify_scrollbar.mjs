// 滚动条的验收（2026-12-31 改版：两枚明细浮层与地区列表按站长要求**隐藏滑动条、保留滚动**）：
//   · 两个明细浮层（月度预算 / 今日流量）与地球卡片里的地区列表：原生滚动条仍收起
//     （scrollbar-width: none、槽宽 0），手绘轨道（InkScroll 的 `data-ink-rail` / `[data-detail-rail]`）
//     也不再挂载；滚动本身照旧（滚轮、键盘、触屏），底部渐隐遮罩（"下面还有"）继续工作；
//     原来为滑轨让出的右缘宽度收回（明细浮层左右 padding 对称 10px，地区列表不留空槽）。
//   · 页面最外层那条手绘轨道（PageScrollRail）**保留**：能滚才出现、固定贴视口右缘、
//     --page-gutter 保住布局宽度、可拖/可滚轮/可点、读屏与 Tab 不出现、触屏不拦滚动。
//   · 分类横向条带（分组标签 / 顶栏图标带）不画原生滚动条；基部方旗（CH）尺寸不被动。
//
// 为什么不用 `--hide-scrollbars`：这条护栏判的就是「原生滚动条在不在」，藏起来量等于什么都没量。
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


const rectOf = `const r = (el) => { if (!el) return null; const g = el.getBoundingClientRect(); return { x: +g.left.toFixed(1), y: +g.top.toFixed(1), w: +g.width.toFixed(1), h: +g.height.toFixed(1), right: +g.right.toFixed(1), bottom: +g.bottom.toFixed(1) } }`

/** 量一份明细浮层的几何：浮层 / 滚动区、有没有轨道、原生槽宽与 padding。 */
const GEO = (title) => js(`(() => {
  ${rectOf}
  const b = [...document.querySelectorAll('[tabindex="0"]')].find((x) => x.innerText.startsWith(${JSON.stringify(title)}))
  const pop = b?.querySelector('[data-budget-detail]')
  if (!pop) return null
  const sc = pop.querySelector('[data-detail-scroll]')
  if (!sc) return null
  const cs = getComputedStyle(sc)
  const rail = pop.querySelector('[data-detail-rail], [data-ink-rail], [data-ink-thumb], [data-detail-thumb]')
  const rows = [...pop.querySelectorAll('[data-budget-row], [data-traffic-row]')]
  const textRight = rows.reduce((mx, row) => Math.max(mx, row.lastElementChild ? row.lastElementChild.getBoundingClientRect().right : 0), 0)
  return JSON.stringify({
    pop: r(pop), sc: r(sc), railExists: !!rail,
    scrollbarWidth: cs.scrollbarWidth, gutter: sc.offsetWidth - sc.clientWidth,
    padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight),
    scrollTop: Math.round(sc.scrollTop), scrollH: sc.scrollHeight, clientH: sc.clientHeight,
    more: sc.hasAttribute('data-detail-more'), scTabIndex: sc.tabIndex,
    textRight: +textRight.toFixed(1), pageY: Math.round(window.scrollY),
  })
})()`)
const geoOf = async (title) => JSON.parse(await GEO(title))

/** 地区列表（.globe-rows）：没有轨道、原生条收起、能滚。 */
const globeGeo = async () => JSON.parse(await js(`(() => {
  ${rectOf}
  const panel = document.querySelector('.globe-panel')
  const sc = panel?.querySelector('.globe-rows')
  if (!panel || !sc) return JSON.stringify(null)
  const cs = getComputedStyle(sc)
  const wrap = sc.closest('[data-ink-wrap]')
  const rail = panel.querySelector('[data-ink-rail], [data-detail-rail], [data-ink-thumb], [data-detail-thumb]')
  const textRight = [...sc.querySelectorAll('.globe-reg b')].reduce((mx, b) => Math.max(mx, b.getBoundingClientRect().right), 0)
  return JSON.stringify({
    sc: r(sc), railExists: !!rail,
    scrollbarWidth: cs.scrollbarWidth, gutter: sc.offsetWidth - sc.clientWidth,
    padR: parseFloat(cs.paddingRight), wrapMarginRight: wrap ? parseFloat(getComputedStyle(wrap).marginRight) : null,
    scrollTop: Math.round(sc.scrollTop), scrollH: sc.scrollHeight, clientH: sc.clientHeight,
    more: sc.hasAttribute('data-ink-more'), scTabIndex: sc.tabIndex,
    textRight: +textRight.toFixed(1), panelRight: +panel.getBoundingClientRect().right.toFixed(1),
    pageY: Math.round(window.scrollY),
  })
})()`))

/** 页面最外层那条手绘滚动条（PageScrollRail）的几何与布局占位 —— 与改版前一样保留。 */
const pageGeo = async () => JSON.parse(await js(`(() => {
  ${rectOf}
  const rail = document.querySelector('[data-page-rail]')
  const thumb = rail?.querySelector('[data-ink-thumb]')
  if (!rail || !thumb) return JSON.stringify(null)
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
    railHiddenToSR: rail.getAttribute('aria-hidden'), railTabIndex: rail.tabIndex, railPointerEvents: cs.pointerEvents,
  })
})()`))

/** 方旗（瑞士 CH）：卡片（Country）与地区行（RegionFlag）都应是「外槽不变宽 + 正方形框」。 */
const squareFlagGeo = async () => JSON.parse(await js(`(() => {
  ${rectOf}
  const cardSlot = document.querySelector('[data-node-card] .country-flag-slot')
  const cardImg = cardSlot?.querySelector('img[src="/flags/CH.svg"]')
  const cardFrame = cardImg?.closest('.flag-square')
  const region = [...document.querySelectorAll('.globe-rows .globe-reg')].find((b) => (b.textContent || '').includes('Zurich'))
  const globeSlot = region?.querySelector('.globe-reg-flag-slot')
  const globeImg = globeSlot?.querySelector('img[src="/flags/CH.svg"]')
  const globeFrame = globeImg?.closest('.flag-square')
  return JSON.stringify({
    card: { slot: r(cardSlot), frame: r(cardFrame), frameOverflow: cardFrame ? getComputedStyle(cardFrame).overflow : null,
      imgScaled: cardImg ? getComputedStyle(cardImg).transform !== 'none' : false, imgCover: cardImg ? getComputedStyle(cardImg).objectFit : null },
    globe: { slot: r(globeSlot), frame: r(globeFrame), frameOverflow: globeFrame ? getComputedStyle(globeFrame).overflow : null,
      imgScaled: globeImg ? getComputedStyle(globeImg).transform !== 'none' : false, imgCover: globeImg ? getComputedStyle(globeImg).objectFit : null },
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

/** 在元素中央发一次真实的滚轮事件（CDP Input），返回前后几何。 */
async function wheelOn(rect, dy = 240) {
  const x = rect.x + rect.w / 2, y = rect.y + Math.min(rect.h / 2, 120)
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, button: 'none' })
  await frame(); await frame()
}

/* ------------------------------------------------------- 一、28 台（滚动条隐藏、滚动保留） */

await boot(false)

/* --- 地区列表 --- */
const gl = await globeGeo()
check('地区列表：原生滚动条收起（scrollbar-width: none）', gl?.scrollbarWidth === 'none', `scrollbarWidth=${gl?.scrollbarWidth}`)
check('地区列表：滚动条槽宽 0', gl?.gutter === 0, `槽宽 ${gl?.gutter}px`)
check('地区列表：不再挂手绘轨道（滑动条整个隐藏）', gl?.railExists === false, `railExists=${gl?.railExists}`)
check('地区列表：为滑轨让出的右缘收回（padding-right 0、wrap 无负外边距）',
  gl?.padR === 0 && gl?.wrapMarginRight === 0, `padR=${gl?.padR} wrapMarginRight=${gl?.wrapMarginRight}`)
check('地区列表：比窗口长（真的能滚）', !!gl && gl.scrollH > gl.clientH + 20, `scrollH=${gl?.scrollH} / clientH=${gl?.clientH}`)
check('地区列表：滚动区本身不进 Tab 顺序（行本来就是按钮）', gl?.scTabIndex === -1, `tabIndex=${gl?.scTabIndex}`)
check('地区列表：台数列不越出侧栏右沿', !!gl && gl.textRight <= gl.panelRight, `字右沿 ${gl?.textRight} / 面板右沿 ${gl?.panelRight}`)
check('地区列表：初始有底部渐隐提示（下面还有）', gl?.more === true, `data-ink-more=${gl?.more}`)
// 滚轮落在地区列表上：滚的是列表、页面不动
{
  await js(`document.querySelector('.globe-rows').scrollIntoView({ block: 'center' })`)
  await frame()
  const g0 = await globeGeo()
  await wheelOn(g0.sc, 240)
  const g1 = await globeGeo()
  check('地区列表：滚轮能滚动（保留滚动功能）', g1.scrollTop > g0.scrollTop + 15, `scrollTop ${g0.scrollTop} → ${g1.scrollTop}`)
  check('地区列表：滚轮滚的是列表、页面不跟着动', g1.pageY === g0.pageY, `pageY ${g0.pageY} → ${g1.pageY}`)
  await js(`(() => { const sc = document.querySelector('.globe-rows'); sc.scrollTop = sc.scrollHeight; return true })()`)
  await frame(); await frame()
  const gEnd = await globeGeo()
  check('地区列表：滚到底渐隐遮罩收起', gEnd?.more === false, `data-ink-more=${gEnd?.more}`)
  await js(`(() => { const sc = document.querySelector('.globe-rows'); sc.scrollTop = 0; return true })()`)
  await frame(); await frame()
}

// 方旗（瑞士 CH）：卡片与地区行都用正方形框，外槽尺寸保持不变
{
  const sf = await squareFlagGeo()
  check('方旗（CH）：卡片外槽仍是 24×18、里面是 18×18 正方形框（裁掉透明留白）',
    sf?.card?.slot?.w === 24 && sf?.card?.slot?.h === 18 && sf?.card?.frame?.w === 18 && sf?.card?.frame?.h === 18 &&
    sf?.card.frameOverflow === 'hidden' && sf?.card.imgScaled && sf?.card.imgCover === 'cover', JSON.stringify(sf?.card))
  check('方旗（CH）：地区行外槽仍是 16×12、里面是 12×12 正方形框（名字列不被挤动）',
    sf?.globe?.slot?.w === 16 && sf?.globe?.slot?.h === 12 && sf?.globe?.frame?.w === 12 && sf?.globe?.frame?.h === 12 &&
    sf?.globe.frameOverflow === 'hidden' && sf?.globe.imgScaled && sf?.globe.imgCover === 'cover', JSON.stringify(sf?.globe))
}
// 横向条带：分组标签行与顶栏图标带都不画原生滚动条
{
  const strips = JSON.parse(await js(`(() => {
    const t = document.querySelector('.tab-strip'); const h = document.querySelector('.header-tools')
    return JSON.stringify({ tab: t ? getComputedStyle(t).scrollbarWidth : 'missing', header: h ? getComputedStyle(h).scrollbarWidth : 'missing' })
  })()`))
  check('横向条带：分组标签行 / 顶栏图标带不画原生滚动条', strips.tab === 'none' && strips.header === 'none', JSON.stringify(strips))
}
// 页面最外层：手绘轨道保留（与改版前同判据）
{
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
  const pg = await pageGeo()
  check('页面最外层：手绘轨道挂出来了（能滚才有）', pg?.railVisible === 'visible' && pg?.scrollableAttr === true,
    `visibility=${pg?.railVisible} scrollable=${pg?.scrollableAttr}`)
  check('页面最外层：原生根滚动条收起（scrollbar-width: none、根槽宽 0）',
    pg?.rootScrollbarWidth === 'none' && pg?.rootGutter === 0, `scrollbarWidth=${pg?.rootScrollbarWidth} 根槽宽=${pg?.rootGutter}px`)
  check('页面最外层：隐藏原生条后 body 用 --page-gutter 保留同宽（不横向跳）',
    !!pg && Math.abs(parseFloat(pg.bodyPadRight) - parseFloat(pg.pageGutterVar)) < 0.1,
    `padding-right=${pg?.bodyPadRight} / --page-gutter=${pg?.pageGutterVar}`)
  check('页面最外层：页面确实比窗口长（真的在滚）', !!pg && pg.scrollH > pg.innerH + 20, `scrollH=${pg?.scrollH} / innerH=${pg?.innerH}`)
  check('页面最外层：轨道固定在视口右缘内、不越出页面',
    !!pg && pg.rail.x >= 0 && pg.rail.right <= pg.innerW + 0.5 && Math.abs(pg.rail.right - (pg.innerW - 1)) <= 1,
    `rail x=${pg?.rail.x} right=${pg?.rail.right} innerW=${pg?.innerW}`)
  const wantPageLen = pg ? Math.max(pg.thumbMin, Math.min((pg.rail.h * pg.innerH) / pg.scrollH, pg.rail.h * 0.42, pg.thumbMax)) : 0
  check('页面最外层：拇指长度套同一套规则（±2px）', !!pg && Math.abs(pg.thumb.h - wantPageLen) <= 2,
    `拇指 ${pg?.thumb.h}px，应约 ${wantPageLen.toFixed(1)}px（下限 ${pg?.thumbMin} / 上限 ${pg?.thumbMax}）`)
  check('页面最外层：滑块贴顶（scrollY=0）', !!pg && Math.abs(pg.thumb.y - pg.rail.y) <= 1, `thumb.top=${pg?.thumb.y} rail.top=${pg?.rail.y}`)
  check('页面最外层：轨道是装饰（aria-hidden、不进 Tab 顺序）', pg?.railHiddenToSR === 'true' && pg?.railTabIndex === -1,
    `aria-hidden=${pg?.railHiddenToSR} tabIndex=${pg?.railTabIndex}`)
  // 拖页面滑块：页面跟着滚
  const cx = pg.thumb.x + pg.thumb.w / 2, cy = pg.thumb.y + Math.min(pg.thumb.h / 2, 40)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy + 40, button: 'left', buttons: 1 })
  await frame(); await frame()
  const draggedP = await pageGeo()
  check('页面最外层：拖滑块，页面跟着滚', !!draggedP && draggedP.scrollY > pg.scrollY + 15, `scrollY ${pg.scrollY} → ${draggedP?.scrollY}`)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy + 40, button: 'left', buttons: 0, clickCount: 1 })
  await frame()
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
  // 滚轮落在页面轨道上
  const beforeWheel = await pageGeo()
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pg.rail.x + pg.rail.w / 2, y: pg.rail.y + pg.rail.h * 0.5, deltaX: 0, deltaY: 240, button: 'none' })
  await frame(); await frame()
  const afterWheel = await pageGeo()
  check('页面最外层：滚轮落在轨道上，页面跟着滚', !!afterWheel && afterWheel.scrollY > beforeWheel.scrollY + 100, `scrollY ${beforeWheel.scrollY} → ${afterWheel?.scrollY}`)
  await js(`window.scrollTo(0, 0)`); await frame(); await frame()
  // 触屏（pointer: coarse）下页面轨道不拦触摸滚动
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await sleep(120)
  const coarse = JSON.parse(await js(`(() => { const p = document.querySelector('[data-page-rail]'); return JSON.stringify({ coarse: matchMedia('(pointer: coarse)').matches, pagePe: p ? getComputedStyle(p).pointerEvents : null, globeRail: !!document.querySelector('.globe-panel [data-ink-rail]') }) })()`))
  check('触屏（pointer: coarse）：页面轨道只当位置指示（pointer-events: none），地区列表已无轨道', coarse.coarse === true && coarse.pagePe === 'none' && coarse.globeRail === false, JSON.stringify(coarse))
  await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await sleep(80)
}

/* --- 「月度预算」浮层 --- */
check('浮层开得出来', await openPop('月度预算'))
let g = await geoOf('月度预算')
check('浮层：原生滚动条收起（scrollbar-width: none）', g?.scrollbarWidth === 'none', `scrollbarWidth=${g?.scrollbarWidth}`)
check('浮层：滚动条槽宽 0', g?.gutter === 0, `槽宽 ${g?.gutter}px`)
check('浮层：不再挂手绘轨道（滑动条隐藏）', g?.railExists === false, `railExists=${g?.railExists}`)
check('浮层：左右内边距对称 10px（滑轨让位已收回）', !!g && Math.abs(g.padL - 10) < 0.6 && Math.abs(g.padR - 10) < 0.6, `padL=${g?.padL} padR=${g?.padR}`)
check('浮层：内容比窗口长（真的能滚）', !!g && g.scrollH > g.clientH + 40, `scrollH=${g?.scrollH} / clientH=${g?.clientH}`)
check('浮层：滚动区仍是键盘入口（tabIndex 0）', g?.scTabIndex === 0, `tabIndex=${g?.scTabIndex}`)
check('浮层：初始有底部渐隐提示（下面还有）', g?.more === true, `data-detail-more=${g?.more}`)
check('浮层：金额列不越出浮层右沿', !!g && g.textRight <= g.pop.right + 0.5, `字右沿 ${g?.textRight} / 浮层右沿 ${g?.pop?.right}`)
// 滚轮滚浮层、页面不动
{
  const before = await geoOf('月度预算')
  await wheelOn(before.sc, 260)
  const after = await geoOf('月度预算')
  check('浮层：滚轮能滚动这一节', after.scrollTop > before.scrollTop + 60, `scrollTop ${before.scrollTop} → ${after.scrollTop}`)
  check('浮层：滚轮时背后页面不动', after.pageY === before.pageY, `pageY ${before.pageY} → ${after.pageY}`)
}
// 键盘：聚焦滚动区后方向键照旧能滚
await js(`(async () => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = 0; sc.focus(); await new Promise((r) => setTimeout(r, 100)) })()`)
const beforeKey = await geoOf('月度预算')
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40, key: 'ArrowDown', code: 'ArrowDown' })
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40, key: 'ArrowDown', code: 'ArrowDown' })
await frame(); await frame()
const keyed = await geoOf('月度预算')
check('浮层：键盘方向键仍能滚这一节', keyed.scrollTop > beforeKey.scrollTop, `scrollTop ${beforeKey.scrollTop} → ${keyed.scrollTop}`)
// 滚到底：渐隐撤掉
await js(`(() => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = sc.scrollHeight })()`)
await frame(); await frame()
const bottom = await geoOf('月度预算')
check('浮层：滚到底渐隐遮罩同时收起', bottom?.more === false, `data-detail-more=${bottom?.more}`)
await shot('scrollbar-budget-bottom')

/* --- 「今日流量」浮层同一套 --- */
check('今日流量浮层也开了', await openPop('今日流量'))
const t = await geoOf('今日流量')
check('今日流量：同样无轨道、原生槽收起', t?.railExists === false && t?.scrollbarWidth === 'none' && t?.gutter === 0,
  `railExists=${t?.railExists} scrollbarWidth=${t?.scrollbarWidth} gutter=${t?.gutter}`)
check('今日流量：同样能滚', !!t && t.scrollH > t.clientH + 40, `scrollH=${t?.scrollH} / clientH=${t?.clientH}`)
{
  const before = await geoOf('今日流量')
  await wheelOn(before.sc, 240)
  const after = await geoOf('今日流量')
  check('今日流量：滚轮能滚动', after.scrollTop > before.scrollTop + 40, `scrollTop ${before.scrollTop} → ${after.scrollTop}`)
}

/* --------------------------------------------------------------- 二、暗色 */
await boot(true)
const dkGlobe = await globeGeo()
const dkPage = await pageGeo()
check('暗色：页面最外层手绘轨道同样在、原生根槽仍收起',
  dkPage?.railVisible === 'visible' && dkPage?.rootScrollbarWidth === 'none' && dkPage?.rootGutter === 0,
  `visibility=${dkPage?.railVisible} scrollbarWidth=${dkPage?.rootScrollbarWidth} 根槽宽=${dkPage?.rootGutter}px`)
check('暗色：地区列表仍无轨道、原生槽仍收起', dkGlobe?.railExists === false && dkGlobe?.scrollbarWidth === 'none',
  `railExists=${dkGlobe?.railExists} scrollbarWidth=${dkGlobe?.scrollbarWidth}`)
check('暗色：浮层开得出来', await openPop('月度预算'))
const dk = await geoOf('月度预算')
check('暗色：浮层同样无轨道、原生槽收起', dk?.railExists === false && dk?.scrollbarWidth === 'none' && dk?.gutter === 0,
  `railExists=${dk?.railExists} scrollbarWidth=${dk?.scrollbarWidth}`)
await shot('scrollbar-dark')

/* ------------------------------ 三、小机群那档（浮层只比窗口长一点点）：滚动照旧 */
await fetch(`http://127.0.0.1:${PORT}/__count/7`)
await boot(false)
check('夹具 7 台：浮层开得出来', await openPop('今日流量'))
const seven = await geoOf('今日流量')
check('夹具 7 台：复现「只比窗口长一点点」那档', !!seven && seven.scrollH > seven.clientH && seven.scrollH - seven.clientH <= 40,
  `scrollH=${seven?.scrollH} / clientH=${seven?.clientH}`)
check('夹具 7 台：滑动条同样隐藏', seven?.railExists === false, `railExists=${seven?.railExists}`)
await js(`(() => { const sc = document.querySelector('[data-detail-scroll]'); sc.scrollTop = sc.scrollHeight })()`)
await frame(); await frame()
const sevenEnd = await geoOf('今日流量')
check('夹具 7 台：程序滚到底 → 渐隐遮罩撤掉', sevenEnd?.more === false, `data-detail-more=${sevenEnd?.more}`)
await shot('scrollbar-seven')

/* ------------------------------------------- 四、内容装得下（4 台）：没有滑动条也没有遮罩 */
await fetch(`http://127.0.0.1:${PORT}/__count/4`)
await boot(false)
const fitsGlobe = await globeGeo()
check('4 台：地区列表也装得下（不滚）', !!fitsGlobe && fitsGlobe.scrollH <= fitsGlobe.clientH + 2, `scrollH=${fitsGlobe?.scrollH} / clientH=${fitsGlobe?.clientH}`)
check('4 台：地区列表无轨道、无渐隐', fitsGlobe?.railExists === false && fitsGlobe?.more === false, `railExists=${fitsGlobe?.railExists} more=${fitsGlobe?.more}`)
check('4 台：浮层开得出来', await openPop('月度预算'))
const fits = await geoOf('月度预算')
check('4 台：内容装得下（不滚）', !!fits && fits.scrollH <= fits.clientH + 2, `scrollH=${fits?.scrollH} / clientH=${fits?.clientH}`)
check('4 台：同样无轨道、无渐隐', fits?.railExists === false && fits?.more === false, `railExists=${fits?.railExists} more=${fits?.more}`)
await shot('scrollbar-fits')

/* -------------------- 五、极端长列表：没有滑条也照样能滚到底 */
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
check('极端长列表：无轨道但滚得动、滚到底贴底', extreme?.railExists === false && !!extreme && Math.abs(extreme.scrollTop - (extreme.scrollH - extreme.clientH)) <= 2,
  `scrollTop=${extreme?.scrollTop} max=${extreme ? extreme.scrollH - extreme.clientH : '?'} railExists=${extreme?.railExists}`)

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
