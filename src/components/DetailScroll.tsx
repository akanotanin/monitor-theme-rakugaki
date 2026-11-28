import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"

/**
 * 明细浮层里**自己滚的那一节**（2026-10-31：机器多的情况）。
 *
 * 为什么单独成件：预算与「今日流量」两枚浮层都要「表头/尾巴不动、中间滚」，而且都要在
 * 「下面还有」时给一点提示 —— headless 里量过，`scrollbar-width: thin` 在部分平台上是
 * 悬停/滚动才现形的 overlay 滚动条（截图里干干净净，看不出还能往下翻）；手机上更是如此。
 * 所以除了纸面滚动条，滚动视口的下沿再挂一道**渐隐遮罩**（CSS mask，`data-more` 时才有）：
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
 *   一枚歪角小纸片滑块（`.detail-rail` / `.detail-thumb`，样式在 index.css）。
 *
 *   滚动**仍然是原生的**：滚轮、触屏、键盘（本节的 `tabIndex` + 方向键/空格/PageUp）
 *   都照旧，手绘滑块只是「位置指示 + 拖拽把手」。它 `aria-hidden`，不进读屏与焦点顺序。
 *   滚轮落在滑块上时手动转给滚动区 —— 否则事件冒泡到页面，滚的是背后的卡片列表。
 *
 *   ★2026-11-29 第二轮（站长拿 KuromiX3 测试站的截图说「还是有些突兀」）：第一版纸片按可见
 *   比例算长度，7 台的小站里滚动区只比窗口长 10px，纸片几乎顶满整条轨道 —— 一长条淡纸片
 *   贴在纸边上，比系统滚动条还抢眼。这一版把手压到 34px、收窄到 11px、去掉斜纹，只留墨线
 *   轮廓 + 两道短横；长度不再随台数铺开（--detail-thumb-max），位置仍按比例走。
 *   六款变体（短纸片 / 迷你纸片 / 荧光笔 / 三短横 / 铅笔刻度 / 和纸胶带）在 KuromiX3 的
 *   Chromium 上逐档实机截图比过、先上的是「迷你纸片」（荧光笔会被读成告警色、三短横会被
 *   读成汉堡菜单、铅笔刻度太密）。★2026-11-29 定稿：站长在三款里选了「和纸胶带」的含蓄版 ——
 *   同一套滚动/映射逻辑，只把滑块换成一截撕边和纸胶带（14px、收在纸面内侧、撕口 2px）。
 *
 *   `data-detail-rail` / `data-detail-thumb` / `data-detail-scrollable` 是
 *   `tools/verify_scrollbar.mjs` 的锚点（判槽宽为零、拇指比例、拖拽与滚轮都落在这一节上）。
 */
