import { CARD_BY_ID, DECKS } from './cards.js';

const SIDES = Object.freeze(['player', 'enemy']);
const HAND_LIMIT = 10;
const BOARD_LIMIT = 5;
const ENGLISH_NAMES = new Map([...CARD_BY_ID.values()].map((card) => [card.name, card.english]));
const ENGLISH_SIDES = Object.freeze({ player: 'the Wayfarer', enemy: 'the Stranger' });
const ENGLISH_FACTIONS = Object.freeze({ 剑宗: 'Sword School', 唐门: 'Tangmen', 药王谷: 'Medicine Valley', 中立: 'Neutral' });
const ENGLISH_SOURCES = Object.freeze({ 疲劳: 'fatigue', 毒发: 'poison', 主角攻击: 'hero attack', 攻势反震: 'attack-stance recoil', 药王谷兵刃: 'Medicine Valley weapon', 剑宗小绝学: 'Sword School art', 唐门小绝学: 'Tangmen art', 药王谷小绝学: 'Medicine Valley art' });

const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');
const sideName = (side) => (side === 'player' ? '执剑人' : '无名客');
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const englishName = (name) => ENGLISH_NAMES.get(name) ?? ENGLISH_SOURCES[name] ?? name;

function log(state, zh, en, kind = '') {
  state.log.push({ zh, en, kind, id: state.nextLogId++ });
}

function visual(state, type, detail = {}) {
  state.visualEvents.push({ id: state.nextVisualId++, type, ...detail });
}

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function makeDeck(faction, random, deckIds) {
  const cards = deckIds ?? DECKS[faction].flatMap((cardId) => [cardId, cardId]);
  if (!Array.isArray(cards) || cards.some((cardId) => !CARD_BY_ID.has(cardId))) {
    throw new TypeError(`Invalid deck list for ${faction}`);
  }
  const deck = shuffle([...cards], random);
  const starterIndex = deck.findIndex((cardId) =>
    CARD_BY_ID.get(cardId).cost === 1 && CARD_BY_ID.get(cardId).keywords.includes('疾风'));
  const topCard = deck.length - 1;
  if (starterIndex >= 0 && starterIndex !== topCard) [deck[topCard], deck[starterIndex]] = [deck[starterIndex], deck[topCard]];
  return deck;
}

function makePlayer(side, faction, random, deckIds) {
  return {
    side,
    faction,
    health: 30,
    maxHealth: 30,
    maxMana: 0,
    mana: 0,
    temporaryMana: false,
    deck: makeDeck(faction, random, deckIds),
    hand: [],
    field: [],
    weapon: null,
    fatigue: 0,
    poisonStacks: 0,
    heroAttacked: false,
    comboFaction: null,
    comboCount: 0,
    comboDiscountReady: false,
    stancesPlayed: new Set(),
    trinityUsed: false,
    directShieldSpent: 0,
    ultimateUses: 0,
  };
}

export function createGame(faction = '剑宗', random = Math.random, options = {}) {
  if (!DECKS[faction]) throw new TypeError(`Unknown faction: ${faction}`);
  const enemyFaction = options.enemyFaction
    ?? (faction === '剑宗' ? '唐门' : faction === '唐门' ? '药王谷' : '剑宗');
  const enemyDeck = options.enemyDeck;
  if (!DECKS[enemyFaction]) throw new TypeError(`Unknown enemy faction: ${enemyFaction}`);
  const state = {
    players: {
      player: makePlayer('player', faction, random, options.playerDeck),
      enemy: makePlayer('enemy', enemyFaction, random, enemyDeck),
    },
    activeSide: null,
    round: 0,
    turnNumber: 0,
    winner: null,
    mode: options.mode ?? 'quick',
    difficulty: options.difficulty ?? 'normal',
    campaignOpponent: options.campaignOpponent ?? null,
    log: [],
    nextLogId: 1,
    nextUnitId: 1,
    visualEvents: [],
    nextVisualId: 1,
  };
  drawCards(state, 'player', 4);
  drawCards(state, 'enemy', 4);
  log(state, '两方各抽四张起手牌，执剑人先行。', 'Both sides draw four cards. The Wayfarer acts first.');
  startTurn(state, 'player');
  return state;
}

