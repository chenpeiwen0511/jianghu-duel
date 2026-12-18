import {
  attack,
  availableTargetsForAbility,
  canAttack,
  canAttackHero,
  canPlayCard,
  canUseFactionUltimate,
  emitAiLog,
  endTurn,
  getAffordableCost,
  getOpponent,
  getPlayer,
  hasGuard,
  playCard,
  useFactionUltimate,
} from './engine.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_CARD_ACTIONS = 12;
const MAX_ATTACK_ACTIONS = 6;

function threat(unit) {
  return unit.attack * 1.7 + unit.health * 0.35
    + (unit.keywords?.includes('守山') ? 3 : 0)
    + (unit.keywords?.includes('毒') ? 1.2 : 0)
    + (unit.stance === '攻' ? 0.5 : 0);
}

function directDamage(state, targetSide, amount) {
  const target = getPlayer(state, targetSide);
  const guarding = target.field.filter((unit) => unit.stance === '守').length;
  const remainingReduction = Math.max(0, 2 - target.directShieldSpent);
  return amount - Math.min(amount, guarding, remainingReduction);
}

function normalTarget(state, card) {
  const enemy = getOpponent(state, 'enemy');
  const player = getPlayer(state, 'enemy');
  const ability = card.ability;
  if (!ability?.target) return null;
  if (ability.kind === 'buffAlly') {
    const target = [...player.field]
      .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth)[0];
    return target?.instanceId ?? null;
  }
  if (ability.kind === 'damageEnemy') {
    const kill = [...enemy.field]
      .filter((unit) => unit.health <= ability.value - (unit.stance === '守' && !unit.hasTakenDamage ? 1 : 0))
      .sort((a, b) => threat(b) - threat(a))[0];
    if (kill) return kill.instanceId;
    if (enemy.health <= directDamage(state, 'player', ability.value) && !hasGuard(state, 'player')) return 'enemyHero';
  }
  if (ability.kind === 'sealEnemy') {
    const target = [...enemy.field]
      .filter((unit) => !unit.sealedTurns)
      .sort((a, b) => threat(b) - threat(a))[0];
    return target?.instanceId ?? enemy.field[0]?.instanceId ?? null;
  }
  if (ability.kind === 'poisonEnemy') {
    const target = [...enemy.field]
      .filter((unit) => unit.health > 0)
      .sort((a, b) => (threat(b) + b.poisonStacks) - (threat(a) + a.poisonStacks))[0];
    if (target && (target.health <= ability.value || target.poisonStacks === 0)) return target.instanceId;
    if (!hasGuard(state, 'player')) return 'enemyHero';
    return target?.instanceId ?? null;
  }
  if (ability.target === 'unit' || ability.target === 'any') {
    return [...enemy.field].sort((a, b) => threat(b) - threat(a))[0]?.instanceId
      ?? (ability.target === 'any' ? 'enemyHero' : null);
  }
  return null;
}

function normalCardValue(state, card) {
  const enemy = getOpponent(state, 'enemy');
  const own = getPlayer(state, 'enemy');
  const cost = getAffordableCost(state, 'enemy', card);
  const curve = cost * 2.2 + (card.type === '侠客' ? 1.4 : 0);
  const combo = own.comboFaction === card.faction ? 2 : 0;
  const removal = card.ability?.kind === 'damageEnemy'
    ? Math.max(0, ...enemy.field.map((unit) => unit.health <= card.ability.value ? threat(unit) : 0))
    : 0;
  const healing = ['healHero', 'healAndDraw'].includes(card.ability?.kind)
    ? (30 - own.health) * 0.32
    : 0;
  const draw = card.ability?.kind === 'draw' || card.ability?.kind === 'healAndDraw' ? 1.1 : 0;
  const bonus = card.keywords.includes('守山') && hasGuard(state, 'player') ? 2 : 0;
  return curve + combo + removal + healing + draw + bonus;
}

