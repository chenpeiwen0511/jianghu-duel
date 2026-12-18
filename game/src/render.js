import {
  canAttack,
  canAttackHero,
  canPlayCard,
  canUseFactionUltimate,
  getAffordableCost,
  getPlayer,
  hasGuard,
} from './engine.js';
import { createCardArt } from './card-art.js';

const KEYWORD_HELP = Object.freeze({
  疾风: '疾风：侠客登场当回合即可攻击。 / Swift Wind: may attack the turn it enters.',
  守山: '守山：敌方必须先攻击此侠客。 / Mountain Guard: enemies must attack this fighter first.',
  连击: '连击：同门派连续出牌可累积连招。 / Combo: consecutive cards from one school build a chain.',
  毒: '毒：在持有者回合开始受到毒伤，随后毒层递减。 / Poison: deals damage at turn start, then fades.',
  封穴: '封穴：目标侠客下回合不能攻击。 / Sealed: the fighter cannot attack next turn.',
  回春: '回春：按牌面效果恢复气血。 / Rejuvenation: restores health as described on the card.',
  破甲: '破甲：击碎护体，造成牌面伤害。 / Armor Break: pierces a guard with the card’s damage.',
  亡语: '亡语：侠客退场时抽一张牌。 / Last Word: draw a card when this fighter leaves.',
});

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character]);

const byId = (id) => document.getElementById(id);

function renderMana(element, player) {
  element.innerHTML = Array.from({ length: player.maxMana }, (_, index) =>
    `<i class="mana-dot${index < player.mana ? ' filled' : ''}"></i>`).join('');
}

function renderUnit(unit, side, options) {
  const { selectedAttacker, pendingTargets, onUnitClick } = options;
  const classes = ['unit-card', side === 'enemy' ? 'enemy-unit' : ''];
  if (side === 'player' && canAttack(options.state, side, unit)) classes.push('can-attack');
  if (selectedAttacker === unit.instanceId) classes.push('selected');
  if (pendingTargets.includes(unit.instanceId)) classes.push('targetable');
  const status = [
    unit.poisonStacks ? `<b title="毒 / Poison">毒${unit.poisonStacks}</b>` : '',
    unit.sealedTurns > 0 || unit.sealedThisTurn ? '<b class="seal-status" title="封穴 / Sealed">穴</b>' : '',
    side === 'player' && canAttack(options.state, side, unit) ? '<b class="ready-status" title="可攻击 / Ready">✦</b>' : '',
  ].join('');
  const attackState = side === 'player' && !canAttack(options.state, side, unit) && unit.summonedTurn === options.state.turnNumber && !unit.keywords.includes('疾风')
    ? ' · 未立稳'
    : '';
  return `<button type="button" class="${classes.join(' ')}" data-unit="${escape(unit.instanceId)}" data-stance="${escape(unit.stance)}" aria-label="${escape(unit.name)}，攻击 ${unit.attack}，气血 ${unit.health}${attackState}">
    <span class="unit-status">${status}</span>
    <span class="unit-faction"><span>${escape(unit.faction)}</span><b class="stance-mark stance-${escape(unit.stance)}">${escape(unit.stance)}</b></span>
    <span class="unit-name">${escape(unit.name)}</span>
    <span class="unit-english">${escape(unit.english)}</span>
    <span class="unit-stats"><span>⚔ ${unit.attack}</span><span>♥ ${Math.max(0, unit.health)} / ${unit.maxHealth}</span></span>
  </button>`;
}

