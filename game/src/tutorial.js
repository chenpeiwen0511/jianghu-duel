import { CARD_BY_ID } from './cards.js';
import { createGame } from './engine.js';

export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({ title: '先落一子', text: '打出「踏雪无痕」。疾风侠客登场当回合即可出招。', action: 'play', cardId: 's05' }),
  Object.freeze({ title: '看准时机', text: '选择己方「踏雪无痕」，再点击敌方练功木人攻击。', action: 'attack' }),
  Object.freeze({ title: '同门相承', text: '打出「山门新锐」，把剑宗连招推至第二式。', action: 'play', cardId: 's01' }),
  Object.freeze({ title: '剑意成势', text: '打出「流云剑客」：连招三将触发小绝学，游势也会记入本回合。', action: 'play', cardId: 's02' }),
  Object.freeze({ title: '三势归一', text: '打出「青石壁垒」，凑齐攻、守、游三势并完成第四式。', action: 'play', cardId: 's03' }),
  Object.freeze({ title: '门派绝学', text: '点击上方「剑宗绝学」。它不占手牌；第二次使用需要更多内力和更高连招。', action: 'ultimate' }),
  Object.freeze({ title: '已得其法', text: '你已练过出牌、攻击、连招、三势与绝学。可回主菜单开始对局。', action: 'complete' }),
]);

export function createTutorialGame() {
  const state = createGame('剑宗', Math.random, { mode: 'tutorial', difficulty: 'simple' });
  const player = state.players.player;
  const enemy = state.players.enemy;
  player.maxMana = 10;
  player.mana = 10;
  player.deck = ['n07', 'n08', 's07', 's06', 's03', 's02', 's01', 's05'];
  player.hand = ['s05', 's01', 's02', 's03'].map((cardId, index) => ({
    ...CARD_BY_ID.get(cardId),
    instanceId: `tutorial-card-${index + 1}`,
  }));
  player.field = [];
  player.ultimateUses = 0;
  enemy.faction = '中立';
  enemy.deck = [];
  enemy.hand = [];
  enemy.maxMana = 0;
  enemy.mana = 0;
  enemy.field = [{
    instanceId: 'tutorial-target',
    cardId: 'n03',
    faction: '中立',
    stance: '守',
    name: '练功木人',
    english: 'Practice Dummy',
    attack: 0,
    health: 20,
    maxHealth: 20,
    keywords: [],
    summonedTurn: 0,
    attacked: false,
    sealedTurns: 0,
    sealedThisTurn: false,
    hasTakenDamage: true,
    poisonStacks: 0,
    recoilNextTurn: false,
  }];
  state.activeSide = 'player';
  state.round = 1;
  state.turnNumber = 1;
  state.tutorialStep = 0;
  state.log = [{
    id: state.nextLogId++,
    kind: '',
    zh: '教学开始：按提示完成每一步，随时可以跳过。',
    en: 'Lesson begins: follow each prompt, or skip at any time.',
  }];
  state.visualEvents = [];
  return state;
}
