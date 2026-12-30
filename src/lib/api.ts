import { useEffect, useState } from "react"

export type Metrics = {
  uptime: number
  cpu: number
  load: [number, number, number]
  mem_total: number
  mem_used: number
  swap_total: number
  swap_used: number
  disk_total: number
  disk_used: number
  net_rx: number
  net_tx: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  /** 连接数 / 进程数：老 agent 可能整列不报。缺了不该把整块实时数据作废（见 safeNodes）。 */
  tcp?: number | null
  udp?: number | null
  procs?: number | null
}

export type Node = {
  id: number
  name: string
  sort: number
  public: boolean
  online: boolean
  /** ISO 3166-1 alpha-2, or empty when the hub could not locate the address. */
  country: string
  /** Set by the operator; empty is ungrouped. Absent from a hub predating groups. */
  group?: string
  /**
   * 站长在后台写给访客的一行说明（单行、≤100 字，留空是空串）。hub 1.3.2 起随**公开视图**
   * 一起下发，所以匿名也拿得到——与最下面那个私有的 `remark` 不是一回事。老 hub 没有这个 key。
   * 这是访客可见的那条备注（见 `@/lib/notes`）：主题这边没有备注设置项，只读 hub 下发的字段。
   */
  public_remark?: string | null
  last_seen: number
  /**
   * 距上次上报的秒数，按 **hub 的时钟**算（hub 1.4.0 起随公开视图一起下发；从未上报为 `null`，
   * 老 hub 没有这个 key）。显示「离线 N」要用它——拿 `last_seen` 减访客浏览器的时钟，在
   * 访客时钟偏了的时候会报出错误的时长（快 8 小时就显示成离线 8 小时）。
   */
  last_seen_ago?: number | null
  metrics: Metrics | null
  os: string
  kernel: string
  arch: string
  virt: string
  cpu_name: string
  cpu_cores: number
  mem_total: number
  swap_total: number
  disk_total: number
  agent_version: string
  price: number
  currency: string
  billing_cycle: string
  expires_at: string | null
  /**
   * Days until `expires_at` on the hub's calendar, negative once past, null
   * without a date. Absent on older hubs.
   */
  expires_in?: number | null
  traffic_limit: number
  traffic_mode: string
  traffic_reset_day: number
  /**
   * 商家计 1 GB 用的进制：1000 或 1024（hub 1.6.0 起随公开视图下发；老 hub 没有这个 key，
   * 按 1024 处理，与本主题此前的口径一致）。额度字节本身已按商家算法换算过，不读这个字段
   * 百分比也正确；要的是**显示出来的数字**和商家后台一致 —— 见 `baseOf`。
   */
  traffic_base?: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  /** This period's usage as the plan meters it (`traffic_mode`). Absent on older hubs. */
  month_used?: number
  month_start: string
  day_rx: number
  day_tx: number
  /** Panel only. */
  hostname?: string
  ip?: string
  remark?: string
}

/** Every group in use, in the order of the first node carrying it: the operator's node order decides the tab order. */
export function groupsOf(nodes: Pick<Node, "group">[]): string[] {
  return [...new Set(nodes.map((n) => n.group ?? "").filter(Boolean))]
}

/**
 * 分组筛选的一次求值：把「选中的那一档」归一化，并给出要显示的节点、标签行的内容与总台数。
 *
 * 归一化：选中的分组被改名/解散、或「未分组」里已经没人了，都回落「全部」而不是停在一个
 * 什么都看不见的筛选上，且不记住——以后出现同名分组也不会自己接手这个页面。
 * 标签行整行关掉（listTop 不含 groups）时 `current` 恒为 null：站长在后台一关，
 * 访客手里的分组选中态就作废。
 *
 * ★App 与 NodeList 读**同一次**求值：概览卡片取 `shown`、下面的列表也取 `shown`，
 * 两边不可能各说一套。早先概览卡片拿的是全量节点，切了分组后上面写着「3 / 4 · Node B」、
 * 下面却只剩一个分组那两张卡片 —— 参考站（monitor 内置 default 主题）的概览四格拿的
 * 就是筛选后的节点，这里对齐它。
 */
