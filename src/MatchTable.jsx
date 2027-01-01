import React, { useEffect, useState } from 'react';
import { ChevronRight, Heart, UsersRound } from 'lucide-react';
import { supabase } from './supabase.js';
import { ROWS, dealtLayout, isMisSet, scoreHand, scoreRound, scoreGame, rowCards } from './kkpusoy.js';

const rowNames = { front: 'Front', middle: 'Middle', back: 'Back' };
const limits = { front: 3, middle: 5, back: 5 };
const who = (winner, role) => winner === 'tie' ? 'Tie' : winner === role ? 'You win' : 'Partner wins';
const rankings = [
  ['Straight flush', '✦', 'Five consecutive cards of one suit'], ['Four of a kind', '✿', 'Four cards of the same rank'],
  ['Full house', '♥', 'Three of a kind and a pair'], ['Flush', '♦', 'Five cards of one suit'],
  ['Straight', '♠', 'Five consecutive cards'], ['Three of a kind', '✿', 'Three cards of the same rank'],
  ['Two pairs', '♡', 'Two different pairs'], ['One pair', '♥', 'Two cards of the same rank'], ['High card', '♣', 'No matching combination']
];
function RankBadge({ name }) {
  const index = rankings.findIndex(([label]) => label === name);
  return <span className={`rank-badge rank-tone-${Math.max(index, 0)}`}><i>{rankings[index]?.[1] || '♡'}</i>{name}</span>;
}

function PlayingCard({ card, selected, onClick }) {
  return <button type="button" className={`playing-card ${['♥','♦'].includes(card.suit) ? 'red' : ''} ${selected ? 'selected' : ''}`} onClick={onClick} disabled={!onClick} aria-label={`${card.label} ${card.suit}`}><span className="card-corner">{card.label}<i>{card.suit}</i></span><span className="card-suit">{card.suit}</span></button>;
}

