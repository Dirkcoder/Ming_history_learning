# Agent.md — 明史·十六帝 项目维护指南

> 面向后续接手的 agent、开发者或未来的自己。  
> 先读本文件，再读 `PLAN.md` 与 `PROGRESS.md`。  
> 最后更新：2026-11-24

---

## 1. 项目一句话

做一个**单文件、完全离线、可直接双击打开**的明代十六帝历史学习网页，用皇帝、事件、人物、关系网、年表、地图、名词和史料出处，构成一套可精读、可探索、可核查的知识系统。

工作名：**明史·十六帝**。最终文件名可再定。

---

## 2. 先读什么

按顺序：

1. `Agent.md`（本文件）：怎么维护、什么不能做。
2. `PLAN.md`：需求、范围、页面规格、数据模型、验收标准。
3. `PROGRESS.md`：现在做到哪、缺什么、下一步。
4. `Historical_Materials/README.md`、`SOURCES.md`、`QA.md`：资料范围、来源、许可、缺口、校验记录。
5. `data/README.md`、`data/schema.json`：数据规则与字段。

如果文档之间冲突：

- 需求以 `PLAN.md` 的「决策记录」为准。
- 当前状态以 `PROGRESS.md` 为准。
- 维护规则以本文件为准。
- 三者冲突时，先停下来问用户，不要自行猜测后大改。

---

## 3. 当前阶段与硬约束

### 3.1 当前阶段

**首页视觉样张已生成：`dist/home-sample.html`（Paper & Ink / 明史版，单文件）。完整单文件页面尚未开始，等待用户看样张并明确批准。**

### 3.2 硬约束

- **完整页面仍按 `PLAN.md` 第 10.5 节一次做完。** 当前只交付首页样张，不把 `dist/home-sample.html` 当最终版；样张确认后才写 `scripts/build.py`。
- 当前允许做：史料下载、目录整理、来源核验、图片/地图调研、schema/样例数据、内容写作、校验、计划/进展文档、首页样张迭代。
- P3 已获用户批准。B1 至 B6 的数据准备已完成。不要用 `--all` 重复合并。字段见 `data/schema.json`，人物 id 见 `data/p3/ID_MAP.md`。
- 不做南明完整专题；只做明朝十六帝（1368–1644）。
- 禁止小说、影视、网文、AI 生成的“历史内容”作为事实依据。
- 禁止 AI 生成历史人物肖像；无可靠画像就用“暂无存世画像”卡。
- 最终 HTML 必须离线、单文件、无外部请求。
- 不下载受版权保护的现代学术图书全文；只记录书目、页码和链接。
- 不把维基文库/百科当唯一依据；关键史实至少交叉核对两个来源。

---

## 4. 目录与职责

```text
MING/
├── Agent.md                 # 本文件：维护规则
├── PLAN.md                  # 需求基线、页面/数据/验收标准
├── PROGRESS.md              # 实际进展、缺口、下一步
├── Historical_Materials/    # 史料与图像资料库
│   ├── README.md            # 资料库说明、范围、使用方式
│   ├── SOURCES.md           # 分级来源清单、书目、链接
│   ├── manifest.json        # 下载清单、字符数、SHA256
│   ├── 01_primary/          # 正史/政书/实录
│   │   ├── mingshi/
│   │   ├── mingtongjian/
│   │   ├── guoque/
│   │   ├── daminglv/
│   │   ├── huangmingzuxun/
│   │   └── mingshilu/
│   ├── 02_secondary/        # 现代研究书目/开放论文（不存版权全文）
│   ├── 03_images/           # 帝王像、古画、文物
│   └── 04_maps/             # 历史地图
├── data/                    # 结构化内容（P3 全量）
│   ├── schema.json          # JSON Schema
│   ├── emperors.json        # 16 帝
│   ├── events.json          # 128 事件
│   ├── people.json          # 180 人物
│   ├── relations.json       # 342 关系
│   ├── glossary.json        # 30 名词
│   ├── maps.json            # 9 幅地图
│   ├── paintings.json       # 3 幅古画
│   ├── passages.json        # 345 条原文摘录
│   ├── sources.json         # 125 条来源
│   └── README.md            # 数据维护说明
├── assets/                  # CSS/JS/原始图片（完整版开始）
├── scripts/
│   ├── research/            # 史料下载/清洗脚本
│   ├── build.py             # 生成完整单 HTML（待做）
│   ├── build_home_sample.py # 生成首页样张（已做）
│   ├── check_p3.py          # 分朝 staging 校验
│   ├── merge_p3.py          # 分朝 JSON 合并
│   └── validate.py          # 主数据校验（已实现）
└── dist/                    # 首页样张；完整单 HTML 待做
```

