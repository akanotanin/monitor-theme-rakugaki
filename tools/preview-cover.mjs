// 生成主题预览图（preview.png = 发布包里那张，也是面板卡片上的缩略图）——「便签拼贴」封面。
//
// 用法：node tools/preview-cover.mjs [输出路径]
//   默认写 shots/preview-cover.png（不覆盖仓库根目录那张）；确认要换封面时再显式指定 preview.png。
//
// 设计（2026-12-31 定稿，五版候选里选中的「A · 手绘便签拼贴」）：
//   · 左侧一张微歪的白纸便签卡（2.5px 墨线、歪圆角、燕麦色硬影子），左上贴一截和纸胶带；
//     卡内依次是四角星 kicker、Shantell 700 大标题、随包手写体中文字副标题；
//   · 卡下方三枚彩色手绘胶囊（便签色：黄油 / 浅蓝 / 珊瑚），再压一行小字卖点；
//   · 右侧角色立绘（preview-src/mascot.png，tools/mascot-cutout.py 抠图）背后垫一块黄油色
//     手绘 blob，配两枚星芒与一枚填色星；标题与立绘墨线之间保持安全空档。
//   · 全部配色取自主题自己的 token（src/index.css 的 :root），字体用随包 woff2 内嵌，
//     字形与页面逐字一致、离线可复现。
//
// 尺寸：1440×810 CSS @ DPR 2 = 2880×1620，与自家其它主题的封面同机位。
// 几何：角色图 2600×2140（宽高比 1.215），ch=750 / right=-80 / bottom=-8 ⇒ 占宽 911、
//   头顶 y=68，与原封面同一档；便签卡 left=48 / width=640，标题 128px（不碰角色左侧墨线）。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const OUT = process.argv[2] || 'shots/preview-cover.png'
const W = 1440, H = 810, DPR = 2
const MASCOT = 'preview-src/mascot.png'
const FONTS = {
  display: 'public/fonts/shantell-sans-latin-700-normal.woff2',
  text: 'public/fonts/shantell-sans-latin-500-normal.woff2',
  cjk: 'public/fonts/rakugaki-kai.woff2',
  hand: 'public/fonts/rakugaki-hand.woff2',
  mono: 'public/fonts/jetbrains-mono-latin-500-normal.woff2',
}

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p)) || 'chrome'

if (!existsSync(MASCOT)) throw new Error(`缺少 ${MASCOT}（角色图）。用 tools/mascot-cutout.py 从白底原图抠出来。`)

const uri = (f, mime) => `data:${mime};base64,${readFileSync(f).toString('base64')}`

const HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
@font-face{font-family:"Shantell Sans";font-weight:700;src:url(${uri(FONTS.display, 'font/woff2')}) format("woff2")}
@font-face{font-family:"Shantell Sans";font-weight:500;src:url(${uri(FONTS.text, 'font/woff2')}) format("woff2")}
@font-face{font-family:"Rakugaki Kai";src:url(${uri(FONTS.cjk, 'font/woff2')}) format("woff2")}
@font-face{font-family:"JetBrains Mono";font-weight:500;src:url(${uri(FONTS.mono, 'font/woff2')}) format("woff2")}
:root{--paper:#faf9f5;--ink:#141413;--ink-2:#3d3d3a;--ink-3:#5e5d59;--grid:rgba(20,20,19,.045);
  --accent:#d97757;--accent-2:#c4633f;--accent-ink:#a94f32;
  --oat:#e3dacc;--butter:#f2d59b;--sky:#c8daeb;--coral:#ebcece;--tape:rgba(227,218,204,.9)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;color:var(--ink);
  font-family:"Shantell Sans","Rakugaki Kai","PingFang SC","Microsoft YaHei UI",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body{position:relative;background-color:var(--paper);background-image:radial-gradient(var(--grid) 1px,transparent 1px);background-size:22px 22px}
.blob{position:absolute;z-index:1;right:-92px;top:44px;width:620px;height:654px;background:var(--butter);
  border:2.5px solid var(--ink);border-radius:54% 46% 48% 52%/47% 51% 49% 53%;transform:rotate(4deg);
  box-shadow:10px 12px 0 rgba(20,20,19,.12)}
.note{position:absolute;left:48px;top:142px;width:640px;padding:34px 38px 38px;background:#fff;
  border:2.5px solid var(--ink);border-radius:18px 220px 16px 200px/200px 16px 220px 18px;
  box-shadow:11px 11px 0 var(--oat);transform:rotate(-1.1deg);z-index:3}
.kicker{display:flex;align-items:center;gap:14px;font-family:"JetBrains Mono",ui-monospace,monospace;
  font-size:20px;font-weight:500;letter-spacing:.24em;text-transform:uppercase;color:var(--ink-3)}
.kicker svg{flex:none}
.note .kicker{margin-bottom:14px}
h1{font-family:"Shantell Sans","Rakugaki Hand",cursive;font-weight:700;line-height:.94;
  font-size:128px;letter-spacing:-.045em;margin:0 0 0 -4px}
.sub{font-family:"Rakugaki Kai","Kaiti SC",serif;font-size:31px;line-height:1.3;color:var(--ink-2);
  margin-top:14px;white-space:nowrap}
.tape{position:absolute;z-index:4;left:98px;top:116px;width:214px;height:52px;transform:rotate(-5deg);
  background:var(--tape);box-shadow:0 1px 3px rgba(20,20,19,.12);
  background-image:repeating-linear-gradient(115deg,rgba(255,255,255,.35) 0 2px,transparent 2px 9px)}
.tape::before,.tape::after{content:"";position:absolute;top:0;bottom:0;width:7px;background:var(--tape);
  clip-path:polygon(0 0,100% 8%,40% 18%,100% 30%,20% 42%,100% 55%,30% 68%,100% 80%,0 100%)}
.tape::before{left:-6px}
.tape::after{right:-6px;transform:scaleX(-1)}
.chips{position:absolute;left:74px;top:566px;display:flex;gap:12px;z-index:3;transform:rotate(-.7deg)}
.chip{display:inline-flex;align-items:center;justify-content:center;border:2.5px solid var(--ink);
  border-radius:120px 10px 110px 12px/12px 110px 10px 120px;font-size:26px;font-weight:500;color:var(--ink);
  padding:7px 18px 8px;box-shadow:4px 4px 0 rgba(20,20,19,.14)}
.chip:nth-child(2){border-radius:10px 120px 12px 110px/110px 12px 120px 10px;background:var(--sky)}
.chip:nth-child(1){background:var(--butter)}
.chip:nth-child(3){background:var(--coral)}
.small{position:absolute;left:80px;top:650px;font-size:25px;letter-spacing:.02em;color:var(--ink-2);z-index:3}
.small b{font-weight:500;color:var(--accent-ink)}
.star{position:absolute;z-index:2}
.d1{left:760px;top:84px;color:var(--accent-2)}
.d2{left:930px;top:40px;color:var(--accent);transform:scale(.7) rotate(18deg)}
.d3{left:604px;top:462px;color:var(--ink);transform:scale(.75) rotate(-12deg)}
.mascot{position:absolute;z-index:5;right:-80px;bottom:-8px;height:750px;
  filter:drop-shadow(0 20px 30px rgba(20,20,19,.13))}
</style></head><body>
<img class="blob" alt="">
<div class="tape"></div>
<div class="note">
  <div class="kicker"><svg width="24" height="24" viewBox="0 0 40 40" fill="var(--butter)" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"><path d="M20 3 C21.6 13 25.5 16.5 37 20 C25.5 23.5 21.6 27 20 37 C18.4 27 14.5 23.5 3 20 C14.5 16.5 18.4 13 20 3 Z"/></svg>Monitor Theme</div>
  <h1>rakugaki</h1>
  <div class="sub">手绘纸感的极简探针（Monitor）主题</div>
</div>
<div class="chips">
  <span class="chip">六种卡片形态</span><span class="chip">节点地球</span><span class="chip">三网延迟</span>
</div>
<div class="small">分组筛选 <b>·</b> 备注标签 <b>·</b> 明暗双色</div>
<svg class="star d1" width="36" height="36" viewBox="0 0 40 40" fill="var(--butter)" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M20 3 C21.6 13 25.5 16.5 37 20 C25.5 23.5 21.6 27 20 37 C18.4 27 14.5 23.5 3 20 C14.5 16.5 18.4 13 20 3 Z"/></svg>
<svg class="star d2" width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M20 3 C21.6 13 25.5 16.5 37 20 C25.5 23.5 21.6 27 20 37 C18.4 27 14.5 23.5 3 20 C14.5 16.5 18.4 13 20 3 Z"/></svg>
<svg class="star d3" width="36" height="36" viewBox="0 0 40 40" fill="var(--butter)" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M20 3 C21.6 13 25.5 16.5 37 20 C25.5 23.5 21.6 27 20 37 C18.4 27 14.5 23.5 3 20 C14.5 16.5 18.4 13 20 3 Z"/></svg>
<img class="mascot" src="${uri(MASCOT, 'image/png')}" alt="">
</body></html>`

const dir = mkdtempSync(join(tmpdir(), 'preview-cover-'))
const page = join(dir, 'cover.html')
writeFileSync(page, HTML)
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
console.log(`${OUT}  ${size}  ${(buf.length / 1024).toFixed(0)}KB`)