export default function MatchTable({ session, room, bothOnline, onHome, onRoomUpdate, dealGame }) {
  const game = room?.game_state || null, role = session.role;
  const gameNumber = game?.gameNumber || 1, totalGames = game?.totalGames || 1;
  const hand = game?.hands?.[role] || [], layout = game?.layouts?.[role] || { front: [], middle: [], back: [] };
  const submitted = game?.submitted || {};
  const earlyMisSet = !(submitted.admin && submitted.join) &&
    ((!!submitted.admin && isMisSet(game, 'admin')) || (!!submitted.join && isMisSet(game, 'join')));
  const revealed = (!!submitted.admin && !!submitted.join) || earlyMisSet;
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [stage, setStage] = useState(0), [canAdvance, setCanAdvance] = useState(false);
  const [chosenGames, setChosenGames] = useState(5), [newMatch, setNewMatch] = useState(false);
  const [shuffling, setShuffling] = useState(false), [guide, setGuide] = useState(false);
  const [picked, setPicked] = useState(null);
  const shuffleKey = game ? `${gameNumber}-${game.round}` : '';
  useEffect(() => {
    setPicked(null);
    if (!shuffleKey || submitted[role] || revealed) { setShuffling(false); return; }
    setShuffling(true);
    const timer = setTimeout(() => setShuffling(false), 1700);
    return () => clearTimeout(timer);
  }, [shuffleKey]);
  const revealKey = revealed ? `${gameNumber}-${game.round}` : '';
  useEffect(() => {
    setStage(0); setCanAdvance(false);
    if (!revealKey) return;
    const timers = earlyMisSet ? [setTimeout(() => setStage(4), 1200)] : [1, 2, 3, 4].map((s) => setTimeout(() => setStage(s), [0, 1200, 3200, 5200, 7300][s]));
    timers.push(setTimeout(() => setCanAdvance(true), earlyMisSet ? 6500 : 10500));
    return () => timers.forEach(clearTimeout);
  }, [revealKey, gameNumber, game?.round]);

  const prepared = ROWS.every(row => (layout[row] || []).length === limits[row]);
  const misSet = prepared && isMisSet(game, role);
  const current = scoreRound(game), history = game?.history || [];
  const rounds = current && stage >= 4 ? [...history, current] : history;
  const completed = Array.from({ length: totalGames }, (_, i) => {
    const entries = rounds.filter(r => r.game === i + 1);
    return entries.length === 2 ? { game: i + 1, ...scoreGame(entries) } : null;
  }).filter(Boolean);
  const tally = scoreGame(completed);
  const showSetup = !game || newMatch;

  async function call(name, args) {
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.rpc(name, args);
      if (error) throw error;
      onRoomUpdate({ ...room, game_state: data });
      return true;
    } catch (error) { setMessage(error.message || 'Could not update the table.'); return false; }
    finally { setBusy(false); }
  }

  async function deal() {
    const fresh = showSetup;
    const nextGame = fresh ? 1 : game.round === 1 ? gameNumber : gameNumber + 1;
    const nextRound = fresh || game.round === 2 ? 1 : 2;
    const dealt = dealGame(nextRound);
    const next = { ...dealt, layouts: { admin: dealtLayout(dealt.hands.admin), join: dealtLayout(dealt.hands.join) }, gameNumber: nextGame, totalGames: fresh ? chosenGames : totalGames, history: fresh ? [] : [...history, current] };
    if (await call('start_couple_game', { p_code: session.roomCode, p_role: role, p_game: next })) setNewMatch(false);
  }

  async function prepare() {
    const next = dealtLayout(hand);
    if (ROWS.some(row => next[row].length !== limits[row])) { setMessage('Could not prepare this hand. Deal a new match.'); return; }
    if (await call('save_couple_layout', { p_code: session.roomCode, p_role: role, p_layout: next })) {
      setShuffling(true); setTimeout(() => setShuffling(false), 1700);
    }
  }

  async function selectCard(id) {
    if (busy || submitted[role]) return;
    if (!picked) { setPicked(id); return; }
    if (picked === id) { setPicked(null); return; }
    const next = Object.fromEntries(ROWS.map(row => [row, (layout[row] || []).map(cardId => cardId === picked ? id : cardId === id ? picked : cardId)]));
    if (await call('save_couple_layout', { p_code: session.roomCode, p_role: role, p_layout: next })) setPicked(null);
  }

  async function submit() { await call('submit_couple_hand', { p_code: session.roomCode, p_role: role }); }
  const canContinue = revealed && canAdvance && role === 'admin';
  const matchDone = revealed && game?.round === 2 && gameNumber >= totalGames;
  const gameResult = completed.find(g => g.game === gameNumber);
  return <section className="game-view content-wrap match-view">
    <button className="back-link" onClick={onHome}>← All games</button>
    <div className="game-head-line"><div><div className="eyebrow">♡ PRIVATE TABLE / KKPUSOY</div><h1>Our KKPusoy table</h1><p>Two rounds make one game. Reveal each row together.</p></div><span className="round-label"><UsersRound size={14}/> {bothOnline ? 'BOTH ONLINE' : 'PARTNER OFFLINE'}</span></div>
    <button className="rank-guide-button" onClick={() => setGuide(true)}>♡ Hand rankings</button>
    {!bothOnline ? <div className="deal-panel"><h2>Waiting for your partner…</h2><p>Keep both dashboards open to play.</p></div> : showSetup ? <div className="deal-panel">
      <div className="table-heart"><Heart size={20} fill="currentColor"/></div><h2>Set up your match</h2>
      {role === 'admin' ? <><p>Choose how many games to play. Each game has two rounds.</p><label className="match-select">Games <select value={chosenGames} onChange={e => setChosenGames(Number(e.target.value))}>{[1,3,5,7,9].map(n => <option key={n} value={n}>{n} {n === 1 ? 'game' : 'games'}</option>)}</select></label><button className="primary" disabled={busy} onClick={deal}>Start match <ChevronRight size={16}/></button></> : <p>Waiting for the admin to start the match.</p>}
    </div> : <>
      <div className="match-score"><div><small>GAME</small><strong>{gameNumber} / {totalGames}</strong></div><div><small>ROUND</small><strong>{game.round} / 2</strong></div><div><small>GAMES WON</small><strong>{role === 'admin' ? tally.admin : tally.join} you · {role === 'admin' ? tally.join : tally.admin} partner</strong></div><div><small>TIES</small><strong>{completed.filter(g => g.winner === 'tie').length}</strong></div></div>
      {!revealed ? <>
        <div className="round-status"><span>ARRANGE YOUR HAND</span><span>{submitted[role] ? 'Submitted · waiting for partner' : picked ? 'Tap another card to swap' : 'Take your time'}</span></div>
        {shuffling ? <div className="shuffle-stage" aria-live="polite"><div className="shuffle-stack">{[0,1,2,3,4].map(i => <span key={i} style={{'--i':i}}>♥</span>)}</div><strong>Shuffling your cards…</strong></div> : prepared ?
          <div className="auto-board">{ROWS.map(row => {const cards = rowCards(game, role, row);return <div className="auto-row" key={row}><div className="auto-row-head"><strong>{rowNames[row]} · {limits[row]} cards</strong><RankBadge name={scoreHand(cards).name}/></div><div className="auto-cards">{cards.map(card => <PlayingCard key={card.id} card={card} selected={picked === card.id} onClick={!submitted[role] && !busy ? () => selectCard(card.id) : undefined}/>)}</div></div>})}<small>Tap one card, then another to swap them. Tap the selected card again to cancel.</small></div> :
          <div className="deal-panel"><h2>Prepare this hand</h2><p>Place this hand into random starting rows to begin swapping.</p><button className="primary" disabled={busy} onClick={prepare}>Start arranging</button></div>}
        {misSet && !submitted[role] && <div className="mis-set-warning" role="status"><strong>Mis set</strong><span>Your back must be at least as strong as your middle, and your middle at least as strong as your front. Submitting now gives the round to your partner.</span></div>}
        <div className="game-controls">{submitted[role] ? <span>Hand submitted. Waiting for your partner…</span> : <button className="primary" disabled={busy || shuffling || !prepared} onClick={submit}>Submit my hand</button>}</div>
      </> : <div className="showdown" aria-live="polite">
        {stage === 0 && <div className="fight-title">Fight! <span>♥</span></div>}
        {!earlyMisSet && ROWS.map((row, i) => stage > i && <div className="reveal-row" key={row}><div className="reveal-heading"><strong>{rowNames[row]} row</strong><span>{who(current.rows[i].winner, role)}</span></div><div className="reveal-players">{[role, role === 'admin' ? 'join' : 'admin'].map((seat, j) => <div className="reveal-hand" key={seat}><small>{j ? 'Partner' : 'You'}</small><RankBadge name={scoreHand(rowCards(game, seat, row)).name}/><div>{rowCards(game, seat, row).map(card => <PlayingCard key={card.id} card={card}/>)}</div></div>)}</div></div>)}
        {stage >= 4 && current && <div className="result-panel result-appear"><h2>{current.fouls.admin || current.fouls.join ? `Mis set · ${who(current.winner, role)}` : `${who(current.winner, role)} this round!`}</h2>{(current.fouls.admin || current.fouls.join) && <p>{current.fouls.admin && current.fouls.join ? 'Both hands are mis set. This round is a tie.' : `${current.fouls[role] ? 'Your' : 'Your partner’s'} hand is mis set. The other player wins the round.`}</p>}
          {game.round === 2 && gameResult && <><strong>Game {gameNumber} · {who(gameResult.winner, role)}</strong><p>{role === 'admin' ? gameResult.admin : gameResult.join} round wins for you · {role === 'admin' ? gameResult.join : gameResult.admin} for your partner</p></>}
          {matchDone && <h2>Match complete · {who(tally.winner, role)}</h2>}
        </div>}
        <div className="game-controls">{canContinue && !matchDone && <button className="primary" disabled={busy} onClick={deal}>{game.round === 1 ? 'Deal round 2' : `Start game ${gameNumber + 1}`} <ChevronRight size={16}/></button>}{matchDone && stage >= 4 && role === 'admin' && <button className="primary" onClick={() => setNewMatch(true)}>Set up another match</button>}{stage >= 4 && role === 'join' && !matchDone && <span>Waiting for the admin to continue.</span>}</div>
      </div>}
    </>}
    {message && <div className="error game-error">{message}</div>}
    {guide && <div className="modal-backdrop" onClick={() => setGuide(false)}><section className="rank-modal rank-guide" role="dialog" aria-modal="true" aria-label="Hand rankings" onClick={e => e.stopPropagation()}><button className="close-modal" onClick={() => setGuide(false)} aria-label="Close rankings">×</button><div className="eyebrow">♡ CARD GUIDE</div><h2>Hand rankings</h2><p className="modal-sub">Strongest to weakest for five cards. The front row uses three cards.</p><ol>{rankings.map(([name, icon, description], i) => <li key={name}><span className="rank-number">{String(i + 1).padStart(2, '0')}</span><RankBadge name={name}/><small>{description}</small></li>)}</ol></section></div>}
  </section>;
}
