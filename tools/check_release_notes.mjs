#!/usr/bin/env node
// 更新说明（GitHub Release body + 仓库内 markdown）的体例校验 —— 1999 / pelagia 版式。
//
// 用法：
//   node tools/check_release_notes.mjs <file.md> [...]
//   node tools/check_release_notes.mjs --release akanotanin/monitor-theme-rakugaki@1.27.0
//   node tools/check_release_notes.mjs --selftest
//
// 版式（以 1999 / pelagia 的 Release 正文为准）：
//   ① 开头一句钩子：`> 一句话。`（≤ 60 字）
//   ② 主条目：`- **短标签** — 说明`（空格 + 破折号，2~6 条）
//   ③ `<details><summary>更多细节</summary>` … `</details>` 折叠块
//   ④ 末尾 `> [!TIP]` 升级提示（`> **升级**：…`）
//   ⑤ 不写 `##` / `###` 小节、不用表格、不嵌代码块、不附 Full Changelog 行
//   ⑥ 不出现站点规模 / 私有域名 / 部署状态（脱敏）
//
// 退出码：0 全过；1 有违规；2 用法错误。
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const MAX_HOOK = 60
const MAX_ITEM = 90
const MAX_PHRASE = 18
const MIN_ITEMS = 2
const MAX_ITEMS = 6
const DETAILS_OPEN = '<details><summary>更多细节</summary>'
const DETAILS_CLOSE = '</details>'
// 只放通用的「部署状态」词：具体站点规模、私有域名与主机名由使用者在本地补充
// （`RELEASE_NOTES_EXTRA_PRIVATE` 用 `|` 分隔自定义词），不写进公开仓库。
const PRIVATE = new RegExp(
  ['线上', '现网', '本站', '\\b7 台\\b', '\\b7台\\b', '7\\/7', ...(process.env.RELEASE_NOTES_EXTRA_PRIVATE ?? '').split('|').filter(Boolean)].join('|'),
  'g',
)

