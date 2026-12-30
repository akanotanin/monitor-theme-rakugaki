// 「节点地球」开关 + 「主题模式」四档的验收（站点设置 → 页面行为）：
//   · themeMode = light / dark：页面直接照那一档上色（与访客的系统偏好无关）
//   · themeMode = system：跟访客系统的 prefers-color-scheme 走（两档各验一次）
//   · themeMode = auto：按**北京时间** 19:00–07:00 用暗色 —— 用 CDP 把时钟冻在
//     北京时间 22:00 与 14:00 各跑一次（冻结的是页面里的 Date，不改本机时间）
//   · globeOn = false：整个地球面板不渲染（不是藏起来）、**顶栏那枚地球开关也不出现**
//     ——「面板即事实」：站长关掉这一块之后，页面上不该留一个点得动却什么也不开的按钮；
//     访客存在自己浏览器里的旧偏好也不许把站长关掉的整块顶回来。
//   · 访客自己的选择优先：站点设 light、访客 localStorage 记着 dark → 页面是暗的；
//     站点设 globeOn=开、访客自己关过 → 地球不渲染但**开关还在**（他自己能开回来）
//   · 暗色：卡片/纸 分得开、且暖面仍亮于卡片（2026-10-17 口径；防「抬升面调回去 / 只抬一半」的回退）
//
// 用法：node tools/verify_appearance.mjs
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { assertDistFresh } from "./_dist-fresh.mjs"
import { findChrome } from "./_chrome.mjs"
assertDistFresh()

const PORT = Number(process.env.APPEAR_PORT || 5203)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' }
const NODES = { nodes: [{ id: 'a', name: '演示节点', country: 'JP', group: '亚太', os: 'Debian 12', cpu_name: 'EPYC', cpu_cores: 2, mem_total: 2147483648, disk_total: 42949672960, virt: 'kvm', arch: 'x86_64', last_seen: 1, public: true, online: true }] }
/** 当前这一轮要吐的站点配置（每次导航前改）。 */
let CONFIG = { listTop: 'none', cardStyle: 'plain' }

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const path = url.pathname
  if (path.startsWith('/api/')) {
    const body = path === '/api/me' ? { authed: false, github: false, public_page: true, site: `http://127.0.0.1:${PORT}`, site_name: '外观验收' }
      : path === '/api/nodes' ? NODES : path.endsWith('/config') ? CONFIG : {}
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(JSON.stringify(body))
  }
  const file = join('dist', normalize(path === '/' ? '/index.html' : path).replace(/^(\.[/\\])+/, ''))
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'] })
    return res.end(readFileSync('dist/index.html'))
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${PORT}`

const CHROME = findChrome()
// ★ 前几轮偶发「Chrome 起不来」（rc=1、整批 sweep 变红，单独重跑又过）：调试端口随机撞车或
//   复用 %TEMP%/appearance-<dbg> 被上一轮残留锁住。改成高位随机端口 + 每次唯一 profile，起不来重试。
let chrome = null, wsUrl = null, dbg = 0
for (let attempt = 0; attempt < 3 && !wsUrl; attempt++) {
  dbg = 10000 + Math.floor(Math.random() * 2000) + attempt * 3
  const profile = (process.env.TEMP || '/tmp').replace(/\\/g, '/') + `/appearance-${dbg}-${Date.now()}-${attempt}`
  chrome?.kill()
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${dbg}`, '--remote-allow-origins=*', '--no-first-run', '--disable-gpu',
    '--hide-scrollbars', '--window-size=1280,900', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' })
  for (let i = 0; i < 40 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl } catch { /* 等它起来 */ }
    if (!wsUrl) await sleep(250)
  }
  if (!wsUrl) { try { chrome.kill() } catch { /* 已退 */ } await sleep(400); console.log(`第 ${attempt + 1} 次启动 Chrome（端口 ${dbg}）没起来，换端口重试`) }
}
if (!wsUrl) throw new Error('Chrome 起不来：先看看是不是堆了太多测试实例（按 --user-data-dir 前缀清一遍）')
let id = 0
const pending = new Map()
const ws = new WebSocket(wsUrl)
await new Promise((r) => { ws.onopen = r })
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
const js = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
await send('Runtime.enable'); await send('Page.enable')

