/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { CardData } from '../types/card';
import { SavedDeck, loadAllSavedDecks } from '../utils/deckStorage';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import { PublicUserProfile } from '../server/userStore';
import { soundFx } from '../utils/soundFx';
import { RoomSummary } from '../services/multiplayerClient';
import { OnlineChatMessage } from '../server/multiplayerServer';

interface OnlineLobbyViewProps {
  currentRoom: RoomSummary | null;
  availableRooms: RoomSummary[];
  myRole: 'host' | 'guest' | null;
  chatMessages: OnlineChatMessage[];
  playerDeck: CardData[];
  playerDeckName: string;
  connectionStatus: string;
  user?: PublicUserProfile | null;
  userDecks?: SavedDeck[];
  customImageMap?: Record<number, string>;
  onCreateRoom: (
    playerName: string,
    deckName: string,
    deckCards: CardData[],
    roomName?: string,
    wagerEnabled?: boolean
  ) => void;
  onJoinRoom: (roomId: string, playerName: string, deckName: string, deckCards: CardData[]) => void;
  onLeaveRoom: () => void;
  onSetReady: (ready: boolean, deckName?: string, deckCards?: CardData[]) => void;
  onToggleWager?: (enabled: boolean) => void;
  onSetWagerCard?: (cardNumber: number) => void;
  onSendChat: (message: string) => void;
  onRefreshRooms: () => void;
}

