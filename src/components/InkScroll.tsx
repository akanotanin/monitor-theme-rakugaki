import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"

/**
 * 手绘滚动条（虚线墨轨 + 撕边和纸胶带滑块）—— 站内可滚动的纸面共用这一套。
 *
 * 2026-11-29 明细浮层先换掉了系统滚动条（来龙去脉还在 DetailScroll.tsx 的注释里）：
 *   · UA 的滑块 `::-webkit-scrollbar` 只能改颜色和粗细、形状永远圆头直槽；
 *   · Chromium 121+ 一写 `scrollbar-color` 就把 `::-webkit-*` 整段丢掉，退回 UA 细条；
 *   · 各平台、各版本轨道宽还不一样 —— 同一份 CSS 画出来是几个系统脸。
 * 于是只能自己画：原生滚动条整条收起，右缘让出轨道位，画一条虚线墨轨 + 一截撕边
 * 和纸胶带。2026-12-19 站长截图指出「滑动条风格没有统一」：明细浮层已是胶带，
 * 地区列表（Globe 的 `.globe-rows`）却还露着系统细条（带上下箭头、压在台数列上）。
 * 这一版把明细那一套抽成通用件，两处共用同一份画笔：
 *   · 外层 `.ink-scroll-wrap`（滚动区 + 轨道各占一层，轨道才不会跟着内容滚走）；
 *   · 滚动区 `.ink-scroll`：原生滚动条收起（`scrollbar-width: none` +
 *     `::-webkit-scrollbar { display: none }`），滚动本身仍是原生的 —— 滚轮、触屏、
 *     键盘（传 `label` 时滚动区 `tabIndex=0`）都照旧；
 *   · 右缘 `.ink-rail`（上下一对短横收头 + 一条 1.5px 宽的虚线墨轨）与 `.ink-thumb`
 *     （撕边和纸胶带；长度有下限、按可见比例算、再封顶成「一截胶带」，位置按
 *     `scrollTop` 精确映射到贴顶 / 贴底）。
 * 手绘滑块只是「位置指示 + 拖拽把手」：`aria-hidden`，不进读屏与焦点顺序；滚轮落在轨道上
 * 时手动转给滚动区，拖拽逻辑也在本件里（内容里本来就有按钮的滚动区不用额外占 Tab 位）。
 *
 * 护栏锚点（`tools/verify_scrollbar.mjs`）：
 *   · 通用：`data-ink-scroll` / `data-ink-rail` / `data-ink-thumb` /
 *     `data-ink-scrollable` / `data-ink-dragging` / `data-ink-more`；
 *   · `detailAnchors` 打开时另挂明细浮层沿用的旧锚点：`data-detail-wrap` /
 *     `data-detail-scroll` / `data-detail-more` / `data-detail-rail` /
 *     `data-detail-scrollable` / `data-dragging` / `data-detail-thumb`。
 */
export type InkScrollProps = {
  children: ReactNode
  /** 滚动区（真正 `overflow-y: auto` 的那一层）的类名：只管布局与内边距。 */
  scrollClassName?: string
  /** 外层包裹（滚动区 + 轨道）的类名。 */
  wrapClassName?: string
  /**
   * 滚动区的无障碍名。给了才把滚动区做成 `tabIndex=0 / role=group` 的键盘滚动入口；
   * 里面本来就有可聚焦按钮的滚动区（地区列表）别传，省得多占一个 Tab 位。
   */
  label?: string
  /** 是否同时挂上明细浮层原来的 `data-detail-*` 锚点（旧护栏沿用）。 */
  detailAnchors?: boolean
  /**
   * 要不要画那条手绘轨道（虚线墨轨 + 和纸胶带滑块）。默认 true。
   * 给 false 时整条轨道不挂载：原生滚动条仍收起（`scrollbar-width: none`），滚动照旧
   * 走原生滚轮 / 触屏 / 键盘，只是不再有可见的滑条（2026-12-31 站长要求：两个明细浮层
   * 与地区列表的滑动条隐藏、保留滚动功能；页面最外层那条不受影响）。
   */
  rail?: boolean
}

/**
 * 把拇指的长度与位置按同一条规则画到轨道上（明细浮层 / 地区列表 / 页面最外层共用）。
 *
 * 拇指长度 = 轨道高 × 可见比例；下限与上限都读 `.ink-rail` 上的 CSS 变量
 * （--ink-thumb-min 默认 22px，不然极端长列表里它会细成一条毛刺；--ink-thumb-max
 * 默认 46px，只有七八项时按比例算会顶满整条轨道，封顶之后才始终是「一截胶带」）。
 * 下限必须和 `.ink-thumb` 的 min-height 用同一个变量：早先 JS 写 18、CSS 写 22，
 * 极端长列表里 CSS 会把滑块撑到 22，JS 却按 18 算 maxTop，滚到底滑块会顶出轨道 4px。
 * 位置按 scrollTop 精确映射，滚到底照样贴底。
 */
