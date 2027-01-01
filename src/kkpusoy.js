export const ROWS = ['front', 'middle', 'back'];

export function scoreHand(cards) {
  if (![3, 5].includes(cards?.length)) return { value: -1, tie: [], name: 'Incomplete' };
  const ranks = cards.map(c => c.rank).sort((a, b) => b - a);
  const counts = new Map();
  ranks.forEach(rank => counts.set(rank, (counts.get(rank) || 0) + 1));
  const groups = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || b - a);
  const count = i => counts.get(groups[i]) || 0;
  const flush = cards.length === 5 && cards.every(c => c.suit === cards[0].suit);
  const unique = [...counts.keys()].sort((a, b) => b - a);
  const wheel = unique.join(',') === '14,5,4,3,2';
  const straight = cards.length === 5 && unique.length === 5 && (unique[0] - unique[4] === 4 || wheel);
  const result = (value, tie, name) => ({ value, tie, name });
  if (straight && flush) return result(8, [wheel ? 5 : unique[0]], 'Straight flush');
  if (count(0) === 4) return result(7, groups, 'Four of a kind');
  if (count(0) === 3 && count(1) === 2) return result(6, groups, 'Full house');
  if (flush) return result(5, ranks, 'Flush');
  if (straight) return result(4, [wheel ? 5 : unique[0]], 'Straight');
  if (count(0) === 3) return result(3, groups, 'Three of a kind');
  if (count(0) === 2 && count(1) === 2) return result(2, groups, 'Two pairs');
  if (count(0) === 2) return result(1, groups, 'One pair');
  return result(0, ranks, 'High card');
}

export function compareHands(a, b) {
  return compareScores(scoreHand(a), scoreHand(b));
}

function compareScores(x, y) {
  if (x.value !== y.value) return Math.sign(x.value - y.value);
  for (let i = 0; i < Math.max(x.tie.length, y.tie.length); i++) {
    if ((x.tie[i] || 0) !== (y.tie[i] || 0)) return Math.sign((x.tie[i] || 0) - (y.tie[i] || 0));
  }
  return 0;
}

// The deck is already shuffled. Keep its order so players can arrange it themselves.
export function dealtLayout(cards) {
  return { front: cards.slice(0, 3).map(c => c.id), middle: cards.slice(3, 8).map(c => c.id), back: cards.slice(8, 13).map(c => c.id) };
}

export function rowCards(game, seat, row) {
  const cards = game?.hands?.[seat] || [];
  return (game?.layouts?.[seat]?.[row] || []).map(id => cards.find(c => c.id === id)).filter(Boolean);
}

export function isMisSet(game, seat) {
  const front = rowCards(game, seat, 'front'), middle = rowCards(game, seat, 'middle'), back = rowCards(game, seat, 'back');
  return front.length === 3 && middle.length === 5 && back.length === 5 &&
    (compareHands(middle, front) < 0 || compareHands(back, middle) < 0);
}

// Results always use the admin's perspective so both devices agree.
export function scoreRound(game) {
  const adminSubmitted = !!game?.submitted?.admin, joinSubmitted = !!game?.submitted?.join;
  if (!adminSubmitted && !joinSubmitted) return null;
  if (!(adminSubmitted && joinSubmitted)) {
    const fouls = { admin: adminSubmitted && isMisSet(game, 'admin'), join: joinSubmitted && isMisSet(game, 'join') };
    if (!fouls.admin && !fouls.join) return null;
    return { game: game.gameNumber || 1, round: game.round, winner: fouls.admin ? 'join' : 'admin', rows: [], fouls };
  }
  const fouls = { admin: isMisSet(game, 'admin'), join: isMisSet(game, 'join') };
  const rows = ROWS.map(row => {
    const admin = rowCards(game, 'admin', row), join = rowCards(game, 'join', row);
    const comparison = compareHands(admin, join);
    return { row, admin: scoreHand(admin).name, join: scoreHand(join).name, winner: comparison > 0 ? 'admin' : comparison < 0 ? 'join' : 'tie' };
  });
  const adminWins = rows.filter(r => r.winner === 'admin').length;
  const joinWins = rows.filter(r => r.winner === 'join').length;
  const winner = fouls.admin && fouls.join ? 'tie' : fouls.admin ? 'join' : fouls.join ? 'admin' : adminWins > joinWins ? 'admin' : joinWins > adminWins ? 'join' : 'tie';
  return { game: game.gameNumber || 1, round: game.round, winner, rows, fouls };
}

export function scoreGame(rounds) {
  const admin = rounds.filter(r => r.winner === 'admin').length;
  const join = rounds.filter(r => r.winner === 'join').length;
  return { admin, join, winner: admin > join ? 'admin' : join > admin ? 'join' : 'tie' };
}
