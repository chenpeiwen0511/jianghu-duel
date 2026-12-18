export const KEYWORDS = Object.freeze(['疾风', '守山', '连击', '毒', '封穴', '回春', '破甲', '亡语']);

const card = (id, name, english, cost, faction, stance, type, attack, health, keywords, effect, ability, flavor) => ({
  id, name, english, cost, faction, stance, type, attack, health, keywords, effect, ability, flavor,
});

export const CARDS = Object.freeze([
  card('s01', '山门新锐', 'Gate Novice', 1, '剑宗', '攻', '侠客', 2, 2, ['连击'], '初入山门，剑已出鞘。', null, '一寸青锋，也敢问天。'),
  card('s02', '流云剑客', 'Cloudstep Swordsman', 2, '剑宗', '游', '侠客', 2, 2, ['疾风'], '登场：抽一张牌。', { kind: 'draw', value: 1 }, '云走无心，剑来有意。'),
  card('s03', '青石壁垒', 'Jade-Stone Bulwark', 2, '剑宗', '守', '侠客', 1, 4, ['守山'], '守山：敌人须先攻击此侠客。', null, '千年青石，不让一步。'),
  card('s04', '开碑剑诀', 'Stone-Splitting Blade', 3, '剑宗', '攻', '侠客', 2, 3, ['破甲'], '登场：对一名敌方侠客造成一点伤害。', { kind: 'damageEnemy', value: 1, target: 'unit' }, '旧碑无字，新痕作铭。'),
  card('s05', '踏雪无痕', 'Snow-Trace Runner', 3, '剑宗', '游', '侠客', 2, 2, ['疾风', '连击'], '登场即可出招。', null, '回身望去，只余风雪。'),
  card('s06', '问剑长老', 'Elder of Questions', 4, '剑宗', '守', '侠客', 2, 5, ['守山'], '守山：敌人须先攻击此侠客。', null, '问剑一生，仍在问剑。'),
  card('s07', '断念归鞘', 'Last Word Returned', 3, '剑宗', '游', '侠客', 2, 4, ['亡语'], '亡语：抽一张牌。', null, '鞘空时，才听见心声。'),
  card('s08', '破阵剑意', 'Formation-Breaking Intent', 3, '剑宗', '攻', '法术', 0, 0, ['破甲'], '对一名敌方单位造成三点伤害。', { kind: 'damageEnemy', value: 3, target: 'any' }, '剑意所至，阵势自开。'),
  card('s09', '照胆长剑', 'Heart-Seeing Longsword', 3, '剑宗', '攻', '武器', 1, 3, ['连击'], '装备：主角攻击力一，耐久三。', null, '剑光照胆，不照归途。'),

  card('t01', '袖里针', 'Sleeve Needle', 1, '唐门', '游', '侠客', 2, 2, ['毒'], '登场：令一个敌方单位中一层毒。', { kind: 'poisonEnemy', value: 1, target: 'any' }, '袖风掠过，针已入骨。'),
  card('t02', '竹影客', 'Bamboo-Shadow Agent', 2, '唐门', '攻', '侠客', 3, 2, ['毒'], '登场：令一个敌方单位中一层毒。', { kind: 'poisonEnemy', value: 1, target: 'any' }, '竹影不动，杀意已至。'),
  card('t03', '闭月锁穴', 'Moon-Closing Binder', 3, '唐门', '游', '侠客', 3, 3, ['封穴'], '登场：封住一名敌方侠客一回合。', { kind: 'sealEnemy', value: 1, target: 'unit' }, '月光落下，穴道无声。'),
  card('t04', '青壁毒守', 'Venom Wallkeeper', 3, '唐门', '守', '侠客', 3, 4, ['守山', '毒'], '登场：令一个敌方单位中一层毒。', { kind: 'poisonEnemy', value: 1, target: 'any' }, '守得住门，守不住毒。'),
  card('t05', '千针落雨', 'Thousand-Needle Rain', 4, '唐门', '攻', '侠客', 4, 3, ['毒', '连击'], '登场：令一个敌方单位中两层毒。', { kind: 'poisonEnemy', value: 2, target: 'any' }, '雨落三千，针无一声。'),
  card('t06', '鬼影轻舟', 'Ghost-Skiff Shade', 4, '唐门', '游', '侠客', 4, 2, ['疾风'], '登场即可出招。', null, '一叶轻舟，渡过无灯夜。'),
  card('t07', '蚀骨散', 'Bone-Erosion Powder', 2, '唐门', '攻', '法术', 0, 0, ['毒'], '令一个敌方单位中三层毒。', { kind: 'poisonEnemy', value: 3, target: 'any' }, '风里无色，骨中有痕。'),
  card('t08', '截脉手令', 'Meridian Sealing Order', 2, '唐门', '游', '法术', 0, 0, ['封穴'], '封住一名敌方侠客一回合。', { kind: 'sealEnemy', value: 1, target: 'unit' }, '薄纸一落，百穴皆静。'),
  card('t09', '机括连弩', 'Repeating Wrist-Crossbow', 2, '唐门', '攻', '武器', 2, 3, ['连击'], '装备：主角攻击力二，耐久三。', null, '机簧三响，只用一息。'),

  card('y01', '采药童子', 'Herb-Road Novice', 1, '药王谷', '守', '侠客', 2, 3, ['回春'], '登场：为本体恢复两点气血。', { kind: 'healHero', value: 2 }, '背篓尚轻，山路很长。'),
  card('y02', '青衣郎中', 'Green-Robed Healer', 2, '药王谷', '守', '侠客', 1, 4, ['回春'], '登场：为本体恢复两点气血。', { kind: 'healHero', value: 2 }, '一剂药方，半生行脚。'),
  card('y03', '杏林游医', 'Wandering Apricot Healer', 2, '药王谷', '游', '侠客', 2, 3, ['回春'], '登场：抽一张牌。', { kind: 'draw', value: 1 }, '杏花开处，便有人停步。'),
  card('y04', '白芷护法', 'Angelica Guard', 3, '药王谷', '守', '侠客', 2, 5, ['守山', '回春'], '登场：为本体恢复两点气血。', { kind: 'healHero', value: 2 }, '白芷入袖，旧伤知春。'),
  card('y05', '灵鹿侍药', 'Spirit-Deer Apothecary', 4, '药王谷', '游', '侠客', 3, 3, ['回春'], '登场：恢复两点气血并抽一张牌。', { kind: 'healAndDraw', value: 2 }, '鹿过药圃，晨露未醒。'),
  card('y06', '百草行者', 'Walker of a Thousand Herbs', 4, '药王谷', '攻', '侠客', 3, 4, ['回春'], '登场：为本体恢复两点气血。', { kind: 'healHero', value: 2 }, '识得百草，不识归期。'),
  card('y07', '回春诀', 'Spring-Returning Art', 2, '药王谷', '守', '法术', 0, 0, ['回春'], '为本体恢复四点气血。', { kind: 'healHero', value: 4 }, '一息尚存，百草皆生。'),
  card('y08', '脉息长歌', 'Long Song of the Pulse', 3, '药王谷', '游', '法术', 0, 0, ['回春'], '为本体恢复三点气血，抽一张牌。', { kind: 'healAndDraw', value: 3 }, '听脉如听雨，落点皆有时。'),
  card('y09', '药鼎青锋', 'Herbalist’s Edge', 3, '药王谷', '攻', '武器', 1, 4, ['回春'], '装备：主角攻击力一，耐久四；攻击后恢复一点气血。', null, '炉火熄时，草木仍香。'),

  card('n01', '渡口快刀', 'Ferry Quickblade', 1, '中立', '攻', '侠客', 2, 2, ['连击'], '刀快如渡口的风。', null, '船还未靠岸，刀已归鞘。'),
  card('n02', '河灯引路', 'River-Lantern Guide', 1, '中立', '游', '侠客', 1, 2, ['疾风'], '登场即可出招。', null, '灯火不问，来者何人。'),
  card('n03', '石门行守', 'Stone-Gate Sentinel', 2, '中立', '守', '侠客', 1, 1, ['守山'], '守山：敌人须先攻击此侠客。', null, '旧门未锁，只因他在。'),
  card('n04', '茶棚说书人', 'Teahouse Storyteller', 2, '中立', '游', '侠客', 2, 3, ['亡语'], '亡语：抽一张牌。', null, '说到一半，故事忽然远了。'),
  card('n05', '惊雷掌', 'Thunderclap Palm', 3, '中立', '攻', '侠客', 3, 3, ['破甲'], '掌落如雷，甲响如钟。', null, '一声惊雷，满院停杯。'),
  card('n06', '山河重甲', 'Mountains-and-Rivers Guard', 4, '中立', '守', '侠客', 3, 6, ['守山'], '守山：敌人须先攻击此侠客。', null, '肩上山河，脚下故土。'),
  card('n07', '旧盟手札', 'Letter of an Old Pact', 2, '中立', '游', '法术', 0, 0, [], '抽两张牌。', { kind: 'draw', value: 2 }, '纸边泛黄，名字还新。'),
  card('n08', '听潮调息', 'Tide-Listening Breath', 3, '中立', '守', '法术', 0, 0, [], '恢复一点内力并抽一张牌。', { kind: 'manaAndDraw', value: 1 }, '潮有来处，气有归途。'),
  card('n09', '断潮长兵', 'Tide-Cutting Spear', 3, '中立', '攻', '武器', 2, 2, [], '装备：主角攻击力二，耐久二。', null, '截断浪头，留一线生机。'),
]);

