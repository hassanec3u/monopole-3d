import crypto from 'node:crypto';
import {
  BOARD_SPACES,
  CHANCE_CARDS,
  CHEST_CARDS,
  COLOR_GROUP_INDICES,
  DEFAULT_RULES,
  PLAYER_COLORS,
  getMortgageValue,
  getUnmortgageCost,
  isOwnableSpace,
} from '../../shared/boardData.js';
import type {
  ActiveCardDisplay,
  AuctionState,
  ChatMessage,
  ColorGroup,
  CreateTradePayload,
  DiceState,
  GameCard,
  GameState,
  LogEntry,
  PendingDebt,
  PlayerState,
  PropertyState,
  PublicRoomSummary,
  RoomRules,
  TokenId,
  TradeOffer,
  TurnPhase,
} from '../../shared/types.js';

const ALL_TOKENS: TokenId[] = ['car', 'hat', 'ship', 'dog', 'jet', 'crown'];
const BOT_NAMES = ['Baron Haussmann', 'Duchesse Colette', 'M. Eiffel', 'Comte Lumière', 'Mme Chanel', 'M. Voltaire'];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function uid(prefix = ''): string {
  return prefix + crypto.randomBytes(4).toString('hex');
}

export class GameRoom {
  readonly roomCode: string;
  roomName: string;
  isPublic: boolean;
  status: 'lobby' | 'playing' | 'finished' = 'lobby';
  rules: RoomRules;
  players: PlayerState[] = [];
  currentPlayerIndex = 0;
  turnNumber = 1;
  phase: TurnPhase = 'waiting_roll';
  lastDice: DiceState | null = null;
  pendingBuySpace: number | null = null;
  auction: AuctionState | null = null;
  pendingDebt: PendingDebt | null = null;
  activeTrade: TradeOffer | null = null;
  activeCard: ActiveCardDisplay | null = null;
  freeParkingPot = 0;
  properties: Record<number, PropertyState> = {};
  winnerId: string | null = null;
  logs: LogEntry[] = [];
  chat: ChatMessage[] = [];
  lastMove?: GameState['lastMove'];

  private chanceDeck: GameCard[] = [];
  private chestDeck: GameCard[] = [];
  private rollCounter = 0;
  private moveCounter = 0;
  private playerTokens = new Map<string, string>(); // playerId -> secret reconnect token
  private socketToPlayer = new Map<string, string>(); // socketId -> playerId
  private playerToSocket = new Map<string, string>(); // playerId -> socketId
  private auctionTimer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;
  private onStateChange: (room: GameRoom) => void;
  private doubleRentNextRailroad = false;
  lastActivityAt = Date.now();

  constructor(
    roomCode: string,
    roomName: string,
    isPublic: boolean,
    rules: Partial<RoomRules> | undefined,
    onStateChange: (room: GameRoom) => void,
  ) {
    this.roomCode = roomCode;
    this.roomName = roomName.trim() || `Salon ${roomCode}`;
    this.isPublic = isPublic;
    this.rules = { ...DEFAULT_RULES, ...rules };
    this.onStateChange = onStateChange;
    this.resetBoard();
  }

  private resetBoard(): void {
    this.properties = {};
    for (const space of BOARD_SPACES) {
      if (isOwnableSpace(space)) {
        this.properties[space.index] = {
          ownerId: null,
          houses: 0,
          mortgaged: false,
        };
      }
    }
    this.chanceDeck = shuffle(CHANCE_CARDS);
    this.chestDeck = shuffle(CHEST_CARDS);
    this.freeParkingPot = this.rules.freeParkingJackpot ? 500 : 0;
  }

  private touch(): void {
    this.lastActivityAt = Date.now();
  }

  private log(text: string, type: LogEntry['type'] = 'info', playerId?: string): void {
    this.logs.unshift({
      id: uid('log_'),
      timestamp: Date.now(),
      text,
      type,
      playerId,
    });
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }

  private emit(): void {
    this.touch();
    this.recomputeNetWorths();
    this.onStateChange(this);
  }

  private recomputeNetWorths(): void {
    for (const p of this.players) {
      let worth = p.money;
      for (const space of BOARD_SPACES) {
        const prop = this.properties[space.index];
        if (prop && prop.ownerId === p.id) {
          worth += prop.mortgaged ? getMortgageValue(space) : (space.price ?? 0);
          if (prop.houses > 0 && space.houseCost) {
            worth += prop.houses * space.houseCost;
          }
        }
      }
      p.netWorth = Math.max(0, worth);
    }
  }

  private getAvailableToken(preferred?: TokenId): TokenId {
    const taken = new Set(this.players.map((p) => p.token));
    if (preferred && !taken.has(preferred)) return preferred;
    return ALL_TOKENS.find((t) => !taken.has(t)) ?? 'car';
  }

  private getAvailableColor(): string {
    const taken = new Set(this.players.map((p) => p.color));
    return PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
  }

  getPlayerBySocket(socketId: string): PlayerState | undefined {
    const pid = this.socketToPlayer.get(socketId);
    if (!pid) return undefined;
    return this.players.find((p) => p.id === pid);
  }

  getPlayerById(playerId: string): PlayerState | undefined {
    return this.players.find((p) => p.id === playerId);
  }

  getCurrentPlayer(): PlayerState | undefined {
    return this.players[this.currentPlayerIndex];
  }

  getActivePlayers(): PlayerState[] {
    return this.players.filter((p) => !p.bankrupt);
  }

  getSummary(): PublicRoomSummary {
    const host = this.players.find((p) => p.isHost) ?? this.players[0];
    return {
      roomCode: this.roomCode,
      roomName: this.roomName,
      hostName: host?.name ?? 'Hôte',
      playerCount: this.players.length,
      maxPlayers: 6,
      status: this.status,
    };
  }

  getState(): GameState {
    return {
      roomCode: this.roomCode,
      roomName: this.roomName,
      isPublic: this.isPublic,
      status: this.status,
      rules: { ...this.rules },
      players: this.players.map((p) => ({ ...p })),
      currentPlayerIndex: this.currentPlayerIndex,
      turnNumber: this.turnNumber,
      phase: this.phase,
      lastDice: this.lastDice ? { ...this.lastDice } : null,
      pendingBuySpace: this.pendingBuySpace,
      auction: this.auction ? { ...this.auction, passedPlayerIds: [...this.auction.passedPlayerIds] } : null,
      pendingDebt: this.pendingDebt ? { ...this.pendingDebt } : null,
      activeTrade: this.activeTrade
        ? {
            ...this.activeTrade,
            offerProperties: [...this.activeTrade.offerProperties],
            requestProperties: [...this.activeTrade.requestProperties],
          }
        : null,
      activeCard: this.activeCard ? { ...this.activeCard } : null,
      freeParkingPot: this.freeParkingPot,
      properties: Object.fromEntries(
        Object.entries(this.properties).map(([k, v]) => [Number(k), { ...v }]),
      ),
      winnerId: this.winnerId,
      logs: this.logs.slice(0, 50),
      chat: this.chat.slice(-60),
      lastMove: this.lastMove ? { ...this.lastMove, steps: [...this.lastMove.steps] } : undefined,
    };
  }

  hasConnectedHumans(): boolean {
    return this.players.some((p) => !p.isBot && p.connected);
  }

  // ==================== LOBBY & SESSION ====================

