/**
 * 主题自带旗子（`public/flags/<CC>.svg`，258 面）的版式口径。
 *
 * 这套文件是一张 36×36 的圆角方形画布，但大多数国旗只画在中间 36×26 里（上下各留
 * 5px 透明）——卡片与地区行用 4:3 的框 + `object-fit: cover` 正好把上下透明边裁掉。
 *
 * 瑞士（CH）与梵蒂冈（VA）是 1:1 的方旗，图案只占正中 26×26：还按 4:3 裁就会露出
 * 左右两条透明边，外圈描边也跟着变成 4:3 的扁框。这两国走方框分支（NodeCard 的
 * `Country` 与 Globe 的 `RegionFlag`）：外槽宽保持不变（名字列与其它行对齐），里面
 * 换成一个正方形框，并把 img 放大 36/26 把透明留白裁掉。
 *
 * 尼泊尔（NP）是非矩形的双三角旗，不在这一档里；它照旧按 4:3 槽显示。
 */
export const SQUARE_FLAGS: ReadonlySet<string> = new Set(["CH", "VA"])

export function isSquareFlag(code: string): boolean {
  return SQUARE_FLAGS.has(code.trim().toUpperCase())
}