export const CARD_BY_ID = new Map(CARDS.map((entry) => [entry.id, entry]));

export const FACTION_CARDS = Object.freeze({
  剑宗: CARDS.filter((entry) => entry.faction === '剑宗'),
  唐门: CARDS.filter((entry) => entry.faction === '唐门'),
  药王谷: CARDS.filter((entry) => entry.faction === '药王谷'),
  中立: CARDS.filter((entry) => entry.faction === '中立'),
});

export const DECKS = Object.freeze({
  剑宗: ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 'n02', 'n03', 'n07'],
  唐门: ['t01', 't02', 't03', 't04', 't05', 't06', 't07', 't08', 't09', 'n02', 'n03', 'n07'],
  药王谷: ['y01', 'y02', 'y03', 'y04', 'y05', 'y06', 'y07', 'y08', 'y09', 'n02', 'n03', 'n07'],
});

export const DECK_PRESETS = Object.freeze([
  Object.freeze({ id: 'sword-aggro', faction: '剑宗', name: '剑宗快攻', english: 'Sword School · Quick Draw', plan: '疾风开路，攻势连斩。' }),
  Object.freeze({ id: 'tang-control', faction: '唐门', name: '唐门毒控', english: 'Tangmen · Venom Control', plan: '层层施毒，封穴断招。' }),
  Object.freeze({ id: 'medicine-sustain', faction: '药王谷', name: '药王谷续航', english: 'Medicine Valley · Endurance', plan: '回春续命，守势反击。' }),
]);