export function getPlayer(state, side) {
  return state.players[side];
}

export function getOpponent(state, side) {
  return state.players[otherSide(side)];
}

export function canPlayCard(state, side, instanceId) {
  if (state.winner || state.activeSide !== side) return { ok: false, reason: '现在不是你的回合。' };
  const player = getPlayer(state, side);
  const card = player.hand.find((entry) => entry.instanceId === instanceId);
  if (!card) return { ok: false, reason: '这张牌已不在手中。' };
  if (card.type === '侠客' && player.field.length >= BOARD_LIMIT) {
    return { ok: false, reason: '战场已满，最多容纳五名侠客。' };
  }
  const discount = player.comboDiscountReady && player.comboFaction === card.faction ? 1 : 0;
  const cost = Math.max(0, card.cost - discount);
  if (player.mana < cost) return { ok: false, reason: `内力不足，还需要 ${cost - player.mana} 点。` };
  return { ok: true, cost, discount, card };
}

export function possibleTargets(state, side, card) {
  const ability = card.ability;
  if (!ability?.target) return [];
  const enemy = getOpponent(state, side);
  const friendly = getPlayer(state, side);
  if (ability.kind === 'sealEnemy') return enemy.field.map((unit) => unit.instanceId);
  if (ability.kind === 'buffAlly') return friendly.field.map((unit) => unit.instanceId);
  if (ability.target === 'unit') return enemy.field.map((unit) => unit.instanceId);
  if (ability.target === 'any') return [...enemy.field.map((unit) => unit.instanceId), 'enemyHero'];
  return [];
}

export function playCard(state, side, instanceId, targetId = null) {
  const check = canPlayCard(state, side, instanceId);
  if (!check.ok) return check;
  const player = getPlayer(state, side);
  const opponent = getOpponent(state, side);
  const card = check.card;
  const targets = possibleTargets(state, side, card);
  if (targets.length && !targets.includes(targetId)) {
    return { ok: false, reason: '请先选择一个有效目标。', needsTarget: true };
  }

  player.mana -= check.cost;
  player.comboDiscountReady = false;
  player.hand = player.hand.filter((entry) => entry.instanceId !== instanceId);
  visual(state, 'cardPlayed', { side, cardId: card.id, instanceId, targetId });

  if (card.type === '侠客') {
    player.field.push({
      instanceId: `unit-${state.nextUnitId++}`,
      cardId: card.id,
      faction: card.faction,
      stance: card.stance,
      name: card.name,
      english: card.english,
      attack: card.attack,
      health: card.health,
      maxHealth: card.health,
      keywords: [...card.keywords],
      summonedTurn: state.turnNumber,
      attacked: false,
      sealedTurns: 0,
      sealedThisTurn: false,
      hasTakenDamage: false,
      poisonStacks: 0,
      recoilNextTurn: false,
    });
    const swift = card.keywords.includes('疾风');
    log(state, `${sideName(side)}耗费 ${check.cost} 点内力（余 ${player.mana}），打出「${card.name}」，侠客登场${swift ? '，疾风即刻出招' : '，尚不可出招'}。`, `${ENGLISH_SIDES[side]} spends ${check.cost} Qi (${player.mana} remains) to play ${card.english}; the fighter enters${swift ? ' with Swift Wind' : ' unable to attack this turn'}.`);
  } else if (card.type === '武器') {
    if (player.weapon) log(state, `旧武器「${player.weapon.name}」被新兵刃替下。`, `The old weapon, ${player.weapon.english}, is replaced.`);
    player.weapon = {
      cardId: card.id,
      name: card.name,
      english: card.english,
      attack: card.attack,
      durability: card.health,
      maxDurability: card.health,
      healOnAttack: card.faction === '药王谷' ? 1 : 0,
    };
    log(state, `${sideName(side)}耗费 ${check.cost} 点内力（余 ${player.mana}），装备「${card.name}」，攻击力 ${card.attack}，耐久 ${card.health}。`, `${ENGLISH_SIDES[side]} spends ${check.cost} Qi (${player.mana} remains) to equip ${card.english}: ${card.attack} attack, ${card.health} durability.`);
  } else {
    log(state, `${sideName(side)}耗费 ${check.cost} 点内力（余 ${player.mana}）施展「${card.name}」。`, `${ENGLISH_SIDES[side]} spends ${check.cost} Qi (${player.mana} remains) to cast ${card.english}.`);
  }

  resolveCardAbility(state, side, card, targetId);
  if (state.winner) return { ok: true };

  const previousFaction = player.comboFaction;
  if (previousFaction === card.faction) {
    player.comboCount += 1;
  } else {
    if (previousFaction !== null) {
      log(state, `门派转换：${previousFaction}连招归零，${card.faction}重新起势。`, `Tradition changes: the ${ENGLISH_FACTIONS[previousFaction]} chain ends; ${ENGLISH_FACTIONS[card.faction]} begins anew.`);
    }
    player.comboFaction = card.faction;
    player.comboCount = 1;
    player.comboDiscountReady = false;
  }
  log(state, `${card.faction}气机相承，连招 ${player.comboCount}。`, `The ${ENGLISH_FACTIONS[card.faction]} chain reaches ${player.comboCount}.`);
  if (player.comboCount >= 2) visual(state, 'combo', { side, count: player.comboCount });
  if (player.comboCount === 2) {
    player.comboDiscountReady = true;
    log(state, '连招二：下一张同门派牌费用减一。', 'Combo two: your next card from this tradition costs one less.');
  }
  if (player.comboCount === 3) triggerFactionTechnique(state, side, card.faction);
  if (player.comboCount === 4) {
    const before = player.mana;
    player.mana = Math.min(manaCeiling(player), player.mana + 2);
    log(state, `连招四：内力 ${before}→${player.mana}，再抽一张牌。`, `Combo four: restore ${player.mana - before} Qi and draw a card.`);
    drawCards(state, side, 1);
  }
  player.stancesPlayed.add(card.stance);
  if (!player.trinityUsed && ['攻', '守', '游'].every((stance) => player.stancesPlayed.has(stance))) {
    player.trinityUsed = true;
    player.temporaryMana = true;
    player.mana = Math.min(manaCeiling(player), player.mana + 1);
    log(state, '三势归一：攻、守、游齐备，抽一张牌并得一点临时内力。', 'Three Stances unite: draw a card and gain one temporary Qi.');
    drawCards(state, side, 1);
  }
  return { ok: true };
}