export function groupView(nodes: Node[], group: string | null, showTabs: boolean) {
  const groups = groupsOf(nodes)
  const ungrouped = nodes.filter((n) => !n.group).length
  const current = !showTabs ? null : group === null || (group === "" ? ungrouped > 0 : groups.includes(group)) ? group : null
  const shown = current === null ? nodes : nodes.filter((n) => (n.group ?? "") === current)
  const tabs = [
    [null, "全部", nodes.length] as const,
    ...groups.map((g) => [g, g, nodes.filter((n) => n.group === g).length] as const),
    ...(ungrouped ? [["", "未分组", ungrouped] as const] : []),
  ]
  return { groups, ungrouped, current, shown, tabs, total: nodes.length, showTabs }
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * 错误消息的归一化：**别把响应体原样当消息**。
 *
 * ★2026-11-23：原来 `throw new ApiError(res.status, (await res.text()) || res.statusText)`。
 * 反代回 502 时 body 是一整页 nginx HTML —— 实测 `ApiError.message` 是
 * `<!DOCTYPE html><html><head><title>502 Bad Gateway</title>…`（1.5 万字），而 App.tsx 的
 * `{error && <p>{error}</p>}` 会把它整段横在列表上方。这里做三件事：剥标签、折叠空白、截断。
 * 拿不到可读文本才退回 statusText。
 */
function briefError(status: number, raw: string, statusText: string): string {
  const text = raw
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  const head = text.slice(0, 160)
  if (!head) return statusText || `HTTP ${status}`
  return text.length > 160 ? `${head}…（HTTP ${status}）` : head
}

/** 单个请求的超时。历史窗口那条最贵（hub 建窗口要几秒），其余都够用。 */
const TIMEOUT_MS = 12_000

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // ★2026-11-23：这里原来**没有任何超时**。服务端接受连接却永不响应时（反代半开、hub
  //   建历史窗口卡住），`fetch` 会一直挂着 —— Latency 那个「最多三条并发」的模块级队列
  //   于是永远不归还名额，三次之后全站每张卡片的延迟块都停止刷新，只能刷新页面。
  //   现在统一 12s 超时；调用方传了自己的 signal 时会合并（任一 abort 都生效）。
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(new DOMException("timeout", "TimeoutError")), TIMEOUT_MS)
  const outer = init?.signal
  const onOuterAbort = () => ctl.abort(outer?.reason)
  if (outer) {
    if (outer.aborted) onOuterAbort()
    else outer.addEventListener("abort", onOuterAbort, { once: true })
  }
  try {
    const res = await fetch(`/api${path}`, {
      ...init,
      signal: ctl.signal,
      headers: init?.body ? { "content-type": "application/json", ...init?.headers } : init?.headers,
    })
    if (!res.ok) throw new ApiError(res.status, briefError(res.status, await res.text().catch(() => ""), res.statusText))
    if (res.status === 204) return undefined as T
    // ★200 + HTML（hub 回落到 index.html、被反代换成错误页）时 `res.json()` 抛的是
    //   `SyntaxError: Unexpected token '<'`，原文进 UI 比不说还糊涂。这里换成一句人话。
    try {
      return (await res.json()) as T
    } catch {
      throw new ApiError(res.status, `响应不是 JSON${res.headers.get("content-type") ? `（${res.headers.get("content-type")}）` : ""}`)
    }
  } catch (e) {
    // 超时也要给一句能读的（AbortSignal.timeout 的 reason 在某些实现里是字符串）
    if (ctl.signal.aborted && !(outer?.aborted)) {
      throw new ApiError(0, `请求超时（${TIMEOUT_MS / 1000}s）`)
    }
    throw e
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener("abort", onOuterAbort)
  }
}

/**
 * Throughput, one sample per push, as a series for every node (null) and one per
 * group ("" for the ungrouped), so the summary above a group tab draws that
 * group's line rather than the fleet's. Held beside the stream that feeds it
 * rather than in the tile that draws it: the summary unmounts while a node page
 * is open, so a buffer held there would restart empty on every return. Two
 * minutes at the hub's push interval; a group no node carries any more is
 * dropped. Keyed null rather than by any string, since a group may be named
 * anything, "*" included.
 */
const KEEP = 60
export const speedHistory = new Map<string | null, { rx: number; tx: number }[]>()

export function sample(nodes: Node[]) {
  const totals = new Map<string | null, { rx: number; tx: number }>()
  for (const n of nodes) {
    for (const key of [null, n.group ?? ""]) {
      const total = totals.get(key) ?? { rx: 0, tx: 0 }
      if (n.online && n.metrics) {
        total.rx += n.metrics.net_rx
        total.tx += n.metrics.net_tx
      }
      totals.set(key, total)
    }
  }
  for (const key of speedHistory.keys()) if (!totals.has(key)) speedHistory.delete(key)
  for (const [key, total] of totals) {
    const series = speedHistory.get(key) ?? []
    series.push(total)
    if (series.length > KEEP) series.shift()
    speedHistory.set(key, series)
  }
}