### 职责边界

- `PLAN.md`：只写“要什么、为什么、验收标准”。不要塞流水账进度。
- `PROGRESS.md`：只写“做到哪、产出了什么、缺什么、下一步”。每次实质进展后更新。
- `Agent.md`：只写“怎么维护、规则、命令、交接”。规则变化时更新。
- `Historical_Materials/`：资料原文与来源元数据；不要在这里写网页代码。
- `data/`：最终要嵌入 HTML 的结构化内容；id 与引用必须稳定。
- `assets/`：开发期原始资源；最终由构建脚本内联。

---

## 5. 依赖与环境

### 5.1 当前依赖

- Python 3.12。
- `jsonschema`（仅开发期数据校验；当前 4.10.3）。
- `curl`（可选，用于抽查网络资源）。
- 网络：仅在**资料调研阶段**使用；最终 HTML 运行时不联网。
- 不需要 npm、Node、CDN、数据库。

### 5.2 未来构建依赖

- Python 3 标准库：`json`、`pathlib`、`base64`、`hashlib`、`html`、`re`、`argparse`。
- 构建脚本尽量只用标准库；`validate.py` 允许依赖 `jsonschema`。
- 图片压缩如需要，优先用系统已有工具（ImageMagick/Pillow）；若引入 Pillow，需在 `PLAN.md` 依赖中注明，并确保构建环境可复现。
- 前端：原生 HTML/CSS/JS，无框架、无第三方图库。

### 5.3 不引入

- 不引入外部字体 CDN、图标库、地图 SDK、评论系统、分析脚本。
- 不引入需要联网的搜索服务；搜索在本地内存完成。
- 不引入会把内容上传到云端的工具。

---

## 6. 常用命令

### 6.1 下载正史（可断点续传）

```bash
python3 scripts/research/fetch_wikisource.py
python3 scripts/research/fetch_wikisource.py --source mingshi
python3 scripts/research/fetch_wikisource.py --source mingtongjian
python3 scripts/research/fetch_wikisource.py --source guoque
python3 scripts/research/fetch_wikisource.py --source daminglv
python3 scripts/research/fetch_wikisource.py --source huangmingzuxun
```

说明：

- 脚本会限速、重试、跳过已存在文件。
- 每部书输出 `index.wiki`、`index.txt`、逐卷 `.wiki/.txt`、`ALL.txt`、`source.json`。
- 总清单写入 `Historical_Materials/manifest.json`。
- 下载的是维基文库转录文本；关键引文仍需与点校本/影印本核对。

### 6.2 重新清洗文本（不重新下载）

```bash
python3 scripts/research/reclean_corpus.py
```

用于改进清洗规则后重建 `.txt`、`ALL.txt` 与字符数/校验值。

### 6.3 下载帝王像

```bash
python3 scripts/research/fetch_portraits.py
```

输出 `Historical_Materials/03_images/portraits/` 与 `portraits.json`；`review` 项必须标注。

### 6.4 下载历史地图

```bash
python3 scripts/research/fetch_maps.py
```

输出 `Historical_Materials/04_maps/` 与 `maps.json`；CC BY-SA 图片必须署名。

### 6.5 下载《明实录》目录

```bash
python3 scripts/research/fetch_mingshilu_index.py
```

只取 16 个目录页，不下载 2909 卷全文。

### 6.6 查看下载进度

```bash
tail -f /tmp/ming-fetch.log
```

### 6.7 检查文件规模

```bash
du -sh Historical_Materials/*
find Historical_Materials/01_primary -name '*.txt' | wc -l
```

### 6.8 校验与未来构建

```bash
python3 scripts/validate.py
python3 scripts/validate.py --strict
```

当前样例通过：0 errors / 0 warnings。

构建脚本尚未实现；不要假设 `scripts/build.py` 可用。

---

## 7. 内容标准（最重要）

### 7.1 来源分级

- **A 官修正史/档案/政书**：《明史》《明实录》《明会典》《大明律》《皇明祖训》。
- **B 严谨私修史书**：《明通鉴》《国榷》。
- **C 现代学术**：孟森、吴晗、黄仁宇、樊树志、剑桥中国明代史等。
- **D 博物馆/考古/古地图**：故宫、台北故宫、国博、考古报告。
- **E 明清笔记/野史**：仅补充，必须对照并标注。
- **X 小说/影视/网文/AI 生成**：禁用。

