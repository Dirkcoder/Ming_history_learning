# data/ — 结构化内容（P2 样例）

> 当前只含 **太祖、神宗、思宗三朝** 的样例数据，用于验证 schema、文风、引用密度和交叉链接。  
> **没有生成 HTML**，也没有进入全量十六朝内容。

## 文件

| 文件 | 内容 | 当前数量 |
|---|---|---:|
| `meta.json` | 数据集元信息 | 1 |
| `schema.json` | JSON Schema（Draft 2020-12） | — |
| `emperors.json` | 皇帝 | 3 |
| `events.json` | 事件 | 3 |
| `people.json` | 人物 | 38 |
| `relations.json` | 人物/皇帝关系边 | 67 |
| `glossary.json` | 制度/名词 | 10 |
| `maps.json` | 地图元数据 | 3 |
| `sources.json` | 史料/图像来源 | 44 |

## 校验

```bash
python3 scripts/validate.py
python3 scripts/validate.py --strict
```

校验内容：

1. JSON Schema 结构与字段类型。
2. 所有 id 唯一。
3. 所有交叉引用存在：皇帝 ↔ 事件 ↔ 人物 ↔ 名词 ↔ 地图 ↔ 史料。
4. 关系边端点存在，人物 relationIds 与关系边一致。
5. 生卒年、在位年、事件起止时间不倒置。
6. P2 最少数量与事件时间顺序。
7. 中文字符数统计。

当前结果：**0 errors / 0 warnings**。

## ID 规则

- 小写 ASCII + 连字符：`hongwu`、`hu-weiyong-an`、`zhang-juzheng`。
- 皇帝：`hongwu`、`wanli`、`chongzhen`。
- 事件：`hu-weiyong-an`、`zhang-juzheng-gaige`、`jiashen-zhibian`。
- 人物：`hu-weiyong`、`liu-ji`、`li-shanchang`、`xu-da`、`empress-ma`、`zhang-juzheng`、`feng-bao`、`wei-zhongxian`、`wu-sangui` 等，共 38 位。
- 关系：`rel-{from}-{to}`。
- 史料：`mingshi-{卷号}`、`commons-{类型}-{名称}`。

## 人物字段（新增）

每个人物必填：

```json
{
  "whyIncluded": ["ability", "event", "influence", "relation"],
  "importance": 5,
  "emperorRelations": [
    {
      "emperorId": "hongwu",
      "type": "君臣",
      "summary": "朱元璋倚徐达为北伐主帅……",
      "sourceIds": ["mingshi-125"]
    }
  ]
}
```

- `whyIncluded`：为什么收录这个人，取值 `ability`（能力）、`event`（事件）、`influence`（影响）、`relation`（与皇帝关系）、`representative`（代表性）。
- `importance`：1–5，用于人物列表排序和“重点人物”标记。
- `emperorRelations`：至少一条，直接写清“他和皇帝是什么关系”，进入人物页首屏。
- `relations.json` 仍保存完整关系网；`emperorRelations` 是人物页的关系摘要，不替代关系边。

## 日期规则

- `YYYY`：只精确到年。
- `YYYY-MM`：精确到月。
- `YYYY-MM-DD`：精确到日。
- 农历日期不强行换算；无法确定时用 `precision: "unknown"` 或在 `note` 说明。
- `display` 存展示用年号纪年 + 公元，`start` 存排序用 ISO 近似值。
- 事件 `precision: "range"` 用于跨年过程（如张居正改革）。

## 写作规则

- 正文简体；直接引文保留底本繁体，必要时括注。
- 先事实后解释；争议放 `disputes`，不把推测写成定论。
- 每个事件、人物至少 1 条 `sourceIds`；关键引文放 `quote`。
- 史料引用只写短引，不整段复制。
- 人物关系必须有 `type`、`note`、`sourceIds`；不确定标 `disputed`。
- 每个人物必须有 `emperorRelations`（与皇帝关系摘要）、`whyIncluded`（入选理由）、`importance`（1–5）。
- 皇帝/事件/人物之间用 id 互链，不复制正文。

## 加内容时

1. 在对应 JSON 数组追加对象。
2. 先加 `sources.json`，再引用 `sourceIds`。
3. 人物先建 `people.json`，再在 `relations.json` 建边，并把 relation id 写回人物 `relationIds`。
4. 事件涉及的人物写进 `people`，皇帝写进 `emperorIds`。
5. 运行 `python3 scripts/validate.py`，0 errors 才继续。
6. 更新 `PROGRESS.md`。

## 当前样例的边界

- 不是全量十六朝；只验证 3 朝。
- 不是最终排版；没有 CSS/JS/HTML。
- 文字是“压缩样章”，不是最终篇幅；全量会按 `PLAN.md` 的每朝预算扩写。
- 图片只登记元数据与路径，未做 base64 内联。