export const OnlineLobbyView: React.FC<OnlineLobbyViewProps> = ({
  currentRoom,
  availableRooms,
  myRole,
  chatMessages,
  playerDeck,
  playerDeckName,
  user,
  userDecks,
  customImageMap = {},
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSetReady,
  onToggleWager,
  onSetWagerCard,
  onSendChat,
  onRefreshRooms,
}) => {
  const [playerName, setPlayerName] = useState<string>(() => {
    return user?.username || localStorage.getItem('mylo_online_nickname') || 'Guerrero Mitológico';
  });
  const [selectedDeckName, setSelectedDeckName] = useState<string>(playerDeckName);
  const [selectedDeckCards, setSelectedDeckCards] = useState<CardData[]>(playerDeck);
  const [savedDecks, setSavedDecks] = useState<SavedDeck[]>([]);
  const [customRoomCode, setCustomRoomCode] = useState<string>('');
  const [chatInput, setChatInput] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [createWithWager, setCreateWithWager] = useState<boolean>(false);
  const [newRoomName, setNewRoomName] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [showWagerModal, setShowWagerModal] = useState<boolean>(false);
  const [wagerSearch, setWagerSearch] = useState<string>('');

  useEffect(() => {
    if (user?.username) {
      setPlayerName(user.username);
    }
  }, [user?.username]);

  useEffect(() => {
    setSelectedDeckName(playerDeckName);
    setSelectedDeckCards(playerDeck);
  }, [playerDeckName, playerDeck]);

  useEffect(() => {
    if (userDecks && userDecks.length > 0) {
      setSavedDecks(userDecks);
      return;
    }
    try {
      const decks = loadAllSavedDecks();
      setSavedDecks(decks);
    } catch (e) {
      console.warn('Error loading saved decks:', e);
    }
  }, [userDecks]);

  const ownedWagerCandidates = useMemo(() => {
    if (!user) return [];
    return Object.entries(user.collection)
      .filter(([, count]) => count > 0)
      .map(([numStr, count]): { card: CardData; count: number } | null => {
        const card = CANONICAL_CARDS.find((c) => c.number === Number(numStr));
        if (!card) return null;
        return {
          card: {
            ...card,
            imageUrl: customImageMap[card.number] || card.imageUrl,
          },
          count,
        };
      })
      .filter((item): item is { card: CardData; count: number } => item !== null)
      .filter((item) => {
        if (!wagerSearch.trim()) return true;
        const q = wagerSearch.toLowerCase();
        return (
          item.card.name.toLowerCase().includes(q) ||
          item.card.rarity.toLowerCase().includes(q) ||
          item.card.type.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.count - a.count || a.card.number - b.card.number);
  }, [user, customImageMap, wagerSearch]);

  const handleNameChange = (name: string) => {
    if (user) return;
    setPlayerName(name);
    localStorage.setItem('mylo_online_nickname', name);
  };

  const handleSelectDeck = (deck: SavedDeck) => {
    soundFx.playCardFlick();
    setSelectedDeckName(deck.name);
    setSelectedDeckCards(deck.cards);
  };

  const handleQuickMatch = () => {
    soundFx.playSummon();
    // Find waiting room
    const waitingRoom = availableRooms.find((r) => r.status === 'waiting' && !r.guest);
    if (waitingRoom) {
      onJoinRoom(waitingRoom.id, playerName, selectedDeckName, selectedDeckCards);
    } else {
      onCreateRoom(playerName, selectedDeckName, selectedDeckCards, `Duelo de ${playerName}`);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundFx.playSummon();
    onCreateRoom(
      playerName,
      selectedDeckName,
      selectedDeckCards,
      newRoomName.trim() || `Mesa de ${playerName}`,
      createWithWager
    );
    setShowCreateModal(false);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customRoomCode.trim()) return;
    soundFx.playCardFlick();
    onJoinRoom(customRoomCode.trim().toUpperCase(), playerName, selectedDeckName, selectedDeckCards);
  };

  const handleCopyRoomCode = () => {
    if (!currentRoom) return;
    soundFx.playGoldClink();
    navigator.clipboard.writeText(currentRoom.id);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    soundFx.playCardFlick();
    onSendChat(chatInput.trim());
    setChatInput('');
  };

  const isMeReady = myRole === 'host' ? currentRoom?.host.ready : currentRoom?.guest?.ready;
  const myWagerCard = myRole === 'host' ? currentRoom?.host.wagerCard : currentRoom?.guest?.wagerCard;
  const missingWager = Boolean(currentRoom?.wagerEnabled && !myWagerCard);

  // -------------------------------------------------------------
  // IN-ROOM WAITING LOBBY
  // -------------------------------------------------------------
  if (currentRoom) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Top Room Banner */}
        <div className="bg-neutral-900/90 border border-amber-600/30 rounded-2xl p-6 shadow-2xl backdrop-blur-md mb-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-800 pb-5">
            <div>
              <span className="text-xs uppercase font-cinzel tracking-widest text-emerald-400 font-semibold">
                Sala Online Activa
              </span>
              <h1 className="text-2xl md:text-3xl font-cinzel font-bold text-amber-100 mt-1">
                {currentRoom.name}
              </h1>
            </div>

            {/* Room Code Share Widget */}
            <div className="flex items-center gap-3 bg-neutral-950/80 border border-amber-500/30 rounded-xl px-4 py-2.5">
              <div>
                <div className="text-[10px] uppercase font-cinzel text-neutral-400">Código de Sala</div>
                <div className="text-xl font-cinzel font-black tracking-widest text-amber-300">
                  {currentRoom.id}
                </div>
              </div>
              <button
                onClick={handleCopyRoomCode}
                className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border border-amber-500/40 text-xs font-cinzel font-semibold transition-all cursor-pointer"
              >
                {copiedCode ? '¡Copiado! ✓' : 'Copiar Código'}
              </button>
            </div>
          </div>

          {/* Players Comparison Matrix */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-6">
            {/* Host Card */}
            <div
              className={`p-5 rounded-xl border transition-all ${
                myRole === 'host'
                  ? 'bg-amber-950/20 border-amber-500/60 shadow-lg shadow-amber-500/10'
                  : 'bg-neutral-950/50 border-neutral-800'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-cinzel uppercase tracking-wider text-amber-400 font-bold">
                  Anfitrión {myRole === 'host' && '(Tú)'}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    currentRoom.host.ready ? 'text-emerald-300' : 'text-neutral-400'
                  }`}
                >
                  {currentRoom.host.ready ? '✓ Listo para combatir' : 'Preparando mazo...'}
                </span>
              </div>
              <div className="text-xl font-cinzel font-bold text-white mb-1">
                {currentRoom.host.name}
              </div>
              <div className="text-xs text-amber-200/80">
                Mazo: <span className="font-semibold text-amber-100">{currentRoom.host.deckName}</span>
              </div>
            </div>

            {/* Guest Card */}
            <div
              className={`p-5 rounded-xl border transition-all ${
                myRole === 'guest'
                  ? 'bg-amber-950/20 border-amber-500/60 shadow-lg shadow-amber-500/10'
                  : 'bg-neutral-950/50 border-neutral-800'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-cinzel uppercase tracking-wider text-sky-400 font-bold">
                  Retador {myRole === 'guest' && '(Tú)'}
                </span>
                {currentRoom.guest ? (
                  <span
                    className={`text-xs font-semibold ${
                      currentRoom.guest.ready ? 'text-emerald-300' : 'text-neutral-400'
                    }`}
                  >
                    {currentRoom.guest.ready ? '✓ Listo para combatir' : 'Preparando mazo...'}
                  </span>
                ) : (
                  <span className="text-xs text-neutral-400">Esperando oponente...</span>
                )}
              </div>
              {currentRoom.guest ? (
                <>
                  <div className="text-xl font-cinzel font-bold text-white mb-1">
                    {currentRoom.guest.name}
                  </div>
                  <div className="text-xs text-sky-200/80">
                    Mazo: <span className="font-semibold text-sky-100">{currentRoom.guest.deckName}</span>
                  </div>
                </>
              ) : (
                <div className="py-4 text-center">
                  <div className="text-neutral-400 text-sm mb-1">Comparte el código con un amigo:</div>
                  <div className="text-amber-300 font-cinzel font-black tracking-widest text-lg">
                    {currentRoom.id}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Online Card Wager Section */}
          <div className="mb-6 p-5 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-cinzel font-bold text-amber-200 uppercase tracking-wider">
                  Apuesta de Carta Contra el Rival
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Opcional: ambos jugadores apuestan 1 carta de su colección. El ganador se lleva ambas cartas al finalizar el duelo.
                </p>
              </div>
              {onToggleWager && (
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playCardFlick();
                    onToggleWager(!currentRoom.wagerEnabled);
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoom.wagerEnabled
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700'
                  }`}
                >
                  {currentRoom.wagerEnabled ? 'Apuesta Activa (Desactivar)' : 'Activar Apuesta de Carta'}
                </button>
              )}
            </div>

            {currentRoom.wagerEnabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-neutral-800">
                {/* Host Wager Slot */}
                <div className="p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {currentRoom.host.wagerCard ? (
                      <>
                        <img
                          src={customImageMap[currentRoom.host.wagerCard.number] || currentRoom.host.wagerCard.imageUrl || '/cards/basic_oro.png'}
                          alt={currentRoom.host.wagerCard.name}
                          className="w-11 h-14 object-cover rounded border border-amber-500/40 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] text-amber-400 uppercase font-cinzel font-bold">
                            Apuesta de {currentRoom.host.name}
                          </div>
                          <div className="text-sm font-cinzel font-bold text-white truncate">
                            {currentRoom.host.wagerCard.name}
                          </div>
                          <div className="text-[11px] text-neutral-400">
                            {currentRoom.host.wagerCard.rarity} · {currentRoom.host.wagerCard.type}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div>
                        <div className="text-[10px] text-amber-400 uppercase font-cinzel font-bold">
                          Apuesta de {currentRoom.host.name}
                        </div>
                        <div className="text-xs text-neutral-400 mt-1">Aún sin carta seleccionada</div>
                      </div>
                    )}
                  </div>
                  {myRole === 'host' && user && onSetWagerCard && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playCardFlick();
                        setShowWagerModal(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-cinzel font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {currentRoom.host.wagerCard ? 'Cambiar' : 'Elegir Carta'}
                    </button>
                  )}
                </div>

                {/* Guest Wager Slot */}
                <div className="p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {currentRoom.guest?.wagerCard ? (
                      <>
                        <img
                          src={customImageMap[currentRoom.guest.wagerCard.number] || currentRoom.guest.wagerCard.imageUrl || '/cards/basic_oro.png'}
                          alt={currentRoom.guest.wagerCard.name}
                          className="w-11 h-14 object-cover rounded border border-sky-500/40 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] text-sky-400 uppercase font-cinzel font-bold">
                            Apuesta de {currentRoom.guest.name}
                          </div>
                          <div className="text-sm font-cinzel font-bold text-white truncate">
                            {currentRoom.guest.wagerCard.name}
                          </div>
                          <div className="text-[11px] text-neutral-400">
                            {currentRoom.guest.wagerCard.rarity} · {currentRoom.guest.wagerCard.type}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div>
                        <div className="text-[10px] text-sky-400 uppercase font-cinzel font-bold">
                          Apuesta de {currentRoom.guest ? currentRoom.guest.name : 'Retador'}
                        </div>
                        <div className="text-xs text-neutral-400 mt-1">
                          {currentRoom.guest ? 'Aún sin carta seleccionada' : 'Esperando al rival...'}
                        </div>
                      </div>
                    )}
                  </div>
                  {myRole === 'guest' && user && onSetWagerCard && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playCardFlick();
                        setShowWagerModal(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-cinzel font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {currentRoom.guest?.wagerCard ? 'Cambiar' : 'Elegir Carta'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Action Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-neutral-800">
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onLeaveRoom();
              }}
              className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-sm font-semibold transition-colors cursor-pointer"
            >
              ← Salir de la Sala
            </button>

            <div className="flex items-center gap-3">
              {missingWager && (
                <span className="text-xs text-amber-300">
                  Elige una carta para apostar antes de marcar Listo
                </span>
              )}
              <button
                disabled={!isMeReady && missingWager}
                onClick={() => {
                  soundFx.playGoldClink();
                  onSetReady(!isMeReady, selectedDeckName, selectedDeckCards);
                }}
                className={`px-8 py-3 rounded-xl font-cinzel font-bold text-sm tracking-wider uppercase transition-all shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isMeReady
                    ? 'bg-neutral-800 text-neutral-300 border border-neutral-700 hover:bg-neutral-700'
                    : 'bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-neutral-950 font-black shadow-amber-600/30'
                }`}
              >
                {isMeReady ? 'Cancelar "Listo"' : '⚔️ ¡Estoy Listo para el Duelo!'}
              </button>
            </div>
          </div>
        </div>

        {/* Wager Card Selector Modal */}
        {showWagerModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
            <div className="bg-neutral-900 border border-amber-500/40 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-neutral-800 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-cinzel font-bold text-amber-200">
                    Seleccionar Carta para Apostar
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Elige 1 carta de tu colección. Si pierdes el duelo, se transferirá a tu rival.
                  </p>
                </div>
                <button
                  onClick={() => setShowWagerModal(false)}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300 cursor-pointer"
                >
                  ✕ Cerrar
                </button>
              </div>

              <div className="p-4 border-b border-neutral-800">
                <input
                  type="text"
                  value={wagerSearch}
                  onChange={(e) => setWagerSearch(e.target.value)}
                  placeholder="Buscar por nombre, tipo o rareza..."
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {ownedWagerCandidates.map(({ card, count }) => {
                  const isSelected = myWagerCard?.number === card.number;
                  const inActiveDeck = selectedDeckCards.filter((c) => c.number === card.number).length;
                  return (
                    <button
                      key={card.number}
                      type="button"
                      onClick={() => {
                        soundFx.playGoldClink();
                        onSetWagerCard?.(card.number);
                        setShowWagerModal(false);
                      }}
                      className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-950/40 border-amber-500'
                          : 'bg-neutral-950 border-neutral-800 hover:border-amber-500/50'
                      }`}
                    >
                      <img
                        src={card.imageUrl || '/cards/basic_oro.png'}
                        alt={card.name}
                        className="w-11 h-14 object-cover rounded border border-neutral-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-cinzel font-bold text-white truncate">
                          {card.name}
                        </div>
                        <div className="text-[11px] text-amber-300">
                          {card.rarity} · {card.type}
                        </div>
                        <div className="text-[10px] text-neutral-400 tabular-nums mt-0.5">
                          Posees x{count}{inActiveDeck > 0 ? ` · ${inActiveDeck} en mazo` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Live Lobby Chat */}
        <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 backdrop-blur-md">
          <div className="text-xs font-cinzel uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-2">
            <span>💬 Chat de la Sala</span>
          </div>

          <div className="h-44 overflow-y-auto space-y-2 pr-2 mb-3 text-xs bg-neutral-950/60 p-3 rounded-xl border border-neutral-900">
            {chatMessages.length === 0 ? (
              <div className="text-neutral-500 italic text-center py-6">
                Escribe un saludo o frase para intimidar a tu oponente...
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div key={msg.id} className="leading-relaxed">
                  <span
                    className={`font-semibold mr-1.5 ${
                      msg.senderRole === 'system'
                        ? 'text-amber-500'
                        : msg.senderRole === 'host'
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                  >
                    [{msg.senderName}]:
                  </span>
                  <span className={msg.senderRole === 'system' ? 'text-neutral-400 italic' : 'text-neutral-200'}>
                    {msg.message}
                  </span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleChatSubmit} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Escribe un mensaje en la sala..."
              maxLength={150}
              className="flex-1 bg-neutral-950 border border-neutral-700 rounded-xl px-3.5 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-neutral-950 font-bold text-xs rounded-xl font-cinzel transition-colors"
            >
              Enviar
            </button>
          </form>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // MAIN MULTIPLAYER LOBBY (ROOM BROWSER & MATCHMAKING)
  // -------------------------------------------------------------
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Hero Header */}
      <div className="text-center mb-8">
        <p className="text-xs font-cinzel font-semibold uppercase tracking-widest text-amber-400 mb-2">
          Servidor Oficial Primer Bloque · En Línea · +20 Pts Victoria / +10 Pts Derrota
        </p>
        <h1 className="text-3xl md:text-5xl font-cinzel font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-amber-600">
          Duelos Multijugador Online
        </h1>
        <p className="text-sm md:text-base text-neutral-400 max-w-2xl mx-auto mt-2">
          Desafía a otros jugadores en tiempo real. Puedes activar el modo Apuesta de Carta dentro de cualquier sala para quedarte con la carta apostada de tu rival al ganar.
        </p>
      </div>

      {/* Top Configuration Bar: Nickname & Deck Selection */}
      <div className="bg-neutral-900/90 border border-amber-600/30 rounded-2xl p-5 backdrop-blur-md mb-8 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-cinzel uppercase tracking-wider text-amber-400 mb-1.5 font-bold">
            {user ? 'Jugador Autenticado' : 'Tu Nombre / Apodo'}
          </label>
          <input
            type="text"
            value={playerName}
            readOnly={Boolean(user)}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Ej: Sir Lancelot"
            maxLength={25}
            className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 read-only:opacity-80"
          />
        </div>

        <div>
          <label className="block text-xs font-cinzel uppercase tracking-wider text-amber-400 mb-1.5 font-bold">
            Mazo Seleccionado ({selectedDeckCards.length} cartas)
          </label>
          <select
            value={selectedDeckName}
            onChange={(e) => {
              const found = savedDecks.find((d) => d.name === e.target.value);
              if (found) handleSelectDeck(found);
            }}
            className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
          >
            {savedDecks.map((deck) => (
              <option key={deck.id} value={deck.name}>
                {deck.name} ({deck.cards.length} cartas) {deck.archetype ? `[${deck.archetype}]` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 3 Action Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {/* 1. Quick Match */}
        <div className="bg-gradient-to-b from-neutral-900 to-neutral-950 border border-amber-500/30 hover:border-amber-500/60 rounded-2xl p-6 flex flex-col justify-between shadow-xl transition-all group">
          <div>
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-2xl mb-4 group-hover:scale-110 transition-transform">
              ⚡
            </div>
            <h3 className="text-xl font-cinzel font-bold text-amber-200 mb-2">Partida Rápida</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Emparejamiento instantáneo. Únete a una sala esperando oponente o crea una en un clic para que otro
              jugador entre de inmediato.
            </p>
          </div>
          <button
            onClick={handleQuickMatch}
            className="mt-6 w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-neutral-950 font-cinzel font-black tracking-wider uppercase text-sm shadow-lg shadow-amber-600/20 transition-all active:scale-95"
          >
            Buscar Partida
          </button>
        </div>

        {/* 2. Create Private Room */}
        <div className="bg-gradient-to-b from-neutral-900 to-neutral-950 border border-neutral-800 hover:border-amber-500/40 rounded-2xl p-6 flex flex-col justify-between shadow-xl transition-all group">
          <div>
            <div className="w-12 h-12 rounded-xl bg-neutral-800/60 border border-neutral-700 flex items-center justify-center text-2xl mb-4 group-hover:scale-110 transition-transform">
              🏰
            </div>
            <h3 className="text-xl font-cinzel font-bold text-white mb-2">Crear Sala</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Crea tu propia sala personalizada con código único para invitar a tus amigos o rivales de comunidad.
            </p>
          </div>
          <button
            onClick={() => {
              soundFx.playCardFlick();
              setShowCreateModal(true);
            }}
            className="mt-6 w-full py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/30 font-cinzel font-bold tracking-wider uppercase text-sm transition-all active:scale-95"
          >
            + Crear Nueva Sala
          </button>
        </div>

        {/* 3. Join by Room Code */}
        <div className="bg-gradient-to-b from-neutral-900 to-neutral-950 border border-neutral-800 hover:border-amber-500/40 rounded-2xl p-6 flex flex-col justify-between shadow-xl transition-all group">
          <div>
            <div className="w-12 h-12 rounded-xl bg-neutral-800/60 border border-neutral-700 flex items-center justify-center text-2xl mb-4 group-hover:scale-110 transition-transform">
              🔑
            </div>
            <h3 className="text-xl font-cinzel font-bold text-white mb-2">Unirse con Código</h3>
            <p className="text-xs text-neutral-400 leading-relaxed mb-4">
              Ingresa el código de 6 caracteres que te compartió tu oponente para ingresar a su duelo.
            </p>
            <form onSubmit={handleJoinByCode} className="flex gap-2">
              <input
                type="text"
                value={customRoomCode}
                onChange={(e) => setCustomRoomCode(e.target.value.toUpperCase())}
                placeholder="CÓDIGO (Ej: MYLO-7K)"
                maxLength={8}
                className="flex-1 bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono tracking-widest text-white uppercase focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-amber-300 font-cinzel font-bold text-xs rounded-xl border border-neutral-700"
              >
                Entrar
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Available Public Rooms List */}
      <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-6 backdrop-blur-md">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-800">
          <div>
            <h3 className="text-lg font-cinzel font-bold text-amber-100">Salas Activas en el Servidor</h3>
            <p className="text-xs text-neutral-400">Salas abiertas esperando retador en tiempo real</p>
          </div>
          <button
            onClick={() => {
              soundFx.playCardFlick();
              onRefreshRooms();
            }}
            className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <span>🔄</span> Actualizar Lista
          </button>
        </div>

        {availableRooms.length === 0 ? (
          <div className="py-12 text-center text-neutral-500 text-sm">
            <div className="text-3xl mb-2">🛡️</div>
            No hay salas esperando oponente en este momento.
            <div className="mt-2 text-xs text-amber-400/80">
              ¡Sé el primero en crear una sala o inicia una partida rápida!
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {availableRooms.map((room) => (
              <div
                key={room.id}
                className="p-4 rounded-xl bg-neutral-950/70 border border-neutral-800 hover:border-amber-500/40 flex items-center justify-between gap-4 transition-all"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-cinzel font-bold text-white">{room.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-amber-300 border border-neutral-700">
                      {room.id}
                    </span>
                    {room.wagerEnabled && (
                      <span className="text-[10px] font-cinzel font-bold text-amber-300">
                        · Con Apuesta de Carta
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-400 mt-1">
                    Anfitrión: <span className="text-amber-200">{room.host.name}</span> ({room.host.deckName})
                  </div>
                </div>

                <button
                  onClick={() => {
                    soundFx.playSummon();
                    onJoinRoom(room.id, playerName, selectedDeckName, selectedDeckCards);
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-neutral-950 font-cinzel font-bold text-xs tracking-wider uppercase transition-all shadow-md active:scale-95 whitespace-nowrap"
                >
                  Unirme al Duelo
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Create Room */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-neutral-900 border border-amber-600/40 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-xl font-cinzel font-bold text-amber-200 mb-1">Crear Nueva Sala de Duelo</h3>
            <p className="text-xs text-neutral-400 mb-4">Configura tu mesa para que otros jugadores se unan.</p>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-cinzel uppercase text-amber-400 font-bold mb-1">
                  Nombre de la Sala
                </label>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder={`Ej: Duelo de ${playerName}`}
                  maxLength={30}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-cinzel uppercase text-amber-400 font-bold mb-1">
                  Mazo Seleccionado
                </label>
                <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 flex items-center justify-between">
                  <span>{selectedDeckName}</span>
                  <span className="text-amber-400 font-semibold">{selectedDeckCards.length} cartas</span>
                </div>
              </div>

              {user && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createWithWager}
                    onChange={(e) => setCreateWithWager(e.target.checked)}
                    className="mt-0.5 accent-amber-500"
                  />
                  <span className="text-xs text-neutral-300">
                    <strong className="text-amber-300 block font-cinzel">Activar Apuesta de Carta</strong>
                    Ambos duelistas apostarán 1 carta de su colección; el ganador se lleva las dos.
                  </span>
                </label>
              )}

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold text-xs transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-neutral-950 font-cinzel font-bold text-xs uppercase shadow-lg transition-all"
                >
                  Crear Sala
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
