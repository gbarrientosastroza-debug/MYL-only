/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { Express } from 'express';
import { CardData, TurnPhase, PlayerState, AllyInPlay, SupportInPlay } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import {
  executeCardOnPlayAbility,
  recalculateContinuousAuras,
  executeAgrupacionAbilities,
  executeTurnEndAbilities,
  executeCombatDamageAbilities,
  checkWeaponBearerEligibility,
  isWeaponSupportLineOnly,
  hasActivatedInPlayAbility,
  getMaxActivationsPerTurn,
  allyCanAttackOnEntry,
  allyCannotAttack,
  isLordFergusCard,
  getEligibleGoldCards,
  payGoldForCard,
  checkLeavingPlayAllies,
  isCuatroFuertesVientosCard,
  isAttackActiveInGame,
  isAtaqueDeAlientoCard,
  isKnightBlockedByEspadaEnLaPiedra,
  isSirGaweinCard,
  isCorneliusCard,
  hasCaballoDeBatallaTrait,
  areTalismansBlockedThisTurn,
  resolveSirGaweinBanish,
  getCorneliusEligibleTargets,
  resolveCorneliusBanishAndDestroy,
  isSerIncorporeoCard,
  isElJuicioDeDiosCard,
  applyArmaduraDelSolOnTalismanWarPlay,
  getJuicioDeDiosTargets,
  destroyJuicioDeDiosTarget,
  isProtectedByElPoeta,
  isLasTresHermanasCard,
  isSantoGrialCard,
  isStonehageCard,
  isSirBaldwinCard,
  areGoldAbilitiesDisabled,
  enforceStonehageGoldEffects,
  getAllyBlockLimit,
  canPlaySantoGrialResponse,
  resolveSantoGrialSaveCard,
  resolveTresHermanasBounce,
  isBarcoCard,
  isElJuezCard,
  isMagoMerlinCard,
  getMagoMerlinTargets,
  resolveMagoMerlinPick,
  isMandatoryAttacker,
  shouldBanishAllyOnDestroy,
  isTotemDeFeInPlay,
  canPlayTalismanInGuerra,
  isLothCard,
  shouldBanishDestroyerOfAlly,
  banishCardThatDestroyedWyvern,
  summonPiquerosFromGraveyard,
  countTotemDeBossusInPlay,
  banishCementerioCardForBossus,
  buildTotemDeBossusChoice,
  applyTotemCeltaMillOnPlay,
  isTalismanCeltaCard,
  getTalismanCeltaTargets,
  destroyTalismanCeltaTarget,
  isDragonDeBronceCard,
  getDragonDeBronceEligibleBlockers,
  applyBasoonOnDragonPlay,
  isSirBedivereCard,
  getSirBedivereRivalAllyPool,
  getSirBedivereChoice,
  resolveSirBedivereGuess,
  canTriggerHijasDelCalderoExtraTurn,
  banishThreeHijasDelCaldero,
  buildHijasDelCalderoTurnEndChoice,
  isTransmutacionCard,
  isTotemDeRunasElficasCard,
  isElCirculoEternoCard,
  isCirculoEternoInPlay,
  isCardEffectivelyUnique,
  hasDuplicateCopyInPlayForSide,
  getDuplicateNonGoldGroupsForSide,
  resolveCirculoEternoDuplicateGroup,
  buildCirculoEternoChoice,
  DestroyedCardSaveCandidate,
  TopCastilloReorderRequest,
} from '../services/abilityEngine';

import {
  verifySessionToken,
  getUserById,
  settleOnlineDuelResult,
} from './userStore';
import { validateDeckAgainstCollection } from '../utils/progression';
import { getInitialGoldById } from '../utils/cosmetics';

export interface OnlinePlayer {
  id: string;
  userId?: string;
  name: string;
  deckName: string;
  deckCards: CardData[];
  ready: boolean;
  connected: boolean;
  wagerCardNumber?: number;
  playmatId?: string;
  cardBackId?: string;
  initialGoldId?: string;
  ws?: WebSocket;
}

export interface OnlineChatMessage {
  id: string;
  senderRole: 'host' | 'guest' | 'system';
  senderName: string;
  message: string;
  timestamp: number;
}

export interface OnlineRewardSummary {
  winnerRole: 'host' | 'guest';
  winnerPointsEarned: number;
  loserPointsEarned: number;
  wagerTransferredCard: CardData | null;
  winnerKeptCard: CardData | null;
}

export interface OnlineGameState {
  turn: number;
  activeRole: 'host' | 'guest';
  phase: TurnPhase;
  hostState: PlayerState;
  guestState: PlayerState;
  hostDeckName: string;
  guestDeckName: string;
  hostPlaymatId?: string;
  hostCardBackId?: string;
  guestPlaymatId?: string;
  guestCardBackId?: string;
  selectedAttackerIds: string[];
  blockAssignments: Record<string, string>; // attackerInstanceId -> blockerInstanceId
  talismansPriority: 'host' | 'guest';
  talismansConsecutivePasses: number;
  abilitiesUsedThisTurn: Record<string, number>;
  logs: string[];
  winner: 'host' | 'guest' | 'draw' | null;
  wagerInfo?: {
    enabled: boolean;
    hostCard: CardData | null;
    guestCard: CardData | null;
  };
  rewardSummary?: OnlineRewardSummary;
  pendingChoice?: {
    targetRole: 'host' | 'guest';
    choiceInfo: any;
    activationInstanceId?: string;
  };
  pendingDiscard?: {
    targetRole: 'host' | 'guest';
    discardInfo: any;
  };
  pendingTutor?: {
    targetRole: 'host' | 'guest';
    tutorInfo: any;
  };
  lastCombatDamage?: {
    damagedRole: 'host' | 'guest';
    amount: number;
  };
  talismansBlockedThisTurn?: boolean;
  talismanWarConsultQueue?: Array<{
    role: 'host' | 'guest';
    kind: 'gawein' | 'cornelius';
    allyInstanceId: string;
  }>;
  pendingTop4Reorder?: {
    targetRole: 'host' | 'guest';
    cards: CardData[];
    allyInstanceId: string;
    allyName: string;
    sourceKind?: 'caballo' | 'baldwin';
    afterAction?: 'advance_final' | 'broadcast' | 'continue_juicio' | 'continue_consult' | 'check_combat_end';
  };
  pendingJuicioQueue?: Array<{
    role: 'host' | 'guest';
    remaining: number;
    invokingCard: CardData;
  }>;
  pendingDestroySaves?: Array<{
    card: CardData;
    ownerRole: 'host' | 'guest';
    kind: 'ally' | 'support' | 'attachedWeapon' | 'oro';
    deferredBaldwin?: boolean;
    afterAction: 'advance_final' | 'broadcast' | 'continue_juicio' | 'continue_consult' | 'check_combat_end';
  }>;
  pendingAfterSavesReorder?: {
    targetRole: 'host' | 'guest';
    cards: CardData[];
    allyName: string;
    afterAction: 'advance_final' | 'broadcast' | 'continue_juicio' | 'continue_consult' | 'check_combat_end';
  };
  pendingCombatAfterSaves?: {
    atkRole: 'host' | 'guest';
    defRole: 'host' | 'guest';
    totalDirectDamage: number;
  };
  pendingBossusQueue?: Array<{
    targetRole: 'host' | 'guest';
    controllerName: string;
    remaining: number;
  }>;
  forcedBlockAssignments?: Record<string, string>;
  pendingDragonDeBronceQueue?: Array<{
    attackerInstanceId: string;
    controllerRole: 'host' | 'guest';
  }>;
  pendingCirculoAfterAction?: 'broadcast' | 'advance_final' | 'check_combat_end';
  goldAbilitiesDisabled?: boolean;
}

export interface OnlineRoom {
  id: string;
  name: string;
  createdAt: number;
  host: OnlinePlayer;
  guest?: OnlinePlayer;
  wagerEnabled: boolean;
  wagerSettled?: boolean;
  status: 'waiting' | 'ready' | 'playing' | 'finished';
  gameState?: OnlineGameState;
  chatMessages: OnlineChatMessage[];
}

// In-memory room storage
const rooms = new Map<string, OnlineRoom>();

function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Ensure uniqueness
  if (rooms.has(code)) {
    return generateRoomId();
  }
  return code;
}

