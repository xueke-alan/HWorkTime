# 摸摸背单词的本地词典

六本词典的 MDX/MDD 放在 `OutResource` 下。默认命令读取词卡索引并生成本地词典包。

```powershell
pnpm run prepare:vocabulary
node scripts/verify/vocabulary/verify-local-dictionary.cjs
```

发布站点时，`prepare:site` 从 `scripts/vocabulary/HWorkTime-Vocabulary-Data.zip` 发布当前的词库清单和文字分片。摸摸背单词会按需读取，可直接查词、练习回忆和拼写。使用听写或词典原声时，先解压配套的发音包，再在「偏好」中点「导入发音包」，选择解压出的 `HWorkTime-LocalDictionary` 文件夹。

更新词库时，先执行上面的词典构建和验证，再导出配套的两个包。

```powershell
python -X utf8 scripts/vocabulary/export_dictionary_packs.py --audio OutResource/HWorkTime-LocalDictionary-Split/HWorkTime-Vocabulary-Audio.zip
```

文字 ZIP 随源代码提交，发音 ZIP 保存在 `OutResource`。词典的目录格式为 2，原有完整词典文件夹也可用于连接对应版本的录音。历史资料归档可在 `OutResource/HWorkTime-VocabularyArchive` 查阅。

本地包按卡片 ID 收录词典内容。英美音分别匹配，单词和例句播放使用词典原声。听写按所选口音的录音排队，回忆和拼写按双语释义排队。词表查询和历史记录可独立打开。停用的合成模型与缓存保留在设备上的原位置。

[词典字段对照表](词典字段读取与备份对照表.md)规定字段的词典来源。版本目录中的 `report.json` 包含逐词结果、缺项、冲突及无效音频引用统计。仅验证少量卡片时，向 Python 脚本传入独立的 `--output` 路径和一个或多个 `--card` 参数。

词典优先提供双语义项和例句。`reviewed-vocabulary.tsv` 按卡片 ID 保存已审校的补录内容，以及短语和整句的语法标签。`reviewed-vocabulary-examples.tsv` 记录已有义项的补录例句，通过词性和双语定义的校验值匹配该义项。生成程序保留词典例句，补录例句带有编辑来源。英美音继续使用按口音匹配的词典录音。

`reviewed-recorded-examples.tsv` 将已核对的词卡义项关联到牛津其他词条中的双语例句。构建时按词性、双语定义和例句原文的校验值定位，读取原句绑定的英美录音。日常整句卡也可通过 `reviewed-pronunciations.tsv` 引用与卡面全文一致的牛津例句录音。

每个新版本的 `report.json` 包含这四项资料的全库及分词书覆盖数。`missing-dictionary-audio.csv` 列出缺少英音、美音或两者的卡片及原因，`missing-reviewed-content.csv` 列出待补的双语义项、例句和语法标签。

`reviewed-pronunciations.tsv` 保存逐条核对的词卡、口音、词典条目与原声文件。生成时核验词典正文中的录音链接，只用于补该卡片的缺音。词典有独立口音原声但缺少对应音标时，词卡仍可播放该录音，报告只计入录音覆盖。

站点构建使用已导出的文字 ZIP，无需安装原始 MDX/MDD 或本地发音包。

朗文缺少同拼写断点时，生成程序会核对词卡音标和同口音的词典读法。若有与音节数一致的 Wiktionary 或 Moby 拼写断点，就记录其来源。明确的发音音节边界也可用于生成唯一可对齐的拼写断点。Wolfram 作为拼写断点的备份，须与该口音的音节数及已有对齐证据相符。缺音标的词卡可用同口音的词典读法、Britfone 或 CMUdict 核对音节数。补拆只影响单词标题的分隔点和可核对的重音。