  addOrReconnectPlayer(
    socketId: string,
    playerName: string,
    preferredToken: TokenId,
    existingToken?: string,
  ): { ok: true; playerId: string; playerToken: string } | { ok: false; error: string } {
    // Check reconnect token first
    if (existingToken) {
      for (const [pid, token] of this.playerTokens.entries()) {
        if (token === existingToken) {
          const existing = this.getPlayerById(pid);
          if (existing) {
            const oldSocket = this.playerToSocket.get(pid);
            if (oldSocket) this.socketToPlayer.delete(oldSocket);
            this.socketToPlayer.set(socketId, pid);
            this.playerToSocket.set(pid, socketId);
            existing.connected = true;
            this.log(`${existing.name} s’est reconnecté.`, 'info', existing.id);
            this.emit();
            return { ok: true, playerId: pid, playerToken: existingToken };
          }
        }
      }
    }

    if (this.status !== 'lobby') {
      return { ok: false, error: 'La partie a déjà commencé dans ce salon.' };
    }
    if (this.players.length >= 6) {
      return { ok: false, error: 'Ce salon est complet (6 joueurs maximum).' };
    }

    const cleanName = playerName.trim().slice(0, 20) || `Joueur ${this.players.length + 1}`;
    const playerId = uid('p_');
    const playerToken = uid('tok_');
    const isHost = !this.players.some((p) => !p.isBot);

    const player: PlayerState = {
      id: playerId,
      name: cleanName,
      token: this.getAvailableToken(preferredToken),
      color: this.getAvailableColor(),
      isBot: false,
      isHost,
      connected: true,
      ready: isHost,
      money: this.rules.startingMoney,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailFreeCards: 0,
      bankrupt: false,
      doublesCount: 0,
      netWorth: this.rules.startingMoney,
    };

    this.players.push(player);
    this.playerTokens.set(playerId, playerToken);
    this.socketToPlayer.set(socketId, playerId);
    this.playerToSocket.set(playerId, socketId);
    this.log(`${cleanName} a rejoint le salon.`, 'info', playerId);
    this.emit();

    return { ok: true, playerId, playerToken };
  }

  handleDisconnect(socketId: string): void {
    const pid = this.socketToPlayer.get(socketId);
    if (!pid) return;
    this.socketToPlayer.delete(socketId);
    if (this.playerToSocket.get(pid) === socketId) {
      this.playerToSocket.delete(pid);
    }

    const player = this.getPlayerById(pid);
    if (!player) return;

    if (this.status === 'lobby') {
      this.players = this.players.filter((p) => p.id !== pid);
      this.playerTokens.delete(pid);
      this.log(`${player.name} a quitté le salon.`, 'info');
      if (player.isHost) {
        const nextHuman = this.players.find((p) => !p.isBot);
        if (nextHuman) {
          nextHuman.isHost = true;
          nextHuman.ready = true;
        }
      }
      this.emit();
    } else {
      player.connected = false;
      this.log(`${player.name} s’est déconnecté (reconnexion possible).`, 'alert', player.id);
      this.emit();
    }
  }

  leaveRoom(socketId: string): void {
    const pid = this.socketToPlayer.get(socketId);
    if (!pid) return;
    const player = this.getPlayerById(pid);
    this.socketToPlayer.delete(socketId);
    this.playerToSocket.delete(pid);

    if (!player) return;
    if (this.status === 'lobby') {
      this.players = this.players.filter((p) => p.id !== pid);
      this.playerTokens.delete(pid);
      if (player.isHost) {
        const nextHuman = this.players.find((p) => !p.isBot);
        if (nextHuman) {
          nextHuman.isHost = true;
          nextHuman.ready = true;
        }
      }
      this.log(`${player.name} a quitté le salon.`, 'info');
      this.emit();
    } else if (!player.bankrupt) {
      // Declare voluntary bankruptcy so game continues smoothly
      this.declareBankruptcy(player.id, true);
    }
  }

  addBot(requesterId: string): { ok: boolean; error?: string } {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) return { ok: false, error: 'Seul l’hôte peut ajouter un bot.' };
    if (this.status !== 'lobby') return { ok: false, error: 'Impossible en cours de partie.' };
    if (this.players.length >= 6) return { ok: false, error: 'Salon complet (6 joueurs max).' };