function abilityTargetScore(state, card, targetId) {
  const ability = card.ability;
  const enemy = getOpponent(state, 'enemy');
  const own = getPlayer(state, 'enemy');
  if (!ability || targetId == null) return 0;
  const target = enemy.field.find((unit) => unit.instanceId === targetId);
  if (ability.kind === 'buffAlly') {
    const ally = own.field.find((unit) => unit.instanceId === targetId);
    return ally ? Math.max(0, ally.maxHealth - ally.health) * 0.8 + threat(ally) * 0.15 : 0;
  }
  if (targetId === 'enemyHero') {
    if (ability.kind === 'damageEnemy') {
      const damage = directDamage(state, 'player', ability.value);
      return damage >= enemy.health ? 100 : damage * 0.8 + (enemy.health <= 5 ? 2 : 0);
    }
    if (ability.kind === 'poisonEnemy') {
      const stackValue = ability.value * Math.min(3, Math.max(1, enemy.health)) * 0.55;
      return stackValue + (enemy.health <= ability.value ? 3 : 0);
    }
    return 0;
  }
  if (!target) return 0;
  if (ability.kind === 'damageEnemy') {
    const effectiveDamage = ability.value - (target.stance === '守' && !target.hasTakenDamage ? 1 : 0);
    const killed = effectiveDamage >= target.health;
    return (killed ? threat(target) * 1.8 + 4 : Math.min(effectiveDamage, target.health) * 0.65)
      + (target.attack >= 4 ? 1.5 : 0);
  }
  if (ability.kind === 'poisonEnemy') {
    const stacks = target.poisonStacks ?? 0;
    const totalStacks = stacks + ability.value;
    const futureDamage = [totalStacks, Math.max(0, totalStacks - 1), Math.max(0, totalStacks - 2)]
      .reduce((sum, tick) => sum + tick, 0);
    const kills = futureDamage >= target.health;
    return (kills ? threat(target) * 1.45 + 3 : Math.min(futureDamage, target.health) * 0.8)
      + (stacks === 0 ? 1.5 : 0);
  }
  if (ability.kind === 'sealEnemy') {
    return target.sealedTurns ? 0 : threat(target) * (target.attacked ? 0.8 : 0.55) + 1;
  }
  return 0;
}

function masterTargets(state, card) {
  const legal = availableTargetsForAbility(state, 'enemy', card);
  if (!legal.length) return null;
  return legal
    .map((targetId) => ({ targetId, score: abilityTargetScore(state, card, targetId) }))
    .sort((a, b) => b.score - a.score)[0].targetId;
}

function masterCardValue(state, card) {
  const own = getPlayer(state, 'enemy');
  const enemy = getOpponent(state, 'enemy');
  const cost = getAffordableCost(state, 'enemy', card);
  let score = card.type === '侠客'
    ? card.attack * 1.25 + card.health * 0.8 + (card.keywords.includes('守山') ? 2.5 : 0)
    : card.type === '武器'
      ? card.attack * 1.3 + card.health * 0.55
      : 0;

  const abilityTargets = availableTargetsForAbility(state, 'enemy', card);
  const bestAbility = abilityTargets.length
    ? Math.max(...abilityTargets.map((targetId) => abilityTargetScore(state, card, targetId)))
    : 0;
  if (card.ability?.kind === 'damageEnemy' && bestAbility < 3) {
    score -= card.type === '侠客' ? 1.5 : 5;
  } else {
    score += bestAbility;
  }
  if (['healHero', 'healAndDraw'].includes(card.ability?.kind)) {
    score += Math.min(card.ability.value, own.maxHealth - own.health) * 0.9;
  }
  if (card.ability?.kind === 'draw' || card.ability?.kind === 'healAndDraw') score += 2.4;
  if (card.ability?.kind === 'manaAndDraw') score += 3.2;
  if (card.keywords.includes('守山') && enemy.field.some((unit) => canAttack(state, 'player', unit))) score += 2;

  const sameFaction = own.comboFaction === card.faction;
  const nextCombo = sameFaction ? own.comboCount + 1 : 1;
  if (sameFaction) score += 1.2;
  if (nextCombo === 2) score += 2.5;
  if (nextCombo === 3) score += 5.5;
  if (nextCombo >= 4) score += 4;
  if (own.comboDiscountReady && sameFaction) score += 2.5;

  const stanceSet = own.stancesPlayed instanceof Set ? own.stancesPlayed : new Set();
  const hasStance = stanceSet.has(card.stance);
  if (!own.trinityUsed && !hasStance) {
    const progress = stanceSet.size;
    score += progress >= 2 ? 5 : progress === 1 ? 2.2 : 0.7;
  }

  if (card.type === '武器' && own.weapon) {
    score -= own.weapon.durability > 1 ? 2 : 0.5;
  }
  return score - cost * 0.3;
}

