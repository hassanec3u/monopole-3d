import React from 'react';
import { Building2, Home, Landmark, X } from 'lucide-react';
import {
  BOARD_SPACES,
  COLOR_GROUP_INDICES,
  GROUP_COLORS,
  GROUP_LABELS,
  getMortgageValue,
  getUnmortgageCost,
} from '@shared/boardData';
import type { ColorGroup, GameState } from '@shared/types';

interface PortfolioDrawerProps {
  gameState: GameState;
  myPlayerId: string;
  onClose: () => void;
  onFocusSpace: (spaceIndex: number) => void;
  onBuild: (spaceIndex: number) => void;
  onSellHouse: (spaceIndex: number) => void;
  onMortgage: (spaceIndex: number) => void;
  onUnmortgage: (spaceIndex: number) => void;
}

const GROUP_ORDER: ColorGroup[] = [
  'brown',
  'lightblue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'darkblue',
  'railroad',
  'utility',
];

export const PortfolioDrawer: React.FC<PortfolioDrawerProps> = ({
  gameState,
  myPlayerId,
  onClose,
  onFocusSpace,
  onBuild,
  onSellHouse,
  onMortgage,
  onUnmortgage,
}) => {
  const me = gameState.players.find((p) => p.id === myPlayerId);
  if (!me) return null;

  const ownedSpaces = BOARD_SPACES.filter((s) => gameState.properties[s.index]?.ownerId === myPlayerId);

  return (
    <div className="modal-overlay" style={{ justifyContent: 'flex-end', padding: 0 }} onClick={onClose}>
      <div className="drawer-panel glass-strong" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 800, color: '#f5c451' }}>
              MON PATRIMOINE
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              Liquidités : <strong style={{ color: '#6ee7b7' }}>{me.money} €</strong> • {ownedSpaces.length} bien(s)
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {ownedSpaces.length === 0 ? (
          <div style={{ fontSize: 13.5, color: '#94a3b8', padding: '32px 0', textAlign: 'center' }}>
            Vous ne possédez encore aucune propriété. Lancez les dés pour bâtir votre empire parisien !
          </div>
        ) : (
          GROUP_ORDER.map((group) => {
            const indices = COLOR_GROUP_INDICES[group];
            const myInGroup = indices.filter((idx) => gameState.properties[idx]?.ownerId === myPlayerId);
            if (myInGroup.length === 0) return null;
            const hasMonopoly = myInGroup.length === indices.length && group !== 'railroad' && group !== 'utility';

            return (
              <div key={group} className="panel-box" style={{ padding: 12, gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700 }}>
                    <span style={{ width: 12, height: 12, borderRadius: 3, background: GROUP_COLORS[group] }} />
                    {GROUP_LABELS[group]} ({myInGroup.length}/{indices.length})
                  </span>
                  {hasMonopoly && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: 'rgba(245,196,81,0.2)',
                        color: '#f5c451',
                      }}
                    >
                      MONOPOLE
                    </span>
                  )}
                </div>

                {myInGroup.map((idx) => {
                  const sp = BOARD_SPACES[idx];
                  const prop = gameState.properties[idx];
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.035)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button
                          onClick={() => onFocusSpace(idx)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: prop.mortgaged ? '#94a3b8' : '#f8fafc',
                            fontWeight: 700,
                            fontSize: 13,
                            cursor: 'pointer',
                            textDecoration: prop.mortgaged ? 'line-through' : 'none',
                            textAlign: 'left',
                          }}
                        >
                          {sp.name}
                        </button>
                        <span style={{ fontSize: 12, color: '#f5c451', fontWeight: 700 }}>
                          {prop.houses === 5
                            ? '🏨 Hôtel'
                            : prop.houses > 0
                              ? '🏠'.repeat(prop.houses)
                              : prop.mortgaged
                                ? 'Hypothéqué'
                                : 'Nu'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {sp.type === 'property' && hasMonopoly && !prop.mortgaged && prop.houses < 5 && (
                          <button className="btn btn-emerald btn-sm" onClick={() => onBuild(idx)}>
                            {prop.houses === 4 ? <Building2 size={12} /> : <Home size={12} />} +{sp.houseCost} €
                          </button>
                        )}
                        {sp.type === 'property' && prop.houses > 0 && (
                          <button className="btn btn-sm" onClick={() => onSellHouse(idx)}>
                            Vendre (+{Math.floor((sp.houseCost ?? 0) / 2)} €)
                          </button>
                        )}
                        {!prop.mortgaged && prop.houses === 0 && (
                          <button className="btn btn-sm" onClick={() => onMortgage(idx)}>
                            <Landmark size={12} /> Hyp. +{getMortgageValue(sp)} €
                          </button>
                        )}
                        {prop.mortgaged && (
                          <button className="btn btn-gold btn-sm" onClick={() => onUnmortgage(idx)}>
                            <Landmark size={12} /> Racheter -{getUnmortgageCost(sp)} €
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