### 7.2 写作要求

- 现代汉语简体；直接引文保留底本文字，必要时括注。
- 先事实、后解释；少用“千古一帝”“昏君”等标签。
- 区分：当时人的评价、后世史家评价、现代研究解释。
- 不把复杂历史归因于单一性格；注意制度、财政、军事、气候、全球贸易。
- 数字注明来源与估计性质；不把史料夸大数字当精确值。
- 日期：年号 + 公元；月日不确定就标注“月份不详”，不伪造精度。
- 引文必须逐字核对；无法核对就不直接引用。
- 争议写“异说”，说明不同说法与证据强弱，不强行裁决。

### 7.3 引用格式

- `《明史》卷一百七十·列传第五十八·于谦`
- `《明太祖实录》卷一二九，洪武十三年正月甲午`
- `孟森：《明史讲义》，中华书局，2009年，第X页。`
- 博物馆藏品：馆名、藏品号、来源链接、许可。

每个事件页、人物页至少 1 条出处；重要事件建议 2–4 条。

### 7.4 图片规则

- 只用公版或明确 CC 许可；逐张记录 `sourceUrl`、`license`、`credit`。
- 不用影视剧照、游戏立绘、AI 人像、来源不明的百科配图。
- 帝王像优先明代宫廷画像；注明“明代宫廷画像/后世摹本”。
- 无可靠画像的人物用“暂无存世画像”卡。
- 单张 ≤ 1.2MB；总图片 ≤ 24MB；最终文件 ≤ 35MB。

---

## 8. 数据与工程规则

### 8.1 数据

- id 用小写 ASCII + 连字符，如 `hongwu`、`tumu-bian`、`yu-qian`。
- 所有交叉引用必须可解析；构建时校验，缺失即失败。
- 日期用 ISO 或 `YYYY-MM`，配 `precision` 与 `display`。
- 人物关系必须有类型、说明、出处；不确定标 `disputed`。
- 文本按纯文本处理，渲染时转义，避免 HTML 注入。
- 同一人物只建一个详情页，跨皇帝页复用。

### 8.2 前端

- 原生 HTML/CSS/JS；无框架、无 CDN。
- Hash 路由；刷新/前进/后退/深链接可用。
- 所有交互可键盘操作；关系图/地图有文字替代。
- 支持 `prefers-reduced-motion`。
- 移动端 390px 无横向溢出。
- 不自动播放轮播。
- 图片 `loading="lazy"`、`decoding="async"`；首屏图预加载。

### 8.3 构建

- 最终输出一个 HTML；CSS/JS/图片/数据全部内联。
- 不出现资源型外部 URL；来源说明中的文本链接可以保留，但不能自动加载。
- 构建可重复；输出带版本、生成时间、统计。
- 构建后必须做离线验收（断网/开发者工具 Network 为空）。

---

## 9. 文档维护协议

### 9.1 每次实质进展后

更新 `PROGRESS.md`：

1. 顶部「最后更新」日期。
2. 「当前状态」表。
3. 「已完成」「进行中」「下一步」。
4. 指标数字（皇帝/事件/人物/字数/图片/体积）。
5. 新增缺口或风险。
6. 变更日志追加一行。

### 9.2 需求变化时

更新 `PLAN.md`：

1. 在「决策记录」追加日期、决定、理由。
2. 修改对应章节（范围/配额/页面/数据/验收）。
3. 如果影响已有产出，在 `PROGRESS.md` 标注返工范围。
4. 不要删除历史决策；用“取代/修订”说明。

### 9.3 规则变化时

更新本文件 `Agent.md`，并在 `PROGRESS.md` 变更日志中记一笔。

### 9.4 不要做

- 不要在 `PLAN.md` 里堆每日流水账。
- 不要在 `PROGRESS.md` 里复制整份需求。
- 不要在没有记录的情况下改数据 id、路由、引文格式。
- 不要为了“好看”删掉出处或异说。
- 不要用未核实图片凑数。

---

## 10. 质量门禁

### P1 资料库门禁

- [ ] 五部正史文本下载完成，`manifest.json` 有卷数/字符数/SHA256。
- [ ] 缺失页有清单，不假装完整。
- [ ] `README.md` 说明来源、许可、版本、使用方法、缺口。
- [ ] 抽查 5–10 卷，确认文本可读、无明显乱码/截断。
- [ ] 图片/地图有来源与许可清单，未核实的不用。