/** A malformed report must not remove every other node from the page. */
export function safeNodes(nodes: Node[]): Node[] {
  const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0
  // 承重的那几列：坏一个就整块 metrics 作废（宁可不显示，也不显示一半的假读数）。
  const required = ["uptime", "cpu", "mem_total", "mem_used", "swap_total", "swap_used", "disk_total", "disk_used",
    "net_rx", "net_tx", "total_rx", "total_tx", "month_rx", "month_tx"] as const
  // 可有可无：agent 与 hub 版本不同步时可能整列不报（hub 自己的 check_contract 也只 warn）。
  // 缺了降级成 null —— 否则一台少报 procs 的机器连 CPU / 内存 / 网速一起消失（2026-11-06）。
  const optional = ["tcp", "udp", "procs"] as const
  return nodes.map((node) => {
    const m = node.metrics
    if (!m) return node
    const valid = required.every((key) => number(m[key])) && Array.isArray(m.load) && m.load.length === 3 && m.load.every(number)
    if (!valid) return { ...node, metrics: null }
    // ★2026-11-23：快路径原来用 `typeof === "number"`，绕过了 `number()` 的
    //   `Number.isFinite(v) && v >= 0` —— 同一份坏数据（tcp:-5 / procs:-3）走快路径时
    //   负数原样留下，只把其中一个改成 undefined 又会走下面那个循环全置 null，两条路给出
    //   两种结果。这里改用同一个判据（顺带省掉下面那次 map 的无谓遍历）。
    if (optional.every((key) => number(m[key]))) return node
    const metrics = { ...m }
    for (const key of optional) metrics[key] = number(m[key]) ? (m[key] as number) : null
    return { ...node, metrics }
  })
}

/**
 * Live node list. Uses the WebSocket the hub pushes every two seconds, falling
 * back to polling if it cannot be established.
 *
 * ★ 后台标签页不再养着这条连接（2026-10-09 起，hub 1.4.0 那轮适配清单里的「切回前台」一项）：
 *   藏起来就关掉 WS、停掉兜底轮询（每 2 秒一帧、每帧一次 React 重渲染，后台里白烧电）；
 *   回到前台立刻补一次 /api/nodes 再重连。另一头是**连接数**：反代按 IP 限并发 WS，
 *   同一个访客开着的一堆标签页会互相挤（那台的 limit_conn 就是被自己的浏览器打满过）。
 */
