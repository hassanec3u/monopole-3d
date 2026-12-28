import React, { useState } from 'react';
import { ArrowLeftRight, Check, X } from 'lucide-react';
import { BOARD_SPACES, GROUP_COLORS } from '@shared/boardData';
import type { CreateTradePayload, GameState } from '@shared/types';

interface TradeModalProps {
  gameState: GameState;
  myPlayerId: string;
  onClose: () => void;
  onPropose: (payload: CreateTradePayload) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  gameState,
  myPlayerId,
  onClose,
  onPropose,
}) => {
  const me = gameState.players.find((p) => p.id === myPlayerId);
  const partners = gameState.players.filter((p) => p.id !== myPlayerId && !p.bankrupt);

  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? '');
  const [offerMoney, setOfferMoney] = useState(0);
  const [requestMoney, setRequestMoney] = useState(0);
  const [offerProps, setOfferProps] = useState<number[]>([]);
  const [requestProps, setRequestProps] = useState<number[]>([]);

  if (!me || partners.length === 0) return null;
  const partner = partners.find((p) => p.id === partnerId) ?? partners[0];

  const myProps = BOARD_SPACES.filter(
    (s) => gameState.properties[s.index]?.ownerId === me.id && gameState.properties[s.index]?.houses === 0,
  );
  const partnerProps = BOARD_SPACES.filter(
    (s) => gameState.properties[s.index]?.ownerId === partner.id && gameState.properties[s.index]?.houses === 0,
  );

  const toggle = (list: number[], idx: number, setter: React.Dispatch<React.SetStateAction<number[]>>) => {
    setter(list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx]);
  };

  const handleSubmit = () => {
    onPropose({
      toPlayerId: partner.id,
      offerMoney,
      requestMoney,
      offerProperties: offerProps,
      requestProperties: requestProps,
      offerJailCards: 0,
      requestJailCards: 0,
    });
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box wide glass-strong" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#f5c451' }}>
            <ArrowLeftRight size={18} /> NÉGOCIATION D’ÉCHANGE
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="deed-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, color: '#94a3b8' }}>Échanger avec :</span>
            <select
              className="input"
              style={{ maxWidth: 240, padding: '7px 10px' }}
              value={partner.id}
              onChange={(e) => {
                setPartnerId(e.target.value);
                setRequestProps([]);
                setRequestMoney(0);
              }}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.money} €)
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {/* My Offer */}
            <div className="panel-box">
              <div style={{ fontWeight: 700, fontSize: 13, color: '#6ee7b7' }}>
                Vous proposez ({me.money} € dispo)
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Argent (€)</div>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={me.money}
                  step={10}
                  value={offerMoney}
                  onChange={(e) => setOfferMoney(Math.max(0, Math.min(me.money, Number(e.target.value) || 0)))}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 170, overflowY: 'auto' }}>
                {myProps.length === 0 && (
                  <div style={{ fontSize: 12, color: '#64748b' }}>Aucune propriété échangeable</div>
                )}
                {myProps.map((sp) => {
                  const selected = offerProps.includes(sp.index);
                  return (
                    <button
                      key={sp.index}
                      className="btn btn-sm"
                      style={{
                        justifyContent: 'space-between',
                        borderColor: selected ? '#f5c451' : undefined,
                        background: selected ? 'rgba(245,196,81,0.18)' : undefined,
                      }}
                      onClick={() => toggle(offerProps, sp.index, setOfferProps)}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            background: sp.group ? GROUP_COLORS[sp.group] : '#64748b',
                          }}
                        />
                        {sp.shortName}
                      </span>
                      {selected && <Check size={13} color="#f5c451" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Partner Request */}
            <div className="panel-box">
              <div style={{ fontWeight: 700, fontSize: 13, color: '#fbbf24' }}>
                Vous demandez à {partner.name} ({partner.money} €)
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Argent (€)</div>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={partner.money}
                  step={10}
                  value={requestMoney}
                  onChange={(e) =>
                    setRequestMoney(Math.max(0, Math.min(partner.money, Number(e.target.value) || 0)))
                  }
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 170, overflowY: 'auto' }}>
                {partnerProps.length === 0 && (
                  <div style={{ fontSize: 12, color: '#64748b' }}>Aucune propriété échangeable</div>
                )}
                {partnerProps.map((sp) => {
                  const selected = requestProps.includes(sp.index);
                  return (
                    <button
                      key={sp.index}
                      className="btn btn-sm"
                      style={{
                        justifyContent: 'space-between',
                        borderColor: selected ? '#f5c451' : undefined,
                        background: selected ? 'rgba(245,196,81,0.18)' : undefined,
                      }}
                      onClick={() => toggle(requestProps, sp.index, setRequestProps)}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            background: sp.group ? GROUP_COLORS[sp.group] : '#64748b',
                          }}
                        />
                        {sp.shortName}
                      </span>
                      {selected && <Check size={13} color="#f5c451" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="btn" onClick={onClose}>
              Annuler
            </button>
            <button className="btn btn-gold" onClick={handleSubmit}>
              Envoyer la proposition
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
