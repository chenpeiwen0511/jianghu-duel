import { playAiTurn } from './ai.js';
import {
  attack,
  availableTargetsForAbility,
  canAttack,
  canAttackHero,
  canPlayCard,
  canUseFactionUltimate,
  concede,
  createGame,
  endTurn,
  getPlayer,
  hasGuard,
  playCard,
  useFactionUltimate,
} from './engine.js';
import { renderGame } from './render.js';
import { createAudio } from './audio.js';
import { createEffects } from './effects.js';
import { CARD_BY_ID, CARDS, DECKS, DECK_PRESETS } from './cards.js';
import { createTutorialGame, TUTORIAL_STEPS } from './tutorial.js';

let state = null;
let started = false;
let resolvingAi = false;
let gameSession = 0;
let tutorialStep = 0;
let selectedAttacker = null;
let pendingCardId = null;
let pendingTargets = [];
let draggingCardId = null;
let heroTargetWasDisabled = null;
let chosenFaction = '剑宗';
let selectedDeckId = 'sword-aggro';
let selectedDifficulty = 'normal';
let selectedMode = 'quick';
let storageNotice = '';

const STORAGE_KEY = 'jianghu-duel-progress-v1';
const CAMPAIGN_STAGES = Object.freeze([
  Object.freeze({ name: '竹影试锋', english: 'Bamboo Shadows', difficulty: 'simple' }),
  Object.freeze({ name: '药谷夜雨', english: 'Rain at the Herb Valley', difficulty: 'simple' }),
  Object.freeze({ name: '石门问阵', english: 'The Stone-Gate Trial', difficulty: 'normal' }),
  Object.freeze({ name: '百步追风', english: 'Pursuit of the Wind', difficulty: 'master' }),
  Object.freeze({ name: '无名宗师', english: 'The Nameless Master', difficulty: 'master' }),
]);

function emptyProgress() {
  return {
    version: 1,
    records: { quick: { wins: 0, losses: 0 }, campaign: { wins: 0, losses: 0 }, tutorialCompleted: false },
    history: [],
    campaign: { active: false, failed: false, completed: false, faction: null, deck: [], opponentIndex: 0, pendingRewards: [] },
  };
}

function readProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const saved = JSON.parse(raw);
    if (saved?.version !== 1) {
      storageNotice = '本地存档版本不兼容，将从新记录开始。';
      return emptyProgress();
    }
    const defaults = emptyProgress();
    const savedCampaign = { ...defaults.campaign, ...saved.campaign };
    savedCampaign.deck = Array.isArray(savedCampaign.deck)
      ? savedCampaign.deck.filter((cardId) => CARD_BY_ID.has(cardId))
      : [];
    savedCampaign.pendingRewards = Array.isArray(savedCampaign.pendingRewards)
      ? savedCampaign.pendingRewards.filter((cardId) => CARD_BY_ID.has(cardId)).slice(0, 3)
      : [];
    savedCampaign.opponentIndex = Number.isInteger(savedCampaign.opponentIndex)
      ? Math.max(0, Math.min(CAMPAIGN_STAGES.length, savedCampaign.opponentIndex))
      : 0;
    if (!DECKS[savedCampaign.faction] || savedCampaign.deck.length < 24) {
      savedCampaign.active = false;
      savedCampaign.failed = false;
      savedCampaign.pendingRewards = [];
    }
    const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    return {
      ...defaults,
      ...saved,
      records: {
        ...defaults.records,
        ...saved.records,
        quick: {
          wins: count(saved.records?.quick?.wins),
          losses: count(saved.records?.quick?.losses),
        },
        campaign: {
          wins: count(saved.records?.campaign?.wins),
          losses: count(saved.records?.campaign?.losses),
        },
        tutorialCompleted: Boolean(saved.records?.tutorialCompleted),
      },
      history: Array.isArray(saved.history) ? saved.history.slice(-30) : [],
      campaign: savedCampaign,
    };
  } catch (error) {
    storageNotice = `本地存档读取失败：${error.message}`;
    console.error('Unable to read local game progress.', error);
    return emptyProgress();
  }
}

let progress = readProgress();

const hint = document.getElementById('action-hint');
const audio = createAudio();
const effects = createEffects(audio);

