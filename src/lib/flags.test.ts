// 旗帜版式的纯函数口径（NodeCard / Globe 共用）：不用浏览器，只钉住特殊旗面的宽度换算。
// 跑法：`node src/lib/flags.test.ts`（npm test 里含这一项）。
import { flagWidth, isSquareFlag } from "./flags.ts"

let failed = 0
function ok(cond: unknown, what: string, extra = "") {
  if (!cond) {
    failed++
    console.error(`✗ ${what}${extra ? `\n    ${extra}` : ""}`)
  }
}

const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.001

/* 方旗：CH / VA 仍是 1:1；flagWidth 给的是 1:1 时的宽高（卡片 18、地区行 12）。 */
ok(isSquareFlag("CH") && isSquareFlag("va ") && !isSquareFlag("BE") && !isSquareFlag("JP"), "方旗名单只认 CH / VA")
ok(near(flagWidth("CH", 18), 18) && near(flagWidth("VA", 12), 12), "CH / VA 的 flagWidth 等于高度", `${flagWidth("CH", 18)} / ${flagWidth("VA", 12)}`)

/* 窄旗 / 异形旗：BE 30×26、NP 20×26，按高 26 的旗面宽度折算。 */
ok(near(flagWidth("BE", 18), (18 * 30) / 26), "BE 卡片宽 = 18×30/26（20.77）", String(flagWidth("BE", 18)))
ok(near(flagWidth("BE", 12), (12 * 30) / 26), "BE 地区行宽 = 12×30/26（13.85）", String(flagWidth("BE", 12)))
ok(near(flagWidth("NP", 18), (18 * 20) / 26), "NP 卡片宽 = 18×20/26（13.85）", String(flagWidth("NP", 18)))
ok(near(flagWidth("NP", 12), (12 * 20) / 26), "NP 地区行宽 = 12×20/26（9.23）", String(flagWidth("NP", 12)))

/* 常规旗（36×26）不套特殊框，继续走 24×18 / 16×12 的 img；未知码 / 空值返回 undefined。 */
ok(flagWidth("JP", 18) === undefined && flagWidth("DE", 12) === undefined && flagWidth("", 18) === undefined && flagWidth("CH", 0) === undefined,
  "常规旗 / 空值不回特殊宽度")

if (failed) {
  console.error(`\n${failed} 处不符`)
  process.exit(1)
}
console.log("旗帜版式：全部通过")