function resolveCardAbility(state, side, card, targetId) {
  if (!card.ability) return;
  applyAbility(state, side, card.ability, targetId, card.name);
}

function applyAbility(state, side, ability, targetId, sourceName = '门派绝学') {
  const player = getPlayer(state, side);
  const enemy = getOpponent(state, side);
  const target = targetId === 'enemyHero'
    ? { kind: 'hero', side: otherSide(side) }
    : enemy.field.find((unit) => unit.instanceId === targetId);
  switch (ability.kind) {
    case 'damageEnemy':
      if (target?.kind === 'hero') damageHero(state, otherSide(side), ability.value, sourceName, true);
      else if (target) damageUnit(state, target, ability.value, sourceName);
      else log(state, `「${sourceName}」没有可选的敌方侠客，招式落空。`, `${sourceName} finds no enemy fighter; the strike misses.`);
      break;
    case 'poisonEnemy':
      if (target?.kind === 'hero') {
        enemy.poisonStacks += ability.value;
        visual(state, 'poison', { side: otherSide(side), unitId: 'hero' });
        log(state, `「${sourceName}」使无名客中毒 ${ability.value} 层。`, `${sourceName} poisons the Stranger for ${ability.value} stack${ability.value === 1 ? '' : 's'}.`);
      } else if (target) {
        target.poisonStacks += ability.value;
        visual(state, 'poison', { side: otherSide(side), unitId: target.instanceId });
        log(state, `「${sourceName}」使「${target.name}」中毒 ${ability.value} 层。`, `${sourceName} poisons ${target.english} for ${ability.value} stack${ability.value === 1 ? '' : 's'}.`);
      } else {
        log(state, `「${sourceName}」没有可选的敌方目标，毒针失了准头。`, `${sourceName} has no valid enemy target; the poison misses.`);
      }
      break;
    case 'sealEnemy': {
      const sealed = enemy.field.find((unit) => unit.instanceId === targetId);
      if (sealed) {
        sealed.sealedTurns = Math.max(sealed.sealedTurns, ability.value);
        visual(state, 'seal', { side: otherSide(side), unitId: sealed.instanceId });
        log(state, `「${sealed.name}」被封穴，下一回合不能出招。`, `${sealed.english} is sealed and cannot attack on its next turn.`);
      } else {
        log(state, `没有可封穴的敌方侠客，「${sourceName}」未能锁定目标。`, `${sourceName} finds no enemy fighter to seal.`);
      }
      break;
    }
    case 'healHero':
      healHero(state, side, ability.value, sourceName);
      break;
    case 'healAndDraw':
      healHero(state, side, ability.value, sourceName);
      drawCards(state, side, 1);
      break;
    case 'draw':
      drawCards(state, side, ability.value);
      break;
    case 'manaAndDraw': {
      const before = player.mana;
      player.mana = Math.min(manaCeiling(player), player.mana + ability.value);
      log(state, `「${sourceName}」回内力 ${player.mana - before} 点。`, `${sourceName} restores ${player.mana - before} Qi.`);
      drawCards(state, side, 1);
      break;
    }
    case 'buffAlly': {
      const ally = player.field.find((unit) => unit.instanceId === targetId);
      if (ally) {
        ally.maxHealth += ability.value;
        ally.health += ability.value;
        log(state, `「${ally.name}」气血上限与当前气血各增加 ${ability.value}。`, `${ally.english} gains ${ability.value} maximum and current health.`);
      } else {
        log(state, `没有友方侠客，「${sourceName}」无法施展护持。`, `${sourceName} finds no allied fighter to strengthen.`);
      }
      break;
    }
    default:
      throw new Error(`Unknown card ability: ${ability.kind}`);
  }
}

