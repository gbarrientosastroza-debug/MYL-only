/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { CardData } from '../types/card';
import { OnlineGameState, OnlineChatMessage } from '../server/multiplayerServer';
import { PublicUserProfile } from '../server/userStore';

export interface RoomSummary {
  id: string;
  name: string;
  createdAt: number;
  wagerEnabled?: boolean;
  host: {
    name: string;
    deckName: string;
    ready: boolean;
    connected: boolean;
    authenticated?: boolean;
    wagerCard?: CardData | null;
  };
  guest: {
    name: string;
    deckName: string;
    ready: boolean;
    connected: boolean;
    authenticated?: boolean;
    wagerCard?: CardData | null;
  } | null;
  status: 'waiting' | 'ready' | 'playing' | 'finished';
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export function useMultiplayerClient(authToken?: string | null) {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [availableRooms, setAvailableRooms] = useState<RoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomSummary | null>(null);
  const [myRole, setMyRole] = useState<'host' | 'guest' | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [gameState, setGameState] = useState<OnlineGameState | null>(null);
  const [chatMessages, setChatMessages] = useState<OnlineChatMessage[]>([]);
  const [lastNotification, setLastNotification] = useState<string | null>(null);
  const [lastSound, setLastSound] = useState<string | null>(null);
  const [latestProfileUpdate, setLatestProfileUpdate] = useState<PublicUserProfile | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const playerIdRef = useRef<string | null>(null);
  const authTokenRef = useRef<string | null | undefined>(authToken);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  const getWsUrl = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  };

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setStatus('connecting');
    const ws = new WebSocket(getWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus('connected');
      // If we had an active room and playerId, try to reconnect to it
      if (activeRoomIdRef.current && playerIdRef.current) {
        ws.send(
          JSON.stringify({
            type: 'JOIN_ROOM',
            roomId: activeRoomIdRef.current,
            playerId: playerIdRef.current,
            authToken: authTokenRef.current || undefined,
          })
        );
      } else {
        // Request room list
        ws.send(JSON.stringify({ type: 'LIST_ROOMS' }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleServerMessage(data);
      } catch (e) {
        console.warn('Error parsing incoming WS message:', e);
      }
    };

    ws.onclose = () => {
      setStatus('disconnected');
      wsRef.current = null;
      // Auto-reconnect after 2 seconds if user is in a room
      if (activeRoomIdRef.current) {
        setStatus('reconnecting');
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 2000);
      }
    };

    ws.onerror = (err) => {
      console.warn('WebSocket error:', err);
      ws.close();
    };
  }, []);

  const handleServerMessage = (data: any) => {
    switch (data.type) {
      case 'ROOM_LIST': {
        setAvailableRooms(data.rooms || []);
        break;
      }

      case 'ROOM_JOINED': {
        setCurrentRoom(data.room);
        setMyRole(data.role);
        setMyPlayerId(data.playerId);
        activeRoomIdRef.current = data.roomId;
        playerIdRef.current = data.playerId;
        if (data.chatMessages) {
          setChatMessages(data.chatMessages);
        }
        if (data.gameState) {
          setGameState(data.gameState);
        }
        break;
      }

      case 'ROOM_UPDATE': {
        setCurrentRoom(data.room);
        if (data.chatMessages) {
          setChatMessages(data.chatMessages);
        }
        break;
      }

      case 'REMATCH_TO_LOBBY': {
        setCurrentRoom(data.room);
        setGameState(null);
        if (data.chatMessages) {
          setChatMessages(data.chatMessages);
        }
        break;
      }

      case 'ROOM_LEFT': {
        setCurrentRoom(null);
        setMyRole(null);
        setGameState(null);
        setChatMessages([]);
        activeRoomIdRef.current = null;
        // Refresh room list
        sendMessage({ type: 'LIST_ROOMS' });
        break;
      }

      case 'GAME_STARTED': {
        setGameState(data.gameState);
        if (data.sound) setLastSound(data.sound);
        break;
      }

      case 'GAME_STATE_UPDATE': {
        setGameState(data.gameState);
        if (data.sound) setLastSound(data.sound);
        if (data.logMessage) setLastNotification(data.logMessage);
        break;
      }

      case 'PROFILE_UPDATED': {
        if (data.user) {
          setLatestProfileUpdate(data.user);
        }
        break;
      }

      case 'CHAT_MESSAGE': {
        if (data.chat) {
          setChatMessages((prev) => [...prev, data.chat]);
        }
        break;
      }

      case 'OPPONENT_DISCONNECTED': {
        setLastNotification(data.message || 'Oponente desconectado temporalmente.');
        break;
      }

      case 'ERROR': {
        setLastNotification(`⚠️ ${data.message || 'Error del servidor'}`);
        break;
      }
    }
  };

  const sendMessage = useCallback((msg: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    } else {
      // Reconnect and send
      connect();
      setTimeout(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify(msg));
        }
      }, 500);
    }
  }, [connect]);

  // Actions
  const listRooms = useCallback(() => {
    sendMessage({ type: 'LIST_ROOMS' });
  }, [sendMessage]);

  const createRoom = useCallback(
    (
      playerName: string,
      deckName: string,
      deckCards: CardData[],
      roomName?: string,
      wagerEnabled: boolean = false
    ) => {
      sendMessage({
        type: 'CREATE_ROOM',
        playerName,
        deckName,
        deckCards,
        roomName,
        wagerEnabled,
        authToken: authTokenRef.current || undefined,
      });
    },
    [sendMessage]
  );

  const joinRoom = useCallback(
    (roomId: string, playerName: string, deckName: string, deckCards: CardData[]) => {
      sendMessage({
        type: 'JOIN_ROOM',
        roomId,
        playerName,
        deckName,
        deckCards,
        authToken: authTokenRef.current || undefined,
      });
    },
    [sendMessage]
  );

  const leaveRoom = useCallback(() => {
    sendMessage({ type: 'LEAVE_ROOM' });
  }, [sendMessage]);

  const setReady = useCallback(
    (ready: boolean, deckName?: string, deckCards?: CardData[]) => {
      sendMessage({
        type: 'SET_READY',
        ready,
        deckName,
        deckCards,
        authToken: authTokenRef.current || undefined,
      });
    },
    [sendMessage]
  );

  const toggleWager = useCallback(
    (enabled: boolean) => {
      sendMessage({
        type: 'TOGGLE_WAGER',
        enabled,
        authToken: authTokenRef.current || undefined,
      });
    },
    [sendMessage]
  );

  const setWagerCard = useCallback(
    (cardNumber: number) => {
      sendMessage({
        type: 'SET_WAGER_CARD',
        cardNumber,
        authToken: authTokenRef.current || undefined,
      });
    },
    [sendMessage]
  );

  const sendChat = useCallback(
    (message: string) => {
      sendMessage({
        type: 'SEND_CHAT',
        message,
      });
    },
    [sendMessage]
  );

  const sendGameAction = useCallback(
    (action: string, payload?: any) => {
      sendMessage({
        type: 'GAME_ACTION',
        action,
        payload,
      });
    },
    [sendMessage]
  );

  const surrender = useCallback(() => {
    sendGameAction('SURRENDER');
  }, [sendGameAction]);

  const rematch = useCallback(() => {
    sendGameAction('REMATCH');
  }, [sendGameAction]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  return {
    status,
    availableRooms,
    currentRoom,
    myRole,
    myPlayerId,
    gameState,
    chatMessages,
    lastNotification,
    lastSound,
    latestProfileUpdate,
    connect,
    listRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    toggleWager,
    setWagerCard,
    sendChat,
    sendGameAction,
    surrender,
    rematch,
    clearNotification: () => setLastNotification(null),
    clearSound: () => setLastSound(null),
    clearProfileUpdate: () => setLatestProfileUpdate(null),
  };
}