function selectPlayableCard(state, difficulty) {
  const player = getPlayer(state, 'enemy');
  let candidates = player.hand
    .map((card) => ({ card, check: canPlayCard(state, 'enemy', card.instanceId) }))
    .filter(({ check }) => check.ok);
  if (difficulty === 'simple') {
    if (!candidates.length) return null;
    if (candidates.length > 1 && Math.random() < 0.1) {
      candidates.sort((a, b) => normalCardValue(state, a.card) - normalCardValue(state, b.card));
      return { card: candidates[0].card, suboptimal: true };
    }
    return { card: candidates[Math.floor(Math.random() * candidates.length)].card, suboptimal: false };
  }
  if (difficulty === 'master') {
    candidates = candidates.filter(({ card }) => {
      if (!['damageEnemy', 'sealEnemy'].includes(card.ability?.kind) || card.type === '侠客') return true;
      const legalTargets = availableTargetsForAbility(state, 'enemy', card);
      const minimumValue = card.ability.kind === 'damageEnemy' ? 3 : 1;
      return legalTargets.some((targetId) => abilityTargetScore(state, card, targetId) >= minimumValue);
    });
  }
  candidates.sort((a, b) => (difficulty === 'master'
    ? masterCardValue(state, b.card) - masterCardValue(state, a.card)
    : normalCardValue(state, b.card) - normalCardValue(state, a.card)));
  return candidates[0] ? { card: candidates[0].card, suboptimal: false } : null;
}

function chooseCardTarget(state, card, difficulty) {
  const legal = availableTargetsForAbility(state, 'enemy', card);
  if (!legal.length) return null;
  if (difficulty === 'simple') return legal[Math.floor(Math.random() * legal.length)];
  if (difficulty === 'master') return masterTargets(state, card);
  return normalTarget(state, card);
}

function normalAttackTarget(state, attacker, isHero = false) {
  const enemy = getOpponent(state, 'enemy');
  const guards = enemy.field.filter((unit) => unit.keywords.includes('守山'));
  const targets = guards.length ? guards : enemy.field;
  const attackValue = isHero ? getPlayer(state, 'enemy').weapon.attack : attacker.attack;
  if (!guards.length && enemy.health <= directDamage(state, 'player', attackValue)) return 'enemyHero';
  const candidates = targets.map((unit) => {
    const effectiveDamage = attackValue - (unit.stance === '守' && !unit.hasTakenDamage ? 1 : 0);
    const kill = effectiveDamage >= unit.health;
    const attackerHealth = isHero ? Infinity : attacker.health;
    const counterWillKill = unit.attack >= attackerHealth;
    const exchange = (kill ? 3.2 : 0) + threat(unit) * (kill ? 0.72 : 0.18)
      - (counterWillKill ? threat(attacker) * 0.7 : 0)
      + (guards.length ? 5 : 0);
    return { unit, score: exchange };
  }).sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (best && (guards.length || best.unit.health <= attackValue - (best.unit.stance === '守' && !best.unit.hasTakenDamage ? 1 : 0) || best.score >= 3.1)) return best.unit.instanceId;
  return guards.length ? best?.unit.instanceId : 'enemyHero';
}

