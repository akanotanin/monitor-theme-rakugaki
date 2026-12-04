// 生成主题预览图（preview.png = 发布包里那张，也是面板卡片上的缩略图）——「角色 + 主题名」封面版。
//
// 用法：node tools/preview-cover.mjs [输出路径] [形态] [ch] [h1] [right]
//   默认写 shots/preview-cover.png（不覆盖仓库根目录那张）；确认要换封面时再显式指定 preview.png。
//   形态：feats（默认，含两行卖点与手画波浪线，发布用的就是这张）| clean（只留 kicker / 标题 / 副标题）
//   末尾的参数只为反复试几何（ch = 角色 CSS 高、h1 = 标题字号、right = 右侧出血量），交付口径以默认值为准。
//
// 为什么这么做（与 kanso / jikasei 同一套口径，而不是直接拍站点）：
//   1. 面板卡片上只有约 300px 宽，一张缩到那个尺寸还看得清「这是哪个主题」的图，
//      靠的是大字 + 角色，而不是截图里的读数。
//   2. 配色不靠感觉调，全部取自主题自己的 token（src/index.css 的 :root）：
//      纸 #faf9f5（--paper）· 墨 #141413（--ink）· 次墨 #3d3d3a（--ink-2）
//      · 淡墨 #5e5d59（--ink-3）· 纸纹点阵 rgba(20,20,19,.045)（--grid）。
//   3. 字体走主题自带的那几份（public/fonts 内嵌）：标题拉丁 = Shantell Sans 700，
//      中文 = Rakugaki Kai（正文那支），所以图上的字形与页面里逐字一致、不依赖访客装了什么。
//   4. 角色图（preview-src/mascot.png）由 tools/mascot-cutout.py 从白底原图抠出；原图本身
//      是「右边与下边被切」的构图，所以贴到画布右下角、硬切边落在画布边界上。
//
// 尺寸：1440x810 CSS @ DPR 2 = 2880x1620，与自家其它主题的封面同机位（换图不该改观感）。
//
// 几何（为什么默认是这几个数）：角色图 2600x2140（宽高比 1.215）、内容顶到图像第 0 行。
//   ch = 贴在画布上的 CSS 高，贴 right:-80 / bottom:-8 ⇒ 占宽 1.215·ch、头顶 y = 818 − ch。
//   取 ch=750 / h1=132 / right=-80（实测校验过）：头顶 y=69、可见高 741、最小空档 37px ——
//   kanso（头顶 62 / 可见高 748 / 空档 36）、jikasei（62 / 748 / 30）在同一档，差 ≤7px。
//   right 必须给负值：本角色图是「脸 + 西瓜」的宽构图（宽高比 1.215，参照主题的素材接近 1:1），
//   贴着画布右边（right:-4）时人物左轮廓会压到标题（实测最小空档 −40px）；往右伸出去 80px 出血，
//   等于把「字长差」在右侧让掉，标题与人物才都保持参照那一档。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const OUT = process.argv[2] || 'shots/preview-cover.png'
const FORM = process.argv[3] || 'feats'
const W = 1440, H = 810, DPR = 2
const MASCOT = 'preview-src/mascot.png'
const FONTS = {
  display: 'public/fonts/shantell-sans-latin-700-normal.woff2',
  text: 'public/fonts/shantell-sans-latin-500-normal.woff2',
  cjk: 'public/fonts/rakugaki-kai.woff2',
}

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p)) || 'chrome'

if (!existsSync(MASCOT)) throw new Error(`缺少 ${MASCOT}（角色图）。用 tools/mascot-cutout.py 从白底原图抠出来。`)

const GEO = {
  ch: Number(process.argv[4] || 750),   // 角色 CSS 高（占宽 1.215 × ch ≈ 911）
  right: Number(process.argv[6] || -80),  // 右侧出血：原图右缘本来就是切边，再伸出去 80px 把人物左轮廓让出来
  bottom: -8,     // 底边压边：身体在胸以下被切
  h1: Number(process.argv[5] || 132),   // 标题字号（Shantell 700 下 "rakugaki" ≈ 4.48px 宽/字号）
  kicker: 18,
  sub: 34,
  block: 760,
}

const FEATS = '六种卡片形态 · 节点地球 · 分组筛选<br>三网延迟 · 备注标签 · 明暗双色'

const uri = (f, mime) => `data:${mime};base64,${readFileSync(f).toString('base64')}`