    const usedNames = new Set(this.players.map((p) => p.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${this.players.length + 1}`;
    const bot: PlayerState = {
      id: uid('bot_'),
      name: botName,
      token: this.getAvailableToken(),
      color: this.getAvailableColor(),
      isBot: true,
      isHost: false,
      connected: true,
      ready: true,
      money: this.rules.startingMoney,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailFreeCards: 0,
      bankrupt: false,
      doublesCount: 0,
      netWorth: this.rules.startingMoney,
    };
    this.players.push(bot);
    this.log(`🤖 ${botName} a rejoint la table.`, 'info', bot.id);
    this.emit();
    return { ok: true };
  }

  removeBot(requesterId: string, botId: string): { ok: boolean; error?: string } {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) return { ok: false, error: 'Seul l’hôte peut retirer un bot.' };
    if (this.status !== 'lobby') return { ok: false, error: 'Impossible en cours de partie.' };
    const bot = this.getPlayerById(botId);
    if (!bot?.isBot) return { ok: false, error: 'Joueur introuvable.' };
    this.players = this.players.filter((p) => p.id !== botId);
    this.log(`🤖 ${bot.name} a été retiré.`, 'info');
    this.emit();
    return { ok: true };
  }

  updateRules(requesterId: string, patch: Partial<RoomRules>): { ok: boolean; error?: string } {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) return { ok: false, error: 'Seul l’hôte peut modifier les règles.' };
    if (this.status !== 'lobby') return { ok: false, error: 'Impossible en cours de partie.' };

    const startingMoney =
      patch.startingMoney !== undefined
        ? Math.min(5000, Math.max(500, Math.round(patch.startingMoney / 100) * 100))
        : this.rules.startingMoney;

    this.rules = {
      startingMoney,
      freeParkingJackpot: patch.freeParkingJackpot ?? this.rules.freeParkingJackpot,
      doubleGoOnExact: patch.doubleGoOnExact ?? this.rules.doubleGoOnExact,
      auctionsEnabled: patch.auctionsEnabled ?? this.rules.auctionsEnabled,
    };
    for (const p of this.players) {
      p.money = this.rules.startingMoney;
    }
    this.freeParkingPot = this.rules.freeParkingJackpot ? 500 : 0;
    this.emit();
    return { ok: true };
  }

  selectToken(playerId: string, token: TokenId): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') return { ok: false, error: 'Partie déjà lancée.' };
    const player = this.getPlayerById(playerId);
    if (!player) return { ok: false, error: 'Joueur introuvable.' };
    if (this.players.some((p) => p.id !== playerId && p.token === token)) {
      return { ok: false, error: 'Ce pion est déjà pris.' };
    }
    player.token = token;
    this.emit();
    return { ok: true };
  }

  toggleReady(playerId: string): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') return { ok: false, error: 'Partie déjà lancée.' };
    const player = this.getPlayerById(playerId);
    if (!player) return { ok: false, error: 'Joueur introuvable.' };
    player.ready = !player.ready;
    this.emit();
    return { ok: true };
  }

  startGame(requesterId: string): { ok: boolean; error?: string } {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) return { ok: false, error: 'Seul l’hôte peut démarrer la partie.' };
    if (this.status !== 'lobby') return { ok: false, error: 'La partie est déjà en cours.' };
    if (this.players.length < 2) {
      return { ok: false, error: 'Ajoutez au moins un autre joueur ou un bot IA pour commencer.' };
    }

    this.resetBoard();
    this.status = 'playing';
    this.players = shuffle(this.players);
    for (const p of this.players) {
      p.money = this.rules.startingMoney;
      p.position = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.jailFreeCards = 0;
      p.bankrupt = false;
      p.doublesCount = 0;
    }
    this.currentPlayerIndex = 0;
    this.turnNumber = 1;
    this.phase = 'waiting_roll';
    this.lastDice = null;
    this.pendingBuySpace = null;
    this.auction = null;
    this.pendingDebt = null;
    this.activeTrade = null;
    this.activeCard = null;
    this.winnerId = null;
    this.lastMove = undefined;

    this.log(`🎲 La partie commence ! C’est au tour de ${this.players[0].name}.`, 'info', this.players[0].id);
    this.emit();
    this.scheduleBotIfNeeded();
    return { ok: true };
  }

  restartToLobby(requesterId: string): { ok: boolean; error?: string } {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) return { ok: false, error: 'Seul l’hôte peut relancer.' };
    this.clearTimers();
    this.status = 'lobby';
    this.winnerId = null;
    this.resetBoard();
    for (const p of this.players) {
      p.money = this.rules.startingMoney;
      p.position = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.jailFreeCards = 0;
      p.bankrupt = false;
      p.doublesCount = 0;
      p.ready = p.isHost || p.isBot;
    }
    this.log('Retour au salon pour une nouvelle partie !', 'info');
    this.emit();
    return { ok: true };
  }

  // ==================== TURN & MOVEMENT ====================

  rollDice(playerId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'waiting_roll') return { ok: false, error: 'Vous ne pouvez pas lancer les dés maintenant.' };

    this.activeCard = null;
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const total = d1 + d2;
    const isDouble = d1 === d2;

    this.rollCounter += 1;
    this.lastDice = { d1, d2, total, isDouble, rollId: this.rollCounter };

    // Handle Jail roll
    if (current.inJail) {
      if (isDouble) {
        current.inJail = false;
        current.jailTurns = 0;
        current.doublesCount = 0; // Exiting jail on double does not grant extra turn
        this.log(
          `${current.name} fait un double (${d1} + ${d2}) et sort de prison !`,
          'jail',
          current.id,
        );
        this.movePlayerSteps(current, total, false);
        return { ok: true };
      } else {
        current.jailTurns += 1;
        if (current.jailTurns >= 3) {
          current.inJail = false;
          current.jailTurns = 0;
          this.log(
            `${current.name} fait ${d1} + ${d2} (3e essai) et doit payer 50 € pour sortir de prison.`,
            'jail',
            current.id,
          );
          this.chargePlayer(current, 50, null, 'Caution de prison (3e tour)', true);
          if (!this.pendingDebt) {
            this.movePlayerSteps(current, total, false);
          } else {
            this.emit();
            this.scheduleBotIfNeeded();
          }
          return { ok: true };
        } else {
          this.log(
            `${current.name} fait ${d1} + ${d2} et reste en prison (${current.jailTurns}/3).`,
            'jail',
            current.id,
          );
          this.phase = 'turn_end';
          this.emit();
          this.scheduleBotIfNeeded();
          return { ok: true };
        }
      }
    }

    // Normal roll
    if (isDouble) {
      current.doublesCount += 1;
      if (current.doublesCount >= 3) {
        this.log(
          `🚨 ${current.name} fait 3 doubles d’affilée (${d1}+${d2}) ! Direction la Prison !`,
          'jail',
          current.id,
        );
        this.sendToJail(current);
        this.phase = 'turn_end';
        this.emit();
        this.scheduleBotIfNeeded();
        return { ok: true };
      }
      this.log(`${current.name} lance ${d1} + ${d2} = ${total} (DOUBLE !).`, 'info', current.id);
    } else {
      current.doublesCount = 0;
      this.log(`${current.name} lance ${d1} + ${d2} = ${total}.`, 'info', current.id);
    }

    this.movePlayerSteps(current, total, isDouble);
    return { ok: true };
  }

  payJailFine(playerId: string): { ok: boolean; error?: string } {
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'waiting_roll' || !current.inJail) {
      return { ok: false, error: 'Action non disponible.' };
    }
    if (current.money < 50) return { ok: false, error: 'Fonds insuffisants (50 € requis).' };

    current.money -= 50;
    if (this.rules.freeParkingJackpot) this.freeParkingPot += 50;
    current.inJail = false;
    current.jailTurns = 0;
    this.log(`${current.name} paie 50 € de caution et sort de prison.`, 'jail', current.id);
    this.emit();
    return { ok: true };
  }

  useJailCard(playerId: string): { ok: boolean; error?: string } {
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'waiting_roll' || !current.inJail) {
      return { ok: false, error: 'Action non disponible.' };
    }
    if (current.jailFreeCards <= 0) return { ok: false, error: 'Aucune carte de libération.' };

    current.jailFreeCards -= 1;
    current.inJail = false;
    current.jailTurns = 0;
    this.log(`${current.name} utilise sa carte « Libéré de prison » !`, 'jail', current.id);
    this.emit();
    return { ok: true };
  }

  private movePlayerSteps(player: PlayerState, delta: number, allowExtraRollOnDouble: boolean): void {
    const from = player.position;
    const steps: number[] = [];
    let pos = from;
    const dir = delta >= 0 ? 1 : -1;
    const count = Math.abs(delta);
    let passedGo = false;

    for (let i = 0; i < count; i++) {
      pos = (pos + dir + 40) % 40;
      steps.push(pos);
      if (dir > 0 && pos === 0 && i < count - 1) {
        passedGo = true;
      }
    }

    player.position = pos;
    this.moveCounter += 1;
    this.lastMove = {
      moveId: this.moveCounter,
      playerId: player.id,
      from,
      to: pos,
      steps,
    };

    if (passedGo) {
      player.money += 200;
      this.log(`${player.name} passe par la Case Départ et reçoit 200 € !`, 'money', player.id);
    } else if (dir > 0 && pos === 0) {
      const bonus = this.rules.doubleGoOnExact ? 400 : 200;
      player.money += bonus;
      this.log(
        `${player.name} s’arrête sur la Case Départ et reçoit ${bonus} € !`,
        'money',
        player.id,
      );
    }

    this.resolveLanding(player, allowExtraRollOnDouble);
  }

  private movePlayerToSpace(
    player: PlayerState,
    targetIndex: number,
    collectGoIfPassing: boolean,
    allowExtraRoll: boolean,
  ): void {
    const from = player.position;
    const delta = (targetIndex - from + 40) % 40;
    if (delta === 0) {
      this.resolveLanding(player, allowExtraRoll);
      return;
    }
    const steps: number[] = [];
    let pos = from;
    let passedOrLandedGo = false;
    for (let i = 0; i < delta; i++) {
      pos = (pos + 1) % 40;
      steps.push(pos);
      if (pos === 0) passedOrLandedGo = true;
    }
    player.position = pos;
    this.moveCounter += 1;
    this.lastMove = {
      moveId: this.moveCounter,
      playerId: player.id,
      from,
      to: pos,
      steps,
    };

    if (collectGoIfPassing && passedOrLandedGo) {
      const bonus = pos === 0 && this.rules.doubleGoOnExact ? 400 : 200;
      player.money += bonus;
      this.log(`${player.name} passe par la Case Départ et reçoit ${bonus} € !`, 'money', player.id);
    }
    this.resolveLanding(player, allowExtraRoll);
  }

  private sendToJail(player: PlayerState): void {
    const from = player.position;
    player.position = 10;
    player.inJail = true;
    player.jailTurns = 0;
    player.doublesCount = 0;
    this.moveCounter += 1;
    this.lastMove = {
      moveId: this.moveCounter,
      playerId: player.id,
      from,
      to: 10,
      steps: [10],
      teleport: true,
    };
  }

  private finishActionPhase(player: PlayerState): void {
    if (this.status !== 'playing') return;
    if (this.pendingDebt) {
      this.phase = 'resolving_debt';
    } else if (
      this.lastDice?.isDouble &&
      !player.inJail &&
      !player.bankrupt &&
      player.doublesCount > 0 &&
      player.doublesCount < 3
    ) {
      this.phase = 'waiting_roll';
      this.log(`${player.name} rejoue grâce à son double !`, 'info', player.id);
    } else {
      this.phase = 'turn_end';
    }
    this.emit();
    this.scheduleBotIfNeeded();
  }

  private resolveLanding(player: PlayerState, _allowExtraRoll: boolean): void {
    const space = BOARD_SPACES[player.position];

    switch (space.type) {
      case 'go':
      case 'jail': {
        this.finishActionPhase(player);
        return;
      }

      case 'freeparking': {
        if (this.rules.freeParkingJackpot && this.freeParkingPot > 0) {
          const pot = this.freeParkingPot;
          player.money += pot;
          this.freeParkingPot = 0;
          this.log(
            `🎉 ${player.name} remporte la cagnotte du Parc Gratuit : +${pot} € !`,
            'money',
            player.id,
          );
        } else {
          this.log(`${player.name} se repose au Parc Gratuit.`, 'info', player.id);
        }
        this.finishActionPhase(player);
        return;
      }

      case 'gotojail': {
        this.log(`🚔 ${player.name} tombe sur « Allez en Prison » !`, 'jail', player.id);
        this.sendToJail(player);
        this.phase = 'turn_end';
        this.emit();
        this.scheduleBotIfNeeded();
        return;
      }

      case 'tax': {
        const amount = space.taxAmount ?? 100;
        this.log(`${player.name} doit payer ${space.name} (${amount} €).`, 'money', player.id);
        this.chargePlayer(player, amount, null, space.name, true);
        if (!this.pendingDebt) {
          this.finishActionPhase(player);
        } else {
          this.emit();
          this.scheduleBotIfNeeded();
        }
        return;
      }

      case 'chance':
      case 'chest': {
        this.drawAndApplyCard(player, space.type);
        return;
      }

      case 'property':
      case 'railroad':
      case 'utility': {
        const prop = this.properties[space.index];
        if (!prop.ownerId) {
          this.pendingBuySpace = space.index;
          this.phase = 'awaiting_buy_decision';
          this.log(
            `${player.name} arrive sur ${space.name} (à vendre pour ${space.price} €).`,
            'info',
            player.id,
          );
          this.emit();
          this.scheduleBotIfNeeded();
          return;
        }
        if (prop.ownerId === player.id) {
          this.log(`${player.name} est chez lui sur ${space.name}.`, 'info', player.id);
          this.finishActionPhase(player);
          return;
        }
        if (prop.mortgaged) {
          this.log(`${space.name} est hypothéquée — aucun loyer à payer.`, 'info', player.id);
          this.finishActionPhase(player);
          return;
        }
        const owner = this.getPlayerById(prop.ownerId);
        if (!owner || owner.bankrupt) {
          this.finishActionPhase(player);
          return;
        }
        const rent = this.calculateRent(space.index);
        this.doubleRentNextRailroad = false;
        this.log(
          `💸 ${player.name} paie ${rent} € de loyer à ${owner.name} pour ${space.name}.`,
          'rent',
          player.id,
        );
        this.chargePlayer(player, rent, owner.id, `Loyer (${space.name})`, false);
        if (!this.pendingDebt) {
          this.finishActionPhase(player);
        } else {
          this.emit();
          this.scheduleBotIfNeeded();
        }
        return;
      }
    }
  }

  private drawAndApplyCard(player: PlayerState, deck: 'chance' | 'chest'): void {
    const pile = deck === 'chance' ? this.chanceDeck : this.chestDeck;
    if (pile.length === 0) {
      if (deck === 'chance') this.chanceDeck = shuffle(CHANCE_CARDS);
      else this.chestDeck = shuffle(CHEST_CARDS);
    }
    const activePile = deck === 'chance' ? this.chanceDeck : this.chestDeck;
    const card = activePile.shift()!;
    if (card.effect.kind !== 'jail_free') {
      activePile.push(card);
    }

    this.activeCard = { card, playerId: player.id, drawnAt: Date.now() };
    const deckLabel = deck === 'chance' ? 'Chance' : 'Caisse de Communauté';
    this.log(`🃏 ${player.name} tire ${deckLabel} : « ${card.title} »`, 'card', player.id);

    const eff = card.effect;
    switch (eff.kind) {
      case 'money': {
        if (eff.amount >= 0) {
          player.money += eff.amount;
          this.finishActionPhase(player);
        } else {
          this.chargePlayer(player, Math.abs(eff.amount), null, card.title, true);
          if (!this.pendingDebt) this.finishActionPhase(player);
          else {
            this.emit();
            this.scheduleBotIfNeeded();
          }
        }
        return;
      }
      case 'jail_free': {
        player.jailFreeCards += 1;
        this.finishActionPhase(player);
        return;
      }
      case 'go_to_jail': {
        this.sendToJail(player);
        this.phase = 'turn_end';
        this.emit();
        this.scheduleBotIfNeeded();
        return;
      }
      case 'move_to': {
        this.movePlayerToSpace(player, eff.spaceIndex, eff.passGo !== false, true);
        return;
      }
      case 'move_relative': {
        this.movePlayerSteps(player, eff.delta, true);
        return;
      }
      case 'nearest_railroad': {
        const rails = [5, 15, 25, 35];
        const next = rails.find((r) => r > player.position) ?? rails[0];
        this.doubleRentNextRailroad = Boolean(eff.doubleRent);
        this.movePlayerToSpace(player, next, true, true);
        return;
      }
      case 'nearest_utility': {
        const utils = [12, 28];
        const next = utils.find((u) => u > player.position) ?? utils[0];
        this.movePlayerToSpace(player, next, true, true);
        return;
      }
      case 'each_player': {
        const others = this.getActivePlayers().filter((p) => p.id !== player.id);
        if (eff.amount > 0) {
          let totalCollected = 0;
          for (const other of others) {
            const paid = Math.min(other.money, eff.amount);
            other.money -= paid;
            totalCollected += paid;
          }
          player.money += totalCollected;
          this.finishActionPhase(player);
        } else {
          const totalDue = Math.abs(eff.amount) * others.length;
          if (player.money >= totalDue) {
            player.money -= totalDue;
            for (const other of others) other.money += Math.abs(eff.amount);
            this.finishActionPhase(player);
          } else {
            this.chargePlayer(player, totalDue, null, card.title, false);
            if (!this.pendingDebt) this.finishActionPhase(player);
            else {
              this.emit();
              this.scheduleBotIfNeeded();
            }
          }
        }
        return;
      }
      case 'repairs': {
        let cost = 0;
        for (const prop of Object.values(this.properties)) {
          if (prop.ownerId === player.id) {
            if (prop.houses === 5) cost += eff.perHotel;
            else cost += prop.houses * eff.perHouse;
          }
        }
        if (cost === 0) {
          this.log(`${player.name} n’a aucun bâtiment à réparer (0 €).`, 'info', player.id);
          this.finishActionPhase(player);
        } else {
          this.log(`${player.name} doit payer ${cost} € de réparations.`, 'money', player.id);
          this.chargePlayer(player, cost, null, card.title, true);
          if (!this.pendingDebt) this.finishActionPhase(player);
          else {
            this.emit();
            this.scheduleBotIfNeeded();
          }
        }
        return;
      }
    }
  }

  private calculateRent(spaceIndex: number): number {
    const space = BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!prop?.ownerId || prop.mortgaged) return 0;
    const ownerId = prop.ownerId;

    if (space.type === 'railroad') {
      const ownedRails = COLOR_GROUP_INDICES.railroad.filter(
        (idx) => this.properties[idx]?.ownerId === ownerId && !this.properties[idx]?.mortgaged,
      ).length;
      const base = 25 * Math.pow(2, Math.max(0, ownedRails - 1));
      return this.doubleRentNextRailroad ? base * 2 : base;
    }

    if (space.type === 'utility') {
      const ownedUtils = COLOR_GROUP_INDICES.utility.filter(
        (idx) => this.properties[idx]?.ownerId === ownerId && !this.properties[idx]?.mortgaged,
      ).length;
      const diceTotal = this.lastDice?.total ?? 7;
      return diceTotal * (ownedUtils >= 2 ? 10 : 4);
    }

    if (space.type === 'property' && space.rents && space.group) {
      if (prop.houses > 0) {
        return space.rents[Math.min(5, prop.houses)];
      }
      const hasMonopoly = this.ownsFullGroup(ownerId, space.group);
      return hasMonopoly ? space.rents[0] * 2 : space.rents[0];
    }

    return 0;
  }

  ownsFullGroup(playerId: string, group: ColorGroup): boolean {
    const indices = COLOR_GROUP_INDICES[group];
    return indices.every((idx) => this.properties[idx]?.ownerId === playerId);
  }

  private chargePlayer(
    debtor: PlayerState,
    amount: number,
    creditorId: string | null,
    reason: string,
    goesToFreeParking: boolean,
  ): void {
    if (debtor.money >= amount) {
      debtor.money -= amount;
      if (creditorId) {
        const creditor = this.getPlayerById(creditorId);
        if (creditor) creditor.money += amount;
      } else if (goesToFreeParking && this.rules.freeParkingJackpot) {
        this.freeParkingPot += amount;
      }
      return;
    }

    this.pendingDebt = {
      debtorId: debtor.id,
      creditorId,
      amount,
      reason,
    };
    this.phase = 'resolving_debt';
    this.log(
      `⚠️ ${debtor.name} manque de liquidités (${amount} € dus pour ${reason}). Hypothéquez, vendez ou déclarez faillite.`,
      'alert',
      debtor.id,
    );
  }

  // ==================== BUYING & AUCTIONS ====================

  buyProperty(playerId: string): { ok: boolean; error?: string } {
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'awaiting_buy_decision' || this.pendingBuySpace === null) {
      return { ok: false, error: 'Aucun achat en attente.' };
    }
    const space = BOARD_SPACES[this.pendingBuySpace];
    const price = space.price ?? 0;
    if (current.money < price) {
      return { ok: false, error: `Fonds insuffisants (${price} € requis).` };
    }

    current.money -= price;
    this.properties[space.index].ownerId = current.id;
    this.pendingBuySpace = null;
    this.log(`🏠 ${current.name} achète ${space.name} pour ${price} € !`, 'buy', current.id);
    this.finishActionPhase(current);
    return { ok: true };
  }

  declineProperty(playerId: string): { ok: boolean; error?: string } {
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'awaiting_buy_decision' || this.pendingBuySpace === null) {
      return { ok: false, error: 'Aucun achat en attente.' };
    }

    const spaceIndex = this.pendingBuySpace;
    const space = BOARD_SPACES[spaceIndex];
    this.pendingBuySpace = null;

    const eligible = this.getActivePlayers();
    if (this.rules.auctionsEnabled && eligible.length >= 2) {
      this.startAuction(spaceIndex);
      this.log(
        `🔨 ${current.name} décline ${space.name} — Enchères publiques ouvertes !`,
        'auction',
        current.id,
      );
      this.emit();
      this.scheduleBotIfNeeded();
    } else {
      this.log(`${current.name} passe son tour sur ${space.name}.`, 'info', current.id);
      this.finishActionPhase(current);
    }
    return { ok: true };
  }

  private startAuction(spaceIndex: number): void {
    this.clearAuctionTimer();
    this.phase = 'auction';
    this.auction = {
      spaceIndex,
      highestBid: 0,
      highestBidderId: null,
      passedPlayerIds: [],
      endsAt: Date.now() + 14000,
    };
    this.resetAuctionTimer(14000);
  }

  private resetAuctionTimer(ms: number): void {
    this.clearAuctionTimer();
    this.auctionTimer = setTimeout(() => {
      this.finalizeAuction();
    }, ms);
  }

  private clearAuctionTimer(): void {
    if (this.auctionTimer) {
      clearTimeout(this.auctionTimer);
      this.auctionTimer = null;
    }
  }

  placeBid(playerId: string, amount: number): { ok: boolean; error?: string } {
    if (this.phase !== 'auction' || !this.auction) {
      return { ok: false, error: 'Aucune enchère en cours.' };
    }
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };
    if (this.auction.passedPlayerIds.includes(playerId)) {
      return { ok: false, error: 'Vous avez déjà passé cette enchère.' };
    }
    const minBid = Math.max(10, this.auction.highestBid + 10);
    if (amount < minBid) return { ok: false, error: `Enchère minimum : ${minBid} €.` };
    if (player.money < amount) return { ok: false, error: 'Fonds insuffisants.' };

    this.auction.highestBid = amount;
    this.auction.highestBidderId = playerId;
    this.auction.endsAt = Date.now() + 9000;
    this.resetAuctionTimer(9000);

    const space = BOARD_SPACES[this.auction.spaceIndex];
    this.log(`🔨 ${player.name} enchérit ${amount} € sur ${space.name} !`, 'auction', player.id);

    this.checkAuctionAutoFinish();
    if (this.auction) {
      this.emit();
      this.scheduleBotIfNeeded();
    }
    return { ok: true };
  }

  passAuction(playerId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'auction' || !this.auction) {
      return { ok: false, error: 'Aucune enchère en cours.' };
    }
    if (this.auction.highestBidderId === playerId) {
      return { ok: false, error: 'Vous détenez déjà la meilleure enchère.' };
    }
    if (!this.auction.passedPlayerIds.includes(playerId)) {
      this.auction.passedPlayerIds.push(playerId);
    }
    this.checkAuctionAutoFinish();
    if (this.auction) {
      this.emit();
      this.scheduleBotIfNeeded();
    }
    return { ok: true };
  }

  private checkAuctionAutoFinish(): void {
    if (!this.auction) return;
    const active = this.getActivePlayers();
    const remaining = active.filter((p) => !this.auction!.passedPlayerIds.includes(p.id));
    if (remaining.length === 0 || (remaining.length === 1 && this.auction.highestBidderId === remaining[0].id)) {
      this.finalizeAuction();
    }
  }

  private finalizeAuction(): void {
    this.clearAuctionTimer();
    if (!this.auction) return;
    const { spaceIndex, highestBid, highestBidderId } = this.auction;
    const space = BOARD_SPACES[spaceIndex];
    this.auction = null;

    if (highestBidderId && highestBid > 0) {
      const winner = this.getPlayerById(highestBidderId);
      if (winner && !winner.bankrupt && winner.money >= highestBid) {
        winner.money -= highestBid;
        this.properties[spaceIndex].ownerId = winner.id;
        this.log(
          `🔨 Adjugé vendu ! ${winner.name} remporte ${space.name} pour ${highestBid} € !`,
          'auction',
          winner.id,
        );
      }
    } else {
      this.log(`Enchère terminée sans acquéreur pour ${space.name}.`, 'auction');
    }

    const current = this.getCurrentPlayer();
    if (current) {
      this.finishActionPhase(current);
    } else {
      this.emit();
    }
  }

  // ==================== PROPERTY MANAGEMENT ====================

  buildHouse(playerId: string, spaceIndex: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };
    const space = BOARD_SPACES[spaceIndex];
    if (!space || space.type !== 'property' || !space.group || !space.houseCost) {
      return { ok: false, error: 'Terrain non constructible.' };
    }
    const prop = this.properties[spaceIndex];
    if (prop.ownerId !== playerId) return { ok: false, error: 'Vous ne possédez pas ce terrain.' };
    if (!this.ownsFullGroup(playerId, space.group)) {
      return { ok: false, error: 'Vous devez posséder tout le groupe de couleur.' };
    }
    const groupIndices = COLOR_GROUP_INDICES[space.group];
    if (groupIndices.some((idx) => this.properties[idx].mortgaged)) {
      return { ok: false, error: 'Impossible de construire tant qu’un terrain du groupe est hypothéqué.' };
    }
    if (prop.houses >= 5) return { ok: false, error: 'Un hôtel est déjà construit ici.' };
    const minHouses = Math.min(...groupIndices.map((idx) => this.properties[idx].houses));
    if (prop.houses > minHouses) {
      return { ok: false, error: 'Construction uniforme requise sur les terrains du groupe.' };
    }
    if (player.money < space.houseCost) {
      return { ok: false, error: `Fonds insuffisants (${space.houseCost} € requis).` };
    }

    player.money -= space.houseCost;
    prop.houses += 1;
    const label = prop.houses === 5 ? 'un HÔTEL' : `une maison (${prop.houses}/4)`;
    this.log(`🏗️ ${player.name} construit ${label} sur ${space.name}.`, 'buy', player.id);
    this.emit();
    return { ok: true };
  }

  sellHouse(playerId: string, spaceIndex: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };
    const space = BOARD_SPACES[spaceIndex];
    if (!space || space.type !== 'property' || !space.group || !space.houseCost) {
      return { ok: false, error: 'Terrain invalide.' };
    }
    const prop = this.properties[spaceIndex];
    if (prop.ownerId !== playerId) return { ok: false, error: 'Vous ne possédez pas ce terrain.' };
    if (prop.houses <= 0) return { ok: false, error: 'Aucune construction à vendre.' };

    const groupIndices = COLOR_GROUP_INDICES[space.group];
    const maxHouses = Math.max(...groupIndices.map((idx) => this.properties[idx].houses));
    if (prop.houses < maxHouses) {
      return { ok: false, error: 'Vente uniforme requise : vendez d’abord sur le terrain le plus équipé.' };
    }

    const refund = Math.floor(space.houseCost / 2);
    prop.houses -= 1;
    player.money += refund;
    this.log(`🧱 ${player.name} vend une construction sur ${space.name} (+${refund} €).`, 'money', player.id);
    this.emit();
    return { ok: true };
  }

  mortgageProperty(playerId: string, spaceIndex: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };
    const space = BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || !prop || prop.ownerId !== playerId) {
      return { ok: false, error: 'Vous ne possédez pas ce bien.' };
    }
    if (prop.mortgaged) return { ok: false, error: 'Déjà hypothéqué.' };
    if (space.group && COLOR_GROUP_INDICES[space.group].some((idx) => this.properties[idx].houses > 0)) {
      return { ok: false, error: 'Vendez d’abord toutes les constructions de ce groupe de couleur.' };
    }

    const value = getMortgageValue(space);
    prop.mortgaged = true;
    player.money += value;
    this.log(`🏦 ${player.name} hypothèque ${space.name} (+${value} €).`, 'money', player.id);
    this.emit();
    return { ok: true };
  }

  unmortgageProperty(playerId: string, spaceIndex: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };
    const space = BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || !prop || prop.ownerId !== playerId) {
      return { ok: false, error: 'Vous ne possédez pas ce bien.' };
    }
    if (!prop.mortgaged) return { ok: false, error: 'Ce bien n’est pas hypothéqué.' };

    const cost = getUnmortgageCost(space);
    if (player.money < cost) return { ok: false, error: `Fonds insuffisants (${cost} € requis).` };

    player.money -= cost;
    prop.mortgaged = false;
    this.log(`🏦 ${player.name} lève l’hypothèque de ${space.name} (-${cost} €).`, 'money', player.id);
    this.emit();
    return { ok: true };
  }

  // ==================== DEBT & BANKRUPTCY ====================

  payPendingDebt(playerId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'resolving_debt' || !this.pendingDebt) {
      return { ok: false, error: 'Aucune dette à régler.' };
    }
    if (this.pendingDebt.debtorId !== playerId) return { ok: false, error: 'Ce n’est pas votre dette.' };
    const debtor = this.getPlayerById(playerId);
    if (!debtor) return { ok: false, error: 'Joueur introuvable.' };
    if (debtor.money < this.pendingDebt.amount) {
      return { ok: false, error: `Il vous manque ${this.pendingDebt.amount - debtor.money} €.` };
    }

    const debt = this.pendingDebt;
    debtor.money -= debt.amount;
    if (debt.creditorId) {
      const creditor = this.getPlayerById(debt.creditorId);
      if (creditor) creditor.money += debt.amount;
    } else if (this.rules.freeParkingJackpot) {
      this.freeParkingPot += debt.amount;
    }

    this.pendingDebt = null;
    this.log(`✅ ${debtor.name} règle sa dette de ${debt.amount} € (${debt.reason}).`, 'money', debtor.id);
    this.finishActionPhase(debtor);
    return { ok: true };
  }

  declareBankruptcy(playerId: string, voluntary = false): { ok: boolean; error?: string } {
    const player = this.getPlayerById(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Joueur invalide.' };

    const creditorId = this.pendingDebt?.debtorId === playerId ? this.pendingDebt.creditorId : null;
    const creditor = creditorId ? this.getPlayerById(creditorId) : null;

    // Liquidate houses first
    let liquidated = Math.max(0, player.money);
    for (const space of BOARD_SPACES) {
      const prop = this.properties[space.index];
      if (!prop || prop.ownerId !== playerId) continue;
      if (prop.houses > 0 && space.houseCost) {
        liquidated += prop.houses * Math.floor(space.houseCost / 2);
        prop.houses = 0;
      }
      if (creditor && !creditor.bankrupt) {
        prop.ownerId = creditor.id;
      } else {
        prop.ownerId = null;
        prop.mortgaged = false;
      }
    }

    if (creditor && !creditor.bankrupt) {
      creditor.money += liquidated;
      creditor.jailFreeCards += player.jailFreeCards;
    }
    player.money = 0;
    player.jailFreeCards = 0;
    player.bankrupt = true;

    if (this.pendingDebt?.debtorId === playerId) {
      this.pendingDebt = null;
    }
    if (this.activeTrade && (this.activeTrade.fromPlayerId === playerId || this.activeTrade.toPlayerId === playerId)) {
      this.activeTrade = null;
    }

    this.log(
      voluntary
        ? `🏳️ ${player.name} abandonne et déclare faillite.`
        : `💀 ${player.name} est en FAILLITE${creditor ? ` au profit de ${creditor.name}` : ''} !`,
      'alert',
      player.id,
    );

    const remaining = this.getActivePlayers();
    if (remaining.length <= 1) {
      this.clearTimers();
      this.status = 'finished';
      this.winnerId = remaining[0]?.id ?? null;
      this.log(
        `🏆 ${remaining[0]?.name ?? 'Personne'} remporte la partie de MONOPOLE 3D !`,
        'money',
        this.winnerId ?? undefined,
      );
      this.emit();
      return { ok: true };
    }

    if (this.getCurrentPlayer()?.id === playerId) {
      this.advanceTurn();
    } else {
      this.emit();
    }
    return { ok: true };
  }

  // ==================== TRADING ====================

  proposeTrade(fromId: string, payload: CreateTradePayload): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    if (this.activeTrade) return { ok: false, error: 'Un échange est déjà en cours.' };
    const from = this.getPlayerById(fromId);
    const to = this.getPlayerById(payload.toPlayerId);
    if (!from || !to || from.bankrupt || to.bankrupt || from.id === to.id) {
      return { ok: false, error: 'Destinataire invalide.' };
    }

    const offerMoney = Math.max(0, Math.floor(payload.offerMoney || 0));
    const requestMoney = Math.max(0, Math.floor(payload.requestMoney || 0));
    const offerJail = Math.max(0, Math.floor(payload.offerJailCards || 0));
    const requestJail = Math.max(0, Math.floor(payload.requestJailCards || 0));

    if (offerMoney > from.money) return { ok: false, error: 'Vous n’avez pas assez d’argent.' };
    if (requestMoney > to.money) return { ok: false, error: `${to.name} n’a pas assez d’argent.` };
    if (offerJail > from.jailFreeCards) return { ok: false, error: 'Cartes prison insuffisantes.' };
    if (requestJail > to.jailFreeCards) return { ok: false, error: `${to.name} n’a pas ces cartes.` };

    const validateProps = (indices: number[], ownerId: string) => {
      for (const idx of indices) {
        const space = BOARD_SPACES[idx];
        const prop = this.properties[idx];
        if (!space || !prop || prop.ownerId !== ownerId) return 'Propriété invalide dans l’échange.';
        if (space.group && COLOR_GROUP_INDICES[space.group].some((i) => this.properties[i].houses > 0)) {
          return `Impossible d’échanger ${space.name} tant que le groupe contient des constructions.`;
        }
      }
      return null;
    };

    const err1 = validateProps(payload.offerProperties, from.id);
    if (err1) return { ok: false, error: err1 };
    const err2 = validateProps(payload.requestProperties, to.id);
    if (err2) return { ok: false, error: err2 };

    if (
      offerMoney === 0 &&
      requestMoney === 0 &&
      payload.offerProperties.length === 0 &&
      payload.requestProperties.length === 0 &&
      offerJail === 0 &&
      requestJail === 0
    ) {
      return { ok: false, error: 'L’offre d’échange est vide.' };
    }

    this.activeTrade = {
      id: uid('tr_'),
      fromPlayerId: from.id,
      toPlayerId: to.id,
      offerMoney,
      requestMoney,
      offerProperties: [...new Set(payload.offerProperties)],
      requestProperties: [...new Set(payload.requestProperties)],
      offerJailCards: offerJail,
      requestJailCards: requestJail,
      createdAt: Date.now(),
    };

    this.log(`🤝 ${from.name} propose un échange à ${to.name}.`, 'trade', from.id);
    this.emit();

    if (to.isBot) {
      setTimeout(() => this.evaluateBotTrade(), 1400);
    }
    return { ok: true };
  }

  acceptTrade(playerId: string): { ok: boolean; error?: string } {
    if (!this.activeTrade) return { ok: false, error: 'Aucun échange actif.' };
    if (this.activeTrade.toPlayerId !== playerId) return { ok: false, error: 'Non autorisé.' };

    const trade = this.activeTrade;
    const from = this.getPlayerById(trade.fromPlayerId);
    const to = this.getPlayerById(trade.toPlayerId);
    if (!from || !to) return { ok: false, error: 'Joueur introuvable.' };
    if (from.money < trade.offerMoney || to.money < trade.requestMoney) {
      this.activeTrade = null;
      this.emit();
      return { ok: false, error: 'Fonds modifiés, échange annulé.' };
    }

    from.money = from.money - trade.offerMoney + trade.requestMoney;
    to.money = to.money - trade.requestMoney + trade.offerMoney;
    from.jailFreeCards = from.jailFreeCards - trade.offerJailCards + trade.requestJailCards;
    to.jailFreeCards = to.jailFreeCards - trade.requestJailCards + trade.offerJailCards;

    for (const idx of trade.offerProperties) this.properties[idx].ownerId = to.id;
    for (const idx of trade.requestProperties) this.properties[idx].ownerId = from.id;

    this.activeTrade = null;
    this.log(`🤝 Échange conclu entre ${from.name} et ${to.name} !`, 'trade', to.id);
    this.emit();
    return { ok: true };
  }

  rejectTrade(playerId: string): { ok: boolean; error?: string } {
    if (!this.activeTrade) return { ok: false, error: 'Aucun échange actif.' };
    if (this.activeTrade.toPlayerId !== playerId && this.activeTrade.fromPlayerId !== playerId) {
      return { ok: false, error: 'Non autorisé.' };
    }
    const actor = this.getPlayerById(playerId);
    const wasCancel = this.activeTrade.fromPlayerId === playerId;
    this.activeTrade = null;
    this.log(
      wasCancel
        ? `${actor?.name ?? 'Un joueur'} a annulé son offre d’échange.`
        : `${actor?.name ?? 'Un joueur'} a refusé l’offre d’échange.`,
      'trade',
    );
    this.emit();
    return { ok: true };
  }

  private evaluateBotTrade(): void {
    if (!this.activeTrade) return;
    const trade = this.activeTrade;
    const bot = this.getPlayerById(trade.toPlayerId);
    if (!bot?.isBot) return;

    const valueProps = (indices: number[]) =>
      indices.reduce((sum, idx) => {
        const sp = BOARD_SPACES[idx];
        const prop = this.properties[idx];
        const base = sp.price ?? 0;
        return sum + (prop.mortgaged ? Math.floor(base * 0.5) : base);
      }, 0);

    const botGets = trade.offerMoney + valueProps(trade.offerProperties) + trade.offerJailCards * 50;
    const botGives = trade.requestMoney + valueProps(trade.requestProperties) + trade.requestJailCards * 50;

    if (botGets >= botGives * 0.95) {
      this.acceptTrade(bot.id);
    } else {
      this.rejectTrade(bot.id);
    }
  }

  // ==================== END TURN & CHAT ====================

  endTurn(playerId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Partie non active.' };
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { ok: false, error: 'Ce n’est pas votre tour.' };
    if (this.phase !== 'turn_end') return { ok: false, error: 'Terminez d’abord votre action en cours.' };

    this.advanceTurn();
    return { ok: true };
  }

  private advanceTurn(): void {
    const n = this.players.length;
    let next = (this.currentPlayerIndex + 1) % n;
    let guard = 0;
    while (this.players[next].bankrupt && guard < n) {
      next = (next + 1) % n;
      guard++;
    }
    this.currentPlayerIndex = next;
    this.turnNumber += 1;
    this.phase = 'waiting_roll';
    this.pendingBuySpace = null;
    this.activeCard = null;
    this.players[next].doublesCount = 0;

    this.log(`Tour de ${this.players[next].name}.`, 'info', this.players[next].id);
    this.emit();
    this.scheduleBotIfNeeded();
  }

  sendChat(playerId: string, rawText: string): { ok: boolean; error?: string } {
    const player = this.getPlayerById(playerId);
    if (!player) return { ok: false, error: 'Joueur introuvable.' };
    const text = rawText.trim().slice(0, 240);
    if (!text) return { ok: false, error: 'Message vide.' };

    const msg: ChatMessage = {
      id: uid('msg_'),
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      text,
      timestamp: Date.now(),
    };
    this.chat.push(msg);
    if (this.chat.length > 80) this.chat.shift();
    this.emit();
    return { ok: true };
  }

  // ==================== SMART AI BOTS ====================

  private clearTimers(): void {
    this.clearAuctionTimer();
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  private scheduleBotIfNeeded(): void {
    if (this.status !== 'playing') return;
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    // Auction bot response
    if (this.phase === 'auction' && this.auction) {
      const eligibleBots = this.getActivePlayers().filter(
        (p) =>
          p.isBot &&
          !this.auction!.passedPlayerIds.includes(p.id) &&
          this.auction!.highestBidderId !== p.id,
      );
      if (eligibleBots.length > 0) {
        const bot = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
        this.botTimer = setTimeout(() => this.runBotAuction(bot), 1200 + Math.random() * 1000);
      }
      return;
    }

    // Debt resolution for bot
    if (this.phase === 'resolving_debt' && this.pendingDebt) {
      const debtor = this.getPlayerById(this.pendingDebt.debtorId);
      if (debtor?.isBot) {
        this.botTimer = setTimeout(() => this.runBotDebt(debtor), 1100);
      }
      return;
    }

    const current = this.getCurrentPlayer();
    if (!current?.isBot || current.bankrupt) return;

    const delay =
      this.phase === 'waiting_roll'
        ? 1100
        : this.phase === 'awaiting_buy_decision'
          ? 1350
          : 1200;

    this.botTimer = setTimeout(() => this.runBotTurn(current), delay);
  }

  private runBotTurn(bot: PlayerState): void {
    if (this.status !== 'playing' || this.getCurrentPlayer()?.id !== bot.id) return;

    if (this.phase === 'waiting_roll') {
      if (bot.inJail) {
        if (bot.jailFreeCards > 0) {
          this.useJailCard(bot.id);
        } else if (bot.money > 300) {
          this.payJailFine(bot.id);
        }
      }
      this.rollDice(bot.id);
      return;
    }

    if (this.phase === 'awaiting_buy_decision' && this.pendingBuySpace !== null) {
      const space = BOARD_SPACES[this.pendingBuySpace];
      const price = space.price ?? 0;
      if (bot.money >= price + 80 || (bot.money >= price && space.group && this.countOwnedInGroup(bot.id, space.group) > 0)) {
        this.buyProperty(bot.id);
      } else {
        this.declineProperty(bot.id);
      }
      return;
    }

    if (this.phase === 'turn_end') {
      // Try unmortgaging or building houses if flush with cash
      this.botManagePortfolio(bot);
      this.endTurn(bot.id);
    }
  }

  private runBotAuction(bot: PlayerState): void {
    if (this.phase !== 'auction' || !this.auction) return;
    const space = BOARD_SPACES[this.auction.spaceIndex];
    const basePrice = space.price ?? 100;
    const groupBonus = space.group && this.countOwnedInGroup(bot.id, space.group) > 0 ? 1.25 : 0.95;
    const maxWilling = Math.min(bot.money - 60, Math.floor(basePrice * groupBonus));
    const nextBid = Math.max(10, this.auction.highestBid + 10);

    if (nextBid <= maxWilling && bot.money >= nextBid) {
      this.placeBid(bot.id, nextBid);
    } else {
      this.passAuction(bot.id);
    }
  }

  private runBotDebt(bot: PlayerState): void {
    if (this.phase !== 'resolving_debt' || !this.pendingDebt || this.pendingDebt.debtorId !== bot.id) return;

    // 1. Sell houses until enough cash
    while (bot.money < this.pendingDebt.amount) {
      const builtIdx = Object.entries(this.properties)
        .filter(([, p]) => p.ownerId === bot.id && p.houses > 0)
        .sort((a, b) => b[1].houses - a[1].houses)[0]?.[0];
      if (builtIdx === undefined) break;
      const res = this.sellHouse(bot.id, Number(builtIdx));
      if (!res.ok) break;
    }

    // 2. Mortgage properties until enough cash
    while (bot.money < this.pendingDebt.amount) {
      const mortIdx = Object.entries(this.properties).find(
        ([, p]) => p.ownerId === bot.id && !p.mortgaged && p.houses === 0,
      )?.[0];
      if (mortIdx === undefined) break;
      const res = this.mortgageProperty(bot.id, Number(mortIdx));
      if (!res.ok) break;
    }

    if (bot.money >= this.pendingDebt.amount) {
      this.payPendingDebt(bot.id);
    } else {
      this.declareBankruptcy(bot.id);
    }
  }

  private botManagePortfolio(bot: PlayerState): void {
    // Unmortgage if rich
    for (const space of BOARD_SPACES) {
      const prop = this.properties[space.index];
      if (prop?.ownerId === bot.id && prop.mortgaged) {
        const cost = getUnmortgageCost(space);
        if (bot.money > cost + 350) {
          this.unmortgageProperty(bot.id, space.index);
        }
      }
    }

    // Build houses on completed monopolies
    const buildableGroups: ColorGroup[] = [
      'orange',
      'red',
      'yellow',
      'green',
      'pink',
      'lightblue',
      'darkblue',
      'brown',
    ];
    for (const group of buildableGroups) {
      if (!this.ownsFullGroup(bot.id, group)) continue;
      const indices = COLOR_GROUP_INDICES[group];
      if (indices.some((idx) => this.properties[idx].mortgaged)) continue;

      let safety = 0;
      while (safety < 6) {
        safety++;
        const sorted = [...indices].sort(
          (a, b) => this.properties[a].houses - this.properties[b].houses,
        );
        const target = sorted[0];
        const cost = BOARD_SPACES[target].houseCost ?? 9999;
        if (this.properties[target].houses >= 5 || bot.money < cost + 250) break;
        const res = this.buildHouse(bot.id, target);
        if (!res.ok) break;
      }
    }
  }

  private countOwnedInGroup(playerId: string, group: ColorGroup): number {
    return COLOR_GROUP_INDICES[group].filter((idx) => this.properties[idx]?.ownerId === playerId).length;
  }

  destroy(): void {
    this.clearTimers();
  }
}