function triggerFactionTechnique(state, side, faction) {
  const player = getPlayer(state, side);
  const enemy = getOpponent(state, side);
  visual(state, 'ultimate', { side, faction });
  if (faction === '剑宗') {
    if (enemy.field.length) {
      const target = enemy.field[Math.floor(Math.random() * enemy.field.length)];
      log(state, '剑宗小绝学：剑气随机袭向一名敌方侠客。', 'Sword School art: a random enemy fighter is struck by sword qi.');
      damageUnit(state, target, 2, '剑宗小绝学');
    } else {
      log(state, '剑宗小绝学：敌方无人挡剑，剑气直取本体。', 'Sword School art: no fighter stands in the way; the enemy hero is struck.');
      damageHero(state, otherSide(side), 1, '剑宗小绝学', true);
    }
  } else if (faction === '唐门') {
    if (enemy.field.length) {
      const target = enemy.field[Math.floor(Math.random() * enemy.field.length)];
      target.poisonStacks += 2;
      visual(state, 'poison', { side: otherSide(side), unitId: target.instanceId });
      log(state, `唐门小绝学：「${target.name}」再添两层毒。`, `Tangmen art adds two poison stacks to ${target.english}.`);
    } else {
      log(state, '唐门小绝学：敌阵无人，未能对侠客施毒。', 'Tangmen art finds no enemy fighter to poison.');
    }
  } else if (faction === '药王谷') {
    healHero(state, side, 2, '药王谷小绝学');
    const target = [...player.field].sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth)[0];
    if (target) applyAbility(state, side, { kind: 'buffAlly', value: 2 }, target.instanceId, '药王谷小绝学');
    else log(state, '药王谷小绝学：本体回春，场上暂无侠客可护持。', 'Medicine Valley art heals its hero; no allied fighter is present to strengthen.');
  } else {
    log(state, '中立牌无门派小绝学。', 'Neutral cards have no school-specific third-combo art.');
  }
}

export function canAttack(state, side, unit) {
  if (state.winner || state.activeSide !== side || unit.attacked || unit.sealedThisTurn) return false;
  const swift = unit.keywords.includes('疾风');
  return swift || unit.summonedTurn < state.turnNumber;
}