/** markdown 标记不算长度：`code`、**粗体**、链接与裸 URL 都按可见字计 */
export function visibleLength(s) {
  return s
    .replace(/`[^`]*`/g, (m) => m.slice(1, -1))
    .replace(/\*\*/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, '')
    .length
}

export function check(text, name = 'notes') {
  const body = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\s+$/, '')
  const problems = []
  const lines = body.split('\n')

  if (/\r/.test(text)) problems.push('含 CR（应为纯 LF）')

  // ⑤ 形态
  for (const l of lines) {
    if (/^#{1,6} /.test(l)) problems.push(`不写小节标题：${l.trim()}`)
  }
  if (/^\|/m.test(body)) problems.push('不用表格')
  if (body.includes('```')) problems.push('不嵌代码块')
  if (body.includes('**Full Changelog**')) problems.push('不再附 Full Changelog 行')

  // ① 钩子
  const hook = /^> (.+)$/.exec(lines[0] ?? '')
  if (!hook || hook[1].startsWith('[!')) problems.push('首行要是一句 `> 钩子`')
  else {
    if (!/[。！？]$/.test(hook[1])) problems.push('钩子要以句号 / 感叹号 / 问号收尾')
    const n = visibleLength(hook[1])
    if (n > MAX_HOOK) problems.push(`钩子 ${n} 字（上限 ${MAX_HOOK}）：${hook[1].slice(0, 30)}…`)
  }

  // ③ 折叠块
  const dOpen = body.indexOf(DETAILS_OPEN)
  const dClose = body.indexOf(DETAILS_CLOSE)
  if (dOpen < 0 || dClose < 0) problems.push('缺 `<details><summary>更多细节</summary>` 折叠块')
  else {
    if (dClose < dOpen) problems.push('</details> 出现在折叠块开始之前')
    const inner = body.slice(dOpen + DETAILS_OPEN.length, dClose)
    const dItems = inner.split('\n').filter((l) => l.startsWith('- '))
    if (dItems.length === 0) problems.push('「更多细节」里没有条目')
    for (const l of dItems) {
      const n = visibleLength(l.slice(2))
      if (n > MAX_ITEM) problems.push(`细节条目 ${n} 字（上限 ${MAX_ITEM}）：${l.slice(0, 40)}…`)
    }
    if (body.indexOf(DETAILS_OPEN, dOpen + 1) >= 0) problems.push('折叠块出现多次')
  }

  // ② 主条目（折叠块之前）
  const mainPart = dOpen >= 0 ? body.slice(0, dOpen) : body
  const items = mainPart.split('\n').filter((l) => l.startsWith('- '))
  if (items.length < MIN_ITEMS || items.length > MAX_ITEMS) {
    problems.push(`主条目 ${items.length} 条（要 ${MIN_ITEMS}~${MAX_ITEMS} 条）`)
  }
  for (const l of items) {
    const m = /^- \*\*(.+?)\*\* — (.+)$/.exec(l)
    if (!m) {
      problems.push(`条目要写成 \`- **短标签** — 说明\`：${l.slice(0, 40)}…`)
      continue
    }
    const pn = visibleLength(m[1])
    if (pn > MAX_PHRASE) problems.push(`短标签 ${pn} 字（上限 ${MAX_PHRASE}）：${m[1]}`)
    const inLen = visibleLength(l.slice(2))
    if (inLen > MAX_ITEM) problems.push(`条目 ${inLen} 字（上限 ${MAX_ITEM}）：${l.slice(0, 40)}…`)
  }

  // ④ 末尾 TIP
  const tipIdx = body.lastIndexOf('\n> [!TIP]\n')
  if (tipIdx < 0) problems.push('末尾缺 `> [!TIP]` 升级提示')
  else {
    const tl = body.slice(tipIdx + 1).split('\n')
    if (tl.length !== 2 || !/^> \*\*升级\*\*：.+$/.test(tl[1])) {
      problems.push('TIP 要写成两行：`> [!TIP]` + `> **升级**：…`')
    }
    if (dClose >= 0 && tipIdx < dClose) problems.push('TIP 应在折叠块之后')
  }

  // 引用行只该来自钩子（1 行）与 TIP（2 行）
  const quotes = lines.filter((l) => l.startsWith('>')).length
  if (quotes !== 3) problems.push(`引用行 ${quotes} 行（应为钩子 1 行 + TIP 2 行）`)

  // ⑥ 脱敏
  const hits = [...body.matchAll(PRIVATE)].map((m) => m[0])
  if (hits.length) problems.push(`出现私有信息：${[...new Set(hits)].join(', ')}`)

  return { name, problems, items: items.length, hook: hook ? hook[1] : '' }
}

const GOOD = [
  '> 一句话钩子。',
  '',
  '- **短标签** — 说明文字',
  '- **第二个** — 说明文字',
  '',
  DETAILS_OPEN,
  '',
  '- 细节一',
  '- 细节二',
  '',
  DETAILS_CLOSE,
  '',
  '> [!TIP]',
  '> **升级**：Hub 后台 →「主题」上传 `theme.tar.gz`，或点主题卡片的「从 GitHub 更新」。',
].join('\n') + '\n'

const DETAILS_BLOCK = DETAILS_OPEN + '\n\n- 细节一\n- 细节二\n\n' + DETAILS_CLOSE + '\n\n'
const TIP_BLOCK = '> [!TIP]\n> **升级**：Hub 后台 →「主题」上传 `theme.tar.gz`，或点主题卡片的「从 GitHub 更新」。\n'