let pass = 0, fail = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); if (ok) pass++; else fail++ }

/**
 * 冻结页面里的 Date（auto 档靠它判北京时间的钟点）。
 *
 * ★移除必须带 `identifier`：`Page.removeScriptToEvaluateOnNewDocument({})` 会回
 * `-32602 Invalid parameters`，而这里的 `.catch(() => { })` 又把错误吞掉 —— 冻结脚本
 * 于是跨场景一路累积，后面每一个场景的 Date 都停在第一次冻的那个钟点上（实测：解冻之后
 * `new Date()` 仍返回冻结值），auto 档的白天/夜间两条断言因此互相污染。
 * 改成记下每一条注入脚本的 id，移除时逐条传回去。
 */
const frozenIds = []
async function setFrozen(iso) {
  while (frozenIds.length) {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozenIds.pop() })
  }
  const added = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: iso
      ? `(() => { const R = Date; const fixed = new R(${JSON.stringify(iso)}).getTime(); class D extends R { constructor(...a) { if (!a.length) super(fixed); else super(...a) } static now() { return fixed } } window.Date = D })()`
      : 'true',
  })
  const identifier = added?.result?.identifier
  // 拿不到 id 就等于移除不了：宁可当场炸掉，也别让它静默污染后面的场景。
  if (identifier === undefined) throw new Error('Page.addScriptToEvaluateOnNewDocument 没回 identifier，冻结无法移除')
  frozenIds.push(identifier)
}