export function attack(state, side, attackerId, targetId) {
  if (state.winner || state.activeSide !== side) return { ok: false, reason: '现在不是你的回合。' };
  const player = getPlayer(state, side);
  const enemy = getOpponent(state, side);
  const isHero = attackerId === 'hero';
  const attacker = isHero ? null : player.field.find((unit) => unit.instanceId === attackerId);
  if (isHero) {
    if (!player.weapon) return { ok: false, reason: '没有装备武器，主角不能攻击。' };
    if (player.heroAttacked) return { ok: false, reason: '主角本回合已经攻击过。' };
  } else if (!attacker || !canAttack(state, side, attacker)) {
    return { ok: false, reason: '这名侠客现在不能出招。' };
  }

  const guards = enemy.field.filter((unit) => unit.keywords.includes('守山'));
  const targetUnit = enemy.field.find((unit) => unit.instanceId === targetId);
  const targetsHero = targetId === 'enemyHero';
  if (targetsHero && guards.length) return { ok: false, reason: '敌方有守山侠客，必须先打守山。' };
  if (!targetsHero && !targetUnit) return { ok: false, reason: '请选一个有效的敌方目标。' };
  visual(state, 'attack', { side, attackerId, targetId });

  if (isHero) {
    const heroAttack = player.weapon.attack;
    player.heroAttacked = true;
    if (targetsHero) {
      damageHero(state, otherSide(side), heroAttack, '主角攻击', true);
      log(state, `主角持「${player.weapon.name}」直击本体，造成 ${heroAttack} 点伤害。`, `The hero strikes with ${player.weapon.english} for ${heroAttack} damage.`);
    } else {
      const counterAttack = targetUnit.attack;
      damageUnit(state, targetUnit, heroAttack, '主角攻击');
      if (!state.winner) damageHero(state, side, counterAttack, `${targetUnit.name}反击`, true);
      log(state, `主角持「${player.weapon.name}」攻击「${targetUnit.name}」，并承受反击。`, `The hero attacks ${targetUnit.english} with ${player.weapon.english} and takes its counterattack.`);
    }
    if (player.weapon.healOnAttack) healHero(state, side, player.weapon.healOnAttack, '药王谷兵刃');
    wearWeapon(state, side);
  } else if (targetsHero) {
    const attackDamage = attacker.attack;
    damageHero(state, otherSide(side), attackDamage, attacker.name, true);
    attacker.attacked = true;
    if (!state.winner && attacker.stance === '攻' && player.field.includes(attacker)) {
      attacker.attack += 1;
      attacker.recoilNextTurn = true;
      log(state, `攻势「${attacker.name}」得势，攻击 +1；下回合开始承受一点反震。`, `${attacker.english} gains one attack; it will suffer one recoil at the start of its next turn.`);
    }
    log(state, `「${attacker.name}」直击敌方本体，造成 ${attackDamage} 点伤害。`, `${attacker.english} strikes the enemy hero directly for ${attackDamage} damage.`);
  } else {
    const damage = attacker.attack;
    const counterAttack = targetUnit.attack;
    damageUnit(state, targetUnit, damage, attacker.name);
    if (!state.winner && player.field.includes(attacker)) damageUnit(state, attacker, counterAttack, targetUnit.name);
    attacker.attacked = true;
    if (!state.winner && attacker.health > 0 && attacker.stance === '攻') {
      attacker.attack += 1;
      attacker.recoilNextTurn = true;
      log(state, `攻势「${attacker.name}」得势，攻击 +1；下回合开始承受一点反震。`, `${attacker.english} gains one attack; it will suffer one recoil at the start of its next turn.`);
    }
    log(state, `「${attacker.name}」与「${targetUnit.name}」交锋，各自承受对方攻击。`, `${attacker.english} and ${targetUnit.english} exchange blows.`);
  }
  checkWinner(state);
  return { ok: true };
}

function wearWeapon(state, side) {
  const player = getPlayer(state, side);
  if (!player.weapon) return;
  player.weapon.durability -= 1;
  if (player.weapon.durability <= 0) {
    log(state, `「${player.weapon.name}」耐久耗尽，兵刃碎裂。`, `${player.weapon.english} breaks as its durability reaches zero.`);
    player.weapon = null;
  } else {
    log(state, `武器耐久降至 ${player.weapon.durability}。`, `Weapon durability falls to ${player.weapon.durability}.`);
  }
}