function shuffleDeck(deck: CardData[]): CardData[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function buildInitialPlayerState(
  deck: CardData[],
  id: 'player' | 'cpu',
  name: string,
  initialGoldId: string = 'oro_inicial'
): PlayerState {
  const shuffled = shuffleDeck(deck.length > 0 ? deck : CANONICAL_CARDS.slice(0, 50));
  const hand = shuffled.slice(0, 8);
  const castle = shuffled.slice(8);
  const goldItem = getInitialGoldById(initialGoldId);
  const initialOro: CardData = {
    id: `oro-init-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    number: 236,
    totalInSet: 236,
    edition: 'ESPADA SAGRADA',
    name: goldItem.name.toUpperCase(),
    type: 'Oro',
    race: 'Sin Raza',
    strength: 0,
    cost: 0,
    flavorText: goldItem.description,
    ability: '',
    illustrator: 'SALO S.A.',
    rarity: 'Vasallo',
    foil: 'none',
    imageUrl: goldItem.imageUrl,
  };
  return {
    id,
    name,
    castillo: castle,
    mano: hand,
    oroCards: [initialOro],
    oroPagado: [],
    reservaOro: 1,
    lineaDefensa: [],
    lineaAtaque: [],
    lineaApoyo: [],
    cementerio: [],
    destierro: [],
    oroJugadoEsteTurno: false,
    efectosPermanentes: [],
  };
}

function findCardByNumber(cardNumber?: number): CardData | null {
  if (!cardNumber) return null;
  return CANONICAL_CARDS.find((c) => c.number === cardNumber) || null;
}

function getSanitizedRoomSummary(room: OnlineRoom) {
  return {
    id: room.id,
    name: room.name,
    createdAt: room.createdAt,
    wagerEnabled: room.wagerEnabled,
    host: {
      name: room.host.name,
      deckName: room.host.deckName,
      ready: room.host.ready,
      connected: room.host.connected,
      authenticated: Boolean(room.host.userId),
      wagerCard: findCardByNumber(room.host.wagerCardNumber),
    },
    guest: room.guest
      ? {
          name: room.guest.name,
          deckName: room.guest.deckName,
          ready: room.guest.ready,
          connected: room.guest.connected,
          authenticated: Boolean(room.guest.userId),
          wagerCard: findCardByNumber(room.guest.wagerCardNumber),
        }
      : null,
    status: room.status,
  };
}

function sendJson(ws: WebSocket | undefined, data: any) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(data));
    } catch (e) {
      console.warn('Error sending WebSocket message:', e);
    }
  }
}

function broadcastToRoom(room: OnlineRoom, data: any, excludeWs?: WebSocket) {
  if (room.host.ws && room.host.ws !== excludeWs) {
    sendJson(room.host.ws, data);
  }
  if (room.guest?.ws && room.guest.ws !== excludeWs) {
    sendJson(room.guest.ws, data);
  }
}

function broadcastRoomUpdate(room: OnlineRoom) {
  broadcastToRoom(room, {
    type: 'ROOM_UPDATE',
    room: getSanitizedRoomSummary(room),
    chatMessages: room.chatMessages.slice(-50),
  });
}

function broadcastGameState(room: OnlineRoom, sound?: string, logMessage?: string) {
  if (!room.gameState) return;
  broadcastToRoom(room, {
    type: 'GAME_STATE_UPDATE',
    gameState: room.gameState,
    sound,
    logMessage,
  });
}

export function setupMultiplayer(server: http.Server, app: Express) {
  const wss = new WebSocketServer({ noServer: true });

  // Handle WebSocket upgrade manually to avoid interfering with Vite HMR
  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws' || url.pathname === '/api/ws' || url.pathname === '/multiplayer-ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch (e) {
      console.warn('Upgrade error:', e);
    }
  });

  // REST endpoints for rooms
  app.get('/api/rooms', (req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.status === 'waiting' || r.status === 'ready')
      .map(getSanitizedRoomSummary);
    res.json({ success: true, rooms: list });
  });

  // WebSocket Connection Handling
  wss.on('connection', (ws: WebSocket) => {
    let currentRoomId: string | null = null;
    let currentPlayerId: string | null = null;
    let currentRole: 'host' | 'guest' | null = null;

    ws.on('message', (raw: string) => {
      try {
        const msg = JSON.parse(raw.toString());
        handleClientMessage(msg);
      } catch (err: any) {
        sendJson(ws, { type: 'ERROR', message: 'Mensaje inválido' });
      }
    });

    ws.on('close', () => {
      if (currentRoomId && currentPlayerId) {
        const room = rooms.get(currentRoomId);
        if (room) {
          if (room.host.id === currentPlayerId) {
            room.host.connected = false;
            room.host.ws = undefined;
          } else if (room.guest?.id === currentPlayerId) {
            room.guest.connected = false;
            room.guest.ws = undefined;
          }

          // If game hasn't started and host leaves, remove room
          if (room.status === 'waiting' && !room.host.connected && !room.guest?.connected) {
            rooms.delete(currentRoomId);
          } else {
            broadcastToRoom(room, {
              type: 'OPPONENT_DISCONNECTED',
              message: `Un jugador se ha desconectado. Esperando reconexión...`,
            });
            broadcastRoomUpdate(room);
          }
        }
      }
    });

    function handleClientMessage(msg: any) {
      switch (msg.type) {
        case 'LIST_ROOMS': {
          const list = Array.from(rooms.values())
            .filter((r) => r.status === 'waiting' || r.status === 'ready')
            .map(getSanitizedRoomSummary);
          sendJson(ws, { type: 'ROOM_LIST', rooms: list });
          break;
        }

        case 'CREATE_ROOM': {
          const authUser = verifySessionToken(msg.authToken);
          const submittedCards: CardData[] =
            Array.isArray(msg.deckCards) && msg.deckCards.length > 0
              ? msg.deckCards
              : CANONICAL_CARDS.slice(0, 50);

          if (authUser) {
            const check = validateDeckAgainstCollection(submittedCards, authUser.collection, false);
            if (!check.valid) {
              sendJson(ws, { type: 'ERROR', message: check.reason || 'Tu mazo contiene cartas fuera de tu colección.' });
              return;
            }
          }

          const roomId = generateRoomId();
          const playerId = `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
          currentRoomId = roomId;
          currentPlayerId = playerId;
          currentRole = 'host';

          const hostPlayer: OnlinePlayer = {
            id: playerId,
            userId: authUser?.id,
            name: authUser ? authUser.username : (msg.playerName || 'Guerrero'),
            deckName: msg.deckName || 'Mazo Principal',
            deckCards: submittedCards,
            ready: false,
            connected: true,
            playmatId: authUser?.equippedPlaymatId || 'classic',
            cardBackId: authUser?.equippedCardBackId || 'classic',
            initialGoldId: authUser?.equippedInitialGoldId || 'oro_inicial',
            ws,
          };

          const room: OnlineRoom = {
            id: roomId,
            name: msg.roomName || `Sala de ${hostPlayer.name}`,
            createdAt: Date.now(),
            host: hostPlayer,
            wagerEnabled: Boolean(msg.wagerEnabled),
            wagerSettled: false,
            status: 'waiting',
            chatMessages: [
              {
                id: `sys_${Date.now()}`,
                senderRole: 'system',
                senderName: 'Sistema',
                message: `Sala ${roomId} creada por ${hostPlayer.name}. ¡Invita a un oponente con el código de sala!`,
                timestamp: Date.now(),
              },
            ],
          };

          rooms.set(roomId, room);

          sendJson(ws, {
            type: 'ROOM_JOINED',
            roomId,
            role: 'host',
            playerId,
            room: getSanitizedRoomSummary(room),
            chatMessages: room.chatMessages,
          });
          break;
        }

        case 'JOIN_ROOM': {
          const targetRoomId = (msg.roomId || '').toUpperCase().trim();
          const room = rooms.get(targetRoomId);

          if (!room) {
            sendJson(ws, { type: 'ERROR', message: `La sala "${targetRoomId}" no existe o fue cerrada.` });
            return;
          }

          // Check if reconnecting as host
          if (msg.playerId && room.host.id === msg.playerId) {
            room.host.ws = ws;
            room.host.connected = true;
            currentRoomId = targetRoomId;
            currentPlayerId = msg.playerId;
            currentRole = 'host';
            sendJson(ws, {
              type: 'ROOM_JOINED',
              roomId: targetRoomId,
              role: 'host',
              playerId: msg.playerId,
              room: getSanitizedRoomSummary(room),
              chatMessages: room.chatMessages,
              gameState: room.gameState,
            });
            broadcastRoomUpdate(room);
            return;
          }

          // Check if reconnecting as guest
          if (msg.playerId && room.guest && room.guest.id === msg.playerId) {
            room.guest.ws = ws;
            room.guest.connected = true;
            currentRoomId = targetRoomId;
            currentPlayerId = msg.playerId;
            currentRole = 'guest';
            sendJson(ws, {
              type: 'ROOM_JOINED',
              roomId: targetRoomId,
              role: 'guest',
              playerId: msg.playerId,
              room: getSanitizedRoomSummary(room),
              chatMessages: room.chatMessages,
              gameState: room.gameState,
            });
            broadcastRoomUpdate(room);
            return;
          }

          if (room.guest && room.guest.connected) {
            sendJson(ws, { type: 'ERROR', message: `La sala "${targetRoomId}" ya está llena (2 jugadores).` });
            return;
          }

          const authUser = verifySessionToken(msg.authToken);
          const submittedCards: CardData[] =
            Array.isArray(msg.deckCards) && msg.deckCards.length > 0
              ? msg.deckCards
              : CANONICAL_CARDS.slice(0, 50);

          if (authUser) {
            const check = validateDeckAgainstCollection(submittedCards, authUser.collection, false);
            if (!check.valid) {
              sendJson(ws, { type: 'ERROR', message: check.reason || 'Tu mazo contiene cartas fuera de tu colección.' });
              return;
            }
          }

          // New guest joining
          const guestPlayerId = `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
          currentRoomId = targetRoomId;
          currentPlayerId = guestPlayerId;
          currentRole = 'guest';

          const guestPlayer: OnlinePlayer = {
            id: guestPlayerId,
            userId: authUser?.id,
            name: authUser ? authUser.username : (msg.playerName || 'Rival Legendario'),
            deckName: msg.deckName || 'Mazo Retador',
            deckCards: submittedCards,
            ready: false,
            connected: true,
            playmatId: authUser?.equippedPlaymatId || 'classic',
            cardBackId: authUser?.equippedCardBackId || 'classic',
            initialGoldId: authUser?.equippedInitialGoldId || 'oro_inicial',
            ws,
          };

          room.guest = guestPlayer;
          room.status = 'ready';

          room.chatMessages.push({
            id: `sys_${Date.now()}`,
            senderRole: 'system',
            senderName: 'Sistema',
            message: `¡${guestPlayer.name} se ha unido a la sala con el mazo "${guestPlayer.deckName}"!`,
            timestamp: Date.now(),
          });

          sendJson(ws, {
            type: 'ROOM_JOINED',
            roomId: targetRoomId,
            role: 'guest',
            playerId: guestPlayerId,
            room: getSanitizedRoomSummary(room),
            chatMessages: room.chatMessages,
          });

          broadcastRoomUpdate(room);
          break;
        }

        case 'LEAVE_ROOM': {
          if (!currentRoomId) return;
          const room = rooms.get(currentRoomId);
          if (room) {
            if (currentRole === 'host') {
              room.chatMessages.push({
                id: `sys_${Date.now()}`,
                senderRole: 'system',
                senderName: 'Sistema',
                message: 'El anfitrión ha abandonado la sala.',
                timestamp: Date.now(),
              });
              broadcastRoomUpdate(room);
              rooms.delete(currentRoomId);
            } else if (currentRole === 'guest') {
              room.guest = undefined;
              room.host.ready = false;
              room.status = 'waiting';
              room.chatMessages.push({
                id: `sys_${Date.now()}`,
                senderRole: 'system',
                senderName: 'Sistema',
                message: 'El oponente ha salido de la sala.',
                timestamp: Date.now(),
              });
              broadcastRoomUpdate(room);
            }
          }
          currentRoomId = null;
          currentPlayerId = null;
          currentRole = null;
          sendJson(ws, { type: 'ROOM_LEFT' });
          break;
        }

        case 'TOGGLE_WAGER': {
          if (!currentRoomId || !currentRole) return;
          const room = rooms.get(currentRoomId);
          if (!room || room.status === 'playing') return;

          const enabled = Boolean(msg.enabled);
          if (enabled && !room.host.userId) {
            sendJson(ws, { type: 'ERROR', message: 'La apuesta de cartas requiere que ambos jugadores tengan sesión activa.' });
            return;
          }
          if (enabled && room.guest && !room.guest.userId) {
            sendJson(ws, { type: 'ERROR', message: 'Tu oponente debe iniciar sesión para activar apuestas de cartas.' });
            return;
          }

          room.wagerEnabled = enabled;
          room.host.ready = false;
          if (room.guest) room.guest.ready = false;
          if (!enabled) {
            room.host.wagerCardNumber = undefined;
            if (room.guest) room.guest.wagerCardNumber = undefined;
          }

          const actorName = currentRole === 'host' ? room.host.name : room.guest?.name || 'Rival';
          room.chatMessages.push({
            id: `sys_${Date.now()}`,
            senderRole: 'system',
            senderName: 'Sistema',
            message: enabled
              ? `🎲 ${actorName} activó el Modo Apuesta de Carta: ambos jugadores deben elegir 1 carta de su colección. El ganador se lleva ambas.`
              : `🎲 ${actorName} desactivó el Modo Apuesta de Carta.`,
            timestamp: Date.now(),
          });

          broadcastRoomUpdate(room);
          break;
        }

        case 'SET_WAGER_CARD': {
          if (!currentRoomId || !currentRole) return;
          const room = rooms.get(currentRoomId);
          if (!room || room.status === 'playing') return;

          const actorPlayer = currentRole === 'host' ? room.host : room.guest;
          if (!actorPlayer) return;

          const authUser = verifySessionToken(msg.authToken) || (actorPlayer.userId ? getUserById(actorPlayer.userId) : null);
          if (!authUser) {
            sendJson(ws, { type: 'ERROR', message: 'Debes iniciar sesión para apostar una carta.' });
            return;
          }
          actorPlayer.userId = authUser.id;

          const cardNumber = Number(msg.cardNumber);
          const owned = authUser.collection[cardNumber] || 0;
          const cardObj = findCardByNumber(cardNumber);
          if (!cardObj || owned < 1) {
            sendJson(ws, { type: 'ERROR', message: 'Solo puedes apostar cartas que poseas en tu colección.' });
            return;
          }

          actorPlayer.wagerCardNumber = cardNumber;
          room.wagerEnabled = true;
          // Reset ready state on both sides whenever wager changes to guarantee fair confirmation
          room.host.ready = false;
          if (room.guest) room.guest.ready = false;

          room.chatMessages.push({
            id: `sys_${Date.now()}`,
            senderRole: 'system',
            senderName: 'Sistema',
            message: `🃏 ${actorPlayer.name} puso en apuesta: "${cardObj.name}" (${cardObj.rarity}).`,
            timestamp: Date.now(),
          });

          broadcastRoomUpdate(room);
          break;
        }

        case 'SET_READY': {
          if (!currentRoomId || !currentPlayerId) return;
          const room = rooms.get(currentRoomId);
          if (!room) return;

          const actorPlayer = currentRole === 'host' ? room.host : room.guest;
          if (!actorPlayer) return;

          const isReady = Boolean(msg.ready);
          const nextDeckCards = Array.isArray(msg.deckCards) ? msg.deckCards : actorPlayer.deckCards;

          if (msg.authToken && !actorPlayer.userId) {
            const verified = verifySessionToken(msg.authToken);
            if (verified) actorPlayer.userId = verified.id;
          }

          const latestUser = actorPlayer.userId ? getUserById(actorPlayer.userId) : null;
          if (latestUser) {
            const check = validateDeckAgainstCollection(nextDeckCards, latestUser.collection, false);
            if (!check.valid) {
              sendJson(ws, { type: 'ERROR', message: check.reason || 'Tu mazo no es válido con tu colección actual.' });
              return;
            }
          }

          if (isReady && room.wagerEnabled) {
            if (!latestUser) {
              sendJson(ws, { type: 'ERROR', message: 'Debes tener sesión iniciada para combatir con apuesta.' });
              return;
            }
            if (!actorPlayer.wagerCardNumber || (latestUser.collection[actorPlayer.wagerCardNumber] || 0) < 1) {
              sendJson(ws, { type: 'ERROR', message: 'Debes seleccionar una carta válida de tu colección para apostar antes de marcar Listo.' });
              return;
            }
          }

          actorPlayer.ready = isReady;
          if (msg.deckName) actorPlayer.deckName = msg.deckName;
          if (Array.isArray(msg.deckCards)) actorPlayer.deckCards = msg.deckCards;
          if (latestUser) {
            actorPlayer.playmatId = latestUser.equippedPlaymatId || 'classic';
            actorPlayer.cardBackId = latestUser.equippedCardBackId || 'classic';
            actorPlayer.initialGoldId = latestUser.equippedInitialGoldId || 'oro_inicial';
          }

          broadcastRoomUpdate(room);

          // If both are ready, automatically start duel
          if (room.host.ready && room.guest?.ready && room.status !== 'playing') {
            if (room.wagerEnabled) {
              const hostUser = room.host.userId ? getUserById(room.host.userId) : null;
              const guestUser = room.guest.userId ? getUserById(room.guest.userId) : null;
              const hostValid = hostUser && room.host.wagerCardNumber && (hostUser.collection[room.host.wagerCardNumber] || 0) >= 1;
              const guestValid = guestUser && room.guest.wagerCardNumber && (guestUser.collection[room.guest.wagerCardNumber] || 0) >= 1;
              if (!hostValid || !guestValid) {
                room.host.ready = false;
                room.guest.ready = false;
                broadcastRoomUpdate(room);
                broadcastToRoom(room, { type: 'ERROR', message: 'La apuesta no pudo verificarse en las colecciones. Seleccionen sus cartas nuevamente.' });
                return;
              }
            }
            startOnlineDuel(room);
          }
          break;
        }

        case 'SEND_CHAT': {
          if (!currentRoomId || !currentRole) return;
          const room = rooms.get(currentRoomId);
          if (!room) return;

          const senderName = currentRole === 'host' ? room.host.name : room.guest?.name || 'Rival';
          const newChat: OnlineChatMessage = {
            id: `chat_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            senderRole: currentRole,
            senderName,
            message: String(msg.message || '').slice(0, 200),
            timestamp: Date.now(),
          };

          room.chatMessages.push(newChat);
          if (room.chatMessages.length > 60) room.chatMessages.shift();

          broadcastToRoom(room, {
            type: 'CHAT_MESSAGE',
            chat: newChat,
          });
          break;
        }

        case 'GAME_ACTION': {
          if (!currentRoomId || !currentRole) return;
          const room = rooms.get(currentRoomId);
          if (!room || !room.gameState) return;

          handleGameAction(room, currentRole, msg.action, msg.payload);
          break;
        }
      }
    }
  });

  function startOnlineDuel(room: OnlineRoom) {
    if (!room.guest) return;

    const hostState = buildInitialPlayerState(
      room.host.deckCards,
      'player',
      room.host.name,
      room.host.initialGoldId || 'oro_inicial'
    );
    const guestState = buildInitialPlayerState(
      room.guest.deckCards,
      'cpu',
      room.guest.name,
      room.guest.initialGoldId || 'oro_inicial'
    );
    const hostWager = room.wagerEnabled ? findCardByNumber(room.host.wagerCardNumber) : null;
    const guestWager = room.wagerEnabled ? findCardByNumber(room.guest.wagerCardNumber) : null;

    room.wagerSettled = false;
    room.status = 'playing';
    room.gameState = {
      turn: 1,
      activeRole: 'host', // Host goes first on Turn 1
      phase: 'AGRUPACION',
      hostState: recalculateContinuousAuras(hostState, guestState),
      guestState: recalculateContinuousAuras(guestState, hostState),
      hostDeckName: room.host.deckName,
      guestDeckName: room.guest.deckName,
      hostPlaymatId: room.host.playmatId || 'classic',
      hostCardBackId: room.host.cardBackId || 'classic',
      guestPlaymatId: room.guest.playmatId || 'classic',
      guestCardBackId: room.guest.cardBackId || 'classic',
      selectedAttackerIds: [],
      blockAssignments: {},
      talismansPriority: 'guest', // Defender has priority in Talisman War
      talismansConsecutivePasses: 0,
      abilitiesUsedThisTurn: {},
      logs: [
        `⚔️ ¡Comienza el Duelo Mitológico Online entre "${room.host.name}" (${room.host.deckName}) y "${room.guest.name}" (${room.guest.deckName})!`,
        ...(room.wagerEnabled && hostWager && guestWager
          ? [`🎲 Apuesta Activa: "${hostWager.name}" vs "${guestWager.name}". ¡El ganador se lleva ambas cartas!`]
          : []),
        `🎲 Turno 1: ${room.host.name} toma la iniciativa en Fase de Agrupación.`,
      ],
      winner: null,
      wagerInfo: room.wagerEnabled
        ? {
            enabled: true,
            hostCard: hostWager,
            guestCard: guestWager,
          }
        : undefined,
    };

    broadcastToRoom(room, {
      type: 'GAME_STARTED',
      gameState: room.gameState,
      sound: 'victory',
    });
  }

  function finalizeOnlineDuel(room: OnlineRoom, winnerRole: 'host' | 'guest') {
    const game = room.gameState;
    if (!game || room.wagerSettled) return;

    room.wagerSettled = true;
    game.winner = winnerRole;
    room.status = 'finished';

    const winnerPlayer = winnerRole === 'host' ? room.host : room.guest;
    const loserPlayer = winnerRole === 'host' ? room.guest : room.host;

    const settlement = settleOnlineDuelResult({
      winnerUserId: winnerPlayer?.userId,
      loserUserId: loserPlayer?.userId,
      wagerEnabled: room.wagerEnabled,
      winnerWagerCardNumber: winnerPlayer?.wagerCardNumber,
      loserWagerCardNumber: loserPlayer?.wagerCardNumber,
    });

    game.rewardSummary = {
      winnerRole,
      winnerPointsEarned: settlement.winnerPointsEarned,
      loserPointsEarned: settlement.loserPointsEarned,
      wagerTransferredCard: settlement.wagerTransferredCard,
      winnerKeptCard: settlement.winnerKeptCard,
    };

    if (settlement.wagerTransferredCard && winnerPlayer) {
      game.logs.push(
        `🃏 ¡Apuesta Resuelta! ${winnerPlayer.name} gana la carta "${settlement.wagerTransferredCard.name}" y conserva su "${settlement.winnerKeptCard?.name || 'carta'}".`
      );
    }

    if (settlement.winnerProfile && winnerPlayer?.ws) {
      sendJson(winnerPlayer.ws, {
        type: 'PROFILE_UPDATED',
        user: settlement.winnerProfile,
      });
    }
    if (settlement.loserProfile && loserPlayer?.ws) {
      sendJson(loserPlayer.ws, {
        type: 'PROFILE_UPDATED',
        user: settlement.loserProfile,
      });
    }
  }

  function checkCastleEmptyVictory(room: OnlineRoom, game: OnlineGameState): boolean {
    if (game.winner) return true;
    if (game.guestState.castillo.length === 0) {
      game.logs.push(`👑 ¡El Mazo Castillo de ${room.guest?.name || 'Rival'} ha quedado vacío! ¡${room.host.name} gana el Duelo!`);
      updateAuras(game);
      finalizeOnlineDuel(room, 'host');
      broadcastGameState(room, 'victory');
      return true;
    }
    if (game.hostState.castillo.length === 0) {
      game.logs.push(`👑 ¡El Mazo Castillo de ${room.host.name} ha quedado vacío! ¡${room.guest?.name || 'Rival'} gana el Duelo!`);
      updateAuras(game);
      finalizeOnlineDuel(room, 'guest');
      broadcastGameState(room, 'victory');
      return true;
    }
    return false;
  }

  function openNextTalismanWarConsult(room: OnlineRoom, game: OnlineGameState): boolean {
    const queue = game.talismanWarConsultQueue || [];
    while (queue.length > 0) {
      const next = queue.shift()!;
      const ownerState = next.role === 'host' ? game.hostState : game.guestState;
      const oppState = next.role === 'host' ? game.guestState : game.hostState;
      const allOwnerAllies = [...ownerState.lineaDefensa, ...(ownerState.lineaAtaque || [])];

      if (next.kind === 'gawein') {
        if (game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(ownerState, oppState)) {
          continue;
        }
        const gawein = allOwnerAllies.find((a) => a.instanceId === next.allyInstanceId);
        if (!gawein || gawein.abilityNegatedThisTurn) continue;

        game.talismanWarConsultQueue = queue;
        game.pendingChoice = {
          targetRole: next.role,
          activationInstanceId: gawein.instanceId,
          choiceInfo: {
            title: '⚔️ SIR GAWEIN — GUERRA DE TALISMANES',
            cardName: gawein.card.name,
            description:
              'Sir Gawein está en juego. ¿Deseas desterrarlo en esta Guerra de Talismanes para que no se puedan jugar más Talismanes durante este turno?',
            options: [
              {
                id: `online_gawein_banish_confirm_${gawein.instanceId}`,
                label: '🔥 Desterrar a Sir Gawein',
                description: 'Envía a Sir Gawein al Destierro. Ningún jugador podrá jugar Talismanes el resto del turno.',
                icon: '🔥',
              },
              {
                id: `online_gawein_banish_decline_${gawein.instanceId}`,
                label: '🛡️ Mantener en juego',
                description: 'No desterrar a Sir Gawein por ahora y continuar la Guerra de Talismanes.',
                icon: '🛡️',
              },
            ],
            invokingCard: gawein.card,
          },
        };
        broadcastGameState(room, 'flick');
        return true;
      }

      if (next.kind === 'cornelius') {
        const cornelius = allOwnerAllies.find((a) => a.instanceId === next.allyInstanceId);
        if (!cornelius || cornelius.abilityNegatedThisTurn) continue;
        const eligibleTargets = getCorneliusEligibleTargets(cornelius, oppState);
        const targetText =
          eligibleTargets.length > 0
            ? `Hay ${eligibleTargets.length} aliado(s) enemigo(s) con fuerza <= ${cornelius.currentStrength} F.`
            : `Actualmente no hay aliados enemigos con fuerza <= ${cornelius.currentStrength} F.`;

        game.talismanWarConsultQueue = queue;
        game.pendingChoice = {
          targetRole: next.role,
          activationInstanceId: cornelius.instanceId,
          choiceInfo: {
            title: '⚔️ CORNELIUS DE YORK — GUERRA DE TALISMANES',
            cardName: cornelius.card.name,
            description: `Cornelius de York (${cornelius.currentStrength} F) está en juego. ¿Deseas desterrarlo para destruir un aliado enemigo de igual o menor fuerza? ${targetText}`,
            options: [
              {
                id: `online_cornelius_banish_confirm_${cornelius.instanceId}`,
                label: `🔥 Desterrar a Cornelius de York (${cornelius.currentStrength} F)`,
                description:
                  eligibleTargets.length > 0
                    ? 'Destierra a Cornelius de York y elige un aliado enemigo de igual o menor fuerza para destruirlo.'
                    : 'Destierra a Cornelius de York (sin objetivos enemigos válidos).',
                icon: '🔥',
              },
              {
                id: `online_cornelius_banish_decline_${cornelius.instanceId}`,
                label: '🛡️ Mantener en juego',
                description: 'No desterrar a Cornelius de York por ahora.',
                icon: '🛡️',
              },
            ],
            invokingCard: cornelius.card,
          },
        };
        broadcastGameState(room, 'flick');
        return true;
      }
    }

    game.talismanWarConsultQueue = undefined;
    return false;
  }

  function enqueueOnlineDestroySaves(
    game: OnlineGameState,
    items: Array<{
      card: CardData;
      ownerRole: 'host' | 'guest';
      kind: 'ally' | 'support' | 'attachedWeapon' | 'oro';
      deferredBaldwin?: boolean;
      afterAction: 'advance_final' | 'broadcast' | 'continue_juicio' | 'continue_consult' | 'check_combat_end';
    }>
  ) {
    if (items.length === 0) return;
    game.pendingDestroySaves = [...(game.pendingDestroySaves || []), ...items];
  }

  function finishPendingPostDestroyAction(
    room: OnlineRoom,
    game: OnlineGameState,
    afterAction: 'advance_final' | 'broadcast' | 'continue_juicio' | 'continue_consult' | 'check_combat_end'
  ) {
    updateAuras(game);
    if (checkCastleEmptyVictory(room, game)) return;

    if (afterAction === 'continue_juicio') {
      if (openNextJuicioStep(room, game)) return;
      afterAction = 'check_combat_end';
    } else if (afterAction === 'continue_consult') {
      if (openNextTalismanWarConsult(room, game)) return;
      afterAction = 'check_combat_end';
    }

    if (
      isCirculoEternoInPlay(game.hostState, game.guestState) &&
      openNextCirculoStep(
        room,
        game,
        afterAction === 'advance_final' || afterAction === 'check_combat_end' ? afterAction : 'broadcast'
      )
    ) {
      return;
    }

    if (afterAction === 'check_combat_end') {
      if (game.pendingCombatAfterSaves) {
        const { atkRole, defRole, totalDirectDamage } = game.pendingCombatAfterSaves;
        game.pendingCombatAfterSaves = undefined;
        const atkState = atkRole === 'host' ? game.hostState : game.guestState;
        const defState = defRole === 'host' ? game.hostState : game.guestState;
        const defName = defRole === 'host' ? room.host.name : room.guest?.name || 'Defensor';

        atkState.lineaDefensa = [...atkState.lineaDefensa, ...(atkState.lineaAtaque || [])];
        atkState.lineaAtaque = [];

        const canRespondAtaqueAliento =
          totalDirectDamage > 0 &&
          defState.castillo.length > 0 &&
          !game.talismansBlockedThisTurn &&
          !areTalismansBlockedThisTurn(defState, atkState) &&
          defState.mano.some(
            (c) => isAtaqueDeAlientoCard(c) && getEligibleGoldCards(defState.oroCards, c).length >= c.cost
          );

        if (canRespondAtaqueAliento) {
          game.lastCombatDamage = {
            damagedRole: defRole,
            amount: totalDirectDamage,
          };
          game.logs.push(
            `🔥 ${defName} recibió ${totalDirectDamage} de daño al Mazo Castillo y puede jugar "Ataque de Aliento" en respuesta.`
          );
          updateAuras(game);
          broadcastGameState(room, 'damage');
          return;
        }

        advanceToFinalPhase(room, game, atkRole);
        return;
      }

      const activeAttackerStateAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
      if (
        (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
        (activeAttackerStateAfter.lineaAtaque || []).length === 0
      ) {
        game.talismanWarConsultQueue = undefined;
        game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
        advanceToFinalPhase(room, game, game.activeRole);
        return;
      }
      broadcastGameState(room, 'damage');
      return;
    }

    if (afterAction === 'advance_final') {
      advanceToFinalPhase(room, game, game.activeRole);
      return;
    }

    broadcastGameState(room, 'damage');
  }

  function openNextDestroySaveOrBaldwin(room: OnlineRoom, game: OnlineGameState): boolean {
    if (game.pendingChoice || game.pendingTop4Reorder) return true;
    const queue = game.pendingDestroySaves;
    while (queue && queue.length > 0) {
      const head = queue[0];
      const ownerState = head.ownerRole === 'host' ? game.hostState : game.guestState;
      const oppState = head.ownerRole === 'host' ? game.guestState : game.hostState;
      const ownerName = head.ownerRole === 'host' ? room.host.name : (room.guest?.name || 'Rival');
      const canSave = canPlaySantoGrialResponse(ownerState, oppState, game.talismansBlockedThisTurn);

      if (canSave) {
        game.pendingChoice = {
          targetRole: head.ownerRole,
          choiceInfo: {
            title: '🏆 RESPUESTA A DESTRUCCIÓN — SANTO GRIAL',
            cardName: canSave.name,
            description: `Tu carta "${head.card.name}" fue destruida. ¿Deseas jugar "Santo Grial" (${canSave.cost || 1} Oro) para evitar que vaya al Cementerio y enviarla a la mano de su dueño?`,
            options: [
              {
                id: 'online_santo_grial_save',
                label: `🏆 Jugar Santo Grial (${canSave.cost || 1} Oro)`,
                description: `Evita el Cementerio y devuelve "${head.card.name}" a la mano de su dueño.`,
                icon: '🏆',
              },
              {
                id: 'online_santo_grial_skip',
                label: '⏭️ No jugar Santo Grial',
                description: `Permite que "${head.card.name}" permanezca destruida en el Cementerio.`,
                icon: '⏭️',
              },
            ],
            invokingCard: canSave,
          },
        };
        broadcastGameState(room, 'flick');
        return true;
      }

      queue.shift();
      if (head.deferredBaldwin && ownerState.castillo.length > 0) {
        const topCount = Math.min(3, ownerState.castillo.length);
        game.pendingTop4Reorder = {
          targetRole: head.ownerRole,
          cards: ownerState.castillo.slice(0, topCount),
          allyInstanceId: '',
          allyName: head.card.name,
          sourceKind: 'baldwin',
          afterAction: head.afterAction,
        };
        game.logs.push(
          `📜 Sir Baldwin es destruido: ${ownerName} puede ver las ${topCount} carta(s) superiores de su Mazo Castillo y ordenarlas.`
        );
        broadcastGameState(room, 'flick');
        return true;
      }
    }

    game.pendingDestroySaves = undefined;
    if (game.pendingAfterSavesReorder) {
      const req = game.pendingAfterSavesReorder;
      game.pendingAfterSavesReorder = undefined;
      const targetState = req.targetRole === 'host' ? game.hostState : game.guestState;
      if (targetState.castillo.length > 0) {
        game.pendingTop4Reorder = {
          targetRole: req.targetRole,
          cards: targetState.castillo.slice(0, Math.min(3, targetState.castillo.length)),
          allyInstanceId: '',
          allyName: req.allyName,
          sourceKind: 'baldwin',
          afterAction: req.afterAction,
        };
        broadcastGameState(room, 'flick');
        return true;
      }
    }
    return false;
  }

  function openNextJuicioStep(room: OnlineRoom, game: OnlineGameState): boolean {
    const queue = game.pendingJuicioQueue;
    while (queue && queue.length > 0) {
      const head = queue[0];
      const ownerRole = head.role;
      const rivalRole: 'host' | 'guest' = ownerRole === 'host' ? 'guest' : 'host';
      const ownerState = ownerRole === 'host' ? game.hostState : game.guestState;
      const oppState = ownerRole === 'host' ? game.guestState : game.hostState;
      const ownerName = ownerRole === 'host' ? room.host.name : (room.guest?.name || 'Rival');

      if (head.remaining <= 0) {
        queue.shift();
        continue;
      }

      const targets = getJuicioDeDiosTargets(ownerState, ownerRole);
      if (targets.length === 0) {
        game.logs.push(`⚖️ El Juicio de Dios (${ownerName}): No tiene cartas no-Oro en juego para destruir.`);
        queue.shift();
        continue;
      }

      if (targets.length <= head.remaining) {
        let curOwner = ownerState;
        let curOpp = oppState;
        const destroyedNames: string[] = [];
        for (const t of targets) {
          const res = destroyJuicioDeDiosTarget(t.id, curOwner, curOpp, ownerRole, {
            suppressBaldwin: true,
            talismansBlocked: game.talismansBlockedThisTurn,
          });
          curOwner = res.updatedOwner;
          curOpp = res.updatedRival;
          if (res.destroyedCard) destroyedNames.push(`"${res.destroyedCard.name}"`);
          if (res.logMessages.length > 0) game.logs.push(...res.logMessages);
          if (res.saveCandidate) {
            enqueueOnlineDestroySaves(game, [
              {
                card: res.saveCandidate.card,
                ownerRole,
                kind: res.saveCandidate.kind,
                deferredBaldwin: res.saveCandidate.kind === 'ally' && isSirBaldwinCard(res.saveCandidate.card),
                afterAction: 'continue_juicio',
              },
            ]);
          }
        }
        if (ownerRole === 'host') {
          game.hostState = curOwner;
          game.guestState = curOpp;
        } else {
          game.guestState = curOwner;
          game.hostState = curOpp;
        }
        game.logs.push(
          `⚖️ El Juicio de Dios (${ownerName}): Destruye su(s) única(s) carta(s) no-Oro (${destroyedNames.join(' y ')}).`
        );
        queue.shift();
        if (openNextDestroySaveOrBaldwin(room, game)) {
          return true;
        }
        continue;
      }

      game.pendingChoice = {
        targetRole: ownerRole,
        choiceInfo: {
          title: `⚖️ EL JUICIO DE DIOS — DESTRUIR CARTA (${head.remaining} RESTANTE${head.remaining > 1 ? 'S' : ''})`,
          cardName: head.invokingCard.name,
          description:
            'Debes destruir 2 cartas no-Oro en juego de tu posesión a tu elección (no afecta a los Oros):',
          options: targets.map((t) => ({
            id: `online_juicio_pick::${t.id}`,
            label: `${t.card.name} (${t.zoneLabel})`,
            description: t.description,
            icon: t.kind === 'ally' ? '⚔️' : t.kind === 'attachedWeapon' ? '🗡️' : '🗿',
          })),
          invokingCard: head.invokingCard,
        },
      };
      broadcastGameState(room, 'damage');
      return true;
    }

    game.pendingJuicioQueue = undefined;
    return false;
  }

  function openNextBossusStep(room: OnlineRoom, game: OnlineGameState): boolean {
    const queue = game.pendingBossusQueue;
    while (queue && queue.length > 0) {
      const head = queue[0];
      if (head.remaining <= 0) {
        queue.shift();
        continue;
      }
      const victimState = head.targetRole === 'host' ? game.hostState : game.guestState;
      const victimName = head.targetRole === 'host' ? room.host.name : room.guest?.name || 'Rival';

      if (victimState.cementerio.length === 0) {
        game.logs.push(
          `🗿 Tótem de Bossus (${head.controllerName}): ${victimName} no tiene cartas en su Cementerio para desterrar.`
        );
        queue.shift();
        continue;
      }

      if (victimState.cementerio.length <= 1) {
        const res = banishCementerioCardForBossus(victimState, 0, victimState.cementerio[0].id);
        if (head.targetRole === 'host') {
          game.hostState = res.updatedState;
        } else {
          game.guestState = res.updatedState;
        }
        if (res.banishedCard) {
          game.logs.push(
            `🗿 Tótem de Bossus (${head.controllerName}): ${victimName} destierra su única carta en Cementerio ("${res.banishedCard.name}") a la Zona de Destierro.`
          );
        }
        head.remaining -= 1;
        if (head.remaining <= 0) queue.shift();
        continue;
      }

      game.pendingChoice = {
        targetRole: head.targetRole,
        choiceInfo: buildTotemDeBossusChoice(
          victimState,
          head.remaining,
          head.controllerName,
          'online_bossus_banish'
        ),
      };
      broadcastGameState(room, 'flick');
      return true;
    }

    game.pendingBossusQueue = undefined;
    return false;
  }

  function openNextDragonDeBronceStep(room: OnlineRoom, game: OnlineGameState): boolean {
    const queue = game.pendingDragonDeBronceQueue;
    while (queue && queue.length > 0) {
      const head = queue[0];
      const controllerState = head.controllerRole === 'host' ? game.hostState : game.guestState;
      const defenderState = head.controllerRole === 'host' ? game.guestState : game.hostState;
      const defenderName =
        head.controllerRole === 'host' ? room.guest?.name || 'Rival' : room.host.name;

      const attacker = (controllerState.lineaAtaque || []).find(
        (a) => a.instanceId === head.attackerInstanceId
      );
      if (!attacker || attacker.abilityNegatedThisTurn) {
        queue.shift();
        continue;
      }

      const usedCounts: Record<string, number> = {};
      Object.values(game.forcedBlockAssignments || {}).forEach((blkId) => {
        usedCounts[blkId] = (usedCounts[blkId] || 0) + 1;
      });
      const eligible = getDragonDeBronceEligibleBlockers(attacker, defenderState, usedCounts);
      if (eligible.length === 0) {
        game.logs.push(
          `🐉 Dragón de Bronce: ${defenderName} no tiene Aliados disponibles para bloquear a "${attacker.card.name}".`
        );
        queue.shift();
        continue;
      }

      game.pendingChoice = {
        targetRole: head.controllerRole,
        activationInstanceId: attacker.instanceId,
        choiceInfo: {
          title: '🐉 DRAGÓN DE BRONCE — ELEGIR BLOQUEADOR',
          cardName: attacker.card.name,
          description: `"${attacker.card.name}" (${attacker.currentStrength} F) fue declarado atacante. Elige qué Aliado de ${defenderName} debe bloquearlo:`,
          options: eligible.map((b) => ({
            id: `online_dragon_bronce_pick::${attacker.instanceId}::${b.instanceId}`,
            label: `${b.card.name} (${b.currentStrength} F · ${b.card.race || 'Sin Raza'})`,
            description: `En Línea de Defensa de ${defenderName}. Quedará obligado a bloquear a "${attacker.card.name}".`,
            icon: '🛡️',
          })),
          invokingCard: attacker.card,
        },
      };
      broadcastGameState(room, 'shield');
      return true;
    }

    game.pendingDragonDeBronceQueue = undefined;
    return false;
  }

  function openNextCirculoStep(
    room: OnlineRoom,
    game: OnlineGameState,
    afterAction?: 'broadcast' | 'advance_final' | 'check_combat_end'
  ): boolean {
    if (game.pendingChoice || game.pendingTop4Reorder) return true;
    if (!isCirculoEternoInPlay(game.hostState, game.guestState)) {
      game.pendingCirculoAfterAction = undefined;
      return false;
    }

    const effectiveAfter =
      afterAction ||
      game.pendingCirculoAfterAction ||
      (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES'
        ? 'check_combat_end'
        : 'broadcast');
    game.pendingCirculoAfterAction = effectiveAfter;

    const circuloCard: CardData =
      [...game.hostState.lineaApoyo, ...game.guestState.lineaApoyo].find((s) =>
        isElCirculoEternoCard(s.card)
      )?.card ||
      CANONICAL_CARDS.find((c) => c.number === 66) || {
        id: 'es_66',
        number: 66,
        totalInSet: 236,
        edition: 'Espada Sagrada',
        name: 'El Círculo Eterno',
        type: 'Tótem',
        cost: 2,
        strength: 0,
        race: 'Sin Raza',
        rarity: 'Cortesano',
        foil: 'none',
        flavorText: '',
        illustrator: '',
        ability:
          'Mientras El Círculo Eterno esté en juego, todas las cartas (a excepción de los Oros) se consideran carta única.',
        imageUrl: '',
      };

    const checkOrder: Array<'host' | 'guest'> =
      game.activeRole === 'host' ? ['host', 'guest'] : ['guest', 'host'];
    for (const r of checkOrder) {
      const ownerState = r === 'host' ? game.hostState : game.guestState;
      const oppState = r === 'host' ? game.guestState : game.hostState;
      const groups = getDuplicateNonGoldGroupsForSide(ownerState, oppState);
      if (groups.length > 0) {
        const ownerName = r === 'host' ? room.host.name : room.guest?.name || 'Rival';
        game.pendingChoice = {
          targetRole: r,
          choiceInfo: buildCirculoEternoChoice(groups[0], 'online_circulo_keep', circuloCard, ownerName),
        };
        broadcastGameState(room, 'damage');
        return true;
      }
    }

    game.pendingCirculoAfterAction = undefined;
    return false;
  }

  function handleGameAction(
    room: OnlineRoom,
    role: 'host' | 'guest',
    actionType: string,
    payload: any
  ) {
    const game = room.gameState;
    if (!game) return;

    const isActorActive = game.activeRole === role;
    const actorState = role === 'host' ? game.hostState : game.guestState;
    const rivalState = role === 'host' ? game.guestState : game.hostState;
    const actorName = role === 'host' ? room.host.name : room.guest?.name || 'Rival';

    switch (actionType) {
      // 1. ADVANCE TURN PHASE
      case 'ADVANCE_PHASE': {
        if (game.pendingChoice || game.pendingTop4Reorder) return;
        if (game.phase === 'AGRUPACION') {
          if (!isActorActive) return;
          // Execute Agrupacion
          actorState.oroCards = [...actorState.oroCards, ...actorState.oroPagado];
          actorState.oroPagado = [];
          actorState.reservaOro = actorState.oroCards.length;

          // Untap attackers/blockers (respecting Espada en la Piedra, Banshee & restrictions)
          actorState.lineaDefensa = actorState.lineaDefensa.map((a) => ({
            ...a,
            fergusMillPaidThisTurn: false,
            canAttack:
              !allyCannotAttack(a.card, actorState, rivalState, { ...a, fergusMillPaidThisTurn: false }) &&
              !isKnightBlockedByEspadaEnLaPiedra(a.card, actorState, rivalState),
            hasBlockedThisTurn: false,
          }));
          actorState.lineaAtaque = [];

          // Draw card (except turn 1 first player or Josofones penalty)
          let drawnMsg = '';
          if (!(game.turn === 1 && role === 'host')) {
            if (actorState.skipEndOfTurnDraw) {
              drawnMsg = ' (no roba carta por efecto de Josofones)';
            } else if (actorState.castillo.length > 0) {
              const drawn = actorState.castillo[0];
              actorState.castillo = actorState.castillo.slice(1);
              actorState.mano = [...actorState.mano, drawn];
              drawnMsg = ` y roba 1 carta ("${drawn.name}")`;
            }
          }
          actorState.skipEndOfTurnDraw = false;

          actorState.oroJugadoEsteTurno = false;
          game.phase = 'VIGILIA';
          game.logs.push(`🔄 ${actorName} reagrupa oros${drawnMsg} y avanza a Fase de Vigilia.`);

          const hostBossus = countTotemDeBossusInPlay(game.hostState);
          const guestBossus = countTotemDeBossusInPlay(game.guestState);
          if (hostBossus > 0 || guestBossus > 0) {
            const bossusQueue: Array<{
              targetRole: 'host' | 'guest';
              controllerName: string;
              remaining: number;
            }> = [];
            if (hostBossus > 0) {
              bossusQueue.push({
                targetRole: 'guest',
                controllerName: room.host.name,
                remaining: hostBossus,
              });
            }
            if (guestBossus > 0) {
              bossusQueue.push({
                targetRole: 'host',
                controllerName: room.guest?.name || 'Rival',
                remaining: guestBossus,
              });
            }
            game.pendingBossusQueue = bossusQueue;
            updateAuras(game);
            if (openNextBossusStep(room, game)) {
              break;
            }
          }

          broadcastGameState(room, 'flick');
        } else if (game.phase === 'VIGILIA') {
          if (!isActorActive) return;
          // Move from Vigilia to Attack declaration or Final
          if (payload?.target === 'attack') {
            const eligibleAttackers = actorState.lineaDefensa.filter(
              (a) =>
                a.canAttack &&
                !allyCannotAttack(a.card, actorState, rivalState, a) &&
                !isKnightBlockedByEspadaEnLaPiedra(a.card, actorState, rivalState)
            );
            if (eligibleAttackers.length === 0) {
              game.logs.push(`⚠️ ${actorName} no tiene Aliados habilitados para atacar.`);
              broadcastGameState(room);
              return;
            }
            game.phase = 'DECLARACION_ATAQUE';
            game.selectedAttackerIds = [];
            game.logs.push(`⚔️ ${actorName} entra a la Fase de Batalla: Declaración de Ataque.`);
            broadcastGameState(room, 'shield');
          } else {
            const mandatory = actorState.lineaDefensa.filter((a) =>
              isMandatoryAttacker(a, actorState, rivalState)
            );
            if (mandatory.length > 0) {
              game.logs.push(
                `⚠️ Ataque Obligatorio: ${mandatory.map((a) => `"${a.card.name}"`).join(', ')} porta un Arma y debe atacar este turno.`
              );
              broadcastGameState(room);
              return;
            }
            // Pass straight to Final
            advanceToFinalPhase(room, game, role);
          }
        } else if (game.phase === 'DECLARACION_ATAQUE') {
          if (!isActorActive) return;
          // Confirm attackers
          const rawAttackers: string[] = payload?.attackers || game.selectedAttackerIds;
          const chosenAllies = actorState.lineaDefensa.filter(
            (a) =>
              rawAttackers.includes(a.instanceId) &&
              a.canAttack &&
              !allyCannotAttack(a.card, actorState, rivalState, a) &&
              !isKnightBlockedByEspadaEnLaPiedra(a.card, actorState, rivalState)
          );
          if (chosenAllies.length === 0) {
            game.logs.push(`⚠️ ${actorName} debe seleccionar al menos 1 Aliado válido para atacar.`);
            broadcastGameState(room);
            return;
          }
          const missingMandatory = actorState.lineaDefensa.filter(
            (a) =>
              isMandatoryAttacker(a, actorState, rivalState) &&
              !chosenAllies.some((c) => c.instanceId === a.instanceId)
          );
          if (missingMandatory.length > 0) {
            game.logs.push(
              `⚠️ Ataque Obligatorio: Debes declarar atacante a ${missingMandatory.map((a) => `"${a.card.name}"`).join(', ')}.`
            );
            broadcastGameState(room);
            return;
          }

          // Lord Fergus Macloud: Botar 3 cartas de tu Mazo Castillo al Cementerio para poder atacar ese turno
          const unpaidFerguses = chosenAllies.filter((a) => {
            const hasEspadaLarga = (a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
            const overridden = Boolean(a.canAttackOverride || hasEspadaLarga);
            return isLordFergusCard(a.card) && !a.abilityNegatedThisTurn && !a.fergusMillPaidThisTurn && !overridden;
          });
          const requiredMill = unpaidFerguses.length * 3;
          if (requiredMill > 0) {
            if (!payload?.confirmFergusMill || actorState.castillo.length < requiredMill) {
              game.logs.push(
                `⚠️ Lord Fergus Macloud requiere botar ${requiredMill} carta(s) de tu Mazo Castillo al Cementerio para poder atacar este turno.`
              );
              broadcastGameState(room);
              return;
            }
            const milledCards = actorState.castillo.slice(0, requiredMill);
            actorState.castillo = actorState.castillo.slice(requiredMill);
            actorState.cementerio = [...actorState.cementerio, ...milledCards];
            const unpaidSet = new Set(unpaidFerguses.map((u) => u.instanceId));
            actorState.lineaDefensa = actorState.lineaDefensa.map((a) =>
              unpaidSet.has(a.instanceId) ? { ...a, fergusMillPaidThisTurn: true } : a
            );
            for (let i = 0; i < chosenAllies.length; i++) {
              if (unpaidSet.has(chosenAllies[i].instanceId)) {
                chosenAllies[i] = { ...chosenAllies[i], fergusMillPaidThisTurn: true };
              }
            }
            game.logs.push(
              `🏰 ${actorName} (Lord Fergus Macloud): Bota ${milledCards.length} carta(s) de su Mazo Castillo (${milledCards.map((c) => `"${c.name}"`).join(', ')}) al Cementerio para atacar este turno.`
            );
            updateAuras(game);
            if (checkCastleEmptyVictory(room, game)) return;
          }

          const validIds = chosenAllies.map((a) => a.instanceId);
          game.selectedAttackerIds = validIds;

          // Mark suicide attackers (Dragón Montaña, etc.) & move attacking allies to attack line
          const markedAttackers = chosenAllies.map((a) => {
            const nNorm = (a.card.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const abNorm = (a.card.ability || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const isSuicide =
              nNorm.includes('dragon montaa') ||
              nNorm.includes('dragon montana') ||
              nNorm.includes('dregon') ||
              nNorm.includes('ravido') ||
              /si\s+.*ataca.*(?:debe\s+ser|es)\s+destruido.*final\s+del\s+turno/i.test(abNorm);
            return {
              ...a,
              hasAttackedThisTurn: true,
              destroyAtTurnEndIfAttacked: Boolean(a.destroyAtTurnEndIfAttacked || isSuicide),
            };
          });

          actorState.lineaDefensa = actorState.lineaDefensa.filter((a) => !validIds.includes(a.instanceId));
          actorState.lineaAtaque = [...(actorState.lineaAtaque || []), ...markedAttackers];

          if (markedAttackers.length === 1 && isLothCard(markedAttackers[0].card) && !markedAttackers[0].abilityNegatedThisTurn) {
            game.talismansBlockedThisTurn = true;
            actorState.talismansBlockedThisTurn = true;
            game.logs.push(
              `⚔️ ${actorName} declara ataque únicamente con Loth: ¡Nadie puede jugar Talismanes hasta el final del turno!`
            );
          }

          game.phase = 'DECLARACION_BLOQUEO';
          game.blockAssignments = {};
          game.forcedBlockAssignments = {};
          game.logs.push(
            `⚔️ ${actorName} declara ataque con: ${markedAttackers.map((a) => `"${a.card.name}" (${a.currentStrength} F)`).join(', ')}. Turno del defensor para asignar bloqueos.`
          );
          const bronzeQueue = markedAttackers
            .filter((a) => isDragonDeBronceCard(a.card) && !a.abilityNegatedThisTurn)
            .map((a) => ({ attackerInstanceId: a.instanceId, controllerRole: role }));
          if (bronzeQueue.length > 0) {
            game.pendingDragonDeBronceQueue = bronzeQueue;
          }

          const totemRunas = actorState.lineaApoyo.find(
            (s) =>
              isTotemDeRunasElficasCard(s.card) &&
              !s.abilityNegatedThisTurn &&
              (game.abilitiesUsedThisTurn[s.instanceId] || 0) < 1
          );
          if (totemRunas && rivalState.lineaDefensa.length > 0) {
            const rivalNameRunas = role === 'host' ? (room.guest?.name || 'Rival') : room.host.name;
            game.pendingChoice = {
              targetRole: role,
              activationInstanceId: totemRunas.instanceId,
              choiceInfo: {
                title: '🗿 TÓTEM DE RUNAS ÉLFICAS — ALIADO ATACANTE',
                cardName: totemRunas.card.name,
                description: `En respuesta a declarar tu ataque, puedes elegir 1 Aliado en la Línea de Defensa de ${rivalNameRunas} para que ataque junto a tus Aliados (si no es destruido, regresará al final del turno):`,
                options: [
                  ...rivalState.lineaDefensa.map((defAlly) => ({
                    id: `online_totem_runas_pick::${totemRunas.instanceId}::${defAlly.instanceId}`,
                    label: `${defAlly.card.name} (${defAlly.currentStrength} F · ${defAlly.card.race || 'Sin Raza'})`,
                    description: `Pasa a tu Línea de Ataque para atacar junto a tus Aliados este turno.`,
                    icon: '⚔️',
                  })),
                  {
                    id: 'online_totem_runas_skip',
                    label: '⏭️ No activar (Omitir)',
                    description: 'Continuar sin reclutar ningún Aliado oponente.',
                    icon: '🛡️',
                  },
                ],
                invokingCard: totemRunas.card,
              },
            };
            broadcastGameState(room, 'shield');
            break;
          }

          if (bronzeQueue.length > 0 && openNextDragonDeBronceStep(room, game)) {
            break;
          }
          broadcastGameState(room, 'shield');
        } else if (game.phase === 'DECLARACION_BLOQUEO') {
          // Defending player confirms blocks
          if (role === game.activeRole) return; // Only defender can confirm blocks
          const rawBlocks: Record<string, string> = payload?.blockAssignments || game.blockAssignments || {};
          const validBlocks: Record<string, string> = {};
          const blockerUseCounts: Record<string, number> = {};

          // Enforce forced Dragón de Bronce assignments first so defender cannot drop/override them
          Object.entries(game.forcedBlockAssignments || {}).forEach(([atkId, blkId]) => {
            const atk = (rivalState.lineaAtaque || []).find((a) => a.instanceId === atkId);
            const blk = actorState.lineaDefensa.find((b) => b.instanceId === blkId);
            if (!atk || !blk || blk.cannotDefend) return;
            if ((blockerUseCounts[blkId] || 0) >= getAllyBlockLimit(blk)) return;
            if (atk.unblockable && !blk.canBlockUnblockableThisTurn) return;
            validBlocks[atkId] = blkId;
            blockerUseCounts[blkId] = (blockerUseCounts[blkId] || 0) + 1;
          });

          Object.entries(rawBlocks).forEach(([atkId, blkId]) => {
            if (validBlocks[atkId]) return;
            const atk = (rivalState.lineaAtaque || []).find((a) => a.instanceId === atkId);
            const blk = actorState.lineaDefensa.find((b) => b.instanceId === blkId);
            if (!atk || !blk || blk.cannotDefend) return;
            if ((blockerUseCounts[blkId] || 0) >= getAllyBlockLimit(blk)) return;
            if (atk.unblockable && !blk.canBlockUnblockableThisTurn) {
              game.logs.push(`💨 "${blk.card.name}" no puede bloquear a "${atk.card.name}" (Imbloqueable).`);
              return;
            }
            validBlocks[atkId] = blkId;
            blockerUseCounts[blkId] = (blockerUseCounts[blkId] || 0) + 1;
          });
          game.blockAssignments = validBlocks;
          game.phase = 'GUERRA_TALISMANES';
          game.talismansPriority = role; // Defender has initial priority
          game.talismansConsecutivePasses = 0;
          game.hostState.talismansPlayedInWarThisTurn = 0;
          game.guestState.talismansPlayedInWarThisTurn = 0;
          game.logs.push(`🛡️ Bloqueos asignados. Comienza la Guerra de Talismanes.`);

          const consultQueue: Array<{
            role: 'host' | 'guest';
            kind: 'gawein' | 'cornelius';
            allyInstanceId: string;
          }> = [];
          const enqueueForRole = (r: 'host' | 'guest', st: PlayerState) => {
            const allies = [...st.lineaDefensa, ...(st.lineaAtaque || [])];
            allies.forEach((ally) => {
              if (isSirGaweinCard(ally.card)) {
                consultQueue.push({ role: r, kind: 'gawein', allyInstanceId: ally.instanceId });
              }
              if (isCorneliusCard(ally.card)) {
                consultQueue.push({ role: r, kind: 'cornelius', allyInstanceId: ally.instanceId });
              }
            });
          };
          enqueueForRole(role, actorState);
          enqueueForRole(game.activeRole, rivalState);
          game.talismanWarConsultQueue = consultQueue;

          if (openNextTalismanWarConsult(room, game)) {
            break;
          }
          broadcastGameState(room, 'flick');
        } else if (game.phase === 'GUERRA_TALISMANES') {
          // Pass priority in Talisman war
          if (game.talismansPriority !== role) return;
          game.talismansConsecutivePasses += 1;
          game.talismansPriority = game.talismansPriority === 'host' ? 'guest' : 'host';
          game.logs.push(`⏭️ ${actorName} pasa la prioridad en la Guerra de Talismanes.`);

          if (game.talismansConsecutivePasses >= 2) {
            // Both passed consecutively -> Resolve combat damage!
            resolveCombatDamage(room, game);
          } else {
            broadcastGameState(room, 'flick');
          }
        } else if (game.phase === 'ASIGNACION_DANO') {
          if (role !== game.lastCombatDamage?.damagedRole && !isActorActive) return;
          game.lastCombatDamage = undefined;
          advanceToFinalPhase(room, game, game.activeRole);
        }
        break;
      }

      // 2. PLAY GOLD FROM HAND
      case 'PLAY_GOLD': {
        if (game.pendingChoice || game.pendingTop4Reorder) return;
        if (!isActorActive || game.phase !== 'VIGILIA') return;
        if (actorState.oroJugadoEsteTurno) {
          game.logs.push(`⚠️ Ya jugaste tu Oro permitido por turno.`);
          broadcastGameState(room);
          return;
        }

        const cardId = payload?.cardId;
        const goldIndex = actorState.mano.findIndex((c) => c.id === cardId && c.type === 'Oro');
        if (goldIndex === -1) return;

        const goldCard = actorState.mano[goldIndex];
        actorState.mano.splice(goldIndex, 1);
        actorState.oroCards.push(goldCard);
        actorState.reservaOro = actorState.oroCards.length;
        actorState.oroJugadoEsteTurno = true;

        game.logs.push(`🪙 ${actorName} juega el Oro "${goldCard.name}" a su Reserva.`);
        if (areGoldAbilitiesDisabled(game.hostState, game.guestState)) {
          const rivalRole: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
          const stoneRes = enforceStonehageGoldEffects(actorState, rivalState);
          if (role === 'host') {
            game.hostState = stoneRes.updatedSideA;
            if (stoneRes.updatedSideB) game.guestState = stoneRes.updatedSideB;
          } else {
            game.guestState = stoneRes.updatedSideA;
            if (stoneRes.updatedSideB) game.hostState = stoneRes.updatedSideB;
          }
          if (stoneRes.logMessages.length > 0) game.logs.push(...stoneRes.logMessages);
          enqueueOnlineDestroySaves(game, [
            ...stoneRes.destroyedHerrerosA.map((c) => ({
              card: c,
              ownerRole: role,
              kind: 'oro' as const,
              afterAction: 'broadcast' as const,
            })),
            ...stoneRes.destroyedHerrerosB.map((c) => ({
              card: c,
              ownerRole: rivalRole,
              kind: 'oro' as const,
              afterAction: 'broadcast' as const,
            })),
          ]);
        }

        const latestActorGold = role === 'host' ? game.hostState : game.guestState;
        const latestRivalGold = role === 'host' ? game.guestState : game.hostState;
        const celtaGoldRes = applyTotemCeltaMillOnPlay(goldCard, latestActorGold, latestRivalGold, {
          moverLabel: actorName,
        });
        if (celtaGoldRes.triggeringTotems > 0) {
          if (role === 'host') {
            game.hostState = celtaGoldRes.updatedMover;
          } else {
            game.guestState = celtaGoldRes.updatedMover;
          }
          game.logs.push(...celtaGoldRes.logMessages);
        }

        updateAuras(game);
        if (checkCastleEmptyVictory(room, game)) return;
        if (openNextDestroySaveOrBaldwin(room, game)) return;
        broadcastGameState(room, 'gold');
        break;
      }

      // 3. PLAY CARD (Ally, Weapon, Totem, Talisman)
      case 'PLAY_CARD': {
        if (game.pendingChoice || game.pendingTop4Reorder) return;
        const card: CardData = payload?.card;
        if (!card) return;

        if (isSantoGrialCard(card)) {
          game.logs.push(`⚠️ Santo Grial solo se puede jugar en respuesta a que una carta bajo tu control en juego sea destruida.`);
          broadcastGameState(room);
          return;
        }

        if (card.type === 'Talismán' && (game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(actorState, rivalState))) {
          game.logs.push(`🚫 Sir Gawein o Loth impide jugar más Talismanes durante este turno.`);
          broadcastGameState(room);
          return;
        }
        if (
          card.type === 'Talismán' &&
          game.phase === 'GUERRA_TALISMANES' &&
          !canPlayTalismanInGuerra(actorState, rivalState, { extraTalismansBlocked: game.talismansBlockedThisTurn })
        ) {
          game.logs.push(`✝️ Tótem de Fe está en juego: durante la Guerra de Talismanes solo se puede jugar 1 Talismán por jugador.`);
          broadcastGameState(room);
          return;
        }

        if ((isBarcoCard(card) || isElJuezCard(card) || isTransmutacionCard(card)) && (!isActorActive || game.phase !== 'VIGILIA')) {
          game.logs.push(`⚠️ "${card.name}" solo se puede jugar durante tu Fase de Vigilia.`);
          broadcastGameState(room);
          return;
        }

        if (
          card.type !== 'Oro' &&
          card.type !== 'Talismán' &&
          isCardEffectivelyUnique(card, actorState, rivalState) &&
          hasDuplicateCopyInPlayForSide(card, actorState, rivalState)
        ) {
          game.logs.push(
            isCirculoEternoInPlay(actorState, rivalState)
              ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única y ${actorName} ya tiene una copia en juego.`
              : `⚠️ "${card.name}" es Carta Única y ${actorName} ya tiene una copia en juego.`
          );
          broadcastGameState(room);
          return;
        }

        // Verify timing & priority
        const isCuatroFuertes = isCuatroFuertesVientosCard(card);
        const isAtaqueAliento = isAtaqueDeAlientoCard(card);
        const isSerIncorporeo = isSerIncorporeoCard(card);
        const hasActiveAttack = isAttackActiveInGame(
          game.phase,
          actorState.lineaAtaque,
          rivalState.lineaAtaque
        );

        if (isAtaqueAliento) {
          if (
            game.phase !== 'ASIGNACION_DANO' ||
            game.lastCombatDamage?.damagedRole !== role ||
            (game.lastCombatDamage?.amount || 0) <= 0
          ) {
            game.logs.push(
              `⚠️ ${actorName} intentó jugar "${card.name}", pero solo se puede jugar una vez resuelto el daño de ataque al Mazo Castillo.`
            );
            broadcastGameState(room);
            return;
          }
        } else if (isCuatroFuertes) {
          if (!hasActiveAttack) {
            game.logs.push(
              `⚠️ ${actorName} intentó jugar "${card.name}", pero solo se puede utilizar en respuesta a un ataque (del usuario o rival).`
            );
            broadcastGameState(room);
            return;
          }
          if (game.phase === 'GUERRA_TALISMANES') {
            if (game.talismansPriority !== role) {
              game.logs.push(`⚠️ No es tu prioridad para jugar Talismanes.`);
              broadcastGameState(room);
              return;
            }
          } else if (game.phase !== 'DECLARACION_BLOQUEO' && game.phase !== 'DECLARACION_ATAQUE') {
            game.logs.push(
              `⚠️ ${actorName}: "${card.name}" solo se puede utilizar en respuesta a un ataque.`
            );
            broadcastGameState(room);
            return;
          }
        } else {
          const isTalismanResponse =
            card.type === 'Talismán' &&
            !isActorActive &&
            (game.phase === 'VIGILIA' || (isSerIncorporeo && game.phase === 'DECLARACION_BLOQUEO'));
          if (card.type === 'Talismán' && game.phase === 'GUERRA_TALISMANES') {
            if (game.talismansPriority !== role) {
              game.logs.push(`⚠️ No es tu prioridad para jugar Talismanes.`);
              broadcastGameState(room);
              return;
            }
          } else if (!isActorActive && !isTalismanResponse) {
            return;
          } else if (isActorActive && game.phase !== 'VIGILIA') {
            return;
          }
        }

        // Verify cost
        const eligibleGold = getEligibleGoldCards(actorState.oroCards, card);
        if (eligibleGold.length < card.cost) {
          game.logs.push(`⚠️ Oro insuficiente para jugar "${card.name}" (requiere ${card.cost} 🪙).`);
          broadcastGameState(room);
          return;
        }

        // Pay cost
        const { paid, remaining } = payGoldForCard(actorState.oroCards, card.cost, card);
        actorState.oroCards = remaining;
        actorState.oroPagado = [...actorState.oroPagado, ...paid];
        actorState.reservaOro = remaining.length;

        // Remove 1 matching copy from hand
        const playHandIdx = actorState.mano.findIndex((c) => c.id === card.id);
        if (playHandIdx !== -1) {
          actorState.mano.splice(playHandIdx, 1);
        }

        let createdAllyInstanceId: string | undefined;
        let createdSupportInstanceId: string | undefined;
        if (card.type === 'Aliado') {
          const allyInstance: AllyInPlay = {
            instanceId: `ally_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            card,
            baseStrength: card.strength || 0,
            currentStrength: card.strength || 0,
            exhausted: false,
            attachedWeapons: [],
            canAttack:
              allyCanAttackOnEntry(card, actorState) &&
              !allyCannotAttack(card, actorState, rivalState),
            hasBlockedThisTurn: false,
          };
          createdAllyInstanceId = allyInstance.instanceId;
          actorState.lineaDefensa.push(allyInstance);
          game.logs.push(`⚔️ ${actorName} juega el Aliado "${card.name}" (${card.strength} F, Coste ${card.cost} 🪙).`);
        } else if (card.type === 'Tótem') {
          const supportInstance: SupportInPlay = {
            instanceId: `totem_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            card,
          };
          createdSupportInstanceId = supportInstance.instanceId;
          actorState.lineaApoyo.push(supportInstance);
          game.logs.push(`🗿 ${actorName} juega el Tótem "${card.name}" en su Línea de Apoyo.`);
        } else if (card.type === 'Talismán') {
          actorState.cementerio.push(card);
          game.logs.push(`✨ ${actorName} juega el Talismán "${card.name}".`);
          if (game.phase === 'GUERRA_TALISMANES') {
            actorState.talismansPlayedInWarThisTurn = (actorState.talismansPlayedInWarThisTurn || 0) + 1;
            game.talismansConsecutivePasses = 0; // Reset pass count on action
            game.talismansPriority = role === 'host' ? 'guest' : 'host';
          } else if (!isActorActive) {
            const activePlayerName = game.activeRole === 'host' ? room.host.name : (room.guest?.name || 'tu rival');
            game.logs.push(`⏳ ${actorName} jugó un Talismán en respuesta. Continúa el turno de ${activePlayerName}.`);
          }
        } else if (card.type === 'Arma') {
          const targetAllyId = payload?.targetAllyInstanceId;
          const targetInActor =
            actorState.lineaDefensa.find((a) => a.instanceId === targetAllyId) ||
            actorState.lineaAtaque.find((a) => a.instanceId === targetAllyId);
          const targetInRival =
            rivalState.lineaDefensa.find((a) => a.instanceId === targetAllyId) ||
            rivalState.lineaAtaque.find((a) => a.instanceId === targetAllyId);

          const targetAlly = targetInActor || targetInRival;
          const isTargetRival = Boolean(targetInRival);

          if (targetAlly) {
            const check = checkWeaponBearerEligibility(card, targetAlly, {
              owner: isTargetRival ? rivalState : actorState,
            });
            if (check.allowed) {
              const weaponWithOwnership: CardData = {
                ...card,
                ownerId: role,
              };
              targetAlly.attachedWeapons = [...(targetAlly.attachedWeapons || []), weaponWithOwnership];
              targetAlly.currentStrength += check.bonusStrength;
              if (check.traits.unblockable) targetAlly.unblockable = true;
              if (check.traits.indestructibleInCombat) targetAlly.indestructibleInCombat = true;
              if (check.traits.cannotBeDestroyedByTalismans) targetAlly.cannotBeDestroyedByTalismans = true;
              if (check.traits.immuneToOpponentAllies) targetAlly.immuneToOpponentAllies = true;
              if (check.traits.extraTurnEndDraw) targetAlly.extraTurnEndDraw = true;
              if (check.traits.mustPayGoldToAttack) targetAlly.mustPayGoldToAttack = check.traits.mustPayGoldToAttack;
              if (check.traits.onBlockedDiscard) targetAlly.onBlockedDiscard = check.traits.onBlockedDiscard;
              if (check.traits.canAttackOverride) targetAlly.canAttackOverride = true;
              if (check.traits.scryTop4IfNotAttacked) targetAlly.scryTop4IfNotAttacked = true;

              if (isTargetRival) {
                game.logs.push(`🗡️ ${actorName} equipa el Arma "${card.name}" al Aliado RIVAL "${targetAlly.card.name}" (+${check.bonusStrength} F).`);
              } else {
                game.logs.push(`🗡️ ${actorName} equipa el Arma "${card.name}" a "${targetAlly.card.name}" (+${check.bonusStrength} F).`);
              }
            } else {
              game.logs.push(`⚠️ ${actorName} no pudo equipar "${card.name}": ${check.reason || 'Restricción de portador'}.`);
              const supportInstance: SupportInPlay = {
                instanceId: `wpn_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                card: { ...card, ownerId: role },
              };
              actorState.lineaApoyo.push(supportInstance);
            }
          } else {
            const supportInstance: SupportInPlay = {
              instanceId: `wpn_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
              card: { ...card, ownerId: role },
            };
            actorState.lineaApoyo.push(supportInstance);
            game.logs.push(`🗡️ ${actorName} juega el Arma "${card.name}" en su Línea de Apoyo.`);
          }
        }

        // Armadura del Sol: +1 F per Talisman played in Guerra de Talismanes
        let nextActorForAbility = actorState;
        let nextRivalForAbility = rivalState;
        if (card.type === 'Talismán' && game.phase === 'GUERRA_TALISMANES') {
          const armRes = applyArmaduraDelSolOnTalismanWarPlay(nextActorForAbility, nextRivalForAbility);
          nextActorForAbility = armRes.updatedSideA;
          nextRivalForAbility = armRes.updatedSideB;
          if (armRes.logMessages.length > 0) game.logs.push(...armRes.logMessages);
          if (role === 'host') {
            game.hostState = nextActorForAbility;
            game.guestState = nextRivalForAbility;
          } else {
            game.guestState = nextActorForAbility;
            game.hostState = nextRivalForAbility;
          }
        }

        // Tótem Celta: al jugar una carta del tipo nombrado, bota 2 cartas del Mazo Castillo
        const celtaPlayRes = applyTotemCeltaMillOnPlay(card, nextActorForAbility, nextRivalForAbility, {
          moverLabel: actorName,
        });
        if (celtaPlayRes.triggeringTotems > 0) {
          nextActorForAbility = celtaPlayRes.updatedMover;
          if (role === 'host') {
            game.hostState = nextActorForAbility;
          } else {
            game.guestState = nextActorForAbility;
          }
          game.logs.push(...celtaPlayRes.logMessages);
          if (checkCastleEmptyVictory(room, game)) return;
        }

        // Basoon (#27): mientras esté en juego, cada vez que bajes un Aliado Dragón, el oponente bota 1 carta
        if (card.type === 'Aliado') {
          const rivalNameBasoon = role === 'host' ? (room.guest?.name || 'el rival') : room.host.name;
          const basoonRes = applyBasoonOnDragonPlay(card, nextActorForAbility, nextRivalForAbility, {
            excludeInstanceId: createdAllyInstanceId,
            opponentLabel: rivalNameBasoon,
          });
          if (basoonRes.activeBasoonCount > 0) {
            nextRivalForAbility = basoonRes.updatedOpponent;
            if (role === 'host') {
              game.guestState = nextRivalForAbility;
            } else {
              game.hostState = nextRivalForAbility;
            }
            game.logs.push(...basoonRes.logMessages);
            if (checkCastleEmptyVictory(room, game)) return;
          }
        }

        // El Juicio de Dios: interactive two-player queue so both host & guest choose their own 2 non-Gold cards
        if (isElJuicioDeDiosCard(card)) {
          const rivalRole = role === 'host' ? 'guest' : 'host';
          game.pendingJuicioQueue = [
            { role, remaining: 2, invokingCard: card },
            { role: rivalRole, remaining: 2, invokingCard: card },
          ];
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (openNextJuicioStep(room, game)) {
            break;
          }
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          const activeAttackerStateAfterJuicio = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
            (activeAttackerStateAfterJuicio.lineaAtaque || []).length === 0
          ) {
            game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            break;
          }
          broadcastGameState(room, 'damage');
          break;
        }

        const rivalRole: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
        const talismansBlockedNow = Boolean(
          game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(nextActorForAbility, nextRivalForAbility)
        );
        const afterPlayAction: 'advance_final' | 'broadcast' | 'check_combat_end' = isAtaqueAliento
          ? 'advance_final'
          : (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES')
          ? 'check_combat_end'
          : 'broadcast';

        // Talismán Celta: tu oponente elige uno de sus propios Aliados en juego para destruirlo
        if (isTalismanCeltaCard(card)) {
          const rivalName = rivalRole === 'host' ? room.host.name : (room.guest?.name || 'Rival');
          const celtaTargets = getTalismanCeltaTargets(nextRivalForAbility);
          if (celtaTargets.length === 0) {
            game.logs.push(
              `🔮 ${actorName} juega Talismán Celta, pero ${rivalName} no tiene Aliados afectables en juego.`
            );
          } else if (celtaTargets.length === 1) {
            const dRes = destroyTalismanCeltaTarget(
              celtaTargets[0].ally.instanceId,
              nextRivalForAbility,
              nextActorForAbility,
              rivalRole,
              { suppressBaldwin: true, talismansBlocked: talismansBlockedNow }
            );
            if (role === 'host') {
              game.hostState = dRes.updatedCaster;
              game.guestState = dRes.updatedOwner;
            } else {
              game.guestState = dRes.updatedCaster;
              game.hostState = dRes.updatedOwner;
            }
            if (dRes.destroyedCard) {
              game.logs.push(
                `🔮 ${actorName} juega Talismán Celta: ${rivalName} destruye su único Aliado elegible ("${dRes.destroyedCard.name}").`
              );
            }
            if (dRes.logMessages.length > 0) game.logs.push(...dRes.logMessages);
            if (dRes.destroyedWasWyvern) {
              const casterState = role === 'host' ? game.hostState : game.guestState;
              const revIdx = [...casterState.cementerio]
                .reverse()
                .findIndex((c) => c.id === card.id || (c.number === card.number && c.name === card.name));
              if (revIdx !== -1) {
                const realIdx = casterState.cementerio.length - 1 - revIdx;
                const removed = casterState.cementerio.splice(realIdx, 1)[0];
                casterState.destierro.push(removed);
                game.logs.push(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
              }
            }
            if (dRes.saveCandidate) {
              enqueueOnlineDestroySaves(game, [
                {
                  card: dRes.saveCandidate.card,
                  ownerRole: rivalRole,
                  kind: dRes.saveCandidate.kind,
                  deferredBaldwin: isSirBaldwinCard(dRes.saveCandidate.card),
                  afterAction: afterPlayAction,
                },
              ]);
            }
          } else {
            game.pendingChoice = {
              targetRole: rivalRole,
              choiceInfo: {
                title: '🔮 TALISMÁN CELTA — DESTRUIR UN ALIADO PROPIO',
                cardName: card.name,
                description: `${actorName} jugó "${card.name}". Elige uno de tus Aliados en juego para destruirlo:`,
                options: celtaTargets.map((t) => ({
                  id: `online_talisman_celta_pick::${t.ally.instanceId}`,
                  label: `${t.ally.card.name} (${t.ally.currentStrength} F · ${t.zoneLabel})`,
                  description: `Destruir tu "${t.ally.card.name}" y enviarlo al Cementerio.`,
                  icon: '💀',
                })),
                invokingCard: card,
              },
            };
            game.logs.push(
              `🔮 ${actorName} juega Talismán Celta: ${rivalName} debe elegir uno de sus Aliados para destruirlo.`
            );
          }

          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (!game.pendingChoice && openNextDestroySaveOrBaldwin(room, game)) {
            break;
          }
          const activeAttackerStateAfterCelta = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            !game.pendingChoice &&
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
            (activeAttackerStateAfterCelta.lineaAtaque || []).length === 0
          ) {
            game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            break;
          }
          broadcastGameState(room, 'damage');
          break;
        }

        // Execute ability
        const combatDamageAmount = isAtaqueAliento ? game.lastCombatDamage?.amount : undefined;
        const result = executeCardOnPlayAbility(card, nextActorForAbility, nextRivalForAbility, {
          isManualActivation: false,
          instanceId: createdAllyInstanceId || createdSupportInstanceId,
          lastDamageDealt: combatDamageAmount,
          isOnlineMultiplayer: true,
          talismansBlocked: talismansBlockedNow,
        });

        if (result.logMessage) game.logs.push(result.logMessage);
        if (role === 'host') {
          game.hostState = result.updatedPlayer;
          game.guestState = result.updatedRival;
        } else {
          game.guestState = result.updatedPlayer;
          game.hostState = result.updatedRival;
        }

        if (result.banishSourceCardForWyvern) {
          const casterState = role === 'host' ? game.hostState : game.guestState;
          const revIdx = [...casterState.cementerio]
            .reverse()
            .findIndex((c) => c.id === card.id || (c.number === card.number && c.name === card.name));
          if (revIdx !== -1) {
            const realIdx = casterState.cementerio.length - 1 - revIdx;
            const removed = casterState.cementerio.splice(realIdx, 1)[0];
            casterState.destierro.push(removed);
            game.logs.push(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
          } else {
            const supIdx = casterState.lineaApoyo.findIndex((s) => s.card.id === card.id);
            if (supIdx !== -1) {
              const removedSup = casterState.lineaApoyo.splice(supIdx, 1)[0];
              casterState.destierro.push(removedSup.card);
              game.logs.push(`🌀 Wyvern: "${removedSup.card.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
            }
          }
        }

        if (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) {
          enqueueOnlineDestroySaves(
            game,
            result.destroyedCardsForSave.map((cand) => ({
              card: cand.card,
              ownerRole: cand.owner === 'player' ? role : rivalRole,
              kind: cand.kind,
              deferredBaldwin: Boolean(cand.deferredBaldwinTrigger),
              afterAction: afterPlayAction,
            }))
          );
        }
        if (result.pendingTopCastilloReorder) {
          const reorderOwnerRole: 'host' | 'guest' =
            result.pendingTopCastilloReorder.owner === 'player' ? role : rivalRole;
          game.pendingAfterSavesReorder = {
            targetRole: reorderOwnerRole,
            cards: result.pendingTopCastilloReorder.cards,
            allyName: result.pendingTopCastilloReorder.allyName,
            afterAction: afterPlayAction,
          };
        }

        // If card triggered pending choice/tutor/discard
        if (result.pendingChoice) {
          game.pendingChoice = {
            targetRole: role,
            choiceInfo: result.pendingChoice,
          };
        } else if (
          result.pendingTutor &&
          result.pendingTutor.sourceZone === 'cementerio' &&
          result.pendingTutor.filterType === 'Aliado' &&
          result.pendingTutor.destination === 'castillo_shuffle'
        ) {
          const updatedActor = role === 'host' ? game.hostState : game.guestState;
          const updatedRival = role === 'host' ? game.guestState : game.hostState;
          const cemAllies = updatedActor.cementerio
            .map((c, idx) => ({ c, idx }))
            .filter(
              ({ c }) =>
                c.type === 'Aliado' && !isProtectedByElPoeta(c.name, updatedActor, updatedRival)
            );
          if (cemAllies.length > 0) {
            game.pendingChoice = {
              targetRole: role,
              choiceInfo: {
                title: `⚰️ ${card.name.toUpperCase()}`,
                cardName: card.name,
                description: result.pendingTutor.reason,
                options: cemAllies.map(({ c, idx }) => ({
                  id: `online_funeral_pick::${idx}::${c.id}`,
                  label: `${c.name} (${c.strength || 0} F · ${c.race || 'Sin Raza'})`,
                  description: `Barajar "${c.name}" desde tu Cementerio a tu Mazo Castillo.`,
                  icon: '⚰️',
                })),
                invokingCard: card,
              },
            };
          } else {
            game.logs.push(`⚰️ ${actorName} (${card.name}): No hay Aliados elegibles en su Cementerio.`);
          }
        } else if (result.pendingTutor && result.pendingTutor.filterName) {
          const updatedActor = role === 'host' ? game.hostState : game.guestState;
          const fn = result.pendingTutor.filterName.toUpperCase();
          const matching = updatedActor.castillo.filter((c) => c.name.toUpperCase().includes(fn));
          if (matching.length > 0) {
            game.pendingChoice = {
              targetRole: role,
              choiceInfo: {
                title: `🔍 ${card.name.toUpperCase()}`,
                cardName: card.name,
                description: result.pendingTutor.reason,
                options: [
                  {
                    id: `tutor_named_${matching[0].id}`,
                    label: `Buscar "${matching[0].name}" y ponerlo en tu mano`,
                    description: `Toma a "${matching[0].name}" de tu Mazo Castillo, ponlo en tu mano y baraja tu Mazo Castillo.`,
                    icon: '🔍',
                  },
                  {
                    id: 'tutor_skip',
                    label: 'No buscar (Omitir)',
                    description: 'Dejar el Mazo Castillo sin buscar.',
                    icon: '⏭️',
                  },
                ],
                invokingCard: card,
              },
            };
          } else {
            game.logs.push(`🔍 ${actorName} (${card.name}): No se encontró "${result.pendingTutor.filterName}" en su Mazo Castillo.`);
          }
        }

        updateAuras(game);
        if (checkCastleEmptyVictory(room, game)) return;

        if (isAtaqueAliento) {
          game.lastCombatDamage = undefined;
          if (!game.pendingChoice && openNextDestroySaveOrBaldwin(room, game)) {
            break;
          }
          advanceToFinalPhase(room, game, game.activeRole);
          break;
        }

        if (!game.pendingChoice && openNextDestroySaveOrBaldwin(room, game)) {
          break;
        }
        if (!game.pendingChoice && openNextCirculoStep(room, game, afterPlayAction)) {
          break;
        }

        const activeAttackerStateAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
        if (
          !game.pendingChoice &&
          (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
          (activeAttackerStateAfter.lineaAtaque || []).length === 0
        ) {
          game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
          advanceToFinalPhase(room, game, game.activeRole);
          break;
        }

        broadcastGameState(room, 'summon');
        break;
      }

      // 4. ACTIVATE IN-PLAY ABILITY
      case 'ACTIVATE_ABILITY': {
        if (game.pendingChoice || game.pendingTop4Reorder) return;
        const card: CardData = payload?.card;
        const instanceId: string = payload?.instanceId;
        if (!card || !instanceId) return;
        const activatedAlly = [...actorState.lineaDefensa, ...(actorState.lineaAtaque || [])].find(
          (a) => a.instanceId === instanceId
        );
        const activatedSupport = actorState.lineaApoyo.find((s) => s.instanceId === instanceId);
        if (activatedAlly?.abilityNegatedThisTurn || activatedSupport?.abilityNegatedThisTurn) {
          game.logs.push(`⚖️ La habilidad de "${card.name}" está anulada hasta el final del turno.`);
          broadcastGameState(room);
          return;
        }
        if (card.type === 'Oro' && areGoldAbilitiesDisabled(game.hostState, game.guestState)) {
          game.logs.push(`🪨 Stonehage: Todos los Oros en juego pierden sus habilidades.`);
          broadcastGameState(room);
          return;
        }
        const isTotemMaldito =
          card.name.toUpperCase().includes('TOTEM MALDITO') ||
          card.name.toUpperCase().includes('TÓTEM MALDITO');
        const isLasTresHermanas = isLasTresHermanasCard(card);
        const isMagoMerlin = isMagoMerlinCard(card);
        const canActivateInVigilia =
          isActorActive && game.phase === 'VIGILIA' && !isLasTresHermanas && !isMagoMerlin;
        const canActivateTotemResponse =
          isTotemMaldito &&
          !isActorActive &&
          game.phase === 'DECLARACION_BLOQUEO' &&
          (rivalState.lineaAtaque || []).length > 0;
        const canActivateHermanasGuerra =
          isLasTresHermanas &&
          game.phase === 'GUERRA_TALISMANES' &&
          game.talismansPriority === role;
        const canActivateMerlinGuerra =
          isMagoMerlin &&
          game.phase === 'GUERRA_TALISMANES' &&
          game.talismansPriority === role;
        if (isLasTresHermanas && !canActivateHermanasGuerra) {
          game.logs.push(`⚠️ "Las Tres Hermanas" solo puede activarse durante la Guerra de Talismanes con tu prioridad.`);
          broadcastGameState(room);
          return;
        }
        if (isMagoMerlin && !canActivateMerlinGuerra) {
          game.logs.push(`⚠️ "Mago Merlín" solo puede activarse durante la Guerra de Talismanes con tu prioridad.`);
          broadcastGameState(room);
          return;
        }
        if (!canActivateInVigilia && !canActivateTotemResponse && !canActivateHermanasGuerra && !canActivateMerlinGuerra) return;

        const maxUses = getMaxActivationsPerTurn(card);
        const used = game.abilitiesUsedThisTurn[instanceId] || 0;
        if (used >= maxUses) {
          game.logs.push(`⚠️ "${card.name}" ya utilizó su habilidad este turno (${used}/${maxUses}).`);
          broadcastGameState(room);
          return;
        }

        if (isMagoMerlin) {
          if (getEligibleGoldCards(actorState.oroCards).length < 3) {
            game.logs.push(
              `⚠️ Oro insuficiente: "Mago Merlín" requiere pagar 3 de Oro sin restricción (tienes ${getEligibleGoldCards(actorState.oroCards).length}).`
            );
            broadcastGameState(room);
            return;
          }
          const merlinTargets = getMagoMerlinTargets(actorState);
          if (merlinTargets.length === 0) {
            game.logs.push(`⚠️ ${actorName} (Mago Merlín): No tienes ningún Talismán en tu Cementerio ni en tu Mazo Castillo.`);
            broadcastGameState(room);
            return;
          }
          game.pendingChoice = {
            targetRole: role,
            activationInstanceId: instanceId,
            choiceInfo: {
              title: '🧙‍♂️ MAGO MERLÍN — BUSCAR TALISMÁN (3 🪙)',
              cardName: card.name,
              description:
                'Paga 3 de Oro y elige un Talismán de tu Mazo Castillo o Cementerio para ponerlo en tu mano:',
              options: [
                ...merlinTargets.map((t) => ({
                  id: t.optionId,
                  label: t.label,
                  description: t.description,
                  icon: '🔮',
                })),
                {
                  id: 'online_merlin_cancel',
                  label: 'Cancelar',
                  description: 'No pagar 3 de Oro y volver a la Guerra de Talismanes.',
                  icon: '✖️',
                },
              ],
              invokingCard: card,
            },
          };
          broadcastGameState(room, 'flick');
          return;
        }

        if (isSirBedivereCard(card)) {
          const rivalAllies = getSirBedivereRivalAllyPool(rivalState);
          if (rivalAllies.length === 0) {
            game.logs.push(`⚠️ ${actorName} (Sir Bedivere): El rival no tiene Aliados en su mazo/zonas para nombrar.`);
            broadcastGameState(room);
            return;
          }
          game.pendingChoice = {
            targetRole: role,
            activationInstanceId: instanceId,
            choiceInfo: getSirBedivereChoice(card, rivalState, instanceId),
          };
          broadcastGameState(room, 'flick');
          return;
        }

        const rivalRoleAct: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
        const talismansBlockedNow = Boolean(
          game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(actorState, rivalState)
        );
        const result = executeCardOnPlayAbility(card, actorState, rivalState, {
          isManualActivation: true,
          instanceId,
          chosenOptionId: payload?.chosenOptionId,
          isOnlineMultiplayer: true,
          talismansBlocked: talismansBlockedNow,
        });

        if (result.pendingChoice) {
          game.pendingChoice = {
            targetRole: role,
            choiceInfo: result.pendingChoice,
            activationInstanceId: instanceId,
          };
          broadcastGameState(room);
          return;
        }

        if (result.pendingTutor && result.pendingTutor.sourceZone === 'cementerio' && result.pendingTutor.targetOwner === 'cpu') {
          const candidates = rivalState.cementerio;
          if (candidates.length > 0) {
            game.pendingChoice = {
              targetRole: role,
              choiceInfo: {
                title: 'ATHA-UK: DESTERRAR CARTA DEL CEMENTERIO RIVAL',
                cardName: 'ATHA-UK',
                description: 'Selecciona qué carta del Cementerio rival deseas desterrar a la Zona de Destierro:',
                options: candidates.map((c, idx) => ({
                  id: `banish_${c.id}_${idx}`,
                  label: `${c.name} (${c.type}${c.strength ? ` - ${c.strength} F` : ''})`,
                  description: c.ability || c.flavorText || `Coste: ${c.cost} 🪙`,
                  icon: c.type === 'Aliado' ? '⚔️' : c.type === 'Talismán' ? '🔮' : c.type === 'Arma' ? '🗡️' : c.type === 'Tótem' ? '🗿' : '🪙',
                })),
                invokingCard: card,
              },
              activationInstanceId: instanceId,
            };
            if (role === 'host') {
              game.hostState = result.updatedPlayer;
              game.guestState = result.updatedRival;
            } else {
              game.guestState = result.updatedPlayer;
              game.hostState = result.updatedRival;
            }
            broadcastGameState(room);
            return;
          }
        }

        if (result.activatedSuccessfully) {
          game.abilitiesUsedThisTurn[instanceId] = used + 1;
        }

        if (result.logMessage) game.logs.push(result.logMessage);
        if (role === 'host') {
          game.hostState = result.updatedPlayer;
          game.guestState = result.updatedRival;
        } else {
          game.guestState = result.updatedPlayer;
          game.hostState = result.updatedRival;
        }

        if (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) {
          enqueueOnlineDestroySaves(
            game,
            result.destroyedCardsForSave.map((cand) => ({
              card: cand.card,
              ownerRole: cand.owner === 'player' ? role : rivalRoleAct,
              kind: cand.kind,
              deferredBaldwin: Boolean(cand.deferredBaldwinTrigger),
              afterAction: 'broadcast' as const,
            }))
          );
        }
        if (result.pendingTopCastilloReorder) {
          const reorderOwnerRole: 'host' | 'guest' =
            result.pendingTopCastilloReorder.owner === 'player' ? role : rivalRoleAct;
          game.pendingAfterSavesReorder = {
            targetRole: reorderOwnerRole,
            cards: result.pendingTopCastilloReorder.cards,
            allyName: result.pendingTopCastilloReorder.allyName,
            afterAction: 'broadcast',
          };
        }

        updateAuras(game);
        if (checkCastleEmptyVictory(room, game)) return;
        if (openNextDestroySaveOrBaldwin(room, game)) return;
        broadcastGameState(room, result.sound || 'flick');
        break;
      }

      case 'PAY_FERGUS_MILL': {
        if (!isActorActive || game.phase !== 'DECLARACION_ATAQUE') return;
        if (game.pendingChoice || game.pendingTop4Reorder) return;
        const targetInstanceId: string = payload?.instanceId || '';
        const ally = actorState.lineaDefensa.find((a) => a.instanceId === targetInstanceId);
        if (!ally || !isLordFergusCard(ally.card)) return;
        const hasEspadaLarga = (ally.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
        const attackOverridden = Boolean(ally.canAttackOverride || hasEspadaLarga);
        if ((!ally.canAttack && !attackOverridden) || ally.abilityNegatedThisTurn || ally.fergusMillPaidThisTurn) return;
        if (actorState.castillo.length < 3) {
          game.logs.push(`⚠️ ${actorName} no tiene 3 cartas en su Mazo Castillo para botar por Lord Fergus Macloud.`);
          broadcastGameState(room);
          return;
        }
        const milled = actorState.castillo.slice(0, 3);
        actorState.castillo = actorState.castillo.slice(3);
        actorState.cementerio = [...actorState.cementerio, ...milled];
        actorState.lineaDefensa = actorState.lineaDefensa.map((a) =>
          a.instanceId === targetInstanceId ? { ...a, fergusMillPaidThisTurn: true } : a
        );
        const rawSelected: string[] = Array.isArray(payload?.currentSelectedIds)
          ? payload.currentSelectedIds
          : game.selectedAttackerIds || [];
        const validIds = new Set(actorState.lineaDefensa.map((a) => a.instanceId));
        const nextSelected = Array.from(new Set([...rawSelected.filter((id) => validIds.has(id)), targetInstanceId]));
        game.selectedAttackerIds = nextSelected;
        game.logs.push(
          `🏰 ${actorName} (Lord Fergus Macloud): Bota 3 cartas de su Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) al Cementerio para poder declararlo atacante este turno.`
        );
        updateAuras(game);
        if (checkCastleEmptyVictory(room, game)) return;
        broadcastGameState(room, 'shield');
        break;
      }

      // 5. RESOLVE PENDING CHOICE (e.g. Dragón de Plata, Misil Mágico, Atha-Uk, etc.)
      case 'RESOLVE_CHOICE': {
        const optionId: string = payload?.optionId;
        if (!game.pendingChoice || game.pendingChoice.targetRole !== role) return;

        const invokingCard = game.pendingChoice.choiceInfo.invokingCard;
        const actInstanceId = game.pendingChoice.activationInstanceId;
        game.pendingChoice = undefined;

        if (optionId === 'hijas_caldero_extra_turn') {
          if (role === game.activeRole && canTriggerHijasDelCalderoExtraTurn(actorState)) {
            const res = banishThreeHijasDelCaldero(actorState);
            if (role === 'host') game.hostState = res.updatedState;
            else game.guestState = res.updatedState;
            if (res.logMessage) game.logs.push(`${actorName} — ${res.logMessage}`);
            updateAuras(game);
            advanceToFinalPhase(room, game, role, { skipCalderoCheck: true, grantExtraTurn: true });
            return;
          }
          advanceToFinalPhase(room, game, role, { skipCalderoCheck: true, grantExtraTurn: false });
          return;
        }

        if (optionId === 'hijas_caldero_skip') {
          game.logs.push(`🏺 ${actorName}: Conserva sus 3 Hijas del Caldero en juego y finaliza el turno.`);
          advanceToFinalPhase(room, game, role, { skipCalderoCheck: true, grantExtraTurn: false });
          return;
        }

        if (optionId === 'tutor_skip') {
          game.logs.push(`⏭️ ${actorName} decidió no buscar con "${invokingCard.name}".`);
          broadcastGameState(room);
          return;
        }

        if (optionId && optionId.startsWith('tutor_named_')) {
          const targetId = optionId.replace('tutor_named_', '');
          const found = actorState.castillo.find((c) => c.id === targetId);
          if (found) {
            actorState.castillo = actorState.castillo
              .filter((c) => c.id !== found.id)
              .sort(() => Math.random() - 0.5);
            actorState.mano = [...actorState.mano, found];
            game.logs.push(`🔍 ${actorName} (${invokingCard.name}): Busca "${found.name}" en su Mazo Castillo y lo pone en su mano.`);
          }
          updateAuras(game);
          broadcastGameState(room, 'summon');
          return;
        }

        if (optionId && optionId.startsWith('banish_')) {
          const cardId = optionId.split('_')[1];
          const targetCard = rivalState.cementerio.find((c) => c.id === cardId);
          if (targetCard) {
            rivalState.cementerio = rivalState.cementerio.filter((c) => c.id !== targetCard.id);
            rivalState.destierro.push(targetCard);
            game.logs.push(`🔥 ${actorName} usa a Atha-Uk para desterrar a "${targetCard.name}" del Cementerio rival.`);
            if (actInstanceId) {
              game.abilitiesUsedThisTurn[actInstanceId] = (game.abilitiesUsedThisTurn[actInstanceId] || 0) + 1;
            }
            updateAuras(game);
            broadcastGameState(room, 'damage');
            return;
          }
        }

        if (optionId && optionId.startsWith('online_gawein_banish_confirm_')) {
          const allyId = optionId.replace('online_gawein_banish_confirm_', '');
          const res = resolveSirGaweinBanish(allyId, actorState, rivalState);
          if (role === 'host') {
            game.hostState = res.updatedPlayer;
            game.guestState = res.updatedRival;
          } else {
            game.guestState = res.updatedPlayer;
            game.hostState = res.updatedRival;
          }
          if (res.banishedAlly) {
            game.talismansBlockedThisTurn = true;
          }
          if (res.logMessages.length > 0) game.logs.push(...res.logMessages);
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;

          const activeAttackerStateAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
            (activeAttackerStateAfter.lineaAtaque || []).length === 0
          ) {
            game.talismanWarConsultQueue = undefined;
            game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            return;
          }
          if (!openNextTalismanWarConsult(room, game)) {
            broadcastGameState(room, 'shield');
          }
          return;
        }

        if (optionId && optionId.startsWith('online_gawein_banish_decline_')) {
          game.logs.push(`🛡️ ${actorName} decide mantener a Sir Gawein en juego durante esta Guerra de Talismanes.`);
          if (!openNextTalismanWarConsult(room, game)) {
            broadcastGameState(room, 'flick');
          }
          return;
        }

        if (optionId && optionId.startsWith('online_cornelius_banish_confirm_')) {
          const corneliusId = optionId.replace('online_cornelius_banish_confirm_', '');
          const cornelius = [...actorState.lineaDefensa, ...(actorState.lineaAtaque || [])].find(
            (a) => a.instanceId === corneliusId
          );
          if (cornelius) {
            const eligibleTargets = getCorneliusEligibleTargets(cornelius, rivalState);
            if (eligibleTargets.length === 0) {
              const res = resolveCorneliusBanishAndDestroy(corneliusId, null, actorState, rivalState);
              if (role === 'host') {
                game.hostState = res.updatedPlayer;
                game.guestState = res.updatedRival;
              } else {
                game.guestState = res.updatedPlayer;
                game.hostState = res.updatedRival;
              }
              if (res.logMessages.length > 0) game.logs.push(...res.logMessages);
              updateAuras(game);
              if (checkCastleEmptyVictory(room, game)) return;
              if (!openNextTalismanWarConsult(room, game)) {
                broadcastGameState(room, 'damage');
              }
              return;
            }

            game.pendingChoice = {
              targetRole: role,
              activationInstanceId: corneliusId,
              choiceInfo: {
                title: `⚔️ CORNELIUS DE YORK (${cornelius.currentStrength} F): DESTRUIR ALIADO`,
                cardName: cornelius.card.name,
                description: `Selecciona un Aliado enemigo de fuerza igual o menor a ${cornelius.currentStrength} F para destruirlo:`,
                options: eligibleTargets.map((t) => ({
                  id: `online_cornelius_kill::${cornelius.instanceId}::${t.ally.instanceId}`,
                  label: `${t.ally.card.name} (${t.ally.currentStrength} F — ${t.ally.card.race || 'Sin Raza'})`,
                  description: `En ${t.zone === 'ataque' ? 'Línea de Ataque' : 'Línea de Defensa'} rival. Será destruido al Cementerio.`,
                  icon: '💀',
                })),
                invokingCard: cornelius.card,
              },
            };
            broadcastGameState(room, 'flick');
            return;
          }
        }

        if (optionId && optionId.startsWith('online_cornelius_banish_decline_')) {
          game.logs.push(`🛡️ ${actorName} decide mantener a Cornelius de York en juego.`);
          if (!openNextTalismanWarConsult(room, game)) {
            broadcastGameState(room, 'flick');
          }
          return;
        }

        if (optionId === 'online_santo_grial_save' || optionId === 'online_santo_grial_skip') {
          const head = game.pendingDestroySaves?.shift();
          if (head) {
            const rivalRoleGrial: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
            if (optionId === 'online_santo_grial_save') {
              const saveRes = resolveSantoGrialSaveCard(head.card, actorState, rivalState, {
                holderRole: role,
                otherRole: rivalRoleGrial,
              });
              let nextHolder = saveRes.updatedHolder;
              let nextOther = saveRes.updatedOther || rivalState;
              if (saveRes.saved && game.phase === 'GUERRA_TALISMANES') {
                nextHolder.talismansPlayedInWarThisTurn = (nextHolder.talismansPlayedInWarThisTurn || 0) + 1;
                const armRes = applyArmaduraDelSolOnTalismanWarPlay(nextHolder, nextOther);
                nextHolder = armRes.updatedSideA;
                nextOther = armRes.updatedSideB;
                if (armRes.logMessages.length > 0) game.logs.push(...armRes.logMessages);
              }
              if (saveRes.saved && invokingCard) {
                const celtaSaveRes = applyTotemCeltaMillOnPlay(invokingCard, nextHolder, nextOther, {
                  moverLabel: actorName,
                });
                if (celtaSaveRes.triggeringTotems > 0) {
                  nextHolder = celtaSaveRes.updatedMover;
                  game.logs.push(...celtaSaveRes.logMessages);
                }
              }
              if (role === 'host') {
                game.hostState = nextHolder;
                game.guestState = nextOther;
              } else {
                game.guestState = nextHolder;
                game.hostState = nextOther;
              }
              game.logs.push(saveRes.logMessage);
            } else {
              game.logs.push(`⏭️ ${actorName} decide no jugar Santo Grial para salvar "${head.card.name}".`);
              if (head.deferredBaldwin && actorState.castillo.length > 0) {
                const topCount = Math.min(3, actorState.castillo.length);
                game.pendingTop4Reorder = {
                  targetRole: role,
                  cards: actorState.castillo.slice(0, topCount),
                  allyInstanceId: '',
                  allyName: head.card.name,
                  sourceKind: 'baldwin',
                  afterAction: head.afterAction,
                };
                game.logs.push(
                  `📜 Sir Baldwin es destruido: ${actorName} puede ver las ${topCount} carta(s) superiores de su Mazo Castillo y ordenarlas.`
                );
                broadcastGameState(room, 'flick');
                return;
              }
            }
            updateAuras(game);
            if (checkCastleEmptyVictory(room, game)) return;
            if (openNextDestroySaveOrBaldwin(room, game)) return;
            finishPendingPostDestroyAction(room, game, head.afterAction);
            return;
          }
        }

        if (optionId && optionId.startsWith('online_cornelius_kill::')) {
          const parts = optionId.split('::');
          const corneliusId = parts[1];
          const targetAllyId = parts[2];
          const rivalRoleCorn: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
          const res = resolveCorneliusBanishAndDestroy(corneliusId, targetAllyId, actorState, rivalState, {
            suppressBaldwinOnTarget: true,
            treatCpuAsHuman: true,
            talismansBlocked: game.talismansBlockedThisTurn,
          });
          if (role === 'host') {
            game.hostState = res.updatedPlayer;
            game.guestState = res.updatedRival;
          } else {
            game.guestState = res.updatedPlayer;
            game.hostState = res.updatedRival;
          }
          if (res.logMessages.length > 0) game.logs.push(...res.logMessages);
          if (res.saveCandidate) {
            enqueueOnlineDestroySaves(game, [
              {
                card: res.saveCandidate.card,
                ownerRole: rivalRoleCorn,
                kind: res.saveCandidate.kind,
                deferredBaldwin: isSirBaldwinCard(res.saveCandidate.card),
                afterAction: 'continue_consult',
              },
            ]);
          }
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (openNextDestroySaveOrBaldwin(room, game)) return;
          finishPendingPostDestroyAction(room, game, 'continue_consult');
          return;
        }

        if (optionId && optionId.startsWith('online_funeral_pick::')) {
          const parts = optionId.split('::');
          const idxHint = Number(parts[1]);
          const cardIdHint = parts[2];
          let targetIdx =
            !Number.isNaN(idxHint) &&
            idxHint >= 0 &&
            idxHint < actorState.cementerio.length &&
            actorState.cementerio[idxHint].id === cardIdHint &&
            actorState.cementerio[idxHint].type === 'Aliado'
              ? idxHint
              : actorState.cementerio.findIndex((c) => c.id === cardIdHint && c.type === 'Aliado');

          if (targetIdx !== -1) {
            const picked = actorState.cementerio[targetIdx];
            if (isProtectedByElPoeta(picked.name, actorState, rivalState)) {
              game.logs.push(`🛡️ El Poeta protege a "${picked.name}": no puede ser barajado en el Mazo Castillo.`);
            } else {
              actorState.cementerio.splice(targetIdx, 1);
              actorState.castillo = shuffleDeck([...actorState.castillo, picked]);
              game.logs.push(
                `⚰️ ${actorName} (${invokingCard.name}): Elige a "${picked.name}" de su Cementerio y lo baraja en su Mazo Castillo.`
              );
            }
          }
          updateAuras(game);
          broadcastGameState(room, 'summon');
          return;
        }

        if (optionId && optionId.startsWith('online_juicio_pick::')) {
          const targetId = optionId.slice('online_juicio_pick::'.length);
          const destroyRes = destroyJuicioDeDiosTarget(targetId, actorState, rivalState, role, {
            suppressBaldwin: true,
            talismansBlocked: game.talismansBlockedThisTurn,
          });
          if (role === 'host') {
            game.hostState = destroyRes.updatedOwner;
            game.guestState = destroyRes.updatedRival;
          } else {
            game.guestState = destroyRes.updatedOwner;
            game.hostState = destroyRes.updatedRival;
          }
          if (destroyRes.destroyedCard) {
            game.logs.push(`⚖️ El Juicio de Dios (${actorName}): Destruye "${destroyRes.destroyedCard.name}".`);
          }
          if (destroyRes.logMessages.length > 0) game.logs.push(...destroyRes.logMessages);
          if (destroyRes.destroyedWasWyvern && invokingCard) {
            for (const st of [game.hostState, game.guestState]) {
              const revIdx = [...st.cementerio]
                .reverse()
                .findIndex((c) => c.id === invokingCard.id || (c.number === invokingCard.number && c.name === invokingCard.name));
              if (revIdx !== -1) {
                const realIdx = st.cementerio.length - 1 - revIdx;
                const removed = st.cementerio.splice(realIdx, 1)[0];
                st.destierro.push(removed);
                game.logs.push(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
                break;
              }
            }
          }

          if (game.pendingJuicioQueue && game.pendingJuicioQueue.length > 0) {
            game.pendingJuicioQueue[0].remaining -= 1;
            if (game.pendingJuicioQueue[0].remaining <= 0) {
              game.pendingJuicioQueue.shift();
            }
          }

          if (destroyRes.saveCandidate) {
            enqueueOnlineDestroySaves(game, [
              {
                card: destroyRes.saveCandidate.card,
                ownerRole: role,
                kind: destroyRes.saveCandidate.kind,
                deferredBaldwin: destroyRes.saveCandidate.kind === 'ally' && isSirBaldwinCard(destroyRes.saveCandidate.card),
                afterAction: 'continue_juicio',
              },
            ]);
          }

          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (openNextDestroySaveOrBaldwin(room, game)) return;
          if (openNextJuicioStep(room, game)) return;

          const activeAttackerStateAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
            (activeAttackerStateAfter.lineaAtaque || []).length === 0
          ) {
            game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            return;
          }
          broadcastGameState(room, 'damage');
          return;
        }

        if (optionId === 'online_merlin_cancel') {
          game.logs.push(`✖️ ${actorName} canceló la activación de Mago Merlín.`);
          broadcastGameState(room);
          return;
        }

        if (optionId === 'bedivere_cancel') {
          game.logs.push(`✖️ ${actorName} canceló la activación de Sir Bedivere.`);
          broadcastGameState(room);
          return;
        }

        if (optionId && optionId.startsWith('bedivere_pick::')) {
          const rivalNameBedivere = role === 'host' ? (room.guest?.name || 'el rival') : room.host.name;
          const bedRes = resolveSirBedivereGuess(optionId, actorState, rivalState, {
            controllerRole: role,
            controllerName: actorName,
            rivalName: rivalNameBedivere,
            triggerBasoon: true,
          });
          if (actInstanceId && bedRes.resolved) {
            game.abilitiesUsedThisTurn[actInstanceId] = (game.abilitiesUsedThisTurn[actInstanceId] || 0) + 1;
          }
          if (role === 'host') {
            game.hostState = bedRes.updatedController;
            game.guestState = bedRes.updatedRival;
          } else {
            game.guestState = bedRes.updatedController;
            game.hostState = bedRes.updatedRival;
          }
          if (bedRes.logMessages.length > 0) game.logs.push(...bedRes.logMessages);
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          broadcastGameState(room, bedRes.found ? 'summon' : 'flick');
          return;
        }

        if (optionId && optionId.startsWith('online_merlin_pick::')) {
          const merlinRes = resolveMagoMerlinPick(optionId, actorState, rivalState);
          if (actInstanceId && merlinRes.success) {
            game.abilitiesUsedThisTurn[actInstanceId] = (game.abilitiesUsedThisTurn[actInstanceId] || 0) + 1;
          }
          if (role === 'host') {
            game.hostState = merlinRes.updatedActor;
            game.guestState = merlinRes.updatedRival;
          } else {
            game.guestState = merlinRes.updatedActor;
            game.hostState = merlinRes.updatedRival;
          }
          if (merlinRes.logMessages.length > 0) game.logs.push(...merlinRes.logMessages);
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (merlinRes.success && game.phase === 'GUERRA_TALISMANES') {
            game.talismansConsecutivePasses = 0;
            game.talismansPriority = role === 'host' ? 'guest' : 'host';
          }
          broadcastGameState(room, merlinRes.success ? 'flick' : 'shield');
          return;
        }

        if (optionId && optionId.startsWith('tres_hermanas_bounce::')) {
          const rivalRoleHerm: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
          const bounceRes = resolveTresHermanasBounce(optionId, actorState, rivalState, {
            actorRole: role,
            rivalRole: rivalRoleHerm,
          });
          if (actInstanceId && bounceRes.success) {
            game.abilitiesUsedThisTurn[actInstanceId] = (game.abilitiesUsedThisTurn[actInstanceId] || 0) + 1;
          }
          if (role === 'host') {
            game.hostState = bounceRes.updatedActor;
            game.guestState = bounceRes.updatedRival;
          } else {
            game.guestState = bounceRes.updatedActor;
            game.hostState = bounceRes.updatedRival;
          }
          if (bounceRes.logMessages.length > 0) game.logs.push(...bounceRes.logMessages);

          if (bounceRes.bouncedAlly) {
            const bouncedId = bounceRes.bouncedAlly.instanceId;
            const cleanedBlocks: Record<string, string> = {};
            Object.entries(game.blockAssignments || {}).forEach(([atkId, blkId]) => {
              if (atkId !== bouncedId && blkId !== bouncedId) {
                cleanedBlocks[atkId] = blkId;
              }
            });
            game.blockAssignments = cleanedBlocks;
          }

          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;

          const activeAttackerStateAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            game.phase === 'GUERRA_TALISMANES' &&
            (activeAttackerStateAfter.lineaAtaque || []).length === 0
          ) {
            game.logs.push(`⚔️ No quedan Aliados atacantes tras regresar a la mano. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            return;
          }

          if (bounceRes.success && game.phase === 'GUERRA_TALISMANES') {
            game.talismansConsecutivePasses = 0;
            game.talismansPriority = role === 'host' ? 'guest' : 'host';
          }
          broadcastGameState(room, 'flick');
          return;
        }

        if (optionId && optionId.startsWith('online_bossus_banish::')) {
          const parts = optionId.split('::');
          const idxHint = Number(parts[2]);
          const cardIdHint = parts[3];
          const res = banishCementerioCardForBossus(actorState, idxHint, cardIdHint);
          if (role === 'host') {
            game.hostState = res.updatedState;
          } else {
            game.guestState = res.updatedState;
          }
          if (res.banishedCard) {
            game.logs.push(
              `🗿 Tótem de Bossus: ${actorName} destierra "${res.banishedCard.name}" de su Cementerio a la Zona de Destierro.`
            );
          }
          if (game.pendingBossusQueue && game.pendingBossusQueue.length > 0) {
            game.pendingBossusQueue[0].remaining -= 1;
            if (game.pendingBossusQueue[0].remaining <= 0) {
              game.pendingBossusQueue.shift();
            }
          }
          updateAuras(game);
          if (openNextBossusStep(room, game)) return;
          broadcastGameState(room, 'flick');
          return;
        }

        if (optionId && optionId.startsWith('online_dragon_bronce_pick::')) {
          const parts = optionId.split('::');
          const atkId = parts[1];
          const blkId = parts[2];
          const atk = (actorState.lineaAtaque || []).find((a) => a.instanceId === atkId);
          const blk = rivalState.lineaDefensa.find((b) => b.instanceId === blkId);
          if (atk && blk && !blk.cannotDefend) {
            game.forcedBlockAssignments = {
              ...(game.forcedBlockAssignments || {}),
              [atkId]: blkId,
            };
            game.blockAssignments = {
              ...(game.blockAssignments || {}),
              [atkId]: blkId,
            };
            game.logs.push(
              `🐉 Dragón de Bronce: ${actorName} elige que "${blk.card.name}" (${blk.currentStrength} F) bloquee obligatoriamente a "${atk.card.name}".`
            );
          }
          if (
            game.pendingDragonDeBronceQueue &&
            game.pendingDragonDeBronceQueue.length > 0 &&
            game.pendingDragonDeBronceQueue[0].attackerInstanceId === atkId
          ) {
            game.pendingDragonDeBronceQueue.shift();
          }
          if (openNextDragonDeBronceStep(room, game)) return;
          broadcastGameState(room, 'shield');
          return;
        }

        if (optionId === 'online_totem_runas_skip') {
          game.logs.push(`⏭️ ${actorName} decide no activar Tótem de Runas Élficas en este ataque.`);
          if (openNextDragonDeBronceStep(room, game)) return;
          broadcastGameState(room, 'shield');
          return;
        }

        if (optionId && optionId.startsWith('online_totem_runas_pick::')) {
          const parts = optionId.split('::');
          const totemId = parts[1];
          const targetAllyId = parts[2];
          const targetIdx = rivalState.lineaDefensa.findIndex((a) => a.instanceId === targetAllyId);
          if (targetIdx !== -1) {
            const stolen = rivalState.lineaDefensa[targetIdx];
            rivalState.lineaDefensa.splice(targetIdx, 1);
            const attackingCopy: AllyInPlay = {
              ...stolen,
              exhausted: false,
              hasAttackedThisTurn: true,
              forcedAttackOriginalOwner: rivalState.id,
            };
            actorState.lineaAtaque = [...(actorState.lineaAtaque || []), attackingCopy];
            if (totemId) {
              game.abilitiesUsedThisTurn[totemId] = (game.abilitiesUsedThisTurn[totemId] || 0) + 1;
            }
            if (isDragonDeBronceCard(attackingCopy.card) && !attackingCopy.abilityNegatedThisTurn) {
              game.pendingDragonDeBronceQueue = [
                ...(game.pendingDragonDeBronceQueue || []),
                { attackerInstanceId: attackingCopy.instanceId, controllerRole: role },
              ];
            }
            game.logs.push(
              `🗿 ${actorName} (Tótem de Runas Élficas): Recluta a "${attackingCopy.card.name}" (${attackingCopy.currentStrength} F) desde la Línea de Defensa rival para que ataque junto a sus Aliados (regresará al final del turno si no es destruido).`
            );
            updateAuras(game);
          }
          if (openNextDragonDeBronceStep(room, game)) return;
          broadcastGameState(room, 'shield');
          return;
        }

        if (optionId && optionId.startsWith('online_circulo_keep::')) {
          const parts = optionId.split('::');
          const sideId = parts[1];
          const keepKey = parts.slice(2).join('::');
          const afterAct: 'broadcast' | 'advance_final' | 'check_combat_end' =
            game.pendingCirculoAfterAction ||
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES'
              ? 'check_combat_end'
              : 'broadcast');
          const groups = getDuplicateNonGoldGroupsForSide(actorState, rivalState);
          const targetGrp = groups.find((g) => g.sideId === sideId) || groups[0];
          if (targetGrp) {
            const res = resolveCirculoEternoDuplicateGroup(keepKey, targetGrp, actorState, rivalState, {
              ownerLabel: actorName,
              suppressBaldwinForAllies: true,
              treatCpuAsHuman: true,
            });
            if (role === 'host') {
              game.hostState = res.updatedSideA;
              game.guestState = res.updatedSideB;
            } else {
              game.guestState = res.updatedSideA;
              game.hostState = res.updatedSideB;
            }
            if (res.logMessages.length > 0) game.logs.push(...res.logMessages);
            if (res.destroyedForSave.length > 0) {
              enqueueOnlineDestroySaves(
                game,
                res.destroyedForSave.map((d) => ({
                  card: d.card,
                  ownerRole: d.owner === game.hostState.id ? 'host' : 'guest',
                  kind: d.kind === 'weapon' ? 'attachedWeapon' : d.kind,
                  deferredBaldwin: d.kind === 'ally' && isSirBaldwinCard(d.card),
                  afterAction: afterAct,
                }))
              );
            }
          }
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (openNextDestroySaveOrBaldwin(room, game)) return;
          if (openNextCirculoStep(room, game, afterAct)) return;
          finishPendingPostDestroyAction(room, game, afterAct);
          return;
        }

        if (optionId && optionId.startsWith('online_talisman_celta_pick::')) {
          const targetAllyId = optionId.slice('online_talisman_celta_pick::'.length);
          const talismansBlockedNow = Boolean(
            game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(actorState, rivalState)
          );
          const dRes = destroyTalismanCeltaTarget(targetAllyId, actorState, rivalState, role, {
            suppressBaldwin: true,
            talismansBlocked: talismansBlockedNow,
          });
          if (role === 'host') {
            game.hostState = dRes.updatedOwner;
            game.guestState = dRes.updatedCaster;
          } else {
            game.guestState = dRes.updatedOwner;
            game.hostState = dRes.updatedCaster;
          }
          if (dRes.destroyedCard) {
            game.logs.push(`🔮 Talismán Celta: ${actorName} elige y destruye a "${dRes.destroyedCard.name}".`);
          }
          if (dRes.logMessages.length > 0) game.logs.push(...dRes.logMessages);
          if (dRes.destroyedWasWyvern && invokingCard) {
            const casterState = role === 'host' ? game.guestState : game.hostState;
            const revIdx = [...casterState.cementerio]
              .reverse()
              .findIndex((c) => c.id === invokingCard.id || (c.number === invokingCard.number && c.name === invokingCard.name));
            if (revIdx !== -1) {
              const realIdx = casterState.cementerio.length - 1 - revIdx;
              const removed = casterState.cementerio.splice(realIdx, 1)[0];
              casterState.destierro.push(removed);
              game.logs.push(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
            }
          }
          const combatCheckAction: 'check_combat_end' | 'broadcast' =
            game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES'
              ? 'check_combat_end'
              : 'broadcast';
          if (dRes.saveCandidate) {
            enqueueOnlineDestroySaves(game, [
              {
                card: dRes.saveCandidate.card,
                ownerRole: role,
                kind: dRes.saveCandidate.kind,
                deferredBaldwin: isSirBaldwinCard(dRes.saveCandidate.card),
                afterAction: combatCheckAction,
              },
            ]);
          }
          updateAuras(game);
          if (checkCastleEmptyVictory(room, game)) return;
          if (openNextDestroySaveOrBaldwin(room, game)) return;
          const activeAttackerAfter = game.activeRole === 'host' ? game.hostState : game.guestState;
          if (
            (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
            (activeAttackerAfter.lineaAtaque || []).length === 0
          ) {
            game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
            advanceToFinalPhase(room, game, game.activeRole);
            return;
          }
          broadcastGameState(room, 'damage');
          return;
        }

        const rivalRoleChoice: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
        const result = executeCardOnPlayAbility(invokingCard, actorState, rivalState, {
          chosenOptionId: optionId,
          instanceId: actInstanceId,
          isManualActivation: Boolean(actInstanceId),
          isOnlineMultiplayer: true,
          talismansBlocked: Boolean(game.talismansBlockedThisTurn || areTalismansBlockedThisTurn(actorState, rivalState)),
        });

        if (actInstanceId && result.activatedSuccessfully) {
          game.abilitiesUsedThisTurn[actInstanceId] = (game.abilitiesUsedThisTurn[actInstanceId] || 0) + 1;
        }

        if (result.logMessage) game.logs.push(result.logMessage);
        if (role === 'host') {
          game.hostState = result.updatedPlayer;
          game.guestState = result.updatedRival;
        } else {
          game.guestState = result.updatedPlayer;
          game.hostState = result.updatedRival;
        }

        if (
          optionId &&
          (optionId.startsWith('favor_corte::ally::') || optionId.startsWith('yermo_pick::')) &&
          result.activatedSuccessfully
        ) {
          const parts = optionId.split('::');
          const bouncedId = optionId.startsWith('favor_corte::ally::') ? parts[3] : parts[2];
          if (bouncedId) {
            const cleanedBlocks: Record<string, string> = {};
            Object.entries(game.blockAssignments || {}).forEach(([atkId, blkId]) => {
              if (atkId !== bouncedId && blkId !== bouncedId) {
                cleanedBlocks[atkId] = blkId;
              }
            });
            game.blockAssignments = cleanedBlocks;
          }
        }

        if (result.banishSourceCardForWyvern && invokingCard) {
          const casterState = role === 'host' ? game.hostState : game.guestState;
          const revIdx = [...casterState.cementerio]
            .reverse()
            .findIndex((c) => c.id === invokingCard.id || (c.number === invokingCard.number && c.name === invokingCard.name));
          if (revIdx !== -1) {
            const realIdx = casterState.cementerio.length - 1 - revIdx;
            const removed = casterState.cementerio.splice(realIdx, 1)[0];
            casterState.destierro.push(removed);
            game.logs.push(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
          } else {
            const supIdx = casterState.lineaApoyo.findIndex((s) => s.card.id === invokingCard.id);
            if (supIdx !== -1) {
              const removedSup = casterState.lineaApoyo.splice(supIdx, 1)[0];
              casterState.destierro.push(removedSup.card);
              game.logs.push(`🌀 Wyvern: "${removedSup.card.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
            }
          }
        }

        if (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) {
          enqueueOnlineDestroySaves(
            game,
            result.destroyedCardsForSave.map((cand) => ({
              card: cand.card,
              ownerRole: cand.owner === 'player' ? role : rivalRoleChoice,
              kind: cand.kind,
              deferredBaldwin: Boolean(cand.deferredBaldwinTrigger),
              afterAction:
                game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES'
                  ? ('check_combat_end' as const)
                  : ('broadcast' as const),
            }))
          );
        }
        if (result.pendingTopCastilloReorder) {
          const reorderOwnerRole: 'host' | 'guest' =
            result.pendingTopCastilloReorder.owner === 'player' ? role : rivalRoleChoice;
          game.pendingAfterSavesReorder = {
            targetRole: reorderOwnerRole,
            cards: result.pendingTopCastilloReorder.cards,
            allyName: result.pendingTopCastilloReorder.allyName,
            afterAction:
              game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES'
                ? 'check_combat_end'
                : 'broadcast',
          };
        }

        // Tótem Maldito: Auto-assign forced blocker against an unblocked rival attacker during DECLARACION_BLOQUEO
        if (
          optionId &&
          optionId.startsWith('totem_maldito_pick_') &&
          game.phase === 'DECLARACION_BLOQUEO' &&
          role !== game.activeRole
        ) {
          const forcedBlockerId = optionId.replace('totem_maldito_pick_', '');
          const updatedRival = role === 'host' ? game.guestState : game.hostState;
          const updatedDef = role === 'host' ? game.hostState : game.guestState;
          const forcedAlly = updatedDef.lineaDefensa.find((a) => a.instanceId === forcedBlockerId);
          const unblockedAtk =
            (updatedRival.lineaAtaque || []).find((atk) => !game.blockAssignments[atk.instanceId]) ||
            (updatedRival.lineaAtaque || [])[0];
          if (forcedAlly && unblockedAtk) {
            game.blockAssignments = {
              ...game.blockAssignments,
              [unblockedAtk.instanceId]: forcedAlly.instanceId,
            };
            game.logs.push(
              `🛡️ Tótem Maldito: "${forcedAlly.card.name}" queda asignado para bloquear a "${unblockedAtk.card.name}".`
            );
          }
        }

        updateAuras(game);
        if (checkCastleEmptyVictory(room, game)) return;
        if (openNextDestroySaveOrBaldwin(room, game)) return;
        const activeAttackersCheck = game.activeRole === 'host' ? game.hostState : game.guestState;
        if (
          (game.phase === 'DECLARACION_BLOQUEO' || game.phase === 'GUERRA_TALISMANES') &&
          (activeAttackersCheck.lineaAtaque || []).length === 0
        ) {
          game.logs.push(`⚔️ No quedan Aliados atacantes en Batalla Mitológica. Fin del combate.`);
          advanceToFinalPhase(room, game, game.activeRole);
          return;
        }
        broadcastGameState(room, result.sound || 'flick');
        break;
      }

      // 5b. SUMMON PIQUEROS FROM GRAVEYARD DURING VIGILIA
      case 'SUMMON_FROM_GRAVEYARD': {
        if (!isActorActive || game.phase !== 'VIGILIA') return;
        const graveCardId: string = payload?.card?.id || payload?.cardId;
        if (!graveCardId) return;
        const targetGraveCard = actorState.cementerio.find((c) => c.id === graveCardId);
        if (
          targetGraveCard &&
          isCardEffectivelyUnique(targetGraveCard, actorState, rivalState) &&
          hasDuplicateCopyInPlayForSide(targetGraveCard, actorState, rivalState)
        ) {
          game.logs.push(
            isCirculoEternoInPlay(actorState, rivalState)
              ? `⭕ El Círculo Eterno: "${targetGraveCard.name}" se considera Carta Única y ya tienes una copia en juego.`
              : `⚠️ "${targetGraveCard.name}" es Carta Única y ya tienes una copia en juego.`
          );
          broadcastGameState(room);
          return;
        }
        const summonRes = summonPiquerosFromGraveyard(graveCardId, actorState, rivalState);
        if (!summonRes.success) {
          game.logs.push(`⚠️ ${summonRes.logMessage}`);
          broadcastGameState(room);
          return;
        }
        if (role === 'host') {
          game.hostState = summonRes.updatedActor;
        } else {
          game.guestState = summonRes.updatedActor;
        }
        game.logs.push(`⚔️ ${actorName}: ${summonRes.logMessage}`);
        updateAuras(game);
        broadcastGameState(room, 'summon');
        break;
      }

      // 6. SURRENDER / CONCEDE
      case 'SURRENDER': {
        const winnerRole = role === 'host' ? 'guest' : 'host';
        game.logs.push(`🏳️ ${actorName} se ha rendido. ¡Victoria para ${winnerRole === 'host' ? room.host.name : room.guest?.name}!`);
        finalizeOnlineDuel(room, winnerRole);
        broadcastGameState(room, 'victory');
        break;
      }

      // 7. REMATCH
      case 'REMATCH': {
        if (room.wagerEnabled) {
          room.host.ready = false;
          room.host.wagerCardNumber = undefined;
          if (room.guest) {
            room.guest.ready = false;
            room.guest.wagerCardNumber = undefined;
          }
          room.wagerSettled = false;
          room.gameState = undefined;
          room.status = 'ready';
          room.chatMessages.push({
            id: `sys_${Date.now()}`,
            senderRole: 'system',
            senderName: 'Sistema',
            message: '⚔️ Revancha solicitada en Modo Apuesta: seleccionen su nueva carta a apostar en la sala.',
            timestamp: Date.now(),
          });
          broadcastToRoom(room, {
            type: 'REMATCH_TO_LOBBY',
            room: getSanitizedRoomSummary(room),
            chatMessages: room.chatMessages.slice(-50),
          });
        } else {
          startOnlineDuel(room);
        }
        break;
      }
      // 8. RESOLVE TOP CASTILLO REORDER (Caballo de Batalla Top-4 / Sir Baldwin Top-3)
      case 'RESOLVE_TOP4_REORDER': {
        if (!game.pendingTop4Reorder || game.pendingTop4Reorder.targetRole !== role) return;
        const pending = game.pendingTop4Reorder;
        const isBaldwin = pending.sourceKind === 'baldwin';
        const count = pending.cards.length;
        const topSlice = actorState.castillo.slice(0, count);
        const restDeck = actorState.castillo.slice(count);
        const orderedIds: string[] = Array.isArray(payload?.orderedCardIds) ? payload.orderedCardIds : [];

        const pool = [...topSlice];
        const reordered: CardData[] = [];
        orderedIds.forEach((cid) => {
          const idx = pool.findIndex((c) => c.id === cid);
          if (idx !== -1) {
            reordered.push(pool[idx]);
            pool.splice(idx, 1);
          }
        });
        const finalTop = [...reordered, ...pool];

        actorState.castillo = [...finalTop, ...restDeck];
        if (!isBaldwin && pending.allyInstanceId) {
          actorState.lineaDefensa = actorState.lineaDefensa.map((a) =>
            a.instanceId === pending.allyInstanceId ? { ...a, caballoBatallaUsedTurn: true } : a
          );
        }
        game.pendingTop4Reorder = undefined;
        game.logs.push(
          isBaldwin
            ? `📜 ${actorName} (${pending.allyName}): Reordena las ${finalTop.length} carta(s) superiores de su Mazo Castillo.`
            : `🐴 ${actorName} (${pending.allyName} — Caballo de Batalla): Reordena las ${finalTop.length} cartas superiores de su Mazo Castillo.`
        );
        if (isBaldwin) {
          if (openNextDestroySaveOrBaldwin(room, game)) return;
          finishPendingPostDestroyAction(room, game, pending.afterAction || 'broadcast');
        } else {
          advanceToFinalPhase(room, game, role);
        }
        break;
      }
    }
  }

  function advanceToFinalPhase(
    room: OnlineRoom,
    game: OnlineGameState,
    role: 'host' | 'guest',
    options?: { skipCalderoCheck?: boolean; grantExtraTurn?: boolean }
  ) {
    const roleState = role === 'host' ? game.hostState : game.guestState;
    if (!game.pendingTop4Reorder && roleState.castillo.length > 0) {
      const caballoAlly = roleState.lineaDefensa.find(
        (a) => hasCaballoDeBatallaTrait(a) && !a.hasAttackedThisTurn && !a.caballoBatallaUsedTurn
      );
      if (caballoAlly) {
        game.phase = 'FASE_FINAL';
        game.lastCombatDamage = undefined;
        game.pendingTop4Reorder = {
          targetRole: role,
          cards: roleState.castillo.slice(0, Math.min(4, roleState.castillo.length)),
          allyInstanceId: caballoAlly.instanceId,
          allyName: caballoAlly.card.name,
        };
        broadcastGameState(room, 'flick');
        return;
      }
    }

    if (
      !options?.skipCalderoCheck &&
      !game.pendingChoice &&
      canTriggerHijasDelCalderoExtraTurn(roleState)
    ) {
      game.phase = 'FASE_FINAL';
      game.lastCombatDamage = undefined;
      game.pendingChoice = {
        targetRole: role,
        choiceInfo: buildHijasDelCalderoTurnEndChoice(roleState),
      };
      updateAuras(game);
      broadcastGameState(room, 'flick');
      return;
    }

    game.phase = 'FASE_FINAL';
    game.lastCombatDamage = undefined;

    // Run end-of-turn engine (Dragón Montaña suicide, Tótem Maldito return, La Espada en la Piedra countdown, etc.)
    const turnEndResult = executeTurnEndAbilities(
      role === 'host' ? 'player' : 'cpu',
      game.hostState,
      game.guestState
    );
    game.hostState = turnEndResult.updatedPlayer;
    game.guestState = turnEndResult.updatedCpu;
    if (turnEndResult.logMessages.length > 0) {
      game.logs.push(...turnEndResult.logMessages);
    }

    const actorState = role === 'host' ? game.hostState : game.guestState;
    const rivalState = role === 'host' ? game.guestState : game.hostState;

    // Return any remaining attackers to defense line & reset turn flags on BOTH sides
    actorState.lineaDefensa = [...actorState.lineaDefensa, ...(actorState.lineaAtaque || [])].map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      hasAttackedThisTurn: false,
      destroyAtTurnEndIfAttacked: false,
      caballoBatallaUsedTurn: false,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
      canAttack:
        !allyCannotAttack(a.card, actorState, rivalState, {
          ...a,
          abilityNegatedThisTurn: false,
          fergusMillPaidThisTurn: false,
        }) && !isKnightBlockedByEspadaEnLaPiedra(a.card, actorState, rivalState),
      hasBlockedThisTurn: false,
    }));
    actorState.lineaAtaque = [];

    rivalState.lineaDefensa = rivalState.lineaDefensa.map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
      hasBlockedThisTurn: false,
    }));
    rivalState.lineaAtaque = (rivalState.lineaAtaque || []).map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
    }));

    if (checkCastleEmptyVictory(room, game)) return;

    const grantExtraTurn = Boolean(options?.grantExtraTurn);

    // Switch active player (or keep active player on extra turn via Hijas del Caldero)
    game.activeRole = grantExtraTurn ? role : role === 'host' ? 'guest' : 'host';
    if (grantExtraTurn || game.activeRole === 'host') {
      game.turn += 1;
    }
    game.phase = 'AGRUPACION';
    game.abilitiesUsedThisTurn = {};
    game.selectedAttackerIds = [];
    game.blockAssignments = {};
    game.forcedBlockAssignments = undefined;
    game.pendingDragonDeBronceQueue = undefined;
    game.talismansBlockedThisTurn = false;
    game.talismanWarConsultQueue = undefined;
    game.pendingBossusQueue = undefined;
    game.pendingTop4Reorder = undefined;
    game.pendingCirculoAfterAction = undefined;
    game.hostState.talismansBlockedThisTurn = false;
    game.hostState.dragonsImmuneToTalismansThisTurn = false;
    game.hostState.faeriesUnblockableThisTurn = false;
    game.hostState.allAlliesAreCaballerosThisTurn = false;
    game.hostState.talismansPlayedInWarThisTurn = 0;
    game.guestState.talismansBlockedThisTurn = false;
    game.guestState.dragonsImmuneToTalismansThisTurn = false;
    game.guestState.faeriesUnblockableThisTurn = false;
    game.guestState.allAlliesAreCaballerosThisTurn = false;
    game.guestState.talismansPlayedInWarThisTurn = 0;

    const nextActorName = game.activeRole === 'host' ? room.host.name : room.guest?.name || 'Rival';
    game.logs.push(
      grantExtraTurn
        ? `🏺 ¡Turno Extra (Hijas del Caldero)! Turno ${game.turn}: Nueva Fase de Agrupación para ${nextActorName}.`
        : `🏁 Fin del turno. Turno ${game.turn}: Iniciativa para ${nextActorName} en Agrupación.`
    );

    updateAuras(game);
    broadcastGameState(room, grantExtraTurn ? 'summon' : 'flick');
  }

  function resolveCombatDamage(room: OnlineRoom, game: OnlineGameState) {
    game.phase = 'ASIGNACION_DANO';
    const atkRole = game.activeRole;
    const defRole = atkRole === 'host' ? 'guest' : 'host';
    let atkState = atkRole === 'host' ? game.hostState : game.guestState;
    let defState = atkRole === 'host' ? game.guestState : game.hostState;
    const atkName = atkRole === 'host' ? room.host.name : room.guest?.name || 'Atacante';
    const defName = defRole === 'host' ? room.host.name : room.guest?.name || 'Defensor';

    const attackers = atkState.lineaAtaque || [];
    const defSnapshot = [...defState.lineaDefensa];
    const destroyedBlockerIds = new Set<string>();
    const combatDestroySaves: Array<{
      card: CardData;
      ownerRole: 'host' | 'guest';
      kind: 'ally';
      deferredBaldwin: boolean;
      afterAction: 'check_combat_end';
    }> = [];
    const destroyedLeavingAllies: Array<{ ally: AllyInPlay; ownerRole: 'host' | 'guest'; banished: boolean }> = [];

    let totalDirectDamage = 0;

    const sendWeaponsToOwnerCemetery = (weapons: CardData[] = [], fallbackOwnerRole: 'host' | 'guest') => {
      weapons.forEach((w) => {
        if (w.ownerId === atkRole) {
          atkState.cementerio.push(w);
        } else if (w.ownerId === defRole) {
          defState.cementerio.push(w);
        } else if (fallbackOwnerRole === atkRole) {
          atkState.cementerio.push(w);
        } else {
          defState.cementerio.push(w);
        }
      });
    };

    const destroyBlockerOnce = (blocker: AllyInPlay) => {
      if (destroyedBlockerIds.has(blocker.instanceId)) return;
      destroyedBlockerIds.add(blocker.instanceId);
      const blockerOriginalIsAtk = Boolean(
        blocker.forcedBlockOriginalOwner && blocker.forcedBlockOriginalOwner !== defState.id
      );
      const blockerOwnerRole: 'host' | 'guest' = blockerOriginalIsAtk ? atkRole : defRole;
      const blockerOriginalState = blockerOriginalIsAtk ? atkState : defState;
      const banishOnDestroy = shouldBanishAllyOnDestroy(blocker);
      defState.lineaDefensa = defState.lineaDefensa.filter((b) => b.instanceId !== blocker.instanceId);
      if (banishOnDestroy) {
        blockerOriginalState.destierro.push(blocker.card);
        game.logs.push(`🌀 "${blocker.card.name}" es desterrada a la Zona de Destierro al ser destruida.`);
      } else {
        blockerOriginalState.cementerio.push(blocker.card);
      }
      sendWeaponsToOwnerCemetery(blocker.attachedWeapons, blockerOwnerRole);
      destroyedLeavingAllies.push({ ally: blocker, ownerRole: blockerOwnerRole, banished: banishOnDestroy });
      if (!banishOnDestroy) {
        combatDestroySaves.push({
          card: blocker.card,
          ownerRole: blockerOwnerRole,
          kind: 'ally',
          deferredBaldwin: isSirBaldwinCard(blocker.card),
          afterAction: 'check_combat_end',
        });
      }
    };

    const wyvernCombatBanishes: Array<{
      destroyerAlly: AllyInPlay;
      destroyerRole: 'host' | 'guest';
    }> = [];

    attackers.forEach((atk) => {
      const blockerId = game.blockAssignments[atk.instanceId];
      const blocker = defSnapshot.find((b) => b.instanceId === blockerId);

      if (!blocker) {
        // Direct damage to castle!
        const damage = atk.currentStrength;
        totalDirectDamage += damage;
        const millCount = Math.min(damage, defState.castillo.length);
        const milled = defState.castillo.slice(0, millCount);
        defState.castillo = defState.castillo.slice(millCount);
        defState.cementerio = [...defState.cementerio, ...milled];
        game.logs.push(
          `💥 "${atk.card.name}" (${damage} F) impacta directo al Mazo Castillo de ${defName}: bota ${millCount} cartas (${milled.map((c) => `"${c.name}"`).join(', ')}).`
        );
      } else {
        // Combat clash
        const atkF = atk.currentStrength;
        const blkF = blocker.currentStrength;
        const atkOriginalIsDef = Boolean(
          atk.forcedAttackOriginalOwner && atk.forcedAttackOriginalOwner !== atkState.id
        );
        const atkOwnerRole: 'host' | 'guest' = atkOriginalIsDef ? defRole : atkRole;
        const atkOriginalState = atkOriginalIsDef ? defState : atkState;
        const blockerOriginalIsAtk = Boolean(
          blocker.forcedBlockOriginalOwner && blocker.forcedBlockOriginalOwner !== defState.id
        );
        const blockerOwnerRole: 'host' | 'guest' = blockerOriginalIsAtk ? atkRole : defRole;
        game.logs.push(`⚔️ Enfrentamiento: "${atk.card.name}" (${atkF} F) vs "${blocker.card.name}" (${blkF} F).`);

        if (atkF > blkF) {
          destroyBlockerOnce(blocker);
          if (!shouldBanishAllyOnDestroy(blocker)) {
            game.logs.push(`💀 Defensor "${blocker.card.name}" es destruido y enviado al Cementerio.`);
          }
          if (shouldBanishDestroyerOfAlly(blocker)) {
            wyvernCombatBanishes.push({
              destroyerAlly: atk,
              destroyerRole: atkOwnerRole,
            });
          }
        } else if (blkF > atkF) {
          const banishAtk = shouldBanishAllyOnDestroy(atk);
          atkState.lineaAtaque = atkState.lineaAtaque.filter((a) => a.instanceId !== atk.instanceId);
          if (banishAtk) {
            atkOriginalState.destierro.push(atk.card);
          } else {
            atkOriginalState.cementerio.push(atk.card);
            combatDestroySaves.push({
              card: atk.card,
              ownerRole: atkOwnerRole,
              kind: 'ally',
              deferredBaldwin: isSirBaldwinCard(atk.card),
              afterAction: 'check_combat_end',
            });
          }
          sendWeaponsToOwnerCemetery(atk.attachedWeapons, atkOwnerRole);
          destroyedLeavingAllies.push({ ally: atk, ownerRole: atkOwnerRole, banished: banishAtk });
          game.logs.push(
            banishAtk
              ? `🌀 Atacante "${atk.card.name}" es destruido por el bloqueo y enviado a la Zona de Destierro.`
              : `💀 Atacante "${atk.card.name}" es destruido por el bloqueo.`
          );
          if (shouldBanishDestroyerOfAlly(atk)) {
            wyvernCombatBanishes.push({
              destroyerAlly: blocker,
              destroyerRole: blockerOwnerRole,
            });
          }
        } else {
          destroyBlockerOnce(blocker);

          const banishAtk = shouldBanishAllyOnDestroy(atk) || shouldBanishDestroyerOfAlly(blocker);
          atkState.lineaAtaque = atkState.lineaAtaque.filter((a) => a.instanceId !== atk.instanceId);
          if (banishAtk) {
            atkOriginalState.destierro.push(atk.card);
          } else {
            atkOriginalState.cementerio.push(atk.card);
            combatDestroySaves.push({
              card: atk.card,
              ownerRole: atkOwnerRole,
              kind: 'ally',
              deferredBaldwin: isSirBaldwinCard(atk.card),
              afterAction: 'check_combat_end',
            });
          }
          sendWeaponsToOwnerCemetery(atk.attachedWeapons, atkOwnerRole);
          destroyedLeavingAllies.push({ ally: atk, ownerRole: atkOwnerRole, banished: banishAtk });
          game.logs.push(`💥 Empate en fuerza (${atkF} F): Ambos Aliados son destruidos.`);
          if (shouldBanishDestroyerOfAlly(atk)) {
            wyvernCombatBanishes.push({
              destroyerAlly: blocker,
              destroyerRole: blockerOwnerRole,
            });
          }
        }
      }
    });

    wyvernCombatBanishes.forEach((wb) => {
      const ownerIsHost = wb.destroyerRole === 'host';
      const wyvRes = banishCardThatDestroyedWyvern({
        destroyerKind: 'ally',
        destroyerAlly: wb.destroyerAlly,
        destroyerOwnerState: ownerIsHost ? game.hostState : game.guestState,
        otherState: ownerIsHost ? game.guestState : game.hostState,
        treatCpuAsHuman: true,
      });
      game.hostState = ownerIsHost ? wyvRes.updatedOwner : wyvRes.updatedOther;
      game.guestState = ownerIsHost ? wyvRes.updatedOther : wyvRes.updatedOwner;
      if (wyvRes.logMessages.length > 0) game.logs.push(...wyvRes.logMessages);
    });

    // Fire leaving-play ally effects (Ellyllon, Monta Dragones, Boggart) while suppressing Baldwin auto-trigger (handled via combatDestroySaves)
    for (const item of destroyedLeavingAllies) {
      const ownerIdStr: 'player' | 'cpu' = item.ownerRole === 'host' ? 'player' : 'cpu';
      const leavingRes = checkLeavingPlayAllies(
        [item.ally],
        ownerIdStr,
        game.hostState,
        game.guestState,
        { cause: item.banished ? 'banish' : 'destroy', suppressBaldwin: !item.banished, treatCpuAsHuman: true }
      );
      game.hostState = leavingRes.updatedPlayer;
      game.guestState = leavingRes.updatedCpu;
      if (leavingRes.logMessages.length > 0) game.logs.push(...leavingRes.logMessages);
    }

    atkState = atkRole === 'host' ? game.hostState : game.guestState;
    defState = atkRole === 'host' ? game.guestState : game.hostState;

    // Check victory condition (0 cards in castle)
    if (defState.castillo.length === 0) {
      game.logs.push(`👑 ¡El Mazo Castillo de ${defName} ha quedado vacío! ¡${atkName} gana el Duelo Mitológico!`);
      updateAuras(game);
      finalizeOnlineDuel(room, atkRole);
      broadcastGameState(room, 'victory');
      return;
    }

    if (combatDestroySaves.length > 0) {
      game.pendingCombatAfterSaves = { atkRole, defRole, totalDirectDamage };
      enqueueOnlineDestroySaves(game, combatDestroySaves);
      updateAuras(game);
      if (openNextDestroySaveOrBaldwin(room, game)) return;
      finishPendingPostDestroyAction(room, game, 'check_combat_end');
      return;
    }

    // Return remaining attackers to defense line
    atkState.lineaDefensa = [...atkState.lineaDefensa, ...(atkState.lineaAtaque || [])];
    atkState.lineaAtaque = [];

    // Ataque de Aliento response window if damaged defender has affordable Ataque de Aliento in hand
    const canRespondAtaqueAliento =
      totalDirectDamage > 0 &&
      defState.castillo.length > 0 &&
      !game.talismansBlockedThisTurn &&
      !areTalismansBlockedThisTurn(defState, atkState) &&
      defState.mano.some(
        (c) => isAtaqueDeAlientoCard(c) && getEligibleGoldCards(defState.oroCards, c).length >= c.cost
      );

    if (canRespondAtaqueAliento) {
      game.lastCombatDamage = {
        damagedRole: defRole,
        amount: totalDirectDamage,
      };
      game.logs.push(
        `🔥 ${defName} recibió ${totalDirectDamage} de daño al Mazo Castillo y puede jugar "Ataque de Aliento" en respuesta.`
      );
      updateAuras(game);
      broadcastGameState(room, 'damage');
      return;
    }

    // Advance to final
    advanceToFinalPhase(room, game, atkRole);
  }

  function updateAuras(game: OnlineGameState) {
    game.hostState = recalculateContinuousAuras(game.hostState, game.guestState);
    game.guestState = recalculateContinuousAuras(game.guestState, game.hostState);
    game.goldAbilitiesDisabled = areGoldAbilitiesDisabled(game.hostState, game.guestState);
  }
}