export function paintInkThumb(rail: HTMLElement, thumb: HTMLElement, viewH: number, contentH: number, scrollTop: number) {
  const railH = rail.clientHeight
  const style = getComputedStyle(rail)
  const minLen = parseFloat(style.getPropertyValue("--ink-thumb-min")) || 22
  const maxLen = parseFloat(style.getPropertyValue("--ink-thumb-max")) || 46
  const len = Math.round(Math.max(minLen, Math.min((railH * viewH) / contentH, railH * 0.42, maxLen)))
  const room = Math.max(1, contentH - viewH)
  const maxTop = Math.max(0, railH - len)
  const top = Math.round((scrollTop / room) * maxTop)
  thumb.style.height = `${len}px`
  thumb.style.transform = `translateY(${top}px)`
}

export function InkScroll({ children, scrollClassName = "", wrapClassName = "", label, detailAnchors = false, rail: showRail = true }: InkScrollProps) {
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
   * 整个滚动区重新渲染一遍。只有「能不能滚」（要换 CSS 状态）与「下面还有没有」（要换
   * 渐隐遮罩）这两件低频的事才进 state。
   */
  const paint = useCallback(() => {
    const el = ref.current
    if (!el) return
    const rail = railRef.current
    const thumb = thumbRef.current
    const viewH = el.clientHeight
    const room = el.scrollHeight - viewH
    const can = room > 2
    setScrollable((was) => (was === can ? was : can))
    setMore((was) => {
      const next = room - el.scrollTop > 4
      return was === next ? was : next
    })
    if (!can || !rail || !thumb) return
    paintInkThumb(rail, thumb, viewH, el.scrollHeight, el.scrollTop)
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
    // 两种「长出来」都要跟：滚动区自己的高度被压过（ResizeObserver），以及行往里加
    // （MutationObserver ——「今日流量」的峰值是一台一台回来的、地区行随节点变化，
    // 那时滚动区盒子没变、只有内容变高）。
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    const mo = new MutationObserver(schedule)
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    // 字体换上来会改行高：滚动区盒子没变、只有 scrollHeight 变了，Resize/Mutation 都看不见。
    const fonts = document.fonts
    fonts?.addEventListener("loadingdone", schedule)
    // 窗口变高变矮会换浮层 / 面板的高度上限，滚动区的可见高跟着变。
    window.addEventListener("resize", schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener("scroll", schedule)
      ro.disconnect()
      mo.disconnect()
      fonts?.removeEventListener("loadingdone", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [paint])

  // 滚轮落在滑轨/滑块上时，滚的应该是这一节。React 的 onWheel 在根节点上是 passive 的，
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

  const detail = detailAnchors
    ? {
        wrap: { "data-detail-wrap": "" } as const,
        scroll: { "data-detail-scroll": "", "data-detail-more": more ? "" : undefined } as const,
        rail: {
          "data-detail-rail": "",
          "data-detail-scrollable": scrollable ? "" : undefined,
          "data-dragging": dragging ? "" : undefined,
        } as const,
        thumb: { "data-detail-thumb": "" } as const,
      }
    : null

  return (
    <span className={`ink-scroll-wrap ${wrapClassName}`.trim()} data-ink-wrap="" {...(detail?.wrap ?? {})}>
      <span
        ref={ref}
        data-ink-scroll=""
        data-ink-more={more ? "" : undefined}
        {...(detail?.scroll ?? {})}
        {...(label ? { tabIndex: 0, role: "group", "aria-label": label } : {})}
        className={`ink-scroll ${scrollClassName}`.trim()}
      >
        {children}
      </span>
      {/* 手绘滑块：装饰 + 拖拽把手（读屏与 Tab 都不进，滚动本身由上面那节负责）。 */}
      {showRail && <span
        ref={railRef}
        aria-hidden="true"
        data-ink-rail=""
        data-ink-scrollable={scrollable ? "" : undefined}
        data-ink-dragging={dragging ? "" : undefined}
        {...(detail?.rail ?? {})}
        className="ink-rail"
        onPointerDown={onRailDown}
        onPointerMove={onRailMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={() => { drag.current = null; setDragging(false) }}
      >
        <span className="ink-rail-track" />
        <span ref={thumbRef} data-ink-thumb="" {...(detail?.thumb ?? {})} className="ink-thumb" />
      </span>}
    </span>
  )
}