function damageUnit(state, unit, amount, source) {
  if (!unit || amount <= 0) return;
  const player = SIDES.map((side) => getPlayer(state, side)).find((candidate) => candidate.field.includes(unit));
  if (!player) return;
  let damage = amount;
  if (unit.stance === '守' && !unit.hasTakenDamage) {
    unit.hasTakenDamage = true;
    damage = Math.max(0, damage - 1);
    log(state, `守势「${unit.name}」首次受伤，伤害减一。`, `Guarding ${unit.english} reduces its first damage by one.`);
  }
  unit.health -= damage;
  visual(state, 'unitDamage', { side: player.side, unitId: unit.instanceId, amount: damage });
  log(state, `「${unit.name}」承受 ${damage} 点伤害，气血 ${Math.max(0, unit.health)} / ${unit.maxHealth}。`, `${unit.english} takes ${damage} damage from ${englishName(source)} (${Math.max(0, unit.health)}/${unit.maxHealth} health).`);
  if (unit.health <= 0) removeUnit(state, player.side, unit);
}

function removeUnit(state, side, unit) {
  const owner = getPlayer(state, side);
  owner.field = owner.field.filter((entry) => entry.instanceId !== unit.instanceId);
  log(state, `「${unit.name}」退场。`, `${unit.english} leaves the field.`);
  visual(state, 'death', { side, unitId: unit.instanceId });
  const card = CARD_BY_ID.get(unit.cardId);
  if (card?.keywords.includes('亡语')) {
    log(state, `亡语：${sideName(side)}承接「${unit.name}」留下的余音。`, `Last Word: ${ENGLISH_SIDES[side]} carries on ${unit.english}'s final echo.`);
    drawCards(state, side, 1);
  }
}

function damageHero(state, side, amount, source, direct = false) {
  const player = getPlayer(state, side);
  if (amount <= 0 || state.winner) return 0;
  let damage = amount;
  if (direct) {
    const guards = player.field.filter((unit) => unit.stance === '守').length;
    const reduction = Math.min(guards, 2 - player.directShieldSpent, damage);
    if (reduction > 0) {
      damage -= reduction;
      player.directShieldSpent += reduction;
      log(state, `守势护体挡下 ${reduction} 点本体直伤（本回合已挡 ${player.directShieldSpent}/2）。`, `Guarding stances block ${reduction} direct damage (${player.directShieldSpent}/2 this turn).`);
    }
  }
  player.health = Math.max(0, player.health - damage);
  visual(state, 'heroDamage', { side, amount: damage });
  log(state, `${sideName(side)}受「${source}」影响，损失 ${damage} 点气血，剩余 ${player.health}。`, `${ENGLISH_SIDES[side]} takes ${damage} damage from ${englishName(source)}; ${player.health} health remains.`);
  checkWinner(state);
  return damage;
}

function healHero(state, side, amount, source) {
  const player = getPlayer(state, side);
  const before = player.health;
  player.health = Math.min(player.maxHealth, player.health + amount);
  if (player.health > before) visual(state, 'heal', { side, amount: player.health - before });
  log(state, `「${source}」回春：气血 ${before}→${player.health}。`, `${source} restores health from ${before} to ${player.health}.`);
}

function drawCards(state, side, count) {
  const player = getPlayer(state, side);
  for (let i = 0; i < count && !state.winner; i += 1) {
    const cardId = player.deck.pop();
    if (!cardId) {
      player.fatigue += 1;
      log(state, `牌库已空，疲劳伤害递增至 ${player.fatigue}。`, `The deck is empty; fatigue rises to ${player.fatigue}.`);
      damageHero(state, side, player.fatigue, '疲劳', false);
      continue;
    }
    const card = CARD_BY_ID.get(cardId);
    if (player.hand.length >= HAND_LIMIT) {
      log(state, `手牌已满，「${card.name}」未能入手。`, `The hand is full; ${card.english} is burned.`);
      continue;
    }
    player.hand.push({ ...card, instanceId: `card-${state.nextUnitId++}` });
    visual(state, 'draw', { side });
    if (side === 'player') log(state, `${sideName(side)}抽到「${card.name}」。`, `${ENGLISH_SIDES[side]} draws ${card.english}.`);
    else log(state, '无名客摸一张牌。', `${ENGLISH_SIDES[side]} draws a card.`);
  }
}

