import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CreateTradePayload,
  GameState,
  PublicRoomSummary,
  RoomRules,
  TokenId,
} from '@shared/types';
import { MonopolyScene, type CameraMode } from './scene/MonopolyScene';
import { emitAck, loadSession, saveSession, socket } from './net/socket';
import { soundEngine } from './audio/soundEngine';
import { LobbyOverlay } from './components/LobbyOverlay';
import { GameHud } from './components/GameHud';
import { PropertyModal } from './components/PropertyModal';
import { AuctionModal } from './components/AuctionModal';
import { TradeModal } from './components/TradeModal';
import { PortfolioDrawer } from './components/PortfolioDrawer';

export const App: React.FC = () => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MonopolyScene | null>(null);
  const prevStateRef = useRef<GameState | null>(null);

  const [connected, setConnected] = useState(socket.connected);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('free');
  const [muted, setMuted] = useState(false);

  const [inspectedSpace, setInspectedSpace] = useState<number | null>(null);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);

  const initialRoomCode =
    new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';

  const showError = useCallback((msg: string) => {
    setToastError(msg);
    setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Mount persistent 3D Three.js board
  useEffect(() => {
    const el = canvasHostRef.current;
    if (!el) return;
    const scene = new MonopolyScene(el, (spaceIdx) => {
      setInspectedSpace(spaceIdx);
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync GameState -> 3D Scene & contextual sounds
  useEffect(() => {
    if (!gameState) {
      prevStateRef.current = null;
      return;
    }

    sceneRef.current?.syncState(gameState);

    const prev = prevStateRef.current;
    if (prev) {
      // Turn changed to me
      if (
        gameState.status === 'playing' &&
        prev.currentPlayerIndex !== gameState.currentPlayerIndex &&
        gameState.players[gameState.currentPlayerIndex]?.id === myPlayerId
      ) {
        soundEngine.playTurn();
      }
      // Card drawn
      if (gameState.activeCard && gameState.activeCard.drawnAt !== prev.activeCard?.drawnAt) {
        soundEngine.playCard();
      }
      // New log sound cues
      const latestLog = gameState.logs[0];
      const prevLog = prev.logs[0];
      if (latestLog && latestLog.id !== prevLog?.id) {
        if (latestLog.type === 'buy') soundEngine.playBuy();
        else if (latestLog.type === 'rent') soundEngine.playRent();
        else if (latestLog.type === 'jail') soundEngine.playJail();
        else if (latestLog.type === 'auction') soundEngine.playAuctionBid();
        else if (latestLog.type === 'money') soundEngine.playMoney();
      }
      // Victory fanfare
      if (gameState.status === 'finished' && prev.status !== 'finished') {
        soundEngine.playVictory();
      }
    }

    prevStateRef.current = gameState;
  }, [gameState, myPlayerId]);

  // Socket.IO connection & automatic session reconnection
  useEffect(() => {
    const onConnect = async () => {
      setConnected(true);
      const saved = loadSession();
      if (saved && (!initialRoomCode || initialRoomCode === saved.roomCode)) {
        const res = await emitAck<{
          ok: boolean;
          playerId?: string;
          playerToken?: string;
          state?: GameState;
        }>('room:join', {
          roomCode: saved.roomCode,
          playerName: saved.playerName,
          token: 'car',
          playerToken: saved.playerToken,
        });
        if (res.ok && res.state && res.playerId) {
          setMyPlayerId(res.playerId);
          setGameState(res.state);
        } else {
          saveSession(null);
        }
      }
    };

    const onDisconnect = () => setConnected(false);
    const onRooms = (list: PublicRoomSummary[]) => setPublicRooms(list);
    const onState = (state: GameState) => setGameState(state);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('lobby:rooms', onRooms);
    socket.on('game:state', onState);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('lobby:rooms', onRooms);
      socket.off('game:state', onState);
    };
  }, [initialRoomCode]);

  const runAction = useCallback(
    async (event: string, ...args: unknown[]) => {
      const res = await emitAck(event, ...args);
      if (!res.ok && res.error) {
        showError(res.error);
      }
      return res;
    },
    [showError],
  );

  // Lobby handlers
  const handleCreateRoom = async (payload: {
    roomName: string;
    playerName: string;
    token: TokenId;
    isPublic: boolean;
    rules: RoomRules;
  }) => {
    const res = await emitAck<{
      ok: boolean;
      error?: string;
      roomCode?: string;
      playerId?: string;
      playerToken?: string;
      state?: GameState;
    }>('room:create', payload);

    if (!res.ok || !res.state || !res.playerId || !res.roomCode || !res.playerToken) {
      showError(res.error || 'Impossible de créer le salon.');
      return;
    }

    setMyPlayerId(res.playerId);
    setGameState(res.state);
    saveSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      playerToken: res.playerToken,
      playerName: payload.playerName,
    });
    window.history.replaceState({}, '', `?room=${res.roomCode}`);
  };

  const handleJoinRoom = async (roomCode: string, playerName: string, token: TokenId) => {
    const saved = loadSession();
    const res = await emitAck<{
      ok: boolean;
      error?: string;
      roomCode?: string;
      playerId?: string;
      playerToken?: string;
      state?: GameState;
    }>('room:join', {
      roomCode,
      playerName,
      token,
      playerToken: saved?.roomCode === roomCode ? saved.playerToken : undefined,
    });

    if (!res.ok || !res.state || !res.playerId || !res.roomCode || !res.playerToken) {
      showError(res.error || 'Impossible de rejoindre ce salon.');
      return;
    }

    setMyPlayerId(res.playerId);
    setGameState(res.state);
    saveSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      playerToken: res.playerToken,
      playerName,
    });
    window.history.replaceState({}, '', `?room=${res.roomCode}`);
  };

  const handleLeaveRoom = async () => {
    await emitAck('room:leave');
    saveSession(null);
    setGameState(null);
    setMyPlayerId(null);
    setInspectedSpace(null);
    setPortfolioOpen(false);
    setTradeOpen(false);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleChangeCamera = (mode: CameraMode) => {
    setCameraMode(mode);
    sceneRef.current?.setCameraMode(mode);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  };

  const inActiveGame = gameState && (gameState.status === 'playing' || gameState.status === 'finished');

  return (
    <div className="app-root">
      {/* Persistent full-screen 3D WebGL board */}
      <div ref={canvasHostRef} className="canvas-mount" />

      {toastError && <div className="toast-error">{toastError}</div>}

      {/* Home / Waiting Room Lobby */}
      {!inActiveGame && (
        <LobbyOverlay
          connected={connected}
          publicRooms={publicRooms}
          gameState={gameState}
          myPlayerId={myPlayerId}
          initialRoomCode={initialRoomCode}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onRefreshRooms={() => socket.emit('lobby:list', (list: PublicRoomSummary[]) => setPublicRooms(list))}
          onAddBot={async () => {
            await runAction('lobby:add_bot');
          }}
          onRemoveBot={async (botId) => {
            await runAction('lobby:remove_bot', botId);
          }}
          onSelectToken={async (token) => {
            await runAction('lobby:token', token);
          }}
          onUpdateRules={async (patch) => {
            await runAction('lobby:rules', patch);
          }}
          onStartGame={async () => {
            await runAction('game:start');
          }}
        />
      )}

      {/* Active 3D Game HUD */}
      {inActiveGame && gameState && (
        <>
          <GameHud
            gameState={gameState}
            myPlayerId={myPlayerId}
            cameraMode={cameraMode}
            muted={muted}
            onChangeCamera={handleChangeCamera}
            onToggleMute={handleToggleMute}
            onRoll={() => runAction('game:roll')}
            onBuy={() => runAction('game:buy')}
            onDecline={() => runAction('game:decline')}
            onEndTurn={() => runAction('game:end_turn')}
            onPayJail={() => runAction('game:jail_pay')}
            onUseJailCard={() => runAction('game:jail_card')}
            onPayDebt={() => runAction('debt:pay')}
            onBankrupt={() => runAction('debt:bankrupt')}
            onOpenPortfolio={() => setPortfolioOpen(true)}
            onOpenTrade={() => setTradeOpen(true)}
            onAcceptTrade={() => runAction('trade:accept')}
            onRejectTrade={() => runAction('trade:reject')}
            onSendChat={(text) => runAction('chat:send', text)}
            onLeaveRoom={handleLeaveRoom}
            onRestart={() => runAction('game:restart')}
          />

          {/* Live Auction Overlay */}
          {gameState.phase === 'auction' && gameState.auction && (
            <AuctionModal
              gameState={gameState}
              myPlayerId={myPlayerId}
              onBid={(amt) => runAction('auction:bid', amt)}
              onPass={() => runAction('auction:pass')}
            />
          )}

          {/* Clicked 3D Tile Deed Inspector */}
          {inspectedSpace !== null && (
            <PropertyModal
              spaceIndex={inspectedSpace}
              gameState={gameState}
              myPlayerId={myPlayerId}
              onClose={() => setInspectedSpace(null)}
              onBuild={(idx) => runAction('property:build', idx)}
              onSellHouse={(idx) => runAction('property:sell_house', idx)}
              onMortgage={(idx) => runAction('property:mortgage', idx)}
              onUnmortgage={(idx) => runAction('property:unmortgage', idx)}
            />
          )}

          {/* Portfolio Management Drawer */}
          {portfolioOpen && myPlayerId && (
            <PortfolioDrawer
              gameState={gameState}
              myPlayerId={myPlayerId}
              onClose={() => setPortfolioOpen(false)}
              onFocusSpace={(idx) => {
                setPortfolioOpen(false);
                sceneRef.current?.focusOnSpace(idx);
                setInspectedSpace(idx);
              }}
              onBuild={(idx) => runAction('property:build', idx)}
              onSellHouse={(idx) => runAction('property:sell_house', idx)}
              onMortgage={(idx) => runAction('property:mortgage', idx)}
              onUnmortgage={(idx) => runAction('property:unmortgage', idx)}
            />
          )}

          {/* Player-to-Player Trade Modal */}
          {tradeOpen && myPlayerId && (
            <TradeModal
              gameState={gameState}
              myPlayerId={myPlayerId}
              onClose={() => setTradeOpen(false)}
              onPropose={(payload: CreateTradePayload) => runAction('trade:propose', payload)}
            />
          )}
        </>
      )}
    </div>
  );
};
