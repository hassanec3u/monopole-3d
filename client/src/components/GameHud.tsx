import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Briefcase,
  Camera,
  Check,
  Copy,
  Dices,
  Eye,
  Gavel,
  KeyRound,
  LogOut,
  MessageSquare,
  RotateCcw,
  ScrollText,
  Send,
  ShoppingBag,
  Skull,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BOARD_SPACES, TOKEN_META } from '@shared/boardData';
import type { GameState } from '@shared/types';
import type { CameraMode } from '../scene/MonopolyScene';

interface GameHudProps {
  gameState: GameState;
  myPlayerId: string | null;
  cameraMode: CameraMode;
  muted: boolean;
  onChangeCamera: (mode: CameraMode) => void;
  onToggleMute: () => void;
  onRoll: () => void;
  onBuy: () => void;
  onDecline: () => void;
  onEndTurn: () => void;
  onPayJail: () => void;
  onUseJailCard: () => void;
  onPayDebt: () => void;
  onBankrupt: () => void;
  onOpenPortfolio: () => void;
  onOpenTrade: () => void;
  onAcceptTrade: () => void;
  onRejectTrade: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onRestart: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  gameState,
  myPlayerId,
  cameraMode,
  muted,
  onChangeCamera,
  onToggleMute,
  onRoll,
  onBuy,
  onDecline,
  onEndTurn,
  onPayJail,
  onUseJailCard,
  onPayDebt,
  onBankrupt,
  onOpenPortfolio,
  onOpenTrade,
  onAcceptTrade,
  onRejectTrade,
  onSendChat,
  onLeaveRoom,
  onRestart,
}) => {
  const [feedTab, setFeedTab] = useState<'log' | 'chat'>('log');
  const [feedOpen, setFeedOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 900 : true),
  );
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const me = gameState.players.find((p) => p.id === myPlayerId);
  const isMyTurn = currentPlayer?.id === myPlayerId;

  // Spacebar shortcut to roll or end turn
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' && isMyTurn) {
        e.preventDefault();
        if (gameState.phase === 'waiting_roll') onRoll();
        else if (gameState.phase === 'turn_end') onEndTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMyTurn, gameState.phase, onRoll, onEndTurn]);

  const copyRoom = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${gameState.roomCode}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const pendingBuySpace =
    gameState.pendingBuySpace !== null ? BOARD_SPACES[gameState.pendingBuySpace] : null;

  const incomingTrade =
    gameState.activeTrade && gameState.activeTrade.toPlayerId === myPlayerId
      ? gameState.activeTrade
      : null;

  const myDebt =
    gameState.pendingDebt && gameState.pendingDebt.debtorId === myPlayerId
      ? gameState.pendingDebt
      : null;

  const winner = gameState.winnerId
    ? gameState.players.find((p) => p.id === gameState.winnerId)
    : null;

  return (
    <div className="hud-layer">
      {/* TOP BAR */}
      <div className="hud-topbar">
        <div className="hud-topbar-group">
          <div className="hud-chip glass hide-mobile">
            <span style={{ fontFamily: 'var(--font-display)', color: '#f5c451', fontWeight: 800 }}>
              MONOPOLE 3D
            </span>
            <span style={{ color: '#64748b' }}>•</span>
            <span>Tour {gameState.turnNumber}</span>
          </div>

          <button className="hud-chip glass" style={{ cursor: 'pointer', color: '#f8fafc' }} onClick={copyRoom}>
            {copied ? <Check size={14} color="#6ee7b7" /> : <Copy size={14} color="#f5c451" />}
            <span>{copied ? 'Copié !' : gameState.roomCode}</span>
          </button>

          {gameState.rules.freeParkingJackpot && (
            <div className="hud-chip glass" style={{ color: '#fde68a' }}>
              🅿️ <span className="hide-mobile">Cagnotte :</span> <strong>{gameState.freeParkingPot} €</strong>
            </div>
          )}
        </div>

        <div className="hud-topbar-group">
          <div className="glass" style={{ display: 'flex', borderRadius: 12, padding: 3, gap: 2 }}>
            {(
              [
                ['free', 'Libre'],
                ['follow', 'Suivi'],
                ['top', 'Dessus'],
              ] as [CameraMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                className={`btn btn-sm ${cameraMode === mode ? 'btn-gold' : ''}`}
                style={{ border: 'none', padding: '5px 8px' }}
                onClick={() => onChangeCamera(mode)}
              >
                {mode === 'follow' ? <Eye size={13} /> : <Camera size={13} />}
                <span className="hide-mobile">{label}</span>
              </button>
            ))}
          </div>

          <button className="btn btn-sm glass" onClick={onToggleMute} title="Son">
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button className="btn btn-sm glass" onClick={() => setFeedOpen((v) => !v)} title="Journal & Chat">
            <MessageSquare size={15} />
          </button>

          <button className="btn btn-sm glass" onClick={onLeaveRoom} title="Quitter la partie">
            <LogOut size={15} />
          </button>
        </div>
      </div>

      {/* LEFT PLAYER ROSTER */}
      <div className="hud-players">
        {gameState.players.map((p, idx) => {
          const isTurn = idx === gameState.currentPlayerIndex && gameState.status === 'playing';
          const propCount = Object.values(gameState.properties).filter((pr) => pr.ownerId === p.id).length;
          return (
            <div
              key={p.id}
              className={`player-card glass ${isTurn ? 'active-turn' : ''} ${p.bankrupt ? 'bankrupt' : ''}`}
            >
              <div className="player-row-top">
                <div className="player-identity">
                  <span className="color-dot" style={{ background: p.color, color: p.color }} />
                  <span style={{ fontSize: 16 }}>{TOKEN_META[p.token].emoji}</span>
                  <span className="player-name">
                    {p.name} {p.id === myPlayerId ? '(Moi)' : ''}
                  </span>
                </div>
                <span className="player-cash">{p.money} €</span>
              </div>
              <div className="player-meta">
                <span>
                  {propCount} bien{propCount > 1 ? 's' : ''} • Valeur {p.netWorth} €
                </span>
                <span>
                  {p.bankrupt
                    ? '💀 Faillite'
                    : p.inJail
                      ? '🔒 Prison'
                      : !p.connected && !p.isBot
                        ? '⚠️ Hors ligne'
                        : p.isBot
                          ? '🤖 IA'
                          : isTurn
                            ? '🎲 En jeu'
                            : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* DRAWN CARD BANNER */}
      {gameState.activeCard && (
        <div className={`card-banner ${gameState.activeCard.card.deck}`}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, opacity: 0.9 }}>
            {gameState.activeCard.card.deck === 'chance' ? 'CARTE CHANCE' : 'CAISSE DE COMMUNAUTÉ'}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 800, margin: '4px 0' }}>
            {gameState.activeCard.card.title}
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.95 }}>{gameState.activeCard.card.description}</div>
        </div>
      )}

      {/* RIGHT LOG & CHAT FEED */}
      {feedOpen && (
        <div className="hud-feed glass">
          <div className="feed-tabs">
            <button
              className={`feed-tab ${feedTab === 'log' ? 'active' : ''}`}
              onClick={() => setFeedTab('log')}
            >
              <ScrollText size={13} /> Journal
            </button>
            <button
              className={`feed-tab ${feedTab === 'chat' ? 'active' : ''}`}
              onClick={() => setFeedTab('chat')}
            >
              <MessageSquare size={13} /> Chat ({gameState.chat.length})
            </button>
          </div>

          {feedTab === 'log' ? (
            <div className="feed-body">
              {gameState.logs.map((entry) => (
                <div key={entry.id} className={`log-item ${entry.type}`}>
                  {entry.text}
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="feed-body">
                {gameState.chat.length === 0 ? (
                  <div style={{ color: '#64748b', textAlign: 'center', marginTop: 24 }}>
                    Envoyez un message aux autres joueurs…
                  </div>
                ) : (
                  gameState.chat.map((m) => (
                    <div key={m.id} className="log-item" style={{ borderLeftColor: m.playerColor }}>
                      <strong style={{ color: m.playerColor }}>{m.playerName} :</strong> {m.text}
                    </div>
                  ))
                )}
              </div>
              <form
                className="chat-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  onSendChat(chatText);
                  setChatText('');
                }}
              >
                <input
                  className="input"
                  style={{ padding: '7px 10px', fontSize: 12.5 }}
                  placeholder="Écrire un message…"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button className="btn btn-gold btn-sm" type="submit">
                  <Send size={13} />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* INCOMING TRADE BANNER */}
      {incomingTrade && (
        <div className="modal-overlay">
          <div className="modal-box glass-strong">
            <div className="deed-header" style={{ background: '#4c1d95' }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.4 }}>PROPOSITION D’ÉCHANGE</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, marginTop: 4 }}>
                {gameState.players.find((p) => p.id === incomingTrade.fromPlayerId)?.name} vous propose :
              </div>
            </div>
            <div className="deed-body">
              <div className="panel-box" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, color: '#6ee7b7', fontWeight: 700 }}>Vous recevez :</div>
                <div style={{ fontSize: 13.5 }}>
                  {incomingTrade.offerMoney > 0 && <div>• {incomingTrade.offerMoney} €</div>}
                  {incomingTrade.offerProperties.map((idx) => (
                    <div key={idx}>• {BOARD_SPACES[idx].name}</div>
                  ))}
                  {incomingTrade.offerMoney === 0 && incomingTrade.offerProperties.length === 0 && (
                    <div style={{ color: '#94a3b8' }}>Rien</div>
                  )}
                </div>
              </div>
              <div className="panel-box" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, color: '#fca5a5', fontWeight: 700 }}>En échange de :</div>
                <div style={{ fontSize: 13.5 }}>
                  {incomingTrade.requestMoney > 0 && <div>• {incomingTrade.requestMoney} €</div>}
                  {incomingTrade.requestProperties.map((idx) => (
                    <div key={idx}>• {BOARD_SPACES[idx].name}</div>
                  ))}
                  {incomingTrade.requestMoney === 0 && incomingTrade.requestProperties.length === 0 && (
                    <div style={{ color: '#94a3b8' }}>Rien</div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-danger" onClick={onRejectTrade}>
                  Refuser
                </button>
                <button className="btn btn-emerald" onClick={onAcceptTrade}>
                  Accepter l’échange
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM FLOATING ACTION DOCK */}
      {gameState.status === 'playing' && (
        <div className="hud-dock glass-strong">
          {gameState.lastDice && (
            <div className="dice-badge-pair" title="Dernier lancer">
              <div className="die-chip">{gameState.lastDice.d1}</div>
              <div className="die-chip">{gameState.lastDice.d2}</div>
            </div>
          )}

          <div className="turn-status">
            <span className="turn-label">
              {isMyTurn ? 'C’est votre tour !' : `Tour de ${currentPlayer?.name}`}
            </span>
            <span className="turn-main">
              {gameState.phase === 'waiting_roll' &&
                (currentPlayer?.inJail ? 'En prison — lancez ou payez' : 'En attente du lancer de dés')}
              {gameState.phase === 'awaiting_buy_decision' &&
                pendingBuySpace &&
                `${pendingBuySpace.name} (${pendingBuySpace.price} €)`}
              {gameState.phase === 'auction' && 'Enchères en cours !'}
              {gameState.phase === 'resolving_debt' &&
                `Dette de ${gameState.pendingDebt?.amount ?? 0} € à régler`}
              {gameState.phase === 'turn_end' && 'Gérez vos biens ou terminez le tour'}
            </span>
          </div>

          {/* Primary Contextual Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isMyTurn && gameState.phase === 'waiting_roll' && (
              <>
                {me?.inJail && (
                  <>
                    <button className="btn btn-sm" disabled={me.money < 50} onClick={onPayJail}>
                      Payer 50 €
                    </button>
                    {me.jailFreeCards > 0 && (
                      <button className="btn btn-emerald btn-sm" onClick={onUseJailCard}>
                        <KeyRound size={14} /> Carte Prison
                      </button>
                    )}
                  </>
                )}
                <button className="btn btn-gold btn-lg" onClick={onRoll}>
                  <Dices size={18} /> {me?.inJail ? 'Tenter le double' : 'Lancer les dés'}
                </button>
              </>
            )}

            {isMyTurn && gameState.phase === 'awaiting_buy_decision' && pendingBuySpace && (
              <>
                <button
                  className="btn btn-emerald btn-lg"
                  disabled={(me?.money ?? 0) < (pendingBuySpace.price ?? 0)}
                  onClick={onBuy}
                >
                  <ShoppingBag size={17} /> Acheter ({pendingBuySpace.price} €)
                </button>
                <button className="btn" onClick={onDecline}>
                  <Gavel size={16} /> {gameState.rules.auctionsEnabled ? 'Enchères' : 'Passer'}
                </button>
              </>
            )}

            {myDebt && (
              <>
                <button
                  className="btn btn-emerald"
                  disabled={(me?.money ?? 0) < myDebt.amount}
                  onClick={onPayDebt}
                >
                  Payer {myDebt.amount} €
                </button>
                <button className="btn btn-danger" onClick={onBankrupt}>
                  <Skull size={15} /> Faillite
                </button>
              </>
            )}

            {isMyTurn && gameState.phase === 'turn_end' && (
              <button className="btn btn-gold btn-lg" onClick={onEndTurn}>
                Fin du tour
              </button>
            )}

            {/* Always-available player tools */}
            {me && !me.bankrupt && (
              <>
                <button className="btn" onClick={onOpenPortfolio}>
                  <Briefcase size={15} /> Mes biens
                </button>
                <button
                  className="btn"
                  disabled={Boolean(gameState.activeTrade)}
                  onClick={onOpenTrade}
                >
                  <ArrowLeftRight size={15} /> Échanger
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {gameState.status === 'finished' && (
        <div className="modal-overlay">
          <div className="modal-box glass-strong" style={{ textAlign: 'center', padding: 28 }}>
            <Trophy size={54} color="#f5c451" style={{ margin: '0 auto 10px' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#f5c451' }}>
              VICTOIRE !
            </div>
            <div style={{ fontSize: 16, marginTop: 8, marginBottom: 18 }}>
              <strong>{winner?.name ?? 'Un joueur'}</strong> domine l’immobilier parisien avec{' '}
              <strong style={{ color: '#6ee7b7' }}>{winner?.netWorth ?? 0} €</strong> de patrimoine !
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              {me?.isHost && (
                <button className="btn btn-gold btn-lg" onClick={onRestart}>
                  <RotateCcw size={17} /> Nouvelle partie
                </button>
              )}
              <button className="btn btn-lg" onClick={onLeaveRoom}>
                Quitter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
