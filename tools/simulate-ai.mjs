import { CARD_BY_ID } from '../game/src/cards.js';
import { createGame } from '../game/src/engine.js';
import { playAiTurn } from '../game/src/ai.js';

const factions = ['剑宗', '唐门', '药王谷'];
const pairings = [['剑宗', '唐门'], ['剑宗', '药王谷'], ['唐门', '药王谷']];
const requestedGames = Number(process.argv[2] ?? 1200);
const baseSeed = Number(process.argv[3] ?? 20261218);
const difficulty = process.argv[4] ?? 'normal';
const maxTurns = 160;

if (!Number.isSafeInteger(requestedGames) || requestedGames < 1000) {
  throw new RangeError('Provide at least 1000 games: node tools/simulate-ai.mjs [games] [seed]');
}
if (!Number.isSafeInteger(baseSeed)) {
  throw new RangeError('Seed must be a safe integer.');
}
if (!['simple', 'normal', 'master'].includes(difficulty)) {
  throw new RangeError('Difficulty must be simple, normal, or master.');
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function switchSides(state) {
  [state.players.player, state.players.enemy] = [state.players.enemy, state.players.player];
  state.players.player.side = 'player';
  state.players.enemy.side = 'enemy';
  if (state.activeSide) state.activeSide = state.activeSide === 'player' ? 'enemy' : 'player';
  if (state.winner === 'player') state.winner = 'enemy';
  else if (state.winner === 'enemy') state.winner = 'player';
}

async function playAiTurnForActiveSide(state) {
  const switched = state.activeSide === 'player';
  if (switched) switchSides(state);
  try {
    await playAiTurn(state);
  } finally {
    if (switched) switchSides(state);
  }
}

const originalRandom = Math.random;
const originalSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback) => {
  queueMicrotask(callback);
  return 0;
};

const totals = Object.fromEntries(factions.map((faction) => [faction, {
  games: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  totalRounds: 0,
}]));
const matchups = new Map();
const cardStats = new Map();
let firstSeatWins = 0;
let secondSeatWins = 0;
let draws = 0;
let totalRounds = 0;
let longestGame = 0;

try {
  for (let gameIndex = 0; gameIndex < requestedGames; gameIndex += 1) {
    const pair = Math.floor(gameIndex / 2) % 3;
    const [factionA, factionB] = pairings[pair];
    const firstFaction = gameIndex % 2 === 0 ? factionA : factionB;
    const secondFaction = gameIndex % 2 === 0 ? factionB : factionA;
    const random = seededRandom((baseSeed + Math.imul(gameIndex + 1, 0x9e3779b1)) >>> 0);
    Math.random = random;

    const state = createGame(firstFaction, random, {
      enemyFaction: secondFaction,
      mode: 'quick',
      difficulty,
    });

    let turns = 0;
    while (!state.winner && turns < maxTurns) {
      await playAiTurnForActiveSide(state);
      turns += 1;
    }
    const rounds = Math.ceil(state.turnNumber / 2);

    const winnerFaction = state.winner === 'player'
      ? state.players.player.faction
      : state.winner === 'enemy'
        ? state.players.enemy.faction
        : null;
    const gameDraw = winnerFaction === null;
    const matchupKey = `${factionA} vs ${factionB}`;
    const matchup = matchups.get(matchupKey) ?? { games: 0, factionAWins: 0, draws: 0 };
    matchup.games += 1;
    if (gameDraw) {
      draws += 1;
      matchup.draws += 1;
    } else {
      const winnerWasFirst = state.winner === 'player';
      if (winnerWasFirst) firstSeatWins += 1;
      else secondSeatWins += 1;
      if (winnerFaction === factionA) matchup.factionAWins += 1;
    }
    matchups.set(matchupKey, matchup);

    const playedCards = new Set(state.visualEvents
      .filter((event) => event.type === 'cardPlayed')
      .map((event) => event.cardId));
    for (const cardId of playedCards) {
      const card = CARD_BY_ID.get(cardId);
      if (!card || card.faction === '中立') continue;
      const record = cardStats.get(cardId) ?? { faction: card.faction, games: 0, wins: 0 };
      record.games += 1;
      if (winnerFaction === card.faction) record.wins += 1;
      cardStats.set(cardId, record);
    }

    for (const faction of [firstFaction, secondFaction]) {
      const record = totals[faction];
      record.games += 1;
      record.totalRounds += rounds;
      if (gameDraw) record.draws += 1;
      else if (winnerFaction === faction) record.wins += 1;
      else record.losses += 1;
    }
    totalRounds += rounds;
    longestGame = Math.max(longestGame, rounds);

    if ((gameIndex + 1) % 200 === 0 || gameIndex + 1 === requestedGames) {
      process.stderr.write(`Simulated ${gameIndex + 1}/${requestedGames}\n`);
    }
  }
} finally {
  Math.random = originalRandom;
  globalThis.setTimeout = originalSetTimeout;
}

const nonDrawGames = requestedGames - draws;
const factionRows = factions.map((faction) => {
  const record = totals[faction];
  const winRate = (record.wins + record.draws * 0.5) / record.games * 100;
  return `${faction.padEnd(4)} ${String(record.wins).padStart(4)}-${String(record.losses).padStart(4)}-${String(record.draws).padStart(3)}  ${winRate.toFixed(1).padStart(5)}%  ${(record.totalRounds / record.games).toFixed(2).padStart(6)}`;
});

console.log(`AI-vs-AI simulation | ${requestedGames} games | seed ${baseSeed} | ${difficulty} AI`);
console.log('Faction  W-L-D       win rate  avg rounds');
console.log(factionRows.join('\n'));
console.log(`First-seat win rate: ${nonDrawGames ? (firstSeatWins / nonDrawGames * 100).toFixed(1) : 'n/a'}% (${firstSeatWins}/${nonDrawGames}); second seat ${nonDrawGames ? (secondSeatWins / nonDrawGames * 100).toFixed(1) : 'n/a'}%`);
console.log(`Overall average rounds: ${(totalRounds / requestedGames).toFixed(2)}; longest: ${longestGame}; draws/timeouts: ${draws}`);
console.log('Matchups (faction A win rate):');
for (const [label, result] of matchups) {
  const decisive = result.games - result.draws;
  const rate = decisive ? result.factionAWins / decisive * 100 : 0;
  console.log(`  ${label}: ${rate.toFixed(1)}% (${result.factionAWins}/${decisive}), draws ${result.draws}`);
}
console.log('Faction-card appearances (game win rate when played at least once):');
for (const faction of factions) {
  const entries = [...cardStats.entries()]
    .filter(([, result]) => result.faction === faction)
    .sort(([a], [b]) => a.localeCompare(b));
  console.log(`  ${faction}: ${entries.map(([id, result]) => {
    const rate = result.games ? result.wins / result.games * 100 : 0;
    return `${id} ${rate.toFixed(0)}%/${result.games}`;
  }).join(' | ')}`);
}