补充资料取自 `OutResource/HWorkTime-VocabularyArchive/2026-11-30/.cache/vocabulary-original` 的 Kaikki 快照、Moby 字表、Wolfram 音节资料、Britfone 3.0.1 和 CMUdict。Kaikki 可从 `OutResource/.morphology/kaikki-2026-10-01.jsonl.gz` 读取。资料未安装的工作区仍可用本地词典核对发音边界。[Wiktionary 数据](https://kaikki.org/dictionary/English/) [Moby Hyphenator](https://www.gutenberg.org/ebooks/3204) [CMUdict](https://github.com/cmusphinx/cmudict)

`reviewed-syllables.tsv` 记录 527 张词卡的 793 条英美音复核结论。词卡 ID、原拼写、口音和当前音标均匹配时才应用复核。整词作为唯一分段表示单音节。空拆分栏表示已确认该词卡的对应口音无法可靠拆分，词条和报告均记录 `unsplittable` 及原因，标题保留整词。Moby 条目使用完整词表的同拼写断点和对应口音的音节数。复合词、按字母读的缩写及少数词典条目逐词对照。新增数据只标注拼写断点，音标和重音沿用原资料。[完整 Moby 词表镜像](https://github.com/elitejake/Moby-Project/tree/main/Moby%20Hyphenator%20II)

## 词根词缀

查词详情和揭晓答案后的单词卡提供「词根词缀」页签。标题按原词拼写分色，卡片按词素原形解释，例如 `unbelievable` 中的 `believ` 对应基词 `believe`。词素与发音音节分别生成。旧版格式 2 词典包继续读取已有的 `wordFormation`。

完整拆分写入 `wordFormation`。有出处但释义仍需补充的拆分写入 `wordFormationReference`，页签显示来源和复核状态。两类拆分的各段拼写都能还原词头。来源仍有争议的条目、逐词暂缓项和同拼写的多张词卡跳过参考拆分。短语沿用词典详情。构建报告的 `morphology.referenceCounts` 统计参考拆分的单来源及多来源数量。

本机已建立离线索引，日常重建使用 `pnpm run prepare:vocabulary`。在新工作区准备资料时：

1. 在 `OutResource/.morphology/lexiroot` 放置 LexiRoot 提交 `04d5f00e12ac8c78e111810229e5dec047a7672e` 的检出副本。生成程序校验发布 SQLite，读取逐词拆分、上游 Morphemes 的候选英文义及许可证。[LexiRoot](https://github.com/tcyeee/lexiroot/tree/04d5f00e12ac8c78e111810229e5dec047a7672e)
2. 在 `OutResource/.morphology/kaikki-2026-10-01.jsonl.gz` 放置 2026-10-01 英文 Wiktionary 的 Kaikki 导出。也可使用本项目 2026-11-30 归档的同名原始文件。程序校验压缩快照并按词卡索引校验值缓存构词模板。[Kaikki 英语词典](https://kaikki.org/dictionary/English/)
3. 用装有 `pypdf` 的 Python 运行下列命令，从《词根词缀大全》、配套讲义、已核对的思维导图和权英焕的《英语单词词根词缀记忆法》生成教学资料索引。更换教材版本后重新运行。

```powershell
python -X utf8 scripts/vocabulary/index_textbook.py OutResource/词根词缀 OutResource/.morphology/textbook.json
pnpm run prepare:vocabulary
python -X utf8 scripts/verify/vocabulary/test_morphology.py
node scripts/verify/vocabulary/verify-local-dictionary.cjs
```

只补词根词缀时，可在现有格式 2 本地词典包上运行 `pnpm run prepare:vocabulary --morphology-only`。构建核验原包分片和索引后，复用已有释义、例句、录音和已核准的拆分，重新生成其余词卡的构词数据。用 `--catalog` 和 `--output` 可指定另一个已有词典包及其词卡索引。

LexiRoot 与 Morphemes 合计一个来源，Wiktionary 与 Wiktextract 合计一个来源，同一批教学资料也合计一个来源。完整拆分须有两个独立来源一致，且每段都有符合该词义的中文解释。逐词核对的中文义保存在 `morphology-glosses.tsv`；教材中的逐词释义也可经 `morphology-textbook-glosses.tsv` 校验。构建报告的 `morphology` 项列出来源校验值、署名、覆盖率及各类待核对数量。各词的 `morphologyEvidence` 可定位模板、教材页码或讲义段落。

《英语单词词根词缀记忆法》只索引同时列出逐段中文解释和整词中文义的拆分。拆分须与已有分析分段一致。只有教材整词义与词卡释义中至少一个完整义项一致，且拆分有独立来源支持时，才采用教材的逐段释义。`morphology.supplementalTextbookGlosses` 记录这批条目数。

词卡上方按当前词书显示考研、六级、雅思或托福 Excel 原表的释义。打开某一本词书里的词条时，使用该词书的释义。重复词头的不同释义按原表行序列出。释义跟随本地词典包生成，日常用语、旧词典包和原表缺项使用词典摘要。下方「双语义项」读取完整的词典义项。

`morphology-context-review.tsv` 记录首批 785 张词卡的逐词核对结果。文件末尾另列 MorphoLex 交叉核对后待补释义的 16 张，其中 10 张已补齐释义，6 张保留争议原因。每一行保留词卡 ID、原始候选拆分和释义依据。同形词按词卡 ID 区分。核准的词素可同时记录原形和本词拼写，如 `*judge/judg`。变更切分位置的条目须列出两个支持新拆分的独立来源。以 `!` 开头的条目在报告中记为 `review-deferred`，具体原因保存在 `morphologyReview.reason`。

只有一个来源家族的词卡还会查询 Sánchez-Gutiérrez 等人编制的 MorphoLex-en。构建使用本地归档中的 `batch-1-followup/MorphoLEX_en.xlsx`，也可把同一版本放在 `OutResource/.morphology/MorphoLEX_en.xlsx`。程序校验工作簿的 SHA-256，比较整词的词素顺序及实际拼写。中文义按词卡 ID 保存在 `morpholex-reviewed.tsv`。报告的 `morpholexCheck` 记录查询结果、工作表、行号及原始标注，`morpholexChecks` 汇总本次筛查。源数据按 CC BY-NC-SA 4.0 提供，拆分资料随本地词典包使用。[研究数据库和许可证](https://github.com/hugomailhot/MorphoLex-en)

以下三轮覆盖率使用清理前的词卡索引。现行五本词书的覆盖率以本地词典包的 `report.json` 为准。

这 16 张复核后，「词素拆分」从 2,489 张增至 2,499 张。在 14,918 张可参与核对的单词卡中，覆盖率从 16.68% 升至 16.75%。按全部 15,285 张词卡计算，覆盖率从 16.28% 升至 16.35%。

随后对余下的 3,207 张单一来源词卡筛查了牛津第 10 版 Word Origin 和同一份 Wiktextract 快照中的词源正文。优先级按有词书原表释义的考试词书数量计算。新增 532 张，有 18 张逐词记录了暂缓原因，2,657 张仍待独立印证或逐义复核。可参与核对的单词覆盖率为 3,031 / 14,918（20.32%），全库为 3,031 / 15,285（19.83%）。

第二轮核对的是其中四本考试词书均有原表释义的 623 张。382 张新增「词素拆分」，54 张保留具体争议原因，187 张仍缺少足以核准分段及中文义项的证据。全库还有 2,221 张处于单一来源状态。可参与核对的单词覆盖率升至 3,413 / 14,918（22.88%），全库升至 3,413 / 15,285（22.33%）。本轮明细见 `OutResource/词素拆分-623张四书共收词卡复核.json`。

`single-source-context.tsv` 保存逐词确认的拆分、释义和暂缓决定。每条决定的校验值绑定原候选、MorphoLex 工作表行、牛津词源、Wiktextract 词源正文和本卡义项。来源或义项变更后须重新核对该卡。报告中 `morphologyScreen` 记录筛查结果，`morphologyReview.reason` 记录逐词暂缓原因，`singleSourceScreenByExamBookCount` 汇总各优先级的数量。词源正文中出现的切分仅作候选，可能指向同形异义词或另一种分析。

`morpholex-context-review.tsv` 保存逐词核对的直接构词成分和中文释义，例如 `personal` 的 `person + -al`。词卡采用这类拆分前，构建会确认 Wiktionary 和 MorphoLex 给出相同的成分和角色，并验证分段可还原词头拼写。报告的 `morphologyEvidence` 保留原候选，`morphologyReview.sources` 记录采用的来源，包括 MorphoLex 的原始工作表行。

## 更新考试词书

`import_exam_books.py` 从 `OutResource` 的考研、六级、雅思 9,400 词和托福正序 Excel 读取词头。它按工作表行序建立各书的顺序，复用已有卡片 ID。日常用语沿用原有顺序。索引只保留至少归属一本现行词书的词卡，本地词典包按该索引生成。

原表可确认的词头错误按行修正，报告记录原词头和修正依据。继续收录的词卡保留原 ID，并使用修正后的拼写。对应释义无法确认的原表行记录在 `OutResource/unconfirmed-vocabulary-headwords.csv`，词卡可继续使用已核实的词典资料。

可将候选索引和词典包生成到独立目录，再用同一个索引验证词典包。

```powershell
python -X utf8 scripts/vocabulary/import_exam_books.py --output OutResource/.exam-vocabulary-import/catalog.js
python -X utf8 scripts/vocabulary/build_local_dictionary.py --catalog OutResource/.exam-vocabulary-import/catalog.js --output OutResource/.exam-vocabulary-import/dictionary
node scripts/verify/vocabulary/verify-local-dictionary.cjs OutResource/.exam-vocabulary-import/dictionary OutResource/.exam-vocabulary-import/catalog.js
```

省略导入脚本的 `--output` 会更新站点源索引。索引更新后运行 `pnpm run prepare:vocabulary` 和 `pnpm run prepare:site`。默认导入报告 `OutResource/exam-vocabulary-import-report.json` 记录来源校验值、修正和跳过的行、重复项及各书的增删清单。