/** 自测：16 条反向用例都要被抓出来（少一条都算校验器在空跑） */
export function selftest() {
  const cases = [
    ['完整样例', GOOD, false],
    ['缺钩子', GOOD.replace('> 一句话钩子。\n\n', ''), true],
    ['钩子无句号', GOOD.replace('一句话钩子。', '一句话钩子'), true],
    ['钩子过长', GOOD.replace('一句话钩子。', '长'.repeat(61) + '。'), true],
    ['只有一条主条目', GOOD.replace('- **第二个** — 说明文字\n', ''), true],
    ['条目用了冒号', GOOD.replace('- **短标签** — ', '- **短标签**：'), true],
    ['短标签过长', GOOD.replace('**短标签**', '**' + '长'.repeat(19) + '**'), true],
    ['条目过长', GOOD.replace('**短标签** — 说明文字', '**短标签** — ' + '长'.repeat(91)), true],
    ['缺折叠块', GOOD.replace(DETAILS_BLOCK, ''), true],
    ['缺 TIP', GOOD.replace(TIP_BLOCK, ''), true],
    ['TIP 在折叠块之前', GOOD.replace(DETAILS_BLOCK, '').replace(TIP_BLOCK, TIP_BLOCK + '\n' + DETAILS_BLOCK), true],
    ['用了 ### 小节', GOOD.replace('- **第二个**', '### 新增\n\n- **第二个**'), true],
    ['用了表格', GOOD.replace('- 细节一', '| a | b |\n| --- | --- |\n| 1 | 2 |'), true],
    ['嵌了代码块', GOOD.replace('- 细节一', '```\ncode\n```'), true],
    ['含 CRLF', GOOD.replace(/\n/g, '\r\n'), true],
    ['出现私有信息', GOOD.replace('说明文字', '本站说明'), true],
    ['附了 Full Changelog', GOOD + '\n**Full Changelog**: https://example.com\n', true],
    ['多一行引用', GOOD.replace('一句话钩子。', '一句话钩子。\n> 第二行'), true],
  ]
  let bad = 0
  for (const [name, text, wantFail] of cases) {
    const r = check(text, name)
    const fail = r.problems.length > 0
    if (fail !== wantFail) {
      bad++
      console.log(`✗ ${name}：预期 ${wantFail ? 'FAIL' : 'PASS'}，实际 ${fail ? 'FAIL' : 'PASS'}`)
    } else {
      console.log(`✓ ${name}：${fail ? 'FAIL' : 'PASS'}`)
    }
  }
  console.log(`\n${cases.length - bad} / ${cases.length} 用例符合预期`)
  return bad === 0
}

function fromRelease(ref) {
  // ref = owner/repo@tag
  const [repo, tag] = ref.split('@')
  if (!repo || !tag) throw new Error('--release 需要 owner/repo@tag')
  return execFileSync('gh', ['release', 'view', tag, '-R', repo, '--json', 'body', '-q', '.body'], {
    encoding: 'utf8',
    env: process.env,
  })
}

function main() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.error('用法：node tools/check_release_notes.mjs <file.md> [...] | --release owner/repo@tag | --selftest')
    process.exit(2)
  }
  if (args[0] === '--selftest') {
    process.exit(selftest() ? 0 : 1)
  }
  const targets = []
  if (args[0] === '--release') {
    for (const ref of args.slice(1)) targets.push([ref, fromRelease(ref)])
  } else {
    for (const f of args) targets.push([f, readFileSync(f, 'utf8')])
  }
  let fail = 0
  for (const [name, text] of targets) {
    const r = check(text, name)
    if (r.problems.length === 0) {
      console.log(`PASS  ${name}  （${r.items} 条主条目）`)
    } else {
      fail++
      console.log(`FAIL  ${name}  （${r.items} 条主条目）`)
      for (const p of r.problems) console.log(`      · ${p}`)
    }
  }
  console.log(`\n${targets.length - fail} PASS / ${fail} FAIL`)
  process.exit(fail ? 1 : 0)
}

if (process.argv[1]?.endsWith('check_release_notes.mjs')) {
  main()
}