function manaCeiling(player) {
  return player.maxMana + (player.temporaryMana ? 1 : 0);
}

function startTurn(state, side) {
  if (state.winner) return;
  const player = getPlayer(state, side);
  state.activeSide = side;
  state.turnNumber += 1;
  if (side === 'player') state.round += 1;
  player.maxMana = Math.min(10, player.maxMana + 1);
  player.mana = player.maxMana;
  player.temporaryMana = false;
  player.heroAttacked = false;
  player.stancesPlayed.clear();
  player.trinityUsed = false;
  player.directShieldSpent = 0;
  for (const unit of [...player.field]) {
    unit.attacked = false;
    unit.sealedThisTurn = unit.sealedTurns > 0;
    if (unit.poisonStacks > 0) {
      const poison = unit.poisonStacks;
      damageUnit(state, unit, poison, '毒发');
      unit.poisonStacks = Math.max(0, unit.poisonStacks - 1);
      log(state, `「${unit.name}」毒层递减至 ${unit.poisonStacks}。`, `${unit.english}'s poison fades to ${unit.poisonStacks} stack${unit.poisonStacks === 1 ? '' : 's'}.`);
    }
    if (unit.recoilNextTurn && player.field.includes(unit)) {
      unit.recoilNextTurn = false;
      damageUnit(state, unit, 1, '攻势反震');
      log(state, `攻势侠客「${unit.name}」受一点反震。`, `Attacking-stance ${unit.english} suffers one recoil damage.`);
    }
  }
  if (player.poisonStacks > 0 && !state.winner) {
    const poison = player.poisonStacks;
    damageHero(state, side, poison, '毒发', false);
    player.poisonStacks = Math.max(0, player.poisonStacks - 1);
    log(state, `${sideName(side)}毒层递减至 ${player.poisonStacks}。`, `${ENGLISH_SIDES[side]}'s poison fades to ${player.poisonStacks} stack${player.poisonStacks === 1 ? '' : 's'}.`);
  }
  if (state.winner) return;
  log(state, `${sideName(side)}开始第 ${side === 'player' ? state.round : Math.ceil(state.turnNumber / 2)} 回合，内力上限升至 ${player.maxMana} 并回满。`, `${ENGLISH_SIDES[side]} begins a turn; Qi capacity rises to ${player.maxMana} and refills.`);
  drawCards(state, side, 1);
}

export function endTurn(state, side) {
  if (state.winner || state.activeSide !== side) return { ok: false, reason: '现在不能结束回合。' };
  const player = getPlayer(state, side);
  for (const unit of player.field) {
    if (unit.sealedTurns > 0) unit.sealedTurns -= 1;
    unit.sealedThisTurn = false;
  }
  player.comboFaction = null;
  player.comboCount = 0;
  player.comboDiscountReady = false;
  player.stancesPlayed.clear();
  player.trinityUsed = false;
  log(state, `${sideName(side)}收势，连招归零。`, `${ENGLISH_SIDES[side]} ends the turn; the combo chain resets.`);
  startTurn(state, otherSide(side));
  return { ok: true };
}

export function canUseFactionUltimate(state, side) {
  const player = getPlayer(state, side);
  if (state.winner || state.activeSide !== side) return { ok: false, reason: '现在不是你的回合。' };
  if (player.faction === '中立') return { ok: false, reason: '中立牌没有门派绝学。' };
  if (player.ultimateUses >= 2) return { ok: false, reason: '本局两次绝学已用尽。' };
  const requiredCombo = 3 + player.ultimateUses;
  if (player.comboFaction !== player.faction || player.comboCount < requiredCombo) {
    return { ok: false, reason: `同门连招达到 ${requiredCombo} 才能解锁绝学。` };
  }
  const cost = 2 + player.ultimateUses * 2;
  if (player.mana < cost) return { ok: false, reason: `绝学需要 ${cost} 点内力，还差 ${cost - player.mana} 点。` };
  return { ok: true, cost, usesLeft: 2 - player.ultimateUses };
}