function renderHandCard(state, card, options, index, count) {
  const player = getPlayer(state, 'player');
  const check = canPlayCard(state, 'player', card.instanceId);
  const cost = getAffordableCost(state, 'player', card);
  const playable = state.activeSide === 'player' && check.ok;
  const tutorialLocked = state.mode === 'tutorial' && options.tutorialAllowedCard !== card.id;
  const waiting = options.resolvingAi || state.activeSide !== 'player'
    || Boolean(options.pendingCardId && options.pendingCardId !== card.instanceId)
    || tutorialLocked;
  const deficit = Math.max(0, cost - player.mana);
  const keywords = card.keywords.length
    ? card.keywords.map((keyword) => `<span class="keyword-chip" tabindex="0" title="${escape(KEYWORD_HELP[keyword])}" aria-label="${escape(KEYWORD_HELP[keyword])}">${escape(keyword)}</span>`).join('')
    : '<span class="keyword-none">无关键词</span>';
  const stats = card.type === '法术' ? '法术' : card.type === '武器'
    ? `攻击 ${card.attack} · 耐久 ${card.health}`
    : `攻击 ${card.attack} · 气血 ${card.health}`;
  const classes = ['hand-card'];
  if (playable) classes.push('is-playable');
  if (state.activeSide === 'player' && !check.ok) classes.push('is-unplayable');
  if (options.pendingCardId === card.instanceId) classes.push('is-selected');
  const angle = count > 1 ? ((index / (count - 1)) - 0.5) * Math.min(20, count * 2.2) : 0;
  const disabledReason = deficit > 0 ? `还差 ${deficit} 点内力。 / Need ${deficit} more Qi.`
    : check.ok ? '' : check.reason;
  const label = `${card.name}，${card.english}，费用 ${cost}，${card.effect}${disabledReason ? `，${disabledReason}` : ''}`;
  return `<button type="button" class="${classes.join(' ')}" data-card="${escape(card.instanceId)}" data-card-id="${escape(card.id)}" style="--fan-angle:${angle}deg;--fan-order:${index}" aria-disabled="${String(!playable)}" aria-label="${escape(label)}" title="${escape(disabledReason)}" ${waiting ? 'disabled' : ''} draggable="${String(playable && !waiting)}">
    <span class="card-cost">${cost}${cost !== card.cost ? `<s>${card.cost}</s>` : ''}</span>
    <span class="card-faction">${escape(card.faction)}<b class="stance-mark stance-${escape(card.stance)}">${escape(card.stance)}</b></span>
    ${createCardArt(card)}
    <span class="card-name">${escape(card.name)}</span>
    <span class="card-english">${escape(card.english)}</span>
    <span class="card-type">${escape(card.type)}</span>
    <span class="card-stats">${stats}</span>
    <span class="card-keywords">${keywords}</span>
    <span class="card-effect">${escape(card.effect)}</span>
    ${state.activeSide === 'player' && !check.ok ? `<span class="card-affordability">${escape(disabledReason)}</span>` : ''}
    <span class="card-flavor">${escape(card.flavor)}</span>
  </button>`;
}

