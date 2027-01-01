import React, { useEffect, useState } from 'react';
import { ChevronRight, Heart, UsersRound } from 'lucide-react';
import { supabase } from './supabase.js';
import { ROWS, scoreHand, scoreRound, scoreGame, rowCards } from './kkpusoy.js';

const rowNames = { front: 'Front', middle: 'Middle', back: 'Back' };
const limits = { front: 3, middle: 5, back: 5 };
const who = (winner, role) => winner === 'tie' ? 'Tie' : winner === role ? 'You win' : 'Partner wins';

function PlayingCard({ card, selected, onClick }) {
  return <button type="button" className={`playing-card ${['♥','♦'].includes(card.suit) ? 'red' : ''} ${selected ? 'selected' : ''}`} onClick={onClick} disabled={!onClick} aria-label={`${card.label} ${card.suit}`}><span className="card-corner">{card.label}<i>{card.suit}</i></span><span className="card-suit">{card.suit}</span></button>;
}

export default function MatchTable({ session, room, bothOnline, onHome, onRoomUpdate, dealGame }) {
  const game = room?.game_state || null, role = session.role;
  const gameNumber = game?.gameNumber || 1, totalGames = game?.totalGames || 1;
  const hand = game?.hands?.[role] || [], layout = game?.layouts?.[role] || { front: [], middle: [], back: [] };
  const submitted = game?.submitted || {}, revealed = !!submitted.admin && !!submitted.join;
  const [picked, setPicked] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [stage, setStage] = useState(0), [canAdvance, setCanAdvance] = useState(false);
  const [chosenGames, setChosenGames] = useState(5), [newMatch, setNewMatch] = useState(false);
  const revealKey = revealed ? `${gameNumber}-${game.round}` : '';
  useEffect(() => {
    setStage(0); setCanAdvance(false); setPicked(null);
    if (!revealKey) return;
    const timers = [1, 2, 3, 4].map((s) => setTimeout(() => setStage(s), [0, 1200, 3200, 5200, 7300][s]));
    timers.push(setTimeout(() => setCanAdvance(true), 10500));
    return () => timers.forEach(clearTimeout);
  }, [revealKey, gameNumber, game?.round]);

  const assigned = new Set(ROWS.flatMap(row => layout[row] || []));
  const unassigned = hand.filter(card => !assigned.has(card.id));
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
    const next = { ...dealGame(nextRound), gameNumber: nextGame, totalGames: fresh ? chosenGames : totalGames, history: fresh ? [] : [...history, current] };
    if (await call('start_couple_game', { p_code: session.roomCode, p_role: role, p_game: next })) setNewMatch(false);
  }

  async function move(row) {
    if (!picked || busy || submitted[role]) return;
    const next = Object.fromEntries(ROWS.map(r => [r, (layout[r] || []).filter(id => id !== picked)]));
    if (next[row].length >= limits[row]) { setMessage(`${rowNames[row]} already has ${limits[row]} cards.`); return; }
    next[row].push(picked);
    if (await call('save_couple_layout', { p_code: session.roomCode, p_role: role, p_layout: next })) setPicked(null);
  }

  async function submit() { await call('submit_couple_hand', { p_code: session.roomCode, p_role: role }); }
  const canContinue = revealed && canAdvance && role === 'admin';
  const matchDone = revealed && game?.round === 2 && gameNumber >= totalGames;
  const gameResult = completed.find(g => g.game === gameNumber);
  const perspective = r => role === 'admin' ? [r.admin, r.join] : [r.join, r.admin];

  return <section className="game-view content-wrap match-view">
    <button className="back-link" onClick={onHome}>← All games</button>
    <div className="game-head-line"><div><div className="eyebrow">♡ PRIVATE TABLE / KKPUSOY</div><h1>Our KKPusoy table</h1><p>Two rounds make one game. Reveal each row together.</p></div><span className="round-label"><UsersRound size={14}/> {bothOnline ? 'BOTH ONLINE' : 'PARTNER OFFLINE'}</span></div>
    {!bothOnline ? <div className="deal-panel"><h2>Waiting for your partner…</h2><p>Keep both dashboards open to play.</p></div> : showSetup ? <div className="deal-panel">
      <div className="table-heart"><Heart size={20} fill="currentColor"/></div><h2>Set up your match</h2>
      {role === 'admin' ? <><p>Choose how many games to play. Each game has two rounds.</p><label className="match-select">Games <select value={chosenGames} onChange={e => setChosenGames(Number(e.target.value))}>{[1,3,5,7,9].map(n => <option key={n} value={n}>{n} {n === 1 ? 'game' : 'games'}</option>)}</select></label><button className="primary" disabled={busy} onClick={deal}>Start match <ChevronRight size={16}/></button></> : <p>Waiting for the admin to start the match.</p>}
    </div> : <>
      <div className="match-score"><div><small>GAME</small><strong>{gameNumber} / {totalGames}</strong></div><div><small>ROUND</small><strong>{game.round} / 2</strong></div><div><small>GAMES WON</small><strong>{role === 'admin' ? tally.admin : tally.join} you · {role === 'admin' ? tally.join : tally.admin} partner</strong></div><div><small>TIES</small><strong>{completed.filter(g => g.winner === 'tie').length}</strong></div></div>
      {!revealed ? <>
        <div className="round-status"><span>ARRANGE YOUR HAND</span><span>{submitted[role] ? 'Submitted · waiting for partner' : `${unassigned.length} cards left to place`}</span></div>
        <div className="arrange-board">{ROWS.map(row => <div className="arrange-row" key={row}><div className="arrange-label">{rowNames[row]} · {limits[row]} cards</div><div className="arrange-cards">{(layout[row] || []).map(id => { const card = hand.find(c => c.id === id); return card && <PlayingCard key={id} card={card} selected={picked === id} onClick={!submitted[role] ? () => setPicked(id) : undefined}/>; })}</div><button className="outline-button" disabled={!picked || busy || !!submitted[role]} onClick={() => move(row)}>Place selected</button></div>)}
          <div className="hand-tray"><strong>Your cards</strong><div className="hand-tray-cards">{unassigned.map(card => <PlayingCard key={card.id} card={card} selected={picked === card.id} onClick={!submitted[role] ? () => setPicked(card.id) : undefined}/>)}</div><small>Tap a card, then choose a row. Tap a placed card to move it.</small></div>
        </div><div className="game-controls">{submitted[role] ? <span>Hand submitted. Waiting for your partner…</span> : <button className="primary" disabled={busy || unassigned.length !== 0} onClick={submit}>Submit my hand</button>}</div>
      </> : <div className="showdown" aria-live="polite">
        {stage === 0 && <div className="fight-title">Fight! <span>♥</span></div>}
        {ROWS.map((row, i) => stage > i && <div className="reveal-row" key={row}><div className="reveal-heading"><strong>{rowNames[row]} row</strong><span>{who(current.rows[i].winner, role)}</span></div><div className="reveal-players">{[role, role === 'admin' ? 'join' : 'admin'].map((seat, j) => <div className="reveal-hand" key={seat}><small>{j ? 'Partner' : 'You'} · {scoreHand(rowCards(game, seat, row)).name}</small><div>{rowCards(game, seat, row).map(card => <PlayingCard key={card.id} card={card}/>)}</div></div>)}</div></div>)}
        {stage >= 4 && current && <div className="result-panel result-appear"><h2>{who(current.winner, role)} this round!</h2>{(current.fouls.admin || current.fouls.join) && <p>{current.fouls.admin && current.fouls.join ? 'Both hands foul.' : `${current.fouls[role] ? 'Your' : 'Your partner’s'} rows are out of order.`}</p>}
          {game.round === 2 && gameResult && <><strong>Game {gameNumber} · {who(gameResult.winner, role)}</strong><p>{role === 'admin' ? gameResult.admin : gameResult.join} round wins for you · {role === 'admin' ? gameResult.join : gameResult.admin} for your partner</p></>}
          {matchDone && <h2>Match complete · {who(tally.winner, role)}</h2>}
        </div>}
        <div className="game-controls">{canContinue && !matchDone && <button className="primary" disabled={busy} onClick={deal}>{game.round === 1 ? 'Deal round 2' : `Start game ${gameNumber + 1}`} <ChevronRight size={16}/></button>}{matchDone && stage >= 4 && role === 'admin' && <button className="primary" onClick={() => setNewMatch(true)}>Set up another match</button>}{stage >= 4 && role === 'join' && !matchDone && <span>Waiting for the admin to continue.</span>}</div>
      </div>}
    </>}
    {message && <div className="error game-error">{message}</div>}
  </section>;
}
