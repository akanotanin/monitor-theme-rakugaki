/**
 * 主题自带旗子（`public/flags/<CC>.svg`，258 面）的版式口径。
 *
 * 这套文件是一张 36×36 的圆角方形画布，但大多数国旗只画在中间 36×26 里（上下各留
 * 5px 透明）——卡片与地区行用 4:3 的框 + `object-fit: cover` 正好把上下透明边裁掉。
 *
 * 另有几种旗面不是 36×26：
 *   - 瑞士（CH）与梵蒂冈（VA）是 1:1 的方旗，图案只占正中 26×26：还按 4:3 裁就会
 *     露出左右两条透明边，外圈描边也跟着变成 4:3 的扁框。这两国走方框分支（NodeCard
 *     的 `Country` 与 Globe 的 `RegionFlag`）：外槽宽保持不变（名字列与其它行对齐），
 *     里面换成正方形框，并把 img 放大 36/26 把透明留白裁掉。
 *   - 比利时（BE）是 30×26 的窄旗，尼泊尔（NP）是 20×26 的双三角异形旗：硬塞进
 *     24×18 的 4:3 框会在两侧露透明、旗面缩成中间一小条。它们走 `flag-fit` 分支：
 *     外槽宽度照旧，里面按旗面自身比例定宽（`flagWidth`，高 18 或 12），img 仍是
 *     36×36 的方形画布放大 36/26 裁掉透明留白，由框裁成旗面比例。
 */
export const FLAG_FACE_HEIGHT = 26

/** 旗面不是 36×26 的国家：旗面宽度（在同一把「高 26」的尺子下）。 */
export const FLAG_FACE_WIDTH: Readonly<Record<string, number>> = {
  CH: 26,
  VA: 26,
  BE: 30,
  NP: 20,
}

/** 1:1 的方旗（瑞士 / 梵蒂冈）：沿用 `flag-square` 分支。 */
export const SQUARE_FLAGS: ReadonlySet<string> = new Set(["CH", "VA"])

export function isSquareFlag(code: string): boolean {
  return SQUARE_FLAGS.has(code.trim().toUpperCase())
}

/**
 * 非 36×26 的旗面按目标高度算出的显示宽度（px）：
 * CH / VA → h、BE → h×30/26、NP → h×20/26。常规旗（JP / DE / US…）返回 undefined，
 * 继续走 24×18 / 16×12 的 `object-fit: cover` 老路。
 */
export function flagWidth(code: string, height: number): number | undefined {
  const face = FLAG_FACE_WIDTH[code.trim().toUpperCase()]
  return face && height > 0 ? (height * face) / FLAG_FACE_HEIGHT : undefined
}
