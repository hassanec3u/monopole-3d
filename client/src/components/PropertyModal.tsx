import React from 'react';
import { Building2, Home, Landmark, X } from 'lucide-react';
import {
  BOARD_SPACES,
  COLOR_GROUP_INDICES,
  GROUP_COLORS,
  GROUP_LABELS,
  getMortgageValue,
  getUnmortgageCost,
  isOwnableSpace,
} from '@shared/boardData';
import type { GameState } from '@shared/types';

interface PropertyModalProps {
  spaceIndex: number;
  gameState: GameState;
  myPlayerId: string | null;
  onClose: () => void;
  onBuild: (spaceIndex: number) => void;
  onSellHouse: (spaceIndex: number) => void;
  onMortgage: (spaceIndex: number) => void;
  onUnmortgage: (spaceIndex: number) => void;
}

export const PropertyModal: React.FC<PropertyModalProps> = ({
  spaceIndex,
  gameState,
  myPlayerId,
  onClose,
  onBuild,
  onSellHouse,
  onMortgage,
  onUnmortgage,
}) => {
  const space = BOARD_SPACES[spaceIndex];
  if (!space) return null;

  const prop = gameState.properties[spaceIndex];
  const owner = prop?.ownerId ? gameState.players.find((p) => p.id === prop.ownerId) : null;
  const isMine = owner?.id === myPlayerId;

  const groupIndices = space.group ? COLOR_GROUP_INDICES[space.group] : [];
  const ownsFullGroup =
    Boolean(space.group && owner) &&
    groupIndices.every((idx) => gameState.properties[idx]?.ownerId === owner?.id);

  const headerColor = space.group ? GROUP_COLORS[space.group] : '#1e293b';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="deed-header" style={{ background: headerColor, position: 'relative' }}>
          <button
            onClick={onClose}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              background: 'rgba(0,0,0,0.35)',
              border: 'none',
              borderRadius: 8,
              color: '#fff',
              width: 30,
              height: 30,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, opacity: 0.9 }}>
            {space.group ? `TITRE DE PROPRIÉTÉ • ${GROUP_LABELS[space.group].toUpperCase()}` : 'CASE DU PLATEAU'}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {space.name}
          </div>
          {space.price && (
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4, opacity: 0.95 }}>
              Valeur d’achat : {space.price} €
            </div>
          )}
        </div>

        <div className="deed-body">
          {isOwnableSpace(space) && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.04)',
                fontSize: 13,
              }}
            >
              <span style={{ color: '#94a3b8' }}>Propriétaire</span>
              {owner ? (
                <span style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="color-dot" style={{ background: owner.color, color: owner.color }} />
                  {owner.name} {prop.mortgaged ? '(Hypothéqué)' : ''}
                </span>
              ) : (
                <span style={{ color: '#6ee7b7', fontWeight: 700 }}>Disponible à l’achat</span>
              )}
            </div>
          )}

          {space.type === 'property' && space.rents && (
            <div className="rent-table">
              <div className={`rent-row ${prop?.houses === 0 && !ownsFullGroup ? 'highlight' : ''}`}>
                <span>Loyer terrain nu</span>
                <span>{space.rents[0]} €</span>
              </div>
              <div className={`rent-row ${prop?.houses === 0 && ownsFullGroup ? 'highlight' : ''}`}>
                <span>Loyer avec monopole (x2)</span>
                <span>{space.rents[0] * 2} €</span>
              </div>
              {[1, 2, 3, 4].map((h) => (
                <div key={h} className={`rent-row ${prop?.houses === h ? 'highlight' : ''}`}>
                  <span>Avec {h} maison{h > 1 ? 's' : ''}</span>
                  <span>{space.rents![h]} €</span>
                </div>
              ))}
              <div className={`rent-row ${prop?.houses === 5 ? 'highlight' : ''}`}>
                <span>Avec 1 Hôtel</span>
                <span>{space.rents[5]} €</span>
              </div>
              <div className="rent-row" style={{ marginTop: 4 }}>
                <span>Coût d’une maison / hôtel</span>
                <strong>{space.houseCost} €</strong>
              </div>
              <div className="rent-row">
                <span>Valeur hypothécaire</span>
                <strong>{getMortgageValue(space)} €</strong>
              </div>
            </div>
          )}

          {space.type === 'railroad' && (
            <div className="rent-table">
              <div className="rent-row"><span>1 Gare possédée</span><strong>25 €</strong></div>
              <div className="rent-row"><span>2 Gares possédées</span><strong>50 €</strong></div>
              <div className="rent-row"><span>3 Gares possédées</span><strong>100 €</strong></div>
              <div className="rent-row"><span>4 Gares possédées</span><strong>200 €</strong></div>
              <div className="rent-row"><span>Valeur hypothécaire</span><strong>{getMortgageValue(space)} €</strong></div>
            </div>
          )}

          {space.type === 'utility' && (
            <div className="rent-table">
              <div className="rent-row"><span>1 Service possédé</span><strong>4 × score des dés</strong></div>
              <div className="rent-row"><span>2 Services possédés</span><strong>10 × score des dés</strong></div>
              <div className="rent-row"><span>Valeur hypothécaire</span><strong>{getMortgageValue(space)} €</strong></div>
            </div>
          )}

          {!isOwnableSpace(space) && (
            <div style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55 }}>
              {space.type === 'go' && 'Chaque passage par la Case Départ vous rapporte 200 €.'}
              {space.type === 'jail' && 'Simple visite si vous y arrivez normalement. En prison, faites un double ou payez 50 €.'}
              {space.type === 'freeparking' &&
                (gameState.rules.freeParkingJackpot
                  ? `Cagnotte actuelle accumulée : ${gameState.freeParkingPot} € !`
                  : 'Zone de repos gratuite, aucun loyer à payer.')}
              {space.type === 'gotojail' && 'Envoie directement votre pion en Prison sans passer par la Case Départ.'}
              {space.type === 'tax' && `Payez ${space.taxAmount} € à la banque${gameState.rules.freeParkingJackpot ? ' (versés dans la cagnotte du Parc Gratuit)' : ''}.`}
              {space.type === 'chance' && 'Piochez une carte Chance !'}
              {space.type === 'chest' && 'Piochez une carte Caisse de Communauté !'}
            </div>
          )}

          {/* Owner Quick Management Actions */}
          {isMine && isOwnableSpace(space) && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                marginTop: 6,
                paddingTop: 12,
                borderTop: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {space.type === 'property' && (
                <>
                  <button
                    className="btn btn-emerald btn-sm"
                    disabled={!ownsFullGroup || prop.mortgaged || prop.houses >= 5}
                    onClick={() => onBuild(spaceIndex)}
                  >
                    {prop.houses === 4 ? <Building2 size={14} /> : <Home size={14} />}
                    {prop.houses === 4 ? `Hôtel (${space.houseCost} €)` : `Maison (${space.houseCost} €)`}
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={prop.houses <= 0}
                    onClick={() => onSellHouse(spaceIndex)}
                  >
                    Vendre (+{Math.floor((space.houseCost ?? 0) / 2)} €)
                  </button>
                </>
              )}

              {!prop.mortgaged ? (
                <button
                  className="btn btn-sm"
                  style={{ gridColumn: space.type === 'property' ? 'span 2' : 'span 2' }}
                  disabled={prop.houses > 0}
                  onClick={() => onMortgage(spaceIndex)}
                >
                  <Landmark size={14} /> Hypothéquer (+{getMortgageValue(space)} €)
                </button>
              ) : (
                <button
                  className="btn btn-gold btn-sm"
                  style={{ gridColumn: 'span 2' }}
                  onClick={() => onUnmortgage(spaceIndex)}
                >
                  <Landmark size={14} /> Lever l’hypothèque (-{getUnmortgageCost(space)} €)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
