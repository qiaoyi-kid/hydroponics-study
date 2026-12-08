# 水培蔬菜科普视频试听研究

网页包含参与者流程和研究者结果页。首页使用已讨论的科普视频筹备情境。六段录音取自工作区的「实验二录音」文件夹，按原始文件字节复制。

## 本地试跑

需要 Node.js 24 或更新版本，无第三方运行依赖。在本目录运行：

```powershell
node server.mjs
```

参与者页面为 http://127.0.0.1:8765/ ，研究者页面为 http://127.0.0.1:8765/admin 。

研究者口令自动保存在本目录的 .local/admin-key.txt 中，线上站点也使用这一口令。请勿把口令发送给被试。可通过运行时环境变量 STUDY_ADMIN_KEY 指定本地口令。

本地答卷保存在 study.sqlite3。线上答卷使用 Sites 的 D1 持久化数据库，两套数据库相互独立。本地浏览器测试编号为 QA-BROWSER-01，该记录不上传到线上站点。

## 参与流程和分配

参与者阅读指导语，输入 2–32 位字母、数字、下划线或短横线的编号并同意参与。编号统一转为大写，一个编号只能建立一条记录。同一浏览器凭随机会话 Cookie 继续原进度，换设备无法凭编号恢复，需联系研究者核对。

后端以单条原子 SQL，把新参与者随机分配到当前分配人数最少的条件，平局时随机选择。六组分配人数最多相差一人，包含已退出和未完成记录。完成数可能受退出率影响，结果页同时展示分配数和提交数。此分配不读取问卷评分。

音频预加载，先测试音再播放。播放器不提供拖动、变速或重播。每八秒记录播放位置，页面切换、暂停、错误、刷新和恢复等也有记录。意外中断后恢复至最近保存位置，最多可能重复最后八秒，事件记录保留。服务器同时校验收听所需时间，防止普通界面流程直接跳过收听。网页无法保证实际听觉注意。

正式问卷包含赞同、智力、知识、客观性四项 1–10 分评分。随后收集语速、句子复杂度、既往熟悉度三项 1–7 分，以及技术问题。没有默认答案。问卷草稿保存在当前浏览器会话，网络失败可重试提交。重复提交保留首次成功写入的回答。

结束页说明研究目的、科普视频与职业角色的情境设置，并澄清材料中的农业主张。

## 数据和统计

研究者用口令登录 /admin 。可查看六组人数、均值、标准差、95% t 置信区间、四项评分的交互折线图，导出完整 CSV、统计 JSON 和图表 PNG。空数据不生成示例答卷或虚构结论。

主分析使用所有已提交答卷。可切换排除自报收听问题的敏感性分析。未提交和已退出的未提交记录不进入评分模型，仍在 CSV 中保留。收听事件以 JSON 记录。

每项核心评分使用完整 3 × 2 固定效应模型，效应编码为截距、语速线性、语速二次、复杂度及两个交互列。Type III 平方和通过完整模型和对应缩减模型的误差平方和之差计算，报告 F、自由度、p 和偏 η²。线性对比为 −1、0、1，二次对比为 1、−2、1。这些是条件等级趋势，实际录音速度不等距。

复杂度跨四项评分的 MANOVA 保留完整模型其他项，报告 Wilks’ Λ 及其 1 自由度假设的精确 F 变换。原文未刊出这一多变量检验的完整统计量及全部实现细节，因此报告时应说明本软件的明确规则。各 p 值未经多重比较校正。缺少完整六组、残差自由度不足或协方差矩阵奇异时，界面给出缺失原因。单项误差为零时不输出不适用的 F 检验。

录音条件和结果只在研究者界面显示。技术问题、操纵检查、回顾熟悉度不自动充当主分析协变量。

## 验证和发布

```powershell
node --test --test-isolation=none test/study.test.mjs
node build.mjs
```

测试覆盖并发分配、重复编号、播放时序、恢复位置、重复提交、退出、结果授权和数据不足处理。20 项单变量效应检验和复杂度 MANOVA 已与独立 NumPy/SciPy 计算核对，误差小于 1e-8。浏览器实测使用独立的本地数据库。

线上使用 Cloudflare Worker 与 D1。构建产物把前端和六段录音嵌入 Worker。数据库版本化迁移位于 drizzle/。ADMIN_KEY 是 Sites Secret，不写入源码。新 Sites 起始为私有，公开访问须经过用户确认。

## 视觉素材

public/hero.webp 是网页使用的水培温室插画，public/hero.png 保留生成原图。使用内置 ImageGen 生成，WebP 仅作网页编码优化。

生成提示词如下。

Use case: illustration-story. Create a wide landscape banner illustration for a Chinese university hydroponic vegetable audio study website. Subject: a small pastoral greenhouse with clearly visible tidy rows of leafy green hydroponic lettuce growing in white troughs, gentle sage fields, distant soft lavender mountains and warm pale yellow sky. Match the attached reference's muted pastel palette, hand-drawn colored pencil and chalk on coarse woven linen texture, soft crosshatching, restrained detail, quiet warm light. Landscape aspect about 3:1. No text, letters, logos, people, badges, or interface. The picture should communicate hydroponic vegetable growing without implying risks or benefits. Large calm shapes, beautiful grain, art print quality.

## 正式收集前的团队信息

目前参与说明通过“邀请你的研究成员”提供联系渠道，尚未填写具体联系人、研究预计时长、数据保存期限和撤回操作的详细安排。团队确定后应更新同意页和结束页。当前量表按工作区问卷和前轮讨论改写，正式版本应由团队核对。实测文件时长见 durations.json，时长无法替代中文字数和实际语速质检。

## GitHub Pages

目标仓库暂定为 qiaoyi-kid/hydroponics-study。GitHub Pages 发布参与者页面，现有 Sites 后端负责分组、保存答卷和统计。研究者结果页继续使用现有站点的 /admin。后端 ALLOWED_ORIGINS 已为 https://qiaoyi-kid.github.io 预留配置。

运行 node build-pages.mjs 生成 pages-dist/，所有资源使用相对路径，支持仓库子路径。前端跨站请求通过随机 Bearer 会话标识维持参与进度，标识仅保存在当前浏览器会话，不依赖第三方 Cookie。首次分配前生成标识，网络重试沿用同一标识和分组。研究者口令和答卷不进入 GitHub 仓库。

.github/workflows/pages.yml 在 main 分支更新后构建并部署 Pages。仓库 Pages 的发布来源需要设为 GitHub Actions。构建不需要安装第三方 Node 包。公开仓库会公开研究材料和问卷，线上被试仍只通过界面进入其中一个条件。

原线上分组错误源于 D1 的复合 SELECT 最多支持五项，旧查询枚举六个条件时超限。现已使用 json_each 枚举条件，并通过 test/d1-allocation.py 在限制为五项的 SQLite 中验证。可运行 python test/d1-allocation.py 重验。