### P2 内容样例门禁

- [x] JSON schema 能校验皇帝/事件/人物/关系/史料。
- [x] 3 个皇帝样例 + 38 位人物/67 条关系通过交叉引用校验。
- [x] 每个样例有出处、有异说处理、有时间线排序。
- [x] 体积/性能估算完成（发现图片 base64 超 30MB，需压缩）。
- [ ] 用户确认文风、版式、引用密度。

### P4 前端门禁

- [ ] 单文件、断网可用、0 外部请求。
- [ ] 路由、轮播、关系图、年表、搜索、地图可用。
- [ ] 移动端/键盘/减少动效通过。
- [ ] 无控制台错误。
- [ ] 体积 ≤ 35MB，首屏 < 2.5s。

---

## 11. 当前已知问题

1. 《国榷》维基文库严重不全：目录 108 条，仅 13 卷有全文，缺 95 卷；不可当全文使用。
2. 《明实录》2909 卷、1600 万字，本阶段只下载 16 个目录页；重点卷待按事件清单取。
3. 维基文库是转录文本，不是点校本；关键引文需复核。
4. 图片许可需逐张核验，不能默认 Wikimedia 全部公版。
5. 现代历史地图多受版权保护；优先古地图 + 自制标注。
6. 日期精度、繁简转换、人物称谓、评价尺度等写作细节待用户确认（见 `PLAN.md` 第 16 节）。
7. HTML 尚未开始；不要提前写页面导致需求未定就返工。
8. 帝王像 jianwen/jingtai/chongzhen 标记 review，身份/来源/分辨率需在页面明确标注。
9. P2 估算全量 26–31 万字；目标已调整为 28–32 万字、180–220 位人物。
10. 当前图片 raw 22.1MB，base64 后约 29.4MB，最终 HTML 会超 30MB；P4 构建前必须压缩到 raw ≤18MB。

---

## 12. 交接清单

接手时按顺序确认：

- [ ] 读 `Agent.md`、`PLAN.md`、`PROGRESS.md`。
- [ ] 看 `Historical_Materials/manifest.json` 与 `README.md`。
- [ ] 确认当前阶段；**P4 前不要写最终 HTML**。
- [ ] 确认用户是否已批准进入下一阶段。
- [ ] 检查未完成下载/未核实图片/未解决开放问题。
- [ ] 更新 `PROGRESS.md` 的接手记录（可选）。
- [ ] 只做当前阶段允许的事；跨阶段先问。

---

## 13. 定义完成（Definition of Done）

### 整个项目完成

- 16 位皇帝、≥110 个事件、≥130 位人物、≥22 万字。
- 每个事件/人物有出处；争议有异说。
- 首页轮播、皇帝页、事件页、人物页、年表、关系网、地图、名词、搜索、史料页全部可用。
- 单文件、离线、无外部请求、≤35MB。
- 桌面/移动/键盘/减少动效通过。
- `PLAN.md`、`PROGRESS.md`、`Agent.md`、`Historical_Materials/README.md` 与实际一致。
- 用户验收通过。

### 当前阶段（P2）完成

- 3 朝样例数据通过 schema/交叉引用校验。
- 样例通过 schema 与交叉引用校验后，字数和人物目标写入 `PLAN.md`。
- 用户确认后进入 P3 全量内容；确认前不写 HTML。

---

## 14. 快速自检命令

```bash
# 目录与体积
ls -la
du -sh Historical_Materials/* 2>/dev/null

# 正史文件数量
find Historical_Materials/01_primary -name '*.txt' | wc -l

# manifest 概况
python3 - <<'PY'
import json
from pathlib import Path
p=Path('Historical_Materials/manifest.json')
if p.exists():
    d=json.loads(p.read_text())
    for s in d.get('sources',[]):
        print(s['key'], s.get('volumes'), s.get('chars'), 'missing=', s.get('missing'))
else:
    print('manifest 尚未生成')
PY

# 最终 HTML 外部请求粗查（构建后）
# grep -oE 'https?://[^"'"'"' ]+' dist/*.html | head
```

> 最后一个 grep 只能粗查文本链接；真正验收要在浏览器 Network 面板确认 0 请求。

---

## 15. 给未来 agent 的一句话

**先把史料和出处做扎实，再谈页面好不好看；宁可少一个动效，不要多一条无出处的“历史”。**