async function load({ config, systemDark = false, visitor = null, globePref = undefined, freeze = null }) {
  CONFIG = config
  await setFrozen(freeze)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: systemDark ? 'dark' : 'light' }] })
  await send('Page.navigate', { url: `${BASE}/` })
  for (let i = 0; i < 60; i++) { await sleep(200); if (await js('!!document.querySelector("header")')) break }
  await sleep(1200)
  // ★ 访客那一项要**显式清掉**才算「没记过」：同一个 profile 里上一次场景写下的 theme 会留着，
  //   不清理就会把「跟着站点走」验成一个带残留值的状态（看着通过、其实没验到）。
  if (visitor === null) await js("localStorage.removeItem('theme')")
  else if (visitor !== undefined) await js(`localStorage.setItem('theme', ${JSON.stringify(visitor)})`)
  // ★ 访客那枚地球偏好（`rakugaki:globe`）同理要显式清掉才算「没动过」：同一个 profile 里
  //   上一轮写下的值会留着，不清理就会把「站长关掉」验成一个带残值的状态（看着通过、其实没验到）。
  if (globePref === undefined) await js("localStorage.removeItem('rakugaki:globe')")
  else await js(`localStorage.setItem('rakugaki:globe', ${JSON.stringify(String(globePref))})`)
  if (visitor !== undefined || globePref !== undefined) { await send('Page.reload'); await sleep(1500) }
  return JSON.parse(await js(`JSON.stringify({
    dark: document.documentElement.classList.contains('dark'),
    // 原生控件那一档必须与页面实际明暗同档（不是首帧脚本按系统猜的那一档）。
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    globe: !!document.querySelector('.globe-atlas svg'),
    globePanel: !!document.querySelector('.globe-panel'),
    globeToggle: !!document.querySelector('.globe-toggle'),
    ls: (() => { const o = {}; try { for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); o[k] = localStorage.getItem(k) } } catch {} return o })(),
    // theme-color（手机浏览器那一圈）：App 起来之后应当只剩一份没有 media 的，值等于页面实际底色。
    themeColors: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => ({ content: m.content, media: m.getAttribute('media') })),
    // 进度条填色的**有效颜色**：token 是 color-mix() 之类，正则抠数字会得到垃圾，颜色一律经 canvas 合成。
    // 卡片底还常常是透明的，先合成到页面底上，才是访客看到的那一层。
    meter: (() => {
      const card = [...document.querySelectorAll('[data-slot=card]')].find((c) => c.querySelector('.sk-bar'))
      if (!card) return null
      const bar = card.querySelector('.sk-bar')
      const fill = bar.firstElementChild
      if (!fill) return null
      const paint = (under, top) => {
        const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')
        if (under) { x.fillStyle = under; x.fillRect(0, 0, 1, 1) }
        if (top) { x.fillStyle = top; x.fillRect(0, 0, 1, 1) }
        const d = x.getImageData(0, 0, 1, 1).data
        return { rgb: 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')', alpha: +(d[3] / 255).toFixed(3) }
      }
      const body = getComputedStyle(document.body).backgroundColor
      const cardEff = paint(body, getComputedStyle(card).backgroundColor).rgb
      const text = card.querySelector('h3')
      const fillRaw = getComputedStyle(fill).backgroundColor
      return {
        alpha: paint(null, fillRaw).alpha,
        fill: paint(cardEff, fillRaw).rgb,
        text: text ? paint(cardEff, getComputedStyle(text).color).rgb : null,
        card: cardEff,
      }
    })(),
    // 卡面与暖面（2026-10-17「暗色下卡片与页面底分得开」那条判据用）：同样取**合成后**的有效色。
    surface: (() => {
      const paint = (under, top) => {
        const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')
        if (under) { x.fillStyle = under; x.fillRect(0, 0, 1, 1) }
        x.fillStyle = top; x.fillRect(0, 0, 1, 1)
        const d = x.getImageData(0, 0, 1, 1).data
        return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'
      }
      const card = document.querySelector('main [data-node-card], [data-slot=card]')
      if (!card) return null
      const cardEff = paint(getComputedStyle(document.body).backgroundColor, getComputedStyle(card).backgroundColor)
      const warmRaw = getComputedStyle(document.documentElement).getPropertyValue('--paper-warm').trim() || 'transparent'
      return { card: cardEff, line: paint(cardEff, getComputedStyle(card).borderTopColor), warm: paint(cardEff, warmRaw) }
    })(),
    bodyBg: (() => {
      const c = document.createElement('canvas'); c.width = c.height = 1
      const x = c.getContext('2d'); if (!x) return null
      x.fillStyle = getComputedStyle(document.body).backgroundColor
      x.fillRect(0, 0, 1, 1)
      const d = x.getImageData(0, 0, 1, 1).data
      return 'rgb(' + d[0] + ', ' + d[1] + ', ' + d[2] + ')'
    })(),
  })`))
}

console.log('=== 主题模式四档 ===')
let s = await load({ config: { themeMode: 'light', globeOn: true }, systemDark: true })
check('light：站点设亮色，访客系统是暗色 → 页面仍是亮色', s.dark === false, `dark=${s.dark}`)
check('light：原生控件那一档也跟着页面（color-scheme=light）', s.colorScheme === 'light', `colorScheme=${s.colorScheme}`)
s = await load({ config: { themeMode: 'dark', globeOn: true }, systemDark: false })
check('dark：站点设暗色，访客系统是亮色 → 页面是暗色', s.dark === true, `dark=${s.dark}`)
check('★ dark：站内暗色、系统亮色时原生滚动条也转暗', s.colorScheme === 'dark', `colorScheme=${s.colorScheme}`)
s = await load({ config: { themeMode: 'system', globeOn: true }, systemDark: true })
check('system：跟访客系统走（暗）', s.dark === true, `dark=${s.dark}`)
s = await load({ config: { themeMode: 'system', globeOn: true }, systemDark: false })
check('system：跟访客系统走（亮）', s.dark === false, `dark=${s.dark}`)
// 北京时间 22:00（UTC 14:00）该是暗的；14:00（UTC 06:00）该是亮的
s = await load({ config: { themeMode: 'auto', globeOn: true }, systemDark: false, freeze: '2026-10-07T14:00:00Z' })
check('auto：北京时间 22:00（夜里）→ 暗色', s.dark === true, `dark=${s.dark}`)
s = await load({ config: { themeMode: 'auto', globeOn: true }, systemDark: true, freeze: '2026-10-07T06:00:00Z' })
check('auto：北京时间 14:00（白天）→ 亮色', s.dark === false, `dark=${s.dark}`)
s = await load({ config: { themeMode: 'auto', globeOn: true }, systemDark: false, freeze: '2026-10-07T23:30:00Z' })
check('auto：北京时间 07:30（刚过夜界）→ 亮色', s.dark === false, `dark=${s.dark}`)


