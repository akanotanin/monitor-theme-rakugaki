import { Card } from "@/components/ui/card"
import { useBarTransition } from "@/components/Meter"
import { Country, RemarkChips, StatusPill, cycleText, expiryText, hasReported, lastReportLabel, nodeState, priceText, totalText, trafficFoot, trafficPercent } from "@/components/NodeCard"
import { TextHighlight } from "@/components/TextHighlight"
import type { Node } from "@/lib/api"
import { bytes, daysUntil, osName, pair, percent, rate, uptime } from "@/lib/format"
import { remarkChips } from "@/lib/notes"
import { remarksOnCards, type RemarkPlacement } from "@/lib/site-settings"

/**
 * 「宽卡」那一档的卡片（2026-10-31 由「总览」改回宽卡，版式与母主题 jikasei 的宽卡同步：
 * 整页 1280 容器里三列铺开、每张约 403 宽 —— 与其余五档共用同一条列线，见 App 的 shell）。
 *
 * 版式从上到下六块（与母主题同一支笔，尺寸照这一档量过）：
 *   ① 身份行：旗子 + 名字；
 *   ② 一行灰字：系统 · 在线时长（四种处境各自的写法见 metaLine）；
 *   ③ 四个读数格：CPU / 内存 / 硬盘 / 负载（上面一条虚线分隔，见 Readout）；
 *   ④ 上传 / 下载：左右两栏，各带累计总量与实时速率，中间一道虚线竖线；
 *   ⑤ 总流量：左边「已用 / 额度」、右边「流量重置」，下面一条全宽进度条；
 *   ⑥ 底注：价格 / 周期 · 到期（左）＋ 备注小卡片（最多 CHIPS 枚，右）——**恒定占位**（见下）。
 *
 * ★ 皮肤仍是本套纸面那一套（与其余几档一致）：进度条一律 `.sk-bar`（墨线槽 + 收笔毛边、
 *   快满 85% 转陶土橙）、分隔线一律 `border-dashed border-line-strong`、卡片悬停走 `.sk-lift`。
 *   不带状态点、不带「已离线」徽章；离线与等待上报由标题行右端的状态胶囊说明（②行离线时
 *   改说「最后上报 …」）；「未接入」走弱化灰并在正文写引导文案。卡面不含延迟（延迟在整页详情看）。
 *
 * ★ 卡片高度**不随内容变**：底注那一行恒定占位（h-4 = 16px）、小卡片收成紧凑档 —— 有备注 /
 *   没备注 / 没价格这几台凑成一列是同一高度。
 *
 * 护栏锚点：`data-node-card`（卡片，值是 id）· `data-metrics`（四读数格容器）·
 * `data-net="duo"`（上传下载两栏——与经典 / 简约那两档的 `data-net` 是**不同**的两块）·
 * `data-remark="card"`（底注右侧那一串备注小卡片）。
 */

/**
 * 名字下面那行灰字：`系统 · 在线 34 天` / `系统 · 在线` / `系统 · 未接入`。
 * 离线时状态已经由标题行右端的珊瑚胶囊说了（「离线 4 小时 58 分」），这一行改说
 * **最后上报 14:10** —— 不再重复一遍「已离线」，也不再用红字（胶囊已是那抹红）。
 */
function metaParts(node: Node): { os: string; state: string } {
  const st = nodeState(node)
  const state = st === "online"
    ? `在线 ${uptime(node.metrics!.uptime)}`
    : st === "waiting" ? "在线"
      : st === "offline" ? (lastReportLabel(node) ?? "已离线")
        : "未接入"
  return { os: osName(node.os), state }
}

/**
 * 负载那一格的条：`load[0] / 核数` —— 1 核机上 0.20 的负载 = 20%（条读的是「满载的几成」，
 * 而不是把 1 分钟均值直接当百分比）。核数取不到时按 1 核算，免得除零。
 */
function loadPct(node: Node): number | null {
  const m = node.metrics
  return m ? percent(m.load[0], Math.max(1, node.cpu_cores || 1)) : null
}

/**
 * 底注那行小字：`¥47.00 / 年付 · 剩余 179 天`（有哪截写哪截；都没有字是空的，那一行**照样
 * 占位**）。价格与周期直接复用详细档的那对助手（priceText / cycleText），两处口径不会说岔；
 * 7 天内 / 已过期那截用琥珀 / 珊瑚红（与详细卡、紧凑表同一口径），其余保持弱化灰。
 */
function noteParts(node: Node): { price: string; left: string; near: boolean; expired: boolean } {
  const price = priceText(node)
  const cycle = cycleText(node)
  const days = node.expires_in !== undefined ? node.expires_in : daysUntil(node.expires_at)
  return {
    price: price ? (cycle ? `${price} / ${cycle}` : price) : "",
    left: expiryText(node) ?? "",
    near: typeof days === "number" && days <= 7,
    expired: typeof days === "number" && days < 0,
  }
}

