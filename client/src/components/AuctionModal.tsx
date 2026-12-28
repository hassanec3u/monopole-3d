import React, { useEffect, useState } from 'react';
import { Gavel, Timer } from 'lucide-react';
import { BOARD_SPACES, GROUP_COLORS } from '@shared/boardData';
import type { GameState } from '@shared/types';

interface AuctionModalProps {
  gameState: GameState;
  myPlayerId: string | null;
  onBid: (amount: number) => void;
  onPass: () => void;
}

export const AuctionModal: React.FC<AuctionModalProps> = ({
  gameState,
  myPlayerId,
  onBid,
  onPass,
}) => {
  const auction = gameState.auction;
  const [secondsLeft, setSecondsLeft] = useState(10);

  useEffect(() => {
    if (!auction) return;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((auction.endsAt - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [auction]);

  if (!auction) return null;

  const space = BOARD_SPACES[auction.spaceIndex];
  const me = gameState.players.find((p) => p.id === myPlayerId);
  const leader = auction.highestBidderId
    ? gameState.players.find((p) => p.id === auction.highestBidderId)
    : null;

  const hasPassed = Boolean(myPlayerId && auction.passedPlayerIds.includes(myPlayerId));
  const isLeader = auction.highestBidderId === myPlayerId;
  const minBid = Math.max(10, auction.highestBid + 10);
  const headerColor = space.group ? GROUP_COLORS[space.group] : '#1e293b';

  return (
    <div className="modal-overlay">
      <div className="modal-box glass-strong">
        <div className="deed-header" style={{ background: headerColor }}>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
            <Gavel size={15} /> ENCHÈRES EN DIRECT
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {space.name}
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 2 }}>
            Prix catalogue : {space.price} €
          </div>
        </div>

        <div className="deed-body">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 14px',
              borderRadius: 12,
              background: 'rgba(245,196,81,0.1)',
              border: '1px solid rgba(245,196,81,0.35)',
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: '#cbd5e1', textTransform: 'uppercase' }}>
                Meilleure offre
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#f5c451' }}>
                {auction.highestBid > 0 ? `${auction.highestBid} €` : 'Aucune offre'}
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                {leader ? `Détenue par ${leader.name}` : 'Soyez le premier à enchérir !'}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: '8px 14px',
                borderRadius: 12,
                background: secondsLeft <= 3 ? 'rgba(239,68,68,0.28)' : 'rgba(255,255,255,0.06)',
              }}
            >
              <Timer size={16} color={secondsLeft <= 3 ? '#fca5a5' : '#f5c451'} />
              <span style={{ fontSize: 20, fontWeight: 800 }}>{secondsLeft}s</span>
            </div>
          </div>

          {me && !me.bankrupt && (
            <>
              {hasPassed ? (
                <div style={{ textAlign: 'center', fontSize: 13, color: '#94a3b8', padding: '10px 0' }}>
                  Vous vous êtes retiré de cette enchère.
                </div>
              ) : isLeader ? (
                <div style={{ textAlign: 'center', fontSize: 13.5, color: '#6ee7b7', fontWeight: 700, padding: '10px 0' }}>
                  Vous menez l’enchère ! Attente des autres joueurs…
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                    {[minBid, minBid + 20, minBid + 50].map((amt) => (
                      <button
                        key={amt}
                        className="btn btn-gold"
                        disabled={me.money < amt}
                        onClick={() => onBid(amt)}
                      >
                        {amt} €
                      </button>
                    ))}
                  </div>
                  <button className="btn" onClick={onPass}>
                    Passer mon tour
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