function masterAttackTarget(state, attacker, isHero = false) {
  const own = getPlayer(state, 'enemy');
  const enemy = getOpponent(state, 'enemy');
  const attackValue = isHero ? own.weapon.attack : attacker.attack;
  const guards = enemy.field.filter((unit) => unit.keywords.includes('守山'));
  if (!guards.length) {
    const availableDamage = (isHero ? attackValue : 0)
      + own.field.filter((unit) => canAttack(state, 'enemy', unit))
        .reduce((sum, unit) => sum + unit.attack, 0)
      + (canAttackHero(state, 'enemy') && !isHero ? own.weapon.attack : 0);
    if (directDamage(state, 'player', availableDamage) >= enemy.health) return 'enemyHero';
  }
  if (!guards.length && enemy.health <= directDamage(state, 'player', attackValue)) return 'enemyHero';
  const candidates = guards.length ? guards : enemy.field;
  let bestTarget = 'enemyHero';
  let bestScore = guards.length ? -Infinity : attackValue * 1.15;
  for (const unit of candidates) {
    const effectiveDamage = attackValue - (unit.stance === '守' && !unit.hasTakenDamage ? 1 : 0);
    const killed = effectiveDamage >= unit.health;
    const attackerHealth = isHero ? Infinity : attacker.health;
    const counterKills = unit.attack >= attackerHealth;
    const weaponWear = isHero && own.weapon
      ? (own.weapon.durability <= 1 ? 2.5 : 0.8)
      : 0;
    const score = (killed ? threat(unit) * 1.25 + 3 : effectiveDamage * 0.35)
      + (guards.length ? 7 : 0)
      - (counterKills ? threat(attacker) * 0.85 : 0)
      - (isHero ? unit.attack * 0.55 + weaponWear : 0);
    if (score > bestScore) {
      bestScore = score;
      bestTarget = unit.instanceId;
    }
  }
  return bestTarget;
}

function simpleAttackTarget(state) {
  const enemy = getOpponent(state, 'enemy');
  const guards = enemy.field.filter((unit) => unit.keywords.includes('守山'));
  if (guards.length) return guards[Math.floor(Math.random() * guards.length)].instanceId;
  return 'enemyHero';
}

function attackTarget(state, attacker, isHero, difficulty) {
  if (difficulty === 'simple') return simpleAttackTarget(state);
  if (difficulty === 'master') return masterAttackTarget(state, attacker, isHero);
  return normalAttackTarget(state, attacker, isHero);
}

async function doAttacks(state, onUpdate, difficulty) {
  const player = getPlayer(state, 'enemy');
  let actions = 0;
  for (const unit of [...player.field]) {
    if (actions >= MAX_ATTACK_ACTIONS || state.winner || state.activeSide !== 'enemy') break;
    if (!canAttack(state, 'enemy', unit)) continue;
    const targetId = attackTarget(state, unit, false, difficulty);
    const target = targetId === 'enemyHero'
      ? null
      : getOpponent(state, 'enemy').field.find((entry) => entry.instanceId === targetId);
    const intent = target
      ? `Attack ${target.english}${target.keywords.includes('守山') ? ' to clear the guard' : ' for a favorable trade'}.`
      : 'Attack the opposing hero to deal direct damage.';
    emitAiLog(state, `AI攻击意图：${intent}`, `AI attack intent: ${intent}`);
    const result = attack(state, 'enemy', unit.instanceId, targetId);
    if (result.ok) {
      actions += 1;
      onUpdate();
      await wait(340);
    } else {
      emitAiLog(state, `AI放弃攻击：${result.reason}`, `AI skips this attack: ${result.reason}`);
    }
  }

  if (actions < MAX_ATTACK_ACTIONS && !state.winner && state.activeSide === 'enemy' && canAttackHero(state, 'enemy')) {
    const targetId = attackTarget(state, null, true, difficulty);
    const target = targetId === 'enemyHero'
      ? null
      : getOpponent(state, 'enemy').field.find((entry) => entry.instanceId === targetId);
    const intent = target
      ? `Use the weapon on ${target.english}, weighing counterattack and durability.`
      : 'Use the weapon for direct hero damage while preserving the attack for this turn.';
    emitAiLog(state, `AI武器攻击意图：${intent}`, `AI weapon intent: ${intent}`);
    const result = attack(state, 'enemy', 'hero', targetId);
    if (result.ok) {
      onUpdate();
      await wait(340);
    } else {
      emitAiLog(state, `AI放弃武器攻击：${result.reason}`, `AI skips the weapon attack: ${result.reason}`);
    }
  }
}