export function DetailScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const railRef = useRef<HTMLSpanElement | null>(null)
  const thumbRef = useRef<HTMLSpanElement | null>(null)
  /** 拖拽中的那一段：起点、起始滚动量、以及「滑块走 1px 内容走多少 px」的换算。 */
  const drag = useRef<{ pointerId: number; startY: number; startTop: number; perPx: number } | null>(null)
  const [more, setMore] = useState(false)
  const [scrollable, setScrollable] = useState(false)
  const [dragging, setDragging] = useState(false)

  /**
   * 把滚动位置画到滑块上。**写 DOM，不写 state**：滚动是每帧都发生的事，走 state 会让
   * 整个明细重新渲染一遍。只有「能不能滚」（要换 CSS 状态）与「下面还有没有」（要换
   * mask）这两件低频的事才进 state。
   */
  const paint = useCallback(() => {
    const el = ref.current
    const rail = railRef.current
    const thumb = thumbRef.current
    if (!el || !rail || !thumb) return
    const viewH = el.clientHeight
    const room = el.scrollHeight - viewH
    const can = room > 2
    setScrollable((was) => (was === can ? was : can))
    setMore((was) => {
      const next = room - el.scrollTop > 4
      return was === next ? was : next
    })
    if (!can) return
    // 拇指长度 = 轨道高 × 可见比例；给个 18px 下限，不然一百多台时它会细成一条毛刺。
    // ★再给一个上限（`.detail-rail` 的 `--detail-thumb-max`，默认 34px）：只有七八台时
    //   滚动区只比窗口长一点点，按比例算出来的滑块几乎是整条轨道 —— 一大截纸片糊在纸边上，
    //   比系统滚动条还抢眼（2026-11-29 站长第二次截图，7 台那档正是这个形状）。
    //   封顶之后滑块回到「把手」的尺度，位置仍按 scrollTop 精确映射（滚到底照样贴底）。
    const railH = rail.clientHeight
    const maxLen = parseFloat(getComputedStyle(rail).getPropertyValue("--detail-thumb-max")) || 34
    const len = Math.round(Math.max(18, Math.min((railH * viewH) / el.scrollHeight, railH * 0.42, maxLen)))
    const maxTop = Math.max(0, railH - len)
    const top = Math.round((el.scrollTop / room) * maxTop)
    thumb.style.height = `${len}px`
    thumb.style.transform = `translateY(${top}px)`
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // 一帧只画一次：滚动事件与观察者会一起来了三四次，合并成一次 rAF。
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; paint() })
    }
    paint()
    el.addEventListener("scroll", schedule, { passive: true })
    // 两种「长出来」都要跟：浮层自己的高度被压过（ResizeObserver），以及行往里加
    // （MutationObserver ——「今日流量」的峰值是一台一台回来的，那时滚动区盒子没变、
    // 只有内容变高）。
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    const mo = new MutationObserver(schedule)
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    // 窗口变高变矮会换浮层的高度上限（Summary.tsx 的 fit），滚动区的可见高跟着变。
    window.addEventListener("resize", schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener("scroll", schedule)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener("resize", schedule)
    }
  }, [paint])

  // 滚轮落在滑轨/滑块上时，滚的应该是这张明细。React 的 onWheel 在根节点上是 passive 的，
  // 拦不住默认行为（会连页面一起滚），所以这里挂一个非 passive 的原生监听。
  useEffect(() => {
    const rail = railRef.current
    const el = ref.current
    if (!rail || !el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      el.scrollTop += event.deltaY
    }
    rail.addEventListener("wheel", onWheel, { passive: false })
    return () => rail.removeEventListener("wheel", onWheel)
  }, [])

  /** 按下：落在滑块上就拖它，落在空轨上就「点哪儿到哪儿」（滑块当把手，不翻页）。 */
  const onRailDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const el = ref.current
    const rail = railRef.current
    const thumb = thumbRef.current
    if (!el || !rail || !thumb || !scrollable) return
    event.preventDefault()                        // 别顺手把纸面上的字选中
    const railBox = rail.getBoundingClientRect()
    const thumbBox = thumb.getBoundingClientRect()
    const room = el.scrollHeight - el.clientHeight
    const travel = Math.max(1, railBox.height - thumbBox.height)
    if (event.clientY < thumbBox.top || event.clientY > thumbBox.bottom) {
      const want = Math.min(Math.max(0, event.clientY - railBox.top - thumbBox.height / 2), travel)
      el.scrollTop = (want / travel) * room
      return
    }
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startTop: el.scrollTop, perPx: room / travel }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  const onRailMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current
    const el = ref.current
    if (!state || !el || state.pointerId !== event.pointerId) return
    el.scrollTop = state.startTop + (event.clientY - state.startY) * state.perPx
  }

  const endDrag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current
    if (!state) return
    drag.current = null
    setDragging(false)
    try { event.currentTarget.releasePointerCapture(state.pointerId) } catch { /* 指针已经丢了 */ }
  }

  return (
    <span className="detail-scroll-wrap" data-detail-wrap="">
      <span
        ref={ref}
        data-detail-scroll=""
        data-detail-more={more ? "" : undefined}
        // 可聚焦：Chrome 130+ 默认让滚动容器进 Tab 序列，Safari / Firefox 不会 —— 键盘用户
        // 拿不到被裁掉的那几十行（2026-11-06）。
        tabIndex={0}
        role="group"
        aria-label="明细"
        className="detail-scroll block space-y-1 px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
      >
        {children}
      </span>
      {/* 手绘滑块：装饰 + 拖拽把手（读屏与 Tab 都不进，滚动本身由上面那节负责）。 */}
      <span
        ref={railRef}
        aria-hidden="true"
        data-detail-rail=""
        data-detail-scrollable={scrollable ? "" : undefined}
        data-dragging={dragging ? "" : undefined}
        className="detail-rail"
        onPointerDown={onRailDown}
        onPointerMove={onRailMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={() => { drag.current = null; setDragging(false) }}
      >
        <span className="detail-rail-track" />
        <span ref={thumbRef} data-detail-thumb="" className="detail-thumb" />
      </span>
    </span>
  )
}
