/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { CardData, TurnPhase, PlayerState } from '../types/card';
import { PlaymatBoard } from './PlaymatBoard';
import { ActivityLogSidebar } from './ActivityLogSidebar';
import { MythosCard } from './MythosCard';
import { CardModal } from './CardModal';
import { DecisionModal } from './DecisionModal';
import { CastilloReorderModal } from './CastilloReorderModal';
import { soundFx } from '../utils/soundFx';
import {
  getEligibleGoldCards,
  isCuatroFuertesVientosCard,
  isAttackActiveInGame,
  isAtaqueDeAlientoCard,
  allyCannotAttack,
  isKnightBlockedByEspadaEnLaPiedra,
  areTalismansBlockedThisTurn,
  isSerIncorporeoCard,
  isSantoGrialCard,
  areGoldAbilitiesDisabled,
  getAllyBlockLimit,
  isBarcoCard,
  isElJuezCard,
  isMandatoryAttacker,
  isTotemDeFeInPlay,
  canPlayTalismanInGuerra,
  isPiquerosCard,
  isLordFergusCard,
  isTransmutacionCard,
  isCirculoEternoInPlay,
  isCardEffectivelyUnique,
  hasDuplicateCopyInPlayForSide,
} from '../services/abilityEngine';
import { OnlineGameState, OnlineChatMessage } from '../server/multiplayerServer';
import { RoomSummary } from '../services/multiplayerClient';

interface OnlineDuelArenaProps {
  room: RoomSummary;
  gameState: OnlineGameState;
  myRole: 'host' | 'guest';
  chatMessages: OnlineChatMessage[];
  lastNotification: string | null;
  lastSound: string | null;
  onSendGameAction: (action: string, payload?: any) => void;
  onSendChat: (message: string) => void;
  onLeaveRoom: () => void;
  onSurrender: () => void;
  onRematch: () => void;
  onGoToShop?: () => void;
  onClearNotification: () => void;
  onClearSound: () => void;
}

