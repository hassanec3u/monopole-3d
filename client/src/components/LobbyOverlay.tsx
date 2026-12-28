import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Globe,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { DEFAULT_RULES, TOKEN_META } from '@shared/boardData';
import type { GameState, PublicRoomSummary, RoomRules, TokenId } from '@shared/types';

const TOKENS: TokenId[] = ['car', 'hat', 'ship', 'dog', 'jet', 'crown'];

interface LobbyOverlayProps {
  connected: boolean;
  publicRooms: PublicRoomSummary[];
  gameState: GameState | null;
  myPlayerId: string | null;
  initialRoomCode: string;
  onCreateRoom: (payload: {
    roomName: string;
    playerName: string;
    token: TokenId;
    isPublic: boolean;
    rules: RoomRules;
  }) => Promise<void>;
  onJoinRoom: (roomCode: string, playerName: string, token: TokenId) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onRefreshRooms: () => void;
  onAddBot: () => Promise<void>;
  onRemoveBot: (botId: string) => Promise<void>;
  onSelectToken: (token: TokenId) => Promise<void>;
  onUpdateRules: (patch: Partial<RoomRules>) => Promise<void>;
  onStartGame: () => Promise<void>;
}

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  connected,
  publicRooms,
  gameState,
  myPlayerId,
  initialRoomCode,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onRefreshRooms,
  onAddBot,
  onRemoveBot,
  onSelectToken,
  onUpdateRules,
  onStartGame,
}) => {
  const [playerName, setPlayerName] = useState(
    () => localStorage.getItem('monopole3d_name') || '',
  );
  const [roomName, setRoomName] = useState('Table Royale de Paris');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [selectedToken, setSelectedToken] = useState<TokenId>('car');
  const [isPublic, setIsPublic] = useState(true);
  const [rules, setRules] = useState<RoomRules>(DEFAULT_RULES);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const persistName = (val: string) => {
    setPlayerName(val);
    localStorage.setItem('monopole3d_name', val);
  };

  const handleCreate = async () => {
    if (!connected || busy) return;
    setBusy(true);
    try {
      await onCreateRoom({
        roomName: roomName.trim() || 'Table Royale de Paris',
        playerName: playerName.trim() || 'Joueur 1',
        token: selectedToken,
        isPublic,
        rules,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (codeOverride?: string) => {
    const code = (codeOverride ?? joinCode).trim().toUpperCase();
    if (!code || !connected || busy) return;
    setBusy(true);
    try {
      await onJoinRoom(code, playerName.trim() || 'Invité', selectedToken);
    } finally {
      setBusy(false);
    }
  };

  const copyInviteLink = () => {
    if (!gameState) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${gameState.roomCode}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // ==================== WAITING ROOM VIEW ====================
  if (gameState && gameState.status === 'lobby') {
    const me = gameState.players.find((p) => p.id === myPlayerId);
    const isHost = Boolean(me?.isHost);
    const takenTokens = new Set(
      gameState.players.filter((p) => p.id !== myPlayerId).map((p) => p.token),
    );

    return (
      <div className="lobby-backdrop">
        <div className="lobby-card glass-strong">
          <div className="brand-header">
            <div>
              <div className="brand-title">{gameState.roomName}</div>
              <div className="brand-sub">
                Salon multijoueur • Code :{' '}
                <strong style={{ color: '#f5c451', letterSpacing: 2 }}>{gameState.roomCode}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-gold" onClick={copyInviteLink}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Lien copié !' : 'Inviter un ami'}
              </button>
              <button className="btn" onClick={onLeaveRoom}>
                Quitter
              </button>
            </div>
          </div>

          <div className="lobby-grid">
            {/* Players List */}
            <div className="panel-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="panel-title">
                  <Users size={16} /> Joueurs ({gameState.players.length}/6)
                </div>
                {isHost && gameState.players.length < 6 && (
                  <button className="btn btn-sm" onClick={onAddBot}>
                    <Bot size={14} /> + Bot IA
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {gameState.players.map((p) => (
                  <div className="player-slot" key={p.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        className="color-dot"
                        style={{ backgroundColor: p.color, color: p.color }}
                      />
                      <span style={{ fontSize: 20 }}>{TOKEN_META[p.token].emoji}</span>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                          {p.name}
                          {p.id === myPlayerId && (
                            <span style={{ fontSize: 11, color: '#f5c451' }}>(Vous)</span>
                          )}
                          {p.isHost && <Crown size={13} color="#f5c451" />}
                          {p.isBot && (
                            <span
                              style={{
                                fontSize: 10,
                                padding: '2px 6px',
                                borderRadius: 6,
                                background: 'rgba(56,189,248,0.18)',
                                color: '#7dd3fc',
                              }}
                            >
                              IA
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                          {TOKEN_META[p.token].label}
                        </div>
                      </div>
                    </div>

                    {isHost && p.isBot && (
                      <button
                        className="btn btn-sm"
                        title="Retirer ce bot"
                        onClick={() => onRemoveBot(p.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {gameState.players.length < 2 && (
                <div style={{ fontSize: 12.5, color: '#fbbf24', marginTop: 4 }}>
                  Partagez le lien d’invitation à vos amis ou ajoutez un Bot IA pour lancer la partie !
                </div>
              )}
            </div>

            {/* Token & Rules */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="panel-box">
                <div className="panel-title">Choisissez votre pion 3D</div>
                <div className="token-grid">
                  {TOKENS.map((t) => (
                    <button
                      key={t}
                      className={`token-btn ${me?.token === t ? 'active' : ''}`}
                      disabled={takenTokens.has(t)}
                      onClick={() => onSelectToken(t)}
                    >
                      <span className="token-emoji">{TOKEN_META[t].emoji}</span>
                      <span className="token-name">{TOKEN_META[t].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel-box">
                <div className="panel-title">
                  <Settings size={15} /> Règles de la table
                </div>

                <div className="toggle-row">
                  <span>Capital de départ</span>
                  <select
                    className="input"
                    style={{ width: 120, padding: '6px 10px' }}
                    disabled={!isHost}
                    value={gameState.rules.startingMoney}
                    onChange={(e) => onUpdateRules({ startingMoney: Number(e.target.value) })}
                  >
                    <option value={1000}>1 000 €</option>
                    <option value={1500}>1 500 €</option>
                    <option value={2000}>2 000 €</option>
                    <option value={2500}>2 500 €</option>
                  </select>
                </div>

                <label className="toggle-row">
                  <span>Cagnotte au Parc Gratuit</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.rules.freeParkingJackpot}
                    onChange={(e) => onUpdateRules({ freeParkingJackpot: e.target.checked })}
                  />
                </label>

                <label className="toggle-row">
                  <span>400 € sur arrêt exact Case Départ</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.rules.doubleGoOnExact}
                    onChange={(e) => onUpdateRules({ doubleGoOnExact: e.target.checked })}
                  />
                </label>

                <label className="toggle-row">
                  <span>Enchères en direct si refus d’achat</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.rules.auctionsEnabled}
                    onChange={(e) => onUpdateRules({ auctionsEnabled: e.target.checked })}
                  />
                </label>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            {isHost ? (
              <button
                className="btn btn-gold btn-lg"
                disabled={gameState.players.length < 2}
                onClick={onStartGame}
              >
                <Play size={18} /> Lancer la partie 3D
              </button>
            ) : (
              <div style={{ fontSize: 13.5, color: '#cbd5e1', padding: '10px 0' }}>
                En attente que l’hôte démarre la partie…
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== HOME / ENTRY VIEW ====================
  return (
    <div className="lobby-backdrop">
      <div className="lobby-card glass-strong">
        <div className="brand-header">
          <div>
            <div className="brand-title">MONOPOLE 3D</div>
            <div className="brand-sub">
              Édition Paris • Plateau 3D interactif • Multijoueur en ligne & Bots IA
            </div>
          </div>
          <div className={`status-pill ${connected ? '' : 'offline'}`}>
            {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connected ? 'Serveur connecté' : 'Connexion au serveur…'}
          </div>
        </div>

        {/* Profile & Token Bar */}
        <div className="lobby-grid">
          <div className="panel-box">
            <div className="panel-title">Votre Profil</div>
            <div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 5 }}>Pseudo</div>
              <input
                className="input"
                placeholder="Ex : Alexandre, Baron…"
                maxLength={20}
                value={playerName}
                onChange={(e) => persistName(e.target.value)}
              />
            </div>

            <div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>
                Pion 3D préféré
              </div>
              <div className="token-grid">
                {TOKENS.map((t) => (
                  <button
                    key={t}
                    className={`token-btn ${selectedToken === t ? 'active' : ''}`}
                    onClick={() => setSelectedToken(t)}
                  >
                    <span className="token-emoji">{TOKEN_META[t].emoji}</span>
                    <span className="token-name">{TOKEN_META[t].label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>
                Créer une nouvelle table
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <input
                  className="input"
                  placeholder="Nom du salon"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                />
                <button
                  className="btn"
                  title={isPublic ? 'Table publique' : 'Table privée'}
                  onClick={() => setIsPublic((v) => !v)}
                >
                  {isPublic ? <Globe size={16} /> : <Lock size={16} />}
                </button>
              </div>
              <button
                className="btn btn-gold btn-lg"
                style={{ width: '100%' }}
                disabled={!connected || busy}
                onClick={handleCreate}
              >
                <Plus size={18} /> Créer un salon multijoueur
              </button>
            </div>
          </div>

          {/* Join by Code + Public Tables */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="panel-box">
              <div className="panel-title">Rejoindre par code</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="CODE (ex: X7K9P2)"
                  maxLength={6}
                  style={{ textTransform: 'uppercase', letterSpacing: 2, fontWeight: 700 }}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleJoin();
                  }}
                />
                <button
                  className="btn btn-emerald"
                  disabled={!connected || busy || joinCode.trim().length < 4}
                  onClick={() => handleJoin()}
                >
                  Rejoindre
                </button>
              </div>
            </div>

            <div className="panel-box" style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="panel-title">
                  <Globe size={15} /> Tables publiques ({publicRooms.length})
                </div>
                <button className="btn btn-sm" onClick={onRefreshRooms}>
                  <RefreshCw size={13} />
                </button>
              </div>

              <div className="room-list">
                {publicRooms.length === 0 ? (
                  <div style={{ fontSize: 13, color: '#94a3b8', padding: '24px 10px', textAlign: 'center' }}>
                    Aucune table ouverte pour le moment. Créez-en une et invitez vos amis ou jouez avec des bots IA !
                  </div>
                ) : (
                  publicRooms.map((r) => (
                    <div className="room-item" key={r.roomCode}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{r.roomName}</div>
                        <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                          Hôte : {r.hostName} • {r.playerCount}/{r.maxPlayers} joueurs • {r.roomCode}
                        </div>
                      </div>
                      <button
                        className="btn btn-emerald btn-sm"
                        onClick={() => handleJoin(r.roomCode)}
                      >
                        Entrer
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Hidden quick rules presets in creation */}
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12, color: '#94a3b8' }}>
          <span>💡 Astuce : Faites glisser pour tourner la caméra 3D, cliquez sur n’importe quelle case du plateau pour voir son titre de propriété.</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rules.freeParkingJackpot}
              onChange={(e) => setRules((r) => ({ ...r, freeParkingJackpot: e.target.checked }))}
            />
            Cagnotte Parc Gratuit
          </label>
        </div>
      </div>
    </div>
  );
};