export async function playAiTurn(state, onUpdate = () => {}) {
  if (state.activeSide !== 'enemy' || state.winner) return;
  const difficulty = ['simple', 'master'].includes(state.difficulty) ? state.difficulty : 'normal';
  const player = getPlayer(state, 'enemy');
  const openingIntent = difficulty === 'simple'
    ? 'Choose affordable cards at random, then favor direct attacks.'
    : difficulty === 'master'
      ? 'Optimize removal, combo and stance progress, and lethal pressure.'
      : 'Follow the mana curve and take favorable trades.';
  emitAiLog(
    state,
    `AI回合意图：${openingIntent}`,
    `AI turn intent (${difficulty}): ${openingIntent}`,
  );
  onUpdate();
  await wait(420);

  let step = 1;
  for (; step <= MAX_CARD_ACTIONS && !state.winner && state.activeSide === 'enemy'; step += 1) {
    const selection = selectPlayableCard(state, difficulty);
    if (!selection) {
      emitAiLog(state, 'AI意图：没有值得打出的合法牌，保留剩余资源。', 'AI intent: no worthwhile legal card; preserve the remaining resources.');
      break;
    }
    const { card, suboptimal } = selection;
    const targetId = chooseCardTarget(state, card, difficulty);
    const cost = getAffordableCost(state, 'enemy', card);
    const intent = difficulty === 'simple'
      ? `${suboptimal ? 'Occasionally choose a lower-value legal play; ' : 'Randomly choose a legal play; '}play ${card.english} for ${cost} Qi.`
      : difficulty === 'master'
        ? `Play ${card.english} for ${cost} Qi to advance value, combo, or stance progress${targetId ? `; target ${targetId === 'enemyHero' ? 'the opposing hero' : 'a legal unit'}` : ''}.`
        : `Play ${card.english} on curve (${cost} cost / ${player.mana} Qi).`;
    emitAiLog(state, `AI第${step}步意图：${intent}`, `AI step ${step} intent: ${intent}`);
    const result = playCard(state, 'enemy', card.instanceId, targetId);
    if (!result.ok) {
      emitAiLog(state, `AI取消出牌：${result.reason}`, `AI cancels the play: ${result.reason}`);
      break;
    }
    onUpdate();
    await wait(430);
  }
  if (step > MAX_CARD_ACTIONS && !state.winner && state.activeSide === 'enemy') {
    emitAiLog(state, 'AI意图：达到本回合出牌上限，转入攻击阶段。', 'AI intent: reached the bounded play limit; proceed to attacks.');
  }

  const ultimate = canUseFactionUltimate(state, 'enemy');
  if (ultimate.ok && !state.winner && state.activeSide === 'enemy') {
    const own = getPlayer(state, 'enemy');
    const enemy = getOpponent(state, 'enemy');
    const bestEnemy = [...enemy.field].sort((a, b) => threat(b) - threat(a))[0];
    const worthMasterUltimate = own.faction === '剑宗'
      ? bestEnemy ? threat(bestEnemy) >= 3 : enemy.health <= 4
      : own.faction === '唐门'
        ? bestEnemy ? bestEnemy.health <= bestEnemy.poisonStacks + 4 : enemy.health <= 6
        : own.health <= own.maxHealth - 3 || own.field.some((unit) => unit.health < unit.maxHealth);
    const shouldUse = difficulty === 'simple'
      ? Math.random() < 0.65
      : difficulty === 'normal' || worthMasterUltimate;
    if (shouldUse) {
      emitAiLog(
        state,
        `AI判断：${difficulty === 'master' ? '收益评估后' : '绝学条件已满足，'}施展${own.faction}绝学（本次 ${ultimate.cost} 点内力）。`,
        `AI decision: ${difficulty === 'master' ? 'after evaluating its value, ' : 'the unlock condition is met; '}use the ${own.faction} ultimate for ${ultimate.cost} Qi.`,
      );
      const result = useFactionUltimate(state, 'enemy');
      if (result.ok) {
        onUpdate();
        await wait(430);
      }
    } else {
      emitAiLog(state, 'AI判断：暂留绝学，等待更有利的时机。', 'AI decision: save the ultimate for a stronger opportunity.');
    }
  }

  if (!state.winner && state.activeSide === 'enemy') await doAttacks(state, onUpdate, difficulty);
  if (!state.winner && state.activeSide === 'enemy') {
    emitAiLog(state, 'AI意图：出牌与攻击已完成，结束回合。', 'AI intent: card plays and attacks are complete; end the turn.');
    endTurn(state, 'enemy');
    onUpdate();
  }
}