/**
 * 底注那一行最多摊几枚备注小卡片。底注只有一行：贪多就会把「价格 / 剩余」挤到看不见，
 * 而那个恰恰是访客问「这台还剩多久」时先找的那一句。
 */
const CHIPS = 3

/**
 * 一个读数格：表名在上、读数在中、条在下 —— 卡片上四个格子（CPU / 内存 / 硬盘 / 负载）都是它。
 *
 * 表名是弱化灰的小字（12px，与母主题那一档同号），读数 13px / 600（见 .wc-value），
 * 条是一条细的 `.sk-bar`（墨线槽 + 收笔毛边，快满 85% 转陶土橙，与 Meter 同一条规矩）。
 *
 * `pct` 为 null（这台没上报 / 这一项没有上限）时轨道留空、不画填色，读数由调用方写成「—」：
 * 一条 0% 的实心条会被读成「用得很少」，而真相是「不知道」。
 */
const pctText = (v: number) => `${v < 10 ? v.toFixed(1) : v.toFixed(0)}%`

function Readout({ label, value, pct, title, missing = false }: { label: string; value: string; pct: number | null; title?: string; missing?: boolean }) {
  // 与 Meter 同一条护栏（2026-11-07）：`NaN` 进 `width` 是非法声明，块会退成 auto、条反而画满。
  const valid = typeof pct === "number" && Number.isFinite(pct)
  const filled = valid ? Math.min(100, Math.max(0, pct)) : 0
  const hot = valid && filled >= 85
  const smooth = useBarTransition(filled)
  // 没有读数的那四格（离线 / 等待首次上报）：读数弱化 + 3px 实轨改 1.5px 虚点（.track-empty）。
  const blank = missing || !valid
  return (
    <div className="min-w-0" title={title}>
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className={`wc-value tnum mt-0.5 truncate leading-[18px] ${blank ? "font-normal text-muted-foreground" : "font-semibold"}`}>{value}</div>
      <div data-empty={missing ? "1" : undefined} className={`sk-bar mt-1 h-[5px] w-full${hot ? " sk-bar-hot" : ""}${missing ? " sk-bar-empty" : ""}`}>
        <div className={`sk-bar-fill h-full${smooth ? " sk-bar-smooth" : ""}`} style={{ width: `${filled}%` }} />
      </div>
    </div>
  )
}

