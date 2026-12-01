# ImportMedic 中文使用手册

[English](README.md) · [العربية](README.ar.md) · **简体中文**

**在浏览器本地完成 Salla、Zid、Shopify、WooCommerce 与 QuickBooks Online 导入前两级体检——上传前精准定位风险行，100% 本地运行（`connect-src 'none'`，零文件上传，MIT 开源）。**

[打开 GitHub Pages 线上工作台](https://otiapois.github.io/import-medic/) · [完整高级工作台 (`?mode=advanced`)](https://otiapois.github.io/import-medic/?mode=advanced) · [SmartBio 国内镜像](https://www.smartbiocreator.top/tools/import-medic/)

> **`v4.6.0` 加固版更新**。首页新增多币种标记冲突、发票合计、税率、商品描述危险标记、商品链接标识及 SEO 长度体检，并自动清除不可见控制字符、统一明确金额格式；同时完整合入 12 项深度代码审计安全与数据完整性修复（`IM-R1-01`–`IM-R1-12`：首页 CSV 公式注入防护、原字节零改动 `.xlsx` 备份导出、保留 CSV 结构性引号阻断、SKU/条码自定义格式掩码保留、3 万行本地可取消 Web Worker 离线分析），经 `1,533` 项单元测试、`116,360` 次固定种子 Fuzz 与 `400` 项真机 Edge E2E 验证。中文、英文和阿语核对表均保留原始行号。

### 5 秒按导入痛点直达

| 你当前的导入报错 / 急活 | 一键本地打开 | 两级分流与安全留痕 |
| --- | --- | --- |
| **Salla / Zid / Shopify 导入报错、阿语乱码，或上传前要分流风险行** | [Salla / Zid 预检](https://otiapois.github.io/import-medic/salla-zid-csv-import-fix/) · [阿语页](https://otiapois.github.io/import-medic/ar/salla-zid-csv-import-fix/) · [UTF-8 BOM 乱码诊断](https://otiapois.github.io/import-medic/csv-utf8-bom-converter/) | **一级（可无损修复）**：字节级识别 `Windows-1256` / `UTF-16LE` / 缺 BOM、行内确认清理币种价格（Undo/Redo）、公式防护、可选 `< 5 MB` 安全分批与回滚表。**二级（拦停回源，绝不盲猜）**：字面 `????`、已丢前导零（`00881 → 881`）、`10-Oct` 日期与重复 SKU。 |
| **1688 / 中文供应商表映射到 Salla / Zid / Shopify** | [供应商列映射](https://otiapois.github.io/import-medic/supplier-csv-to-salla-zid/) · [阿语页](https://otiapois.github.io/import-medic/ar/supplier-csv-to-salla-zid/) · [四平台 CSV 起步模板](https://otiapois.github.io/import-medic/shopify-salla-csv-templates/) | 识别中/阿/英表头，离线手工汇率与毛利公式，本地保存列映射预设，或直接下载 4 平台 0 报错 UTF-8 BOM 起步模板。 |
| **QuickBooks Online 拒收 `($125.50)`、`03/04/2026` 或混币种** | [QBO 银行预检](https://otiapois.github.io/import-medic/import-csv-to-qbo/) · [Shopify / Woo 修复](https://otiapois.github.io/import-medic/shopify-woocommerce-csv-repair/) · [CSV 查看校验](https://otiapois.github.io/import-medic/csv-viewer-and-validator/) | 括号负数转 `-125.50`，歧义日期/混币种按物理行号熔断，精确到分核对余额链，自动切分 `≤ 1,000` 行 / `≤ 350 KB`。 |
| **对比两张表（`00123 ≠ 123`）、合并 2–10 张表或批量审商品图 Alt 文本** | [双表 Diff](https://otiapois.github.io/import-medic/compare-excel-csv-files/) · [批量图片 Alt / SEO 审计](https://otiapois.github.io/import-medic/shopify-bulk-image-alt-text-csv/) · [多表合并](https://otiapois.github.io/import-medic/merge-excel-csv-files/) | 文本键严格比对与合并、整数分价差、中/英/阿图片 Alt 建议（125/160 字符阈值）、逐字节回滚 CSV 与 SHA-256 指纹清单。 |

在工作台**页眉**（或页脚）随时切换 **English**、**العربية**（RTL）和 **简体中文**，当前任务与已载入文件完整保留。每个模块内置零文件合成示例（**Try Live Demo**），绝不请求店铺或财务后台 API。

<details>
<summary>展开完整工作台与离线 CLI 能力清单（26+ 浏览器与命令行模式）</summary>

覆盖 UTF-8 / 乱码编码诊断与 BOM 无损转换（[编码规则](docs/subsystems/csv-engine.md#utf-8-inspection-and-transcoding)）、Shopify/Salla/Zid/WooCommerce 本地预检起步模板（[模板规则](docs/subsystems/platform-rules.md#store-csv-starters)）、离线 POSIX/PowerShell CLI 配方生成器（[离线命令用法](docs/subsystems/cli-automation.md#offline-cli-recipe-builder)）、Shopify / Shopify Markets / WooCommerce / 传统 BigCommerce / Amazon Seller Central 安全改价与逐字节回滚（含阶梯成本档、套装 BOM、毛利 What-If）、导入前独立核验、GS1 Mod-10 条码与 SKU 体检、促销一键还原包、B2B 批发价目表、供应商涨价监控、跨平台目录迁移、单仓同步/多仓调拨/多渠道拣货单/补货采购单、到岸成本分摊，以及财务自动分类/回款对账/RMA 退货/VAT 发票序列审计（[诊断摘要约定](docs/subsystems/commercial-and-seo.md#before-and-after-diagnostic-summary)）。

</details>

---

## 目录

- [本地启动](#本地启动)
- [多平台安全改价与逐字节回滚（Build Update）](#多平台安全改价与逐字节回滚build-update)
- [导入前独立核验（Verify Before Import）](#导入前独立核验verify-before-import)
- [Salla / Zid 商品目录预检](#salla--zid-商品目录预检)
- [供应商表列映射与换汇定价](#供应商表列映射与换汇定价)
- [按 SKU 合并 Excel 与 CSV 文件](#按-sku-合并-excel-与-csv-文件)
- [比较两份 Excel 或 CSV 文件](#比较两份-excel-或-csv-文件)
- [检查图片替代文本与商品 SEO](#检查图片替代文本与商品-seo)
- [商品目录去重与 GS1 条码体检（Catalog & Barcode Hygiene）](#商品目录去重与-gs1-条码体检catalog--barcode-hygiene)
- [Amazon Seller Central 价格走廊更新](#amazon-seller-central-价格走廊更新)
- [促销活动包与一键还原（Sale Campaign Pack）](#促销活动包与一键还原sale-campaign-pack)
- [B2B 批发价目表与买家保密报价单（Wholesale Line-Sheet）](#b2b-批发价目表与买家保密报价单wholesale-line-sheet)
- [库存同步、多仓调拨与补货采购单（Inventory Sync / Stock Transfer / PO Pack）](#库存同步多仓调拨与补货采购单inventory-sync--stock-transfer--po-pack)
- [多渠道仓库拣货单](#多渠道仓库拣货单)
- [集装箱到岸成本分摊（Landed Cost Calculator）](#集装箱到岸成本分摊landed-cost-calculator)
- [套装 BOM 成本汇总、供应商涨价监控与跨平台迁移](#套装-bom-成本汇总供应商涨价监控与跨平台迁移)
- [财务表格修复、自动分类、回款对账与退货 RMA 核对（Accounting Workbench）](#财务表格修复自动分类回款对账与退货-rma-核对accounting-workbench)
- [QuickBooks Online 银行流水 CSV 预检](#quickbooks-online-银行流水-csv-预检)
- [VAT/GST 税率与发票编号审计](#vatgst-税率与发票编号审计)
- [配方与工作区配置复用](#配方与工作区配置复用)
- [本地命令行工具（CLI）](#本地命令行工具cli)
- [构建、测试与公开导出校验](#构建测试与公开导出校验)

---

## 在首页选择 Excel 工作表

拖入 XLSX 或 Excel 97–2003 格式的 XLS。ImportMedic 在本机检查各表，优先推荐有数据且能识别商品列名的可见工作表。可在审核或下载前切换表，结果和导出随当前工作表更新。`00123` 等文本编号保留前导零。加密、损坏或属于其他旧格式的文件会显示原因，并暂停生成店铺导入文件。 [工作簿处理规则](docs/subsystems/shopify-price-diff.md#xlsx-input)

## 本地启动

环境要求：**Node.js 24** 及自带 npm。请先执行 `node --version` 和 `npm --version` 确认使用的是 Node 24 配套的 npm：

```sh
npm ci --ignore-scripts --cache .vite/npm-cache
npm run build
npm run preview -- --port 4173 --strictPort
```

启动后在本地浏览器打开：
- 财务与退货对账主页：`http://127.0.0.1:4173/`
- 电商改价与库存工作台：`http://127.0.0.1:4173/shopify-price-update-diff`

每个模块都内置一键**合成示例（Synthetic Demo）**，无需上传真实店铺数据即可完整体验。键盘按 `?` 可查看快捷键，按 `/` 可快速聚焦搜索栏，按 `Esc` 可退出弹窗或撤销行内编辑。

---

## 多平台安全改价与逐字节回滚（Build Update）

1. **选择平台并上传文件**：支持 **Shopify**（含 **Shopify Markets** 国际市场价格列）、**WooCommerce**、传统 **BigCommerce** 与 **Amazon Seller Central**。上传最新商品导出 CSV，再添加 1–3 份供应商 CSV 或 Excel（`.xlsx`）报价表（多工作表 Excel 可为每份供应商单独选择可见工作表）。Excel 中的前导零 SKU（如 `00123`）请保存为文本单元格，科学计数法或缺失缓存值的公式单元格会被直接标出拦截。
2. **定价规则与汇率**：可直接采用供应商建议零售价，或基于批发成本使用倍率、加价百分比、目标毛利率及 **2–6 阶梯成本档（Tiered cost brackets）** 计算；支持手工确认跨币种汇率、自动计算划掉原价（Compare-at price，严格保证高于最终零售价）以及尾数取整（如 `.99` / `.95`）。
3. **冲突保护与毛利模拟**：多供应商同一 SKU 报价冲突时默认 **Block conflicts**（也可显式选择最低/最高/优先供应商）；大跌幅、负毛利或跌破最低零售底价会自动拦下。在 **Interactive Margin What-If** 可实时对比不同加价/汇率缓冲方案对整批毛利与营收的影响。
4. **下载成对更新与回滚文件**：导出 **Update CSV**（仅含受影响商品组的必要字段，不误伤商品描述、标签或图片）与 **Rollback CSV**（保留原始价格、原价及库存文本），同时附带 JSON/CSV 审计、SHA-256 指纹及离线可打开的 **Client Sign-Off HTML**（支持自定义代理商品牌抬头）。浏览器会在导出前本地回放「先更新、再回滚」，确认能逐单元格还原原始快照。实际店铺导入请务必在平台后台人工确认。

---

## 导入前独立核验（Verify Before Import）

如果你拿到的是同事或外部代理准备好的更新/回滚 CSV，可在 **Verify Update / Rollback CSV** 中直接上传原始导出表与候选文件：
- 无需重新跑一遍改价流程，系统即可独立检查允许改动的原生列、SKU/变体身份及商品组规则，给出 **PASS** 或 **FAIL_UNSAFE** 判定并核对双文件 SHA-256。
- 在回滚页同时上传对应的更新文件，可本地完整回放「更新 → 回滚」，验证是否逐字节回到原始表格。

---

## Salla / Zid 商品目录预检

1. 在 **What do you need to do?** 打开 **Check Salla / Zid CSV**，选择 **Salla（سلة）** 或 **Zid（زد）**，添加新版 CSV。可同时添加旧版 CSV 核对价格，或点 **Try 10-Row Realistic Trap Sample** 试用十行示例。按所选配置准备表头。 [配置表头和平台手册](docs/subsystems/mena-catalog-preflight.md#local-csv-profiles)
2. 查看解析进度，需要换文件时可取消。红色和黄色问题都会阻断浏览器导出。每条问题标出来源文件和物理行号，有记录时也标出 SKU 和商品变体。可查看建议的 SKU 或图片分隔符修正，手动填入已知的缺失价格，或确认移除 `299.50 ريال` 中的币种文字。可撤销或重做，核对当前修改。遇到 `10-Oct` 等歧义值，到来源文件核对实际内容，再用改好的文件复检。 [单元格修复和阻断规则](docs/subsystems/mena-catalog-preflight.md#inline-repair)
3. 整批通过后点 **Download Ready Pack**，也可单独保存文件。分卷采用带 BOM 的 UTF-8，每份重复原表头，默认含 BOM 严格小于 5,000,000 字节。改过单元格时，可核对具体改动并保留原文件回滚副本。如果添加了旧版 CSV，可打开离线价格核对卡，按 A4 或 Letter 打印，逐项核对店铺 CSV、商品页、促销文案和视频字幕。历史价格的回滚另有专用文件，覆盖能核实旧价格的变动项。手动上传前，到店铺后台确认当前模板、列映射和导入设置。 [下载文件和 SHA-256 校验](docs/subsystems/mena-catalog-preflight.md#prices-rollback-and-sha-256)

## 供应商表列映射与换汇定价

从供应商表列映射页进入改价工作台，选择 Salla、Zid 或 Shopify Products。可选择本地 CSV 或 XLSX 文件，也可试用内置十行 1688 合成表。工作台会为中文、阿语和英文表头提供匹配建议。Excel 里请把 `00881` 这类 SKU 保留为文本。

核对映射后，手工输入汇率，并选择成本倍率或目标毛利率。解决阻断项后，可下载带 BOM 的 UTF-8 CSV。手工导入前，请在店铺后台确认当前模板和导入设置。 [供应商表列映射与导出规则](docs/subsystems/supplier-mapper.md)

打开 **Supplier mapping presets**，核对列映射、目标平台、币种、汇率、定价和舍入方式后，为设置取名并保存到当前浏览器的本地存储。处理下一份表时，手动选择并应用预设，处理缺少或重名的表头，再核对汇率。也可以导出和导入经过校验的预设 JSON，供另一浏览器使用。预设只保存列名和设置。 [本地预设使用说明](docs/subsystems/supplier-mapper.md#saved-local-presets)

## 按 SKU 合并 Excel 与 CSV 文件

1. 从合并指南或首页工作台打开 **Multi-File Merger**。添加 2–10 份 CSV 或 XLSX，为每份 Excel 选一个可见工作表。核对工具识别出的 SKU 列，`00123` 一类 SKU 应在 Excel 中存为文本。
2. 选 **Union** 保留所有列，缺失值留空。选 **Intersection** 只保留各表共有的列，并核对被略去的列。同一精确 SKU 在所保留列中完全一致时，默认保留一行。有任一保留列不一致，整批暂停导出。也可明确选 **Keep first** 或 **Keep last**，按当前的文件顺序和表内行序取值。
3. 核对输入、输出行数和重复源行。可加 `_source_file` 追溯保留行的来源。通过后下载带 BOM 的 UTF-8 CSV，连同审计和 SHA-256 文件校验清单保存。阻断时保留复核证据，待处理后再生成合并 CSV。 [多文件合并规则](docs/subsystems/csv-engine.md#multi-file-merge)

## 比较两份 Excel 或 CSV 文件

1. 在首页工作台的 **目录检查、成本与迁移** 分组选 **Compare Two Excel or CSV Files**，分别添加基准文件和更新文件。Excel 工作簿有多个可见工作表时，选择要比对的表。
2. 核对两份表的匹配列。Excel 中的标识符应以文本保存，`00123` 和 `123` 会被视为不同的键。出现重复键时停止导出比对结果，可在审计里查看对应的原始行号。
3. 查看新增、删除、变更和未变更的行，并核对单元格修改前后的原文。符合条件的小数会显示精确到分的差额，基准值允许计算时也会显示百分比变化。通过检查后可下载差异 CSV、离线 HTML 和审计。 [比对规则与输出](docs/subsystems/csv-engine.md#two-file-spreadsheet-diff)

## 检查图片替代文本与商品 SEO

1. 在同一分组选择 **Check Image Alt Text & Product SEO**，选 Shopify、Salla、Zid 或 WooCommerce，再添加商品 CSV。检查结果包含缺失或过长的图片替代文本、过长的 SEO 描述、无效图片链接和重复身份记录。
2. 核对工具为合格空白项生成的英文或阿语建议，确认描述与图像内容相符。替代文本 125 字符、SEO 描述 160 字符是本地审核阈值。
3. 没有阻断项且有可补全的内容时，下载带 UTF-8 BOM 的更新 CSV、成对回滚 CSV 和审计 JSON。正常商品分组可以保留同一商品标识下的多行记录。导入前先确认当前店铺支持源文件格式和图片描述列。 [平台范围与导出规则](docs/subsystems/platform-rules.md#bulk-image-alt-text-and-product-seo-audit)

## 商品目录去重与 GS1 条码体检（Catalog & Barcode Hygiene）

入口：**Verify Update / Rollback CSV → Catalog & Barcode Hygiene**。
- 支持审计单份商品 CSV，或同时审计两份跨平台商品表（Shopify / WooCommerce / BigCommerce）查找跨表 SKU 冲突。
- 精确校验 **EAN-8 / UPC-A / EAN-13 / GTIN-14** 的 GS1 Mod-10 校验位并保留前导零，标出大小写重复 SKU、共享条码与损坏字符，定位到源文件真实物理行号。
- 提供可选的机械清洗开关（去除 SKU 首尾空格、清除白名单零宽字符）；通过体检后可下载清洗后的原生 CSV 与逐字节原始回滚 CSV，存在阻断项时仅保留问题清单、审计 JSON 与离线报告。

---

## Amazon Seller Central 价格走廊更新

在 **Build Update** 选择 **Amazon Seller Central**，载入传统 Price & Quantity（`.tsv` / `.txt` / `.csv`）基线和本地调价提案文件：
- 严格校验提案价格是否落在基线允许的最低/最高价格区间内，阻止篡改 Amazon 配送（FBA）商品的库存列。
- 按原始分隔符输出成对的 **Amazon Update File**、**Amazon Rollback File** 与审计 JSON，不触碰处理时间等作用域外列。

---

## 促销活动包与一键还原（Sale Campaign Pack）

入口：**Sale Campaign Pack → Retail Promo Pack**。
- 按全量、SKU 前缀、SKU 列表或 Shopify Handle/Tag 筛选促销范围，支持 1%–90% 折扣或固定减价，必须设定正数**最低零售底价（Minimum retail floor）**，可选叠加成本底线预警。
- 成对产出 **Promo Launch CSV** 与 **Promo End Revert CSV**（WooCommerce / BigCommerce 精准维护 `Sale price` 并在原值为空时按安全规则处理），附带离线 **Campaign Sign-Off HTML** 与回放校验。

---

## B2B 批发价目表与买家保密报价单（Wholesale Line-Sheet）

入口：**Sale Campaign Pack → Wholesale B2B Line-Sheet**。
- 基于商品导出表与可选到岸成本/MAP 限价表，配置 1–5 个起订量阶梯（零售折扣或成本加成）。
- **内部毛利护栏**：在任何 SKU 跌破成本、最低毛利率、MAP 限价，或出现「起订量更高反而单价更贵」的非单调错误时直接阻断导出。
- **买家保密隔离**：面向买家的 **Buyer Matrix CSV**、**Printable Line-Sheet HTML** 与单阶 **Shopify B2B Catalog CSV** 严格剔除所有内部成本、毛利与利润字段；内部毛利矩阵与审计文件单独保存在内部目录。

---

## 库存同步、多仓调拨与补货采购单（Inventory Sync / Stock Transfer / PO Pack）

三项库存运营能力均位于 **Price Update Studio → Inventory Sync**：

1. **单仓库存同步（Inventory Update）**：上传 Shopify「All states」库存导出与 1–3 份供应商库存表，设定安全库存预留、清零阈值和可选库存上限，生成带现存值校验（CAS）的更新/回滚 CSV 与签字 HTML。
2. **多仓调拨规划（Stock Transfer，v2.8.0）**：支持 Shopify **2–8 个仓库**跨仓调拨。依据可用库存（Available）、安全预留、目标库存、供货仓优先级、两端箱规与最小调拨量生成调拨方案，**逐 SKU 证明全网在手库存守恒（零偏差）**，拦截跨仓变体身份错位、重复仓库行或非法箱规；产出拣货单 CSV、A4/Letter 可离线打印的调拨单 HTML、更新/回滚 CSV 及未满足缺口清单。
3. **多供应商补货拆单（Reorder PO Pack）**：按补货点（Reorder Point）、目标库存与 1–3 份供应商成本目录，遵守最小起订量（MOQ）和箱规倍数自动按供应商拆单（最低采购小计平局时安全拦下），产出各供应商独立采购单 CSV、汇总表与离线打印采购包。
4. 打开 **Lead-Time & Safety Stock**，加入销量 CSV 和供应商交期 CSV 或 XLSX，也可选 **Synthetic Seasonal Lead-Time Forecast Demo** 试用。安全缓冲和目标覆盖默认分别为 7 天和 14 天，供应商表中的逐行设置优先。核对每个 SKU 和地点的库存可用天数及缺货风险。销量表整列未提供可用库存时，结果会明确标记按 0 计算。要按实际库存评估风险，请逐行提供当前可用数量。把 `replenishment-thresholds.csv` 作为库存表交给 **Reorder PO Pack**，再加入供应商成本目录。通过后可下载离线打印报告；遇到阻断可下载审计 JSON 查阅源文件行号。 [输入字段、计算和文件校验](docs/subsystems/reorder-forecast.md)

---

## 多渠道仓库拣货单

1. 在 **What do you need to do?** 选择 **Build Warehouse Pick List**，也可在改价工作台打开 **Inventory Sync > Warehouse Pick List**。点击 **Try Synthetic Shopify + WooCommerce + Salla Demo** 可查看有库存快照的示例，共四张订单、三个 SKU、11 件商品。
2. 添加一到三个逗号分隔的订单 CSV，为每个文件选择 Shopify、WooCommerce、Amazon 或 Salla。只保留这个仓库仍需发出的数量，同一订单的同一 SKU 保留一行，每行填写明确的订单号。通用列为 `Order ID,SKU,Qty`，可加 `Bin`。Shopify 导出中的空白续行要对照原订单补齐。可添加 `SKU,Available Qty,Bin` 库存快照，用本批次实际可拣数量核对各渠道合计需求。
3. 复核需求和来源行。重复订单商品、库位冲突和无效数据会阻断整批。缺货时默认也阻断。勾选 **Allow a pick list for fully stocked SKUs only** 后，缺货 SKU 的全部需求和订单行进入缺货明细，只导出能够一次拣齐的 SKU。整批阻断时仍可下载异常明细和审计。
4. 下载完整拣货 CSV，以及可用的离线打印 HTML。打印页提示有省略时，以 CSV 为准完成整批拣货。未提供库存快照时，结果仅汇总订单需求。 [输入列、库存口径与下载文件](docs/subsystems/order-picklist.md)

## 集装箱到岸成本分摊（Landed Cost Calculator）

入口：**Inventory Sync → Landed Cost Calculator**。
- 上传含 `SKU`、`Quantity`、`FOB Unit Cost` 的货运发票 CSV/XLSX，输入目标币种的运费、保险费、清关港杂与其他费用（跨币种需显式确认汇率），选择按**货值 / 重量 / 体积（CBM）/ 件数**分摊以及 **FOB / CIF** 关税计税基准。
- 采用 **BigInt 最大余数法（Hamilton Largest-Remainder）** 分摊到分，确保每项费用和总到岸成本零分钱漂移；结果 CSV 可直接带入 **Build Update**（使用四位小数 `Landed Unit Cost`）或 **Wholesale B2B Line-Sheet**（使用向上取整到分的 `Cost`）。

---

## 套装 BOM 成本汇总、供应商涨价监控与跨平台迁移

- **套装/组合装 BOM 成本汇总**：在 **Build Update** 附带 `Bundle BOM` 表（支持最多 5 层嵌套、自动拦截循环引用与缺失组件价格），当任意子组件涨价时自动重算整套成本与毛利。
- **供应商报价对比与多期涨价监控（Supplier Delta / Cost Creep）**：支持双期价目表对比，或按时间顺序载入 2–6 期供应商报价跟踪累计涨幅、连续涨价次数与结合店铺零售价的毛利侵蚀，生成可离线审阅的 **Vendor Negotiation Brief HTML**。
- **六向跨平台目录迁移（Migrate Catalog）**：支持在 **Shopify ↔ WooCommerce ↔ BigCommerce** 之间双向转换商品创建 CSV，清晰披露未映射字段并在导入前给出目标预览和 SHA-256 指纹。

---

## 财务表格修复、自动分类、回款对账与退货 RMA 核对（Accounting Workbench）

入口位于主页 `/`：

1. **单文件财务表修复**：修复 QuickBooks Online Bank、Stripe、PayPal、Xero 银行对账单与 FreshBooks 费用表的编码、公式注入、歧义日期与 1 分钱余额/税额误差，遇到无法证明的冲突直接拦下并标出原始物理行号。
2. **记账自动分类与含税拆税（Auto-Categorize Rules）**：零 ReDoS 确定性规则匹配科目与税率，按整数分精确拆分含税 VAT/GST 净额与税额，按币种独立汇总。
3. **月末回款与银行流水对账（Payout vs Bank Reconciler）**：按独立币种与 0–10 天结算延迟窗口逐分精确配对平台回款与银行入账，对多笔候选平局（`AMBIGUOUS_TIE`）或 1 分钱扣费差额（`UNMATCHED_NEAR_AMOUNT`）单列异常队列，不瞎猜配对。
4. **退货退款与入库核对（RMA Returns Reconciler，v2.9.0）**：关联**原订单付款 CSV**、**仓库退货质检 CSV** 与可选**退款流水 CSV**：
   - **超额退款护栏（Over-Refund Shield）**：按币种与整单实收（同一订单多行 SKU 的实收只计一次）精确到分核对，累计毛退款（扣手续费前）哪怕超出实收 **1 分钱**、或出现重复退款 ID / 超量退货 / 跨币种退款，立即阻断并扣留全部输出 CSV 与签字报告。
   - **破损防误入库护栏（Damaged-Restock Shield）**：仅明确质检为 `resellable` 的正整数件数才会进入建议入库表（`rma-restock-delta.csv`），`damaged` 与 `quarantined` 全部隔离到报损台账（`rma-writeoff-ledger.csv`），零破损件混入在售库存。

---

## QuickBooks Online 银行流水 CSV 预检

1. 从预检指南或首页财务工作台打开 **QuickBooks Online Bank Preflight**。选一份对应单一账户、单一币种的银行流水或回款 CSV。遇到 `03/04/2026` 这样的歧义日期，明确选月/日/年或日/月/年。源文件只有 `Credit`、`Debit` 表头时，确认哪列代表入账。
2. 三列 `Date,Description,Amount` 将入账记为正数、支出记为负数，`(125.50)` 输出为 `-125.50`。四列 `Date,Description,Credit,Debit` 按 Intuit 示例把支出放在 `Credit`、入账放在 `Debit`，另一列留空。核对日期、说明和带符号金额都相同的行，处理重复后重跑。
3. 通过后保存各分卷以及带文件指纹的审计。每卷最多 1,000 笔、350,000 字节。进入 QuickBooks 的 **Bank Transactions**，选对银行或信用卡账户后，先核对日期和收支字段映射，再逐份导入 `.csv`。若要导入会计日记账，请走 QuickBooks 的 **Journal Entries** 流程，单独准备日记账编号、科目名称和借贷列。 [银行流水预检规则](docs/subsystems/platform-rules.md#quickbooks-online-bank-csv-preflight)

## VAT/GST 税率与发票编号审计

1. 在首页 `/` 的 **Accounting workflow** 里打开 **VAT & Invoice Sequence Auditor**。点 **Load Synthetic Multi-Jurisdiction Demo** 可体验英国、阿联酋和沙特示例，也可先选 **Rate schedule**，再选择本地 **Invoice Ledger CSV**。用 **Custom JSON** 加载自己的税率表。欧盟预设仅用法国举例，含 20% 标准税率和 10% 减免税率，成员国税率各异。
2. 按发票编号前缀复核缺号、重复和日期倒序，并查看原始物理行号。审计核对发票和贷项通知单金额的正负号，要求 `净额 + 税额 = 总额` 精确到分，并根据选定税率用四舍六入五成双计算带符号税额。汇总按币种、税务辖区和税码分开。默认严格检查。仅在确认适用于本批次时开启 **Allow sequence gaps** 或 **Allow ±1 cent tax tolerance**，并复核审计中保留的发现。
3. 出现 **Filing pack ready** 后可下载 **VAT Filing Summary CSV**、**Verified Register CSV**、**Offline Sign-Off HTML** 和 **Audit JSON**。可加载 **Workspace Profile** 或填写 **Agency Sign-Off Branding** 设置离线报告抬头。出现 **HOLD — review required** 时，只能下载 **Audit JSON**，按提示修正原始文件后重跑。申报前可用这些文件按所选税率表复核台账。 [字段、税率表和审计规则](docs/subsystems/vat-audit.md)

---

## 配方与工作区配置复用

- **供应商配方（Supplier Recipe JSON，v1–v6 兼容）**：保存单个供应商的列映射、工作表名、加价阶梯与护栏配置；下次换新文件加载时自动校验表头、汇率与关键确认项。
- **工作区配置（Workspace Profile JSON）**：保存店铺名称、默认币种、代理商品牌抬头与首家供应商默认护栏，跨会话离线复用。

---

## 本地命令行工具（CLI）

用 Node 24 可在浏览器之外运行以下离线批处理模式（`repair`、`price-diff`、`verify`、`promo`、`supplier-delta`、`migrate`、`inventory-sync`、`stock-transfer`、`order-picklist`、`cost-creep`、`purchase-order`、`reorder-forecast`、`categorize`、`wholesale-sheet`、`catalog-hygiene`、`reconcile-payouts`、`landed-cost`、`rma-reconcile`、`vat-audit`、`mena-preflight`、`apply-patches`、`supplier-map`、`merge-files`、`qbo-preflight`、`sheet-diff`、`alt-text-audit`、`transcode-utf8`、`starter-template`）。

```sh
# 1) 多仓库存调拨规划（退出 0 生成调拨与回滚包；重复仓/非法箱规退出 2 并扣留原生 CSV）
npm run --silent repair-cli -- --mode stock-transfer \
  --baseline fixtures/m28/three-warehouses.csv \
  --rules fixtures/m28/transfer-rules.csv \
  --out-dir ./batches/transfer-demo

# 2) 退货退款与入库核对（超额退款 1 分即退出 2 并扣留全部 CSV 与 HTML）
npm run --silent repair-cli -- --mode rma-reconcile \
  --orders fixtures/m29/orders.csv \
  --inspection fixtures/m29/inspection.csv \
  --refunds fixtures/m29/refunds.csv \
  --out-dir ./batches/rma-demo

# 3) 集装箱到岸成本分摊
npm run --silent repair-cli -- --mode landed-cost \
  --invoice fixtures/m27/container-invoice.csv \
  --currency USD --method by-value --duty-base CIF \
  --freight-cents 10103 --insurance-cents 211 --handling-cents 307 --other-charges-cents 19 \
  --out-dir ./batches/landed-cost-demo

# 4) VAT/GST 税率与发票编号审计
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/invoice-ledger.csv --vat-preset demo --out-dir ./batches/vat-demo

# 5) 根据销量和交期计算补货阈值
npm run --silent repair-cli -- --mode reorder-forecast --velocity fixtures/m32/sales-velocity.csv --supplier-lead-time fixtures/m32/supplier-lead-time.csv --out-dir ./batches/forecast-demo

# 6) 汇总订单并核对仓库可用库存
npm run --silent repair-cli -- --mode order-picklist --order shopify-orders=fixtures/m34/shopify-orders.csv --order woocommerce-orders=fixtures/m34/woocommerce-orders.csv --order salla-orders=fixtures/m34/salla-orders.csv --stock fixtures/m34/warehouse-stock.csv --out-dir ./batches/order-picklist-demo
```

用 `--mode vat-audit --ledger <csv>` 指定发票台账，在 `--vat-preset <uk|uae|ksa|eu-france|au|demo>` 和 `--rate-schedule <json>` 中选一项，并用 `--out-dir <dir>` 指定新建或空的目录。可选参数为 `--allow-sequence-gaps`、`--allow-one-cent-tolerance` 和 `--workspace-profile <json>`。退出码 `2` 表示批次待复核，目录只保留 `vat-audit.json` 和 `custody-manifest.json`。 [VAT/GST 命令和阻断示例](docs/subsystems/cli-automation.md#vat-audit)

`reorder-forecast` 退出码为 `2` 时只保留审计 JSON 和文件校验清单。计算通过后，用 `purchase-order --baseline` 读取阈值 CSV，再提供供应商成本目录。 [补货阈值命令及采购单示例](docs/subsystems/cli-automation.md#reorder-forecast)

用 `--mode mena-preflight --preset <salla|zid> --input <csv>` 运行 Salla 或 Zid 预检，可选 `--baseline <csv>`，并用 `--out-dir <dir>` 指定新建或空目录。添加 `--strict` 时，黄色和红色问题都阻断整批导出，与浏览器一致。省略 `--strict` 时可以仅导出通过检查的部分行。红色问题始终阻断整批。 [预检命令、分卷上限和退出码](docs/subsystems/cli-automation.md#mena-preflight)

用 `--mode apply-patches` 应用明确提供的单元格修改并执行严格预检。退出码 `2` 时保留审计和文件校验清单，供复核。 [修改清单格式、命令和输出文件](docs/subsystems/cli-automation.md#apply-patches)

用 `--mode supplier-map` 离线映射供应商文件，并按指定汇率与定价规则计算零售价。退出码 `2` 时可从审计和文件校验清单查看待复核项。 [供应商表映射命令和选项](docs/subsystems/cli-automation.md#supplier-map)

用 `--mode merge-files` 和多个 `--source` 离线合并表格，或用 `--mode qbo-preflight --input <csv>` 预检一份银行流水或回款文件。两种模式退出码为 `2` 时均保留审计和文件校验清单。 [合并命令](docs/subsystems/cli-automation.md#merge-files) · [银行流水预检命令](docs/subsystems/cli-automation.md#qbo-preflight)

用 `--mode sheet-diff --baseline <csv|xlsx> --updated <csv|xlsx>` 比较两份表，或用 `--mode alt-text-audit --source <csv> --platform <shopify|salla|zid|woocommerce>` 检查商品图片。两种模式都用 `--out-dir <dir>` 指定新建或空目录，退出码为 `2` 时保留审计 JSON 和文件校验清单。 [双表比对命令](docs/subsystems/cli-automation.md#sheet-diff) · [图片审核命令](docs/subsystems/cli-automation.md#alt-text-audit)

`order-picklist` 退出码 `0` 表示生成了拣货单，也包括显式允许的部分拣货。退出码 `2` 表示整批待复核，只保留异常、可核实的缺货明细、审计和文件校验清单。 [拣货命令、选项和阻断示例](docs/subsystems/cli-automation.md#order-picklist)

全部 CLI 参数、退出码及验证步骤见 [docs/subsystems/cli-automation.md](docs/subsystems/cli-automation.md)，各模块技术合同见 [docs/subsystems/README.md](docs/subsystems/README.md)。

---

## 构建、测试与公开导出校验

```sh
npm run typecheck
npm test
npm run test:fuzz
npm run build
npm run test:e2e
```

构建支持通过 `VITE_BASE` 部署到子路径。GitHub Pages 手动发布工作流使用 `VITE_BASE=/import-medic/` 和 `SITE_URL=https://otiapois.github.io`。构建将公开指南预渲染为静态 HTML，指南页不加载客户端 JavaScript。站点地图包含公开指南、首页和改价工作台，其余工作台路由标记为 `noindex,follow`。 [部署与索引配置](docs/subsystems/commercial-and-seo.md#static-routes-and-indexing)

使用 `npm run export:public -- <targetDir>` 从 Git `HEAD` 导出公开源码，包含三份手册以及 CI 和 Pages 工作流。导出会排除内部研究、任务书与草稿。在目标目录使用锁定的发行依赖运行 `npm run typecheck` 和 `npm run build`。 [变更日志](CHANGELOG.md) · [许可](LICENSE) · [第三方许可声明](THIRD_PARTY_NOTICES.md)
