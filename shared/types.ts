export type TokenId = 'car' | 'hat' | 'ship' | 'dog' | 'jet' | 'crown';

export type ColorGroup =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkblue'
  | 'railroad'
  | 'utility';

export type SpaceType =
  | 'go'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'freeparking'
  | 'gotojail';

export interface BoardSpace {
  index: number;
  name: string;
  shortName: string;
  type: SpaceType;
  group?: ColorGroup;
  price?: number;
  houseCost?: number;
  /** [base, 1 house, 2 houses, 3 houses, 4 houses, hotel] */
  rents?: [number, number, number, number, number, number];
  taxAmount?: number;
}

export type CardDeck = 'chance' | 'chest';

export type CardEffect =
  | { kind: 'move_to'; spaceIndex: number; passGo?: boolean }
  | { kind: 'move_relative'; delta: number }
  | { kind: 'nearest_railroad'; doubleRent?: boolean }
  | { kind: 'nearest_utility' }
  | { kind: 'money'; amount: number }
  | { kind: 'each_player'; amount: number } // positive = collect from all, negative = pay each
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'go_to_jail' }
  | { kind: 'jail_free' };

export interface GameCard {
  id: string;
  deck: CardDeck;
  title: string;
  description: string;
  effect: CardEffect;
}

export interface PropertyState {
  ownerId: string | null;
  houses: number; // 0..4, 5 = hotel
  mortgaged: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  token: TokenId;
  color: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  money: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  jailFreeCards: number;
  bankrupt: boolean;
  doublesCount: number;
  netWorth: number;
}

export interface RoomRules {
  startingMoney: number;
  freeParkingJackpot: boolean;
  doubleGoOnExact: boolean;
  auctionsEnabled: boolean;
}

export type TurnPhase =
  | 'waiting_roll'
  | 'rolling'
  | 'awaiting_buy_decision'
  | 'auction'
  | 'resolving_debt'
  | 'turn_end';

export interface DiceState {
  d1: number;
  d2: number;
  total: number;
  isDouble: boolean;
  rollId: number;
}

export interface AuctionState {
  spaceIndex: number;
  highestBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  endsAt: number; // epoch ms
}

export interface PendingDebt {
  debtorId: string;
  creditorId: string | null; // null = bank / tax
  amount: number;
  reason: string;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offerMoney: number;
  requestMoney: number;
  offerProperties: number[];
  requestProperties: number[];
  offerJailCards: number;
  requestJailCards: number;
  createdAt: number;
}

export interface ActiveCardDisplay {
  card: GameCard;
  playerId: string;
  drawnAt: number;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  text: string;
  type: 'info' | 'money' | 'buy' | 'rent' | 'card' | 'jail' | 'auction' | 'trade' | 'alert';
  playerId?: string;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  text: string;
  timestamp: number;
}

export interface GameState {
  roomCode: string;
  roomName: string;
  isPublic: boolean;
  status: 'lobby' | 'playing' | 'finished';
  rules: RoomRules;
  players: PlayerState[];
  currentPlayerIndex: number;
  turnNumber: number;
  phase: TurnPhase;
  lastDice: DiceState | null;
  pendingBuySpace: number | null;
  auction: AuctionState | null;
  pendingDebt: PendingDebt | null;
  activeTrade: TradeOffer | null;
  activeCard: ActiveCardDisplay | null;
  freeParkingPot: number;
  properties: Record<number, PropertyState>;
  winnerId: string | null;
  logs: LogEntry[];
  chat: ChatMessage[];
  /** Used by client to animate hop paths */
  lastMove?: {
    moveId: number;
    playerId: string;
    from: number;
    to: number;
    steps: number[];
    teleport?: boolean;
  };
}

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: 'lobby' | 'playing' | 'finished';
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
  token: TokenId;
  playerToken?: string;
}

export interface CreateRoomPayload {
  roomName: string;
  playerName: string;
  token: TokenId;
  isPublic: boolean;
  rules?: Partial<RoomRules>;
  playerToken?: string;
}

export interface CreateTradePayload {
  toPlayerId: string;
  offerMoney: number;
  requestMoney: number;
  offerProperties: number[];
  requestProperties: number[];
  offerJailCards: number;
  requestJailCards: number;
}