export function WideCard({ node, onOpen, onWarm, terms, remarkPlacement, selected }: {
  node: Node
  onOpen: () => void
  /** 指针或键盘刚落到这张卡片上：先把手头这块 chunk（详情页的图表）取回来。 */
  onWarm?: () => void
  /** 搜索命中词：名字里描色（见 Highlight）。没在搜时是空数组。 */
  terms?: string[]
  /** 「备注显示位置」：`detail` 时卡片这一侧一枚都不摊（整页详情照旧，见 NodeDetail）。 */
  remarkPlacement?: RemarkPlacement
  /** 键盘光标（↑↓）停在这张卡上：加一圈描边。 */
  selected?: boolean
}) {
  const m = node.metrics
  const state = nodeState(node)
  // 有胶囊在场（离线 / 等待首次上报）：底注右端的备注整格让位（胶囊优先于备注），价格/到期照旧。
  const hasPill = state === "offline" || state === "waiting"
  // 备注小卡片：先按「备注显示位置」判这一侧要不要摊，再交给 @/lib/notes 拆（私有在前、公有在后）；
  // 底注只有一行，只取前 CHIPS 枚。访客那边 hub 只下发公有那几枚，所以同一个位置他们看到的就是公有。
  // allChips 收全量（胶囊悬停说明要看全）；真正画在底注的只取前 CHIPS 枚。
  const allChips = remarksOnCards(remarkPlacement ?? "both") ? remarkChips(node) : []
  const chips = !hasPill ? allChips.slice(0, CHIPS) : []
  const note = noteParts(node)
  // ② 那行的系统与状态：文字保持原样（离线那截改说最后上报，不再上红字）。
  const meta = metaParts(node)
  // 总流量那条：与 Meter 同一条护栏（NaN 在 width 里是非法声明，块退成 auto、条反而画满）。
  // trafficPercent 在「等待首次上报 / 未接入」返回 null；「没有上限」也是 null，但两者画法不同：
  // 前者是缺数（虚线空槽），后者是 ∞（普通空槽 + 加粗的 ∞，见下面的 trafficMissing）。
  const trafficValue = trafficPercent(node)
  const trafficBar = typeof trafficValue === "number" && Number.isFinite(trafficValue) ? Math.min(100, Math.max(0, trafficValue)) : 0
  const trafficHot = trafficBar >= 85
  // 等待首次上报 / 未接入（wide 上只有 waiting 会走到读数区）一律缺数；上限为 0 的 ∞ 套餐不算缺数。
  const trafficMissing = state === "never" || (state === "waiting" && !hasReported(node)) || (trafficValue === null && node.traffic_limit > 0)
  const smoothTraffic = useBarTransition(trafficBar)
  return (
    <Card
      onClick={onOpen}
      // 摸到卡片（悬停 / 键盘 Tab 到它 / 手指按下）就先取详情那块 chunk：真要打开的人，
      // 鼠标按下去之前多半已经碰过这张卡了。见 App 的 warmDetail。
      onPointerOver={onWarm}
      onFocus={onWarm}
      onTouchStart={onWarm}
      // min-w-0: a grid item sizes to its content unless told otherwise, and the
      // name line below does not wrap, so on a phone the card would grow past its
      // column and scroll the page sideways.
      // 键盘光标（搜索框里 ↑↓ 选中的那台）停在上面时加一圈 2px 描边：用 outline 而不是
      // border/ring —— 不占盒宽、不改网格。
      // data-node-card 是滚动定位（见 App 的 NodeList）与护栏共用的锚点；
      // data-selected 是「当前被键盘选中」的标记（护栏读它，不用去解析类名）。
      data-node-card={node.id}
      data-selected={selected ? "1" : undefined}
      // 内边距照母主题宽卡那一档：上下 12px / 左右 16px（其余几档是四面 16px）。
      className={`sk-lift min-w-0 cursor-pointer gap-0 px-4 py-3 ${selected ? "outline-2 outline-offset-1 outline-ring" : ""}`}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
    >
      {/* ① 身份行：旗子 + 名字。不带状态点、不带徽章——在线与否写在②那行文字里。
          名字的字体规格照 NodeCard 那张（font-display 15px/600），一排卡片里是同一支笔。 */}
      <div className="flex min-w-0 items-center gap-2">
        {/* 旗子直接摆在这里，**不套第二层小方框**：Country 自己已经带了 1.5px 描边，
            外面再画一圈就成了两条平行线（2026-10-30 站长对比经典档截图报过）。 */}
        <Country node={node} />
        <h3 className="font-display min-w-0 flex-1 truncate text-[15px] font-semibold leading-5 tracking-[-.01em]" title={node.name}><TextHighlight text={node.name} terms={terms} /></h3>
        {/* 离线 / 等待首次上报的状态胶囊：宽卡没有 meta 行，② 行在离线时改说最后上报。 */}
        <StatusPill node={node} remarks={allChips.map((c) => c.text)} />
      </div>

      {/* ② 系统 · 在线时长：与名字左对齐的一行灰字（osName 去掉代号那截）。
          离线时改说「最后上报 HH:MM」（不再上红字；离线由标题胶囊说明）；「未接入」走弱化灰。 */}
      <p className="mt-0.5 truncate text-xs text-muted-foreground" title={meta.os || meta.state ? `${meta.os}${meta.os && meta.state ? " · " : ""}${meta.state}` : undefined}>
        {meta.os}
        {meta.os && meta.state ? " · " : ""}
        {meta.state}
      </p>

      {/* One layout for both states: a disconnected node still knows its
          cores, memory, disk size and traffic totals, and showing those with
          the live figures blank beats a stretched card with one line in it. */}
      {state !== "never" ? (
        <>
          {/* ③ 四个读数格：一排四格，上面一条虚线分隔把头部与读数区隔开。格子里只剩百分比：
              核数、已用 / 总量挪进各自的悬停说明（Readout 的 title），整页详情里仍然写全。 */}
          <div data-metrics="" className="mt-1.5 grid grid-cols-4 gap-x-3 border-t-[1.5px] border-dashed border-line-strong pt-1.5">
            <Readout
              label="CPU"
              title={node.cpu_cores > 0 ? `${node.cpu_cores} 核` : "—"}
              pct={m ? m.cpu : null}
              value={m ? pctText(m.cpu) : "—"}
              missing={!m}
            />
            <Readout
              label="内存"
              title={m ? pair(m.mem_used, m.mem_total) : node.mem_total > 0 ? `总容量 ${bytes(node.mem_total)}` : "—"}
              pct={m ? percent(m.mem_used, m.mem_total) : null}
              value={m ? pctText(percent(m.mem_used, m.mem_total)) : "—"}
              missing={!m}
            />
            <Readout
              label="硬盘"
              title={m ? pair(m.disk_used, m.disk_total) : node.disk_total > 0 ? `总容量 ${bytes(node.disk_total)}` : "—"}
              pct={m ? percent(m.disk_used, m.disk_total) : null}
              value={m ? pctText(percent(m.disk_used, m.disk_total)) : "—"}
              missing={!m}
            />
            {/* 负载：读数是 1 分钟均值，条按「满载的几成」上色（见 loadPct），三条均值在悬停说明里。 */}
            <Readout
              label="负载"
              title={m ? `1 / 5 / 15 分钟：${m.load.map((n) => n.toFixed(2)).join(" ")}` : undefined}
              pct={loadPct(node)}
              value={m ? m.load[0].toFixed(2) : "—"}
              missing={!m}
            />
          </div>

          {/* ④ 上传 / 下载：左上传、右下载，中间一道虚线竖线把两栏分开。
              速率是这一块的重心（大字加粗）；累计总量弱化成灰字跟在标签那一行的右端。
              箭头用**文字** ↑ / ↓（不是图标）——与其余几档同一支笔，整段也能原样复制。
              `data-net="duo"` 是给护栏认这一块用的锚点。 */}
          <div data-net="duo" className="mt-1.5 grid grid-cols-2">
            <div className="min-w-0 pr-3">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="shrink-0"><span className="text-muted-foreground">↑</span> 上传</span>
                <span className="tnum min-w-0 truncate text-muted-foreground" title={`累计 ${totalText(node, "tx")}`}>累计 {totalText(node, "tx")}</span>
              </div>
              <div className={`wc-rate tnum mt-0.5 truncate leading-[18px] ${m ? "font-semibold" : "font-medium text-muted-foreground"}`} title={m ? rate(m.net_tx) : undefined}>{m ? rate(m.net_tx) : "—"}</div>
            </div>
            <div className="min-w-0 border-l-[1.5px] border-dashed border-line-strong pl-3">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="shrink-0"><span className="text-muted-foreground">↓</span> 下载</span>
                <span className="tnum min-w-0 truncate text-muted-foreground" title={`累计 ${totalText(node, "rx")}`}>累计 {totalText(node, "rx")}</span>
              </div>
              <div className={`wc-rate tnum mt-0.5 truncate leading-[18px] ${m ? "font-semibold" : "font-medium text-muted-foreground"}`} title={m ? rate(m.net_rx) : undefined}>{m ? rate(m.net_rx) : "—"}</div>
            </div>
          </div>

          {/* ⑤ 总流量：数字行（左：已用 / 额度，右：重置日；没有额度就写 N/A），再下面一条全宽
              进度条 —— 用量按套餐的计流量方式算（trafficFoot / monthUsage），条与其他进度条
              同鞋（sk-bar，快满 85% 转陶土橙）。 */}
          <div className="tnum mt-1 flex items-baseline justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="min-w-0 truncate" title={trafficFoot(node)}>{trafficFoot(node)}</span>
            <span className="shrink-0">
              流量重置：{node.traffic_limit > 0 ? `每月 ${node.traffic_reset_day} 日` : "N/A"}
            </span>
          </div>
          <div data-empty={trafficMissing ? "1" : undefined} className={`sk-bar mt-1 h-[6px] w-full${node.traffic_limit > 0 && trafficHot ? " sk-bar-hot" : ""}${trafficMissing ? " sk-bar-empty" : ""}`}>
            <div
              className={`sk-bar-fill h-full${smoothTraffic ? " sk-bar-smooth" : ""}`}
              style={{ width: `${trafficBar}%` }}
            />
          </div>

          {/* ⑥ 底注：价格 / 到期在左、备注小卡片在右。★这一行**恒定占位**（h-4 = 16px）：
              有没有备注、有没有价格，卡片都一样高；小卡片也收成紧凑档，塞得进这一行。
              `data-remark="card"` 是护栏的锚点（与详细档标题行的 `data-remark="title"` 分开）。 */}
          <div className="mt-1 flex h-4 min-w-0 items-center justify-between gap-2">
            <span title={[note.price, note.left].filter(Boolean).join(" · ")} className="tnum min-w-0 truncate text-[11px] leading-4 text-muted-foreground">
              {note.price}
              {note.price && note.left ? " · " : ""}
              {note.left && (
                <span className={note.near ? `font-medium ${note.expired ? "text-[var(--destructive)]" : "text-[var(--warn-ink)]"}` : undefined}>
                  {note.left}
                </span>
              )}
            </span>
            {/* ★备注给它一个软上限（8rem）：这一档卡宽 403，三枚备注仍放得下，但别把左边的
                「价格 · 到期」挤没了。 */}
            <span data-remark="card" className="flex min-w-0 shrink items-center justify-end gap-1">
              <RemarkChips chips={chips} compact max="8rem" terms={terms} />
            </span>
          </div>
        </>
      ) : (
        /* Never connected: nothing to plot, so the card stays short rather than
           padding out to match its neighbours. */
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          还没有接入。在后台生成安装命令并执行一次。
        </p>
      )}
    </Card>
  )
}
