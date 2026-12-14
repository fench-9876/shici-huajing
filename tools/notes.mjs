/* 单篇的作者、文本、系年说明：只放数据，构建时统一套用（build_works.mjs「单篇说明」一节）。
 * 每条：
 *   title    题目（简体，全等；或正则）        author  原数据中的作者（可省 = 不限）
 *   authorDisplay  改题的作者（如「古辞」）；改后不再归入原作者的星群
 *   authorDoubt    作者存疑：卡片、悬停、题签上标「作者存疑」
 *   authorNote     作者的说明（卡片上显示）
 *   mainText       作正文的文本（数组，一行一句）；原文另有异文时用
 *   variantNote    异文说明（卡片上显示，正文之后）
 *   placementOverride { span: [起, 止], note }  在此年代范围内估置，note 写在卡片的系年说明里
 * 来源写在各条的说明里。 */
export const WORK_NOTES = [
  {
    title: '满江红·怒发冲冠', author: '岳飞', authorDoubt: true,
    authorNote: '作者有争议：此词宋元文献未见，明代始流传；余嘉锡《四库提要辨证》、夏承焘《岳飞〈满江红〉词考辨》等疑为后人伪托，亦有学者力主为岳飞作。通行仍题岳飞。',
  },
  {
    title: '西洲曲', author: '江淹', authorDisplay: '古辞',
    authorNote: '南朝乐府民歌。《玉台新咏》题江淹作，《乐府诗集》作古辞。',
  },
  {
    title: '七步诗', author: '曹植',
    mainText: ['煮豆燃豆萁，豆在釜中泣。', '本是同根生，相煎何太急。'],
    variantNote: '以上为通行的四句本。异文：《世说新语·文学》所载为六句——「煮豆持作羹，漉菽以为汁。萁在釜下然，豆在釜中泣。本自同根生，相煎何太急！」',
  },
  {
    title: /^木兰(辞|诗)$/,
    authorNote: '北朝乐府民歌，一说作于北魏。',
    placementOverride: { span: [386, 534], note: '北朝乐府民歌，一说作于北魏，在北魏年间估置，作年不详' },
  },
];