export const OnlineDuelArena: React.FC<OnlineDuelArenaProps> = ({
  room,
  gameState,
  myRole,
  chatMessages,
  lastNotification,
  lastSound,
  onSendGameAction,
  onSendChat,
  onLeaveRoom,
  onSurrender,
  onRematch,
  onGoToShop,
  onClearNotification,
  onClearSound,
}) => {
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [showChatDrawer, setShowChatDrawer] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [selectedAttackerIds, setSelectedAttackerIds] = useState<string[]>([]);
  const [blockAssignments, setBlockAssignments] = useState<Record<string, string>>({});
  const [assigningWeaponCard, setAssigningWeaponCard] = useState<CardData | null>(null);
  const [fergusMillModal, setFergusMillModal] = useState<{
    mode: 'single' | 'confirm_attack';
    allyInstanceId?: string;
    card: CardData;
    count: number;
  } | null>(null);
  const [rivalRotated180, setRivalRotated180] = useState<boolean>(true);
  const [rivalCardsUpright, setRivalCardsUpright] = useState<boolean>(true);
  const [isHandHovered, setIsHandHovered] = useState<boolean>(false);
  const [isHandPinned, setIsHandPinned] = useState<boolean>(false);

  // Card inspection modal
  const [inspectedCard, setInspectedCard] = useState<CardData | null>(null);
  const [inspectSourceZone, setInspectSourceZone] = useState<string>('');
  const [inspectCanPlay, setInspectCanPlay] = useState<boolean>(false);
  const [inspectPlayLabel, setInspectPlayLabel] = useState<string>('Jugar Carta');
  const [inspectCannotPlayReason, setInspectCannotPlayReason] = useState<string | undefined>(undefined);
  const [inspectCanActivate, setInspectCanActivate] = useState<boolean>(false);
  const [inspectActivateLabel, setInspectActivateLabel] = useState<string>('Activar Habilidad');
  const [inspectInstanceId, setInspectInstanceId] = useState<string | undefined>(undefined);
  const [inspectAllyInstanceId, setInspectAllyInstanceId] = useState<string | undefined>(undefined);

  // Graveyard / Banish inspector
  const [zoneModal, setZoneModal] = useState<{
    isOpen: boolean;
    title: string;
    cards: CardData[];
    isOwnCementerio?: boolean;
  }>({
    isOpen: false,
    title: '',
    cards: [],
  });

  // Sound triggers
  useEffect(() => {
    if (lastSound) {
      if (lastSound === 'summon') soundFx.playSummon();
      else if (lastSound === 'gold') soundFx.playGoldClink();
      else if (lastSound === 'flick') soundFx.playCardFlick();
      else if (lastSound === 'damage') soundFx.playDamage();
      else if (lastSound === 'shield') soundFx.playShieldBlock();
      else if (lastSound === 'victory') soundFx.playVictory();
      onClearSound();
    }
  }, [lastSound, onClearSound]);

  // Victory Confetti
  useEffect(() => {
    if (gameState.winner) {
      if (gameState.winner === myRole) {
        soundFx.playVictory();
        confetti({
          particleCount: 120,
          spread: 70,
          origin: { y: 0.6 },
        });
      }
    }
  }, [gameState.winner, myRole]);

  // Sync attacker/blocker selection from game state
  useEffect(() => {
    if (gameState.selectedAttackerIds) {
      setSelectedAttackerIds(gameState.selectedAttackerIds);
    }
    if (gameState.blockAssignments) {
      setBlockAssignments(gameState.blockAssignments);
    }
  }, [gameState.selectedAttackerIds, gameState.blockAssignments]);

  const isMyTurn = gameState.activeRole === myRole;
  const myState: PlayerState = myRole === 'host' ? gameState.hostState : gameState.guestState;
  const rivalState: PlayerState = myRole === 'host' ? gameState.guestState : gameState.hostState;
  const myName = myRole === 'host' ? room.host.name : room.guest?.name || 'Yo';
  const rivalName = myRole === 'host' ? room.guest?.name || 'Rival' : room.host.name;
  const myDeckName = myRole === 'host' ? gameState.hostDeckName : gameState.guestDeckName;
  const rivalDeckName = myRole === 'host' ? gameState.guestDeckName : gameState.hostDeckName;
  const myPlaymatId =
    myRole === 'host' ? gameState.hostPlaymatId || 'classic' : gameState.guestPlaymatId || 'classic';
  const myCardBackId =
    myRole === 'host' ? gameState.hostCardBackId || 'classic' : gameState.guestCardBackId || 'classic';
  const rivalPlaymatId =
    myRole === 'host' ? gameState.guestPlaymatId || 'classic' : gameState.hostPlaymatId || 'classic';
  const rivalCardBackId =
    myRole === 'host' ? gameState.guestCardBackId || 'classic' : gameState.hostCardBackId || 'classic';
  const goldAbilitiesDisabled = Boolean(
    gameState.goldAbilitiesDisabled || areGoldAbilitiesDisabled(myState, rivalState)
  );
  const canActivateGuerraAbilities =
    gameState.phase === 'GUERRA_TALISMANES' && gameState.talismansPriority === myRole;
  const mandatoryAttackersInDefense = isMyTurn
    ? myState.lineaDefensa.filter((a) => isMandatoryAttacker(a, myState, rivalState))
    : [];
  const missingMandatoryAttackers = mandatoryAttackersInDefense.filter(
    (a) => !selectedAttackerIds.includes(a.instanceId)
  );

  // Handlers
  const handleAdvancePhase = (target?: string) => {
    soundFx.playCardFlick();
    onSendGameAction('ADVANCE_PHASE', { target });
  };

  const handlePlayGold = (card: CardData) => {
    soundFx.playGoldClink();
    onSendGameAction('PLAY_GOLD', { cardId: card.id });
  };

  const handlePlayCard = (card: CardData, targetAllyInstanceId?: string) => {
    soundFx.playSummon();
    onSendGameAction('PLAY_CARD', { card, targetAllyInstanceId });
  };

  const handleActivateAbility = (card: CardData, instanceId: string) => {
    soundFx.playCardFlick();
    onSendGameAction('ACTIVATE_ABILITY', { card, instanceId });
  };

  const handleResolveChoice = (optionId: string) => {
    soundFx.playCardFlick();
    onSendGameAction('RESOLVE_CHOICE', { optionId });
  };

  const handleToggleAttacker = (instanceId: string) => {
    if (!isMyTurn || gameState.phase !== 'DECLARACION_ATAQUE') return;
    const ally = myState.lineaDefensa.find((a) => a.instanceId === instanceId);
    if (!ally) return;
    const hasEspadaLarga = (ally.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
    const attackOverridden = Boolean(ally.canAttackOverride || hasEspadaLarga);
    if (!ally.canAttack && !attackOverridden) return;
    if (
      (allyCannotAttack(ally.card, myState, rivalState, ally) && !attackOverridden) ||
      isKnightBlockedByEspadaEnLaPiedra(ally.card, myState, rivalState, ally)
    ) {
      return;
    }
    const isSelected = selectedAttackerIds.includes(instanceId);
    if (
      !isSelected &&
      isLordFergusCard(ally.card) &&
      !ally.abilityNegatedThisTurn &&
      !ally.fergusMillPaidThisTurn &&
      !attackOverridden
    ) {
      if (myState.castillo.length < 3) return;
      setFergusMillModal({
        mode: 'single',
        allyInstanceId: ally.instanceId,
        card: ally.card,
        count: 3,
      });
      return;
    }
    soundFx.playCardFlick();
    const updated = isSelected
      ? selectedAttackerIds.filter((id) => id !== instanceId)
      : [...selectedAttackerIds, instanceId];
    setSelectedAttackerIds(updated);
  };

  const handleConfirmAttackers = () => {
    if (selectedAttackerIds.length === 0) return;
    if (missingMandatoryAttackers.length > 0) return;
    const selectedAllies = myState.lineaDefensa.filter((a) => selectedAttackerIds.includes(a.instanceId));
    const unpaidFerguses = selectedAllies.filter((a) => {
      const hasEspadaLarga = (a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
      const overridden = Boolean(a.canAttackOverride || hasEspadaLarga);
      return isLordFergusCard(a.card) && !a.abilityNegatedThisTurn && !a.fergusMillPaidThisTurn && !overridden;
    });
    const neededMills = unpaidFerguses.length * 3;
    if (neededMills > 0) {
      if (myState.castillo.length < neededMills) {
        return;
      }
      setFergusMillModal({
        mode: 'confirm_attack',
        card: unpaidFerguses[0].card,
        count: neededMills,
      });
      return;
    }
    soundFx.playShieldBlock();
    onSendGameAction('ADVANCE_PHASE', { attackers: selectedAttackerIds });
  };

  const handleAssignBlocker = (attackerInstanceId: string, blockerInstanceId: string) => {
    if (isMyTurn || gameState.phase !== 'DECLARACION_BLOQUEO' || gameState.pendingChoice) return;
    if (gameState.forcedBlockAssignments?.[attackerInstanceId]) return;
    const atk = (rivalState.lineaAtaque || []).find((a) => a.instanceId === attackerInstanceId);
    const blk = myState.lineaDefensa.find((d) => d.instanceId === blockerInstanceId);
    if (!atk || !blk || blk.cannotDefend) return;
    if (atk.unblockable && !blk.canBlockUnblockableThisTurn) return;
    soundFx.playShieldBlock();
    setBlockAssignments((prev) => {
      const current = { ...prev };
      if (current[attackerInstanceId] === blockerInstanceId) {
        delete current[attackerInstanceId];
      } else {
        const usedCount = Object.entries(current).filter(
          ([aId, bId]) => aId !== attackerInstanceId && bId === blockerInstanceId
        ).length;
        if (usedCount >= getAllyBlockLimit(blk)) {
          return prev;
        }
        current[attackerInstanceId] = blockerInstanceId;
      }
      return current;
    });
  };

  const handleConfirmBlocks = () => {
    soundFx.playShieldBlock();
    onSendGameAction('ADVANCE_PHASE', { blockAssignments });
  };

  const handlePassTalismanPriority = () => {
    soundFx.playCardFlick();
    onSendGameAction('ADVANCE_PHASE');
  };

  const handleSendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    soundFx.playCardFlick();
    onSendChat(chatInput.trim());
    setChatInput('');
  };

  // Open card inspector
  const handleOpenCardDetail = (
    card: CardData,
    sourceZone: string,
    canPlay?: boolean,
    playLabel?: string,
    attachedWeapons?: CardData[],
    effectiveStrength?: number,
    canActivate?: boolean,
    activateLabel?: string,
    isExhausted?: boolean,
    cannotPlayReason?: string,
    instanceId?: string,
    allyInstanceId?: string
  ) => {
    setInspectedCard(card);
    setInspectSourceZone(sourceZone);
    setInspectCanPlay(Boolean(canPlay));
    setInspectPlayLabel(playLabel || 'Jugar Carta');
    setInspectCannotPlayReason(cannotPlayReason);
    setInspectCanActivate(Boolean(canActivate));
    setInspectActivateLabel(activateLabel || 'Activar Habilidad');
    setInspectInstanceId(instanceId);
    setInspectAllyInstanceId(allyInstanceId);
  };

  return (
    <div className="relative min-h-screen lg:h-screen lg:overflow-hidden bg-neutral-950 text-neutral-100 flex flex-col select-none">
      {/* Top Header Bar (pl-[96px] reserves space for floating TopBar Menú button) */}
      <div className="shrink-0 bg-neutral-950/95 border-b border-neutral-800 pl-[96px] pr-2.5 py-1 flex items-center justify-between z-30">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              if (window.confirm('¿Seguro que deseas salir del duelo online?')) {
                onLeaveRoom();
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold"
          >
            ← Salir
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-cinzel font-bold text-amber-200 uppercase">
              Sala {room.id}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-neutral-400">
            <span>⚔️ {myName} vs {rivalName}</span>
            {gameState.wagerInfo?.enabled && gameState.wagerInfo.hostCard && gameState.wagerInfo.guestCard && (
              <span className="text-amber-300 font-semibold">
                · Apuesta: {gameState.wagerInfo.hostCard.name} vs {gameState.wagerInfo.guestCard.name}
              </span>
            )}
          </div>
        </div>

        {/* Phase Indicator Widget */}
        <div className="flex items-center gap-3">
          <div className="text-center">
            <div className="text-[10px] uppercase font-cinzel tracking-wider text-neutral-400">
              Turno {gameState.turn} • {isMyTurn ? 'Tu Turno' : `Turno de ${rivalName}`}
            </div>
            <div className="text-xs font-cinzel font-black text-amber-300">
              {gameState.phase === 'AGRUPACION' && 'Fase de Agrupación'}
              {gameState.phase === 'VIGILIA' && 'Fase de Vigilia'}
              {gameState.phase === 'DECLARACION_ATAQUE' && 'Batalla: Declarar Ataque'}
              {gameState.phase === 'DECLARACION_BLOQUEO' && 'Batalla: Declarar Bloqueo'}
              {gameState.phase === 'GUERRA_TALISMANES' && 'Guerra de Talismanes'}
              {gameState.phase === 'ASIGNACION_DANO' && 'Asignación de Daño'}
              {gameState.phase === 'FASE_FINAL' && 'Fase Final'}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowChatDrawer(!showChatDrawer)}
              className="lg:hidden px-3 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold relative"
            >
              💬 Chat
              {chatMessages.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-500 text-neutral-950 font-bold text-[10px]">
                  {chatMessages.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setShowLogDrawer(!showLogDrawer)}
              className="lg:hidden px-3 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold"
            >
              📜 Registro
            </button>

            <button
              onClick={() => {
                if (window.confirm('¿Seguro que deseas rendirte? Tu oponente obtendrá la victoria.')) {
                  onSurrender();
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 text-xs font-semibold"
            >
              Rendirse
            </button>
          </div>
        </div>
      </div>

      {/* Main Duel Field Area + Side Activity Log */}
      <div className="flex-1 min-h-0 flex gap-1.5 w-full p-1 lg:p-1.5 relative">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1">
          {/* Opponent Playmat (Top) */}
          <div className="flex-1 min-h-0 opacity-95">
            <PlaymatBoard
              owner="cpu"
              state={rivalState}
              rivalState={myState}
              isPlayer={false}
              activePlayer={gameState.activeRole === myRole ? 'player' : 'cpu'}
              phase={gameState.phase}
              deckName={rivalDeckName}
              isDualView={true}
              hideHeader={true}
              externalRotated180={rivalRotated180}
              externalCardsUpright={rivalCardsUpright}
              playmatId={rivalPlaymatId}
              cardBackId={rivalCardBackId}
              selectedAttackerIds={selectedAttackerIds}
              blockAssignments={blockAssignments}
              abilitiesUsedThisTurn={gameState.abilitiesUsedThisTurn}
              goldAbilitiesDisabled={goldAbilitiesDisabled}
              canActivateGuerraAbilities={canActivateGuerraAbilities}
              assigningWeaponCard={assigningWeaponCard}
              onOpenCardDetail={handleOpenCardDetail}
              onOpenGraveyard={(title, cards) =>
                setZoneModal({ isOpen: true, title, cards, isOwnCementerio: true })
              }
              onOpenBanish={(title, cards) => setZoneModal({ isOpen: true, title, cards })}
              onActivateAbility={() => {}}
              onToggleAttacker={() => {}}
              onAssignBlocker={handleAssignBlocker}
              onAssignWeaponTarget={(targetAllyId) => {
                if (assigningWeaponCard) {
                  handlePlayCard(assigningWeaponCard, targetAllyId);
                  setAssigningWeaponCard(null);
                }
              }}
            />
          </div>

          {/* Weapon Assignment Banner in Online Duel (Floating) */}
          {assigningWeaponCard && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-xl p-2 rounded-xl bg-gradient-to-r from-amber-950/95 via-amber-900/95 to-amber-950/95 border-2 border-amber-400 text-amber-100 flex items-center justify-between gap-3 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xl animate-bounce shrink-0">🗡️</span>
                <div className="min-w-0">
                  <span className="text-xs font-cinzel font-bold text-amber-200 truncate block">
                    ASIGNAR ARMA: "{assigningWeaponCard.name}"
                  </span>
                  <p className="text-[11px] text-emerald-300 font-semibold truncate">
                    👉 Haz clic sobre un Aliado para equiparlo.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  soundFx.playCardFlick();
                  setAssigningWeaponCard(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-amber-400 border border-amber-500 text-xs font-semibold cursor-pointer shrink-0"
              >
                ✕ Cancelar
              </button>
            </div>
          )}

          {/* Central Tactical Control Banner + Unified HUD */}
          <div className="shrink-0 bg-neutral-900/95 border border-amber-600/30 px-2.5 py-0.5 flex flex-wrap items-center justify-between gap-2 shadow-lg backdrop-blur-md rounded-lg">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-cinzel font-bold border ${
                isMyTurn
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
              }`}
            >
              {isMyTurn ? '👑 TU TURNO' : `⏳ ${rivalName.toUpperCase()}`}
            </span>

            <span className="text-[10px] font-mono text-neutral-300 tabular-nums hidden md:inline">
              👹 🏰<strong className="text-amber-400">{rivalState.castillo.length}</strong> · 🎴<strong className="text-amber-300">{rivalState.mano.length}</strong> · 🪙<strong className="text-amber-400">{rivalState.reservaOro}</strong>
            </span>
            <button
              onClick={() => setRivalRotated180(!rivalRotated180)}
              className={`px-1.5 py-0.2 rounded border text-[9.5px] font-cinzel font-bold cursor-pointer ${
                rivalRotated180
                  ? 'bg-red-900/90 text-amber-200 border-amber-500/50'
                  : 'bg-neutral-800 text-neutral-300 border-neutral-700'
              }`}
              title="Girar tapete rival 180° (mesa frente a frente)"
            >
              🔄 {rivalRotated180 ? '180°' : '0°'}
            </button>
            {rivalRotated180 && (
              <button
                onClick={() => setRivalCardsUpright(!rivalCardsUpright)}
                className="hidden xl:inline-flex px-1.5 py-0.2 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[9.5px] font-cinzel border border-neutral-700 cursor-pointer"
                title="Alternar lectura de cartas rivales (Derecho / 180°)"
              >
                🔤 {rivalCardsUpright ? 'Derecho' : '180°'}
              </button>
            )}
            <span className="text-[10px] font-mono text-neutral-300 tabular-nums hidden lg:inline">
              | 🛡️ 🏰<strong className="text-amber-400">{myState.castillo.length}</strong> · 🪙<strong className="text-amber-400">{myState.reservaOro}</strong>
            </span>

            {/* Tactical phase instruction */}
            <div className="text-xs text-neutral-300 hidden sm:block">
              {gameState.phase === 'AGRUPACION' && isMyTurn && 'Presiona "Pasar a Vigilia" para reagrupar Oros y robar carta.'}
              {gameState.phase === 'VIGILIA' && isMyTurn && 'Juega Aliados, Tótem, Armas u Oros, o declara Ataque.'}
              {gameState.phase === 'DECLARACION_ATAQUE' && isMyTurn && 'Selecciona tus Aliados atacantes y confirma.'}
              {gameState.phase === 'DECLARACION_BLOQUEO' && !isMyTurn && 'Asigna tus bloqueadores haciendo clic en los atacantes rivales.'}
              {gameState.phase === 'GUERRA_TALISMANES' && (
                gameState.talismansPriority === myRole
                  ? '⚡ ¡Tu prioridad para jugar Talismanes de respuesta!'
                  : `⏳ Esperando respuesta de ${rivalName}...`
              )}
              {gameState.phase === 'ASIGNACION_DANO' && (
                gameState.lastCombatDamage?.damagedRole === myRole
                  ? `🔥 Recibiste ${gameState.lastCombatDamage.amount} de daño al Castillo: puedes jugar "Ataque de Aliento" de tu mano o continuar.`
                  : `⏳ Esperando respuesta de ${rivalName} tras el daño de ataque...`
              )}
            </div>

            {(gameState.talismansBlockedThisTurn || areTalismansBlockedThisTurn(myState, rivalState)) && (
              <span className="px-2.5 py-0.5 rounded-md bg-red-950/70 border border-red-500/40 text-red-200 text-[11px] font-semibold">
                🚫 Sir Gawein o Loth: Talismanes bloqueados este turno
              </span>
            )}
            {gameState.phase === 'GUERRA_TALISMANES' && isTotemDeFeInPlay(myState, rivalState) && (
              <span className="px-2.5 py-0.5 rounded-md bg-amber-950/80 border border-amber-500/50 text-amber-200 text-[11px] font-semibold">
                ✝️ Tótem de Fe: Máx. 1 Talismán/jugador ({myState.talismansPlayedInWarThisTurn || 0}/1)
              </span>
            )}
            {(myState.dragonsImmuneToTalismansThisTurn || rivalState.dragonsImmuneToTalismansThisTurn) && (
              <span className="px-2.5 py-0.5 rounded-md bg-sky-950/70 border border-sky-500/40 text-sky-200 text-[11px] font-semibold">
                🌊 Dragón del Agua: Dragones inmunes a Talismanes
              </span>
            )}
            {((myState.revealHandTurnsRemaining || 0) > 0 || (rivalState.revealHandTurnsRemaining || 0) > 0) && (
              <span className="px-2.5 py-0.5 rounded-md bg-indigo-950/70 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold">
                👁️ Gwyllion: Manos reveladas ({Math.max(myState.revealHandTurnsRemaining || 0, rivalState.revealHandTurnsRemaining || 0)} turno(s))
              </span>
            )}
            {goldAbilitiesDisabled && (
              <span className="px-2.5 py-0.5 rounded-md bg-stone-900 border border-stone-500/50 text-stone-200 text-[11px] font-semibold">
                🪨 Stonehage: Oros sin habilidad
              </span>
            )}
            {(myState.faeriesUnblockableThisTurn || rivalState.faeriesUnblockableThisTurn) && (
              <span className="px-2.5 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold">
                ⛵ Barco: Faeries Imbloqueables este turno
              </span>
            )}
            {mandatoryAttackersInDefense.length > 0 && (gameState.phase === 'VIGILIA' || gameState.phase === 'DECLARACION_ATAQUE') && (
              <span className="px-2.5 py-0.5 rounded-md bg-amber-950/70 border border-amber-500/50 text-amber-200 text-[11px] font-semibold">
                ⚔️ Ataque Obligatorio: {mandatoryAttackersInDefense.map((a) => a.card.name).join(', ')}
              </span>
            )}
          </div>

          {/* Action Buttons for Current Active Phase */}
          <div className="flex items-center gap-2">
            {gameState.phase === 'AGRUPACION' && isMyTurn && (
              <button
                onClick={() => handleAdvancePhase()}
                className="px-5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
              >
                🔄 Reagrupar y Vigilia
              </button>
            )}

            {gameState.phase === 'VIGILIA' && isMyTurn && (
              <>
                <button
                  onClick={() => handleAdvancePhase('attack')}
                  className="px-5 py-1.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
                >
                  ⚔️ Declarar Ataque
                </button>
                <button
                  onClick={() => handleAdvancePhase('final')}
                  disabled={mandatoryAttackersInDefense.length > 0}
                  title={
                    mandatoryAttackersInDefense.length > 0
                      ? `${mandatoryAttackersInDefense.map((a) => a.card.name).join(', ')} porta un Arma y debe atacar obligatoriamente este turno.`
                      : 'Terminar turno sin atacar'
                  }
                  className="px-4 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-300 font-cinzel font-semibold text-xs transition-colors"
                >
                  Terminar Turno →
                </button>
              </>
            )}

            {gameState.phase === 'DECLARACION_ATAQUE' && isMyTurn && (
              <button
                onClick={handleConfirmAttackers}
                disabled={selectedAttackerIds.length === 0 || missingMandatoryAttackers.length > 0}
                title={
                  missingMandatoryAttackers.length > 0
                    ? `Debes incluir obligatoriamente a: ${missingMandatoryAttackers.map((a) => a.card.name).join(', ')}`
                    : 'Confirmar Aliados atacantes'
                }
                className="px-6 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
              >
                ⚔️ Confirmar Ataque ({selectedAttackerIds.length})
              </button>
            )}

            {gameState.phase === 'DECLARACION_BLOQUEO' && !isMyTurn && !gameState.pendingChoice && (
              <button
                onClick={handleConfirmBlocks}
                className="px-6 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
              >
                🛡️ Confirmar Bloqueos ({Object.keys(blockAssignments).length})
              </button>
            )}

            {gameState.phase === 'GUERRA_TALISMANES' && gameState.talismansPriority === myRole && (
              <button
                onClick={handlePassTalismanPriority}
                className="px-5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
              >
                ⏭️ Pasar Prioridad
              </button>
            )}

            {gameState.phase === 'ASIGNACION_DANO' && gameState.lastCombatDamage?.damagedRole === myRole && (
              <button
                onClick={() => handleAdvancePhase()}
                className="px-5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-cinzel font-bold text-xs uppercase shadow-md transition-all active:scale-95"
              >
                ⏭️ Continuar a Fase Final
              </button>
            )}
          </div>
        </div>

        {/* Blocker Assignment Helper Strip during DECLARACION_BLOQUEO */}
        {gameState.phase === 'DECLARACION_BLOQUEO' && !isMyTurn && rivalState.lineaAtaque.length > 0 && (
          <div className="shrink-0 max-h-24 overflow-y-auto bg-sky-950/50 border border-sky-500/40 rounded-xl px-3 py-1.5 flex flex-col gap-1.5">
            {gameState.pendingChoice ? (
              <div className="text-[11px] font-cinzel font-bold text-amber-300 animate-pulse">
                ⏳ Esperando a que {rivalName} elija bloqueador para Dragón de Bronce...
              </div>
            ) : (
              <>
                <div className="text-[11px] font-cinzel font-bold text-sky-300">
                  🛡️ Asignar Bloqueadores (o activa Tótem Maldito en tu Línea de Apoyo)
                </div>
                <div className="flex flex-wrap gap-3">
                  {rivalState.lineaAtaque.map((atk) => {
                    const forcedBlkId = gameState.forcedBlockAssignments?.[atk.instanceId];
                    const forcedBlk = forcedBlkId
                      ? myState.lineaDefensa.find((d) => d.instanceId === forcedBlkId)
                      : undefined;
                    const assignedBlockerId = forcedBlkId || blockAssignments[atk.instanceId] || '';
                    const eligibleBlockers = myState.lineaDefensa.filter((d) => {
                      const effectiveAssignments = {
                        ...blockAssignments,
                        ...(gameState.forcedBlockAssignments || {}),
                      };
                      const usedCount = Object.entries(effectiveAssignments).filter(
                        ([aId, bId]) => aId !== atk.instanceId && bId === d.instanceId
                      ).length;
                      return (
                        !d.cannotDefend &&
                        (!atk.unblockable || d.canBlockUnblockableThisTurn) &&
                        usedCount < getAllyBlockLimit(d)
                      );
                    });
                    return (
                      <div
                        key={atk.instanceId}
                        className="flex items-center gap-2 bg-neutral-900/90 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-amber-200">
                          ⚔️ {atk.card.name} ({atk.currentStrength} F){atk.unblockable ? ' [Imbloqueable]' : ''}
                        </span>
                        <span className="text-neutral-400">←</span>
                        {forcedBlk ? (
                          <span className="px-2 py-1 rounded bg-red-950/80 border border-red-500/60 text-xs text-red-200 font-semibold">
                            🔒 {forcedBlk.card.name} ({forcedBlk.currentStrength} F) [Forzado por Dragón de Bronce]
                          </span>
                        ) : (
                          <select
                            value={assignedBlockerId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBlockAssignments((prev) => {
                                const next = { ...prev };
                                if (!val) {
                                  delete next[atk.instanceId];
                                } else {
                                  next[atk.instanceId] = val;
                                }
                                return next;
                              });
                            }}
                            className="bg-neutral-950 border border-sky-500/50 rounded px-2 py-1 text-xs text-sky-200"
                          >
                            <option value="">Sin bloquear (Daño Directo)</option>
                            {eligibleBlockers.map((d) => (
                              <option key={d.instanceId} value={d.instanceId}>
                                {d.card.name} ({d.currentStrength} F)
                                {getAllyBlockLimit(d) > 1 ? ` [Bloquea ${getAllyBlockLimit(d)}]` : ''}
                                {d.canBlockUnblockableThisTurn ? ' [Bloquea Imbloqueables]' : ''}
                                {d.forcedBlockOriginalOwner ? ' [Tótem Maldito]' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* My Playmat (Bottom) */}
        <div className="flex-1 min-h-0 flex flex-col">
          <PlaymatBoard
            owner="player"
            state={myState}
            rivalState={rivalState}
            isPlayer={true}
            activePlayer={gameState.activeRole === myRole ? 'player' : 'cpu'}
            phase={gameState.phase}
            deckName={myDeckName}
            isDualView={true}
            hideHeader={true}
            playmatId={myPlaymatId}
            cardBackId={myCardBackId}
            selectedAttackerIds={selectedAttackerIds}
            blockAssignments={blockAssignments}
            abilitiesUsedThisTurn={gameState.abilitiesUsedThisTurn}
            goldAbilitiesDisabled={goldAbilitiesDisabled}
            canActivateGuerraAbilities={canActivateGuerraAbilities}
            assigningWeaponCard={assigningWeaponCard}
            playerOroJugadoEsteTurno={myState.oroJugadoEsteTurno}
            onOpenCardDetail={handleOpenCardDetail}
            onOpenGraveyard={(title, cards) => setZoneModal({ isOpen: true, title, cards })}
            onOpenBanish={(title, cards) => setZoneModal({ isOpen: true, title, cards })}
            onActivateAbility={handleActivateAbility}
            onToggleAttacker={handleToggleAttacker}
            onAssignBlocker={handleAssignBlocker}
            onAssignWeaponTarget={(targetAllyId) => {
              if (assigningWeaponCard) {
                handlePlayCard(assigningWeaponCard, targetAllyId);
                setAssigningWeaponCard(null);
              }
            }}
          />
        </div>

        {/* Player Hand Tray (Desplegable al acercar el mouse) */}
        <div
          className="relative z-30 shrink-0 w-full h-8"
          onMouseEnter={() => setIsHandHovered(true)}
          onMouseLeave={() => setIsHandHovered(false)}
        >
          {/* Compact collapsed trigger bar */}
          <div
            onClick={() => setIsHandHovered((prev) => !prev)}
            className="h-8 w-full bg-neutral-900/95 border border-amber-600/35 hover:border-amber-400/70 rounded-xl px-3 flex items-center justify-between backdrop-blur-md shadow-lg cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 text-[11px] font-cinzel font-bold text-amber-300">
              <span>🎴 Tu Mano ({myState.mano.length})</span>
              {((!isMyTurn && gameState.phase === 'VIGILIA') ||
                (gameState.phase === 'GUERRA_TALISMANES' && gameState.talismansPriority === myRole)) && (
                <span className="px-1.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-500/60 text-fuchsia-300 text-[9px] font-sans animate-pulse">
                  ⚡ Puedes jugar Talismanes
                </span>
              )}
            </div>
            <span className="hidden md:inline text-[10px] text-amber-200/75 font-medium tracking-wide">
              ▲ Acerca el cursor aquí para ver y jugar tu mano
            </span>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <span className="font-mono">
                Oro: <strong className="text-amber-400 font-bold">{myState.reservaOro} 🪙</strong>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHandPinned((prev) => !prev);
                }}
                className={`px-2 py-0.5 rounded border text-[9px] font-semibold transition-colors cursor-pointer ${
                  isHandPinned
                    ? 'bg-amber-600/30 border-amber-400 text-amber-200'
                    : 'bg-neutral-800/80 border-neutral-700 hover:border-amber-500/60 text-neutral-300'
                }`}
                title="Fijar o soltar la mano desplegada"
              >
                {isHandPinned ? '📌 Fijada' : '📌 Fijar'}
              </button>
            </div>
          </div>

          {/* Hover / Pinned Expanded Drawer Overlay */}
          {(isHandHovered || isHandPinned) && !assigningWeaponCard && (
            <div className="absolute bottom-0 inset-x-0 z-40 w-full bg-neutral-950/95 border-2 border-amber-500/60 rounded-t-2xl rounded-b-xl px-2.5 py-1.5 backdrop-blur-xl shadow-[0_-14px_45px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-amber-500/20 mb-1 text-[11px]">
                <span className="font-cinzel font-bold text-amber-300 flex items-center gap-2">
                  🎴 Tu Mano ({myState.mano.length})
                  {!isMyTurn && gameState.phase === 'VIGILIA' && (
                    <span className="text-[10px] text-fuchsia-400 font-sans animate-pulse font-normal">
                      (Puedes jugar Talismanes)
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2.5 text-[10px] text-neutral-300">
                  <span className="font-mono">
                    Oro: <strong className="text-amber-400">{myState.reservaOro} 🪙</strong>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsHandPinned((prev) => !prev);
                    }}
                    className={`px-2 py-0.5 rounded border text-[9px] font-semibold transition-colors cursor-pointer ${
                      isHandPinned
                        ? 'bg-amber-600/35 border-amber-400 text-amber-200'
                        : 'bg-neutral-800/90 border-neutral-700 hover:border-amber-500/60 text-neutral-300'
                    }`}
                    title={isHandPinned ? 'Soltar mano fija' : 'Mantener mano fijada'}
                  >
                    {isHandPinned ? '📌 Fijada' : '📌 Fijar'}
                  </button>
                </div>
              </div>

              <div className="relative h-[144px] xl:h-[168px] 2xl:h-[184px] w-full pt-0.5">
                {myState.mano.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-neutral-500 italic">
                    Tu mano está vacía.
                  </div>
                ) : (
                  <div
                    className={`absolute inset-0 flex items-center ${
                      myState.mano.length > 9
                        ? '-space-x-3'
                        : myState.mano.length > 7
                        ? '-space-x-1.5'
                        : 'gap-2'
                    } ${myState.mano.length > 10 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                  >
                {myState.mano.map((card, idx) => {
                  const eligibleGold = getEligibleGoldCards(myState.oroCards, card);
                  const canAfford = eligibleGold.length >= card.cost;
                  const isGold = card.type === 'Oro';
                  const isTalisman = card.type === 'Talismán';
                  const isCuatroFuertes = isCuatroFuertesVientosCard(card);
                  const isAtaqueAliento = isAtaqueDeAlientoCard(card);
                  const isSerIncorporeo = isSerIncorporeoCard(card);
                  const isSantoGrial = isSantoGrialCard(card);
                  const isVigiliaOnlyTalisman =
                    isBarcoCard(card) || isElJuezCard(card) || isTransmutacionCard(card);
                  const circuloEternoActivo = isCirculoEternoInPlay(myState, rivalState);
                  const blockedByUniqueness =
                    !isGold &&
                    !isTalisman &&
                    isCardEffectivelyUnique(card, myState, rivalState) &&
                    hasDuplicateCopyInPlayForSide(card, myState, rivalState);
                  const hasActiveAttack = isAttackActiveInGame(
                    gameState.phase,
                    myState.lineaAtaque,
                    rivalState.lineaAtaque
                  );
                  const talismansLocked = Boolean(
                    gameState.talismansBlockedThisTurn || areTalismansBlockedThisTurn(myState, rivalState)
                  );
                  const totemDeFeLimitReached =
                    gameState.phase === 'GUERRA_TALISMANES' &&
                    !talismansLocked &&
                    !canPlayTalismanInGuerra(myState, rivalState, {
                      extraTalismansBlocked: gameState.talismansBlockedThisTurn,
                    });

                  const canPlayGold = isGold && isMyTurn && gameState.phase === 'VIGILIA' && !myState.oroJugadoEsteTurno;
                  const canPlayTalismanInTurn =
                    isTalisman && !talismansLocked && !isCuatroFuertes && !isAtaqueAliento && !isSantoGrial && isMyTurn && gameState.phase === 'VIGILIA' && canAfford;
                  const canPlayTalismanGuerra =
                    isTalisman &&
                    !talismansLocked &&
                    !totemDeFeLimitReached &&
                    !isAtaqueAliento &&
                    !isSantoGrial &&
                    !isVigiliaOnlyTalisman &&
                    gameState.phase === 'GUERRA_TALISMANES' &&
                    gameState.talismansPriority === myRole &&
                    (!isCuatroFuertes || hasActiveAttack) &&
                    canAfford;
                  const canPlayTalismanAttackResponse =
                    isCuatroFuertes &&
                    !talismansLocked &&
                    !totemDeFeLimitReached &&
                    hasActiveAttack &&
                    (gameState.phase === 'DECLARACION_BLOQUEO' ||
                      (gameState.phase === 'GUERRA_TALISMANES' && gameState.talismansPriority === myRole)) &&
                    canAfford;
                  const canPlaySerIncorporeoResponse =
                    isSerIncorporeo &&
                    !talismansLocked &&
                    !isMyTurn &&
                    gameState.phase === 'DECLARACION_BLOQUEO' &&
                    myState.lineaDefensa.length > 0 &&
                    canAfford;
                  const canPlayAtaqueAlientoResponse =
                    isAtaqueAliento &&
                    !talismansLocked &&
                    gameState.phase === 'ASIGNACION_DANO' &&
                    gameState.lastCombatDamage?.damagedRole === myRole &&
                    (gameState.lastCombatDamage?.amount || 0) > 0 &&
                    canAfford;
                  const canPlayTalismanResponse =
                    isTalisman && !talismansLocked && !isCuatroFuertes && !isAtaqueAliento && !isSantoGrial && !isVigiliaOnlyTalisman && !isMyTurn && gameState.phase === 'VIGILIA' && canAfford;
                  const canPlayAllyOrTotemOrWeapon =
                    !isGold &&
                    !isTalisman &&
                    !blockedByUniqueness &&
                    isMyTurn &&
                    gameState.phase === 'VIGILIA' &&
                    canAfford;

                  const isPlayable =
                    canPlayGold ||
                    canPlayTalismanInTurn ||
                    canPlayTalismanGuerra ||
                    canPlayTalismanAttackResponse ||
                    canPlaySerIncorporeoResponse ||
                    canPlayAtaqueAlientoResponse ||
                    canPlayTalismanResponse ||
                    canPlayAllyOrTotemOrWeapon;

                  const cardPlayLabel = canPlayAtaqueAlientoResponse
                    ? `🔥 Devolver ${gameState.lastCombatDamage?.amount || 0} de Daño (${card.cost} 🪙)`
                    : canPlaySerIncorporeoResponse
                    ? `👻 Habilitar Bloqueo vs Imbloqueables (${card.cost} 🪙)`
                    : canPlayTalismanAttackResponse
                    ? `🌪️ Responder al Ataque (${card.cost} 🪙)`
                    : undefined;
                  const cardCannotPlayReason =
                    isTalisman && talismansLocked
                      ? 'Sir Gawein o Loth impide jugar Talismanes durante el resto de este turno.'
                      : isTalisman && totemDeFeLimitReached
                      ? '✝️ Tótem de Fe está en juego: durante la Guerra de Talismanes solo puedes jugar 1 Talismán.'
                      : isSantoGrial
                      ? 'Santo Grial solo se puede jugar en respuesta a que una carta bajo tu control en juego sea destruida (se activará automáticamente ante una destrucción).'
                      : isVigiliaOnlyTalisman && (!isMyTurn || gameState.phase !== 'VIGILIA')
                      ? `"${card.name}" solo se puede jugar durante tu Fase de Vigilia.`
                      : isAtaqueAliento && !canPlayAtaqueAlientoResponse
                      ? gameState.phase === 'ASIGNACION_DANO' && gameState.lastCombatDamage?.damagedRole === myRole
                        ? `No tienes suficiente Oro (${myState.reservaOro}/${card.cost} 🪙).`
                        : 'Ataque de Aliento solo se puede jugar una vez se resuelva el daño de ataque recibido en tu Mazo Castillo.'
                      : isCuatroFuertes && !hasActiveAttack
                      ? 'Cuatro Fuertes Vientos solo se puede utilizar en respuesta a un ataque (del usuario o rival).'
                      : blockedByUniqueness
                      ? circuloEternoActivo
                        ? `⭕ El Círculo Eterno: todas las cartas (salvo Oros) son Cartas Únicas y ya tienes una copia de "${card.name}" en juego.`
                        : `"${card.name}" es Carta Única y ya tienes una copia en juego.`
                      : !canAfford && !isGold
                      ? `No tienes suficiente Oro (${myState.reservaOro}/${card.cost} 🪙).`
                      : undefined;

                  return (
                    <div
                      key={`${card.id}-${idx}`}
                      onClick={() => {
                        if (isPlayable) {
                          if (card.type === 'Oro') {
                            handlePlayGold(card);
                          } else if (card.type === 'Arma') {
                            setAssigningWeaponCard(card);
                          } else {
                            handlePlayCard(card);
                          }
                        } else {
                          handleOpenCardDetail(
                            card,
                            'Tu Mano',
                            isPlayable,
                            cardPlayLabel,
                            undefined,
                            undefined,
                            false,
                            undefined,
                            false,
                            cardCannotPlayReason
                          );
                        }
                      }}
                      className={`relative h-full aspect-[63/88] shrink-0 cursor-pointer transition-transform duration-150 origin-bottom hover:z-40 hover:-translate-y-2 hover:scale-[1.15] ${
                        isPlayable
                          ? canPlayTalismanResponse || canPlayTalismanAttackResponse || canPlaySerIncorporeoResponse || canPlayAtaqueAlientoResponse
                            ? 'ring-2 ring-fuchsia-400 rounded-md shadow-[0_0_12px_rgba(232,121,249,0.6)] animate-pulse'
                            : 'ring-2 ring-amber-500/80 rounded-md'
                          : 'opacity-75'
                      }`}
                      title={isPlayable ? (cardPlayLabel || 'Clic para jugar') : (cardCannotPlayReason || 'Ver detalle')}
                    >
                      <MythosCard card={card} size="fill" interactive={false} />
                    </div>
                  );
                })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Right Side Panel: Activity Log & Online Chat */}
        <ActivityLogSidebar
          logs={[...gameState.logs].reverse()}
          title="Resumen de Actividades"
          chatMessages={chatMessages}
          myRole={myRole}
          chatInput={chatInput}
          onChatInputChange={setChatInput}
          onSendChat={handleSendChatMessage}
        />
      </div>

      {/* Decision Modal for Choices (e.g. Dragón de Plata, Misil Mágico, Hobgoblin) */}
      {gameState.pendingChoice && gameState.pendingChoice.targetRole === myRole && (
        <DecisionModal
          isOpen={true}
          title={gameState.pendingChoice.choiceInfo.title}
          cardName={gameState.pendingChoice.choiceInfo.cardName}
          description={gameState.pendingChoice.choiceInfo.description}
          options={gameState.pendingChoice.choiceInfo.options}
          onChoose={handleResolveChoice}
          onCancel={() => {}}
        />
      )}

      {/* Caballo de Batalla / Sir Baldwin Top Castillo Reorder Modal */}
      {gameState.pendingTop4Reorder && gameState.pendingTop4Reorder.targetRole === myRole && (
        <CastilloReorderModal
          isOpen={true}
          allyName={gameState.pendingTop4Reorder.allyName}
          cards={gameState.pendingTop4Reorder.cards}
          mode={gameState.pendingTop4Reorder.sourceKind || 'caballo'}
          onConfirm={(orderedCards) =>
            onSendGameAction('RESOLVE_TOP4_REORDER', {
              orderedCardIds: orderedCards.map((c) => c.id),
            })
          }
        />
      )}

      {/* Card Inspection Modal */}
      {inspectedCard && (
        <CardModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
          onPlayCard={
            inspectCanPlay
              ? () => {
                  setInspectedCard(null);
                  if (inspectedCard.type === 'Oro') {
                    handlePlayGold(inspectedCard);
                  } else if (inspectedCard.type === 'Arma') {
                    setAssigningWeaponCard(inspectedCard);
                  } else {
                    handlePlayCard(inspectedCard);
                  }
                }
              : undefined
          }
          playLabel={inspectPlayLabel}
          canPlay={inspectCanPlay}
          cannotPlayReason={inspectCannotPlayReason}
          onActivateAbility={
            inspectCanActivate && inspectInstanceId
              ? () => {
                  setInspectedCard(null);
                  handleActivateAbility(inspectedCard, inspectInstanceId);
                }
              : undefined
          }
          activateLabel={inspectActivateLabel}
        />
      )}

      {/* Zone Inspector Modal (Graveyard / Banish) */}
      {zoneModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in"
          onClick={() => setZoneModal({ isOpen: false, title: '', cards: [] })}
        >
          <div
            className="p-5 rounded-2xl bg-neutral-900 border border-neutral-700 max-w-2xl w-full max-h-[80vh] flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-lg font-cinzel font-bold text-amber-300 flex items-center gap-2">
                <span>🪦</span> {zoneModal.title} (
                {(zoneModal.isOwnCementerio ? myState.cementerio : zoneModal.cards).length})
              </h3>
              <button
                onClick={() => setZoneModal({ isOpen: false, title: '', cards: [] })}
                className="text-neutral-400 hover:text-white text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-neutral-400">
              Esta zona es de conocimiento público. Haz clic en cualquier carta para examinarla.
            </p>
            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3 py-2 pr-1">
              {(zoneModal.isOwnCementerio ? myState.cementerio : zoneModal.cards).length === 0 ? (
                <div className="col-span-2 sm:col-span-4 text-center py-10 text-neutral-500 italic">
                  No hay cartas en esta zona actualmente.
                </div>
              ) : (
                (zoneModal.isOwnCementerio ? myState.cementerio : zoneModal.cards).map((c, i) => {
                  const piquerosUniqueOk = !(
                    isCardEffectivelyUnique(c, myState, rivalState) &&
                    hasDuplicateCopyInPlayForSide(c, myState, rivalState)
                  );
                  const canSummonPiqueros =
                    Boolean(zoneModal.isOwnCementerio) &&
                    isPiquerosCard(c) &&
                    isMyTurn &&
                    gameState.phase === 'VIGILIA' &&
                    piquerosUniqueOk;
                  const piquerosAffordable =
                    canSummonPiqueros &&
                    getEligibleGoldCards(myState.oroCards, c).length >= (c.cost || 0);
                  return (
                    <div
                      key={`${c.id}-${i}`}
                      className="flex flex-col items-center gap-1 cursor-pointer transform hover:scale-105 transition-transform p-2 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-amber-600/50"
                      onClick={() => handleOpenCardDetail(c, zoneModal.title, false)}
                      title="Clic para ver detalle"
                    >
                      <MythosCard card={c} size="sm" interactive={false} />
                      <span className="text-[11px] text-neutral-300 font-cinzel truncate max-w-[130px] font-semibold text-center mt-1">
                        {c.name}
                      </span>
                      <span className="text-[9px] text-neutral-400">
                        {c.type} {c.race !== 'Sin Raza' ? `· ${c.race}` : ''}
                      </span>
                      {canSummonPiqueros && (
                        <button
                          type="button"
                          disabled={!piquerosAffordable}
                          onClick={(e) => {
                            e.stopPropagation();
                            soundFx.playSummon();
                            onSendGameAction('SUMMON_FROM_GRAVEYARD', { card: c });
                          }}
                          className={`mt-1 w-full py-1 px-2 rounded-lg text-[10px] font-cinzel font-bold transition-colors ${
                            piquerosAffordable
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-md'
                              : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                          }`}
                        >
                          ⚔️ Invocar ({c.cost} 🪙)
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="pt-3 border-t border-neutral-800 flex justify-end">
              <button
                onClick={() => setZoneModal({ isOpen: false, title: '', cards: [] })}
                className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-200 font-medium cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lord Fergus Macloud Castillo Mill Choice Modal */}
      {fergusMillModal && (
        <DecisionModal
          isOpen={true}
          title="⚔️ LORD FERGUS MACLOUD — BOTAR 3 CARTAS"
          cardName={fergusMillModal.card.name}
          description={`Para poder declarar atacante a "${fergusMillModal.card.name}" este turno, debes botar las ${fergusMillModal.count} cartas superiores de tu Mazo Castillo al Cementerio.${
            myState.castillo.length === fergusMillModal.count
              ? ' (⚠️ Tu Mazo Castillo quedará en 0 cartas).'
              : ''
          }`}
          options={[
            {
              id: 'online_fergus_mill_confirm',
              label: `🏰 Botar ${fergusMillModal.count} cartas del Mazo Castillo`,
              description:
                fergusMillModal.mode === 'single'
                  ? 'Envía las 3 cartas superiores de tu Mazo Castillo al Cementerio y habilita a Lord Fergus Macloud como atacante este turno.'
                  : `Envía ${fergusMillModal.count} cartas del tope de tu Mazo Castillo al Cementerio y ejecuta el ataque.`,
              icon: '⚔️',
            },
            {
              id: 'online_fergus_mill_cancel',
              label: '✖️ Cancelar',
              description: 'No botar cartas y mantener a Lord Fergus Macloud en Línea de Defensa.',
              icon: '🛡️',
            },
          ]}
          onChoose={(optId) => {
            const modal = fergusMillModal;
            setFergusMillModal(null);
            if (optId !== 'online_fergus_mill_confirm' || !modal) return;
            soundFx.playShieldBlock();
            if (modal.mode === 'single' && modal.allyInstanceId) {
              onSendGameAction('PAY_FERGUS_MILL', {
                instanceId: modal.allyInstanceId,
                currentSelectedIds: selectedAttackerIds,
              });
            } else {
              onSendGameAction('ADVANCE_PHASE', {
                attackers: selectedAttackerIds,
                confirmFergusMill: true,
              });
            }
          }}
          onCancel={() => setFergusMillModal(null)}
        />
      )}

      {/* Live Chat Drawer */}
      {showChatDrawer && (
        <div className="fixed right-0 top-14 bottom-0 w-80 bg-neutral-900/95 border-l border-neutral-800 p-4 z-40 flex flex-col shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
            <h4 className="font-cinzel font-bold text-amber-200 text-sm">Chat del Duelo</h4>
            <button
              onClick={() => setShowChatDrawer(false)}
              className="text-neutral-400 hover:text-white text-xs"
            >
              ✕ Cerrar
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs pr-1">
            {chatMessages.map((msg) => (
              <div key={msg.id} className="leading-relaxed">
                <span
                  className={`font-semibold mr-1.5 ${
                    msg.senderRole === 'system'
                      ? 'text-amber-500'
                      : msg.senderRole === myRole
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
            ))}
          </div>

          <form onSubmit={handleSendChatMessage} className="flex gap-2 pt-2 border-t border-neutral-800">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Mensaje..."
              maxLength={120}
              className="flex-1 bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-neutral-950 font-bold text-xs rounded-lg font-cinzel"
            >
              Enviar
            </button>
          </form>
        </div>
      )}

      {/* Combat Log Drawer */}
      {showLogDrawer && (
        <div className="fixed left-0 top-14 bottom-0 w-96 bg-neutral-900/95 border-r border-neutral-800 p-4 z-40 flex flex-col shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
            <h4 className="font-cinzel font-bold text-amber-200 text-sm">Registro de Combate Oficial</h4>
            <button
              onClick={() => setShowLogDrawer(false)}
              className="text-neutral-400 hover:text-white text-xs"
            >
              ✕ Cerrar
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-3 space-y-1.5 text-xs font-mono text-neutral-300 pr-1">
            {gameState.logs.map((log, idx) => (
              <div key={idx} className="border-b border-neutral-800/50 pb-1">
                {log}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {gameState.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-neutral-900 border border-amber-500/50 rounded-2xl max-w-lg w-full p-8 text-center shadow-2xl space-y-5">
            <div className="text-6xl">
              {gameState.winner === myRole ? '👑' : '💀'}
            </div>
            <div>
              <h2 className="text-3xl font-cinzel font-black text-amber-200 mb-2">
                {gameState.winner === myRole ? '¡VICTORIA ÉPICA!' : 'DERROTA'}
              </h2>
              <p className="text-sm text-neutral-300">
                {gameState.winner === myRole
                  ? `¡Has vencido a ${rivalName} en el Duelo Online!`
                  : `Has sido derrotado por ${rivalName}.`}
              </p>
            </div>

            {gameState.rewardSummary && (
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2.5 text-xs text-left">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Puntos obtenidos</span>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">
                    +
                    {gameState.winner === myRole
                      ? gameState.rewardSummary.winnerPointsEarned
                      : gameState.rewardSummary.loserPointsEarned}{' '}
                    Pts
                  </span>
                </div>

                {gameState.rewardSummary.wagerTransferredCard && (
                  <div className="pt-2 border-t border-neutral-800">
                    {gameState.winner === myRole ? (
                      <div className="text-emerald-300 font-semibold">
                        🃏 ¡Apuesta ganada! Conservas "{gameState.rewardSummary.winnerKeptCard?.name}" y recibes "{gameState.rewardSummary.wagerTransferredCard.name}" ({gameState.rewardSummary.wagerTransferredCard.rarity}) en tu colección.
                      </div>
                    ) : (
                      <div className="text-red-300 font-semibold">
                        🃏 Carta apostada perdida: "{gameState.rewardSummary.wagerTransferredCard.name}" fue transferida a {rivalName}.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => {
                  soundFx.playCardFlick();
                  onLeaveRoom();
                }}
                className="flex-1 py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-cinzel font-bold text-xs uppercase cursor-pointer"
              >
                Volver al Lobby
              </button>
              {onGoToShop && (
                <button
                  onClick={() => {
                    soundFx.playGoldClink();
                    onLeaveRoom();
                    onGoToShop();
                  }}
                  className="flex-1 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-cinzel font-bold text-xs uppercase cursor-pointer"
                >
                  Sobres
                </button>
              )}
              <button
                onClick={() => {
                  soundFx.playVictory();
                  onRematch();
                }}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-neutral-950 font-cinzel font-black text-xs uppercase shadow-lg cursor-pointer"
              >
                ⚔️ Revancha
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
