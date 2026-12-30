import type { ReactNode } from "react"

import { InkScroll } from "@/components/InkScroll"

/**
 * 明细浮层里**自己滚的那一节**（2026-10-31：机器多的情况）。
 *
 * 为什么单独成件：预算与「今日流量」两枚浮层都要「表头/尾巴不动、中间滚」，而且都要在
 * 「下面还有」时给一点提示 —— 滚动条现在隐藏了，只靠滚动本身不够显眼；手机上也没有常显的
 * 滚动条。所以滚动视口的下沿挂一道**渐隐遮罩**（CSS mask，`data-more` 时才有）：
 * 露在边上那一行会淡出去，一眼看得出下面还有；滚到底遮罩撤掉，最后一行干干净净。
 *
 * `data-detail-scroll` 是护栏的锚点（判「这一节在滚、不是整块在滚」）。
 *
 * ★2026-11-29：滑块改成手绘的了（站长截图：「悬浮层的滑动条画风和主题不符，很突兀」）。
 *   截图里那条系统滑块 —— 直槽、圆头、有些平台还带上下箭头 —— 落在一张手绘纸片上像
 *   贴反的零件。而 UA 的滑块本来也画不出手绘的样子：
 *     · 老 Chromium / Safari 只能走 `::-webkit-scrollbar`，能改的只有颜色和粗细，形状
 *       只有「圆角矩形」一种；
 *     · Chromium 121+ 只要写了 `scrollbar-color`，就把 `::-webkit-*` 那几行整段丢掉、
 *       退回 UA 自己的细条（2026-11-23 量过，注释还在 index.css 里）；`scrollbar-color`
 *       本身只收两种颜色，形状一样管不着；
 *     · 于是同一份 CSS 在「有 scrollbar-color 的」和「没有的」浏览器上画出两种轨道宽、
 *       两种拇指，怎么调都有一头是系统脸。
 *   要让它和主题同一支笔，只能自己画：原生滚动条整条收起（`scrollbar-width: none`），
 *   这一节外面多包一层 `.detail-scroll-wrap`，在它右缘那 20px 让位里画一条虚线墨轨 +
 *   一枚歪角小纸片滑块（`.ink-rail` / `.ink-thumb`，样式在 index.css）。
 *
 *   滚动**仍然是原生的**：滚轮、触屏、键盘（本节的 `tabIndex` + 方向键/空格/PageUp）
 *   都照旧，手绘滑块只是「位置指示 + 拖拽把手」。它 `aria-hidden`，不进读屏与焦点顺序。
 *   滚轮落在滑块上时手动转给滚动区 —— 否则事件冒泡到页面，滚的是背后的卡片列表。
 *
 *   ★2026-11-29 第二轮（站长拿一台小机群测试站的截图说「还是有些突兀」）：第一版纸片按可见
 *   比例算长度，小机群里滚动区只比窗口长一点，纸片几乎顶满整条轨道 —— 一长条淡纸片
 *   贴在纸边上，比系统滚动条还抢眼。这一版把手压到 34px、收窄到 11px、去掉斜纹，只留墨线
 *   轮廓 + 两道短横；长度不再随台数铺开（--ink-thumb-max），位置仍按比例走。
 *   六款变体（短纸片 / 迷你纸片 / 荧光笔 / 三短横 / 铅笔刻度 / 和纸胶带）在
 *   真实站点的 Chromium 上逐档实机截图比过、先上的是「迷你纸片」（荧光笔会被读成告警色、三短横会被
 *   读成汉堡菜单、铅笔刻度太密）。★2026-11-29 定稿：站长在三款里选了「和纸胶带」的含蓄版 ——
 *   同一套滚动/映射逻辑，只把滑块换成一截撕边和纸胶带（14px、收在纸面内侧、撕口 2px）。
 *
 *   ★2026-12-19：站长截图指出地区列表还是系统细条、「滑动条风格没有统一」—— 滚动
 *   逻辑与手绘轨道已抽到 `InkScroll.tsx`，地区列表与明细浮层共用；本件只保留明细的
 *   三段式内边距、键盘入口、渐隐遮罩与旧护栏锚点（`detailAnchors`）。
 *
 *   `data-detail-rail` / `data-detail-thumb` / `data-detail-scrollable` 是
 *   `tools/verify_scrollbar.mjs` 的锚点（判槽宽为零、拇指比例、拖拽与滚轮都落在这一节上）。
 *   ★2026-12-31 站长要求：两枚明细浮层的滑动条**隐藏**、滚动照旧（`rail={false}`，整条手绘轨
 *   不再挂载；原生滚条照旧收起，滚轮 / 触屏 / 键盘滚动与底部渐隐遮罩都不受影响；原为滑轨
 *   让出的右缘 20px 也收回成与左侧对称的 10px）。
 */
export function DetailScroll({ children }: { children: ReactNode }) {
  return (
    <InkScroll
      detailAnchors
      rail={false}
      label="明细"
      wrapClassName="detail-scroll-wrap"
      scrollClassName="detail-scroll block space-y-1 px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      {children}
    </InkScroll>
  )
}
