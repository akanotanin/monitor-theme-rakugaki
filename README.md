<h1 align="center">rakugaki</h1>

<p align="center"><strong>把极简探针，画成一张张歪着头的手绘纸卡。</strong></p>

<p align="center">极简探针（<a href="https://github.com/monitor-probe/monitor">Monitor</a>）第三方主题 · 纯静态前端 · 只读 hub 公开接口 · 离线可用</p>

<p align="center">
  <a href="https://github.com/akanotanin/monitor-theme-rakugaki/actions/workflows/ci.yml"><img src="https://github.com/akanotanin/monitor-theme-rakugaki/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="https://github.com/akanotanin/monitor-theme-rakugaki/releases/latest"><img src="https://img.shields.io/github/v/release/akanotanin/monitor-theme-rakugaki?label=release" alt="Release"></a>
  <img src="https://img.shields.io/badge/license-MIT-3b82f6" alt="MIT">
</p>

<p align="center">
  <a href="preview.png"><img src="preview.png?v=6" width="880" alt="rakugaki · 手绘纸感的极简探针主题"></a>
</p>

源码基于上游默认主题 `monitor-theme-default` v1.1.0 改造，国旗、图标与字体都随包自带。

## 预览

<p align="center"><sub>实拍演示界面（匿名节点名），点击图片可查看大图</sub></p>

### 节点地球

<p align="center">
  <a href="preview-globe.png"><img src="preview-globe.png?v=7" width="880" alt="节点地球"></a>
</p>

列表页顶部那颗地球（默认开着）：海岸线与针都自带、不连任何外部服务。

- 可拖拽旋转，没人碰时自转；取消筛选时回到初始机位；
- 点一枚针、或点地区列表里的一行，＝打开那台的整页详情；
- 右侧「全部＋各洲」洲标签可叠加洲筛选（再点一次取消），与地区行、列表和地球上的针联动；
- 悬停／聚焦地区行或针，对应的针与标签点亮，其余压暗，侧栏顶写着当前朝向的「正面／背面」台数；
- 整队 ≥30 台、或同一地区 ≥5 台时，同城多台聚成带台数的针；
- 动作遵系统的「减弱动态效果」；窄屏与桌面同一档，拖动只接管横向。

### 六种卡片形态

默认是「延迟」：

| 简约形态 | 经典形态 |
|:---:|:---:|
| <a href="preview-plain.png"><img src="preview-plain.png?v=6" width="420" alt="简约形态"></a> | <a href="preview-classic.png"><img src="preview-classic.png?v=7" width="420" alt="经典形态"></a> |

| 延迟形态（默认） | 详细形态 |
|:---:|:---:|
| <a href="preview-latency.png"><img src="preview-latency.png?v=8" width="420" alt="延迟形态"></a> | <a href="preview-detailed.png"><img src="preview-detailed.png?v=7" width="420" alt="详细形态"></a> |

| 宽卡形态 | 紧凑形态 |
|:---:|:---:|
| <a href="preview-wide.png"><img src="preview-wide.png?v=3" width="420" alt="宽卡形态"></a> | <a href="preview-compact.png"><img src="preview-compact.png?v=6" width="420" alt="紧凑形态"></a> |

### 延迟图

整页详情里那张延迟图：

- **滚轮**或量程栏右端的 **− / +**：收放纵向范围（光标在图上时页面不跟着滚；手机上用按钮）；
- **左键上下拖**：平移；
- **双击或「重置」**：回自动量程。
- 整页详情里 **← / →** 可切到列表中的上一台／下一台。

只在这一张上生效，列表里紧凑展开的小图不抢滚轮；时间量程按 hub 的保留天数给。

## 主题设置

后台「主题」页的「主题设置」，改完对访客立即生效（值存在 hub 的站点配置里，访客端不留副本）。
地球、明暗、卡片形态三处，访客能在顶栏自己覆盖：列表页顶栏那枚墨线圆盘图标＝六档形态菜单，
选完立刻生效、只记在他自己的浏览器里，选回与站长相同的那档＝重新跟着站长的设置走。
站点图标自 hub 1.4.0 起由面板「设置 → 站点图标」管（换主题也保留），主题自带的那份只在没设时兜底。

| 设置项 | 默认 | 说明 |
| --- | --- | --- |
| 节点地球 | 开 | 列表页顶部那颗会自转的地球；关掉＝整块不渲染，顶栏那枚开关也一起收起。 |
| 列表页顶部 | 两个都显示·概览卡片价值版 | 分组标签行与概览卡片行的六种组合：都不显示／只分组标签／只概览卡片（原版或价值版）／两个都显示（原版或价值版）。价值版把前两张换成「月度预算」与「剩余价值」（按汇率折人民币，拉不到用内置兜底表，故标 ≈；买断与没填价的不计）。 |
| 卡片形态 | 延迟 | 访客默认看到的档：**经典**（2×2 四格）／**简约**（实时速率 + 累计总量）／**延迟**（简约同款 + 三网延迟，默认）／**详细**（再加在线时长、价格与到期）／**宽卡**（一行三张）／**紧凑**（一行一台表格，点一行就地展开延迟图）。 |
| 备注显示位置 | 卡片与详情页都显示 | 四选一：都显示／只卡片／只详情／都不显示。**注意卡面这一侧只有「详细」（标题行右端）、「宽卡」（底注）与「紧凑」的就地展开区会摊备注；「经典」「简约」「延迟」（默认档）三档的卡面不摊**，那三档只在整页详情里看。备注在 hub 后台的节点里填，有公开（访客可见，hub ≥ 1.3.2）与私有（仅登录管理员）两处；半角 `,` 与全角 `，` 分隔、各成小卡片，私有那条按换行也能拆，显示时带锁 + 描边、私有在前。 |
| 显示的延迟线路 | 空（自动） | 「三网延迟」（延迟、详细两档）显示哪几条线路：一行一个 ping 任务名（最多三条），留空按后台顺序取前三条；对不上的名字跳过。每 60 秒刷新。 |
| 主题模式 | 随系统设置 | 四选一：随系统／随北京时间自动（19:00–07:00 暗色，固定 UTC+8）／亮色／暗色。 |

## 安装

1. 首次安装：从 [Releases](https://github.com/akanotanin/monitor-theme-rakugaki/releases) 下载 `theme.tar.gz`，在探针后台「主题」页上传。
2. 之后：在主题卡片上点「从 GitHub 更新」。

## 许可

MIT。上游 `monitor-theme-default` 的版权与许可照留，见 [LICENSE](LICENSE)；随包的七款字体（12 个 woff2 子集）以 SIL Open Font License 1.1 授权，见 [FONTS.md](FONTS.md)。