export function useNodes() {
  const [nodes, setNodes] = useState<Node[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Set when the hub answers 401: the status page has been closed to anonymous
  // callers since this tab loaded. The hub also ends the stream, so this surfaces
  // on the fallback fetch the reconnect starts; a close allows a client to
  // re-query its state but cannot compel it.
  const [closed, setClosed] = useState(false)
  // 「重试」：首载失败（nodes 还是 null）时给访客一枚明确的按钮 —— 递增一下就把整条连接
  // 重新起一遍（旧 effect 的清理函数会关掉旧 socket / 定时器）。`/api/me` 失败那一屏早有同款。
  const [attempt, setAttempt] = useState(0)
  // 「实时通道断了」：页面要把它画成一条**持续存在**的提示（不是 error 那种一闪而过的红字），
  // 因为它代表「你看到的数字不再更新」——那正是看门狗存在的理由。
  const [stalled, setStalled] = useState(false)

  useEffect(() => {
    let socket: WebSocket | null = null
    let poll: ReturnType<typeof setInterval> | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    // 看门狗（见 watch）：一帧都没读到的定时器。
    let silent: ReturnType<typeof setTimeout> | null = null
    let closed = false
    let visible = document.visibilityState !== "hidden"
    // 中断过（页面藏起来 / 连接静默死掉）：下一次收到数据时把走势线的采样清掉 ——
    // 它是按位置画的，中断前后的两个点会被连成「中间什么也没发生」的一段（见 sample）。
    let gap = false

    const receive = (list: Node[]) => {
      const safe = safeNodes(list)
      if (gap) speedHistory.clear()
      gap = false
      sample(safe)
      setNodes(safe)
      setError(null)
      setStalled(false)
      setClosed(false)
    }

    const fetchOnce = () =>
      api<{ nodes: Node[] }>("/nodes")
        .then((d) => {
          // ★2026-11-23：WS 那条路有 `Array.isArray(list)` 守卫（坏帧直接丢、页面不动），
          //   HTTP 这条没有 —— hub 回 `{}` 时 `receive(undefined)` 会在 safeNodes 里抛
          //   `TypeError: Cannot read properties of undefined (reading 'map')`，页面停在骨架屏
          //   并且把这句话原样显示给访客。两条路对同一份坏数据要一致：这里也丢掉。
          if (!Array.isArray(d?.nodes)) throw new ApiError(200, "节点列表格式不对")
          receive(d.nodes)
        })
        .catch((e: Error) => {
          setError(e.message)
          if (e instanceof ApiError && e.status === 401) setClosed(true)
        })

    const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`
    /**
     * 一条连接要走人时先把回调摘掉：它随后报的死（以及迟到的帧）都不该被当成「现在这条」的事。
     * 换连接时**不**先 `close()` 再等握手 —— 真死掉的连接要等满 60 秒关闭握手才报死，
     * 那段时间页面就是一行不动的旧数据。
     */
    const letGo = (ws: WebSocket | null) => {
      if (!ws) return
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
      try {
        ws.close()
      } catch {
        // 已经没了。
      }
    }
    const stopWatch = () => {
      if (silent) {
        clearTimeout(silent)
        silent = null
      }
    }
    /**
     * 看门狗：**10 秒没读到一帧**就当这条连接已经死了（hub 每 2 秒推一次，5 个周期）。
     *
     * 为什么必须有：连接可能半开 —— 路径上的 NAT 忘了这条连接、对端机器直接掉电/断网，
     * 浏览器既收不到帧也收不到 close（Chrome 要等 TCP keepalive，约 450 秒才认）。那时只靠
     * `onclose` 的重连与兜底轮询都不会启动，状态页就一直显示几分钟前的在线状态与流量，
     * 而且什么都不报 —— 比报错更糟。换一条新连接，并把旧的那条就地摘掉。
     *
     * 只有**真的读出一帧**才重新上弦：读不出来的帧（坏 JSON）也算静默。
     * （2026-11-07，与 jikasei 1.36.1 同步。）
     */
    const watch = () => {
      stopWatch()
      silent = setTimeout(() => {
        silent = null
        if (closed || !visible) return
        setStalled(true)
        gap = true
        letGo(socket)
        socket = null
        // 新连接建好之前先把数据补上（/api/nodes 与推送是同一份快照）。
        fetchOnce()
        connect()
      }, 10_000)
    }

    // A hub restart closes every stream. Without reconnecting, a page that
    // outlives a deploy would remain on the fallback poll for the rest of its
    // life, refreshing at a fifth of the live rate with no indication.
    const connect = () => {
      if (retry) {
        clearTimeout(retry)
        retry = null
      }
      let ws: WebSocket
      try {
        ws = new WebSocket(url)
      } catch {
        poll ??= setInterval(fetchOnce, 5000)
        return
      }
      // 换上新的一条之前把旧的那条摘干净：重连定时器与看门狗都可能走到这里，两条并存会白占
      // 一个 hub 的流名额（反代那头是按 IP 限并发的）。
      if (socket) letGo(socket)
      socket = ws
      watch()
      ws.onmessage = (event) => {
        // 重连换代之后，旧连接迟到的帧不算数。
        if (socket !== ws) return
        let list: Node[] | undefined
        try {
          list = JSON.parse(event.data).nodes
        } catch {
          return
        }
        if (!Array.isArray(list)) return
        // 这一帧读出来了，连接确实还活着。
        watch()
        receive(list)
        // The stream has returned; the poll was only covering for it.
        if (poll) {
          clearInterval(poll)
          poll = null
        }
      }
      ws.onerror = () => ws.close()
      ws.onclose = () => {
        // 隐藏时我们自己关的连接（以及它随后报的死）都不该把轮询/重连挂回去 —— 那是回前台的事。
        if (closed || socket !== ws || !visible) return
        stopWatch()
        poll ??= setInterval(fetchOnce, 5000)
        retry = setTimeout(connect, 5000)
      }
    }

    const onVisibility = () => {
      const next = document.visibilityState !== "hidden"
      if (next === visible) return
      visible = next
      if (visible) {
        // 回前台：先把数据补上（藏起来那段一帧都没收），再把连接接回去。
        gap = true
        fetchOnce()
        if (!socket || socket.readyState > WebSocket.OPEN) connect()
      } else {
        // 藏起来：连接让出去（它自己那条 onclose 见 visible=false，不会挂上轮询/重连），
        // 看门狗也一起停 —— 后台里不该有任何定时器。
        gap = true
        stopWatch()
        letGo(socket)
        socket = null
        if (poll) { clearInterval(poll); poll = null }
        if (retry) { clearTimeout(retry); retry = null }
      }
    }
    document.addEventListener("visibilitychange", onVisibility)

    // 后台打开的标签页（中键/⌘+点击一堆链接）连第一条都不建：等它真的露脸再补。
    if (visible) {
      fetchOnce()
      connect()
    }

    return () => {
      closed = true
      stopWatch()
      document.removeEventListener("visibilitychange", onVisibility)
      letGo(socket)
      socket = null
      if (poll) clearInterval(poll)
      if (retry) clearTimeout(retry)
    }
  }, [attempt])

  const retry = () => {
    setError(null)
    setStalled(false)
    setAttempt((n) => n + 1)
  }
  return { nodes, error, closed, stalled, retry }
}