export function renderGame(state, options) {
  const title = byId('title-screen');
  const battle = byId('battle-screen');
  const end = byId('end-screen');
  const tutorialGuide = byId('tutorial-guide');
  const active = options.started;
  const finished = Boolean(state?.winner);
  document.body.classList.toggle('in-duel', active && !finished);
  title.classList.toggle('hidden', active);
  battle.classList.toggle('hidden', !active || finished);
  end.classList.toggle('hidden', !finished);
  tutorialGuide.classList.toggle('hidden', !active || state.mode !== 'tutorial' || finished);
  if (!active && !finished) return;

  const player = getPlayer(state, 'player');
  const enemy = getPlayer(state, 'enemy');
  byId('player-health').textContent = String(player.health);
  byId('enemy-health').textContent = String(enemy.health);
  byId('player-health-bar').style.width = `${Math.max(0, player.health / player.maxHealth * 100)}%`;
  byId('enemy-health-bar').style.width = `${Math.max(0, enemy.health / enemy.maxHealth * 100)}%`;
  const playerPoison = byId('player-poison');
  const enemyPoison = byId('enemy-poison');
  playerPoison.textContent = player.poisonStacks ? `毒 ${player.poisonStacks}` : '';
  enemyPoison.textContent = enemy.poisonStacks ? `毒 ${enemy.poisonStacks}` : '';
  playerPoison.classList.toggle('hidden', !player.poisonStacks);
  enemyPoison.classList.toggle('hidden', !enemy.poisonStacks);
  byId('player-deck-count').textContent = String(player.deck.length);
  byId('enemy-deck-count').textContent = String(enemy.deck.length);
  byId('player-hand-count').textContent = String(player.hand.length);
  byId('enemy-hand-count').textContent = String(enemy.hand.length);
  byId('enemy-hand-backs').innerHTML = Array.from(
    { length: enemy.hand.length },
    () => '<i class="enemy-hand-back"></i>',
  ).join('');
  byId('player-mana-label').textContent = `内力 ${player.mana} / ${player.maxMana}${player.temporaryMana ? ' +临时' : ''}`;
  byId('enemy-mana-label').textContent = `内力 ${enemy.mana} / ${enemy.maxMana}`;
  renderMana(byId('player-mana'), player);
  renderMana(byId('enemy-mana'), enemy);

  const turnLabel = state.activeSide === 'player' ? '你的回合' : '对手出招';
  byId('turn-label').textContent = turnLabel;
  byId('turn-count').textContent = `第 ${state.round} 回合 · TURN ${state.round}`;
  byId('combo-value').textContent = player.comboCount
    ? `${player.comboFaction} · 连招 ${player.comboCount}${player.comboDiscountReady ? ' · 下式减一' : ''}`
    : '尚未起势';
  byId('combo-value').classList.toggle('active', player.comboCount > 0);
  byId('stance-pips').innerHTML = ['攻', '守', '游'].map((stance) =>
    `<span class="stance-pip${player.stancesPlayed.has(stance) ? ' active' : ''}" aria-label="${stance}势">${stance}</span>`).join('');

  const enemyWeapon = byId('enemy-weapon');
  enemyWeapon.classList.toggle('hidden', !enemy.weapon);
  enemyWeapon.textContent = enemy.weapon ? `兵刃 ${enemy.weapon.name} · ⚔ ${enemy.weapon.attack} · 耐久 ${enemy.weapon.durability}` : '';
  const playerWeapon = byId('player-weapon');
  playerWeapon.classList.toggle('hidden', !player.weapon);
  playerWeapon.textContent = player.weapon ? `兵刃 ${player.weapon.name} · ⚔ ${player.weapon.attack} · 耐久 ${player.weapon.durability}` : '';

  const pendingCard = player.hand.find((card) => card.instanceId === options.pendingCardId);
  const pendingTargets = pendingCard?.ability?.target ? options.pendingTargets : [];
  byId('enemy-field').innerHTML = enemy.field.length
    ? enemy.field.map((unit) => renderUnit(unit, 'enemy', { ...options, state, pendingTargets })).join('')
    : '<span class="empty-field">敌阵无侠 · NO FIGHTERS</span>';
  byId('player-field').innerHTML = player.field.length
    ? player.field.map((unit) => renderUnit(unit, 'player', { ...options, state, pendingTargets })).join('')
    : '<span class="empty-field">尚未落子 · NO FIGHTERS</span>';
  byId('player-hand').innerHTML = player.hand.map((card, index) =>
    renderHandCard(state, card, options, index, player.hand.length)).join('');

  const ultimate = canUseFactionUltimate(state, 'player');
  const ultimateButton = byId('faction-ultimate-button');
  const ultimateCost = ultimate.cost ?? 2 + player.ultimateUses * 2;
  ultimateButton.disabled = !ultimate.ok || options.resolvingAi;
  ultimateButton.title = ultimate.ok
    ? `本次消耗 ${ultimate.cost} 点内力；还可使用 ${ultimate.usesLeft} 次。`
    : ultimate.reason;
  ultimateButton.querySelector('span').textContent = `门派绝学 · ${ultimateCost}气`;
  byId('ultimate-uses').textContent = `${player.ultimateUses} / 2`;

  const playerTarget = document.querySelector('[data-hero-target="player"]');
  const enemyTarget = document.querySelector('[data-hero-target="enemy"]');
  playerTarget.disabled = !canAttackHero(state, 'player') || options.resolvingAi;
  playerTarget.classList.toggle('selected', options.selectedAttacker === 'hero');
  enemyTarget.disabled = options.resolvingAi || state.activeSide !== 'player'
    || (!options.pendingTargets.includes('enemyHero') && !options.selectedAttacker)
    || (options.selectedAttacker && hasGuard(state, 'enemy'));
  enemyTarget.classList.toggle('enemy-hero-target', !enemyTarget.disabled);
  enemyTarget.classList.toggle('selected', options.pendingTargets.includes('enemyHero') && Boolean(options.pendingCardId));
  byId('end-turn-button').disabled = state.mode === 'tutorial'
    || options.resolvingAi || state.activeSide !== 'player' || Boolean(state.winner);

  const label = state.activeSide === 'player' ? '你的回合' : '對手的回合';
  document.querySelector('.stamp-dot').style.background = state.activeSide === 'player' ? 'var(--green)' : 'var(--red)';
  byId('turn-label').textContent = label;

  const log = byId('battle-log');
  log.innerHTML = state.log.slice(-80).map((entry) =>
    `<li class="${entry.kind === 'ai' ? 'log-ai' : ''}"><div class="log-zh">${escape(entry.zh)}</div><div class="log-en">${escape(entry.en)}</div></li>`).join('');
  log.scrollTop = log.scrollHeight;

  if (state.winner) {
    byId('end-seal').textContent = state.winner === 'player' ? '胜' : state.winner === 'enemy' ? '败' : '和';
    byId('end-title').textContent = state.winner === 'player' ? '此局，你胜了。' : state.winner === 'enemy' ? '此局，你惜败。' : '此局，两相平手。';
    byId('end-copy').textContent = state.winner === 'player' ? '山水依旧，侠路未尽。' : state.winner === 'enemy' ? '收剑再来，江湖路长。' : '此局未分高下，再会一局。';
  }

  if (state.mode === 'tutorial') {
    const step = options.tutorialStep;
    byId('tutorial-step-label').textContent = `第 ${Math.min(step + 1, 7)} / 7 步 · STEP ${Math.min(step + 1, 7)}`;
    byId('tutorial-step-title').textContent = options.tutorialStepInfo.title;
    byId('tutorial-step-text').textContent = options.tutorialStepInfo.text;
    byId('skip-tutorial-button').textContent = step >= 6 ? '返回主菜单' : '跳过教学';
  }
}
