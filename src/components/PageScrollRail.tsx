import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"

import { paintInkThumb } from "@/components/InkScroll"

/**
 * 页面最外层的手绘滚动条（2026-12-19，站长要「滚动条完全统一」）。
 *
 * 站内的明细浮层与地区列表已经换成虚线墨轨 + 和纸胶带（InkScroll），只剩浏览器最外层
 * 这条页滚动条还是系统脸。这一件把它也换成同一套：
 *   · 原生根滚动条在 CSS 里藏起来（html 的 scrollbar-width: none + ::-webkit-scrollbar
 *     归零），轨道固定在视口右缘（.page-rail，与 .ink-rail 同一份画笔）；
 *   · 藏起经典滚动条会让页面宽出 15px 上下：先用探针量出本机原生槽宽，写进
 *     --page-gutter，由 body 的 padding-right 保留同宽 —— 路由切换、有无滚动之间
 *     都不横向跳（等价于原来的 scrollbar-gutter: stable）。覆盖式滚动条平台
 *     （macOS 默认 / 触屏）量到 0，不占布局，轨道落在页面自己的右留白里；
 *   · 滚动仍是原生的：滚轮、触屏、键盘都照旧；轨道只是「位置指示 + 拖拽把手」，
 *     aria-hidden，不进读屏与焦点顺序；细指针可拖滑块 / 点轨道跳转，粗指针
 *     pointer-events: none（与内部轨道同一条 @media (pointer: coarse) 规则）；
 *   · 叠放次序压在浮层（z-20）与顶栏（z-30）之下，顶栏下沿（64px）才开始画：
 *     窄屏上浮层/图标偶尔伸到右留白时，轨道不会盖在它们上面。
 *
 * 高度变化只盯 documentElement / body 的 ResizeObserver 与字体加载完成 ——
 * 不盯整棵 DOM：地球每 64ms 重画一次 SVG，MutationObserver 会把主线程烧掉。
 */
function nativeScrollbarWidth() {
  const probe = document.createElement("div")
  probe.setAttribute("aria-hidden", "true")
  probe.style.cssText = [
    "position:absolute", "top:-9999px", "left:-9999px", "width:100px", "height:100px",
    "overflow-y:scroll", "visibility:hidden", "pointer-events:none",
    "scrollbar-width:auto", "scrollbar-color:auto",
  ].join(";")
  document.body.appendChild(probe)
  const width = probe.offsetWidth - probe.clientWidth
  probe.remove()
  return width
}

export function PageScrollRail() {
  const railRef = useRef<HTMLSpanElement | null>(null)
  const thumbRef = useRef<HTMLSpanElement | null>(null)
  const drag = useRef<{ pointerId: number; startY: number; startTop: number; perPx: number } | null>(null)
  const [scrollable, setScrollable] = useState(false)
  const [dragging, setDragging] = useState(false)

  const paint = useCallback(() => {
    const rail = railRef.current
    const thumb = thumbRef.current
    if (!rail || !thumb) return
    const viewH = window.innerHeight
    const contentH = document.documentElement.scrollHeight
    const can = contentH - viewH > 2
    setScrollable((was) => (was === can ? was : can))
    if (!can) return
    paintInkThumb(rail, thumb, viewH, contentH, window.scrollY)
  }, [])

  // 隐藏原生滚动条会改变页面可用宽度：先量出原生槽宽，写进 --page-gutter，由 body 的
  // padding-right 保留同宽。useLayoutEffect 在首次绘制前就定下来，页面不会先宽后窄。
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--page-gutter", `${nativeScrollbarWidth()}px`)
  }, [])

  useEffect(() => {
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; paint() })
    }
    paint()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    window.addEventListener("load", schedule)
    // 只盯文档高度（节点回来、筛选、切路由、展开卡片都会改 body 高度），不盯整棵树。
    const ro = new ResizeObserver(schedule)
    ro.observe(document.documentElement)
    ro.observe(document.body)
    const fonts = document.fonts
    fonts?.addEventListener("loadingdone", schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      window.removeEventListener("load", schedule)
      ro.disconnect()
      fonts?.removeEventListener("loadingdone", schedule)
    }
  }, [paint])

  useEffect(() => {
    const rail = railRef.current
    if (!rail) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      window.scrollBy(0, event.deltaY)
    }
    rail.addEventListener("wheel", onWheel, { passive: false })
    return () => rail.removeEventListener("wheel", onWheel)
  }, [])

  /** 按下：落在滑块上就拖它，落在空轨上就「点哪儿到哪儿」。 */
  const onRailDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const rail = railRef.current
    const thumb = thumbRef.current
    if (!rail || !thumb || !scrollable) return
    event.preventDefault()
    const railBox = rail.getBoundingClientRect()
    const thumbBox = thumb.getBoundingClientRect()
    const room = document.documentElement.scrollHeight - window.innerHeight
    const travel = Math.max(1, railBox.height - thumbBox.height)
    if (event.clientY < thumbBox.top || event.clientY > thumbBox.bottom) {
      const want = Math.min(Math.max(0, event.clientY - railBox.top - thumbBox.height / 2), travel)
      window.scrollTo(0, (want / travel) * room)
      return
    }
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startTop: window.scrollY, perPx: room / travel }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  const onRailMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current
    if (!state || state.pointerId !== event.pointerId) return
    window.scrollTo(0, state.startTop + (event.clientY - state.startY) * state.perPx)
  }

  const endDrag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current
    if (!state) return
    drag.current = null
    setDragging(false)
    try { event.currentTarget.releasePointerCapture(state.pointerId) } catch { /* 指针已经丢了 */ }
  }

  return (
    <span
      ref={railRef}
      aria-hidden="true"
      data-page-rail=""
      data-ink-rail=""
      data-ink-scrollable={scrollable ? "" : undefined}
      data-ink-dragging={dragging ? "" : undefined}
      className="ink-rail page-rail"
      onPointerDown={onRailDown}
      onPointerMove={onRailMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={() => { drag.current = null; setDragging(false) }}
    >
      <span className="ink-rail-track" />
      <span ref={thumbRef} data-ink-thumb="" className="ink-thumb" />
    </span>
  )
}