const copy = FORM === 'feats'
  ? `<div class="copy">
  <div class="kicker">Monitor Theme</div>
  <h1>rakugaki</h1>
  <div class="sub">手绘纸感の极简探针（Monitor）主题</div>
  <div class="rule"></div>
  <div class="feats">${FEATS}</div>
</div>`
  : `<div class="copy">
  <div class="kicker">Monitor Theme</div>
  <h1>rakugaki</h1>
  <div class="sub">手绘纸感の极简探针（Monitor）主题</div>
</div>`

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
@font-face{font-family:"Shantell Sans";font-weight:700;src:url(${uri(FONTS.display, 'font/woff2')}) format("woff2")}
@font-face{font-family:"Shantell Sans";font-weight:500;src:url(${uri(FONTS.text, 'font/woff2')}) format("woff2")}
@font-face{font-family:"Rakugaki Kai";src:url(${uri(FONTS.cjk, 'font/woff2')}) format("woff2")}
:root{--paper:#faf9f5;--ink:#141413;--ink-2:#3d3d3a;--ink-3:#5e5d59;--grid:rgba(20,20,19,.045);
  /* 手画波浪线：与 src/index.css 的 --squiggle 同一支（240×10，1.6px 墨线）。 */
  --squiggle:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='10' viewBox='0 0 240 10'%3E%3Cpath d='M0 5 C 40 1, 80 9, 120 5 S 200 9, 240 5' fill='none' stroke='%23000' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E")}
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;color:var(--ink);
  /* 纸 + 点阵＝主题 body 的那层纹理（--grid 1px / 22px）：缩略图上只剩一点纸感。 */
  background-color:var(--paper);
  background-image:radial-gradient(var(--grid) 1px,transparent 1px);
  background-size:22px 22px;
  font-family:"Shantell Sans","Rakugaki Kai","PingFang SC","Microsoft YaHei UI",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body{position:relative}
.copy{position:absolute;left:96px;top:50%;transform:translateY(-50%);width:${GEO.block}px}
.kicker{font-size:${GEO.kicker}px;font-weight:500;letter-spacing:.22em;color:var(--ink-3);text-transform:uppercase}
h1{font-size:${GEO.h1}px;font-weight:700;line-height:1;letter-spacing:-.022em;margin-top:${Math.round(GEO.h1 * 0.2)}px}
.sub{font-size:${GEO.sub}px;color:var(--ink-2);margin-top:${Math.round(GEO.sub * 1.15)}px;letter-spacing:.01em;line-height:1.35}
/* 手画波浪分隔线：与页面里导航底边同一支（--squiggle 那条 10px 墨线，mask 重复）。 */
.rule{height:10px;margin:${Math.round(GEO.sub * 0.9)}px 0 0;width:${Math.round(GEO.h1 * 1.9)}px;
  background-color:var(--ink);
  -webkit-mask-image:var(--squiggle);mask-image:var(--squiggle);
  -webkit-mask-repeat:repeat-x;mask-repeat:repeat-x;-webkit-mask-size:240px 10px;mask-size:240px 10px;
  opacity:.62}
.feats{font-size:25px;line-height:1.85;color:var(--ink-2);margin-top:${Math.round(GEO.sub * 0.5)}px}
.mascot{position:absolute;right:${GEO.right}px;bottom:${GEO.bottom}px;height:${GEO.ch}px;
  filter:drop-shadow(0 18px 32px rgba(20,20,19,.10))}
</style></head><body>
<img class="mascot" src="${uri(MASCOT, 'image/png')}">
${copy}
</body></html>`

const dir = mkdtempSync(join(tmpdir(), 'preview-cover-'))
const page = join(dir, 'cover.html')
writeFileSync(page, html)
mkdirSync(dirname(resolve(OUT)), { recursive: true })
execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--force-device-scale-factor=${DPR}`, `--window-size=${W},${H}`,
  `--user-data-dir=${join(dir, 'prof')}`, `--screenshot=${resolve(OUT)}`, `file:///${page}`,
], { stdio: 'pipe' })

// 自检：尺寸必须对、不能是空白页（空白页体积会小得离谱）
const buf = readFileSync(OUT)
const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`
if (size !== `${W * DPR}x${H * DPR}`) throw new Error(`输出尺寸 ${size}，应为 ${W * DPR}x${H * DPR}`)
if (buf.length < 20000) throw new Error(`输出只有 ${buf.length} 字节，像是空白页`)
console.log(`${OUT}  ${size}  ${(buf.length / 1024).toFixed(0)}KB  形态=${FORM} ch=${GEO.ch} h1=${GEO.h1}`)