function say(message, alert = false) {
  hint.textContent = message;
  hint.classList.toggle('alert', alert);
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    storageNotice = '';
    const warning = document.getElementById('save-warning');
    warning.textContent = '';
    warning.classList.add('hidden');
    return true;
  } catch (error) {
    storageNotice = `本地保存失败：${error.message}`;
    console.error('Unable to save local game progress.', error);
    const warning = document.getElementById('save-warning');
    warning.textContent = storageNotice;
    warning.classList.remove('hidden');
    return false;
  }
}

function expandedDeck(faction) {
  return DECKS[faction].flatMap((cardId) => [cardId, cardId]);
}

function selectedPreset() {
  return DECK_PRESETS.find((preset) => preset.id === selectedDeckId) ?? DECK_PRESETS[0];
}

function campaignOpponent(index, playerFaction) {
  const factions = ['剑宗', '唐门', '药王谷'].filter((faction) => faction !== playerFaction);
  const stage = CAMPAIGN_STAGES[index];
  return {
    ...stage,
    faction: factions[index % factions.length],
  };
}

function refreshSetup() {
  const campaign = progress.campaign;
  const savedPreset = campaign.active
    ? DECK_PRESETS.find((preset) => preset.faction === campaign.faction)
    : null;
  if (selectedMode === 'campaign' && savedPreset) {
    selectedDeckId = savedPreset.id;
    chosenFaction = savedPreset.faction;
  }
  const lockDeck = selectedMode === 'campaign' && campaign.active;
  const deckPicker = document.getElementById('deck-picker');
  deckPicker.innerHTML = DECK_PRESETS.map((preset) => `
    <button type="button" class="deck-choice${preset.id === selectedDeckId ? ' selected' : ''}" data-deck="${preset.id}" aria-pressed="${String(preset.id === selectedDeckId)}" ${lockDeck ? 'disabled' : ''}>
      <span>${preset.name}</span><small>${preset.english}</small><em>${preset.plan}</em>
    </button>`).join('');
  document.querySelectorAll('.mode-choice').forEach((button) => {
    const active = button.dataset.mode === selectedMode;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('.difficulty-choice').forEach((button) => {
    const active = button.dataset.difficulty === selectedDifficulty;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const tutorial = selectedMode === 'tutorial';
  document.getElementById('deck-picker').classList.toggle('hidden', tutorial);
  document.querySelector('.setup-label').classList.toggle('hidden', tutorial);
  document.getElementById('difficulty-picker').classList.toggle('hidden', selectedMode !== 'quick');
  const progressText = tutorial
    ? `固定手牌教学 · 已完成 ${progress.records.tutorialCompleted ? '是' : '否'}`
    : selectedMode === 'quick'
      ? `快速对局战绩：${progress.records.quick.wins} 胜 / ${progress.records.quick.losses} 负。`
      : campaign.pendingRewards.length
        ? `上次胜利的奖励待领取 · 第 ${campaign.opponentIndex + 1} / 5 关`
        : campaign.active
          ? `${campaign.failed ? '上场惜败，可重试：' : '闯关进行中：'}${campaign.faction} · 第 ${Math.min(campaign.opponentIndex + 1, 5)} / 5 关`
          : `闯关战绩：${progress.records.campaign.wins} 胜 / ${progress.records.campaign.losses} 负。`;
  document.getElementById('setup-progress').textContent = storageNotice || progressText;
  const start = document.getElementById('start-button');
  const startLabel = selectedMode === 'tutorial' ? ['开始教学', 'BEGIN LESSON']
    : selectedMode === 'campaign' && campaign.pendingRewards.length ? ['领取奖励', 'CLAIM REWARD']
      : selectedMode === 'campaign' && campaign.active ? [campaign.failed ? '重试本关' : '继续闯关', 'RESUME JOURNEY']
        : selectedMode === 'campaign' ? ['踏上征途', 'START CAMPAIGN']
          : ['踏入江湖', 'BEGIN YOUR DUEL'];
  start.innerHTML = `<span>${startLabel[0]}</span><small>${startLabel[1]}</small>`;
}

function renderRewardChoices() {
  const choices = progress.campaign.pendingRewards
    .map((cardId) => CARD_BY_ID.get(cardId))
    .filter(Boolean);
  const container = document.getElementById('reward-options');
  container.replaceChildren();
  for (const card of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reward-card';
    button.dataset.reward = card.id;
    button.innerHTML = `<span class="reward-cost">${card.cost}</span><strong>${card.name}</strong><small>${card.english}</small><span>${card.faction} · ${card.type}</span><p>${card.effect}</p>`;
    container.append(button);
  }
}

function openCampaignRewards() {
  if (!progress.campaign.pendingRewards.length) return;
  const opponent = CAMPAIGN_STAGES[Math.min(progress.campaign.opponentIndex, CAMPAIGN_STAGES.length - 1)];
  document.getElementById('reward-title').textContent = '得胜后择一入队';
  document.getElementById('reward-caption').textContent = `${opponent.name}已败退。选一张牌加入闯关牌组。`;
  renderRewardChoices();
  const dialog = document.getElementById('campaign-reward-dialog');
  if (!dialog.open) dialog.showModal();
}

function startGame(gameState) {
  gameSession += 1;
  state = gameState;
  started = true;
  resolvingAi = false;
  tutorialStep = 0;
  clearSelection();
  view();
}

function beginQuickMatch() {
  const faction = selectedPreset().faction;
  chosenFaction = faction;
  startGame(createGame(faction, Math.random, {
    mode: 'quick',
    difficulty: selectedDifficulty,
    playerDeck: expandedDeck(faction),
  }));
  say(`快速对局开始：${selectedPreset().name}，AI ${selectedDifficulty}。`);
}

function beginTutorial() {
  startGame(createTutorialGame());
  say(TUTORIAL_STEPS[0].text);
}

function beginCampaignMatch() {
  const campaign = progress.campaign;
  if (campaign.opponentIndex >= CAMPAIGN_STAGES.length) return;
  const opponent = campaignOpponent(campaign.opponentIndex, campaign.faction);
  chosenFaction = campaign.faction;
  const deckPreset = DECK_PRESETS.find((preset) => preset.faction === campaign.faction);
  selectedDeckId = deckPreset?.id ?? selectedDeckId;
  startGame(createGame(campaign.faction, Math.random, {
    mode: 'campaign',
    difficulty: opponent.difficulty,
    playerDeck: campaign.deck,
    enemyFaction: opponent.faction,
    campaignOpponent: { ...opponent, number: campaign.opponentIndex + 1 },
  }));
  say(`闯关第 ${campaign.opponentIndex + 1} / 5 场：${opponent.name}。`);
}

function startCampaign() {
  if (progress.campaign.pendingRewards.length) {
    openCampaignRewards();
    return;
  }
  if (!progress.campaign.active) {
    progress.campaign = {
      active: true,
      failed: false,
      completed: false,
      faction: selectedPreset().faction,
      deck: expandedDeck(selectedPreset().faction),
      opponentIndex: 0,
      pendingRewards: [],
    };
    saveProgress();
  }
  beginCampaignMatch();
}

function startSelectedMode() {
  if (selectedMode === 'tutorial') beginTutorial();
  else if (selectedMode === 'campaign') startCampaign();
  else beginQuickMatch();
}

function chooseCampaignReward(cardId) {
  if (!progress.campaign.pendingRewards.includes(cardId)) return;
  progress.campaign.deck.push(cardId);
  progress.campaign.pendingRewards = [];
  progress.campaign.failed = false;
  progress.campaign.opponentIndex += 1;
  document.getElementById('campaign-reward-dialog').close();
  if (progress.campaign.opponentIndex >= CAMPAIGN_STAGES.length) {
    progress.campaign.active = false;
    progress.campaign.completed = true;
    saveProgress();
    document.getElementById('end-title').textContent = '五关已毕，名动江湖。';
    document.getElementById('end-copy').textContent = '你选下的战利品已收入闯关牌组。';
    document.getElementById('campaign-summary').textContent = '闯关完成 · 5 / 5';
    document.getElementById('campaign-summary').classList.remove('hidden');
    return;
  }
  saveProgress();
  beginCampaignMatch();
}

function recordFinishedGame() {
  if (!state?.winner || state.resultRecorded) return;
  state.resultRecorded = true;
  const won = state.winner === 'player';
  if (state.mode === 'quick' || state.mode === 'campaign') {
    const records = progress.records[state.mode];
    records[won ? 'wins' : 'losses'] += 1;
    progress.history.push({
      mode: state.mode,
      faction: getPlayer(state, 'player').faction,
      opponent: state.campaignOpponent?.name ?? getPlayer(state, 'enemy').faction,
      result: won ? 'win' : 'loss',
      date: new Date().toISOString(),
    });
    progress.history = progress.history.slice(-30);
  }
  if (state.mode === 'campaign') {
    progress.campaign.failed = !won;
    if (won) {
      const pool = [...CARDS];
      const rewards = [];
      while (rewards.length < 3 && pool.length) {
        const index = Math.floor(Math.random() * pool.length);
        rewards.push(pool.splice(index, 1)[0].id);
      }
      progress.campaign.pendingRewards = rewards;
    }
  }
  saveProgress();
  if (state.mode === 'campaign' && won) openCampaignRewards();
}

function finishTutorialAction(action, cardId = null) {
  if (state?.mode !== 'tutorial') return;
  const step = TUTORIAL_STEPS[tutorialStep];
  if (step.action !== action || (step.cardId && step.cardId !== cardId)) return;
  tutorialStep += 1;
  if (tutorialStep === TUTORIAL_STEPS.length - 1) {
    progress.records.tutorialCompleted = true;
    saveProgress();
  }
  say(TUTORIAL_STEPS[tutorialStep].text);
  view();
}

function view() {
  const events = state?.visualEvents?.splice(0) ?? [];
  const positions = effects.capture(events);
  renderGame(state, {
    started,
    resolvingAi,
    selectedAttacker,
    pendingCardId,
    pendingTargets,
    tutorialStep,
    tutorialStepInfo: TUTORIAL_STEPS[tutorialStep] ?? TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1],
    tutorialAllowedCard: TUTORIAL_STEPS[tutorialStep]?.cardId,
  });
  effects.play(events, positions);
  document.body.classList.toggle('tutorial-game', started && state?.mode === 'tutorial');
  document.getElementById('surrender-button').classList.toggle('hidden', !started || !state || state.winner || state.mode === 'tutorial');
  document.getElementById('menu-button').classList.toggle('hidden', !started);
  if (state?.campaignOpponent) {
    document.getElementById('enemy-name').textContent = state.campaignOpponent.name;
    document.getElementById('enemy-english').textContent = state.campaignOpponent.english;
    document.getElementById('campaign-summary').textContent = `第 ${state.campaignOpponent.number} / 5 关 · ${state.campaignOpponent.difficulty}`;
    document.getElementById('campaign-summary').classList.toggle('hidden', !state.winner);
  } else {
    document.getElementById('enemy-name').textContent = '无名客';
    document.getElementById('enemy-english').textContent = 'THE STRANGER';
    document.getElementById('campaign-summary').classList.add('hidden');
  }
  if (state?.winner) recordFinishedGame();
}

function clearSelection() {
  selectedAttacker = null;
  pendingCardId = null;
  pendingTargets = [];
}

function targetIdFromElement(element) {
  const unit = element.closest('[data-unit]');
  if (unit) return unit.dataset.unit;
  const hero = element.closest('[data-hero-target="enemy"]');
  return hero ? 'enemyHero' : null;
}

function clearDragState() {
  draggingCardId = null;
  document.querySelector('.arena')?.classList.remove('card-drag-active');
  document.querySelectorAll('.drop-target, .drop-hover').forEach((element) => {
    element.classList.remove('drop-target', 'drop-hover');
  });
  const enemyHero = document.querySelector('[data-hero-target="enemy"]');
  if (enemyHero && heroTargetWasDisabled !== null) enemyHero.disabled = heroTargetWasDisabled;
  heroTargetWasDisabled = null;
}

function markDropTargets(card) {
  const targets = availableTargetsForAbility(state, 'player', card);
  const enemyHero = document.querySelector('[data-hero-target="enemy"]');
  heroTargetWasDisabled = enemyHero?.disabled ?? true;
  document.querySelector('.arena')?.classList.add('card-drag-active');
  document.querySelectorAll('[data-unit]').forEach((element) => {
    if (targets.includes(element.dataset.unit)) element.classList.add('drop-target');
  });
  if (targets.includes('enemyHero')) {
    const enemyHero = document.querySelector('[data-hero-target="enemy"]');
    if (enemyHero) {
      enemyHero.disabled = false;
      enemyHero.classList.add('drop-target');
    }
  }
  return targets;
}

function beginCardDrag(event) {
  const cardButton = event.target.closest('[data-card]');
  const cardId = cardButton?.dataset.card;
  if (!cardId || resolvingAi || state.activeSide !== 'player') {
    event.preventDefault();
    return;
  }
  const check = canPlayCard(state, 'player', cardId);
  if (!check.ok) {
    event.preventDefault();
    say(check.reason, true);
    return;
  }
  const card = getPlayer(state, 'player').hand.find((entry) => entry.instanceId === cardId);
  if (!card) {
    event.preventDefault();
    return;
  }
  if (state.mode === 'tutorial' && TUTORIAL_STEPS[tutorialStep]?.cardId !== card.id) {
    event.preventDefault();
    return;
  }
  draggingCardId = cardId;
  markDropTargets(card);
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', cardId);
}

function finishCardDrop(event) {
  if (!draggingCardId) return;
  event.preventDefault();
  const cardId = draggingCardId;
  const card = getPlayer(state, 'player').hand.find((entry) => entry.instanceId === cardId);
  const targets = card ? availableTargetsForAbility(state, 'player', card) : [];
  const targetId = targetIdFromElement(event.target);
  clearDragState();
  if (targets.length && !targets.includes(targetId)) {
    say('把招式放到高亮目标上；费用尚未扣除。 / Drop on a highlighted target; no Qi was spent.', true);
    return;
  }
  playSelectedCard(cardId, targetId);
}

async function beginAiTurn() {
  if (resolvingAi || state.activeSide !== 'enemy' || state.winner) return;
  const session = gameSession;
  const aiState = state;
  resolvingAi = true;
  view();
  try {
    await playAiTurn(aiState, () => {
      if (session === gameSession) view();
    });
  } catch (error) {
    console.error('AI turn failed.', error);
    if (session === gameSession && !aiState.winner && aiState.activeSide === 'enemy') {
      aiState.log.push({
        id: aiState.nextLogId++,
        kind: 'ai',
        zh: `AI 出招遇到错误：${error.message}。为避免卡局，结束本回合。`,
        en: `AI turn failed: ${error.message}. Ending the turn to keep the match moving.`,
      });
      endTurn(aiState, 'enemy');
    }
  }
  if (session !== gameSession) return;
  resolvingAi = false;
  clearSelection();
  say(state.winner ? '此局已分胜负。' : '点击一张牌打出；点击己方侠客，再选敌人出招。');
  view();
}

function playSelectedCard(cardId, targetId = null) {
  const card = getPlayer(state, 'player').hand.find((entry) => entry.instanceId === cardId);
  if (state.mode === 'tutorial' && TUTORIAL_STEPS[tutorialStep]?.cardId !== card?.id) {
    say(TUTORIAL_STEPS[tutorialStep]?.text ?? '按教学提示继续。', true);
    return false;
  }
  const result = playCard(state, 'player', cardId, targetId);
  if (!result.ok) {
    say(result.reason, true);
    return false;
  }
  clearSelection();
  if (state.mode === 'tutorial') {
    finishTutorialAction('play', card.id);
    return true;
  }
  say('招式已出，风声未止。');
  view();
  return true;
}

function onCardClick(cardId) {
  if (resolvingAi || state.activeSide !== 'player') return;
  if (pendingCardId === cardId) {
    clearSelection();
    say('已收回招式，重新选择。');
    view();
    return;
  }
  const card = getPlayer(state, 'player').hand.find((entry) => entry.instanceId === cardId);
  if (!card) return;
  const check = canPlayCard(state, 'player', cardId);
  if (!check.ok) {
    say(check.reason, true);
    return;
  }
  const targets = availableTargetsForAbility(state, 'player', card);
  if (targets.length) {
    selectedAttacker = null;
    pendingCardId = cardId;
    pendingTargets = targets;
    say(`「${card.name}」待发：请选择战场上的目标。`, true);
    view();
    return;
  }
  playSelectedCard(cardId);
}

function onUnitClick(side, unitId) {
  if (resolvingAi || state.activeSide !== 'player') return;
  if (state.mode === 'tutorial' && tutorialStep !== 1) {
    say(TUTORIAL_STEPS[tutorialStep]?.text ?? '教学已完成。', true);
    return;
  }
  if (pendingCardId) {
    if (!pendingTargets.includes(unitId)) {
      say('这不是有效目标，请按牌面效果选择。', true);
      return;
    }
    playSelectedCard(pendingCardId, unitId);
    return;
  }
  if (side === 'player') {
    const unit = getPlayer(state, 'player').field.find((entry) => entry.instanceId === unitId);
    if (state.mode === 'tutorial' && unit?.cardId !== 's05') {
      say('本步骤请选「踏雪无痕」。', true);
      return;
    }
    if (!unit || !canAttack(state, 'player', unit)) {
      say('这名侠客尚不能出招，或本回合已攻击。', true);
      return;
    }
    selectedAttacker = selectedAttacker === unitId ? null : unitId;
    say(selectedAttacker ? `「${unit.name}」已起势，请点击一个敌方目标。` : '已取消选择。');
    view();
    return;
  }
  if (!selectedAttacker) {
    say('先选择一名己方可攻击的侠客。', true);
    return;
  }
  const result = attack(state, 'player', selectedAttacker, unitId);
  if (!result.ok) {
    say(result.reason, true);
    return;
  }
  selectedAttacker = null;
  if (state.mode === 'tutorial') {
    finishTutorialAction('attack');
    return;
  }
  say('交锋已毕。');
  view();
}

function onEnemyHeroClick() {
  if (resolvingAi || state.activeSide !== 'player') return;
  if (state.mode === 'tutorial') {
    say('练功木人是本步骤的攻击目标。', true);
    return;
  }
  if (pendingCardId) {
    if (!pendingTargets.includes('enemyHero')) {
      say('这张牌不能选择敌方本体。', true);
      return;
    }
    playSelectedCard(pendingCardId, 'enemyHero');
    return;
  }
  if (!selectedAttacker) {
    say('先选择一名侠客或持械出击。', true);
    return;
  }
  if (hasGuard(state, 'enemy')) {
    say('敌方有守山侠客，必须先打守山。', true);
    return;
  }
  const result = attack(state, 'player', selectedAttacker, 'enemyHero');
  if (!result.ok) {
    say(result.reason, true);
    return;
  }
  selectedAttacker = null;
  say('直击本体，战局又进一分。');
  view();
}

function restartCurrentGame() {
  if (state?.mode === 'tutorial') {
    beginTutorial();
  } else if (state?.mode === 'campaign') {
    if (progress.campaign.pendingRewards.length) openCampaignRewards();
    else beginCampaignMatch();
  } else {
    beginQuickMatch();
  }
}

function returnToMenu() {
  gameSession += 1;
  started = false;
  resolvingAi = false;
  state = null;
  clearSelection();
  refreshSetup();
  view();
}

document.getElementById('start-button').addEventListener('click', startSelectedMode);
document.getElementById('restart-button').addEventListener('click', restartCurrentGame);
document.getElementById('end-menu-button').addEventListener('click', returnToMenu);
document.getElementById('menu-button').addEventListener('click', returnToMenu);
document.getElementById('surrender-button').addEventListener('click', () => {
  if (!state || state.winner || resolvingAi) return;
  const result = concede(state, 'player');
  if (result.ok) view();
});

document.getElementById('skip-tutorial-button').addEventListener('click', returnToMenu);
document.getElementById('faction-ultimate-button').addEventListener('click', () => {
  if (!state || resolvingAi) return;
  if (state.mode === 'tutorial' && tutorialStep !== 5) {
    say(TUTORIAL_STEPS[tutorialStep]?.text ?? '教学已完成。', true);
    return;
  }
  const result = useFactionUltimate(state, 'player');
  if (!result.ok) {
    say(result.reason, true);
    return;
  }
  if (state.mode === 'tutorial') finishTutorialAction('ultimate');
  else view();
});

document.getElementById('campaign-reward-dialog').addEventListener('click', (event) => {
  const choice = event.target.closest('[data-reward]');
  if (choice) chooseCampaignReward(choice.dataset.reward);
});

document.querySelector('.mode-picker').addEventListener('click', (event) => {
  const button = event.target.closest('[data-mode]');
  if (!button || started) return;
  selectedMode = button.dataset.mode;
  refreshSetup();
});

document.getElementById('deck-picker').addEventListener('click', (event) => {
  const button = event.target.closest('[data-deck]');
  if (!button || started) return;
  const preset = DECK_PRESETS.find((entry) => entry.id === button.dataset.deck);
  if (!preset) return;
  selectedDeckId = preset.id;
  chosenFaction = preset.faction;
  refreshSetup();
});

document.getElementById('difficulty-picker').addEventListener('click', (event) => {
  const button = event.target.closest('[data-difficulty]');
  if (!button || started) return;
  selectedDifficulty = button.dataset.difficulty;
  refreshSetup();
});

document.getElementById('end-turn-button').addEventListener('click', () => {
  if (resolvingAi || state.activeSide !== 'player') return;
  const result = endTurn(state, 'player');
  if (!result.ok) {
    say(result.reason, true);
    return;
  }
  clearSelection();
  say('你已收势，对手正在应招。');
  view();
  void beginAiTurn();
});

document.getElementById('sound-button').addEventListener('click', (event) => {
  audio.setMuted(!audio.isMuted());
  const muted = audio.isMuted();
  event.currentTarget.textContent = muted ? '声音：静' : '声音：开';
  event.currentTarget.setAttribute('aria-pressed', String(muted));
  event.currentTarget.setAttribute('aria-label', muted ? '开启声音' : '静音');
});

document.getElementById('rules-button').addEventListener('click', () => {
  document.getElementById('rules-dialog').showModal();
});

document.getElementById('player-hand').addEventListener('click', (event) => {
  const button = event.target.closest('[data-card]');
  if (button && !button.disabled) onCardClick(button.dataset.card);
});

document.getElementById('player-hand').addEventListener('dragstart', beginCardDrag);
document.getElementById('player-hand').addEventListener('dragend', clearDragState);
document.querySelector('.arena').addEventListener('dragover', (event) => {
  if (!draggingCardId) return;
  event.preventDefault();
  const hovered = targetIdFromElement(event.target);
  document.querySelectorAll('.drop-hover').forEach((element) => element.classList.remove('drop-hover'));
  const valid = hovered
    ? document.querySelector(`[data-unit="${hovered}"], [data-hero-target="enemy"]`)
    : event.target.closest('.arena');
  if (valid?.classList.contains('drop-target') || !hovered) valid?.classList.add('drop-hover');
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
});
document.querySelector('.arena').addEventListener('drop', finishCardDrop);

document.getElementById('battle-screen').addEventListener('click', (event) => {
  if (!pendingCardId || !event.target.closest('.arena')) return;
  if (event.target.closest('[data-card], [data-unit], [data-hero-target], #end-turn-button, #sound-button')) return;
  clearSelection();
  say('已取消选目标，内力未消耗。 / Targeting cancelled; no Qi was spent.');
  view();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (pendingCardId || selectedAttacker)) {
    clearSelection();
    say('已取消招式，内力未消耗。 / Action cancelled; no Qi was spent.');
    view();
  }
});

document.addEventListener('contextmenu', (event) => {
  if (!pendingCardId && !selectedAttacker) return;
  event.preventDefault();
  clearSelection();
  say('已取消选择，内力未消耗。 / Selection cancelled; no Qi was spent.');
  view();
});

document.getElementById('player-field').addEventListener('click', (event) => {
  const button = event.target.closest('[data-unit]');
  if (button) onUnitClick('player', button.dataset.unit);
});

document.getElementById('enemy-field').addEventListener('click', (event) => {
  const button = event.target.closest('[data-unit]');
  if (button) onUnitClick('enemy', button.dataset.unit);
});

document.querySelector('[data-hero-target="enemy"]').addEventListener('click', onEnemyHeroClick);
document.querySelector('[data-hero-target="player"]').addEventListener('click', () => {
  if (state?.mode === 'tutorial') return;
  if (!canAttackHero(state, 'player')) {
    say('没有可用武器，或主角本回合已攻击。', true);
    return;
  }
  selectedAttacker = selectedAttacker === 'hero' ? null : 'hero';
  say(selectedAttacker ? '持械出击已备，请选择敌方目标。' : '已取消主角攻击。');
  view();
});

refreshSetup();
view();