export function useFactionUltimate(state, side) {
  const check = canUseFactionUltimate(state, side);
  if (!check.ok) return check;
  const player = getPlayer(state, side);
  const enemy = getOpponent(state, side);
  const useNumber = player.ultimateUses + 1;
  player.mana -= check.cost;
  player.ultimateUses = useNumber;
  visual(state, 'ultimate', { side, faction: player.faction, major: true });
  log(state,
    `${sideName(side)}耗费 ${check.cost} 点内力，施展第 ${useNumber} 次「${player.faction}绝学」。`,
    `${ENGLISH_SIDES[side]} spends ${check.cost} Qi on the ${useNumber === 2 ? 'second' : 'first'} ${ENGLISH_FACTIONS[player.faction]} ultimate.`);

  if (player.faction === '剑宗') {
    const target = [...enemy.field].sort((a, b) => (b.attack * 2 + b.health) - (a.attack * 2 + a.health))[0];
    if (target) damageUnit(state, target, 3, '剑宗绝学');
    else damageHero(state, otherSide(side), 2, '剑宗绝学', true);
  } else if (player.faction === '唐门') {
    const target = [...enemy.field].sort((a, b) => (b.attack * 2 + b.health) - (a.attack * 2 + a.health))[0];
    if (target) {
      target.poisonStacks += 3;
      visual(state, 'poison', { side: otherSide(side), unitId: target.instanceId });
      log(state, `唐门绝学：对「${target.name}」施加三层毒。`, `Tangmen's ultimate adds three poison stacks to ${target.english}.`);
    } else {
      const before = enemy.poisonStacks;
      enemy.poisonStacks += 3;
      visual(state, 'poison', { side: otherSide(side), unitId: 'hero' });
      log(state, `敌阵无人，唐门绝学令无名客中毒三层（${before}→${enemy.poisonStacks}）。`, `With no fighters to target, Tangmen's ultimate poisons the enemy hero for three stacks.`);
    }
  } else {
    healHero(state, side, 4, '药王谷绝学');
    const target = [...player.field].sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth)[0];
    if (target) applyAbility(state, side, { kind: 'buffAlly', value: 3 }, target.instanceId, '药王谷绝学');
    else {
      log(state, '场上没有友方侠客，药王谷绝学改为抽一张牌。', 'With no allied fighter present, Medicine Valley draws a card instead.');
      drawCards(state, side, 1);
    }
  }
  return { ok: true, cost: check.cost, usesLeft: 2 - useNumber };
}

export function concede(state, side) {
  if (state.winner || !SIDES.includes(side)) return { ok: false, reason: '此局已经结束。' };
  state.winner = otherSide(side);
  visual(state, side === 'player' ? 'defeat' : 'victory');
  log(state, `${sideName(side)}认输，${sideName(state.winner)}胜出。`, `${ENGLISH_SIDES[side]} concedes; ${ENGLISH_SIDES[state.winner]} wins.`);
  return { ok: true };
}

function checkWinner(state) {
  const playerDead = getPlayer(state, 'player').health <= 0;
  const enemyDead = getPlayer(state, 'enemy').health <= 0;
  if (!playerDead && !enemyDead) return;
  if (playerDead && enemyDead) {
    state.winner = 'draw';
    visual(state, 'drawGame');
    log(state, '兩方氣血同時歸零，此局平手。', 'Both heroes fall together; the duel is a draw.');
  } else {
    state.winner = playerDead ? 'enemy' : 'player';
    visual(state, state.winner === 'player' ? 'victory' : 'defeat');
    const winner = getPlayer(state, state.winner);
    log(state, `${sideName(state.winner)}胜出，江湖暂歇。`, `${ENGLISH_SIDES[state.winner]} wins the duel.`);
  }
}

export function hasGuard(state, side) {
  return getPlayer(state, side).field.some((unit) => unit.keywords.includes('守山'));
}

export function getAffordableCost(state, side, card) {
  const player = getPlayer(state, side);
  return Math.max(0, card.cost - (player.comboDiscountReady && player.comboFaction === card.faction ? 1 : 0));
}

export function availableTargetsForAbility(state, side, card) {
  return possibleTargets(state, side, card);
}

export function canAttackHero(state, side) {
  const player = getPlayer(state, side);
  return state.activeSide === side && Boolean(player.weapon) && !player.heroAttacked;
}

export function getOtherSide(side) {
  return otherSide(side);
}

export function emitAiLog(state, zh, en) {
  log(state, zh, en, 'ai');
}
