# 摸摸背单词的本地词典

六本词典的 MDX/MDD 放在 `OutResource` 下。默认命令读取词卡索引并生成纯词典包。

```powershell
pnpm run prepare:vocabulary
node scripts/verify/vocabulary/verify-local-dictionary.cjs
```

在摸摸背单词设置中选择 `OutResource/HWorkTime-LocalDictionary`。词典包格式为 2，目录顶层的 `manifest.json` 指向验证后的版本。旧混合包格式为 1，历史资料归档可在工作区的 `OutResource/HWorkTime-VocabularyArchive` 查阅。

本地包按卡片 ID 收录词典内容。英美音分别匹配，单词和例句播放使用词典原声。听写按所选口音的录音排队，回忆和拼写按双语释义排队。词表查询和历史记录可独立打开。停用的合成模型与缓存保留在设备上的原位置。

[词典字段对照表](词典字段读取与备份对照表.md)规定字段的词典来源。版本目录中的 `report.json` 包含逐词结果、缺项、冲突及无效音频引用统计。仅验证少量卡片时，向 Python 脚本传入独立的 `--output` 路径和一个或多个 `--card` 参数。

站点构建独立于本地词典包，包含词卡索引、复习调度和本地读取功能。

词卡上方按当前词书显示考研、六级、雅思或托福 Excel 原表的释义。打开某一本词书里的词条时，使用该词书的释义。重复词头的不同释义按原表行序列出。释义跟随本地词典包生成，日常用语、旧词典包和原表缺项使用词典摘要。下方「双语义项」读取完整的词典义项。

## 更新考试词书

`import_exam_books.py` 从 `OutResource` 的考研、六级、雅思 9,400 词和托福正序 Excel 读取词头。它按工作表行序建立各书的顺序，复用已有卡片 ID。移出词书的旧卡仍可在全库搜索中找到。日常用语沿用原有顺序。

可将候选索引和词典包生成到独立目录，再用同一个索引验证词典包。

```powershell
python -X utf8 scripts/vocabulary/import_exam_books.py --output OutResource/.exam-vocabulary-import/catalog.js
python -X utf8 scripts/vocabulary/build_local_dictionary.py --catalog OutResource/.exam-vocabulary-import/catalog.js --output OutResource/.exam-vocabulary-import/dictionary
node scripts/verify/vocabulary/verify-local-dictionary.cjs OutResource/.exam-vocabulary-import/dictionary OutResource/.exam-vocabulary-import/catalog.js
```

省略导入脚本的 `--output` 会更新站点源索引。索引更新后运行 `pnpm run prepare:vocabulary` 和 `pnpm run prepare:site`。默认导入报告 `OutResource/exam-vocabulary-import-report.json` 记录来源校验值、修正和跳过的行、重复项及各书的增删清单。