console.log('\n=== theme-color（手机浏览器那一圈）===')
// 判据：跟着**页面实际用的**档走（不是系统的）—— 站长的「随北京时间自动」在夜里与系统
// 相反时，只有这一步才对得上；index.html 那两份带 media 的静态兜底应当被摘掉。
// ★亮底色按**本皮肤**取（jikasei 是近白 #fafafa、rakugaki 是纸色 #faf9f5）：先跑一趟「站点亮色」
//   把那次的 body 底色记下来当基准 —— 写死 jikasei 那个值在别的皮肤上会假红（实测踩过）。
const tcOf = (x) => ({ live: (x.themeColors || []).filter((m) => !m.media), all: x.themeColors, bg: x.bodyBg })
s = await load({ config: { themeMode: 'light', globeOn: true }, systemDark: true })
let tc = tcOf(s)
const LIGHT_BG = tc.bg
check('theme-color：只剩一份（App 起来后把 index.html 那两份静态兜底摘掉了）', tc.live.length === 1, JSON.stringify(tc.all))
check('theme-color：站点设亮色、访客系统是暗色 → 仍取页面的亮底色（不是系统的暗色）',
  tc.live[0]?.content === tc.bg && tc.bg === LIGHT_BG, `meta=${tc.live[0]?.content} 底色=${tc.bg}`)
s = await load({ config: { themeMode: 'dark', globeOn: true }, systemDark: false })
tc = tcOf(s)
check('theme-color：站点设暗色 → 取暗底色', tc.live[0]?.content === tc.bg && tc.bg !== LIGHT_BG, `meta=${tc.live[0]?.content} 底色=${tc.bg}`)
s = await load({ config: { themeMode: 'auto', globeOn: true }, systemDark: false, freeze: '2026-10-07T14:00:00Z' })
tc = tcOf(s)
check('theme-color：自动档夜里（与系统相反）→ 跟着页面的暗色走', tc.live[0]?.content === tc.bg && tc.bg !== LIGHT_BG, `meta=${tc.live[0]?.content} 底色=${tc.bg}`)

console.log('\n=== 进度条填色（两套明暗各断一遍）===')
/**
 * 2026-10-09 与主主题同步「进度条减重」：填色从纯墨（亮 ≈19:1，卡片上最重的一笔）降到墨的 70%
 * ——一页 4×N 根条排下来不会把读数与标签压住。判据落在**合成后的有效对比度**上：
 * 3.5:1 起步（图形判读底线），8:1 封顶（必须明显轻于正文）。暗色单独断一遍——同一个颜色
 * 在暗底上的有效对比度与亮色不是一回事。
 */
const lumOf = (s) => {
  const [r, g, b] = s.match(/\d+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((m, n) => n - m); return +((x + 0.05) / (y + 0.05)).toFixed(2) }
s = await load({ config: { themeMode: 'light', globeOn: true } })
check('亮色：进度条填色不是纯墨色（有效对比 3.5–8:1 且轻于正文）',
  s.meter && s.meter.alpha < 1 && contrast(s.meter.fill, s.meter.card) >= 3.5 && contrast(s.meter.fill, s.meter.card) <= 8 &&
  contrast(s.meter.fill, s.meter.card) < contrast(s.meter.text, s.meter.card),
  JSON.stringify(s.meter) + ` 填色 ${s.meter && contrast(s.meter.fill, s.meter.card)}:1 / 正文 ${s.meter && contrast(s.meter.text, s.meter.card)}:1`)
s = await load({ config: { themeMode: 'dark', globeOn: true } })
check('暗色：同上（暗底上的有效对比度与亮色不是一回事，单独断）',
  s.meter && s.meter.alpha < 1 && contrast(s.meter.fill, s.meter.card) >= 3.5 && contrast(s.meter.fill, s.meter.card) <= 8 &&
  contrast(s.meter.fill, s.meter.card) < contrast(s.meter.text, s.meter.card),
  JSON.stringify(s.meter) + ` 填色 ${s.meter && contrast(s.meter.fill, s.meter.card)}:1 / 正文 ${s.meter && contrast(s.meter.text, s.meter.card)}:1`)

console.log('\n=== 暗色：卡片与页面底分得开（2026-10-17 口径）===')
/**
 * 「暗色下卡片与页面底区分不明显」的反馈后的口径：抬升面 --elev #262624→#2b2a28（卡/纸 1.10→1.16）、
 * 暖面 --paper-warm #2a2825→#2e2d2b。判据只针对暗色（亮色那套没动），两条：
 *   · 卡/纸 合成对比 ≥ 1.14（抬升前 1.10 就是「分不开」的那一档；现在实测 1.16），封顶 1.35
 *     （再往上卡片开始"浮灰"、也会去贴亮墨线的亮度）；
 *   · **暖面必须仍比卡片亮**（亮度更高且 ≥ 1.015）—— 两档必须一起抬：只抬卡片会让悬停/次级面
 *     从「亮一档」翻成「压暗」，那是比不动更糟的状态。
 */
s = await load({ config: { themeMode: 'dark', globeOn: true } })
const sf = s.surface
check('暗色：卡/纸 ≥ 1.14 且 ≤ 1.35、暖面仍亮于卡片（≥ 1.015）',
  !!(sf && contrast(sf.card, s.bodyBg) >= 1.14 && contrast(sf.card, s.bodyBg) <= 1.35 &&
    lumOf(sf.warm) > lumOf(sf.card) && contrast(sf.warm, sf.card) >= 1.015),
  sf ? `卡/纸 ${contrast(sf.card, s.bodyBg)} 暖面/卡 ${contrast(sf.warm, sf.card)} 暖>卡=${lumOf(sf.warm) > lumOf(sf.card)}（卡 ${sf.card} 暖 ${sf.warm} 纸 ${s.bodyBg}）` : '没找到卡片')

console.log('\n=== 节点地球开关 ===')
s = await load({ config: { themeMode: 'light', globeOn: true } })
check('globeOn=true：地球渲染出来了', s.globe === true, `globe=${s.globe}`)
check('globeOn=true：顶栏那枚地球开关在', s.globeToggle === true, `toggle=${s.globeToggle}`)
s = await load({ config: { themeMode: 'light', globeOn: false } })
check('globeOn=false：地球整块不渲染', s.globePanel === false && s.globe === false, `panel=${s.globePanel}`)
check('★ globeOn=false：顶栏那枚开关也不出现（没了一个点了什么也不开的按钮）', s.globeToggle === false, `toggle=${s.globeToggle}`)
// ★ 访客存在自己浏览器里的旧偏好不许把站长关掉的整块顶回来：老版本的访客可能存过 "1"（那时
//   站长那档是关的、他自己开过），站长现在关掉之后，页面必须是干净的关闭态。
s = await load({ config: { themeMode: 'light', globeOn: false }, globePref: '1' })
check('★ globeOn=false 且访客存过「要」：地球与那枚开关都不出现（面板即事实）',
  s.globePanel === false && s.globe === false && s.globeToggle === false, `panel=${s.globePanel} toggle=${s.globeToggle}`)
// 反过来：站长开着的时候，访客自己关过 → 地球不渲染，但那枚开关必须还在（不然他开不回来）
s = await load({ config: { themeMode: 'light', globeOn: true }, globePref: '0' })
check('globeOn=true 且访客自己关过：地球不渲染，但那枚开关还在（他开得回来）',
  s.globePanel === false && s.globeToggle === true, `panel=${s.globePanel} toggle=${s.globeToggle}`)
// 老配置里没有 globeOn 这个键 → 走默认（显示）
s = await load({ config: { themeMode: 'light' } })
check('老站点配置（没有 globeOn）→ 按默认显示', s.globe === true && s.globeToggle === true, `globe=${s.globe} toggle=${s.globeToggle}`)
check('上面那几轮没在访客浏览器里留下地球偏好（清理到位，判据才可信）',
  s.ls['rakugaki:globe'] === undefined, JSON.stringify(s.ls))

console.log('\n=== 访客自己的选择优先 ===')
s = await load({ config: { themeMode: 'light', globeOn: false }, visitor: 'dark' })
check('站点设亮色、访客记着暗色 → 页面是暗色', s.dark === true, `dark=${s.dark}`)
s = await load({ config: { themeMode: 'dark', globeOn: false }, visitor: 'light' })
check('站点设暗色、访客记着亮色 → 页面是亮色', s.dark === false, `dark=${s.dark}`)
s = await load({ config: { themeMode: 'light', globeOn: true }, visitor: null })
check('访客没记过 → 跟着站点（亮）', s.dark === false, `dark=${s.dark} ls=${JSON.stringify(s.ls)}`)

console.log('\n=== 首帧明暗：暗色访客不该先闪一屏亮色（2026-11-06）===')
/**
 * 从 document 起点采样 `<html>` 的 .dark 与 colorScheme：修复前（index.html 没有那段内联脚本）
 * 入口包执行之前记到的一定是亮色；修好后第一条采样就必须已经是暗色。
 */
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
window.__bgLog = [];
(function tick() {
  if (document.body) {
    var dark = document.documentElement.classList.contains('dark');
    var bg = getComputedStyle(document.body).backgroundColor;
    var cs = document.documentElement.style.colorScheme;
    var last = window.__bgLog[window.__bgLog.length - 1];
    if (!last || last.dark !== dark || last.bg !== bg || last.cs !== cs) window.__bgLog.push({ t: Math.round(performance.now()), dark: dark, bg: bg, cs: cs });
  }
  if (performance.now() < 8000) requestAnimationFrame(tick);
})();
`,
})
const firstFrame = async (systemDark, visitor) => {
  CONFIG = { themeMode: 'system', globeOn: true }
  await js("localStorage.removeItem('theme')")
  if (visitor) await js(`localStorage.setItem('theme', ${JSON.stringify(visitor)})`)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: systemDark ? 'dark' : 'light' }] })
  await send('Page.navigate', { url: `${BASE}/` })
  for (let i = 0; i < 60; i++) { await sleep(100); if (await js('!!document.querySelector("header")')) break }
  await sleep(600)
  return JSON.parse(await js('JSON.stringify(window.__bgLog || [])'))
}
let bg = await firstFrame(true, null)
check('★ 系统暗：第一帧就已经是暗色（没有先闪亮色）', bg.length > 0 && bg[0].dark === true, JSON.stringify(bg.slice(0, 3)))
check('★ 系统暗：第一帧的 colorScheme 也是 dark', bg.length > 0 && bg[0].cs === 'dark', JSON.stringify(bg.slice(0, 3)))
bg = await firstFrame(false, 'dark')
check('★ 系统亮、访客记着暗：第一帧就已经是暗色', bg.length > 0 && bg[0].dark === true, JSON.stringify(bg.slice(0, 3)))
bg = await firstFrame(true, 'light')
check('★ 系统暗、访客记着亮：第一帧就是亮色（也不许反向闪）', bg.length > 0 && bg[0].dark === false, JSON.stringify(bg.slice(0, 3)))

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
