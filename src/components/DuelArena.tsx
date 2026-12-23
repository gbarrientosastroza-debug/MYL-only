import React, { useState, useEffect, useRef, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { CardData, TurnPhase, PlayerState, AllyInPlay, SupportInPlay } from '../types/card';
import { MythosCard } from './MythosCard';
import { DarRulesModal } from './DarRulesModal';
import { CardModal } from './CardModal';
import { CardPickerModal } from './CardPickerModal';
import { DecisionModal } from './DecisionModal';
import { CastilloReorderModal } from './CastilloReorderModal';
import { FieldInspectorModal } from './FieldInspectorModal';
import {
  ResponseWindowModal,
  ResponseTriggerEvent,
  ResponseActionOption,
} from './ResponseWindowModal';
import { AbilityAuditModal } from './AbilityAuditModal';
import { getAvailableResponseActions } from '../services/responseEngine';
import { PlaymatBoard } from './PlaymatBoard';
import { ActivityLogSidebar } from './ActivityLogSidebar';
import { soundFx } from '../utils/soundFx';
import { getInitialGoldById } from '../utils/cosmetics';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import { SavedDeck, loadAllSavedDecks, setActiveCpuDeck } from '../utils/deckStorage';
import { generateRandomDeck } from '../utils/randomDeckGenerator';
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
  isEntryAbilityOnly,
  allyCanAttackOnEntry,
  allyCannotAttack,
  getEligibleGoldCards,
  payGoldForCard,
  isBanishAtTurnEndAlly,
  checkLeavingPlayAllies,
  isProtectedByElPoeta,
  isCuatroFuertesVientosCard,
  isAtaqueDeAlientoCard,
  isKnightBlockedByEspadaEnLaPiedra,
  isAttackActiveInGame,
  isSirGaweinCard,
  isCorneliusCard,
  hasCaballoDeBatallaTrait,
  areTalismansBlockedThisTurn,
  resolveSirGaweinBanish,
  getCorneliusEligibleTargets,
  resolveCorneliusBanishAndDestroy,
  applyArmaduraDelSolOnTalismanWarPlay,
  destroyJuicioDeDiosTarget,
  getJuicioDeDiosTargets,
  isSerIncorporeoCard,
  isLasTresHermanasCard,
  isSantoGrialCard,
  isStonehageCard,
  isSirBaldwinCard,
  isBarcoCard,
  isElJuezCard,
  isMagoMerlinCard,
  isAllyAttackLockedByBanshee,
  isMandatoryAttacker,
  shouldBanishAllyOnDestroy,
  routeDestroyedAllyToZone,
  areGoldAbilitiesDisabled,
  enforceStonehageGoldEffects,
  getAllyBlockLimit,
  canPlaySantoGrialResponse,
  resolveSantoGrialSaveCard,
  autoReorderTop3ForCpu,
  isTotemDeFeInPlay,
  canPlayTalismanInGuerra,
  isLothCard,
  shouldBanishDestroyerOfAlly,
  banishCardThatDestroyedWyvern,
  isEffectiveCaballero,
  isPiquerosCard,
  summonPiquerosFromGraveyard,
  isYermoCard,
  isTalismanCeltaCard,
  applyTotemCeltaMillOnPlay,
  isLordFergusCard,
  banishCementerioCardForBossus,
  buildTotemDeBossusChoice,
  getYermoTargets,
  getTalismanCeltaTargets,
  isSanJorgeYElDragonCard,
  countOpponentDragonsInPlay,
  isAllyImmuneToTalismans,
  isDragonDeBronceCard,
  getDragonDeBronceEligibleBlockers,
  pickSmartDragonDeBronceBlockerForCpu,
  applyBasoonOnDragonPlay,
  isSirBedivereCard,
  pickSmartSirBedivereGuessForCpu,
  resolveSirBedivereGuess,
  isDragonRace,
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
  pickBestCirculoKeeperKey,
  resolveCirculoEternoDuplicateGroup,
  buildCirculoEternoChoice,
  DestroyedCardSaveCandidate,
  TopCastilloReorderRequest,
  TutorRequest,
  ChoiceRequest,
  DiscardRequest,
  AbilityExecutionResult,
} from '../services/abilityEngine';
import { abilityLogger } from '../services/abilityLogger';

import { CampaignStage } from '../utils/campaigns';

interface DuelArenaProps {
  playerDeck: CardData[];
  playerDeckName?: string;
  cpuDeck?: CardData[];
  cpuDeckName?: string;
  campaignStage?: CampaignStage | null;
  nextCampaignStage?: CampaignStage | null;
  cpuDifficulty?: 1 | 2 | 3 | 4 | 5;
  playerPlaymatId?: string;
  playerCardBackId?: string;
  playerInitialGoldId?: string;
  onExitDuel: () => void;
  onGoToDeckBuilder: () => void;
  onChangeCpuDeck?: (deck: SavedDeck) => void;
  onGoToMultiplayer?: () => void;
  onGoToShop?: () => void;
  onGoToCampaigns?: () => void;
  onStartNextCampaignStage?: (stage: CampaignStage) => void;
  onDuelStart?: (campaignStageId?: string) => Promise<string | null>;
  onDuelFinished?: (
    outcome: 'win' | 'loss',
    matchTicket?: string | null
  ) => Promise<{
    pointsEarned: number;
    totalPoints: number;
    campaignBonusEarned?: number;
  } | null>;
}

export const DuelArena: React.FC<DuelArenaProps> = ({
  playerDeck,
  playerDeckName = 'Caballeros de Camelot',
  cpuDeck,
  cpuDeckName = 'Dragones Sagrados',
  campaignStage = null,
  nextCampaignStage = null,
  cpuDifficulty = 2,
  playerPlaymatId = 'classic',
  playerCardBackId = 'classic',
  playerInitialGoldId = 'oro_inicial',
  onExitDuel,
  onGoToDeckBuilder,
  onChangeCpuDeck,
  onGoToMultiplayer,
  onGoToShop,
  onGoToCampaigns,
  onStartNextCampaignStage,
  onDuelStart,
  onDuelFinished,
}) => {
  const [turn, setTurn] = useState<number>(1);
  const [phase, setPhase] = useState<TurnPhase>('AGRUPACION');
  const [activePlayer, setActivePlayer] = useState<'player' | 'cpu'>('player');
  const [viewMode, setViewMode] = useState<'dual' | 'player' | 'cpu'>('dual');
  const [rivalRotated180, setRivalRotated180] = useState<boolean>(true);
  const [rivalCardsUpright, setRivalCardsUpright] = useState<boolean>(true);
  const [currentCpuDeckName, setCurrentCpuDeckName] = useState<string>(
    cpuDeckName || 'Dragones Sagrados'
  );
  const [currentCpuDeckCards, setCurrentCpuDeckCards] = useState<CardData[]>(
    cpuDeck && cpuDeck.length > 0 ? cpuDeck : []
  );
  const [showCpuDeckModal, setShowCpuDeckModal] = useState<boolean>(false);
  const [availableSavedDecks, setAvailableSavedDecks] = useState<SavedDeck[]>([]);
  const [selectedAttackerIds, setSelectedAttackerIds] = useState<string[]>([]);
  const [blockAssignments, setBlockAssignments] = useState<Record<string, string>>({}); // attackerInstanceId -> blockerInstanceId
  const [talismansPriority, setTalismansPriority] = useState<'defender' | 'attacker'>('defender');
  const [talismansConsecutivePasses, setTalismansConsecutivePasses] = useState<number>(0);
  const [pendingCpuCombatResolution, setPendingCpuCombatResolution] = useState<(() => void) | null>(null);
  const [winner, setWinner] = useState<'player' | 'cpu' | null>(null);
  const [matchReward, setMatchReward] = useState<{
    pointsEarned: number;
    totalPoints: number;
    campaignBonusEarned?: number;
  } | null>(null);
  const matchTicketRef = useRef<string | null>(null);
  const matchTicketPromiseRef = useRef<Promise<string | null> | null>(null);
  const rewardClaimedRef = useRef<boolean>(false);
  const effectiveDifficulty = campaignStage ? campaignStage.difficulty : cpuDifficulty;
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [assigningWeaponCard, setAssigningWeaponCard] = useState<CardData | null>(null);
  const [abilitiesUsedThisTurn, setAbilitiesUsedThisTurn] = useState<Record<string, number>>({});
  const [isHandHovered, setIsHandHovered] = useState<boolean>(false);
  const [isHandPinned, setIsHandPinned] = useState<boolean>(false);

  const [cardPickerState, setCardPickerState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    filterLabel?: string;
    cards: CardData[];
    maxSelect: number;
    tutorInfo?: TutorRequest;
    onComplete?: (updatedPlayer: PlayerState, updatedCpu: PlayerState) => void;
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    cards: [],
    maxSelect: 1,
  });

  const [discardPickerState, setDiscardPickerState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    filterLabel?: string;
    cards: CardData[];
    maxSelect: number;
    minSelect?: number;
    discardInfo?: DiscardRequest;
    onComplete?: (updatedPlayer: PlayerState, updatedCpu: PlayerState) => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    cards: [],
    maxSelect: 1,
    minSelect: 1,
  });

  const [decisionState, setDecisionState] = useState<{
    isOpen: boolean;
    choiceInfo?: ChoiceRequest;
    pendingPlayerState?: PlayerState;
    pendingCpuState?: PlayerState;
    activationInstanceId?: string;
    onComplete?: (updatedPlayer: PlayerState, updatedCpu: PlayerState, chosenOptionId?: string) => void;
  }>({
    isOpen: false,
  });

  const [top4ReorderState, setTop4ReorderState] = useState<{
    isOpen: boolean;
    mode?: 'caballo' | 'baldwin';
    allyName: string;
    allyInstanceId: string;
    cards: CardData[];
    pendingPlayer: PlayerState;
    pendingCpu: PlayerState;
    onComplete?: (updatedPlayer: PlayerState, updatedCpu: PlayerState) => void;
  } | null>(null);

  const [revealedOpponentHand, setRevealedOpponentHand] = useState<{
    isOpen: boolean;
    sourceCardName: string;
    cards: CardData[];
    onClose?: () => void;
  } | null>(null);

  const [responseWindowState, setResponseWindowState] = useState<{
    isOpen: boolean;
    triggerEvent: ResponseTriggerEvent;
    title: string;
    description: string;
    sourceCard?: CardData;
    lastDamageDealt?: number;
    onContinue?: () => void;
    onResolve?: (annulled: boolean, shuffledToCastle?: boolean, forcedBlocker?: AllyInPlay) => void;
  }>({
    isOpen: false,
    triggerEvent: 'POST_ORO_PRE_VIGILIA',
    title: '',
    description: '',
  });

  const [showFieldInspector, setShowFieldInspector] = useState<boolean>(false);

  const [combatDamagePrevented, setCombatDamagePrevented] = useState<boolean>(false);
  const [playerBlockPromptState, setPlayerBlockPromptState] = useState<{
    isOpen: boolean;
    attacker: AllyInPlay;
    eligibleBlockers: AllyInPlay[];
    onSelectBlocker: (blocker: AllyInPlay) => void;
    onLetDamagePass: () => void;
  } | null>(null);
  const [codexPromptState, setCodexPromptState] = useState<{
    isOpen: boolean;
    pendingAttackerStrength: number;
    pendingAttackerName: string;
    onConfirmBanish: () => void;
    onDecline: () => void;
  } | null>(null);

  const [rivalResponsePrompt, setRivalResponsePrompt] = useState<{
    rivalCard: CardData;
    onAnnul: () => void;
    onPass: () => void;
  } | null>(null);

  const [inspectedCardData, setInspectedCardData] = useState<{
    card: CardData;
    sourceZone?: string;
    canPlay?: boolean;
    playLabel?: string;
    cannotPlayReason?: string;
    attachedWeapons?: CardData[];
    effectiveStrength?: number;
    canActivate?: boolean;
    activateLabel?: string;
    isExhausted?: boolean;
    instanceId?: string;
    allyInstanceId?: string;
  } | null>(null);

  const [graveyardViewer, setGraveyardViewer] = useState<{
    title: string;
    cards: CardData[];
    isPlayerCementerio?: boolean;
  } | null>(null);

  const [gameAlert, setGameAlert] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [showAuditModal, setShowAuditModal] = useState<boolean>(false);
  const [isProcessingStep, setIsProcessingStep] = useState<boolean>(false);

  const notify = (msg: string) => {
    setGameAlert(msg);
    addLog(`⚠️ ${msg}`);
    setTimeout(() => setGameAlert(null), 3500);
  };

  const addLog = (msg: string) => {
    setLogs((prev) => [msg, ...prev.slice(0, 45)]);
  };

  const handleSummonPiquerosFromGraveyard = (card: CardData) => {
    if (activePlayer !== 'player' || phase !== 'VIGILIA') {
      notify('Piqueros solo puede ser invocado desde el Cementerio durante tu Fase de Vigilia.');
      return;
    }
    const curP = playerRef.current || player;
    const curC = cpuRef.current || cpu;
    const res = summonPiquerosFromGraveyard(card.id, curP, curC);
    if (!res.success) {
      notify(res.logMessage);
      return;
    }
    const nextP = recalculateContinuousAuras(res.updatedActor, curC);
    const nextC = recalculateContinuousAuras(curC, nextP);
    playerRef.current = nextP;
    cpuRef.current = nextC;
    setPlayer(nextP);
    setCpu(nextC);
    soundFx.playSummon();
    addLog(res.logMessage);
    setGraveyardViewer((prev) =>
      prev && prev.isPlayerCementerio ? { ...prev, cards: nextP.cementerio } : prev
    );
  };

  const openCardDetail = (
    card: CardData,
    sourceZone: string,
    canPlay: boolean = false,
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
    soundFx.playCardFlick();
    setInspectedCardData({
      card,
      sourceZone,
      canPlay,
      playLabel,
      cannotPlayReason,
      attachedWeapons,
      effectiveStrength,
      canActivate,
      activateLabel,
      isExhausted,
      instanceId,
      allyInstanceId,
    });
  };

  // Build initial Oro (DAR 4.2.5) using player's equipped Oro Inicial or default 'oro_inicial'
  const getBasicOro = (initialGoldId: string = 'oro_inicial'): CardData => {
    const item = getInitialGoldById(initialGoldId);
    return {
      id: `oro-basico-init-${item.id}`,
      number: 236,
      totalInSet: 236,
      edition: 'ESPADA SAGRADA',
      name: item.name.toUpperCase(),
      type: 'Oro',
      race: 'Sin Raza',
      strength: 0,
      cost: 0,
      flavorText: item.description,
      ability: '',
      illustrator: 'SALO S.A.',
      rarity: 'Vasallo',
      foil: 'none',
      imageUrl: item.imageUrl,
    };
  };

  // Build a legal 50-card castle deck according to DAR 4.3.1
  const createLegalDeck = (source: CardData[]): CardData[] => {
    let pool = source.length >= 15 ? [...source] : [...CANONICAL_CARDS];
    while (pool.length < 49) {
      pool = [...pool, ...CANONICAL_CARDS];
    }
    return pool
      .slice(0, 49)
      .sort(() => Math.random() - 0.5)
      .map((c, idx) => ({
        ...c,
        id: `${c.id}-inst-${idx}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      }));
  };

  // Initial Player & CPU states
  const [player, setPlayer] = useState<PlayerState>({
    id: 'player',
    name: 'Jugador (Tú)',
    castillo: [],
    mano: [],
    lineaDefensa: [],
    lineaAtaque: [],
    lineaApoyo: [],
    reservaOro: 1,
    oroCards: [],
    oroPagado: [],
    oroJugadoEsteTurno: false,
    cementerio: [],
    destierro: [],
    efectosPermanentes: ['Aura Sagrada de Espada Sagrada'],
  });

  const [cpu, setCpu] = useState<PlayerState>({
    id: 'cpu',
    name: 'Rival (CPU)',
    castillo: [],
    mano: [],
    lineaDefensa: [],
    lineaAtaque: [],
    lineaApoyo: [],
    reservaOro: 1,
    oroCards: [],
    oroPagado: [],
    oroJugadoEsteTurno: false,
    cementerio: [],
    destierro: [],
    efectosPermanentes: ['Aura Oscura del Dragón'],
  });

  const playerRef = useRef<PlayerState>(player);
  playerRef.current = player;
  const cpuRef = useRef<PlayerState>(cpu);
  cpuRef.current = cpu;
  const activePlayerRef = useRef<'player' | 'cpu'>(activePlayer);
  activePlayerRef.current = activePlayer;
  const phaseRef = useRef<TurnPhase>(phase);
  phaseRef.current = phase;
  const executeCpuAttackPhaseRef = useRef<(() => void) | null>(null);
  const executeFaseFinalRef = useRef<((activeTurnPlayer: 'player' | 'cpu', overridePlayer?: PlayerState, overrideCpu?: PlayerState) => void) | null>(null);
  const pendingJuicioSavesRef = useRef<DestroyedCardSaveCandidate[]>([]);
  const pendingJuicioReorderRef = useRef<TopCastilloReorderRequest | undefined>(undefined);
  const cpuPausedForChoiceRef = useRef<boolean>(false);

  // Resumes opponent's turn sequence after the player resolves a talisman or response out-of-turn
  const resumeCpuTurnAfterReaction = (delayMs: number = 1200) => {
    if (activePlayerRef.current !== 'cpu') return;

    setTimeout(() => {
      if (activePlayerRef.current !== 'cpu') return;

      const currentPhase = phaseRef.current;
      const curCpu = cpuRef.current;
      const curPlayer = playerRef.current;

      if (currentPhase === 'VIGILIA') {
        addLog('⏳ Talismán resuelto. El turno del Rival continúa hacia la Fase de Batalla...');
        if (executeCpuAttackPhaseRef.current) {
          executeCpuAttackPhaseRef.current();
        }
      } else if (currentPhase === 'DECLARACION_ATAQUE') {
        const activeAttacker = curCpu.lineaAtaque?.[0];
        if (!activeAttacker) {
          addLog('⚔️ El atacante rival fue eliminado por el Talismán. ¡Ataque cancelado!');
          if (executeFaseFinalRef.current) {
            executeFaseFinalRef.current('cpu', curPlayer, curCpu);
          }
          setIsProcessingStep(false);
        } else {
          addLog('⏳ Continúa el combate del Rival...');
          setPhase('DECLARACION_BLOQUEO');
        }
      } else if (currentPhase === 'DECLARACION_BLOQUEO') {
        const activeAttacker = curCpu.lineaAtaque?.[0];
        if (!activeAttacker) {
          addLog('⚔️ El atacante rival fue eliminado por el Talismán. ¡Ataque cancelado!');
          setPlayerBlockPromptState(null);
          if (executeFaseFinalRef.current) {
            executeFaseFinalRef.current('cpu', curPlayer, curCpu);
          }
          setIsProcessingStep(false);
        } else {
          addLog('⏳ Continúa la declaración de bloqueo...');
        }
      } else if (currentPhase === 'GUERRA_TALISMANES') {
        setTalismansPriority('attacker');
        setTalismansConsecutivePasses(0);
        setTimeout(() => {
          addLog('🤖 Rival atacante cede la prioridad en Guerra de Talismanes tras tu jugada. Tu turno de jugar otro Talismán o ceder prioridad.');
          setTalismansPriority('defender');
        }, 800);
      }
    }, delayMs);
  };

  // Start new game according to DAR rules
  const initGame = (customCpuSource?: CardData[]) => {
    const pDeck = createLegalDeck(playerDeck);
    const cpuSource =
      customCpuSource ||
      (currentCpuDeckCards.length > 0
        ? currentCpuDeckCards
        : cpuDeck && cpuDeck.length > 0
        ? cpuDeck
        : CANONICAL_CARDS);
    const cLegalDeck = createLegalDeck(cpuSource);

    // Initial 5-card hands (DAR 4.3.10)
    const pHand = pDeck.splice(0, 5);
    const cHand = cLegalDeck.splice(0, 5);

    // Initial basic Oro in Reserva de Oro (DAR 4.2.5 & 4.3.2)
    const basicOroPlayer = {
      ...getBasicOro(playerInitialGoldId),
      id: `oro-p-start-${Date.now()}`,
    };
    const basicOroCpu = {
      ...getBasicOro('oro_inicial'),
      id: `oro-c-start-${Date.now()}`,
    };

    setPlayer({
      id: 'player',
      name: 'Jugador (Tú)',
      castillo: pDeck,
      mano: pHand,
      lineaDefensa: [],
      lineaAtaque: [],
      lineaApoyo: [],
      reservaOro: 1,
      oroCards: [basicOroPlayer],
      oroPagado: [],
      oroJugadoEsteTurno: false,
      cementerio: [],
      destierro: [],
      efectosPermanentes: ['Aura Sagrada de Espada Sagrada'],
    });

    setCpu({
      id: 'cpu',
      name: campaignStage ? `${campaignStage.enemyName}` : 'Rival (CPU)',
      castillo: cLegalDeck,
      mano: cHand,
      lineaDefensa: [],
      lineaAtaque: [],
      lineaApoyo: [],
      reservaOro: 1,
      oroCards: [basicOroCpu],
      oroPagado: [],
      oroJugadoEsteTurno: false,
      cementerio: [],
      destierro: [],
      efectosPermanentes: ['Aura Oscura del Dragón'],
    });

    setTurn(1);
    setPhase('AGRUPACION');
    setActivePlayer('player');
    activePlayerRef.current = 'player';
    setSelectedAttackerIds([]);
    setBlockAssignments({});
    setWinner(null);
    setMatchReward(null);
    rewardClaimedRef.current = false;
    matchTicketRef.current = null;
    matchTicketPromiseRef.current = null;
    if (onDuelStart) {
      const ticketPromise = onDuelStart(campaignStage?.id)
        .then((ticket) => {
          matchTicketRef.current = ticket;
          return ticket;
        })
        .catch(() => null);
      matchTicketPromiseRef.current = ticketPromise;
    }
    setAssigningWeaponCard(null);
    setAbilitiesUsedThisTurn({});
    cpuPausedForChoiceRef.current = false;

    setLogs([
      '⚔️ ¡Comienza el Duelo Oficial según el D.A.R. 1.0 (Primer Bloque)!',
      ...(campaignStage
        ? [
            `🗺️ Campaña: "${campaignStage.title}" vs ${campaignStage.enemyName} (${campaignStage.difficultyLabel}).`,
          ]
        : []),
      '🏰 Cada jugador inicia con 50 cartas en su Mazo Castillo y 5 cartas en mano.',
      `🛡️ Tu Mazo: "${playerDeckName}".`,
      `🤖 Mazo Rival: "${campaignStage ? campaignStage.title : currentCpuDeckName}".`,
      '🪙 Cada jugador comienza con 1 Oro en su Reserva de Oro.',
      '☀️ Turno 1: Fase de Agrupación (DAR 5.1). Pulsa "Agrupar" para pasar a Vigilia.',
    ]);
  };

  const handleSelectCpuDeck = (selectedDeck: SavedDeck) => {
    soundFx.playSummon();
    setCurrentCpuDeckName(selectedDeck.name);
    setCurrentCpuDeckCards(selectedDeck.cards);
    setActiveCpuDeck(selectedDeck);
    if (onChangeCpuDeck) {
      onChangeCpuDeck(selectedDeck);
    }
    setShowCpuDeckModal(false);
    initGame(selectedDeck.cards);
    notify(`🤖 ¡Mazo "${selectedDeck.name}" (${selectedDeck.cards.length} cartas) asignado al Bot Rival!`);
    addLog(`🤖 Mazo "${selectedDeck.name}" asignado al Rival (CPU).`);
  };

  const handleGenerateRandomCpuDeck = () => {
    soundFx.playSummon();
    const result = generateRandomDeck({
      archetype: 'random',
      goldCount: 'auto',
      saveToVault: true,
    });
    setAvailableSavedDecks(loadAllSavedDecks());
    handleSelectCpuDeck(result.deck);
    notify(`🎲 ¡Nuevo mazo aleatorio generado para el Rival: "${result.deck.name}" (${result.stats.goldCount} Oros, ${result.stats.allyCount} Aliados, ${result.stats.talismanCount} Talismanes)!`);
  };

  useEffect(() => {
    setAvailableSavedDecks(loadAllSavedDecks());
  }, [showCpuDeckModal]);

  useEffect(() => {
    if (cpuDeck && cpuDeck.length > 0) {
      setCurrentCpuDeckCards(cpuDeck);
    }
    if (cpuDeckName) {
      setCurrentCpuDeckName(cpuDeckName);
    }
    initGame(cpuDeck && cpuDeck.length > 0 ? cpuDeck : undefined);
  }, [campaignStage?.id]);

  // Check victory / loss condition: empty Castillo (DAR 4.3.1 & 7.1)
  useEffect(() => {
    if (winner) return;

    // In Mitos y Leyendas DAR 4.3.1 & 7.1: A player whose Castle Deck reaches 0 cards loses immediately!
    const gameHasStarted = turn > 1 || player.mano.length > 0 || player.lineaDefensa.length > 0;

    if (player.castillo.length === 0 && gameHasStarted) {
      setWinner('cpu');
      soundFx.playDefeat();
      addLog('💀 ¡Tu Mazo Castillo ha llegado a 0 cartas! Has perdido el duelo (DAR 4.3.1).');
    } else if (cpu.castillo.length === 0 && gameHasStarted) {
      setWinner('player');
      soundFx.playVictory();
      confetti({ particleCount: 200, spread: 90, origin: { y: 0.5 } });
      addLog('🏆 ¡El Mazo Castillo del rival ha llegado a 0 cartas! ¡Has ganado el duelo!');
    }
  }, [player.castillo.length, cpu.castillo.length, winner, turn, player.mano.length, cpu.mano.length, player.lineaDefensa.length]);

  // Claim solo duel points reward once when match finishes
  useEffect(() => {
    if (!winner || rewardClaimedRef.current || !onDuelFinished) return;
    rewardClaimedRef.current = true;
    const outcome = winner === 'player' ? 'win' : 'loss';
    (async () => {
      let ticket = matchTicketRef.current;
      if (!ticket && matchTicketPromiseRef.current) {
        ticket = await matchTicketPromiseRef.current;
      }
      if (!ticket && onDuelStart) {
        ticket = await onDuelStart(campaignStage?.id).catch(() => null);
        matchTicketRef.current = ticket;
      }
      const res = await onDuelFinished(outcome, ticket);
      if (res) setMatchReward(res);
    })().catch(() => {});
  }, [winner, onDuelFinished, onDuelStart, campaignStage?.id]);

  // ================= FASE 1: AGRUPACION (DAR 5.1) =================
  const executeAgrupacion = (targetPlayer: 'player' | 'cpu', shouldDraw?: boolean) => {
    soundFx.playCardFlick();
    const isPlayer = targetPlayer === 'player';
    // Primer Bloque DAR 5.1: El primer jugador no roba en Turno 1.
    // En todos los demás turnos (Turno >= 2 para jugador, o Turno >= 1 para CPU que es 2do), se roba 1 carta.
    const mustDraw = shouldDraw !== undefined ? shouldDraw : (isPlayer ? turn > 1 : true);

    if (isPlayer) {
      setPlayer((prev) => {
        // Return paid gold to reserve (DAR 5.1.1)
        const returnedGold = [...prev.oroCards, ...prev.oroPagado];

        // Clean out any ally that should have been banished at turn end (e.g. Dragón Demonio)
        const validAttackers = prev.lineaAtaque.filter((a) => !isBanishAtTurnEndAlly(a));
        const banishedFromAtk = prev.lineaAtaque.filter((a) => isBanishAtTurnEndAlly(a)).map((a) => a.card);
        const validDefenders = prev.lineaDefensa.filter((a) => !isBanishAtTurnEndAlly(a));
        const banishedFromDef = prev.lineaDefensa.filter((a) => isBanishAtTurnEndAlly(a)).map((a) => a.card);
        const newlyBanished = [...banishedFromAtk, ...banishedFromDef];

        // Move surviving attackers back to defense line (DAR 5.1.2)
        const returnedAttackers: AllyInPlay[] = validAttackers.map((a) => ({
          ...a,
          canAttack:
            !isKnightBlockedByEspadaEnLaPiedra(a.card, prev, cpuRef.current, a) &&
            (!allyCannotAttack(a.card, prev, cpuRef.current, a) ||
              Boolean(a.canAttackOverride) ||
              Boolean((a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA')))),
          exhausted: false,
          blockedById: undefined,
          fergusMillPaidThisTurn: false,
        }));

        const restoredDefense: AllyInPlay[] = [
          ...validDefenders.map((a) => ({
            ...a,
            canAttack:
              !isKnightBlockedByEspadaEnLaPiedra(a.card, prev, cpuRef.current, a) &&
              (!allyCannotAttack(a.card, prev, cpuRef.current, a) ||
                Boolean(a.canAttackOverride) ||
                Boolean((a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA')))),
            exhausted: false,
            fergusMillPaidThisTurn: false,
          })),
          ...returnedAttackers,
        ];

        let nextCastillo = prev.castillo;
        let nextMano = prev.mano;

        // Robar 1 carta de su Mazo Castillo (DAR 5.1 & 5.5)
        if (mustDraw && prev.skipEndOfTurnDraw) {
          addLog(`🚫 Josofones: Al final del turno anterior no pudiste robar carta.`);
        } else if (mustDraw && prev.castillo.length > 0) {
          const drawn = prev.castillo[0];
          nextCastillo = prev.castillo.slice(1);
          nextMano = [...prev.mano, drawn];
          addLog(`🎴 Robas "${drawn.name}" de tu Mazo Castillo (DAR 5.1).`);
        }

        let basePlayer: PlayerState = {
          ...prev,
          castillo: nextCastillo,
          mano: nextMano,
          oroCards: returnedGold,
          oroPagado: [],
          reservaOro: returnedGold.length,
          oroJugadoEsteTurno: false,
          skipEndOfTurnDraw: false,
          lineaDefensa: restoredDefense,
          lineaAtaque: [],
          destierro: newlyBanished.length > 0 ? [...prev.destierro, ...newlyBanished] : prev.destierro,
        };

        // Recalculate passive continuous auras
        const withAuras = recalculateContinuousAuras(basePlayer, cpuRef.current);
        playerRef.current = withAuras;
        return withAuras;
      });

      setSelectedAttackerIds([]);
      setBlockAssignments({});
      setAbilitiesUsedThisTurn({});

      // Ability triggers in Agrupación (DAR 5.1 - e.g. Rey Arturo, Tótem de Bossus)
      const curPlayer = playerRef.current;
      const curCpu = cpuRef.current;
      const agrupTriggers = executeAgrupacionAbilities('player', curPlayer, curCpu);
      if (agrupTriggers.logMessages.length > 0) {
        agrupTriggers.logMessages.forEach((msg) => addLog(msg));
      }
      setPlayer((prev) => {
        const nextP: PlayerState = {
          ...prev,
          castillo: agrupTriggers.updatedPlayer.castillo.length !== curPlayer.castillo.length
            ? prev.castillo.slice(curPlayer.castillo.length - agrupTriggers.updatedPlayer.castillo.length)
            : prev.castillo,
          cementerio: agrupTriggers.updatedPlayer.cementerio,
          destierro: agrupTriggers.updatedPlayer.destierro,
        };
        const withAuras = recalculateContinuousAuras(nextP, agrupTriggers.updatedCpu);
        playerRef.current = withAuras;
        return withAuras;
      });
      setCpu(agrupTriggers.updatedCpu);
      cpuRef.current = agrupTriggers.updatedCpu;

      setPhase('VIGILIA');
      addLog(`☀️ Fase de Vigilia (DAR 5.2): Juega 1 Oro, invoca Aliados, equipa Armas o juega Tótems y Talismanes.`);

      if (agrupTriggers.pendingBossusChoice) {
        setDecisionState({
          isOpen: true,
          choiceInfo: agrupTriggers.pendingBossusChoice,
          pendingPlayerState: playerRef.current,
          pendingCpuState: agrupTriggers.updatedCpu,
        });
      }
    } else {
      // CPU Agrupacion & Draw 1 card at turn start (DAR 5.5 / 5.1)
      setCpu((prev) => {
        const returnedGold = [...prev.oroCards, ...prev.oroPagado];

        // Clean out any ally that should have been banished at turn end (e.g. Dragón Demonio)
        const validAttackers = prev.lineaAtaque.filter((a) => !isBanishAtTurnEndAlly(a));
        const banishedFromAtk = prev.lineaAtaque.filter((a) => isBanishAtTurnEndAlly(a)).map((a) => a.card);
        const validDefenders = prev.lineaDefensa.filter((a) => !isBanishAtTurnEndAlly(a));
        const banishedFromDef = prev.lineaDefensa.filter((a) => isBanishAtTurnEndAlly(a)).map((a) => a.card);
        const newlyBanished = [...banishedFromAtk, ...banishedFromDef];

        const returnedAttackers: AllyInPlay[] = validAttackers.map((a) => ({
          ...a,
          canAttack:
            !isKnightBlockedByEspadaEnLaPiedra(a.card, prev, playerRef.current) &&
            (!allyCannotAttack(a.card, prev, playerRef.current, a) ||
              Boolean(a.canAttackOverride) ||
              Boolean((a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA')))),
          exhausted: false,
          blockedById: undefined,
          fergusMillPaidThisTurn: false,
        }));
        const restoredDefense: AllyInPlay[] = [
          ...validDefenders.map((a) => ({
            ...a,
            canAttack:
              !isKnightBlockedByEspadaEnLaPiedra(a.card, prev, playerRef.current) &&
              (!allyCannotAttack(a.card, prev, playerRef.current, a) ||
                Boolean(a.canAttackOverride) ||
                Boolean((a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA')))),
            exhausted: false,
            fergusMillPaidThisTurn: false,
          })),
          ...returnedAttackers,
        ];

        let nextCastillo = prev.castillo;
        let nextMano = prev.mano;

        // Robar 1 carta de su Mazo Castillo cada turno (DAR 5.5 / 5.1)
        if (mustDraw && prev.skipEndOfTurnDraw) {
          addLog(`🚫 Josofones (Rival): Al final del turno anterior no pudo robar carta.`);
        } else if (mustDraw && prev.castillo.length > 0) {
          const drawn = prev.castillo[0];
          nextCastillo = prev.castillo.slice(1);
          nextMano = [...prev.mano, drawn];
          addLog(`🎴 Rival (CPU) roba 1 carta de su Mazo Castillo (DAR 5.1).`);
        }

        let baseCpu: PlayerState = {
          ...prev,
          castillo: nextCastillo,
          mano: nextMano,
          oroCards: returnedGold,
          oroPagado: [],
          reservaOro: returnedGold.length,
          oroJugadoEsteTurno: false,
          skipEndOfTurnDraw: false,
          lineaDefensa: restoredDefense,
          lineaAtaque: [],
          destierro: newlyBanished.length > 0 ? [...prev.destierro, ...newlyBanished] : prev.destierro,
        };

        const withAuras = recalculateContinuousAuras(baseCpu, playerRef.current);
        cpuRef.current = withAuras;
        return withAuras;
      });

      // Ability triggers in CPU Agrupación (e.g. Player's Rey Arturo, Tótem de Bossus)
      const curPlayer = playerRef.current;
      const curCpu = cpuRef.current;
      const agrupTriggers = executeAgrupacionAbilities('cpu', curPlayer, curCpu);
      if (agrupTriggers.logMessages.length > 0) {
        agrupTriggers.logMessages.forEach((msg) => addLog(msg));
        setPlayer(agrupTriggers.updatedPlayer);
        setCpu(agrupTriggers.updatedCpu);
        playerRef.current = agrupTriggers.updatedPlayer;
        cpuRef.current = agrupTriggers.updatedCpu;
      }

      if (agrupTriggers.pendingBossusChoice) {
        setDecisionState({
          isOpen: true,
          choiceInfo: agrupTriggers.pendingBossusChoice,
          pendingPlayerState: agrupTriggers.updatedPlayer,
          pendingCpuState: agrupTriggers.updatedCpu,
          onComplete: () => {
            setPhase('VIGILIA');
            addLog(`☀️ Turno Rival: Fase de Vigilia de la CPU.`);
            setTimeout(() => executeCpuVigilia(), 700);
          },
        });
      } else {
        setPhase('VIGILIA');
        addLog(`☀️ Turno Rival: Fase de Vigilia de la CPU.`);
        setTimeout(() => executeCpuVigilia(), 1200);
      }
    }
  };

  // Orchestrate Santo Grial save prompts and Sir Baldwin top-3 reorder after card destruction
  const runDestroyedSavesAndTriggers = (
    rawCandidates: DestroyedCardSaveCandidate[],
    curPlayerState: PlayerState,
    curCpuState: PlayerState,
    immediatePendingReorder: TopCastilloReorderRequest | undefined,
    onDone: (finalP: PlayerState, finalC: PlayerState) => void
  ) => {
    let workP = curPlayerState;
    let workC = curCpuState;
    let workPendingReorder = immediatePendingReorder;
    const playerCandidates: DestroyedCardSaveCandidate[] = [];

    rawCandidates.forEach((cand) => {
      if (cand.owner === 'cpu') {
        let savedByCpuGrial = false;
        const cpuGrial = canPlaySantoGrialResponse(workC, workP);
        const shouldSave =
          Boolean(cpuGrial) &&
          (cand.card.cost >= 2 ||
            (cand.ally && cand.ally.currentStrength >= 2) ||
            isSirBaldwinCard(cand.card) ||
            cand.card.name.toUpperCase().includes('HERRERO'));
        if (shouldSave) {
          const saveRes = resolveSantoGrialSaveCard(cand.card, workC, workP, {
            holderRole: 'cpu',
            otherRole: 'player',
          });
          if (saveRes.saved) {
            savedByCpuGrial = true;
            workC = saveRes.updatedHolder;
            workP = saveRes.updatedOther || workP;
            addLog(`🤖 Rival juega Santo Grial: Evita que "${cand.card.name}" sea destruida y regresa a la mano de su dueño.`);
            if (cpuGrial) {
              const celtaMill = applyTotemCeltaMillOnPlay(cpuGrial, workC, workP, { isMoverHumanPlayer: false });
              workC = celtaMill.updatedMover;
              celtaMill.logMessages.forEach((m) => addLog(m));
            }
          }
        }
        if (!savedByCpuGrial && cand.deferredBaldwinTrigger) {
          const cpuTop = autoReorderTop3ForCpu(workC);
          workC = cpuTop.updatedState;
          if (cpuTop.logMessage) addLog(cpuTop.logMessage);
        }
      } else {
        playerCandidates.push(cand);
      }
    });

    workP = recalculateContinuousAuras(workP, workC);
    workC = recalculateContinuousAuras(workC, workP);
    playerRef.current = workP;
    cpuRef.current = workC;
    setPlayer(workP);
    setCpu(workC);

    const processNextPlayerCand = (idx: number, pState: PlayerState, cState: PlayerState) => {
      if (idx >= playerCandidates.length) {
        if (workPendingReorder && workPendingReorder.owner === 'player' && pState.castillo.length > 0) {
          const reorderReq = workPendingReorder;
          workPendingReorder = undefined;
          setTop4ReorderState({
            isOpen: true,
            mode: reorderReq.mode,
            allyName: reorderReq.allyName,
            allyInstanceId: '',
            cards: pState.castillo.slice(0, reorderReq.mode === 'baldwin' ? 3 : 4),
            pendingPlayer: pState,
            pendingCpu: cState,
            onComplete: (uP, uC) => onDone(uP, uC),
          });
          return;
        }
        onDone(pState, cState);
        return;
      }

      const cand = playerCandidates[idx];
      const canGrial = canPlaySantoGrialResponse(pState, cState);
      const triggerEvt: ResponseTriggerEvent =
        cand.kind === 'ally'
          ? 'ALIADO_DESTRUIDO_RESPUESTA'
          : cand.kind === 'oro'
          ? 'ORO_DESTRUIDO_RESPUESTA'
          : 'CARTA_DESTRUIDA_RESPUESTA';

      const handlePostDecline = (pNow: PlayerState, cNow: PlayerState) => {
        if (cand.deferredBaldwinTrigger && pNow.castillo.length > 0) {
          addLog(
            `📜 Sir Baldwin es destruido: Puedes ver las ${Math.min(3, pNow.castillo.length)} carta(s) superiores de tu Mazo Castillo y ordenarlas como desees.`
          );
          setTop4ReorderState({
            isOpen: true,
            mode: 'baldwin',
            allyName: cand.card.name,
            allyInstanceId: '',
            cards: pNow.castillo.slice(0, 3),
            pendingPlayer: pNow,
            pendingCpu: cNow,
            onComplete: (uP, uC) => processNextPlayerCand(idx + 1, uP, uC),
          });
        } else {
          processNextPlayerCand(idx + 1, pNow, cNow);
        }
      };

      if (canGrial) {
        triggerResponseWindow(
          triggerEvt,
          'Respuesta a Destrucción — Santo Grial',
          `Tu carta "${cand.card.name}" fue destruida. Puedes jugar "Santo Grial" (1 Oro) para evitar que vaya al Cementerio y subirla a la mano de su dueño.`,
          cand.card,
          () => handlePostDecline(playerRef.current || pState, cpuRef.current || cState),
          (saved) => {
            const pNow = playerRef.current || pState;
            const cNow = cpuRef.current || cState;
            if (saved) {
              processNextPlayerCand(idx + 1, pNow, cNow);
            } else {
              handlePostDecline(pNow, cNow);
            }
          }
        );
        return;
      }

      handlePostDecline(pState, cState);
    };

    processNextPlayerCand(0, workP, workC);
  };

  // Enforce El Círculo Eterno (#66): keep only 1 copy of each non-Gold card per player, destroying extra copies
  const runCirculoEternoEnforcement = (
    initialP: PlayerState,
    initialC: PlayerState,
    onDone: (finalP: PlayerState, finalC: PlayerState) => void
  ) => {
    if (!isCirculoEternoInPlay(initialP, initialC)) {
      onDone(initialP, initialC);
      return;
    }

    let workP = initialP;
    let workC = initialC;
    const collectedSaves: DestroyedCardSaveCandidate[] = [];
    let collectedReorder: TopCastilloReorderRequest | undefined;

    // Auto-resolve any CPU duplicate groups first (keep strongest/highest-priority copy)
    const cpuDupGroups = getDuplicateNonGoldGroupsForSide(workC, workP);
    for (const grp of cpuDupGroups) {
      const keeperKey = pickBestCirculoKeeperKey(grp);
      const res = resolveCirculoEternoDuplicateGroup(keeperKey, grp, workC, workP, {
        ownerLabel: 'Rival',
        suppressBaldwinForAllies: true,
        treatCpuAsHuman: false,
      });
      workC = res.updatedSideA;
      workP = res.updatedSideB;
      res.logMessages.forEach((m) => addLog(m));
      res.destroyedForSave.forEach((d) => {
        collectedSaves.push({
          card: d.card,
          owner: d.owner,
          kind: d.kind === 'weapon' ? 'attachedWeapon' : d.kind,
          ally: d.ally,
          deferredBaldwinTrigger: d.kind === 'ally' && isSirBaldwinCard(d.card),
        });
      });
      if (res.pendingTopCastilloReorder && !collectedReorder) {
        collectedReorder = res.pendingTopCastilloReorder;
      }
    }

    const pNorm = recalculateContinuousAuras(workP, workC);
    const cNorm = recalculateContinuousAuras(workC, pNorm);
    workP = pNorm;
    workC = cNorm;
    setPlayer(workP);
    playerRef.current = workP;
    setCpu(workC);
    cpuRef.current = workC;

    const finishEnforcement = (pEnd: PlayerState, cEnd: PlayerState) => {
      if (collectedSaves.length > 0 || collectedReorder) {
        runDestroyedSavesAndTriggers(collectedSaves, pEnd, cEnd, collectedReorder, onDone);
      } else {
        onDone(pEnd, cEnd);
      }
    };

    const stepPlayerGroups = (pState: PlayerState, cState: PlayerState) => {
      const playerGroups = getDuplicateNonGoldGroupsForSide(pState, cState);
      if (playerGroups.length === 0) {
        finishEnforcement(pState, cState);
        return;
      }
      const nextGrp = playerGroups[0];
      const circuloCard: CardData =
        [...pState.lineaApoyo, ...cState.lineaApoyo].find((s) => isElCirculoEternoCard(s.card))?.card ||
        {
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
      setDecisionState({
        isOpen: true,
        pendingPlayerState: pState,
        pendingCpuState: cState,
        choiceInfo: buildCirculoEternoChoice(nextGrp, 'circulo_keep', circuloCard, 'Jugador'),
        onComplete: (_uP, _uC, chosenOpt) => {
          const curP = playerRef.current || pState;
          const curC = cpuRef.current || cState;
          const optPrefix = `circulo_keep::${nextGrp.sideId}::`;
          const keeperKey =
            chosenOpt && chosenOpt.startsWith(optPrefix)
              ? chosenOpt.slice(optPrefix.length)
              : nextGrp.items[0]?.key || '';
          const res = resolveCirculoEternoDuplicateGroup(keeperKey, nextGrp, curP, curC, {
            ownerLabel: 'Jugador',
            suppressBaldwinForAllies: true,
          });
          soundFx.playDamage();
          res.logMessages.forEach((m) => addLog(m));
          res.destroyedForSave.forEach((d) => {
            collectedSaves.push({
              card: d.card,
              owner: d.owner,
              kind: d.kind === 'weapon' ? 'attachedWeapon' : d.kind,
              ally: d.ally,
              deferredBaldwinTrigger: d.kind === 'ally' && isSirBaldwinCard(d.card),
            });
          });
          if (res.pendingTopCastilloReorder && !collectedReorder) {
            collectedReorder = res.pendingTopCastilloReorder;
          }
          const updatedP = recalculateContinuousAuras(res.updatedSideA, res.updatedSideB);
          const updatedC = recalculateContinuousAuras(res.updatedSideB, updatedP);
          setPlayer(updatedP);
          playerRef.current = updatedP;
          setCpu(updatedC);
          cpuRef.current = updatedC;
          stepPlayerGroups(updatedP, updatedC);
        },
      });
    };

    stepPlayerGroups(workP, workC);
  };

  // Universal processor for ability results (handles auras, decisions, and searches/tutors)
  const processAbilityResult = (
    result: AbilityExecutionResult,
    card: CardData,
    activationInstanceId?: string,
    isCpu: boolean = false,
    onChoiceComplete?: (updatedPlayer: PlayerState, updatedCpu: PlayerState, chosenOptionId?: string) => void
  ) => {
    if (!result.activatedSuccessfully) {
      if (!isCpu) notify(result.logMessage);
      if (result.logMessage) addLog(result.logMessage);
      if (isCpu) {
        if (result.updatedPlayer) {
          const cpuAuras = recalculateContinuousAuras(result.updatedPlayer, result.updatedRival);
          setCpu(cpuAuras);
          cpuRef.current = cpuAuras;
        }
        if (result.updatedRival) {
          const plAuras = recalculateContinuousAuras(result.updatedRival, result.updatedPlayer);
          setPlayer(plAuras);
          playerRef.current = plAuras;
        }
      } else {
        if (result.updatedPlayer) {
          const plAuras = recalculateContinuousAuras(result.updatedPlayer, result.updatedRival);
          setPlayer(plAuras);
          playerRef.current = plAuras;
        }
        if (result.updatedRival) {
          const cpuAuras = recalculateContinuousAuras(result.updatedRival, result.updatedPlayer);
          setCpu(cpuAuras);
          cpuRef.current = cpuAuras;
        }
      }
      return;
    }

    if (activationInstanceId && !isCpu && !result.pendingChoice) {
      setAbilitiesUsedThisTurn((prev) => ({
        ...prev,
        [activationInstanceId]: (prev[activationInstanceId] || 0) + 1,
      }));
    }

    const banishCardCopyFromOwnerZone = (state: PlayerState, sourceCard: CardData): { updated: PlayerState; banished: boolean } => {
      const cemIdx = [...state.cementerio]
        .reverse()
        .findIndex((c) => c.id === sourceCard.id || (c.number === sourceCard.number && c.name === sourceCard.name));
      if (cemIdx !== -1) {
        const realIdx = state.cementerio.length - 1 - cemIdx;
        const removed = state.cementerio[realIdx];
        return {
          updated: {
            ...state,
            cementerio: [...state.cementerio.slice(0, realIdx), ...state.cementerio.slice(realIdx + 1)],
            destierro: [...state.destierro, removed],
          },
          banished: true,
        };
      }
      const supIdx = state.lineaApoyo.findIndex((s) => s.card.id === sourceCard.id);
      if (supIdx !== -1) {
        const removedSup = state.lineaApoyo[supIdx];
        return {
          updated: {
            ...state,
            lineaApoyo: [...state.lineaApoyo.slice(0, supIdx), ...state.lineaApoyo.slice(supIdx + 1)],
            destierro: [...state.destierro, removedSup.card],
          },
          banished: true,
        };
      }
      return { updated: state, banished: false };
    };

    if (isCpu) {
      let nextCpuRaw = result.updatedPlayer;
      if (result.banishSourceCardForWyvern) {
        const banRes = banishCardCopyFromOwnerZone(nextCpuRaw, card);
        nextCpuRaw = banRes.updated;
        if (banRes.banished) {
          addLog(`🌀 Wyvern: "${card.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
        }
      }
      const withAuras = recalculateContinuousAuras(nextCpuRaw, result.updatedRival);
      setCpu(withAuras);
      cpuRef.current = withAuras;
      const plAuras = result.updatedRival
        ? recalculateContinuousAuras(result.updatedRival, withAuras)
        : playerRef.current || player;
      if (result.updatedRival) {
        setPlayer(plAuras);
        playerRef.current = plAuras;
      }
      if (result.logMessage) {
        addLog(result.logMessage);
      }
      if (result.pendingChoice) {
        setDecisionState({
          isOpen: true,
          choiceInfo: result.pendingChoice,
          pendingPlayerState: plAuras,
          pendingCpuState: withAuras,
          onComplete: onChoiceComplete,
        });
        return;
      }
      if (
        (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) ||
        result.pendingTopCastilloReorder
      ) {
        runDestroyedSavesAndTriggers(
          result.destroyedCardsForSave || [],
          plAuras,
          withAuras,
          result.pendingTopCastilloReorder,
          (finalP, finalC) => {
            if (onChoiceComplete) onChoiceComplete(finalP, finalC);
            else if (activePlayerRef.current === 'cpu') resumeCpuTurnAfterReaction(1000);
          }
        );
      }
      return;
    }

    let nextPlayerRaw = result.updatedPlayer;
    if (result.banishSourceCardForWyvern) {
      const banRes = banishCardCopyFromOwnerZone(nextPlayerRaw, card);
      nextPlayerRaw = banRes.updated;
      if (banRes.banished) {
        addLog(`🌀 Wyvern: "${card.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
      }
    }
    const withAuras = recalculateContinuousAuras(nextPlayerRaw, result.updatedRival);
    setPlayer(withAuras);
    playerRef.current = withAuras;
    const cpuAuras = result.updatedRival
      ? recalculateContinuousAuras(result.updatedRival, withAuras)
      : cpuRef.current || cpu;
    if (result.updatedRival) {
      setCpu(cpuAuras);
      cpuRef.current = cpuAuras;
    }
    if (result.logMessage) {
      addLog(result.logMessage);
    }

    // 1. Pending Decision (Choices like Misil Mágico, Tótem Hobgoblin, Pixie, Bola de Fuego, La Traición de Lancelot, Dragón de Plata)
    if (result.pendingChoice) {
      setDecisionState({
        isOpen: true,
        choiceInfo: result.pendingChoice,
        pendingPlayerState: withAuras,
        pendingCpuState: cpuAuras,
        activationInstanceId,
        onComplete: onChoiceComplete,
      });
      return;
    }

    // 2. Pending Tutor (Search in deck / graveyard: Alquimista, Guinivere, Arturo, etc.)
    if (result.pendingTutor) {
      const tutor = result.pendingTutor;
      const isCpuTarget = tutor.targetOwner === 'cpu';
      const targetState = isCpuTarget ? result.updatedRival : withAuras;

      if (tutor.destination === 'poeta_choose') {
        const pool = [
          ...CANONICAL_CARDS,
          ...withAuras.castillo,
          ...withAuras.cementerio,
          ...withAuras.mano,
          ...withAuras.lineaDefensa.map((a) => a.card),
          ...withAuras.lineaApoyo.map((s) => s.card),
          ...(cpuRef.current || cpu).castillo,
          ...(cpuRef.current || cpu).cementerio,
          ...(cpuRef.current || cpu).mano,
          ...(cpuRef.current || cpu).lineaDefensa.map((a) => a.card),
          ...(cpuRef.current || cpu).lineaApoyo.map((s) => s.card),
        ];
        const seenNames = new Set<string>();
        const candidates = pool.filter((c) => {
          const n = c.name.toUpperCase().trim();
          if (seenNames.has(n)) return false;
          seenNames.add(n);
          return true;
        });

        setCardPickerState({
          isOpen: true,
          title: 'EL POETA — ELEGIR CARTA',
          subtitle: 'Elige una carta: mientras El Poeta esté en juego, dicha carta no puede ser afectada por efectos que la barajen.',
          filterLabel: 'Cualquier carta (protección contra barajar)',
          cards: candidates,
          maxSelect: 1,
          tutorInfo: tutor,
        });
        return;
      }

      const sourceList =
        tutor.sourceZone === 'both'
          ? [...targetState.castillo, ...targetState.cementerio]
          : tutor.sourceZone === 'cementerio'
          ? targetState.cementerio
          : targetState.castillo;

      const candidates = sourceList.filter((c) => {
        if (
          (tutor.destination === 'castillo_shuffle' || tutor.destination === 'castillo_shuffle_pay_cost') &&
          isProtectedByElPoeta(c.name, playerRef.current || player, cpuRef.current || cpu)
        ) {
          return false;
        }

        const norm = (s: string) =>
          s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

        if (typeof tutor.filterStrength === 'number') {
          if (c.strength !== tutor.filterStrength) return false;
        }

        const originatingCardName = norm(tutor.cardName || '');
        if (originatingCardName.includes('nodriza') || (tutor.filterName && norm(tutor.filterName).includes('nodriza'))) {
          return norm(c.name).includes('nodriza');
        }
        if (
          originatingCardName.includes('lobo') ||
          (tutor.filterName && norm(tutor.filterName).includes('lobo'))
        ) {
          return norm(c.name).includes('lobo') && norm(c.name).includes('avalon');
        }

        if (tutor.filterName) {
          const fn = norm(tutor.filterName);
          const cn = norm(c.name);
          return cn.includes(fn);
        }
        if (norm(tutor.filterType || '') === 'totem') {
          return norm(c.type) === 'totem';
        }
        if (tutor.filterType === 'Talismán') {
          return norm(c.type) === 'talisman';
        }
        if (tutor.filterType === 'Arma') {
          return norm(c.type) === 'arma';
        }
        if (tutor.filterType === 'Caballero') {
          return norm(c.race) === 'caballero';
        }
        if (tutor.filterType === 'Faerie') {
          return norm(c.race) === 'faerie';
        }
        if (tutor.filterType === 'Dragón') {
          return norm(c.race) === 'dragon' || (c.race || '').toLowerCase().includes('drag');
        }
        if (tutor.filterType === 'Aliado') {
          return norm(c.type) === 'aliado';
        }
        if (tutor.filterType === 'Oro_Normal') {
          return norm(c.type) === 'oro' && (!c.ability || c.ability.length < 5);
        }
        return true;
      });

      if (candidates.length === 0) {
        notify(
          `No se encontraron cartas de tipo "${tutor.filterName || tutor.filterType || 'válido'}" en ${
            isCpuTarget ? 'el' : 'tu'
          } ${tutor.sourceZone === 'cementerio' ? 'Cementerio' : 'Mazo Castillo'}.`
        );
        addLog(
          `🔍 Búsqueda: No se encontraron cartas válidas en el ${tutor.sourceZone} de ${
            isCpuTarget ? 'el Rival' : 'tu mazo'
          }.`
        );
        if (tutor.drawExtraAfter && tutor.drawExtraAfter > 0) {
          if (isCpuTarget) {
            setCpu((cur) => {
              const extraDrawn = cur.castillo.slice(0, tutor.drawExtraAfter);
              return {
                ...cur,
                castillo: cur.castillo.slice(tutor.drawExtraAfter!),
                mano: [...cur.mano, ...extraDrawn],
              };
            });
          } else {
            setPlayer((cur) => {
              const extraDrawn = cur.castillo.slice(0, tutor.drawExtraAfter);
              return {
                ...cur,
                castillo: cur.castillo.slice(tutor.drawExtraAfter!),
                mano: [...cur.mano, ...extraDrawn],
              };
            });
          }
        }
        return;
      }

      setCardPickerState({
        isOpen: true,
        title: isCpuTarget
          ? `BUSCAR EN EL ${tutor.sourceZone === 'cementerio' ? 'CEMENTERIO' : 'MAZO CASTILLO'} DEL RIVAL`
          : `BUSCAR EN TU ${tutor.sourceZone === 'cementerio' ? 'CEMENTERIO' : 'MAZO CASTILLO'}`,
        subtitle: `${tutor.reason} — Decide qué carta deseas obtener:`,
        filterLabel: tutor.filterName || tutor.filterType || 'Cualquiera',
        cards: candidates,
        maxSelect: tutor.maxCount || 1,
        tutorInfo: tutor,
        onComplete: onChoiceComplete,
      });
      return;
    }

    // 3. Pending Discard (Sir Owen, Sir Héctor, Excalibur, Caballo Lunar, etc.)
    if (result.pendingDiscard) {
      const discard = result.pendingDiscard;
      const isTargetRival = discard.targetOwner === 'rival';
      const targetState = isTargetRival ? result.updatedRival : withAuras;

      if (targetState.mano.length === 0) {
        addLog(
          `🗑️ Descarte: La mano de ${isTargetRival ? 'el Rival' : 'tu jugador'} no tiene cartas para descartar.`
        );
      } else {
        const actualCount = Math.min(discard.count, targetState.mano.length);
        setDiscardPickerState({
          isOpen: true,
          title: isTargetRival ? 'DESCARTAR DE LA MANO RIVAL' : 'DESCARTAR DE TU MANO',
          subtitle: `${discard.reason} — Decide qué carta(s) enviar al Cementerio:`,
          filterLabel: `Selecciona ${actualCount} carta(s) para enviar al Cementerio`,
          cards: targetState.mano,
          maxSelect: actualCount,
          discardInfo: discard,
        });
        return;
      }
    }

    // 4. Pending Destroy Save (Santo Grial) or Sir Baldwin top-3 Castillo reorder
    if (
      (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) ||
      result.pendingTopCastilloReorder
    ) {
      runDestroyedSavesAndTriggers(
        result.destroyedCardsForSave || [],
        withAuras,
        cpuAuras,
        result.pendingTopCastilloReorder,
        (finalP, finalC) => {
          const proceedAfterSaves = (pOut: PlayerState, cOut: PlayerState) => {
            if (onChoiceComplete) {
              onChoiceComplete(pOut, cOut);
            } else if (activePlayerRef.current === 'cpu') {
              resumeCpuTurnAfterReaction(1000);
            }
          };
          if (
            isCirculoEternoInPlay(finalP, finalC) &&
            (getDuplicateNonGoldGroupsForSide(finalP).length > 0 ||
              getDuplicateNonGoldGroupsForSide(finalC).length > 0)
          ) {
            runCirculoEternoEnforcement(finalP, finalC, proceedAfterSaves);
          } else {
            proceedAfterSaves(finalP, finalC);
          }
        }
      );
      return;
    }

    if (
      isCirculoEternoInPlay(withAuras, cpuAuras) &&
      (getDuplicateNonGoldGroupsForSide(withAuras).length > 0 ||
        getDuplicateNonGoldGroupsForSide(cpuAuras).length > 0)
    ) {
      runCirculoEternoEnforcement(withAuras, cpuAuras, (finalP, finalC) => {
        if (onChoiceComplete) {
          onChoiceComplete(finalP, finalC);
        }
      });
      return;
    }
  };

  const handleSelectTutorCards = (selectedCards: CardData[]) => {
    if (!cardPickerState.tutorInfo || selectedCards.length === 0) {
      setCardPickerState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    const tutor = cardPickerState.tutorInfo;
    soundFx.playSummon();
    const isCpuTarget = tutor.targetOwner === 'cpu';

    if (isCpuTarget) {
      setCpu((prev) => {
        if (tutor.destination === 'poeta_choose') {
          const chosenName = selectedCards[0]?.name || '';
          let assigned = false;
          const assignPoeta = (allies: AllyInPlay[]) =>
            allies.map((a) => {
              if (!assigned && a.card.name.toUpperCase().includes('EL POETA') && !a.poetaChosenCard) {
                assigned = true;
                return { ...a, poetaChosenCard: chosenName };
              }
              return a;
            });

          let updatedDef = assignPoeta(prev.lineaDefensa);
          let updatedAtk = prev.lineaAtaque;
          if (!assigned) {
            updatedAtk = assignPoeta(prev.lineaAtaque);
          }
          if (!assigned) {
            updatedDef = updatedDef.map((a) =>
              a.card.name.toUpperCase().includes('EL POETA') ? { ...a, poetaChosenCard: chosenName } : a
            );
          }

          addLog(
            `📜 El Poeta (Rival): Ha elegido "${chosenName}". ¡Mientras El Poeta esté en juego, "${chosenName}" no puede ser afectada por efectos que la barajen!`
          );
          notify(`📜 El Poeta Rival: Eligió "${chosenName}". ¡No podrá ser barajada mientras El Poeta esté en juego!`);

          return recalculateContinuousAuras({
            ...prev,
            lineaDefensa: updatedDef,
            lineaAtaque: updatedAtk,
          });
        }

        const removeSelectedOnce = (list: CardData[], chosen: CardData[]): CardData[] => {
          const next = [...list];
          chosen.forEach((sc) => {
            const idx = next.findIndex((c) => c.id === sc.id);
            if (idx !== -1) next.splice(idx, 1);
          });
          return next;
        };

        let nextCastillo = [...prev.castillo];
        let nextCementerio = [...prev.cementerio];
        let nextMano = [...prev.mano];
        let nextOroCards = [...prev.oroCards];
        let nextReserva = prev.reservaOro;

        if (tutor.sourceZone === 'cementerio') {
          nextCementerio = removeSelectedOnce(nextCementerio, selectedCards);
        } else {
          nextCastillo = removeSelectedOnce(nextCastillo, selectedCards);
        }

        if (tutor.destination === 'mano') {
          nextMano = [...nextMano, ...selectedCards];
          addLog(
            `🔍 Elegiste del Mazo Rival: ${selectedCards.map((c) => `"${c.name}"`).join(', ')} añadida a su mano.`
          );
        } else if (tutor.destination === 'reserva') {
          nextOroCards = [...nextOroCards, ...selectedCards];
          nextReserva = nextReserva + selectedCards.length;
          addLog(
            `🪙 Elegiste del Mazo Rival: ${selectedCards.map((c) => `"${c.name}"`).join(', ')} a su Reserva de Oro.`
          );
        } else if (tutor.destination === 'castillo_shuffle') {
          nextCastillo = [...nextCastillo, ...selectedCards].sort(() => Math.random() - 0.5);
          addLog(
            `♻️ Elegiste del Mazo Rival: ${selectedCards.map((c) => `"${c.name}"`).join(', ')} barajada en su Castillo.`
          );
        } else if (tutor.destination === 'castillo_shuffle_pay_cost') {
          selectedCards.forEach((c) => {
            const cost = c.cost || 0;
            const { paid, remaining } = payGoldForCard(nextOroCards, cost, c);
            nextOroCards = remaining;
            nextReserva = remaining.length;
            nextCastillo = [...nextCastillo, c].sort(() => Math.random() - 0.5);
            addLog(`🤖 Rival (Each Usige): Paga ${cost} de Oro y baraja "${c.name}" en su Mazo Castillo.`);
          });
        } else if (tutor.destination === 'destierro') {
          const nextDestierro = [...prev.destierro, ...selectedCards];
          addLog(
            `🔥 ${tutor.cardName || 'Kernuac, El Cazador'}: Buscaste en el Mazo Castillo rival y desterraste ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`
          );
          if (tutor.sourceZone === 'castillo') {
            nextCastillo = nextCastillo.sort(() => Math.random() - 0.5);
          }
          return recalculateContinuousAuras({
            ...prev,
            castillo: nextCastillo,
            cementerio: nextCementerio,
            mano: nextMano,
            destierro: nextDestierro,
            oroCards: nextOroCards,
            reservaOro: nextReserva,
          });
        }

        if (tutor.sourceZone === 'castillo') {
          nextCastillo = nextCastillo.sort(() => Math.random() - 0.5);
        }

        return recalculateContinuousAuras({
          ...prev,
          castillo: nextCastillo,
          cementerio: nextCementerio,
          mano: nextMano,
          oroCards: nextOroCards,
          reservaOro: nextReserva,
        });
      });
    } else {
      setPlayer((prev) => {
        if (tutor.destination === 'poeta_choose') {
          const chosenName = selectedCards[0]?.name || '';
          let assigned = false;
          const assignPoeta = (allies: AllyInPlay[]) =>
            allies.map((a) => {
              if (!assigned && a.card.name.toUpperCase().includes('EL POETA') && !a.poetaChosenCard) {
                assigned = true;
                return { ...a, poetaChosenCard: chosenName };
              }
              return a;
            });

          let updatedDef = assignPoeta(prev.lineaDefensa);
          let updatedAtk = prev.lineaAtaque;
          if (!assigned) {
            updatedAtk = assignPoeta(prev.lineaAtaque);
          }
          if (!assigned) {
            updatedDef = updatedDef.map((a) =>
              a.card.name.toUpperCase().includes('EL POETA') ? { ...a, poetaChosenCard: chosenName } : a
            );
          }

          addLog(
            `📜 El Poeta: Has elegido "${chosenName}". ¡Mientras El Poeta esté en juego, "${chosenName}" no puede ser afectada por efectos que la barajen!`
          );
          notify(`📜 El Poeta: Elegiste "${chosenName}". ¡No podrá ser barajada mientras El Poeta esté en juego!`);

          return recalculateContinuousAuras({
            ...prev,
            lineaDefensa: updatedDef,
            lineaAtaque: updatedAtk,
          });
        }

        const removeSelectedOnce = (list: CardData[], chosen: CardData[]): CardData[] => {
          const next = [...list];
          chosen.forEach((sc) => {
            const idx = next.findIndex((c) => c.id === sc.id);
            if (idx !== -1) next.splice(idx, 1);
          });
          return next;
        };

        let nextCastillo = [...prev.castillo];
        let nextCementerio = [...prev.cementerio];
        let nextMano = [...prev.mano];
        let nextOroCards = [...prev.oroCards];
        let nextOroPagado = [...prev.oroPagado];
        let nextReserva = prev.reservaOro;

        let nextLineaDefensa = [...prev.lineaDefensa];
        let nextLineaApoyo = [...prev.lineaApoyo];
        let nextLineaAtaque = [...prev.lineaAtaque];

        if (tutor.payGoldCost && tutor.payGoldCost > 0) {
          const eligibleGold = getEligibleGoldCards(nextOroCards);
          if (eligibleGold.length < tutor.payGoldCost) {
            notify(
              `No tienes suficiente Oro (${eligibleGold.length}/${tutor.payGoldCost}) para activar a ${tutor.cardName || 'Mago Merlín'}.`
            );
            return prev;
          }
          const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(nextOroCards, tutor.payGoldCost);
          nextOroCards = remainingGolds;
          nextOroPagado = [...nextOroPagado, ...paidGolds];
          nextReserva = remainingGolds.length;
          addLog(`🔮 ${tutor.cardName || 'Mago Merlín'}: Pagas ${tutor.payGoldCost} de Oro.`);
        }

        if (tutor.sourceZone === 'both') {
          const remainingToFind: CardData[] = [];
          const nextCem = [...nextCementerio];
          selectedCards.forEach((sc) => {
            const cIdx = nextCem.findIndex((c) => c.id === sc.id);
            if (cIdx !== -1) {
              nextCem.splice(cIdx, 1);
            } else {
              remainingToFind.push(sc);
            }
          });
          nextCementerio = nextCem;
          if (remainingToFind.length > 0) {
            nextCastillo = removeSelectedOnce(nextCastillo, remainingToFind);
          }
        } else if (tutor.sourceZone === 'cementerio') {
          nextCementerio = removeSelectedOnce(nextCementerio, selectedCards);
        } else {
          nextCastillo = removeSelectedOnce(nextCastillo, selectedCards);
        }

        if (tutor.destination === 'mano') {
          nextMano = [...nextMano, ...selectedCards];
          addLog(`🔍 Buscaste y añadiste a tu mano: ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`);
        } else if (tutor.destination === 'reserva') {
          nextOroCards = [...nextOroCards, ...selectedCards];
          nextReserva = nextReserva + selectedCards.length;
          addLog(`🪙 Buscaste y añadiste a tu Reserva de Oro: ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`);
        } else if (tutor.destination === 'castillo_shuffle') {
          nextCastillo = [...nextCastillo, ...selectedCards].sort(() => Math.random() - 0.5);
          addLog(`♻️ Barajaste en tu Mazo Castillo: ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`);
        } else if (tutor.destination === 'castillo_shuffle_pay_cost') {
          selectedCards.forEach((c) => {
            const cost = c.cost || 0;
            const eligibleGold = getEligibleGoldCards(nextOroCards, c);
            if (eligibleGold.length < cost) {
              notify(`⚠️ No tienes suficiente Oro disponible (${nextReserva}/${cost}) para pagar el coste de "${c.name}".`);
              nextCementerio.push(c);
              return;
            }
            const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(nextOroCards, cost, c);
            nextOroCards = remainingGolds;
            nextOroPagado = [...nextOroPagado, ...paidGolds];
            nextReserva = remainingGolds.length;
            nextCastillo = [...nextCastillo, c].sort(() => Math.random() - 0.5);
            addLog(`🌊 Each Usige: Pagas ${cost} de Oro. Barajaste "${c.name}" de tu Cementerio en tu Mazo Castillo.`);
          });
        } else if (tutor.destination === 'lineaDefensa') {
          selectedCards.forEach((c) => {
            const newAlly: AllyInPlay = {
              instanceId: `ally-${c.id}-${Date.now()}`,
              card: c,
              baseStrength: c.strength,
              currentStrength: c.strength,
              exhausted: false,
              canAttack: false,
              attachedWeapons: [],
            };
            nextLineaDefensa.push(newAlly);
            addLog(`🛡️ "${c.name}" (${c.strength} F) entra directamente en tu Línea de Defensa sin pagar su coste.`);
          });
        } else if (tutor.destination === 'juego_arma') {
          selectedCards.forEach((c) => {
            if (isWeaponSupportLineOnly(c)) {
              nextLineaApoyo.push({
                instanceId: `weapon-support-${c.id}-${Date.now()}`,
                card: c,
              });
              addLog(`🏹 "${c.name}" entra directamente a tu Línea de Apoyo sin pagar su coste (La Dama del Lago).`);
            } else {
              const allAllies = [...nextLineaDefensa, ...nextLineaAtaque];
              if (allAllies.length > 0) {
                // Enter assigning weapon mode with freeCost: true!
                setTimeout(() => {
                  setAssigningWeaponCard({ ...c, freeCost: true } as any);
                  notify(`⚔️ ¡La Dama del Lago! Haz clic sobre el Aliado al que deseas equipar "${c.name}" sin pagar su coste.`);
                }, 100);
                addLog(`⚔️ La Dama del Lago: Selecciona a qué Aliado deseas equipar "${c.name}" sin pagar su coste.`);
              } else {
                nextMano.push(c);
                addLog(`🔍 "${c.name}" añadida a tu mano al no haber Aliados portadores.`);
              }
            }
          });
        }

        if (tutor.sourceZone === 'castillo' || tutor.sourceZone === 'both') {
          nextCastillo = nextCastillo.sort(() => Math.random() - 0.5);
        }

        if (tutor.drawExtraAfter && tutor.drawExtraAfter > 0 && nextCastillo.length > 0) {
          const extraDrawn = nextCastillo.slice(0, tutor.drawExtraAfter);
          nextCastillo = nextCastillo.slice(tutor.drawExtraAfter);
          nextMano = [...nextMano, ...extraDrawn];
          addLog(`🎴 Robaste 1 carta extra (${extraDrawn.map((c) => `"${c.name}"`).join(', ')}).`);
        }

        const updated: PlayerState = {
          ...prev,
          castillo: nextCastillo,
          cementerio: nextCementerio,
          mano: nextMano,
          oroCards: nextOroCards,
          oroPagado: nextOroPagado,
          reservaOro: nextReserva,
          lineaDefensa: nextLineaDefensa,
          lineaApoyo: nextLineaApoyo,
          lineaAtaque: nextLineaAtaque,
        };

        const finalUpdated = recalculateContinuousAuras(updated);
        playerRef.current = finalUpdated;
        return finalUpdated;
      });

      if (tutor.destination === 'lineaDefensa') {
        const controllerBeforeOrNow = playerRef.current || player;
        let latestCpuForBasoon = cpuRef.current || cpu;
        let basoonChanged = false;
        selectedCards.forEach((sc) => {
          if (sc.type === 'Aliado' && isDragonRace(sc.race)) {
            const basoonRes = applyBasoonOnDragonPlay(sc, controllerBeforeOrNow, latestCpuForBasoon, {
              opponentLabel: 'el rival',
            });
            if (basoonRes.activeBasoonCount > 0) {
              latestCpuForBasoon = basoonRes.updatedOpponent;
              basoonChanged = true;
              basoonRes.logMessages.forEach((m) => addLog(m));
            }
          }
        });
        if (basoonChanged) {
          cpuRef.current = latestCpuForBasoon;
          setCpu(latestCpuForBasoon);
        }
      }
    }

    const tutorCompleteCb = cardPickerState.onComplete;
    setCardPickerState((prev) => ({ ...prev, isOpen: false, onComplete: undefined }));
    if (tutorCompleteCb) {
      setTimeout(() => {
        tutorCompleteCb(playerRef.current || player, cpuRef.current || cpu);
      }, 0);
    } else if (activePlayerRef.current === 'cpu') {
      resumeCpuTurnAfterReaction(1000);
    }
  };

  const handleSelectDiscardCards = (selectedCards: CardData[]) => {
    if (!discardPickerState.discardInfo || selectedCards.length === 0) {
      const cb = discardPickerState.onComplete;
      setDiscardPickerState((prev) => ({ ...prev, isOpen: false }));
      if (cb) {
        cb(playerRef.current || player, cpuRef.current || cpu);
      }
      return;
    }

    const discard = discardPickerState.discardInfo;
    const completionCb = discardPickerState.onComplete;
    soundFx.playCardFlick();
    const selectedIds = new Set(selectedCards.map((c) => c.id));

    if (discard.targetOwner === 'rival') {
      let updatedCpu = cpuRef.current || cpu;
      setCpu((prev) => {
        const nextMano = prev.mano.filter((c) => !selectedIds.has(c.id));
        const nextCementerio = [...prev.cementerio, ...selectedCards];
        const res = recalculateContinuousAuras({
          ...prev,
          mano: nextMano,
          cementerio: nextCementerio,
        });
        cpuRef.current = res;
        updatedCpu = res;
        return res;
      });
      addLog(
        `🗑️ Descarte Rival: Se descartó de la mano del Rival: ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`
      );
      setDiscardPickerState((prev) => ({ ...prev, isOpen: false }));
      if (completionCb) {
        completionCb(playerRef.current || player, updatedCpu);
      }
    } else {
      let updatedPlayer = playerRef.current || player;
      setPlayer((prev) => {
        const nextMano = prev.mano.filter((c) => !selectedIds.has(c.id));
        const nextCementerio = [...prev.cementerio, ...selectedCards];
        let nextDefensa = prev.lineaDefensa;
        let nextAtaque = prev.lineaAtaque || [];

        // If afterDiscardEffect === 'buff' (e.g. Excalibur: +cost force to Arturo)
        if (
          discard.afterDiscardEffect === 'buff' &&
          discard.cardName?.toUpperCase().includes('EXCALIBUR')
        ) {
          const boost = Math.max(1, selectedCards[0]?.cost || 1);
          const applyArturoBoost = (a: AllyInPlay) => {
            if (a.card.name.toUpperCase().includes('ARTURO')) {
              return {
                ...a,
                turnStrengthBonus: (a.turnStrengthBonus || 0) + boost,
                currentStrength: a.currentStrength + boost,
              };
            }
            return a;
          };
          nextDefensa = nextDefensa.map(applyArturoBoost);
          nextAtaque = nextAtaque.map(applyArturoBoost);
          addLog(
            `Excalibur: Descartaste "${selectedCards[0].name}" (Coste ${selectedCards[0].cost}). ¡Rey Arturo gana +${boost} a la Fuerza este turno!`
          );
        }

        const res = recalculateContinuousAuras({
          ...prev,
          mano: nextMano,
          cementerio: nextCementerio,
          lineaDefensa: nextDefensa,
          lineaAtaque: nextAtaque,
        });
        playerRef.current = res;
        updatedPlayer = res;
        return res;
      });
      addLog(
        `🗑️ Descarte: Descartaste de tu mano al Cementerio: ${selectedCards.map((c) => `"${c.name}"`).join(', ')}.`
      );
      setDiscardPickerState((prev) => ({ ...prev, isOpen: false }));
      if (completionCb) {
        completionCb(updatedPlayer, cpuRef.current || cpu);
      } else if (activePlayerRef.current === 'cpu') {
        resumeCpuTurnAfterReaction(1000);
      }
    }
  };

  const handleChooseDecisionOption = (optionId: string) => {
    if (!decisionState.choiceInfo) {
      const cb = decisionState.onComplete;
      setDecisionState({ isOpen: false });
      if (cb) {
        cb(playerRef.current || player, cpuRef.current || cpu);
      }
      return;
    }

    const { invokingCard } = decisionState.choiceInfo;
    const completionCb = decisionState.onComplete;
    const activePlayerState = decisionState.pendingPlayerState || playerRef.current || player;
    const activeCpuState = decisionState.pendingCpuState || cpuRef.current || cpu;

    setDecisionState({ isOpen: false });
    soundFx.playCardFlick();

    // 1. Specific decision option: Boggart destroyed
    if (optionId === 'boggart_mill_2') {
      soundFx.playCardFlick();
      addLog('🧟 Boggart: Decidiste botar 2 cartas de tu Mazo Castillo al Cementerio.');
      const millCount = Math.min(2, activePlayerState.castillo.length);
      const milled = activePlayerState.castillo.slice(0, millCount);
      const updated = recalculateContinuousAuras(
        {
          ...activePlayerState,
          castillo: activePlayerState.castillo.slice(millCount),
          cementerio: [...activePlayerState.cementerio, ...milled],
        },
        activeCpuState
      );
      setPlayer(updated);
      playerRef.current = updated;
      if (completionCb) {
        completionCb(updated, activeCpuState);
      }
      return;
    }
    if (optionId === 'boggart_discard_1') {
      soundFx.playCardFlick();
      addLog('🧟 Boggart: Decidiste descartar 1 carta de tu mano.');
      setDiscardPickerState({
        isOpen: true,
        title: 'DESCARTAR DE TU MANO',
        subtitle: 'Boggart destruido: Selecciona 1 carta de tu mano para enviar al Cementerio.',
        filterLabel: 'Selecciona 1 carta',
        cards: activePlayerState.mano,
        maxSelect: 1,
        discardInfo: {
          count: 1,
          targetOwner: 'player',
          targetZone: 'mano',
          cardName: 'BOGGART',
          reason: 'Boggart rival destruido',
        },
        onComplete: completionCb,
      });
      return;
    }

    // 1b. Lord Fergus Macloud: Botar 3 cartas del Mazo Castillo al Cementerio para poder ser declarado atacante este turno
    if (optionId.startsWith('fergus_mill_confirm::')) {
      const targetAllyId = optionId.replace('fergus_mill_confirm::', '');
      const curP = playerRef.current || activePlayerState;
      const curC = cpuRef.current || activeCpuState;
      if (curP.castillo.length < 3) {
        notify('No tienes 3 cartas en tu Mazo Castillo para botar por Lord Fergus Macloud.');
        return;
      }
      const milled = curP.castillo.slice(0, 3);
      const nextPlayer = recalculateContinuousAuras(
        {
          ...curP,
          castillo: curP.castillo.slice(3),
          cementerio: [...curP.cementerio, ...milled],
          lineaDefensa: curP.lineaDefensa.map((a) =>
            a.instanceId === targetAllyId ? { ...a, fergusMillPaidThisTurn: true } : a
          ),
        },
        curC
      );
      setPlayer(nextPlayer);
      playerRef.current = nextPlayer;
      setSelectedAttackerIds((prev) => (prev.includes(targetAllyId) ? prev : [...prev, targetAllyId]));
      soundFx.playShieldBlock();
      addLog(
        `🏰 Lord Fergus Macloud: Botas 3 cartas de tu Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) al Cementerio para poder declararlo atacante este turno.`
      );
      return;
    }
    if (optionId === 'fergus_batch_mill_confirm') {
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }
    if (optionId === 'fergus_mill_cancel') {
      notify('Lord Fergus Macloud permanece en Línea de Defensa sin botar cartas.');
      return;
    }

    // 2. Specific decision option: Atraer la Tormenta (Player choosing to mill 3 to save their card)
    if (optionId.startsWith('atraer_mill_3_')) {
      soundFx.playShieldBlock();
      const millCount = Math.min(3, activePlayerState.castillo.length);
      const milled = activePlayerState.castillo.slice(0, millCount);
      const updated = recalculateContinuousAuras(
        {
          ...activePlayerState,
          castillo: activePlayerState.castillo.slice(millCount),
          cementerio: [...activePlayerState.cementerio, ...milled],
        },
        activeCpuState
      );
      setPlayer(updated);
      playerRef.current = updated;
      addLog(
        `🌪️ ¡Atraer la Tormenta! Botaste 3 cartas de tu Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}). ¡Tu carta fue salvada de la destrucción!`
      );
      if (activePlayerRef.current === 'cpu') {
        resumeCpuTurnAfterReaction(1000);
      }
      return;
    }
    if (optionId.startsWith('atraer_destroy_')) {
      soundFx.playDamage();
      const targetInstanceId = optionId.replace('atraer_destroy_', '');
      const allyToDestroy = [...activePlayerState.lineaDefensa, ...(activePlayerState.lineaAtaque || [])].find(
        (a) => a.instanceId === targetInstanceId
      );
      const supToDestroy = activePlayerState.lineaApoyo.find((s) => s.instanceId === targetInstanceId);
      let updatedPlayerState = { ...activePlayerState };
      let nextCpuAfterAtraer = { ...activeCpuState };
      const saveCandidates: DestroyedCardSaveCandidate[] = [];
      let pendingReorder: TopCastilloReorderRequest | undefined;

      if (allyToDestroy) {
        const banishOnDestroy = shouldBanishAllyOnDestroy(allyToDestroy);
        updatedPlayerState = {
          ...updatedPlayerState,
          lineaDefensa: updatedPlayerState.lineaDefensa.filter((a) => a.instanceId !== targetInstanceId),
          lineaAtaque: (updatedPlayerState.lineaAtaque || []).filter((a) => a.instanceId !== targetInstanceId),
        };
        updatedPlayerState = routeDestroyedAllyToZone(updatedPlayerState, allyToDestroy).nextState;
        const canSave = !banishOnDestroy && Boolean(canPlaySantoGrialResponse(updatedPlayerState, nextCpuAfterAtraer));
        const ellyRes = checkLeavingPlayAllies([allyToDestroy], 'player', updatedPlayerState, nextCpuAfterAtraer, {
          cause: banishOnDestroy ? 'banish' : 'destroy',
          suppressBaldwin: canSave,
        });
        updatedPlayerState = ellyRes.updatedPlayer;
        nextCpuAfterAtraer = ellyRes.updatedCpu;
        ellyRes.logMessages.forEach((m) => addLog(m));
        if (ellyRes.pendingTopCastilloReorder) pendingReorder = ellyRes.pendingTopCastilloReorder;
        if (!banishOnDestroy) {
          saveCandidates.push({
            card: allyToDestroy.card,
            owner: 'player',
            kind: 'ally',
            ally: allyToDestroy,
            deferredBaldwinTrigger: canSave && isSirBaldwinCard(allyToDestroy.card),
          });
        }
        if (shouldBanishDestroyerOfAlly(allyToDestroy) && invokingCard) {
          const revIdx = [...nextCpuAfterAtraer.cementerio]
            .reverse()
            .findIndex((c) => c.id === invokingCard.id || (c.number === invokingCard.number && c.name === invokingCard.name));
          if (revIdx !== -1) {
            const realIdx = nextCpuAfterAtraer.cementerio.length - 1 - revIdx;
            const removedCard = nextCpuAfterAtraer.cementerio[realIdx];
            nextCpuAfterAtraer = {
              ...nextCpuAfterAtraer,
              cementerio: [
                ...nextCpuAfterAtraer.cementerio.slice(0, realIdx),
                ...nextCpuAfterAtraer.cementerio.slice(realIdx + 1),
              ],
              destierro: [...nextCpuAfterAtraer.destierro, removedCard],
            };
            addLog(`🌀 Wyvern: "${removedCard.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
          }
        }
        addLog(
          `🌪️🚫 Atraer la Tormenta: "${allyToDestroy.card.name}" fue ${
            banishOnDestroy ? 'destruida y desterrada a la Zona de Destierro' : 'destruida y enviada al Cementerio'
          }.`
        );
      } else if (supToDestroy) {
        updatedPlayerState = {
          ...updatedPlayerState,
          lineaApoyo: updatedPlayerState.lineaApoyo.filter((s) => s.instanceId !== targetInstanceId),
          cementerio: [...updatedPlayerState.cementerio, supToDestroy.card],
        };
        saveCandidates.push({
          card: supToDestroy.card,
          owner: 'player',
          kind: 'support',
        });
        addLog(`🌪️🚫 Atraer la Tormenta: "${supToDestroy.card.name}" fue destruida y enviada al Cementerio.`);
      }
      const finalPl = recalculateContinuousAuras(updatedPlayerState, nextCpuAfterAtraer);
      const finalCp = recalculateContinuousAuras(nextCpuAfterAtraer, finalPl);
      setPlayer(finalPl);
      playerRef.current = finalPl;
      setCpu(finalCp);
      cpuRef.current = finalCp;
      runDestroyedSavesAndTriggers(saveCandidates, finalPl, finalCp, pendingReorder, () => {
        if (activePlayerRef.current === 'cpu') {
          resumeCpuTurnAfterReaction(1000);
        }
      });
      return;
    }

    // 3. Sir Gawein & Cornelius de York reactive banish decisions during Guerra de Talismanes
    if (optionId === 'gawein_banish_confirm') {
      const targetId =
        decisionState.activationInstanceId ||
        [...activePlayerState.lineaDefensa, ...(activePlayerState.lineaAtaque || [])].find((a) =>
          isSirGaweinCard(a.card)
        )?.instanceId ||
        '';
      const res = resolveSirGaweinBanish(targetId, activePlayerState, activeCpuState);
      setPlayer(res.updatedPlayer);
      playerRef.current = res.updatedPlayer;
      setCpu(res.updatedRival);
      cpuRef.current = res.updatedRival;
      soundFx.playShieldBlock();
      res.logMessages.forEach((m) => addLog(m));
      if (completionCb) {
        completionCb(res.updatedPlayer, res.updatedRival, optionId);
      }
      return;
    }

    if (optionId === 'gawein_banish_decline') {
      addLog('⚔️ Sir Gawein: Decides mantenerlo en juego durante esta Guerra de Talismanes.');
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }

    if (optionId === 'cornelius_banish_confirm') {
      const corneliusId =
        decisionState.activationInstanceId ||
        [...activePlayerState.lineaDefensa, ...(activePlayerState.lineaAtaque || [])].find((a) =>
          isCorneliusCard(a.card)
        )?.instanceId ||
        '';
      const corneliusAlly = [...activePlayerState.lineaDefensa, ...(activePlayerState.lineaAtaque || [])].find(
        (a) => a.instanceId === corneliusId
      );
      const targets = corneliusAlly ? getCorneliusEligibleTargets(corneliusAlly, activeCpuState) : [];
      if (targets.length === 0) {
        const res = resolveCorneliusBanishAndDestroy(corneliusId, null, activePlayerState, activeCpuState);
        setPlayer(res.updatedPlayer);
        playerRef.current = res.updatedPlayer;
        setCpu(res.updatedRival);
        cpuRef.current = res.updatedRival;
        soundFx.playShieldBlock();
        res.logMessages.forEach((m) => addLog(m));
        if (completionCb) {
          completionCb(res.updatedPlayer, res.updatedRival, optionId);
        }
        return;
      }
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }

    if (optionId === 'cornelius_banish_decline') {
      addLog('🛡️ Cornelius de York: Decides mantenerlo en juego durante esta Guerra de Talismanes.');
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }

    if (optionId.startsWith('cornelius_kill_')) {
      const targetAllyId = optionId.replace('cornelius_kill_', '');
      const corneliusId =
        decisionState.activationInstanceId ||
        [...activePlayerState.lineaDefensa, ...(activePlayerState.lineaAtaque || [])].find((a) =>
          isCorneliusCard(a.card)
        )?.instanceId ||
        '';
      const res = resolveCorneliusBanishAndDestroy(corneliusId, targetAllyId, activePlayerState, activeCpuState);
      setPlayer(res.updatedPlayer);
      playerRef.current = res.updatedPlayer;
      setCpu(res.updatedRival);
      cpuRef.current = res.updatedRival;
      soundFx.playDamage();
      res.logMessages.forEach((m) => addLog(m));
      const corneliusSaves = res.saveCandidate ? [res.saveCandidate] : [];
      if (corneliusSaves.length > 0 || res.pendingTopCastilloReorder) {
        runDestroyedSavesAndTriggers(
          corneliusSaves,
          res.updatedPlayer,
          res.updatedRival,
          res.pendingTopCastilloReorder,
          (finalP, finalC) => {
            if (completionCb) completionCb(finalP, finalC, optionId);
          }
        );
      } else if (completionCb) {
        completionCb(res.updatedPlayer, res.updatedRival, optionId);
      }
      return;
    }

    if (optionId.startsWith('juicio_self_pick::') || optionId.startsWith('juicio_rival_pick::')) {
      const parts = optionId.split('::');
      const remaining = Number(parts[1]) || 1;
      const targetId = parts.slice(2).join('::');
      const prefix = optionId.startsWith('juicio_rival_pick::') ? 'juicio_rival_pick' : 'juicio_self_pick';
      const destroyRes = destroyJuicioDeDiosTarget(targetId, activePlayerState, activeCpuState);
      let nextPlayer = destroyRes.updatedOwner;
      let nextCpu = destroyRes.updatedRival;
      if (destroyRes.saveCandidate) pendingJuicioSavesRef.current.push(destroyRes.saveCandidate);
      if (destroyRes.pendingTopCastilloReorder && !pendingJuicioReorderRef.current) {
        pendingJuicioReorderRef.current = destroyRes.pendingTopCastilloReorder;
      }
      if (destroyRes.destroyedCard) {
        addLog(`⚖️ El Juicio de Dios: Destruiste "${destroyRes.destroyedCard.name}".`);
      }
      destroyRes.logMessages.forEach((m) => addLog(m));
      soundFx.playDamage();

      if (remaining > 1) {
        const nextTargets = getJuicioDeDiosTargets(nextPlayer);
        if (nextTargets.length === 1) {
          const autoSecond = destroyJuicioDeDiosTarget(nextTargets[0].id, nextPlayer, nextCpu);
          nextPlayer = autoSecond.updatedOwner;
          nextCpu = autoSecond.updatedRival;
          if (autoSecond.saveCandidate) pendingJuicioSavesRef.current.push(autoSecond.saveCandidate);
          if (autoSecond.pendingTopCastilloReorder && !pendingJuicioReorderRef.current) {
            pendingJuicioReorderRef.current = autoSecond.pendingTopCastilloReorder;
          }
          if (autoSecond.destroyedCard) {
            addLog(`⚖️ El Juicio de Dios: También se destruye "${autoSecond.destroyedCard.name}".`);
          }
          autoSecond.logMessages.forEach((m) => addLog(m));
        } else if (nextTargets.length > 1) {
          setPlayer(nextPlayer);
          playerRef.current = nextPlayer;
          setCpu(nextCpu);
          cpuRef.current = nextCpu;
          setDecisionState({
            isOpen: true,
            pendingPlayerState: nextPlayer,
            pendingCpuState: nextCpu,
            onComplete: completionCb,
            choiceInfo: {
              title: '⚖️ EL JUICIO DE DIOS (2/2) — ELIGE TU SEGUNDA CARTA A DESTRUIR',
              cardName: invokingCard.name,
              description: 'Debes destruir tu segunda carta no-Oro en juego a elección (no afecta Oros):',
              options: nextTargets.map((t) => ({
                id: `${prefix}::1::${t.id}`,
                label: `${t.card.name} (${t.zoneLabel})`,
                description: t.description,
                icon: t.kind === 'ally' ? '⚔️' : t.kind === 'attachedWeapon' ? '🗡️' : '🗿',
              })),
              invokingCard,
            },
          });
          return;
        }
      }

      const collectedSaves = [...pendingJuicioSavesRef.current];
      const collectedReorder = pendingJuicioReorderRef.current;
      pendingJuicioSavesRef.current = [];
      pendingJuicioReorderRef.current = undefined;

      setPlayer(nextPlayer);
      playerRef.current = nextPlayer;
      setCpu(nextCpu);
      cpuRef.current = nextCpu;
      runDestroyedSavesAndTriggers(collectedSaves, nextPlayer, nextCpu, collectedReorder, (finalP, finalC) => {
        if (completionCb) {
          completionCb(finalP, finalC, optionId);
        } else if (activePlayerRef.current === 'cpu') {
          resumeCpuTurnAfterReaction(1000);
        }
      });
      return;
    }

    if (optionId.startsWith('bossus_banish::')) {
      const parts = optionId.split('::');
      const remaining = Number(parts[1]) || 1;
      const idxHint = Number(parts[2]);
      const cardIdHint = parts[3];
      let nextPlayerState = activePlayerState;
      let banishedCardName = '';
      setPlayer((prev) => {
        const banRes = banishCementerioCardForBossus(prev, idxHint, cardIdHint);
        const withAuras = recalculateContinuousAuras(banRes.updatedState, activeCpuState);
        nextPlayerState = withAuras;
        playerRef.current = withAuras;
        if (banRes.banishedCard) banishedCardName = banRes.banishedCard.name;
        return withAuras;
      });
      if (banishedCardName) {
        soundFx.playDamage();
        addLog(
          `🗿 Tótem de Bossus (Rival): Destierras "${banishedCardName}" de tu Cementerio a la Zona de Destierro.`
        );
      }

      if (remaining > 1 && nextPlayerState.cementerio.length > 0) {
        if (nextPlayerState.cementerio.length <= remaining - 1) {
          const restCards = nextPlayerState.cementerio;
          setPlayer((prev) => {
            const cleared: PlayerState = recalculateContinuousAuras(
              {
                ...prev,
                cementerio: [],
                destierro: [...prev.destierro, ...restCards],
              },
              activeCpuState
            );
            nextPlayerState = cleared;
            playerRef.current = cleared;
            return cleared;
          });
          addLog(
            `🗿 Tótem de Bossus (Rival): Destierras tu(s) carta(s) restante(s) del Cementerio (${restCards.map((c) => `"${c.name}"`).join(' y ')}).`
          );
          if (completionCb) completionCb(nextPlayerState, activeCpuState, optionId);
          return;
        }
        setDecisionState({
          isOpen: true,
          choiceInfo: buildTotemDeBossusChoice(nextPlayerState, remaining - 1, 'Rival', 'bossus_banish'),
          pendingPlayerState: nextPlayerState,
          pendingCpuState: activeCpuState,
          onComplete: completionCb,
        });
        return;
      }

      if (completionCb) {
        completionCb(nextPlayerState, activeCpuState, optionId);
      }
      return;
    }

    if (optionId.startsWith('dragon_bronce_pick::') || optionId.startsWith('circulo_keep::')) {
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }

    if (optionId === 'hijas_caldero_extra_turn' || optionId === 'hijas_caldero_skip') {
      if (completionCb) {
        completionCb(activePlayerState, activeCpuState, optionId);
      }
      return;
    }

    const actId = decisionState.activationInstanceId;
    const isPlayerOwnedInstance = Boolean(
      actId &&
        (activePlayerState.lineaDefensa.some((a) => a.instanceId === actId) ||
          activePlayerState.lineaApoyo.some((s) => s.instanceId === actId) ||
          (activePlayerState.lineaAtaque || []).some((a) => a.instanceId === actId))
    );

    const isCpuInvoker =
      optionId.startsWith('talisman_celta_pick::') ||
      (!optionId.startsWith('ser_incorporeo_') &&
        !optionId.startsWith('tres_hermanas_bounce::') &&
        !optionId.startsWith('favor_corte::') &&
        !optionId.startsWith('yermo_pick::') &&
        !optionId.startsWith('totem_celta_type::') &&
        !optionId.startsWith('banshee_') &&
        !optionId.startsWith('el_juez_pick::') &&
        !optionId.startsWith('san_jorge_pick::') &&
        !optionId.startsWith('bedivere_pick::') &&
        optionId !== 'bedivere_cancel' &&
        !isPlayerOwnedInstance &&
        (activeCpuState.cementerio.some((c) => c.id === invokingCard.id) ||
          activeCpuState.lineaDefensa.some((a) => a.card.id === invokingCard.id) ||
          activeCpuState.lineaApoyo.some((s) => s.card.id === invokingCard.id) ||
          (activeCpuState.lineaAtaque || []).some((a) => a.card.id === invokingCard.id)));

    const result = executeCardOnPlayAbility(
      invokingCard,
      isCpuInvoker ? activeCpuState : activePlayerState,
      isCpuInvoker ? activePlayerState : activeCpuState,
      {
        chosenOptionId: optionId,
        isCpu: isCpuInvoker,
        isManualActivation: Boolean(actId),
        instanceId: actId,
        allyInstanceId: actId,
      }
    );

    processAbilityResult(result, invokingCard, actId, isCpuInvoker, completionCb);

    if (
      (optionId.startsWith('tres_hermanas_bounce::') ||
        optionId.startsWith('favor_corte::ally::') ||
        optionId.startsWith('yermo_pick::')) &&
      result.activatedSuccessfully &&
      !isCpuInvoker
    ) {
      const bouncedParts = optionId.split('::');
      const bouncedId = optionId.startsWith('yermo_pick::') ? bouncedParts[2] : bouncedParts[3];
      if (bouncedId) {
        setBlockAssignments((prev) => {
          const next = { ...prev };
          delete next[bouncedId];
          Object.entries(next).forEach(([atkId, blkId]) => {
            if (blkId === bouncedId) delete next[atkId];
          });
          return next;
        });
      }
      const pAfter = playerRef.current || result.updatedPlayer;
      const cAfter = cpuRef.current || result.updatedRival;
      const activeAttackersLeft =
        activePlayerRef.current === 'player' ? pAfter.lineaAtaque.length : cAfter.lineaAtaque.length;
      if (phaseRef.current === 'GUERRA_TALISMANES' && activeAttackersLeft === 0) {
        addLog('⚔️ No quedan Aliados atacantes en combate tras regresar a la mano. Finalizando fase de batalla.');
        setTimeout(() => {
          executeFaseFinal(activePlayerRef.current, playerRef.current || pAfter, cpuRef.current || cAfter);
        }, 700);
        return;
      }
      if (phaseRef.current === 'GUERRA_TALISMANES' && !completionCb) {
        if (activePlayerRef.current === 'cpu') {
          setTalismansPriority('attacker');
          setTalismansConsecutivePasses(0);
          setTimeout(() => {
            addLog('🤖 Rival atacante cede la prioridad en Guerra de Talismanes tras tu habilidad. Tu turno de responder o pasar.');
            setTalismansPriority('defender');
          }, 900);
        } else {
          setTalismansPriority('defender');
          setTalismansConsecutivePasses(0);
          setTimeout(() => {
            addLog('🤖 Rival cede la prioridad en Guerra de Talismanes. Tu turno de responder o pasar.');
            setTalismansPriority('attacker');
          }, 900);
        }
      }
    }

    const hasAsyncWork = Boolean(
      result.pendingChoice ||
        result.pendingTutor ||
        result.pendingDiscard ||
        (result.destroyedCardsForSave && result.destroyedCardsForSave.length > 0) ||
        result.pendingTopCastilloReorder
    );
    if (completionCb && !hasAsyncWork) {
      completionCb(playerRef.current || activePlayerState, cpuRef.current || activeCpuState, optionId);
    } else if (activePlayerRef.current === 'cpu' && !hasAsyncWork) {
      resumeCpuTurnAfterReaction(1000);
    }
  };

  const availableResponseActions = useMemo(() => {
    if (!responseWindowState.isOpen) return [];
    return getAvailableResponseActions(
      responseWindowState.triggerEvent,
      player,
      cpu,
      responseWindowState.sourceCard,
      phase,
      abilitiesUsedThisTurn,
      responseWindowState.lastDamageDealt
    );
  }, [
    responseWindowState.isOpen,
    responseWindowState.triggerEvent,
    responseWindowState.sourceCard,
    responseWindowState.lastDamageDealt,
    player,
    cpu,
    phase,
    abilitiesUsedThisTurn,
  ]);

  // Trigger a response window according to the 8 D.A.R. phase timing points or cards played
  const triggerResponseWindow = (
    triggerEvent: ResponseTriggerEvent,
    title: string,
    description: string,
    sourceCard?: CardData,
    onContinueCallback?: () => void,
    onResolveCallback?: (annulled: boolean, shuffledToCastle?: boolean, forcedBlocker?: AllyInPlay) => void,
    lastDamageDealt?: number
  ) => {
    setResponseWindowState({
      isOpen: true,
      triggerEvent,
      title,
      description,
      sourceCard,
      lastDamageDealt,
      onContinue: () => {
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onContinueCallback) onContinueCallback();
      },
      onResolve: (annulled, shuffledToCastle, forcedBlocker) => {
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolveCallback) {
          onResolveCallback(annulled, shuffledToCastle, forcedBlocker);
        } else if (onContinueCallback) {
          onContinueCallback();
        }
      },
    });
  };

  const handlePassResponsePriority = () => {
    soundFx.playCardFlick();
    const onCont = responseWindowState.onContinue;
    const onRes = responseWindowState.onResolve;
    setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
    if (onRes) {
      onRes(false, false);
    } else if (onCont) {
      onCont();
    }
  };

  const handleExecuteResponseAction = (action: ResponseActionOption) => {
    soundFx.playCardFlick();
    const sourceCard = responseWindowState.sourceCard;
    const cardNameUpper = action.card.name.toUpperCase();
    const onResolve = responseWindowState.onResolve;

    // 1. TALISMAN PLAYED IN RESPONSE
    if (action.type === 'talisman') {
      const curPlayer = playerRef.current || player;
      const curCpuState = cpuRef.current || cpu;

      if (areTalismansBlockedThisTurn(curPlayer, curCpuState)) {
        notify('Sir Gawein o Loth impide jugar más Talismanes durante el resto de este turno.');
        return;
      }
      const inGuerraWindow =
        phase === 'GUERRA_TALISMANES' || responseWindowState.triggerEvent === 'INICIO_GUERRA_TALISMANES';
      if (inGuerraWindow && !canPlayTalismanInGuerra(curPlayer, curCpuState)) {
        notify('✝️ Tótem de Fe está en juego: durante la Guerra de Talismanes solo se puede jugar 1 Talismán por jugador.');
        return;
      }

      const isDestroySaveEvt =
        responseWindowState.triggerEvent === 'ALIADO_DESTRUIDO_RESPUESTA' ||
        responseWindowState.triggerEvent === 'ORO_DESTRUIDO_RESPUESTA' ||
        responseWindowState.triggerEvent === 'CARTA_DESTRUIDA_RESPUESTA';
      if (isSantoGrialCard(action.card) && (!isDestroySaveEvt || !sourceCard)) {
        notify('Santo Grial solo se puede jugar en respuesta a que una carta bajo tu control en juego sea destruida.');
        return;
      }

      if ((action.id.startsWith('santo-grial-') || isSantoGrialCard(action.card)) && sourceCard) {
        const saveRes = resolveSantoGrialSaveCard(sourceCard, curPlayer, curCpuState, {
          holderRole: 'player',
          otherRole: 'cpu',
        });
        if (!saveRes.saved) {
          notify(saveRes.logMessage);
          return;
        }
        let nextP = saveRes.updatedHolder;
        let nextC = saveRes.updatedOther || curCpuState;
        const celtaGrial = applyTotemCeltaMillOnPlay(action.card, nextP, nextC, { isMoverHumanPlayer: true });
        nextP = celtaGrial.updatedMover;
        celtaGrial.logMessages.forEach((m) => addLog(m));
        if (phase === 'GUERRA_TALISMANES') {
          nextP = { ...nextP, talismansPlayedInWarThisTurn: (nextP.talismansPlayedInWarThisTurn || 0) + 1 };
          const armRes = applyArmaduraDelSolOnTalismanWarPlay(nextP, nextC);
          nextP = armRes.updatedSideA;
          nextC = armRes.updatedSideB;
          armRes.logMessages.forEach((m) => addLog(m));
        }
        playerRef.current = nextP;
        cpuRef.current = nextC;
        setPlayer(nextP);
        setCpu(nextC);
        soundFx.playShieldBlock();
        addLog(saveRes.logMessage);
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      }

      // Check specific prerequisite for Fe sin Límites and Cuatro Fuertes Vientos before deducting gold
      if (
        responseWindowState.triggerEvent === 'CARTA_JUGADA_RESPUESTA' &&
        sourceCard &&
        (cardNameUpper.includes('FE SIN LIMITE') || cardNameUpper.includes('FE SIN LÍMITES')) &&
        sourceCard.type !== 'Talismán'
      ) {
        notify('Fe sin Límites solo puede ser jugada para anular un Talismán.');
        return;
      }

      if (
        isCuatroFuertesVientosCard(action.card) &&
        !isAttackActiveInGame(
          phase,
          curPlayer.lineaAtaque,
          (cpuRef.current || cpu).lineaAtaque,
          responseWindowState.triggerEvent
        )
      ) {
        notify('Cuatro Fuertes Vientos solo se puede utilizar en respuesta a un ataque (del usuario o rival).');
        return;
      }

      if (
        isAtaqueDeAlientoCard(action.card) &&
        (responseWindowState.triggerEvent !== 'PRE_ASIGNACION_DANO' ||
          !(responseWindowState.lastDamageDealt && responseWindowState.lastDamageDealt > 0))
      ) {
        notify('Ataque de Aliento solo se puede jugar en respuesta después de resolver el daño de ataque contra tu Mazo Castillo.');
        return;
      }

      const eligibleGold = getEligibleGoldCards(curPlayer.oroCards, action.card);
      if (eligibleGold.length < action.card.cost) {
        if (curPlayer.reservaOro >= action.card.cost) {
          notify(`Oro restringido: Tienes ${curPlayer.reservaOro} Oro, pero solo ${eligibleGold.length} es aplicable para Talismanes.`);
        } else {
          notify(`No tienes suficiente Oro (${curPlayer.reservaOro}/${action.card.cost} 🪙) para pagar "${action.card.name}".`);
        }
        return;
      }

      // Robust card removal: find matching index in hand by ID or name/number fallback
      const handIndex = curPlayer.mano.findIndex(
        (c) => c.id === action.card.id || (c.number === action.card.number && c.name === action.card.name)
      );
      const discardedTalisman = handIndex !== -1 ? curPlayer.mano[handIndex] : action.card;
      const nextMano =
        handIndex !== -1
          ? [...curPlayer.mano.slice(0, handIndex), ...curPlayer.mano.slice(handIndex + 1)]
          : curPlayer.mano.filter((c) => c.id !== action.card.id);

      // Pay gold cost and discard the talisman card to cemetery
      const { paid, remaining } = payGoldForCard(curPlayer.oroCards, action.card.cost, action.card);
      const celtaResp = applyTotemCeltaMillOnPlay(
        action.card,
        {
          ...curPlayer,
          mano: nextMano,
          oroCards: remaining,
          oroPagado: [...curPlayer.oroPagado, ...paid],
          reservaOro: remaining.length,
          cementerio: [...curPlayer.cementerio, discardedTalisman],
        },
        curCpuState,
        { isMoverHumanPlayer: true }
      );
      const updatedPlayerState: PlayerState = celtaResp.updatedMover;
      celtaResp.logMessages.forEach((m) => addLog(m));

      // CRITICAL: Update playerRef.current synchronously so no subsequent callbacks read stale hand/gold!
      playerRef.current = updatedPlayerState;
      setPlayer(updatedPlayerState);
      soundFx.playSummon();

      // Check specific annulment cards when reacting to opponent's card played
      if (responseWindowState.triggerEvent === 'CARTA_JUGADA_RESPUESTA' && sourceCard) {
        if (cardNameUpper.includes('FE SIN LIMITE') || cardNameUpper.includes('FE SIN LÍMITES')) {
          soundFx.playShieldBlock();
          addLog(
            `🚫 ¡ANULACIÓN! Jugaste "Fe sin Límites" (1 Oro) en respuesta. El Talismán rival "${sourceCard.name}" ha sido ANULADO y enviado al Cementerio sin efecto. Descartaste "Fe sin Límites" de tu mano al Cementerio.`
          );
          setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
          if (onResolve) onResolve(true, false);
          return;
        }

        if (cardNameUpper.includes('DRAGON DORADO') || cardNameUpper.includes('DRAGÓN DORADO')) {
          soundFx.playShieldBlock();
          addLog(
            `🐉🚫 ¡ANULACIÓN! Jugaste "Dragón Dorado" (0 Oro) en respuesta. La carta rival "${sourceCard.name}" (${sourceCard.type}) ha sido ANULADA y enviada al Cementerio sin efecto. Descartaste "Dragón Dorado" de tu mano al Cementerio.`
          );
          setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
          if (onResolve) onResolve(true, false);
          return;
        }

        if (cardNameUpper.includes('CAPA DE INVISIBILIDAD')) {
          if (isProtectedByElPoeta(sourceCard.name, playerRef.current || player, cpuRef.current || cpu)) {
            soundFx.playShieldBlock();
            notify(`🛡️ "El Poeta" protege a "${sourceCard.name}": ¡No puede ser afectada por efectos que la barajen!`);
            addLog(`🛡️ "El Poeta" protege a "${sourceCard.name}": Capa de Invisibilidad no puede barajarla.`);
            return;
          }
          soundFx.playCardFlick();
          addLog(
            `🧥 ¡Jugaste "Capa de Invisibilidad" (2 Oro) en respuesta! "${sourceCard.name}" ha sido barajada de regreso en el Mazo Castillo rival. ¡Jugada anulada! Descartaste "Capa de Invisibilidad" de tu mano al Cementerio.`
          );
          setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
          if (onResolve) onResolve(true, true);
          return;
        }

        if (cardNameUpper.includes('ATRAER LA TORMENTA')) {
          let rivalBotes = false;
          setCpu((curCpu) => {
            if (curCpu.castillo.length >= 3 && Math.random() > 0.35) {
              rivalBotes = true;
              const milled = curCpu.castillo.slice(0, 3);
              addLog(
                `🌪️ ¡Atraer la Tormenta! Rival botó 3 cartas de su Mazo Castillo (${milled.map((c) => c.name).join(', ')}) para salvar a "${sourceCard.name}". Descartaste "Atraer la Tormenta" de tu mano al Cementerio.`
              );
              const nextCpu = {
                ...curCpu,
                castillo: curCpu.castillo.slice(3),
                cementerio: [...curCpu.cementerio, ...milled],
              };
              cpuRef.current = nextCpu;
              return nextCpu;
            } else {
              addLog(
                `🌪️🚫 ¡Atraer la Tormenta! Rival no botó cartas. "${sourceCard.name}" ha sido ANULADA y enviada al Cementerio sin efecto. Descartaste "Atraer la Tormenta" de tu mano al Cementerio.`
              );
              return curCpu;
            }
          });

          setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
          if (onResolve) onResolve(!rivalBotes, false);
          return;
        }
      }

      // Generic Talisman played in response (or in other response triggers)
      addLog(`🔮 Jugaste el Talismán "${action.card.name}" en respuesta pagando ${action.card.cost} Oro. Descartado de tu mano al Cementerio.`);
      let stateForPlayer = updatedPlayerState;
      let stateForCpu = cpuRef.current || cpu;
      const isWarPlay = phase === 'GUERRA_TALISMANES' || responseWindowState.triggerEvent === 'INICIO_GUERRA_TALISMANES';
      if (isWarPlay) {
        stateForPlayer = {
          ...stateForPlayer,
          talismansPlayedInWarThisTurn: (stateForPlayer.talismansPlayedInWarThisTurn || 0) + 1,
        };
        const armRes = applyArmaduraDelSolOnTalismanWarPlay(stateForPlayer, stateForCpu);
        stateForPlayer = armRes.updatedSideA;
        stateForCpu = armRes.updatedSideB;
        armRes.logMessages.forEach((m) => addLog(m));
        playerRef.current = stateForPlayer;
        cpuRef.current = stateForCpu;
        setPlayer(stateForPlayer);
        setCpu(stateForCpu);
      }

      const abilityResult = executeCardOnPlayAbility(action.card, stateForPlayer, stateForCpu, {
        lastDamageDealt: responseWindowState.lastDamageDealt,
      });
      const hasAsyncFollowup = Boolean(abilityResult.pendingChoice || abilityResult.pendingTutor);
      processAbilityResult(
        abilityResult,
        action.card,
        undefined,
        false,
        hasAsyncFollowup
          ? () => {
              if (responseWindowState.triggerEvent === 'INICIO_GUERRA_TALISMANES') {
                return;
              }
              if (onResolve) {
                onResolve(false, false);
              } else if (activePlayerRef.current === 'cpu') {
                resumeCpuTurnAfterReaction(1200);
              }
            }
          : undefined
      );

      setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
      if (responseWindowState.triggerEvent === 'INICIO_GUERRA_TALISMANES' && activePlayer === 'cpu') {
        setTalismansPriority('attacker');
        setTalismansConsecutivePasses(0);
        setTimeout(() => {
          addLog('🤖 Rival atacante cede la prioridad en Guerra de Talismanes tras tu jugada. Puedes jugar otro Talismán desde tu mano o ceder prioridad.');
          setTalismansPriority('defender');
        }, 900);
        return;
      }
      if (!hasAsyncFollowup) {
        if (onResolve) {
          onResolve(false, false);
        } else if (activePlayer === 'cpu') {
          resumeCpuTurnAfterReaction(1200);
        }
      }
      return;
    }

    // 2. IN-PLAY WEAPON ANNULMENT (Espada de Cristal)
    if (responseWindowState.triggerEvent === 'CARTA_JUGADA_RESPUESTA' && sourceCard && action.id.startsWith('espada-cristal-')) {
      const curPlayer = playerRef.current || player;
      const updatedPlayerState: PlayerState = {
        ...curPlayer,
        cementerio: [...curPlayer.cementerio, action.card],
        lineaDefensa: curPlayer.lineaDefensa.map((a) => ({
          ...a,
          attachedWeapons: (a.attachedWeapons || []).filter((w) => w.id !== action.card.id),
        })),
      };
      playerRef.current = updatedPlayerState;
      setPlayer(updatedPlayerState);
      soundFx.playShieldBlock();
      addLog(
        `⚔️🚫 ¡Destruiste "Espada de Cristal" en respuesta! El Talismán rival "${sourceCard.name}" ha sido ANULADO y enviado al Cementerio sin efecto.`
      );
      setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
      if (onResolve) onResolve(true, false);
      return;
    }

    // 3. IN-PLAY ABILITIES / SAVES
    if (action.type === 'ability') {
      if (action.id.startsWith('arturo-save-')) {
        const curPlayer = playerRef.current || player;
        const cardsToDiscard = curPlayer.mano.slice(0, 2);
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          mano: curPlayer.mano.slice(2),
          cementerio: [...curPlayer.cementerio, ...cardsToDiscard],
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        addLog(`👑 Rey Arturo Pendragón: Descartas 2 cartas (${cardsToDiscard.map((c) => c.name).join(', ')}) para salvarlo de la destrucción.`);
        soundFx.playShieldBlock();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      } else if (action.id.startsWith('lady-dawn-pay3-')) {
        const curPlayer = playerRef.current || player;
        const { paid, remaining } = payGoldForCard(curPlayer.oroCards, 3);
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          oroCards: remaining,
          oroPagado: [...curPlayer.oroPagado, ...paid],
          reservaOro: remaining.length,
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        addLog(`🛡️ Lady Dawn: Pagas 3 Oro de tu Reserva para salvar a tu Caballero de ser destruido.`);
        soundFx.playShieldBlock();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      } else if (action.id.startsWith('lady-dawn-destroy-')) {
        const curPlayer = playerRef.current || player;
        const dawn = curPlayer.lineaDefensa.find((a) => a.instanceId === action.instanceId);
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          lineaDefensa: curPlayer.lineaDefensa.filter((a) => a.instanceId !== action.instanceId),
          cementerio: dawn ? [...curPlayer.cementerio, dawn.card] : curPlayer.cementerio,
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        addLog(`🛡️ Lady Dawn: Es destruida como sacrificio protector para salvar a tu Caballero.`);
        soundFx.playShieldBlock();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      } else if (action.id.startsWith('isolda-banish-')) {
        const curPlayer = playerRef.current || player;
        const isolda = curPlayer.lineaDefensa.find((a) => a.instanceId === action.instanceId);
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          lineaDefensa: curPlayer.lineaDefensa.filter((a) => a.instanceId !== action.instanceId),
          destierro: isolda ? [...curPlayer.destierro, isolda.card] : curPlayer.destierro,
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        addLog(`✨ Isolda: Es desterrada a la Zona de Destierro para salvar a tu Caballero.`);
        soundFx.playShieldBlock();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      } else if (action.id.startsWith('galeb-save-')) {
        const curPlayer = playerRef.current || player;
        const galeb = curPlayer.lineaDefensa.find((a) => a.instanceId === action.instanceId);
        if (galeb && isProtectedByElPoeta(galeb.card.name, curPlayer, cpu)) {
          notify(`🛡️ "${galeb.card.name}" está protegida por El Poeta: ¡No puede ser afectada por efectos que la barajen!`);
          addLog(`🛡️ El Poeta protege a "${galeb.card.name}": No puede barajarse en el Mazo Castillo.`);
          return;
        }
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          lineaDefensa: curPlayer.lineaDefensa.filter((a) => a.instanceId !== action.instanceId),
          castillo: galeb ? [...curPlayer.castillo, galeb.card].sort(() => Math.random() - 0.5) : curPlayer.castillo,
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        addLog(`🪨 Galeb Duhr: Se baraja en tu Mazo Castillo para salvar tu Oro de ser destruido.`);
        soundFx.playSummon();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(true, false);
        return;
      } else if (action.id.startsWith('valiant-')) {
        const curPlayer = playerRef.current || player;
        const valiant = [...curPlayer.lineaDefensa, ...curPlayer.lineaAtaque].find((a) => a.instanceId === action.instanceId);
        addLog('⚔️ Príncipe Valiant: Es destruido como sacrificio. ¡Tus Caballeros son imbloqueables hasta el final del turno!');
        const applyUnblockable = (allies: AllyInPlay[]) =>
          allies.map((a) =>
            isEffectiveCaballero(a, curPlayer) ? { ...a, unblockable: true } : a
          );
        const updatedPlayerState: PlayerState = {
          ...curPlayer,
          lineaDefensa: applyUnblockable(curPlayer.lineaDefensa.filter((a) => a.instanceId !== action.instanceId)),
          lineaAtaque: applyUnblockable(curPlayer.lineaAtaque.filter((a) => a.instanceId !== action.instanceId)),
          cementerio: valiant ? [...curPlayer.cementerio, valiant.card] : curPlayer.cementerio,
        };
        playerRef.current = updatedPlayerState;
        setPlayer(updatedPlayerState);
        soundFx.playSummon();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(false, false);
        return;
      } else if (action.id.startsWith('lionel-')) {
        setPlayer((prev) => {
          const lionel = prev.lineaAtaque.find((a) => a.instanceId === action.instanceId);
          if (!lionel) return prev;
          addLog('🛡️ Sir Lionel: En respuesta a finalizar tu turno, se reagrupa a tu Línea de Defensa.');
          return {
            ...prev,
            lineaAtaque: prev.lineaAtaque.filter((a) => a.instanceId !== action.instanceId),
            lineaDefensa: [...prev.lineaDefensa, { ...lionel, exhausted: false }],
          };
        });
        soundFx.playSummon();
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(false, false);
        return;
      } else if (action.card.name.toUpperCase().includes('CODEX')) {
        handleActivateInPlayAbility(action.card, action.card.id);
      } else if (action.id === 'bruja-anis-extra-draw') {
        setPlayer((prev) => {
          if (prev.castillo.length === 0) return prev;
          const extra = prev.castillo[0];
          addLog(`🧙‍♀️ Bruja Anís: Robas 1 carta extra de tu Mazo Castillo ("${extra.name}").`);
          return {
            ...prev,
            castillo: prev.castillo.slice(1),
            mano: [...prev.mano, extra],
          };
        });
      } else if (action.id.startsWith('totem-maldito-')) {
        const curPlayer = playerRef.current || player;
        const curCpu = cpuRef.current || cpu;
        const totemId = action.instanceId || action.card.id;
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        const abilityResult = executeCardOnPlayAbility(action.card, curPlayer, curCpu, {
          isManualActivation: true,
          instanceId: totemId,
        });
        processAbilityResult(abilityResult, action.card, totemId, false, (updatedP, _updatedC, chosenOptionId) => {
          const pickedId = chosenOptionId ? chosenOptionId.replace('totem_maldito_pick_', '') : undefined;
          const forcedBlocker =
            (pickedId && updatedP.lineaDefensa.find((a) => a.instanceId === pickedId && a.forcedBlockOriginalOwner === 'cpu')) ||
            [...updatedP.lineaDefensa].reverse().find((a) => a.forcedBlockOriginalOwner === 'cpu');
          if (onResolve) {
            onResolve(false, false, forcedBlocker);
          }
        });
        return;
      } else if (action.id.startsWith('totem-runas-')) {
        const curPlayer = playerRef.current || player;
        const curCpu = cpuRef.current || cpu;
        const totemId = action.instanceId || action.card.id;
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        const abilityResult = executeCardOnPlayAbility(action.card, curPlayer, curCpu, {
          isManualActivation: true,
          instanceId: totemId,
        });
        processAbilityResult(abilityResult, action.card, totemId, false, () => {
          if (onResolve) {
            onResolve(false, false);
          }
        });
        return;
      } else if (action.id.startsWith('sir-gawein-')) {
        const curPlayer = playerRef.current || player;
        const curCpuState = cpuRef.current || cpu;
        const targetId = action.instanceId || '';
        const res = resolveSirGaweinBanish(targetId, curPlayer, curCpuState);
        setPlayer(res.updatedPlayer);
        playerRef.current = res.updatedPlayer;
        setCpu(res.updatedRival);
        cpuRef.current = res.updatedRival;
        soundFx.playShieldBlock();
        res.logMessages.forEach((m) => addLog(m));
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (onResolve) onResolve(false, false);
        return;
      } else if (action.id.startsWith('cornelius-')) {
        const curPlayer = playerRef.current || player;
        const curCpuState = cpuRef.current || cpu;
        const corneliusId = action.instanceId || '';
        const corneliusAlly = [...curPlayer.lineaDefensa, ...curPlayer.lineaAtaque].find(
          (a) => a.instanceId === corneliusId
        );
        const targets = corneliusAlly ? getCorneliusEligibleTargets(corneliusAlly, curCpuState) : [];
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        if (!corneliusAlly || targets.length === 0) {
          const res = resolveCorneliusBanishAndDestroy(corneliusId, null, curPlayer, curCpuState);
          setPlayer(res.updatedPlayer);
          playerRef.current = res.updatedPlayer;
          setCpu(res.updatedRival);
          cpuRef.current = res.updatedRival;
          soundFx.playShieldBlock();
          res.logMessages.forEach((m) => addLog(m));
          if (onResolve) onResolve(false, false);
          return;
        }
        setDecisionState({
          isOpen: true,
          activationInstanceId: corneliusId,
          pendingPlayerState: curPlayer,
          pendingCpuState: curCpuState,
          choiceInfo: {
            title: 'CORNELIUS DE YORK — ELEGIR ALIADO ENEMIGO',
            cardName: corneliusAlly.card.name,
            description: `Elige qué Aliado enemigo con fuerza ≤ ${corneliusAlly.currentStrength} deseas destruir al desterrar a Cornelius:`,
            options: targets.map(({ ally, zone }) => ({
              id: `cornelius_kill_${ally.instanceId}`,
              label: `${ally.card.name} (${ally.currentStrength} F · ${ally.card.race || 'Sin Raza'})`,
              description: `En ${zone === 'defensa' ? 'Línea de Defensa' : 'Línea de Ataque'} rival. Será destruido.`,
              icon: '💀',
            })),
            invokingCard: corneliusAlly.card,
          },
          onComplete: () => {
            if (onResolve) onResolve(false, false);
          },
        });
        return;
      } else if (action.id.startsWith('tres-hermanas-')) {
        const curPlayer = playerRef.current || player;
        const curCpuState = cpuRef.current || cpu;
        const hermanasId = action.instanceId || action.card.id;
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        const abilityResult = executeCardOnPlayAbility(action.card, curPlayer, curCpuState, {
          isManualActivation: true,
          instanceId: hermanasId,
        });
        processAbilityResult(abilityResult, action.card, hermanasId, false, () => {
          const pNow = playerRef.current || curPlayer;
          const cNow = cpuRef.current || curCpuState;
          const activeAtks = activePlayerRef.current === 'player' ? pNow.lineaAtaque : cNow.lineaAtaque;
          if (phaseRef.current === 'FASE_FINAL' || activeAtks.length === 0) {
            return;
          }
          if (onResolve) onResolve(false, false);
        });
        return;
      } else if (action.id.startsWith('mago-merlin-')) {
        const curPlayer = playerRef.current || player;
        const curCpuState = cpuRef.current || cpu;
        const merlinId = action.instanceId || action.card.id;
        setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
        const abilityResult = executeCardOnPlayAbility(action.card, curPlayer, curCpuState, {
          isManualActivation: true,
          instanceId: merlinId,
        });
        if (!abilityResult.activatedSuccessfully || !abilityResult.pendingTutor) {
          if (abilityResult.logMessage) notify(abilityResult.logMessage);
          if (onResolve) onResolve(false, false);
          return;
        }
        processAbilityResult(abilityResult, action.card, merlinId, false, () => {
          setTalismansConsecutivePasses(0);
          addLog('🔮 Mago Merlín: Talismán añadido a tu mano en Guerra de Talismanes.');
          if (onResolve) onResolve(false, false);
        });
        return;
      } else {
        handleActivateInPlayAbility(
          action.card,
          action.instanceId || action.card.id,
          action.allyInstanceId
        );
      }
      setResponseWindowState((prev) => ({ ...prev, isOpen: false }));
      if (onResolve) onResolve(false, false);
    }
  };

  // ================= FASE 2: VIGILIA (DAR 5.2) =================

  // Play Gold (DAR 4.2.5: Limit 1 gold per turn in Vigilia)
  const handlePlayGold = (card: CardData) => {
    if (activePlayer !== 'player') {
      notify('Solo puedes bajar Oro en tu propio turno.');
      return;
    }

    if (phase === 'AGRUPACION') {
      executeAgrupacion('player');
    } else if (phase !== 'VIGILIA') {
      notify('El Oro solo se puede bajar durante tu Fase de Vigilia (DAR 4.2.5).');
      return;
    }

    if (player.oroJugadoEsteTurno) {
      notify('Regla DAR 4.2.5: Solo puedes jugar 1 carta de Oro por turno en tu Fase de Vigilia.');
      return;
    }

    if (card.uniqueCard) {
      const alreadyInGold = player.oroCards.some(
        (o) => o.name.toUpperCase().trim() === card.name.toUpperCase().trim()
      );
      if (alreadyInGold) {
        notify(`Regla DAR 4.1.2: "${card.name}" es una Carta Única. Ya tienes una copia en tu Reserva de Oro.`);
        return;
      }
    }

    soundFx.playSummon();
    const handIdx = player.mano.findIndex(
      (c) => c.id === card.id || (c.number === card.number && c.name === card.name)
    );
    const nextMano =
      handIdx >= 0
        ? [...player.mano.slice(0, handIdx), ...player.mano.slice(handIdx + 1)]
        : player.mano.filter((c) => c.id !== card.id);

    const rawBasePlayer: PlayerState = {
      ...player,
      mano: nextMano,
      oroCards: [...player.oroCards, card],
      reservaOro: player.reservaOro + 1,
      oroJugadoEsteTurno: true,
    };
    const celtaOro = applyTotemCeltaMillOnPlay(card, rawBasePlayer, cpu, { isMoverHumanPlayer: true });
    const basePlayer = celtaOro.updatedMover;

    addLog(`🪙 Bajaste "${card.name}" a tu Reserva de Oro (Total: ${player.reservaOro + 1} Oro).`);
    celtaOro.logMessages.forEach((m) => addLog(m));

    // Special Gold ability triggers on-entry (e.g. draw card like Herrero)
    const text = (card.ability || '').toLowerCase();
    const hasEntryTrigger =
      !card.name.toUpperCase().includes('CODEX') &&
      (text.includes('entra en juego') ||
        text.includes('al entrar') ||
        text.includes('cuando entra') ||
        text.includes('al jugar') ||
        text.includes('roba') ||
        text.includes('busca'));

    if (hasEntryTrigger || areGoldAbilitiesDisabled(basePlayer, cpu)) {
      const abilityResult = executeCardOnPlayAbility(card, basePlayer, cpu);
      processAbilityResult(abilityResult, card);
    } else {
      const nextP = recalculateContinuousAuras(basePlayer, cpu);
      playerRef.current = nextP;
      setPlayer(nextP);
    }
  };

  // Play Ally (DAR 4.2.1: Enters Linea de Defensa, pays cost from Reserva de Oro)
  const handlePlayAlly = (card: CardData) => {
    if (activePlayer !== 'player' || phase !== 'VIGILIA') return;

    const eligibleGold = getEligibleGoldCards(player.oroCards, card);
    if (eligibleGold.length < card.cost) {
      if (player.reservaOro >= card.cost) {
        notify(`Oro restringido: Tienes ${player.reservaOro} Oro, pero solo ${eligibleGold.length} es aplicable para "${card.name}" (el oro de Dragón Cobrizo solo sirve para bajar Dragones).`);
      } else {
        notify(`No tienes suficiente Oro en Reserva (${player.reservaOro}/${card.cost}) para invocar a ${card.name}.`);
      }
      return;
    }

    // Unique card rule (DAR 4.1.2 & El Círculo Eterno #66)
    if (isCardEffectivelyUnique(card, player, cpu) && hasDuplicateCopyInPlayForSide(card, player, cpu)) {
      const circuloActive = !card.uniqueCard && isCirculoEternoInPlay(player, cpu);
      notify(
        circuloActive
          ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única mientras El Círculo Eterno esté en juego. No puedes controlar más de una copia.`
          : `Regla DAR 4.1.2: "${card.name}" es una Carta Única. No puedes tener más de una copia en juego.`
      );
      return;
    }

    soundFx.playSummon();
    const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(player.oroCards, card.cost, card);
    const canAttackImmediately = allyCanAttackOnEntry(card, player);
    const isDemonio =
      (card.name || '').toUpperCase().includes('DRAGON DEMONIO') ||
      (card.name || '').toUpperCase().includes('DEMONIO') ||
      (card.ability || '').toLowerCase().includes('destiérralo al final') ||
      (card.ability || '').toLowerCase().includes('al final de este turno, destiérralo') ||
      (card.ability || '').toLowerCase().includes('destierralo al final') ||
      (card.ability || '').toLowerCase().includes('al final de este turno destierralo');
    const isTalismanImmune =
      isDemonio ||
      (card.ability || '').toLowerCase().includes('no puede ser afectado por talismanes') ||
      (card.ability || '').toLowerCase().includes('no puede ser destruido por talismanes');

    const newAlly: AllyInPlay = {
      instanceId: `ally-${card.id}-${Date.now()}`,
      card,
      baseStrength: card.strength,
      currentStrength: card.strength,
      exhausted: false,
      canAttack: canAttackImmediately, // Haste / Furia / DAR immediate attack exemption
      attachedWeapons: [],
      banishAtTurnEnd: isDemonio || undefined,
      cannotBeDestroyedByTalismans: isTalismanImmune || undefined,
    };

    const rawBasePlayer: PlayerState = {
      ...player,
      mano: player.mano.filter((c) => c.id !== card.id),
      oroCards: remainingGolds,
      oroPagado: [...player.oroPagado, ...paidGolds],
      reservaOro: remainingGolds.length,
      lineaDefensa: [...player.lineaDefensa, newAlly],
    };
    const celtaAlly = applyTotemCeltaMillOnPlay(card, rawBasePlayer, cpu, { isMoverHumanPlayer: true });
    const basePlayer = celtaAlly.updatedMover;

    addLog(`🛡️ Invocaste a "${card.name}" (${card.strength} Fuerza) en tu Línea de Defensa pagando ${card.cost} Oro.`);
    celtaAlly.logMessages.forEach((m) => addLog(m));
    if (canAttackImmediately) {
      addLog(`⚡ "${card.name}" entra con Furia / Ataque Inmediato: ¡Habilitado para atacar en la Fase de Batalla de este mismo turno!`);
    }

    // Tótem del Conjurador trigger: opponent mills cards equal to Ally strength
    let cpuForAllyAbility = cpuRef.current || cpu;
    const hasConjurador = player.lineaApoyo.some(
      (s) => !s.abilityNegatedThisTurn && s.card.name.toUpperCase().includes('CONJURADOR')
    );
    if (hasConjurador && card.strength > 0) {
      const mill = Math.min(card.strength, cpuForAllyAbility.castillo.length);
      const milled = cpuForAllyAbility.castillo.slice(0, mill);
      cpuForAllyAbility = {
        ...cpuForAllyAbility,
        castillo: cpuForAllyAbility.castillo.slice(mill),
        cementerio: [...cpuForAllyAbility.cementerio, ...milled],
      };
      addLog(`🗿 Tótem del Conjurador: Invocaste a "${card.name}" (${card.strength} F). El rival bota ${mill} carta(s) de su Mazo Castillo.`);
    }

    // Basoon (#27) trigger: opponent mills 1 card per active Basoon when you lower a Dragon Ally
    const basoonAllyRes = applyBasoonOnDragonPlay(card, basePlayer, cpuForAllyAbility, {
      excludeInstanceId: newAlly.instanceId,
      opponentLabel: 'el rival',
    });
    if (basoonAllyRes.activeBasoonCount > 0) {
      cpuForAllyAbility = basoonAllyRes.updatedOpponent;
      basoonAllyRes.logMessages.forEach((m) => addLog(m));
    }

    if (cpuForAllyAbility !== (cpuRef.current || cpu)) {
      cpuRef.current = cpuForAllyAbility;
      setCpu(cpuForAllyAbility);
    }

    // Tótem del Draco trigger: when you play a Dragon, can recycle a card from cemetery
    const hasDracoTotem = player.lineaApoyo.some(
      (s) => !s.abilityNegatedThisTurn && s.card.name.toUpperCase().includes('DRACO')
    );
    const isDragon = (card.race || '').toLowerCase().includes('drag');
    const dracoCandidates = player.cementerio.filter(
      (c) => !isProtectedByElPoeta(c.name, playerRef.current || player, cpuForAllyAbility)
    );
    if (hasDracoTotem && isDragon && dracoCandidates.length > 0) {
      setCardPickerState({
        isOpen: true,
        title: 'TÓTEM DEL DRACO — RECICLAJE',
        subtitle: 'Invocaste un Dragón: Elige una carta de tu Cementerio para barajarla en tu Mazo Castillo:',
        filterLabel: 'Cualquiera de tu Cementerio (no protegida)',
        cards: dracoCandidates,
        maxSelect: 1,
        tutorInfo: {
          sourceZone: 'cementerio',
          destination: 'castillo_shuffle',
          maxCount: 1,
          reason: 'Tótem del Draco: Baraja 1 carta de tu Cementerio en tu Mazo Castillo',
          cardName: 'Tótem del Draco',
        },
      });
    }

    // Execute on-play ability
    const abilityResult = executeCardOnPlayAbility(card, basePlayer, cpuForAllyAbility, {
      instanceId: newAlly.instanceId,
    });
    processAbilityResult(abilityResult, card);
  };

  // Play Tótem (DAR 4.2.4: Enters Linea de Apoyo)
  const handlePlayTotem = (card: CardData) => {
    if (activePlayer !== 'player' || phase !== 'VIGILIA') return;

    // Woodhage tax
    const hasWoodhage = cpu.lineaApoyo.some(
      (s) => !s.abilityNegatedThisTurn && s.card.name.toUpperCase().includes('WOODHAGE')
    );
    const effectiveCost = hasWoodhage ? card.cost + 1 : card.cost;

    const eligibleGold = getEligibleGoldCards(player.oroCards, card);
    if (eligibleGold.length < effectiveCost) {
      notify(
        hasWoodhage
          ? `Woodhage rival aumenta el coste de Tótems en +1 (${eligibleGold.length}/${effectiveCost} 🪙 aplicables).`
          : `No tienes suficiente Oro aplicable (${eligibleGold.length}/${card.cost}) para jugar ${card.name}.`
      );
      return;
    }

    // Unique card check for Totems (DAR 4.1.2 & El Círculo Eterno #66)
    if (isCardEffectivelyUnique(card, player, cpu) && hasDuplicateCopyInPlayForSide(card, player, cpu)) {
      const circuloActive = !card.uniqueCard && isCirculoEternoInPlay(player, cpu);
      notify(
        circuloActive
          ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única mientras El Círculo Eterno esté en juego. No puedes controlar más de una copia.`
          : `Regla DAR 4.1.2: "${card.name}" es una Carta Única. No puedes tener más de una copia en juego.`
      );
      return;
    }

    soundFx.playSummon();
    const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(player.oroCards, effectiveCost, card);

    const newSupport: SupportInPlay = {
      instanceId: `support-${card.id}-${Date.now()}`,
      card,
    };

    const rawBasePlayer: PlayerState = {
      ...player,
      mano: player.mano.filter((c) => c.id !== card.id),
      oroCards: remainingGolds,
      oroPagado: [...player.oroPagado, ...paidGolds],
      reservaOro: remainingGolds.length,
      lineaApoyo: [...player.lineaApoyo, newSupport],
    };
    const celtaTotem = applyTotemCeltaMillOnPlay(card, rawBasePlayer, cpu, { isMoverHumanPlayer: true });
    const basePlayer = celtaTotem.updatedMover;

    addLog(`🗿 Jugaste el Tótem "${card.name}" en tu Línea de Apoyo (DAR 4.2.4).`);
    celtaTotem.logMessages.forEach((m) => addLog(m));

    // Tótem del Alba trigger: opponent mills 1 card when you play a Totem
    let cpuAfterTotem = cpuRef.current || cpu;
    const hasAlba = player.lineaApoyo.some(
      (s) => !s.abilityNegatedThisTurn && s.card.name.toUpperCase().includes('ALBA')
    );
    if (hasAlba && cpuAfterTotem.castillo.length > 0) {
      const mill = cpuAfterTotem.castillo.slice(0, 1);
      cpuAfterTotem = {
        ...cpuAfterTotem,
        castillo: cpuAfterTotem.castillo.slice(1),
        cementerio: [...cpuAfterTotem.cementerio, ...mill],
      };
      setCpu(cpuAfterTotem);
      cpuRef.current = cpuAfterTotem;
      addLog(`🌅 Tótem del Alba: Al jugar un Tótem, el rival bota 1 carta de su Mazo Castillo.`);
    }

    const abilityResult = executeCardOnPlayAbility(card, basePlayer, cpuAfterTotem, {
      instanceId: newSupport.instanceId,
    });
    processAbilityResult(abilityResult, card);
  };

  // ================= ASIGNACIÓN INTERACTIVA DE ARMAS (DAR 4.2.2) =================

  // Play an Arma directly to Línea de Apoyo if its ability states so
  const handlePlayWeaponToSupportLine = (card: CardData) => {
    if (activePlayer !== 'player' || phase !== 'VIGILIA') {
      notify('Las Armas solo se pueden jugar durante tu Fase de Vigilia (DAR 4.2.2).');
      return;
    }
    if (isCardEffectivelyUnique(card, player, cpu) && hasDuplicateCopyInPlayForSide(card, player, cpu)) {
      const circuloActive = !card.uniqueCard && isCirculoEternoInPlay(player, cpu);
      notify(
        circuloActive
          ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única mientras El Círculo Eterno esté en juego.`
          : `Regla DAR 4.1.2: "${card.name}" es una Carta Única. No puedes tener más de una copia en juego.`
      );
      return;
    }
    const eligibleGold = getEligibleGoldCards(player.oroCards, card);
    if (eligibleGold.length < card.cost) {
      notify(`No tienes suficiente Oro aplicable (${eligibleGold.length}/${card.cost}) para jugar "${card.name}".`);
      return;
    }

    soundFx.playSummon();
    const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(player.oroCards, card.cost, card);

    const newSupport: SupportInPlay = {
      instanceId: `weapon-support-${card.id}-${Date.now()}`,
      card,
    };

    const rawBasePlayer: PlayerState = {
      ...player,
      mano: player.mano.filter((c) => c.id !== card.id),
      oroCards: remainingGolds,
      oroPagado: [...player.oroPagado, ...paidGolds],
      reservaOro: remainingGolds.length,
      lineaApoyo: [...player.lineaApoyo, newSupport],
    };
    const celtaWpnSup = applyTotemCeltaMillOnPlay(card, rawBasePlayer, cpu, { isMoverHumanPlayer: true });
    const basePlayer = celtaWpnSup.updatedMover;

    addLog(`🏹 Jugaste el Arma "${card.name}" directamente en tu Línea de Apoyo según su texto de habilidad (DAR 4.2.2/4.3.6).`);
    celtaWpnSup.logMessages.forEach((m) => addLog(m));

    const abilityResult = executeCardOnPlayAbility(card, basePlayer, cpu, {
      instanceId: newSupport.instanceId,
    });
    processAbilityResult(abilityResult, card);
  };

  // Step 1: Start weapon assignment targeting mode (requires an Ally unless ability specifies Línea de Apoyo)
  const handleStartPlayArma = (card: CardData) => {
    if (activePlayer !== 'player' || phase !== 'VIGILIA') {
      notify('Las Armas solo se pueden jugar durante tu Fase de Vigilia (DAR 4.2.2).');
      return;
    }
    if (isCardEffectivelyUnique(card, player, cpu) && hasDuplicateCopyInPlayForSide(card, player, cpu)) {
      const circuloActive = !card.uniqueCard && isCirculoEternoInPlay(player, cpu);
      notify(
        circuloActive
          ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única mientras El Círculo Eterno esté en juego.`
          : `Regla DAR 4.1.2: "${card.name}" es una Carta Única. No puedes tener más de una copia en juego.`
      );
      return;
    }
    const eligibleGold = getEligibleGoldCards(player.oroCards, card);
    if (eligibleGold.length < card.cost) {
      notify(`No tienes suficiente Oro aplicable (${eligibleGold.length}/${card.cost}) para jugar "${card.name}".`);
      return;
    }

    // Check if this weapon goes directly to Línea de Apoyo according to its ability text
    if (isWeaponSupportLineOnly(card)) {
      handlePlayWeaponToSupportLine(card);
      return;
    }

    const eligibleCount =
      player.lineaDefensa.length +
      player.lineaAtaque.length +
      cpu.lineaDefensa.length +
      cpu.lineaAtaque.length;

    if (eligibleCount === 0) {
      notify('Requisito DAR 4.2.2: Debe haber al menos un Aliado en juego (tuyo o del rival) para equipar un Arma.');
      return;
    }

    soundFx.playCardFlick();
    setAssigningWeaponCard(card);
    addLog(`🗡️ Modo Asignación: Haz clic sobre el Aliado (propio o del rival) al que deseas equipar "${card.name}". Revisa los requisitos de raza y portador.`);
  };

  // Step 2: Equip weapon to chosen ally with race/ally validation and trait assignment
  const handleAssignWeaponToAlly = (targetAllyInstanceId: string) => {
    if (!assigningWeaponCard) return;

    const weapon: CardData = {
      ...assigningWeaponCard,
      ownerId: 'player',
    };
    const isFree = Boolean((weapon as any).freeCost);
    if (!isFree) {
      const eligibleGold = getEligibleGoldCards(player.oroCards, weapon);
      if (eligibleGold.length < weapon.cost) {
        notify(`No tienes suficiente Oro aplicable (${eligibleGold.length}/${weapon.cost}).`);
        setAssigningWeaponCard(null);
        return;
      }
    }

    const isTargetPlayerAlly =
      player.lineaDefensa.some((a) => a.instanceId === targetAllyInstanceId) ||
      player.lineaAtaque.some((a) => a.instanceId === targetAllyInstanceId);

    const isTargetCpuAlly =
      cpu.lineaDefensa.some((a) => a.instanceId === targetAllyInstanceId) ||
      cpu.lineaAtaque.some((a) => a.instanceId === targetAllyInstanceId);

    const targetAlly = isTargetPlayerAlly
      ? player.lineaDefensa.find((a) => a.instanceId === targetAllyInstanceId) ||
        player.lineaAtaque.find((a) => a.instanceId === targetAllyInstanceId)
      : cpu.lineaDefensa.find((a) => a.instanceId === targetAllyInstanceId) ||
        cpu.lineaAtaque.find((a) => a.instanceId === targetAllyInstanceId);

    if (!targetAlly) return;

    // Check weapon bearer eligibility (DAR 4.2.2 - race restrictions, ally name, weapon limit)
    const check = checkWeaponBearerEligibility(weapon, targetAlly, { owner: isTargetCpuAlly ? cpu : player });
    if (!check.allowed) {
      notify(check.reason || 'Este Aliado no puede portar esta Arma según sus requisitos.');
      return;
    }

    soundFx.playSummon();
    const { paid: paidGolds, remaining: remainingGolds } = isFree
      ? { paid: [], remaining: player.oroCards }
      : payGoldForCard(player.oroCards, weapon.cost, weapon);
    const bonusStrength = check.bonusStrength;
    const traits = check.traits;
    const targetAllyName = targetAlly.card.name;

    const updateAllyWithWeapon = (a: AllyInPlay) => {
      if (a.instanceId !== targetAllyInstanceId) return a;
      return {
        ...a,
        currentStrength: a.currentStrength + bonusStrength,
        attachedWeapons: [...(a.attachedWeapons || []), weapon],
        unblockable: traits.unblockable || a.unblockable,
        indestructibleInCombat: traits.indestructibleInCombat || a.indestructibleInCombat,
        cannotBeDestroyedByTalismans: traits.cannotBeDestroyedByTalismans || a.cannotBeDestroyedByTalismans,
        immuneToOpponentAllies: traits.immuneToOpponentAllies || a.immuneToOpponentAllies,
        extraTurnEndDraw: traits.extraTurnEndDraw || a.extraTurnEndDraw,
        scryTop4IfNotAttacked: traits.scryTop4IfNotAttacked || a.scryTop4IfNotAttacked,
        mustPayGoldToAttack: traits.mustPayGoldToAttack || a.mustPayGoldToAttack,
        onBlockedDiscard: traits.onBlockedDiscard || a.onBlockedDiscard,
        canAttack: traits.furyCanAttackImmediately || traits.canAttackOverride ? true : a.canAttack,
        canAttackOverride: traits.canAttackOverride ? true : a.canAttackOverride,
      };
    };

    const celtaWeaponCheck = !isFree
      ? applyTotemCeltaMillOnPlay(weapon, playerRef.current || player, cpuRef.current || cpu, { isMoverHumanPlayer: true })
      : null;

    setPlayer((prev) => {
      const updatedDefense = isTargetPlayerAlly
        ? prev.lineaDefensa.map(updateAllyWithWeapon)
        : prev.lineaDefensa;
      const updatedAttack = isTargetPlayerAlly
        ? prev.lineaAtaque.map(updateAllyWithWeapon)
        : prev.lineaAtaque;

      const removeOneWeapon = (hand: CardData[]) => {
        const idx = hand.findIndex((c) => c.id === weapon.id);
        return idx === -1 ? hand : [...hand.slice(0, idx), ...hand.slice(idx + 1)];
      };
      const baseWithWeapon: PlayerState = {
        ...prev,
        mano: isFree ? prev.mano : removeOneWeapon(prev.mano),
        oroCards: remainingGolds,
        oroPagado: [...prev.oroPagado, ...paidGolds],
        reservaOro: remainingGolds.length,
        lineaDefensa: updatedDefense,
        lineaAtaque: updatedAttack,
      };
      const playerWithWeapon = !isFree
        ? applyTotemCeltaMillOnPlay(weapon, baseWithWeapon, cpuRef.current || cpu, { isMoverHumanPlayer: true }).updatedMover
        : baseWithWeapon;

      const finalP = recalculateContinuousAuras(playerWithWeapon, cpuRef.current || cpu);
      playerRef.current = finalP;
      return finalP;
    });
    if (celtaWeaponCheck && celtaWeaponCheck.logMessages.length > 0) {
      celtaWeaponCheck.logMessages.forEach((m) => addLog(m));
    }

    if (isTargetCpuAlly) {
      setCpu((prev) => {
        const updatedDefense = prev.lineaDefensa.map(updateAllyWithWeapon);
        const updatedAttack = prev.lineaAtaque.map(updateAllyWithWeapon);

        const cpuWithWeapon: PlayerState = {
          ...prev,
          lineaDefensa: updatedDefense,
          lineaAtaque: updatedAttack,
        };
        return recalculateContinuousAuras(cpuWithWeapon);
      });
    }

    const traitsDesc: string[] = [];
    if (traits.unblockable) traitsDesc.push('Imbloqueable');
    if (traits.furyCanAttackImmediately) traitsDesc.push('Furia');
    if (traits.indestructibleInCombat) traitsDesc.push('Indestructible');
    if (traits.cannotBeDestroyedByTalismans) traitsDesc.push('Inmune a Talismanes');
    if (traits.immuneToOpponentAllies) traitsDesc.push('Inmune a Aliados');
    if (traits.extraTurnEndDraw) traitsDesc.push('Robo Extra Fin de Turno');
    if (traits.mustPayGoldToAttack) traitsDesc.push('Pagar 2 Oro al Atacar');
    const traitText = traitsDesc.length > 0 ? ` [${traitsDesc.join(', ')}]` : '';

    if (isTargetCpuAlly) {
      addLog(`⚔️ ¡Equipaste "${weapon.name}" al Aliado RIVAL "${targetAllyName}" (+${bonusStrength} a la Fuerza${traitText})!`);
    } else {
      addLog(
        isFree
          ? `⚔️ ¡"${weapon.name}" entra en juego sin pagar su coste y se equipa a "${targetAllyName}" (+${bonusStrength} a la Fuerza${traitText}) gracias a La Dama del Lago!`
          : `⚔️ ¡Equipaste "${weapon.name}" a "${targetAllyName}" (+${bonusStrength} a la Fuerza${traitText}) - DAR 4.2.2!`
      );
    }

    // Execute weapon ability if applicable (e.g. Excalibur special passive)
    const abilityResult = executeCardOnPlayAbility(weapon, player, cpu);
    if (abilityResult.logMessage && !abilityResult.logMessage.includes('efecto continuo')) {
      addLog(abilityResult.logMessage);
    }

    setAssigningWeaponCard(null);
  };

  // Play Talismán (DAR 4.2.3 & 5.3.3)
  const handlePlayTalisman = (card: CardData) => {
    const curPlayer = playerRef.current || player;
    const curCpuState = cpuRef.current || cpu;
    if (areTalismansBlockedThisTurn(curPlayer, curCpuState)) {
      notify('Sir Gawein o Loth impide jugar más Talismanes durante el resto de este turno.');
      return;
    }
    if (phase === 'GUERRA_TALISMANES' && !canPlayTalismanInGuerra(curPlayer, curCpuState)) {
      notify('✝️ Tótem de Fe está en juego: durante la Guerra de Talismanes solo puedes jugar 1 Talismán.');
      return;
    }
    const isDragonDorado = card.name.toUpperCase().includes('DRAGON DORADO') || card.name.toUpperCase().includes('DRAGÓN DORADO');
    if (isDragonDorado && (!responseWindowState.isOpen || responseWindowState.triggerEvent !== 'CARTA_JUGADA_RESPUESTA')) {
      notify('Dragón Dorado solo puede ser jugado en el momento en que una carta es jugada para anularla (DAR 6.2).');
      return;
    }

    if (
      isCuatroFuertesVientosCard(card) &&
      !isAttackActiveInGame(
        phase,
        curPlayer.lineaAtaque,
        (cpuRef.current || cpu).lineaAtaque,
        responseWindowState.isOpen ? responseWindowState.triggerEvent : undefined
      )
    ) {
      notify('Cuatro Fuertes Vientos solo se puede utilizar en respuesta a un ataque (del usuario o rival).');
      return;
    }

    if (
      (isBarcoCard(card) || isElJuezCard(card) || isTransmutacionCard(card)) &&
      (activePlayer !== 'player' || (phase !== 'VIGILIA' && phase !== 'AGRUPACION'))
    ) {
      notify(`"${card.name}" solo puede ser jugado durante tu Fase de Vigilia.`);
      return;
    }

    if (
      isAtaqueDeAlientoCard(card) &&
      (!responseWindowState.isOpen ||
        responseWindowState.triggerEvent !== 'PRE_ASIGNACION_DANO' ||
        !(responseWindowState.lastDamageDealt && responseWindowState.lastDamageDealt > 0))
    ) {
      notify('Ataque de Aliento solo se puede jugar en respuesta después de resolver el daño de ataque contra tu Mazo Castillo.');
      return;
    }

    const eligibleGold = getEligibleGoldCards(curPlayer.oroCards, card);
    if (eligibleGold.length < card.cost) {
      if (curPlayer.reservaOro >= card.cost) {
        notify(`Oro restringido: Tienes ${curPlayer.reservaOro} Oro, pero solo ${eligibleGold.length} es aplicable para Talismanes (el oro de Dragón Cobrizo solo sirve para bajar Dragones).`);
      } else {
        notify(`No tienes suficiente Oro (${curPlayer.reservaOro}/${card.cost}) para jugar ${card.name}.`);
      }
      return;
    }

    soundFx.playSummon();
    const { paid: paidGolds, remaining: remainingGolds } = payGoldForCard(curPlayer.oroCards, card.cost, card);

    const handIndex = curPlayer.mano.findIndex(
      (c) => c.id === card.id || (c.number === card.number && c.name === card.name)
    );
    const discardedCard = handIndex !== -1 ? curPlayer.mano[handIndex] : card;
    const nextMano =
      handIndex !== -1
        ? [...curPlayer.mano.slice(0, handIndex), ...curPlayer.mano.slice(handIndex + 1)]
        : curPlayer.mano.filter((c) => c.id !== card.id);

    const rawBasePlayer: PlayerState = {
      ...curPlayer,
      mano: nextMano,
      oroCards: remainingGolds,
      oroPagado: [...curPlayer.oroPagado, ...paidGolds],
      reservaOro: remainingGolds.length,
      cementerio: [...curPlayer.cementerio, discardedCard],
      talismansPlayedInWarThisTurn:
        phase === 'GUERRA_TALISMANES'
          ? (curPlayer.talismansPlayedInWarThisTurn || 0) + 1
          : curPlayer.talismansPlayedInWarThisTurn,
    };
    const celtaTal = applyTotemCeltaMillOnPlay(card, rawBasePlayer, cpuRef.current || cpu, {
      isMoverHumanPlayer: true,
    });
    const basePlayer = celtaTal.updatedMover;
    playerRef.current = basePlayer;
    setPlayer(basePlayer);

    addLog(`🔮 Jugaste el Talismán "${card.name}" pagando ${card.cost} Oro.`);
    celtaTal.logMessages.forEach((m) => addLog(m));

    let talismanPlayerState = basePlayer;
    let talismanCpuState = cpuRef.current || cpu;
    if (phase === 'GUERRA_TALISMANES') {
      const armRes = applyArmaduraDelSolOnTalismanWarPlay(talismanPlayerState, talismanCpuState);
      talismanPlayerState = armRes.updatedSideA;
      talismanCpuState = armRes.updatedSideB;
      armRes.logMessages.forEach((m) => addLog(m));
      playerRef.current = talismanPlayerState;
      cpuRef.current = talismanCpuState;
      setPlayer(talismanPlayerState);
      setCpu(talismanCpuState);
    }

    // Execute talisman ability dynamically!
    const abilityResult = executeCardOnPlayAbility(card, talismanPlayerState, talismanCpuState);
    processAbilityResult(abilityResult, card);

    if (activePlayer === 'cpu') {
      if (phase === 'GUERRA_TALISMANES') {
        setTalismansPriority('attacker');
        setTalismansConsecutivePasses(0);
        setTimeout(() => {
          addLog('🤖 Rival atacante cede la prioridad en Guerra de Talismanes tras tu jugada. Puedes jugar otro Talismán o ceder prioridad.');
          setTalismansPriority('defender');
        }, 900);
      } else if (!abilityResult.pendingChoice && !abilityResult.pendingTutor) {
        resumeCpuTurnAfterReaction(1200);
      }
    } else if (phase === 'GUERRA_TALISMANES') {
      // activePlayer === 'player'
      setTalismansPriority('defender');
      setTalismansConsecutivePasses(0);
      setTimeout(() => {
        addLog('🤖 Rival cede la prioridad en Guerra de Talismanes. Tu turno de jugar Talismanes o pasar.');
        setTalismansPriority('attacker');
      }, 900);
    }
  };

  // Activate an in-play Ally, Totem, Weapon, or Gold ability on demand
  const handleActivateInPlayAbility = (card: CardData, instanceId: string, allyInstanceId?: string) => {
    const curPlayerState = playerRef.current || player;
    const curCpuState = cpuRef.current || cpu;

    if (card.type === 'Oro' && areGoldAbilitiesDisabled(curPlayerState, curCpuState)) {
      notify('🪨 Stonehage está en juego: todos los Oros se consideran sin habilidad y no pueden activar habilidades.');
      return;
    }

    const sourceAlly =
      curPlayerState.lineaDefensa.find((a) => a.instanceId === instanceId) ||
      (curPlayerState.lineaAtaque || []).find((a) => a.instanceId === instanceId);
    const sourceSupport = curPlayerState.lineaApoyo.find((s) => s.instanceId === instanceId);
    if (sourceAlly?.abilityNegatedThisTurn || sourceSupport?.abilityNegatedThisTurn) {
      notify(`⚖️ "${card.name}" perdió su habilidad hasta el final del turno.`);
      return;
    }

    if (isLasTresHermanasCard(card)) {
      const hasGuerraPriority =
        phase === 'GUERRA_TALISMANES' &&
        ((activePlayer === 'player' && talismansPriority === 'attacker') ||
          (activePlayer === 'cpu' && talismansPriority === 'defender'));
      if (!hasGuerraPriority) {
        notify('Las Tres Hermanas sólo pueden activar su habilidad durante la Guerra de Talismanes cuando tengas la prioridad.');
        return;
      }
      const currentUses = abilitiesUsedThisTurn[instanceId] || 0;
      if (currentUses >= getMaxActivationsPerTurn(card)) {
        notify(`Regla de Activación: "${card.name}" ya utilizó su habilidad este turno (${currentUses}/1).`);
        return;
      }
      soundFx.playSummon();
      const abilityResult = executeCardOnPlayAbility(card, curPlayerState, curCpuState, {
        isManualActivation: true,
        instanceId,
        allyInstanceId,
      });
      processAbilityResult(abilityResult, card, instanceId);
      return;
    }

    if (isMagoMerlinCard(card)) {
      const hasGuerraPriority =
        phase === 'GUERRA_TALISMANES' &&
        ((activePlayer === 'player' && talismansPriority === 'attacker') ||
          (activePlayer === 'cpu' && talismansPriority === 'defender'));
      if (!hasGuerraPriority) {
        notify('Mago Merlín solo puede activar su búsqueda durante la Guerra de Talismanes cuando tengas la prioridad.');
        return;
      }
      soundFx.playSummon();
      const abilityResult = executeCardOnPlayAbility(card, curPlayerState, curCpuState, {
        isManualActivation: true,
        instanceId,
        allyInstanceId,
      });
      if (!abilityResult.activatedSuccessfully || !abilityResult.pendingTutor) {
        if (abilityResult.logMessage) notify(abilityResult.logMessage);
        return;
      }
      processAbilityResult(abilityResult, card, instanceId, false, () => {
        setTalismansConsecutivePasses(0);
        addLog('🔮 Mago Merlín: Talismán añadido a tu mano en Guerra de Talismanes.');
      });
      return;
    }

    const isCodexDamageActivation =
      card.name.toUpperCase().includes('CODEX') &&
      (phase === 'ASIGNACION_DANO' ||
        phase === 'DECLARACION_ATAQUE' ||
        phase === 'DECLARACION_BLOQUEO' ||
        phase === 'GUERRA_TALISMANES');

    const isSpecialActivation =
      responseWindowState.isOpen ||
      isCodexDamageActivation ||
      card.name.toUpperCase().includes('VALIANT') ||
      card.name.toUpperCase().includes('LIONEL') ||
      card.name.toUpperCase().includes('CRISTAL') ||
      card.name.toUpperCase().includes('MALDITO') ||
      card.name.toUpperCase().includes('RUNAS') ||
      phase === 'GUERRA_TALISMANES' ||
      phase === 'FASE_FINAL';

    if (!isSpecialActivation && (activePlayer !== 'player' || phase !== 'VIGILIA')) {
      notify('Solo puedes activar habilidades durante tu Fase de Vigilia.');
      return;
    }

    if (isCodexDamageActivation) {
      soundFx.playShieldBlock();
      setCombatDamagePrevented(true);
      setPlayer((prev) => {
        const remainingGold = prev.oroCards.filter((o) => o.id !== card.id);
        return {
          ...prev,
          oroCards: remainingGold,
          reservaOro: remainingGold.length,
          destierro: [...prev.destierro, card],
        };
      });
      addLog(`🌌 ¡Destierraste Codex Artúricos en Combate! Todo el daño de combate se reduce a 0.`);
      return;
    }

    const currentUses = abilitiesUsedThisTurn[instanceId] || 0;
    const maxUses = getMaxActivationsPerTurn(card);
    if (currentUses >= maxUses) {
      notify(`Regla de Activación: "${card.name}" ya utilizó su habilidad este turno (${currentUses}/${maxUses}).`);
      return;
    }

    soundFx.playSummon();
    const abilityResult = executeCardOnPlayAbility(card, curPlayerState, curCpuState, {
      isManualActivation: true,
      instanceId,
      allyInstanceId,
    });

    processAbilityResult(abilityResult, card, instanceId);
  };

  const handlePlayCardFromAnywhere = (card: CardData) => {
    if (activePlayer === 'player' && phase === 'AGRUPACION') {
      executeAgrupacion('player');
    }

    if (card.type === 'Oro') {
      handlePlayGold(card);
    } else if (card.type === 'Aliado') {
      handlePlayAlly(card);
    } else if (card.type === 'Tótem') {
      handlePlayTotem(card);
    } else if (card.type === 'Arma') {
      if (isWeaponSupportLineOnly(card)) {
        handlePlayWeaponToSupportLine(card);
      } else {
        handleStartPlayArma(card);
      }
    } else if (card.type === 'Talismán') {
      if (responseWindowState.isOpen) {
        handleExecuteResponseAction({
          id: `talisman-${card.id}`,
          type: 'talisman',
          card,
          label: card.name,
          description: card.ability || 'Talismán',
          cost: card.cost,
          canAfford: true,
        });
        return;
      }
      handlePlayTalisman(card);
    }
  };

  // ================= FASE 3: BATALLA MITOLOGICA (DAR 5.3) =================

  // Move from Vigilia to Attack Declaration
  const handleStartAttackDeclaration = () => {
    const isAllyAttackerEligible = (a: AllyInPlay) => {
      if (isKnightBlockedByEspadaEnLaPiedra(a.card, player, cpu)) return false;
      if (isAllyAttackLockedByBanshee(a, cpu)) return false;
      const hasEspadaLarga = (a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
      const attackOverridden = Boolean(a.canAttackOverride || hasEspadaLarga);
      return (a.canAttack || attackOverridden) && (!allyCannotAttack(a.card, player, cpu, a) || attackOverridden);
    };

    const eligibleAttackerCount = player.lineaDefensa.filter(isAllyAttackerEligible).length;
    if (eligibleAttackerCount === 0) {
      if ((player.knightsCannotAttackTurns || 0) > 0 || (cpu.knightsCannotAttackTurns || 0) > 0) {
        notify('🗡️ La Espada en la Piedra: Los Aliados raza Caballero no pueden ser declarados atacantes.');
      } else {
        notify('Requisito DAR 4.2.1: No tienes Aliados legalmente habilitados para declarar ataque.');
      }
      return;
    }
    soundFx.playCardFlick();
    setPhase('DECLARACION_ATAQUE');
    setSelectedAttackerIds([]);
    addLog('⚔️ Paso de Declaración de Ataque (DAR 5.3.1): Selecciona los Aliados que atacarán y pulsa "Confirmar Ataque".');
  };

  const toggleSelectAttacker = (instanceId: string) => {
    const ally = player.lineaDefensa.find((a) => a.instanceId === instanceId);
    if (!ally) return;

    if (isAllyAttackLockedByBanshee(ally, cpu)) {
      notify(`👻 Banshee: "${ally.card.name}" no puede ser declarado atacante mientras Banshee esté en juego.`);
      return;
    }

    if (isKnightBlockedByEspadaEnLaPiedra(ally.card, player, cpu)) {
      notify(`🗡️ La Espada en la Piedra: "${ally.card.name}" (Caballero) no puede ser declarado atacante mientras el efecto esté activo.`);
      return;
    }

    const hasEspadaLarga = (ally.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
    const attackOverridden = Boolean(ally.canAttackOverride || hasEspadaLarga);

    if (allyCannotAttack(ally.card, player, cpu, ally) && !attackOverridden) {
      if (isLordFergusCard(ally.card)) {
        notify('Restricción: "Lord Fergus Macloud" necesita botar 3 cartas de tu Mazo Castillo al Cementerio para poder atacar este turno.');
      } else {
        notify(`Restricción: "${ally.card.name}" sólo puede defender o no puede ser declarado atacante.`);
      }
      return;
    }
    if (!ally.canAttack && !attackOverridden) {
      notify(`Requisito DAR 4.2.1: "${ally.card.name}" no puede atacar este turno.`);
      return;
    }

    const isSelectedNow = selectedAttackerIds.includes(instanceId);
    if (
      !isSelectedNow &&
      isLordFergusCard(ally.card) &&
      !ally.abilityNegatedThisTurn &&
      !ally.fergusMillPaidThisTurn &&
      !attackOverridden
    ) {
      if (player.castillo.length < 3) {
        notify(`Lord Fergus Macloud requiere botar 3 cartas de tu Mazo Castillo al Cementerio para atacar este turno (tienes ${player.castillo.length}).`);
        return;
      }
      const warningEmpty =
        player.castillo.length === 3
          ? ' (⚠️ Al botar 3 cartas tu Mazo Castillo quedará en 0 cartas).'
          : '';
      setDecisionState({
        isOpen: true,
        pendingPlayerState: player,
        pendingCpuState: cpu,
        choiceInfo: {
          title: '⚔️ LORD FERGUS MACLOUD — BOTAR 3 CARTAS',
          cardName: ally.card.name,
          description: `Para poder declarar atacante a "${ally.card.name}" este turno, debes botar las 3 cartas superiores de tu Mazo Castillo al Cementerio.${warningEmpty}`,
          options: [
            {
              id: `fergus_mill_confirm::${ally.instanceId}`,
              label: '🏰 Botar 3 cartas del Mazo Castillo',
              description: 'Envía las 3 cartas superiores de tu Mazo Castillo al Cementerio y habilita a Lord Fergus Macloud como atacante este turno.',
              icon: '⚔️',
            },
            {
              id: 'fergus_mill_cancel',
              label: '✖️ Cancelar',
              description: 'No botar cartas y mantener a Lord Fergus Macloud en Línea de Defensa.',
              icon: '🛡️',
            },
          ],
          invokingCard: ally.card,
        },
      });
      return;
    }

    soundFx.playCardFlick();
    setSelectedAttackerIds((prev) =>
      prev.includes(instanceId) ? prev.filter((id) => id !== instanceId) : [...prev, instanceId]
    );
  };

  // Confirm Attack Declaration: Move attackers to Linea de Ataque (DAR 5.3.1)
  const handleConfirmAttackDeclaration = () => {
    if (selectedAttackerIds.length === 0) {
      notify('Selecciona al menos 1 Aliado para declarar ataque.');
      return;
    }

    const curPlayer = playerRef.current || player;
    const curCpu = cpuRef.current || cpu;
    const missingMandatory = curPlayer.lineaDefensa.filter(
      (a) => isMandatoryAttacker(a, curPlayer, curCpu) && !selectedAttackerIds.includes(a.instanceId)
    );
    if (missingMandatory.length > 0) {
      notify(
        `⚔️ Ataque Obligatorio: ${missingMandatory.map((a) => `"${a.card.name}"`).join(', ')} porta un Arma y debe ser declarado atacante este turno obligatoriamente.`
      );
      return;
    }
    const unpaidFerguses = curPlayer.lineaDefensa.filter((a) => {
      if (!selectedAttackerIds.includes(a.instanceId)) return false;
      const hasEspadaLarga = (a.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
      const overridden = Boolean(a.canAttackOverride || hasEspadaLarga);
      return isLordFergusCard(a.card) && !a.abilityNegatedThisTurn && !a.fergusMillPaidThisTurn && !overridden;
    });

    if (unpaidFerguses.length > 0) {
      const neededMill = unpaidFerguses.length * 3;
      if (curPlayer.castillo.length < neededMill) {
        notify(`Lord Fergus Macloud requiere botar ${neededMill} carta(s) de tu Mazo Castillo para poder atacar (tienes ${curPlayer.castillo.length}).`);
        return;
      }
      setDecisionState({
        isOpen: true,
        pendingPlayerState: curPlayer,
        pendingCpuState: curCpu,
        choiceInfo: {
          title: '⚔️ LORD FERGUS MACLOUD — BOTAR 3 CARTAS',
          cardName: 'LORD FERGUS MACLOUD',
          description: `Para atacar con Lord Fergus Macloud este turno, debes botar las ${neededMill} cartas superiores de tu Mazo Castillo al Cementerio.`,
          options: [
            {
              id: 'fergus_batch_mill_confirm',
              label: `🏰 Botar ${neededMill} cartas y atacar`,
              description: `Envía ${neededMill} carta(s) del tope de tu Mazo Castillo al Cementerio y ejecuta el ataque.`,
              icon: '⚔️',
            },
            {
              id: 'fergus_mill_cancel',
              label: '✖️ Cancelar',
              description: 'No botar cartas y cancelar la declaración de ataque.',
              icon: '🛡️',
            },
          ],
          invokingCard: unpaidFerguses[0].card,
        },
        onComplete: (pLatest, cLatest, chosenId) => {
          if (chosenId !== 'fergus_batch_mill_confirm') return;
          if (pLatest.castillo.length < neededMill) {
            notify(`No tienes ${neededMill} cartas en tu Mazo Castillo para botar.`);
            return;
          }
          const unpaidSet = new Set(unpaidFerguses.map((u) => u.instanceId));
          const milled = pLatest.castillo.slice(0, neededMill);
          const updatedP = recalculateContinuousAuras(
            {
              ...pLatest,
              castillo: pLatest.castillo.slice(neededMill),
              cementerio: [...pLatest.cementerio, ...milled],
              lineaDefensa: pLatest.lineaDefensa.map((a) =>
                unpaidSet.has(a.instanceId) ? { ...a, fergusMillPaidThisTurn: true } : a
              ),
            },
            cLatest
          );
          setPlayer(updatedP);
          playerRef.current = updatedP;
          addLog(
            `🏰 Lord Fergus Macloud: Botas ${neededMill} cartas de tu Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) al Cementerio para poder atacar este turno.`
          );
          executeAttackDeclarationWithState(updatedP);
        },
      });
      return;
    }

    executeAttackDeclarationWithState(curPlayer);
  };

  const executeAttackDeclarationWithState = (attackPlayerState: PlayerState) => {
    soundFx.playSummon();

    let declaredAttackers: AllyInPlay[] = [];
    let remainingDefense: AllyInPlay[] = [];

    const normStr = (s: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    attackPlayerState.lineaDefensa.forEach((ally) => {
      if (selectedAttackerIds.includes(ally.instanceId)) {
        const normName = normStr(ally.card.name);
        const normAbility = normStr(ally.card.ability || '');
        const willSuicide =
          normName.includes('dragon montaa') ||
          normName.includes('dragon montana') ||
          normName.includes('dregon') ||
          normName.includes('ravido') ||
          /si\s+.*ataca.*(?:debe\s+ser|es)\s+destruido.*final\s+del\s+turno/i.test(normAbility) ||
          /declarado\s+atacante.*destruir.*final\s+del\s+turno/i.test(normAbility) ||
          /destruir.*(?:al\s+)?final\s+del\s+turno/i.test(normAbility);

        if (willSuicide) {
          abilityLogger.logAttackDeclarationTrigger(
            'Autodestrucción al Fin del Turno',
            ally.card.name,
            'Marcado para autodestrucción al final del turno por haber sido declarado atacante.'
          );
        }

        if (normName.includes('dragon demonio') || normAbility.includes('destierralo')) {
          abilityLogger.logAttackDeclarationTrigger(
            'Destierro al Fin del Turno',
            ally.card.name,
            'Marcado para destierro a la Zona de Destierro al final del turno ("Al final de este turno, destiérralo").'
          );
        }

        declaredAttackers.push({
          ...ally,
          exhausted: true,
          hasAttackedThisTurn: true,
          destroyAtTurnEndIfAttacked: willSuicide,
        });
      } else {
        remainingDefense.push(ally);
      }
    });

    // Check attack declaration triggers:
    // 1) Dragón de Eter: "Cuando Dragón de Eter es declarado atacante, todos los Aliados oponentes ganan - 1 a la fuerza hasta el final del turno"
    const eterAttacker = declaredAttackers.find((a) => normStr(a.card.name).includes('dragon de eter'));
    if (eterAttacker) {
      abilityLogger.logAttackDeclarationTrigger(
        'Dragón de Eter',
        eterAttacker.card.name,
        'Todos los Aliados rivales reciben -1 a la Fuerza hasta el final del turno.'
      );
      setCpu((prev) =>
        recalculateContinuousAuras(
          {
            ...prev,
            lineaDefensa: prev.lineaDefensa.map((b) => {
              const prevF = b.currentStrength;
              const newF = Math.max(0, b.currentStrength - 1);
              abilityLogger.logStrengthModification({
                sourceCardName: 'Dragón de Eter',
                sourceType: 'Declaración_Ataque',
                targetAlly: b,
                targetOwner: 'cpu',
                changeType: 'debuff',
                amount: 1,
                isPermanent: false,
                previousStrength: prevF,
                newStrength: newF,
                reason: 'Disparado por Dragón de Eter al ser declarado atacante.',
              });
              return {
                ...b,
                turnStrengthBonus: (b.turnStrengthBonus || 0) - 1,
                currentStrength: newF,
              };
            }),
            lineaAtaque: (prev.lineaAtaque || []).map((b) => {
              const prevF = b.currentStrength;
              const newF = Math.max(0, b.currentStrength - 1);
              abilityLogger.logStrengthModification({
                sourceCardName: 'Dragón de Eter',
                sourceType: 'Declaración_Ataque',
                targetAlly: b,
                targetOwner: 'cpu',
                changeType: 'debuff',
                amount: 1,
                isPermanent: false,
                previousStrength: prevF,
                newStrength: newF,
                reason: 'Disparado por Dragón de Eter al ser declarado atacante.',
              });
              return {
                ...b,
                turnStrengthBonus: (b.turnStrengthBonus || 0) - 1,
                currentStrength: newF,
              };
            }),
          },
          player
        )
      );
      addLog('✨ "Dragón de Eter" es declarado atacante: ¡Todos los Aliados rivales ganan -1 a la Fuerza hasta el final del turno!');
    }

    // 2) Sir Thomas: "Cuando Sir Thomas es declarado atacante, gana + 2 a la fuerza hasta el final del turno"
    declaredAttackers = declaredAttackers.map((a) => {
      if (normStr(a.card.name).includes('sir thomas')) {
        const prevF = a.currentStrength;
        const newF = a.currentStrength + 2;
        abilityLogger.logAttackDeclarationTrigger(
          'Sir Thomas',
          a.card.name,
          'Gana +2 a la Fuerza hasta el final del turno.'
        );
        abilityLogger.logStrengthModification({
          sourceCardName: 'Sir Thomas',
          sourceType: 'Declaración_Ataque',
          targetAlly: a,
          targetOwner: 'player',
          changeType: 'buff',
          amount: 2,
          isPermanent: false,
          previousStrength: prevF,
          newStrength: newF,
          reason: 'Disparado por Sir Thomas al ser declarado atacante.',
        });
        addLog('✨ "Sir Thomas" es declarado atacante: ¡Gana +2 a la Fuerza hasta el final del turno!');
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + 2,
          currentStrength: newF,
        };
      }
      return a;
    });

    // 3) Ciervo Sagrado: "Cuando Ciervo Sagrado ataque, tus Aliados imbloqueables ganan + 1 a la fuerza hasta el final del turno"
    const ciervoAttacker = declaredAttackers.find((a) => normStr(a.card.name).includes('ciervo sagrado'));
    if (ciervoAttacker) {
      abilityLogger.logAttackDeclarationTrigger(
        'Ciervo Sagrado',
        ciervoAttacker.card.name,
        'Tus Aliados imbloqueables ganan +1 a la Fuerza hasta el final del turno.'
      );
      const applyCiervoBuff = (a: AllyInPlay): AllyInPlay => {
        if (!a.unblockable) return a;
        const prevF = a.currentStrength;
        const newF = a.currentStrength + 1;
        abilityLogger.logStrengthModification({
          sourceCardName: 'Ciervo Sagrado',
          sourceType: 'Declaración_Ataque',
          targetAlly: a,
          targetOwner: 'player',
          changeType: 'buff',
          amount: 1,
          isPermanent: false,
          previousStrength: prevF,
          newStrength: newF,
          reason: 'Disparado por ataque de Ciervo Sagrado para Aliados imbloqueables.',
        });
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + 1,
          currentStrength: newF,
        };
      };
      declaredAttackers = declaredAttackers.map(applyCiervoBuff);
      remainingDefense = remainingDefense.map(applyCiervoBuff);
      addLog('✨ "Ciervo Sagrado" ataca: ¡Tus Aliados imbloqueables ganan +1 a la Fuerza hasta el final del turno!');
    }

    // 4) Dragón de Luz: "Si Dragón de Luz no es declarado atacante, puedes tomar las 3 cartas superiores de tu cementerio y barajarlas con tu mazo castillo."
    let nextCastillo = attackPlayerState.castillo;
    let nextCementerio = attackPlayerState.cementerio;
    const dragonDeLuz = remainingDefense.find(
      (a) => normStr(a.card.name).includes('dragon de luz') && !a.dragonDeLuzTriggeredTurn
    );
    if (dragonDeLuz && nextCementerio.length > 0) {
      const eligibleCards = nextCementerio.filter(
        (c) => !isProtectedByElPoeta(c.name, attackPlayerState, cpuRef.current || cpu)
      );
      if (eligibleCards.length > 0) {
        const recycleCount = Math.min(3, eligibleCards.length);
        const recycledCards = eligibleCards.slice(-recycleCount);
        const recycledIds = new Set(recycledCards.map((c) => c.id));
        nextCementerio = nextCementerio.filter((c) => !recycledIds.has(c.id));
        nextCastillo = [...nextCastillo, ...recycledCards].sort(() => Math.random() - 0.5);
        remainingDefense = remainingDefense.map((a) =>
          a.instanceId === dragonDeLuz.instanceId ? { ...a, dragonDeLuzTriggeredTurn: 1 } : a
        );
        abilityLogger.logAttackDeclarationTrigger(
          'Dragón de Luz',
          dragonDeLuz.card.name,
          `Al no ser declarado atacante, baraja ${recycledCards.length} cartas del Cementerio al Mazo Castillo.`
        );
        addLog(
          `✨ "Dragón de Luz": Al no ser declarado atacante, tomaste las ${recycledCards.length} cartas superiores del Cementerio (${recycledCards
            .map((c) => `"${c.name}"`)
            .join(', ')}) y las barajaste en tu Mazo Castillo.`
        );
      }
    }

    // Check weapon gold cost to attack (e.g. Mandoble, Espada Larga: "para atacar debe pagar 2 de oro")
    let goldRequired = 0;
    declaredAttackers.forEach((a) => {
      if (a.mustPayGoldToAttack) goldRequired += a.mustPayGoldToAttack;
    });

    const lothSoloAttacker =
      declaredAttackers.length === 1 &&
      isLothCard(declaredAttackers[0].card) &&
      !declaredAttackers[0].abilityNegatedThisTurn;

    let postAttackOroCards = attackPlayerState.oroCards;
    if (goldRequired > 0) {
      const eligibleGold = getEligibleGoldCards(attackPlayerState.oroCards);
      if (eligibleGold.length < goldRequired) {
        notify(`Armas pesadas (Mandoble / Espada Larga) exigen pagar ${goldRequired} de Oro sin restricción para atacar (tienes ${eligibleGold.length} aplicable).`);
        return;
      }
      const { paid, remaining } = payGoldForCard(attackPlayerState.oroCards, goldRequired);
      postAttackOroCards = remaining;
      const nextAtkState: PlayerState = {
        ...attackPlayerState,
        castillo: nextCastillo,
        cementerio: nextCementerio,
        oroCards: remaining,
        oroPagado: [...attackPlayerState.oroPagado, ...paid],
        reservaOro: remaining.length,
        lineaDefensa: remainingDefense,
        lineaAtaque: declaredAttackers,
        talismansBlockedThisTurn: lothSoloAttacker ? true : attackPlayerState.talismansBlockedThisTurn,
      };
      playerRef.current = nextAtkState;
      setPlayer(nextAtkState);
      addLog(`🪙 Pagaste ${goldRequired} de Oro para declarar ataque con tus armas (Mandoble/Espada Larga).`);
    } else {
      const nextAtkState: PlayerState = {
        ...attackPlayerState,
        castillo: nextCastillo,
        cementerio: nextCementerio,
        lineaDefensa: remainingDefense,
        lineaAtaque: declaredAttackers,
        talismansBlockedThisTurn: lothSoloAttacker ? true : attackPlayerState.talismansBlockedThisTurn,
      };
      playerRef.current = nextAtkState;
      setPlayer(nextAtkState);
    }
    if (lothSoloAttacker) {
      addLog('⚔️ Loth es tu único Aliado declarado atacante: ¡Nadie puede jugar Talismanes hasta el final del turno!');
    }

    // 5) Ettin: "En respuesta a que Ettin sea declarado atacante, puedes buscar un Aliado de fuerza 2 en tu mazo castillo y ponerlo en la línea de defensa sin pagar su coste."
    const ettinAttacker = declaredAttackers.find((a) => normStr(a.card.name).includes('ettin'));
    const hasEttinSearch = Boolean(
      ettinAttacker && nextCastillo.some((c) => c.type === 'Aliado' && c.strength === 2)
    );
    if (ettinAttacker) {
      const eligibleStrength2 = nextCastillo.filter((c) => c.type === 'Aliado' && c.strength === 2);
      if (eligibleStrength2.length > 0) {
        setCardPickerState({
          isOpen: true,
          title: 'HABILIDAD DE ETTIN (ATACANTE)',
          subtitle: 'Ettin fue declarado atacante: Elige 1 Aliado de fuerza 2 en tu Mazo Castillo para ponerlo en tu Línea de Defensa sin pagar su coste:',
          filterLabel: 'Aliado Fuerza 2',
          cards: eligibleStrength2,
          maxSelect: 1,
          tutorInfo: {
            sourceZone: 'castillo',
            filterType: 'Aliado',
            filterStrength: 2,
            destination: 'lineaDefensa',
            maxCount: 1,
            reason: 'Ettin: Busca un Aliado de fuerza 2 y ponlo en tu Línea de Defensa gratis',
            cardName: 'Ettin',
          },
        });
        addLog('⚔️ ¡Ettin declarado atacante! Puedes buscar un Aliado de fuerza 2 en tu Mazo Castillo para tu Línea de Defensa sin pagar su coste.');
      } else {
        addLog('⚔️ Ettin declarado atacante: No tienes Aliados de fuerza 2 en tu Mazo Castillo.');
      }
    }

    addLog(`⚔️ Declaraste ataque con ${declaredAttackers.length} Aliado(s): ${declaredAttackers.map((a) => `"${a.card.name}" (${a.currentStrength} F)`).join(', ')}.`);

    // Proceed to Step 5.3.2: Declaracion de Bloqueo by Defender (CPU), offering POST_DECLARAR_ATAQUE if player holds an attack-response talisman
    const rivalHasAllies = ((cpuRef.current || cpu).lineaDefensa || []).length > 0;
    const hasPlayerAttackResponse =
      rivalHasAllies &&
      !hasEttinSearch &&
      getAvailableResponseActions(
        'POST_DECLARAR_ATAQUE',
        {
          ...attackPlayerState,
          castillo: nextCastillo,
          cementerio: nextCementerio,
          oroCards: postAttackOroCards,
          reservaOro: postAttackOroCards.length,
          lineaDefensa: remainingDefense,
          lineaAtaque: declaredAttackers,
        },
        cpuRef.current || cpu,
        declaredAttackers[0]?.card,
        'DECLARACION_BLOQUEO',
        abilitiesUsedThisTurn
      ).some(
        (a) =>
          a.canAfford &&
          (isCuatroFuertesVientosCard(a.card) ||
            a.id.startsWith('totem-runas-') ||
            a.card.name.toUpperCase().includes('CONGELAR') ||
            a.card.name.toUpperCase().includes('LEPRECHAUN'))
      );

    const resolveDragonDeBronceForcedBlocks = (
      attackers: AllyInPlay[],
      onDone: (forcedAssignments: Record<string, string>) => void
    ) => {
      const bronzeAttackers = attackers.filter(
        (a) => isDragonDeBronceCard(a.card) && !a.abilityNegatedThisTurn
      );
      if (bronzeAttackers.length === 0) {
        onDone({});
        return;
      }

      const forcedAssignments: Record<string, string> = {};
      const usedCounts: Record<string, number> = {};

      const step = (idx: number) => {
        if (idx >= bronzeAttackers.length) {
          onDone(forcedAssignments);
          return;
        }
        const atk = bronzeAttackers[idx];
        const latestCpu = cpuRef.current || cpu;
        const latestPlayer = playerRef.current || player;
        const eligible = getDragonDeBronceEligibleBlockers(atk, latestCpu, usedCounts);

        if (eligible.length === 0) {
          addLog(`🐉 Dragón de Bronce: El Rival no tiene Aliados disponibles para bloquear a "${atk.card.name}".`);
          step(idx + 1);
          return;
        }

        setDecisionState({
          isOpen: true,
          pendingPlayerState: latestPlayer,
          pendingCpuState: latestCpu,
          choiceInfo: {
            title: '🐉 DRAGÓN DE BRONCE — ELEGIR BLOQUEADOR OPONENTE',
            cardName: atk.card.name,
            description: `"${atk.card.name}" (${atk.currentStrength} F) fue declarado atacante. Elige qué Aliado oponente debe bloquearlo:`,
            options: eligible.map((b) => ({
              id: `dragon_bronce_pick::${atk.instanceId}::${b.instanceId}`,
              label: `${b.card.name} (${b.currentStrength} F · ${b.card.race || 'Sin Raza'})`,
              description: `En Línea de Defensa rival. Quedará obligado a bloquear a "${atk.card.name}".`,
              icon: '🛡️',
            })),
            invokingCard: atk.card,
          },
          onComplete: (_uP, _uC, chosenOpt) => {
            const blkId = chosenOpt?.split('::')[2];
            const chosenBlk = eligible.find((b) => b.instanceId === blkId) || eligible[0];
            if (chosenBlk) {
              forcedAssignments[atk.instanceId] = chosenBlk.instanceId;
              usedCounts[chosenBlk.instanceId] = (usedCounts[chosenBlk.instanceId] || 0) + 1;
              addLog(
                `🐉 Dragón de Bronce: Elegiste que "${chosenBlk.card.name}" (${chosenBlk.currentStrength} F) bloquee obligatoriamente a "${atk.card.name}".`
              );
            }
            step(idx + 1);
          },
        });
      };

      step(0);
    };

    const startBlockStep = () => {
      const latestAttackers = (playerRef.current || player).lineaAtaque || declaredAttackers;
      if (latestAttackers.length === 0) {
        addLog('⚔️ No quedan Aliados atacantes en juego. Avanzando a Fase Final.');
        executeFaseFinal('player', playerRef.current || player, cpuRef.current || cpu);
        return;
      }
      resolveDragonDeBronceForcedBlocks(latestAttackers, (forcedAssignments) => {
        executeCpuBlockDeclaration(latestAttackers, forcedAssignments);
      });
    };

    setPhase('DECLARACION_BLOQUEO');
    if (hasPlayerAttackResponse) {
      triggerResponseWindow(
        'POST_DECLARAR_ATAQUE',
        'Respuesta a tu Declaración de Ataque (DAR 5.3.1)',
        `Declaraste ataque con ${declaredAttackers.map((a) => `"${a.card.name}"`).join(', ')}. Puedes responder a tu ataque antes de que el Rival asigne bloqueos:`,
        declaredAttackers[0]?.card,
        () => {
          setTimeout(() => {
            startBlockStep();
          }, 500);
        },
        () => {
          setTimeout(() => {
            startBlockStep();
          }, 500);
        }
      );
    } else {
      setTimeout(() => {
        startBlockStep();
      }, 900);
    }
  };

  // CPU Block Declaration (DAR 5.3.2) scaled by difficulty (1..5)
  const executeCpuBlockDeclaration = (
    playerAttackers: AllyInPlay[],
    forcedBronzeAssignments: Record<string, string> = {}
  ) => {
    addLog('🛡️ Paso de Declaración de Bloqueo (DAR 5.3.2): El Rival decide defensores.');

    setCpu((curCpu) => {
      const assignments: Record<string, string> = {};
      const cpuBlockers = curCpu.lineaDefensa.filter((b) => !b.cannotDefend);
      const restrictedDefenders = curCpu.lineaDefensa.filter((b) => b.cannotDefend);
      if (restrictedDefenders.length > 0) {
        restrictedDefenders.forEach((b) => {
          addLog(`🚫 "${b.card.name}" del rival no puede defender ni bloquear este turno (afectado por Talismán/Efecto).`);
        });
      }

      const blockUseCounts: Record<string, number> = {};
      const canStillBlock = (b: AllyInPlay) => (blockUseCounts[b.instanceId] || 0) < getAllyBlockLimit(b);
      const recordBlockUse = (b: AllyInPlay) => {
        const nextCount = (blockUseCounts[b.instanceId] || 0) + 1;
        blockUseCounts[b.instanceId] = nextCount;
        return nextCount;
      };

      // Pre-apply forced Dragón de Bronce blocker assignments chosen by attacking player
      Object.entries(forcedBronzeAssignments).forEach(([atkId, blkId]) => {
        const atk = playerAttackers.find((a) => a.instanceId === atkId);
        const blk = cpuBlockers.find((b) => b.instanceId === blkId);
        if (atk && blk && canStillBlock(blk)) {
          assignments[atkId] = blkId;
          recordBlockUse(blk);
        }
      });

      if (effectiveDifficulty <= 1) {
        playerAttackers.forEach((atk) => {
          if (assignments[atk.instanceId]) return;
          if (atk.unblockable) {
            const antiUnblockable = cpuBlockers.find(
              (b) => b.canBlockUnblockableThisTurn && canStillBlock(b)
            );
            if (antiUnblockable) {
              const nth = recordBlockUse(antiUnblockable);
              assignments[atk.instanceId] = antiUnblockable.instanceId;
              addLog(`👻 Rival (Ser Incorpóreo) asigna a "${antiUnblockable.card.name}" (${antiUnblockable.currentStrength} F${nth > 1 ? ' · Bloqueo múltiple' : ''}) para bloquear a tu Imbloqueable "${atk.card.name}".`);
            } else {
              addLog(`💨 Tu "${atk.card.name}" es Imbloqueable (Arma/Habilidad) -> No puede ser bloqueado y golpeará directo al Castillo.`);
            }
            return;
          }
          const blocker = cpuBlockers.find((b) => canStillBlock(b));
          if (blocker) {
            const nth = recordBlockUse(blocker);
            assignments[atk.instanceId] = blocker.instanceId;
            addLog(`🛡️ Rival asigna a "${blocker.card.name}" (${blocker.currentStrength} F${nth > 1 ? ' · 2° Bloqueo' : ''}) para bloquear a tu "${atk.card.name}".`);
          } else {
            addLog(`⚡ Tu "${atk.card.name}" (${atk.currentStrength} F) no tiene bloqueador asignado -> Golpeará directo al Mazo Castillo.`);
          }
        });
      } else {
        // Difficulty 2+: prioritize strongest attackers and match winning/trading blockers smartly (respecting multi-block)
        const sortedBlockers = [...cpuBlockers].sort((a, b) => a.currentStrength - b.currentStrength);
        const sortedAttackers = [...playerAttackers].sort((a, b) => b.currentStrength - a.currentStrength);
        const incomingTotal = sortedAttackers.reduce((acc, a) => acc + a.currentStrength, 0);
        const underPressure = incomingTotal >= Math.max(4, Math.floor(curCpu.castillo.length * 0.28));

        for (const atk of sortedAttackers) {
          if (assignments[atk.instanceId]) continue;
          const available = sortedBlockers.filter(canStillBlock);
          if (atk.unblockable) {
            const anti = available.find((b) => b.canBlockUnblockableThisTurn);
            if (anti) {
              const nth = recordBlockUse(anti);
              assignments[atk.instanceId] = anti.instanceId;
              addLog(`👻 Rival (Ser Incorpóreo) asigna a "${anti.card.name}" (${anti.currentStrength} F${nth > 1 ? ' · 2° Bloqueo' : ''}) para bloquear a tu Imbloqueable "${atk.card.name}".`);
            } else {
              addLog(`💨 Tu "${atk.card.name}" es Imbloqueable (Arma/Habilidad) -> No puede ser bloqueado y golpeará directo al Castillo.`);
            }
            continue;
          }
          if (available.length === 0) {
            addLog(`⚡ Tu "${atk.card.name}" (${atk.currentStrength} F) no tiene bloqueador asignado -> Golpeará directo al Mazo Castillo.`);
            continue;
          }
          // Weakest blocker that wins strictly, else ties, else chump-block only under high threat
          let chosenBlocker = available.find((b) => b.currentStrength > atk.currentStrength);
          if (!chosenBlocker) {
            chosenBlocker = available.find((b) => b.currentStrength === atk.currentStrength);
          }
          if (!chosenBlocker && (underPressure || (effectiveDifficulty >= 4 && atk.currentStrength >= 4))) {
            chosenBlocker = available[0];
          }

          if (chosenBlocker) {
            const nth = recordBlockUse(chosenBlocker);
            assignments[atk.instanceId] = chosenBlocker.instanceId;
            addLog(`🛡️ Rival asigna a "${chosenBlocker.card.name}" (${chosenBlocker.currentStrength} F${nth > 1 ? ' · Bloqueo múltiple' : ''}) para bloquear a tu "${atk.card.name}".`);
          } else {
            addLog(`⚡ Tu "${atk.card.name}" (${atk.currentStrength} F) no tiene bloqueador asignado -> Golpeará directo al Mazo Castillo.`);
          }
        }
      }

      setBlockAssignments(assignments);
      return curCpu;
    });

    // Move to 5.3.3 Guerra de Talismanes (Defender priority)
    setTimeout(() => {
      const resetP = { ...(playerRef.current || player), talismansPlayedInWarThisTurn: 0 };
      const resetC = { ...(cpuRef.current || cpu), talismansPlayedInWarThisTurn: 0 };
      playerRef.current = resetP;
      cpuRef.current = resetC;
      setPlayer(resetP);
      setCpu(resetC);

      setPhase('GUERRA_TALISMANES');
      setTalismansPriority('defender');
      setTalismansConsecutivePasses(0);
      addLog('📜 Paso de Guerra de Talismanes (DAR 5.3.3): Prioridad inicial para el Defensor (Rival).');

      consultTalismanWarBanishes(() => {
        setTimeout(() => {
          if (areTalismansBlockedThisTurn(playerRef.current, cpuRef.current)) {
            addLog('🚫 Sir Gawein o Loth bloqueó los Talismanes por el resto del turno. Puedes continuar el combate.');
          } else {
            addLog('🤖 Rival cede la prioridad en Guerra de Talismanes. Tu turno de jugar Talismanes o pasar.');
          }
          setTalismansPriority('attacker');
        }, 700);
      });
    }, 1200);
  };

  // Consult Sir Gawein & Cornelius de York in EVERY Guerra de Talismanes if in play
  const consultTalismanWarBanishes = (onDone: () => void) => {
    const checkCorneliusStep = () => {
      const latestP = playerRef.current || player;
      const latestC = cpuRef.current || cpu;
      const cornelius = [...latestP.lineaDefensa, ...(latestP.lineaAtaque || [])].find(
        (a) => !a.abilityNegatedThisTurn && isCorneliusCard(a.card)
      );
      if (!cornelius) {
        onDone();
        return;
      }

      const eligibleTargets = getCorneliusEligibleTargets(cornelius, latestC);
      setDecisionState({
        isOpen: true,
        activationInstanceId: cornelius.instanceId,
        pendingPlayerState: latestP,
        pendingCpuState: latestC,
        choiceInfo: {
          title: 'GUERRA DE TALISMANES — CORNELIUS DE YORK',
          cardName: cornelius.card.name,
          description:
            eligibleTargets.length > 0
              ? `Cornelius de York (${cornelius.currentStrength} F) está en juego. ¿Deseas desterrarlo para destruir un Aliado enemigo a elección con fuerza ≤ ${cornelius.currentStrength}?`
              : `Cornelius de York (${cornelius.currentStrength} F) está en juego. ¿Deseas desterrarlo? (Actualmente no hay Aliados enemigos con fuerza ≤ ${cornelius.currentStrength}).`,
          options: [
            {
              id: 'cornelius_banish_confirm',
              label: `Desterrar a ${cornelius.card.name}`,
              description:
                eligibleTargets.length > 0
                  ? `Elige y destruye 1 Aliado enemigo de fuerza ≤ ${cornelius.currentStrength} (${eligibleTargets.length} elegible(s)).`
                  : 'Se destierra a Cornelius sin objetivo enemigo elegible.',
              icon: '🛡️',
            },
            {
              id: 'cornelius_banish_decline',
              label: 'No desterrar (Mantener en juego)',
              description: 'Cornelius de York permanece en juego.',
              icon: '⚔️',
            },
          ],
          invokingCard: cornelius.card,
        },
        onComplete: (_uP, _uC, chosenOpt) => {
          if (chosenOpt === 'cornelius_banish_confirm' && eligibleTargets.length > 0) {
            const curP2 = playerRef.current || latestP;
            const curC2 = cpuRef.current || latestC;
            const targetsNow = getCorneliusEligibleTargets(cornelius, curC2);
            if (targetsNow.length === 0) {
              const res = resolveCorneliusBanishAndDestroy(cornelius.instanceId, null, curP2, curC2);
              setPlayer(res.updatedPlayer);
              playerRef.current = res.updatedPlayer;
              setCpu(res.updatedRival);
              cpuRef.current = res.updatedRival;
              res.logMessages.forEach((m) => addLog(m));
              onDone();
              return;
            }
            setDecisionState({
              isOpen: true,
              activationInstanceId: cornelius.instanceId,
              pendingPlayerState: curP2,
              pendingCpuState: curC2,
              choiceInfo: {
                title: 'CORNELIUS DE YORK — ELEGIR ALIADO ENEMIGO',
                cardName: cornelius.card.name,
                description: `Elige qué Aliado enemigo con fuerza ≤ ${cornelius.currentStrength} deseas destruir:`,
                options: targetsNow.map(({ ally, zone }) => ({
                  id: `cornelius_kill_${ally.instanceId}`,
                  label: `${ally.card.name} (${ally.currentStrength} F · ${ally.card.race || 'Sin Raza'})`,
                  description: `En ${zone === 'defensa' ? 'Línea de Defensa' : 'Línea de Ataque'} rival. Será destruido.`,
                  icon: '💀',
                })),
                invokingCard: cornelius.card,
              },
              onComplete: () => {
                onDone();
              },
            });
          } else {
            onDone();
          }
        },
      });
    };

    const curP = playerRef.current || player;
    const curC = cpuRef.current || cpu;
    const gawein = [...curP.lineaDefensa, ...(curP.lineaAtaque || [])].find(
      (a) => !a.abilityNegatedThisTurn && isSirGaweinCard(a.card)
    );

    if (gawein && !areTalismansBlockedThisTurn(curP, curC)) {
      setDecisionState({
        isOpen: true,
        activationInstanceId: gawein.instanceId,
        pendingPlayerState: curP,
        pendingCpuState: curC,
        choiceInfo: {
          title: 'GUERRA DE TALISMANES — SIR GAWEIN',
          cardName: gawein.card.name,
          description: `Sir Gawein está en juego durante esta Guerra de Talismanes. ¿Deseas desterrar a "${gawein.card.name}" a la Zona de Destierro para que no se puedan jugar más Talismanes durante este turno?`,
          options: [
            {
              id: 'gawein_banish_confirm',
              label: `Desterrar a ${gawein.card.name}`,
              description: 'Envía a Sir Gawein al Destierro e impide jugar más Talismanes durante este turno.',
              icon: '⚔️',
            },
            {
              id: 'gawein_banish_decline',
              label: 'No desterrar (Mantener en juego)',
              description: 'Sir Gawein permanece en juego.',
              icon: '🛡️',
            },
          ],
          invokingCard: gawein.card,
        },
        onComplete: () => {
          checkCorneliusStep();
        },
      });
      return;
    }

    checkCorneliusStep();
  };

  // Pass Priority in Guerra de Talismanes (DAR 5.3.3 / 6.7)
  const handlePassPriority = () => {
    soundFx.playCardFlick();
    const newPasses = talismansConsecutivePasses + 1;
    setTalismansConsecutivePasses(newPasses);

    // Turno de Ataque del Rival (CPU)
    const isCpuCombat = activePlayerRef.current === 'cpu' || pendingCpuCombatResolution !== null;
    if (isCpuCombat) {
      addLog('Cedes prioridad en Guerra de Talismanes al Rival atacante.');
      setTalismansPriority('attacker');
      setTimeout(() => {
        addLog('🤖 Rival atacante cede prioridad en Guerra de Talismanes.');
        addLog('⚖️ Ambos jugadores cedieron prioridad. Concluye Guerra de Talismanes (DAR 5.3.3).');
        setPhase('ASIGNACION_DANO');
        setPendingCpuCombatResolution((resolveFn) => {
          if (resolveFn) {
            setTimeout(() => resolveFn(), 600);
          }
          return null;
        });
      }, 900);
      return;
    }

    // Turno de Ataque del Jugador
    if (newPasses >= 2) {
      addLog('⚖️ Ambos jugadores cedieron prioridad consecutivamente. Concluye Guerra de Talismanes.');
      setPhase('ASIGNACION_DANO');
      setTimeout(() => {
        executeAsignacionDano();
      }, 1000);
    } else {
      addLog('Cedes prioridad al rival.');
      setTalismansPriority('defender');
      setTimeout(() => {
        addLog('🤖 Rival también cede prioridad.');
        setPhase('ASIGNACION_DANO');
        setTimeout(() => {
          executeAsignacionDano();
        }, 1000);
      }, 900);
    }
  };

  // Combat Resolution & Damage Assignment (DAR 5.3.4)
  const executeAsignacionDano = () => {
    addLog('💥 Paso de Asignación de Daño (DAR 5.3.4): Comparando fuerzas de combate.');
    soundFx.playDamage();

    let totalDamageToCpuCastle = 0;
    const destroyedPlayerAttackers: AllyInPlay[] = [];
    const survivingPlayerAttackers: AllyInPlay[] = [];
    const destroyedCpuBlockers: AllyInPlay[] = [];
    const destroyedCpuBlockerIds = new Set<string>();
    const attackersDealingCastleDamage: { atk: AllyInPlay; damage: number }[] = [];
    const wyvernCombatBanishes: Array<{
      destroyerAlly: AllyInPlay;
      destroyerOwner: 'player' | 'cpu';
    }> = [];
    // Snapshot CPU defense so a multi-blocker (e.g. Sir Badallor armed blocking 2) still clashes against attacker #2 even if attacker #1 kills him
    const cpuDefenseSnapshot = [...cpu.lineaDefensa];
    let updatedCpuHand = [...cpu.mano];
    let updatedCpuCemetery = [...cpu.cementerio];

    player.lineaAtaque.forEach((atk) => {
      const blockerId = blockAssignments[atk.instanceId];
      const blocker = cpuDefenseSnapshot.find((b) => b.instanceId === blockerId);

      if (!blocker) {
        // Case A: Unblocked (DAR 5.3.4: All force to Castle Deck)
        totalDamageToCpuCastle += atk.currentStrength;
        survivingPlayerAttackers.push(atk);
        attackersDealingCastleDamage.push({ atk, damage: atk.currentStrength });
        addLog(`⚔️ "${atk.card.name}" causa ${atk.currentStrength} de daño directo al Mazo Castillo rival.`);
      } else {
        // Case B: Blocked. Compare Forces
        blocker.hasBlockedThisTurn = true;
        const atkIsIndestructible = atk.indestructibleInCombat;
        const blockerIsIndestructible =
          blocker.indestructibleInCombat ||
          (blocker.attachedWeapons || []).some((w) =>
            (w.ability || '').toLowerCase().includes('escudo sidhe') ||
            (w.name || '').toUpperCase().includes('ESCUDO SIDHE') ||
            (w.ability || '').toLowerCase().includes('no puede ser destruido')
          ) ||
          (blocker.card.ability || '').toLowerCase().includes('no puede ser destruido');

        // Catapulta trait: if blocked, opponent discards
        if (atk.onBlockedDiscard && updatedCpuHand.length > 0) {
          const disc = updatedCpuHand[0];
          updatedCpuHand = updatedCpuHand.slice(1);
          updatedCpuCemetery.push(disc);
          addLog(`🏹 Catapulta: Al ser bloqueado "${atk.card.name}", el rival descarta "${disc.name}".`);
        }

        if (atk.currentStrength > blocker.currentStrength) {
          const excessDamage = atk.currentStrength - blocker.currentStrength;
          totalDamageToCpuCastle += excessDamage;
          attackersDealingCastleDamage.push({ atk, damage: excessDamage });
          if (!blockerIsIndestructible) {
            if (!destroyedCpuBlockerIds.has(blocker.instanceId)) {
              destroyedCpuBlockerIds.add(blocker.instanceId);
              destroyedCpuBlockers.push(blocker);
            }
            if (shouldBanishDestroyerOfAlly(blocker)) {
              wyvernCombatBanishes.push({
                destroyerAlly: atk,
                destroyerOwner: atk.forcedAttackOriginalOwner === 'cpu' ? 'cpu' : 'player',
              });
            }
            addLog(`⚔️ "${atk.card.name}" (${atk.currentStrength} F) destruye a "${blocker.card.name}" (${blocker.currentStrength} F) y causa ${excessDamage} de daño al Mazo Castillo rival.`);
          } else {
            addLog(`🛡️ "${blocker.card.name}" (${blocker.currentStrength} F) es Indestructible en combate y sobrevive, pero "${atk.card.name}" causa ${excessDamage} de daño al Mazo Castillo rival.`);
          }
          survivingPlayerAttackers.push(atk);
        } else if (atk.currentStrength === blocker.currentStrength) {
          if (!blockerIsIndestructible && !destroyedCpuBlockerIds.has(blocker.instanceId)) {
            destroyedCpuBlockerIds.add(blocker.instanceId);
            destroyedCpuBlockers.push(blocker);
            if (shouldBanishDestroyerOfAlly(blocker)) {
              wyvernCombatBanishes.push({
                destroyerAlly: atk,
                destroyerOwner: 'player',
              });
            }
          }
          if (!atkIsIndestructible) {
            destroyedPlayerAttackers.push(atk);
            if (shouldBanishDestroyerOfAlly(atk)) {
              const blkOwner: 'player' | 'cpu' = blocker.forcedBlockOriginalOwner === 'player' ? 'player' : 'cpu';
              wyvernCombatBanishes.push({
                destroyerAlly: blocker,
                destroyerOwner: blkOwner,
              });
            }
          } else {
            survivingPlayerAttackers.push(atk);
          }
          addLog(`⚖️ Choque mutuo: "${atk.card.name}" y "${blocker.card.name}" (${atk.currentStrength} F).`);
        } else {
          if (!atkIsIndestructible) {
            destroyedPlayerAttackers.push(atk);
            if (shouldBanishDestroyerOfAlly(atk)) {
              const blkOwner: 'player' | 'cpu' = blocker.forcedBlockOriginalOwner === 'player' ? 'player' : 'cpu';
              wyvernCombatBanishes.push({
                destroyerAlly: blocker,
                destroyerOwner: blkOwner,
              });
            }
            addLog(`🛡️ Bloqueador "${blocker.card.name}" (${blocker.currentStrength} F) vence y destruye a "${atk.card.name}" (${atk.currentStrength} F).`);
          } else {
            survivingPlayerAttackers.push(atk);
            addLog(`🛡️ "${atk.card.name}" es Indestructible en combate y sobrevive al choque.`);
          }
        }
      }
    });

    const updatedCpuDefense = cpuDefenseSnapshot.filter((b) => !destroyedCpuBlockerIds.has(b.instanceId));

    // Apply Mill Damage to CPU Castle (DAR 4.3.1)
    const cpuMilled = cpu.castillo.slice(0, totalDamageToCpuCastle);
    const cpuRemainingCastillo = cpu.castillo.slice(totalDamageToCpuCastle);

    // Move destroyed cards to owners' Cemeteries or Destierro (Guerreros del Dragón), including attached weapons (DAR 4.2.2)
    const playerCombatCem: CardData[] = [];
    const playerCombatBanish: CardData[] = [];
    const cpuCombatCem: CardData[] = [...updatedCpuCemetery, ...cpuMilled];
    const cpuCombatBanish: CardData[] = [];

    const routeWeaponToCem = (w: CardData, defaultOwner: 'player' | 'cpu') => {
      if (w.ownerId === 'player' || (!w.ownerId && defaultOwner === 'player')) {
        playerCombatCem.push(w);
      } else {
        cpuCombatCem.push(w);
      }
    };

    destroyedPlayerAttackers.forEach((a) => {
      const atkOwner: 'player' | 'cpu' = a.forcedAttackOriginalOwner === 'cpu' ? 'cpu' : 'player';
      const banishA = shouldBanishAllyOnDestroy(a);
      if (atkOwner === 'cpu') {
        if (banishA) {
          cpuCombatBanish.push(a.card);
          addLog(`🌀 "${a.card.name}" (Rival, forzada a atacar) es desterrada a la Zona de Destierro al ser destruida.`);
        } else {
          cpuCombatCem.push(a.card);
          addLog(`💀 "${a.card.name}" (Rival, forzada a atacar) es destruida y enviada al Cementerio rival.`);
        }
      } else if (banishA) {
        playerCombatBanish.push(a.card);
        addLog(`🌀 "${a.card.name}" es desterrada a la Zona de Destierro al ser destruida.`);
      } else {
        playerCombatCem.push(a.card);
      }
      (a.attachedWeapons || []).forEach((w) => routeWeaponToCem(w, atkOwner));
    });

    destroyedCpuBlockers.forEach((b) => {
      const bOwner: 'player' | 'cpu' = b.forcedBlockOriginalOwner === 'player' ? 'player' : 'cpu';
      const banishB = shouldBanishAllyOnDestroy(b);
      if (bOwner === 'player') {
        if (banishB) {
          playerCombatBanish.push(b.card);
          addLog(`🌀 "${b.card.name}" es desterrada a la Zona de Destierro al ser destruida.`);
        } else {
          playerCombatCem.push(b.card);
        }
      } else {
        if (banishB) {
          cpuCombatBanish.push(b.card);
          addLog(`🌀 "${b.card.name}" (Rival) es desterrada a la Zona de Destierro al ser destruida.`);
        } else {
          cpuCombatCem.push(b.card);
        }
      }
      (b.attachedWeapons || []).forEach((w) => routeWeaponToCem(w, bOwner));
    });

    let nextPlayer: PlayerState = {
      ...player,
      lineaAtaque: survivingPlayerAttackers,
      cementerio: [...player.cementerio, ...playerCombatCem],
      destierro: playerCombatBanish.length > 0 ? [...player.destierro, ...playerCombatBanish] : player.destierro,
    };

    let nextCpu: PlayerState = {
      ...cpu,
      mano: updatedCpuHand,
      castillo: cpuRemainingCastillo,
      cementerio: cpuCombatCem,
      destierro: cpuCombatBanish.length > 0 ? [...cpu.destierro, ...cpuCombatBanish] : cpu.destierro,
      lineaDefensa: updatedCpuDefense,
    };

    wyvernCombatBanishes.forEach((wb) => {
      const ownerIsPlayer = wb.destroyerOwner === 'player';
      const wyvRes = banishCardThatDestroyedWyvern({
        destroyerKind: 'ally',
        destroyerAlly: wb.destroyerAlly,
        destroyerOwnerState: ownerIsPlayer ? nextPlayer : nextCpu,
        otherState: ownerIsPlayer ? nextCpu : nextPlayer,
      });
      nextPlayer = ownerIsPlayer ? wyvRes.updatedOwner : wyvRes.updatedOther;
      nextCpu = ownerIsPlayer ? wyvRes.updatedOther : wyvRes.updatedOwner;
      wyvRes.logMessages.forEach((m) => addLog(m));
    });

    if (totalDamageToCpuCastle > 0) {
      addLog(`💔 El rival bota ${totalDamageToCpuCastle} cartas de su Mazo Castillo.`);
    }

    // Check leaving play triggers (Ellyllon, Boggart, Monta Dragones, Sir Baldwin + Santo Grial saves)
    let pendingCombatChoice: ChoiceRequest | undefined;
    let pendingCombatDiscard: DiscardRequest | undefined;
    let combatPendingReorder: TopCastilloReorderRequest | undefined;
    const combatSaveCandidates: DestroyedCardSaveCandidate[] = [];

    const playerCanSave = Boolean(canPlaySantoGrialResponse(nextPlayer, nextCpu));
    const cpuCanSave = Boolean(canPlaySantoGrialResponse(nextCpu, nextPlayer));

    if (destroyedPlayerAttackers.length > 0) {
      destroyedPlayerAttackers.forEach((a) => {
        const atkOwner: 'player' | 'cpu' = a.forcedAttackOriginalOwner === 'cpu' ? 'cpu' : 'player';
        const banishOnDestroy = shouldBanishAllyOnDestroy(a);
        const ownerCanSave = !banishOnDestroy && (atkOwner === 'player' ? playerCanSave : cpuCanSave);
        const ellyllonRes = checkLeavingPlayAllies([a], atkOwner, nextPlayer, nextCpu, {
          cause: banishOnDestroy ? 'banish' : 'destroy',
          suppressBaldwin: ownerCanSave,
        });
        nextPlayer = ellyllonRes.updatedPlayer;
        nextCpu = ellyllonRes.updatedCpu;
        ellyllonRes.logMessages.forEach((msg) => addLog(msg));
        if (ellyllonRes.pendingChoice) pendingCombatChoice = ellyllonRes.pendingChoice;
        if (ellyllonRes.pendingDiscard) pendingCombatDiscard = ellyllonRes.pendingDiscard;
        if (ellyllonRes.pendingTopCastilloReorder && !combatPendingReorder) {
          combatPendingReorder = ellyllonRes.pendingTopCastilloReorder;
        }
        if (!banishOnDestroy) {
          combatSaveCandidates.push({
            card: a.card,
            owner: atkOwner,
            kind: 'ally',
            ally: a,
            deferredBaldwinTrigger: ownerCanSave && isSirBaldwinCard(a.card),
          });
        }
      });
    }
    if (destroyedCpuBlockers.length > 0) {
      destroyedCpuBlockers.forEach((b) => {
        const bOwner: 'player' | 'cpu' = b.forcedBlockOriginalOwner === 'player' ? 'player' : 'cpu';
        const banishOnDestroy = shouldBanishAllyOnDestroy(b);
        const ownerCanSave = !banishOnDestroy && (bOwner === 'player' ? playerCanSave : cpuCanSave);
        const ellyllonRes = checkLeavingPlayAllies([b], bOwner, nextPlayer, nextCpu, {
          cause: banishOnDestroy ? 'banish' : 'destroy',
          suppressBaldwin: ownerCanSave,
        });
        nextPlayer = ellyllonRes.updatedPlayer;
        nextCpu = ellyllonRes.updatedCpu;
        ellyllonRes.logMessages.forEach((msg) => addLog(msg));
        if (ellyllonRes.pendingChoice) pendingCombatChoice = ellyllonRes.pendingChoice;
        if (ellyllonRes.pendingDiscard) pendingCombatDiscard = ellyllonRes.pendingDiscard;
        if (ellyllonRes.pendingTopCastilloReorder && !combatPendingReorder) {
          combatPendingReorder = ellyllonRes.pendingTopCastilloReorder;
        }
        if (!banishOnDestroy) {
          combatSaveCandidates.push({
            card: b.card,
            owner: bOwner,
            kind: 'ally',
            ally: b,
            deferredBaldwinTrigger: ownerCanSave && isSirBaldwinCard(b.card),
          });
        }
      });
    }

    // Execute post-combat damage conditional triggers (e.g. Dragón Espía, Sir Galahad)
    let pendingRevealedHand: { sourceName: string; cards: CardData[] } | null = null;
    attackersDealingCastleDamage.forEach(({ atk, damage }) => {
      const combatTrigRes = executeCombatDamageAbilities(atk, damage, nextPlayer, nextCpu, false);
      if (combatTrigRes.logMessages.length > 0) {
        combatTrigRes.logMessages.forEach((msg) => addLog(msg));
        nextPlayer = combatTrigRes.updatedAttackerOwner;
        nextCpu = combatTrigRes.updatedDefender;
      }
      if (combatTrigRes.revealedHandCards) {
        pendingRevealedHand = {
          sourceName: atk.card.name,
          cards: combatTrigRes.revealedHandCards,
        };
      }
    });

    const finalPlayer = recalculateContinuousAuras(nextPlayer, nextCpu);
    const finalCpu = recalculateContinuousAuras(nextCpu, nextPlayer);
    setPlayer(finalPlayer);
    playerRef.current = finalPlayer;
    setCpu(finalCpu);
    cpuRef.current = finalCpu;

    const proceedToFaseFinal = (p: PlayerState, c: PlayerState) => {
      setTimeout(() => {
        executeFaseFinal('player', p, c);
      }, 600);
    };

    const maybeShowRevealedHand = (p: PlayerState, c: PlayerState) => {
      if (pendingRevealedHand) {
        setRevealedOpponentHand({
          isOpen: true,
          sourceCardName: pendingRevealedHand.sourceName,
          cards: pendingRevealedHand.cards,
          onClose: () => {
            setRevealedOpponentHand(null);
            proceedToFaseFinal(p, c);
          },
        });
      } else {
        proceedToFaseFinal(p, c);
      }
    };

    const afterCombatDecisions = (p: PlayerState, c: PlayerState) => {
      if (pendingCombatChoice) {
        setDecisionState({
          isOpen: true,
          choiceInfo: pendingCombatChoice,
          pendingPlayerState: p,
          pendingCpuState: c,
          onComplete: (updatedP, updatedC) => {
            maybeShowRevealedHand(updatedP, updatedC);
          },
        });
      } else if (pendingCombatDiscard) {
        setDiscardPickerState({
          isOpen: true,
          title: 'DESCARTAR DE TU MANO',
          subtitle: pendingCombatDiscard.reason,
          filterLabel: 'Selecciona 1 carta para enviar al Cementerio',
          cards: p.mano,
          maxSelect: 1,
          discardInfo: pendingCombatDiscard,
          onComplete: (updatedP, updatedC) => {
            maybeShowRevealedHand(updatedP, updatedC);
          },
        });
      } else if (pendingRevealedHand) {
        maybeShowRevealedHand(p, c);
      } else {
        setTimeout(() => {
          executeFaseFinal('player', p, c);
        }, 1200);
      }
    };

    if (combatSaveCandidates.length > 0 || combatPendingReorder) {
      runDestroyedSavesAndTriggers(
        combatSaveCandidates,
        finalPlayer,
        finalCpu,
        combatPendingReorder,
        afterCombatDecisions
      );
    } else {
      afterCombatDecisions(finalPlayer, finalCpu);
    }
  };

  // Phase 4: Fase Final & End of Turn (DAR 5.4 & 5.5)
  const executeFaseFinal = (
    activeTurnPlayer: 'player' | 'cpu',
    overridePlayer?: PlayerState,
    overrideCpu?: PlayerState,
    options?: { skipCalderoCheck?: boolean; grantExtraTurn?: boolean }
  ) => {
    executeFaseFinalRef.current = executeFaseFinal;
    setCombatDamagePrevented(false);
    setPhase('FASE_FINAL');
    if (!options?.skipCalderoCheck) {
      addLog(`🏁 Fase Final (DAR 5.4): Limpiando efectos temporales y regresando unidades.`);
    }

    const effectivePlayer = overridePlayer || playerRef.current || player;
    const effectiveCpu = overrideCpu || cpuRef.current || cpu;

    // Caballo de Batalla: Al final del turno del jugador, si el Caballero portador no fue declarado atacante, permite ver y ordenar 4 cartas superiores del Castillo
    if (activeTurnPlayer === 'player' && effectivePlayer.castillo.length > 0) {
      const caballoAlly = effectivePlayer.lineaDefensa.find(
        (a) => hasCaballoDeBatallaTrait(a) && !a.hasAttackedThisTurn && !a.caballoBatallaUsedTurn
      );
      if (caballoAlly) {
        const count = Math.min(4, effectivePlayer.castillo.length);
        setTop4ReorderState({
          isOpen: true,
          allyName: caballoAlly.card.name,
          allyInstanceId: caballoAlly.instanceId,
          cards: effectivePlayer.castillo.slice(0, count),
          pendingPlayer: effectivePlayer,
          pendingCpu: effectiveCpu,
        });
        return;
      }
    }

    // Hijas del Caldero (#182): Si tienes 3 Hijas del Caldero en juego al finalizar tu turno, puedes desterrarlas para ganar un turno extra.
    if (!options?.skipCalderoCheck) {
      const turnOwnerState = activeTurnPlayer === 'player' ? effectivePlayer : effectiveCpu;
      if (canTriggerHijasDelCalderoExtraTurn(turnOwnerState)) {
        if (activeTurnPlayer === 'player') {
          setDecisionState({
            isOpen: true,
            choiceInfo: buildHijasDelCalderoTurnEndChoice(turnOwnerState),
            pendingPlayerState: effectivePlayer,
            pendingCpuState: effectiveCpu,
            onComplete: (pAfter, cAfter, chosenId) => {
              if (chosenId === 'hijas_caldero_extra_turn') {
                const res = banishThreeHijasDelCaldero(pAfter);
                if (res.logMessage) addLog(res.logMessage);
                soundFx.playSummon();
                setPlayer(res.updatedState);
                playerRef.current = res.updatedState;
                executeFaseFinal('player', res.updatedState, cAfter, {
                  skipCalderoCheck: true,
                  grantExtraTurn: true,
                });
              } else {
                addLog(`🏺 Hijas del Caldero: Conservas tus 3 Hijas del Caldero en juego y finalizas el turno.`);
                executeFaseFinal('player', pAfter, cAfter, {
                  skipCalderoCheck: true,
                  grantExtraTurn: false,
                });
              }
            },
          });
          return;
        } else if (effectiveCpu.castillo.length >= 2) {
          const res = banishThreeHijasDelCaldero(effectiveCpu);
          if (res.logMessage) {
            addLog(`🤖 ${res.logMessage}`);
          }
          soundFx.playSummon();
          setCpu(res.updatedState);
          cpuRef.current = res.updatedState;
          executeFaseFinal('cpu', effectivePlayer, res.updatedState, {
            skipCalderoCheck: true,
            grantExtraTurn: true,
          });
          return;
        }
      }
    }

    // Execute end-of-turn abilities (self-destruct on attack, Guardia Real, Dragón de Luz, Hacha de Batalla, Hobglobin, etc.)
    const turnEndRes = executeTurnEndAbilities(activeTurnPlayer, effectivePlayer, effectiveCpu);
    if (turnEndRes.logMessages.length > 0) {
      turnEndRes.logMessages.forEach((msg) => addLog(msg));
    }
    if (turnEndRes.pendingDiscard) {
      setDiscardPickerState({
        isOpen: true,
        title: 'DESCARTAR DE TU MANO',
        subtitle: turnEndRes.pendingDiscard.reason,
        filterLabel: 'Selecciona 1 carta para enviar al Cementerio',
        cards: (playerRef.current || player).mano,
        maxSelect: 1,
        discardInfo: turnEndRes.pendingDiscard,
      });
    }

    const clearTemporaryTurnEffects = (allies: AllyInPlay[]): AllyInPlay[] => {
      return allies.map((a) => ({
        ...a,
        turnStrengthBonus: 0,
        cannotDefend: false,
        canBlockUnblockableThisTurn: false,
        abilityNegatedThisTurn: false,
        turnUnblockable: false,
        hasAttackedThisTurn: false,
        hasBlockedThisTurn: false,
        destroyAtTurnEndIfAttacked: false,
        caballoBatallaUsedTurn: false,
        dragonDeLuzTriggeredTurn: undefined,
        fergusMillPaidThisTurn: false,
      }));
    };

    // Definitive banish guarantee for Dragón Demonio & end-of-turn banished allies
    const banishFinalSweep = (state: PlayerState, ownerName: string): PlayerState => {
      const sweepBanished: CardData[] = [];
      const sweepWeapons: CardData[] = [];
      const defClean = state.lineaDefensa.filter((a) => {
        if (isBanishAtTurnEndAlly(a)) {
          sweepBanished.push(a.card);
          if (a.attachedWeapons) sweepWeapons.push(...a.attachedWeapons);
          return false;
        }
        return true;
      });
      const atkClean = state.lineaAtaque.filter((a) => {
        if (isBanishAtTurnEndAlly(a)) {
          sweepBanished.push(a.card);
          if (a.attachedWeapons) sweepWeapons.push(...a.attachedWeapons);
          return false;
        }
        return true;
      });
      if (sweepBanished.length > 0) {
        sweepBanished.forEach((c) => {
          addLog(`🌀 "${c.name}" (${ownerName}) es desterrado a la Zona de Destierro al final del turno ("Al final de este turno, destiérralo").`);
        });
      }
      return {
        ...state,
        lineaDefensa: defClean,
        lineaAtaque: atkClean,
        destierro: [...state.destierro, ...sweepBanished],
        cementerio: sweepWeapons.length > 0 ? [...state.cementerio, ...sweepWeapons] : state.cementerio,
      };
    };

    const nextPlayerState = banishFinalSweep(turnEndRes.updatedPlayer, 'Jugador');
    const nextCpuState = banishFinalSweep(turnEndRes.updatedCpu, 'Rival');

    const cleanedPlayerDef = clearTemporaryTurnEffects(nextPlayerState.lineaDefensa);
    const cleanedPlayerAtk = clearTemporaryTurnEffects(nextPlayerState.lineaAtaque);
    const cleanedCpuDef = clearTemporaryTurnEffects(nextCpuState.lineaDefensa);
    const cleanedCpuAtk = clearTemporaryTurnEffects(nextCpuState.lineaAtaque);

    const baseEndPlayer: PlayerState = {
      ...nextPlayerState,
      faeriesUnblockableThisTurn: false,
      talismansBlockedThisTurn: false,
      allAlliesAreCaballerosThisTurn: false,
      talismansPlayedInWarThisTurn: 0,
      lineaDefensa: cleanedPlayerDef,
      lineaAtaque: cleanedPlayerAtk,
    };
    const baseEndCpu: PlayerState = {
      ...nextCpuState,
      faeriesUnblockableThisTurn: false,
      talismansBlockedThisTurn: false,
      allAlliesAreCaballerosThisTurn: false,
      talismansPlayedInWarThisTurn: 0,
      lineaDefensa: cleanedCpuDef,
      lineaAtaque: cleanedCpuAtk,
    };

    const finalPlayer = recalculateContinuousAuras(baseEndPlayer, baseEndCpu);
    const finalCpu = recalculateContinuousAuras(baseEndCpu, finalPlayer);

    setPlayer(finalPlayer);
    setCpu(finalCpu);
    playerRef.current = finalPlayer;
    cpuRef.current = finalCpu;

    const grantExtraTurn = Boolean(options?.grantExtraTurn);

    if (activeTurnPlayer === 'player') {
      if (grantExtraTurn) {
        setTimeout(() => {
          setPhase('FINAL_TURNO');
          setTurn((t) => {
            const nextTurn = t + 1;
            addLog(`🏺 ¡Turno Extra (Hijas del Caldero)! Inicia Turno ${nextTurn} (Tu Turno): Fase de Agrupación y Robo (DAR 5.1).`);
            return nextTurn;
          });
          setActivePlayer('player');
          activePlayerRef.current = 'player';
          setPendingCpuCombatResolution(null);
          setTalismansConsecutivePasses(0);
          setPhase('AGRUPACION');
          setAbilitiesUsedThisTurn({});
          executeAgrupacion('player', true);
        }, 1000);
      } else {
        // End of turn (DAR 5.5): Draw 1 card at start of next turn / turn change
        setTimeout(() => {
          setPhase('FINAL_TURNO');
          addLog(`🌙 Final del Turno (DAR 5.5): Turno pasa al Rival. (Tus Aliados atacantes permanecen en Línea de Ataque hasta tu próxima Agrupación)`);

          // Switch to CPU turn
          setActivePlayer('cpu');
          activePlayerRef.current = 'cpu';
          setPendingCpuCombatResolution(null);
          setTalismansConsecutivePasses(0);
          setPhase('AGRUPACION');
          executeAgrupacion('cpu', true);
        }, 1000);
      }
    } else if (grantExtraTurn) {
      // CPU takes extra turn via Hijas del Caldero
      setTimeout(() => {
        setPhase('FINAL_TURNO');
        setTurn((t) => {
          const nextTurn = t + 1;
          addLog(`🏺 ¡Turno Extra del Rival (Hijas del Caldero)! Inicia Turno ${nextTurn}: Fase de Agrupación del Rival.`);
          return nextTurn;
        });
        setActivePlayer('cpu');
        activePlayerRef.current = 'cpu';
        setPendingCpuCombatResolution(null);
        setTalismansConsecutivePasses(0);
        setPhase('AGRUPACION');
        setAbilitiesUsedThisTurn({});
        executeAgrupacion('cpu', true);
      }, 1000);
    } else {
      // CPU ending turn -> Switch back to Player
      setTimeout(() => {
        setTurn((t) => {
          const nextTurn = t + 1;
          addLog(`☀️ Inicia Turno ${nextTurn} (Tu Turno): Fase de Agrupación y Robo (DAR 5.1).`);
          return nextTurn;
        });
        setActivePlayer('player');
        activePlayerRef.current = 'player';
        setPendingCpuCombatResolution(null);
        setTalismansConsecutivePasses(0);
        setPhase('AGRUPACION');
        setAbilitiesUsedThisTurn({});
        executeAgrupacion('player', true);
      }, 1000);
    }
  };

  // Helper to execute playing an Ally, Weapon, Totem or Talisman for the CPU
  const executeCpuPlayCandidateCard = (candidateCard: CardData, onAfterChoice?: () => void) => {
    let deferredSaveCandidates: DestroyedCardSaveCandidate[] = [];
    let deferredReorder: TopCastilloReorderRequest | undefined;
    let deferredPlayerState: PlayerState | undefined;
    let deferredCpuState: PlayerState | undefined;

    setCpu((curCpu) => {
      let updatedCpu = { ...curCpu };

      const applyCpuAbility = (res: AbilityExecutionResult) => {
        if (res.logMessage) {
          addLog(res.logMessage);
        }
        if (res.updatedRival) {
          const plAuras = recalculateContinuousAuras(res.updatedRival, res.updatedPlayer);
          setPlayer(plAuras);
          playerRef.current = plAuras;
        }
        if (res.destroyedCardsForSave && res.destroyedCardsForSave.length > 0) {
          deferredSaveCandidates = res.destroyedCardsForSave;
        }
        if (res.pendingTopCastilloReorder) {
          deferredReorder = res.pendingTopCastilloReorder;
        }

        let nextCpuState = res.updatedPlayer;
        if (res.banishSourceCardForWyvern) {
          const revIdx = [...nextCpuState.cementerio]
            .reverse()
            .findIndex((c) => c.id === candidateCard.id || (c.number === candidateCard.number && c.name === candidateCard.name));
          if (revIdx !== -1) {
            const realIdx = nextCpuState.cementerio.length - 1 - revIdx;
            const removed = nextCpuState.cementerio[realIdx];
            nextCpuState = {
              ...nextCpuState,
              cementerio: [
                ...nextCpuState.cementerio.slice(0, realIdx),
                ...nextCpuState.cementerio.slice(realIdx + 1),
              ],
              destierro: [...nextCpuState.destierro, removed],
            };
            addLog(`🌀 Wyvern: "${removed.name}" destruyó a Wyvern y es enviada a la Zona de Destierro.`);
          }
        }

        // Open decision modal for player if CPU's card triggers a choice for the opponent (e.g. Talismán Celta, El Juicio de Dios, etc.)
        if (res.pendingChoice) {
          cpuPausedForChoiceRef.current = true;
          setDecisionState({
            isOpen: true,
            choiceInfo: res.pendingChoice,
            pendingPlayerState: res.updatedRival || playerRef.current || player,
            pendingCpuState: nextCpuState,
            onComplete: () => {
              cpuPausedForChoiceRef.current = false;
              if (onAfterChoice) onAfterChoice();
            },
          });
        }

        // Automatically resolve tutor for CPU if present
        if (res.pendingTutor) {
          const tutor = res.pendingTutor;
          const source = tutor.sourceZone === 'cementerio' ? nextCpuState.cementerio : nextCpuState.castillo;
          const found = source.find((c) => {
            if (tutor.filterName) return c.name.toUpperCase().includes(tutor.filterName.toUpperCase());
            if (tutor.filterType === 'Tótem') return c.type === 'Tótem';
            if (tutor.filterType === 'Talismán') return c.type === 'Talismán';
            if (tutor.filterType === 'Arma') return c.type === 'Arma';
            if (tutor.filterType === 'Caballero') return c.race === 'Caballero';
            if (tutor.filterType === 'Faerie') return c.race === 'Faerie';
            if (tutor.filterType === 'Dragón') return (c.race || '').toLowerCase().includes('drag');
            if (tutor.filterType === 'Aliado') return c.type === 'Aliado';
            if (tutor.filterType === 'Oro_Normal') return c.type === 'Oro' && (!c.ability || c.ability.length < 5);
            return true;
          });

          if (found) {
            if (tutor.sourceZone === 'cementerio') {
              nextCpuState = {
                ...nextCpuState,
                cementerio: nextCpuState.cementerio.filter((c) => c.id !== found.id),
              };
            } else {
              nextCpuState = {
                ...nextCpuState,
                castillo: nextCpuState.castillo.filter((c) => c.id !== found.id),
              };
            }

            if (tutor.destination === 'mano') {
              nextCpuState = {
                ...nextCpuState,
                mano: [...nextCpuState.mano, found],
              };
              addLog(`🤖 Rival buscó y añadió a su mano "${found.name}".`);
            } else if (tutor.destination === 'reserva') {
              nextCpuState = {
                ...nextCpuState,
                oroCards: [...nextCpuState.oroCards, found],
                reservaOro: nextCpuState.reservaOro + 1,
              };
              addLog(`🤖 Rival buscó y colocó en su Reserva "${found.name}".`);
            } else {
              nextCpuState = {
                ...nextCpuState,
                castillo: [...nextCpuState.castillo, found].sort(() => Math.random() - 0.5),
              };
              addLog(`🤖 Rival barajó "${found.name}" en su Mazo Castillo.`);
            }
          }
        }

        // Automatically resolve discard if targeted at CPU, or open modal if targeted at player
        if (res.pendingDiscard) {
          if (res.pendingDiscard.targetOwner === 'rival') {
            const count = Math.min(res.pendingDiscard.count, nextCpuState.mano.length);
            const discarded = nextCpuState.mano.slice(0, count);
            nextCpuState = {
              ...nextCpuState,
              mano: nextCpuState.mano.slice(count),
              cementerio: [...nextCpuState.cementerio, ...discarded],
            };
            if (discarded.length > 0) {
              addLog(`🤖 Rival descartó ${discarded.map((c) => c.name).join(', ')} al Cementerio.`);
            }
          } else {
            const currentHand = (playerRef.current || player).mano;
            setDiscardPickerState({
              isOpen: true,
              title: 'DESCARTAR DE TU MANO',
              subtitle: `${res.pendingDiscard.reason} — Elige qué carta(s) enviar al Cementerio:`,
              filterLabel: `Selecciona ${Math.min(res.pendingDiscard.count, currentHand.length)} carta(s)`,
              cards: currentHand,
              maxSelect: Math.min(res.pendingDiscard.count, currentHand.length),
              discardInfo: res.pendingDiscard,
            });
          }
        }

        return nextCpuState;
      };

      if (candidateCard.type === 'Aliado') {
        soundFx.playSummon();
        const { paid, remaining } = payGoldForCard(updatedCpu.oroCards, candidateCard.cost, candidateCard);
        const cpuCanAttackImmediately = allyCanAttackOnEntry(candidateCard, updatedCpu);
        const isCpuDemonio =
          (candidateCard.name || '').toUpperCase().includes('DRAGON DEMONIO') ||
          (candidateCard.name || '').toUpperCase().includes('DEMONIO') ||
          (candidateCard.ability || '').toLowerCase().includes('destiérralo al final') ||
          (candidateCard.ability || '').toLowerCase().includes('al final de este turno, destiérralo') ||
          (candidateCard.ability || '').toLowerCase().includes('destierralo al final') ||
          (candidateCard.ability || '').toLowerCase().includes('al final de este turno destierralo');
        const isCpuTalismanImmune =
          isCpuDemonio ||
          (candidateCard.ability || '').toLowerCase().includes('no puede ser afectado por talismanes') ||
          (candidateCard.ability || '').toLowerCase().includes('no puede ser destruido por talismanes');

        const newAlly: AllyInPlay = {
          instanceId: `cpu-ally-${candidateCard.id}-${Date.now()}`,
          card: candidateCard,
          baseStrength: candidateCard.strength,
          currentStrength: candidateCard.strength,
          exhausted: false,
          canAttack: cpuCanAttackImmediately,
          attachedWeapons: [],
          banishAtTurnEnd: isCpuDemonio || undefined,
          cannotBeDestroyedByTalismans: isCpuTalismanImmune || undefined,
        };

        addLog(`🤖 Rival invocó a "${candidateCard.name}" (${candidateCard.strength} F) en su Línea de Defensa.`);
        if (cpuCanAttackImmediately) {
          addLog(`⚡ Rival invocó a "${candidateCard.name}" con Furia / Ataque Inmediato: Podrá atacar este turno.`);
        }
        updatedCpu = {
          ...updatedCpu,
          mano: updatedCpu.mano.filter((c) => c.id !== candidateCard.id),
          oroCards: remaining,
          oroPagado: [...updatedCpu.oroPagado, ...paid],
          reservaOro: remaining.length,
          lineaDefensa: [...updatedCpu.lineaDefensa, newAlly],
        };
        const celtaCpuAlly = applyTotemCeltaMillOnPlay(candidateCard, updatedCpu, playerRef.current || player, {
          isMoverHumanPlayer: false,
        });
        updatedCpu = celtaCpuAlly.updatedMover;
        celtaCpuAlly.logMessages.forEach((m) => addLog(m));

        let humanAfterBasoon = playerRef.current || player;
        const basoonCpuRes = applyBasoonOnDragonPlay(candidateCard, updatedCpu, humanAfterBasoon, {
          excludeInstanceId: newAlly.instanceId,
          opponentLabel: 'tú',
        });
        if (basoonCpuRes.activeBasoonCount > 0) {
          humanAfterBasoon = basoonCpuRes.updatedOpponent;
          playerRef.current = humanAfterBasoon;
          setPlayer(humanAfterBasoon);
          basoonCpuRes.logMessages.forEach((m) => addLog(m));
        }

        const abilityResult = executeCardOnPlayAbility(candidateCard, updatedCpu, humanAfterBasoon, {
          isCpu: true,
          instanceId: newAlly.instanceId,
        });
        updatedCpu = applyCpuAbility(abilityResult);
      } else if (candidateCard.type === 'Arma') {
        if (isWeaponSupportLineOnly(candidateCard)) {
          const { paid, remaining } = payGoldForCard(updatedCpu.oroCards, candidateCard.cost, candidateCard);
          const sup: SupportInPlay = {
            instanceId: `cpu-sup-wpn-${candidateCard.id}-${Date.now()}`,
            card: candidateCard,
          };
          soundFx.playSummon();
          updatedCpu = {
            ...updatedCpu,
            mano: updatedCpu.mano.filter((c) => c.id !== candidateCard.id),
            oroCards: remaining,
            oroPagado: [...updatedCpu.oroPagado, ...paid],
            reservaOro: remaining.length,
            lineaApoyo: [...updatedCpu.lineaApoyo, sup],
          };
          addLog(`🤖 Rival jugó el Arma "${candidateCard.name}" en su Línea de Apoyo (DAR 4.3.6).`);
          const celtaCpuWpnSup = applyTotemCeltaMillOnPlay(candidateCard, updatedCpu, playerRef.current || player, {
            isMoverHumanPlayer: false,
          });
          updatedCpu = celtaCpuWpnSup.updatedMover;
          celtaCpuWpnSup.logMessages.forEach((m) => addLog(m));
          const abilityResult = executeCardOnPlayAbility(candidateCard, updatedCpu, playerRef.current || player, {
            isCpu: true,
            instanceId: sup.instanceId,
          });
          updatedCpu = applyCpuAbility(abilityResult);
        } else {
          const eligibleTarget = updatedCpu.lineaDefensa.find(
            (a) => checkWeaponBearerEligibility(candidateCard, a, { owner: updatedCpu }).allowed
          );
          if (eligibleTarget) {
            const check = checkWeaponBearerEligibility(candidateCard, eligibleTarget, { owner: updatedCpu });
            const { paid, remaining } = payGoldForCard(updatedCpu.oroCards, candidateCard.cost, candidateCard);
            soundFx.playSummon();
            updatedCpu = {
              ...updatedCpu,
              mano: updatedCpu.mano.filter((c) => c.id !== candidateCard.id),
              oroCards: remaining,
              oroPagado: [...updatedCpu.oroPagado, ...paid],
              reservaOro: remaining.length,
              lineaDefensa: updatedCpu.lineaDefensa.map((a) => {
                if (a.instanceId === eligibleTarget.instanceId) {
                  return {
                    ...a,
                    currentStrength: a.currentStrength + check.bonusStrength,
                    attachedWeapons: [...(a.attachedWeapons || []), candidateCard],
                    unblockable: check.traits.unblockable || a.unblockable,
                    indestructibleInCombat: check.traits.indestructibleInCombat || a.indestructibleInCombat,
                  };
                }
                return a;
              }),
            };
            addLog(`🤖 Rival equipó el Arma "${candidateCard.name}" a "${eligibleTarget.card.name}" (+${check.bonusStrength} F) - DAR 4.2.2.`);
            const celtaCpuWpn = applyTotemCeltaMillOnPlay(candidateCard, updatedCpu, playerRef.current || player, {
              isMoverHumanPlayer: false,
            });
            updatedCpu = celtaCpuWpn.updatedMover;
            celtaCpuWpn.logMessages.forEach((m) => addLog(m));
            const abilityResult = executeCardOnPlayAbility(candidateCard, updatedCpu, playerRef.current || player, {
              isCpu: true,
            });
            updatedCpu = applyCpuAbility(abilityResult);
          }
        }
      } else if (candidateCard.type === 'Tótem') {
        const { paid, remaining } = payGoldForCard(updatedCpu.oroCards, candidateCard.cost, candidateCard);
        const sup: SupportInPlay = {
          instanceId: `cpu-totem-${candidateCard.id}-${Date.now()}`,
          card: candidateCard,
        };
        soundFx.playSummon();
        updatedCpu = {
          ...updatedCpu,
          mano: updatedCpu.mano.filter((c) => c.id !== candidateCard.id),
          oroCards: remaining,
          oroPagado: [...updatedCpu.oroPagado, ...paid],
          reservaOro: remaining.length,
          lineaApoyo: [...updatedCpu.lineaApoyo, sup],
        };
        addLog(`🤖 Rival jugó el Tótem "${candidateCard.name}" en su Línea de Apoyo (DAR 4.2.4).`);
        const celtaCpuTotem = applyTotemCeltaMillOnPlay(candidateCard, updatedCpu, playerRef.current || player, {
          isMoverHumanPlayer: false,
        });
        updatedCpu = celtaCpuTotem.updatedMover;
        celtaCpuTotem.logMessages.forEach((m) => addLog(m));
        const abilityResult = executeCardOnPlayAbility(candidateCard, updatedCpu, playerRef.current || player, {
          isCpu: true,
          instanceId: sup.instanceId,
        });
        updatedCpu = applyCpuAbility(abilityResult);
      } else if (candidateCard.type === 'Talismán') {
        const { paid, remaining } = payGoldForCard(updatedCpu.oroCards, candidateCard.cost, candidateCard);
        soundFx.playSummon();
        addLog(`🤖 Rival jugó el Talismán "${candidateCard.name}".`);
        updatedCpu = {
          ...updatedCpu,
          mano: updatedCpu.mano.filter((c) => c.id !== candidateCard.id),
          oroCards: remaining,
          oroPagado: [...updatedCpu.oroPagado, ...paid],
          reservaOro: remaining.length,
          cementerio: [...updatedCpu.cementerio, candidateCard],
        };
        const celtaCpuTal = applyTotemCeltaMillOnPlay(candidateCard, updatedCpu, playerRef.current || player, {
          isMoverHumanPlayer: false,
        });
        updatedCpu = celtaCpuTal.updatedMover;
        celtaCpuTal.logMessages.forEach((m) => addLog(m));
        const abilityResult = executeCardOnPlayAbility(candidateCard, updatedCpu, playerRef.current || player, {
          isCpu: true,
        });
        updatedCpu = applyCpuAbility(abilityResult);
      }

      const withContinuousAuras = recalculateContinuousAuras(updatedCpu, playerRef.current);
      cpuRef.current = withContinuousAuras;
      deferredCpuState = withContinuousAuras;
      deferredPlayerState = playerRef.current || player;
      return withContinuousAuras;
    });

    const hasCirculoDupes =
      Boolean(deferredPlayerState && deferredCpuState) &&
      isCirculoEternoInPlay(deferredPlayerState!, deferredCpuState!) &&
      (getDuplicateNonGoldGroupsForSide(deferredPlayerState!).length > 0 ||
        getDuplicateNonGoldGroupsForSide(deferredCpuState!).length > 0);

    if ((deferredSaveCandidates.length > 0 || deferredReorder || hasCirculoDupes) && deferredCpuState && deferredPlayerState) {
      const saves = deferredSaveCandidates;
      const reorder = deferredReorder;
      const pSnap = deferredPlayerState;
      const cSnap = deferredCpuState;
      if (hasCirculoDupes && getDuplicateNonGoldGroupsForSide(pSnap).length > 0) {
        cpuPausedForChoiceRef.current = true;
      }
      setTimeout(() => {
        const afterSaves = (pPost: PlayerState, cPost: PlayerState) => {
          if (
            isCirculoEternoInPlay(pPost, cPost) &&
            (getDuplicateNonGoldGroupsForSide(pPost).length > 0 ||
              getDuplicateNonGoldGroupsForSide(cPost).length > 0)
          ) {
            runCirculoEternoEnforcement(pPost, cPost, () => {
              const wasPaused = cpuPausedForChoiceRef.current;
              cpuPausedForChoiceRef.current = false;
              if (wasPaused) {
                if (onAfterChoice) onAfterChoice();
                else if (activePlayerRef.current === 'cpu') resumeCpuTurnAfterReaction(700);
              }
            });
          } else if (cpuPausedForChoiceRef.current) {
            cpuPausedForChoiceRef.current = false;
            if (onAfterChoice) onAfterChoice();
          }
        };
        if (saves.length > 0 || reorder) {
          runDestroyedSavesAndTriggers(saves, pSnap, cSnap, reorder, afterSaves);
        } else {
          afterSaves(pSnap, cSnap);
        }
      }, 50);
    }
  };

  // Simple CPU AI for Vigilia & Combat (DAR rules compliant)
  const executeCpuVigilia = () => {
    if (activePlayerRef.current !== 'cpu') return;
    setIsProcessingStep(true);

    // 1. CPU plays 1 Gold if available (DAR 4.2.5)
    setTimeout(() => {
      if (activePlayerRef.current !== 'cpu') return;
      let goldDropSaves: DestroyedCardSaveCandidate[] = [];
      let goldDropPlayer: PlayerState | undefined;
      let goldDropCpu: PlayerState | undefined;
      setCpu((curCpu) => {
        const goldInHand = curCpu.mano.find((c) => c.type === 'Oro');
        if (goldInHand && !curCpu.oroJugadoEsteTurno) {
          soundFx.playSummon();
          addLog(`🤖 Rival bajó un Oro a su Reserva (Total: ${curCpu.reservaOro + 1}).`);
          let nextCpu = {
            ...curCpu,
            mano: curCpu.mano.filter((c) => c.id !== goldInHand.id),
            oroCards: [...curCpu.oroCards, goldInHand],
            reservaOro: curCpu.reservaOro + 1,
            oroJugadoEsteTurno: true,
          };
          let nextPl = playerRef.current || player;
          const celtaCpuGold = applyTotemCeltaMillOnPlay(goldInHand, nextCpu, nextPl, {
            isMoverHumanPlayer: false,
          });
          nextCpu = celtaCpuGold.updatedMover;
          celtaCpuGold.logMessages.forEach((m) => addLog(m));
          const goldsDisabled = areGoldAbilitiesDisabled(nextCpu, nextPl);
          const goldText = (goldInHand.ability || '').toLowerCase();
          const hasEntryTrigger =
            !goldsDisabled &&
            !goldInHand.name.toUpperCase().includes('CODEX') &&
            (goldText.includes('entra en juego') ||
              goldText.includes('al entrar') ||
              goldText.includes('roba') ||
              goldText.includes('busca'));
          if (hasEntryTrigger) {
            const goldAbilityResult = executeCardOnPlayAbility(goldInHand, nextCpu, nextPl, {
              isCpu: true,
            });
            if (goldAbilityResult.logMessage) {
              addLog(goldAbilityResult.logMessage);
            }
            if (goldAbilityResult.updatedRival) {
              nextPl = recalculateContinuousAuras(goldAbilityResult.updatedRival, goldAbilityResult.updatedPlayer);
              setPlayer(nextPl);
              playerRef.current = nextPl;
            }
            if (goldAbilityResult.destroyedCardsForSave) {
              goldDropSaves = goldAbilityResult.destroyedCardsForSave;
            }
            nextCpu = goldAbilityResult.updatedPlayer;
          } else if (goldsDisabled) {
            const stoneRes = enforceStonehageGoldEffects(nextCpu, nextPl);
            nextCpu = stoneRes.updatedSideA;
            if (stoneRes.updatedSideB) {
              nextPl = stoneRes.updatedSideB;
              setPlayer(nextPl);
              playerRef.current = nextPl;
            }
            stoneRes.logMessages.forEach((m) => addLog(m));
            goldDropSaves = [
              ...stoneRes.destroyedHerrerosA.map((c) => ({ card: c, owner: 'cpu' as const, kind: 'oro' as const })),
              ...stoneRes.destroyedHerrerosB.map((c) => ({ card: c, owner: 'player' as const, kind: 'oro' as const })),
            ];
          }
          const finalC = recalculateContinuousAuras(nextCpu, nextPl);
          cpuRef.current = finalC;
          goldDropCpu = finalC;
          goldDropPlayer = nextPl;
          return finalC;
        }
        return curCpu;
      });
      if (goldDropSaves.length > 0 && goldDropCpu && goldDropPlayer) {
        const saves = goldDropSaves;
        const pSnap = goldDropPlayer;
        const cSnap = goldDropCpu;
        setTimeout(() => {
          runDestroyedSavesAndTriggers(saves, pSnap, cSnap, undefined, () => {});
        }, 50);
      }

      // 2. CPU plays Ally, Weapon, Totem, or Talisman if can afford
      setTimeout(() => {
        if (activePlayerRef.current !== 'cpu') return;
        const curCpu = cpuRef.current || cpu;
        let updatedCpu = { ...curCpu };

        // Check if CPU controls Dragón Cobrizo in defense and hasn't activated it yet
        const cobrizoAlly = updatedCpu.lineaDefensa.find(
          (a) =>
            (a.card.name.toUpperCase().includes('COBRIZO') ||
              (a.card.ability || '').toLowerCase().includes('bajar dragones')) &&
            (abilitiesUsedThisTurn[a.instanceId] || 0) < 1
        );
        if (cobrizoAlly) {
          const cobrizoRes = executeCardOnPlayAbility(cobrizoAlly.card, updatedCpu, playerRef.current, {
            isCpu: true,
            isManualActivation: true,
            instanceId: cobrizoAlly.instanceId,
            allyInstanceId: cobrizoAlly.instanceId,
          });
          if (cobrizoRes.logMessage) addLog(cobrizoRes.logMessage);
          updatedCpu = cobrizoRes.updatedPlayer;
          setAbilitiesUsedThisTurn((prev) => ({ ...prev, [cobrizoAlly.instanceId]: 1 }));
          addLog(`🐉 Rival activó a Dragón Cobrizo: Genera 2 Oros exclusivamente para bajar Dragones.`);
        }

        // Check if CPU controls Sir Bedivere (#14) and hasn't activated it this turn
        const bedivereAlly = [...updatedCpu.lineaDefensa, ...(updatedCpu.lineaAtaque || [])].find(
          (a) =>
            isSirBedivereCard(a.card) &&
            !a.abilityNegatedThisTurn &&
            (abilitiesUsedThisTurn[a.instanceId] || 0) < 1
        );
        if (bedivereAlly) {
          const currentHuman = playerRef.current || player;
          const cpuGuess = pickSmartSirBedivereGuessForCpu(updatedCpu, currentHuman, effectiveDifficulty);
          if (cpuGuess) {
            const bedRes = resolveSirBedivereGuess(cpuGuess, updatedCpu, currentHuman, {
              controllerRole: 'cpu',
              controllerName: 'Rival',
              rivalName: 'tú',
              triggerBasoon: true,
            });
            if (bedRes.resolved) {
              updatedCpu = bedRes.updatedController;
              cpuRef.current = updatedCpu;
              setCpu(updatedCpu);
              playerRef.current = bedRes.updatedRival;
              setPlayer(bedRes.updatedRival);
              setAbilitiesUsedThisTurn((prev) => ({ ...prev, [bedivereAlly.instanceId]: 1 }));
              bedRes.logMessages.forEach((m) => addLog(`🤖 ${m}`));
              if (bedRes.found) soundFx.playSummon();
            }
          }
        }

        // Find candidate card to play (scaled by effectiveDifficulty 1..5)
        const pickCandidateForCpu = (state: PlayerState): CardData | undefined => {
          const pState = playerRef.current || player;
          const rarityBonus = (c: CardData) =>
            c.rarity === 'Ultra Real' ? 12 : c.rarity === 'Real' ? 8 : c.rarity === 'Cortesano' ? 4 : 0;

          const playableAllies = state.mano
            .filter(
              (c) =>
                c.type === 'Aliado' &&
                getEligibleGoldCards(state.oroCards, c).length >= c.cost &&
                !(isCardEffectivelyUnique(c, state, pState) && hasDuplicateCopyInPlayForSide(c, state, pState))
            )
            .sort((a, b) =>
              effectiveDifficulty <= 1
                ? 0
                : b.strength * 10 + rarityBonus(b) - b.cost - (a.strength * 10 + rarityBonus(a) - a.cost)
            );

          const playableTotems = state.mano
            .filter(
              (c) =>
                c.type === 'Tótem' &&
                getEligibleGoldCards(state.oroCards, c).length >= c.cost &&
                !(isCardEffectivelyUnique(c, state, pState) && hasDuplicateCopyInPlayForSide(c, state, pState))
            )
            .sort((a, b) => rarityBonus(b) - rarityBonus(a));

          const playableWeapons = state.mano
            .filter(
              (c) =>
                c.type === 'Arma' &&
                getEligibleGoldCards(state.oroCards, c).length >= c.cost &&
                !(isCardEffectivelyUnique(c, state, pState) && hasDuplicateCopyInPlayForSide(c, state, pState)) &&
                (isWeaponSupportLineOnly(c) ||
                  state.lineaDefensa.some((a) => checkWeaponBearerEligibility(c, a, { owner: state }).allowed))
            )
            .sort((a, b) => b.strength + rarityBonus(b) - (a.strength + rarityBonus(a)));

          const playableTalismans = state.mano.filter((c) => {
            if (c.type !== 'Talismán') return false;
            if (areTalismansBlockedThisTurn(state, pState)) return false;
            if (isCuatroFuertesVientosCard(c)) return false; // Solo se puede jugar en respuesta a un ataque
            if (isSantoGrialCard(c)) return false; // Solo en respuesta a destruccion de una carta en juego
            if (isTransmutacionCard(c)) {
              const hasUsefulTotem = state.lineaApoyo.some(
                (s) => (s.card.type || '').toLowerCase().includes('tótem') || (s.card.type || '').toLowerCase().includes('totem')
              ) && state.lineaApoyo.some((s) => (s.card.cost || 0) > 0);
              if (!hasUsefulTotem) return false;
            }
            if (isBarcoCard(c)) {
              const hasMerlin = [...state.lineaDefensa, ...state.lineaAtaque].some((a) =>
                a.card.name.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('MERLIN')
              );
              const hasFaeries = state.lineaDefensa.some((a) => (a.card.race || '').toLowerCase().includes('faerie'));
              if (!hasMerlin || !hasFaeries) return false;
            }
            if (isElJuezCard(c) && pState.lineaDefensa.length === 0 && pState.lineaAtaque.length === 0) {
              return false;
            }
            if (isYermoCard(c) && getYermoTargets(pState).length === 0) {
              return false;
            }
            if (isTalismanCeltaCard(c) && getTalismanCeltaTargets(pState).length === 0) {
              return false;
            }
            if (
              isSanJorgeYElDragonCard(c) &&
              (countOpponentDragonsInPlay(pState) === 0 ||
                ![...state.lineaDefensa, ...(state.lineaAtaque || [])].some(
                  (a) => !isAllyImmuneToTalismans(a, state)
                ))
            ) {
              return false;
            }
            if (getEligibleGoldCards(state.oroCards, c).length < c.cost) return false;
            if (effectiveDifficulty >= 3) {
              const ab = (c.ability || '').toLowerCase();
              const isRemoval = ab.includes('destruye') || ab.includes('destierra') || ab.includes('baraja');
              if (isRemoval && pState.lineaDefensa.length === 0 && pState.lineaApoyo.length === 0) {
                return false;
              }
            }
            return true;
          });

          if (effectiveDifficulty >= 4 && pState.lineaDefensa.length >= 2 && playableTalismans.length > 0) {
            return playableTalismans[0] || playableAllies[0] || playableTotems[0] || playableWeapons[0];
          }
          return playableAllies[0] || playableTotems[0] || playableWeapons[0] || playableTalismans[0];
        };

        const maxPlaysThisTurn =
          effectiveDifficulty <= 1 ? 1 : effectiveDifficulty === 2 ? 2 : 4;

        const playNextCpuCard = (playsLeft: number) => {
          if (activePlayerRef.current !== 'cpu' || playsLeft <= 0) {
            setTimeout(() => executeCpuAttackPhase(), 900);
            return;
          }

          const latestCpu = cpuRef.current || updatedCpu;
          const piquerosInGrave = latestCpu.cementerio.find(
            (c) =>
              isPiquerosCard(c) &&
              !(
                isCardEffectivelyUnique(c, latestCpu, playerRef.current || player) &&
                hasDuplicateCopyInPlayForSide(c, latestCpu, playerRef.current || player)
              )
          );
          if (piquerosInGrave && getEligibleGoldCards(latestCpu.oroCards, piquerosInGrave).length >= piquerosInGrave.cost) {
            const piqRes = summonPiquerosFromGraveyard(piquerosInGrave.id, latestCpu, playerRef.current || player);
            if (piqRes.success) {
              const withAuras = recalculateContinuousAuras(piqRes.updatedActor, playerRef.current || player);
              cpuRef.current = withAuras;
              setCpu(withAuras);
              soundFx.playSummon();
              addLog(`🤖 ${piqRes.logMessage}`);
              if (playsLeft - 1 > 0) {
                setTimeout(() => playNextCpuCard(playsLeft - 1), 650);
              } else {
                setTimeout(() => executeCpuAttackPhase(), 1100);
              }
              return;
            }
          }
          const candidateCard = pickCandidateForCpu(latestCpu);

          if (!candidateCard) {
            setTimeout(() => executeCpuAttackPhase(), 800);
            return;
          }

          const possibleResponses = getAvailableResponseActions(
            'CARTA_JUGADA_RESPUESTA',
            playerRef.current,
            latestCpu,
            candidateCard,
            'VIGILIA',
            abilitiesUsedThisTurn
          );
          const affordable = possibleResponses.filter((a) => a.canAfford);

          if (affordable.length > 0) {
            soundFx.playCardFlick();
            addLog(`⚡ Rival intenta jugar ${candidateCard.type} "${candidateCard.name}" (Coste: ${candidateCard.cost} 🪙)...`);
            setResponseWindowState({
              isOpen: true,
              triggerEvent: 'CARTA_JUGADA_RESPUESTA',
              title: `¡Rival intenta jugar "${candidateCard.name}"! (${candidateCard.type})`,
              description: `El Rival intenta jugar "${candidateCard.name}" (Coste: ${candidateCard.cost} 🪙). Puedes jugar un Talismán en respuesta para anular su efecto o reaccionar.`,
              sourceCard: candidateCard,
              onResolve: (annulled: boolean, shuffledToCastle?: boolean) => {
                if (annulled) {
                  setCpu((cur) => {
                    const { paid, remaining } = payGoldForCard(cur.oroCards, candidateCard.cost, candidateCard);
                    return recalculateContinuousAuras(
                      {
                        ...cur,
                        mano: cur.mano.filter((c) => c.id !== candidateCard.id),
                        oroCards: remaining,
                        oroPagado: [...cur.oroPagado, ...paid],
                        reservaOro: remaining.length,
                        castillo: shuffledToCastle
                          ? [...cur.castillo, candidateCard].sort(() => Math.random() - 0.5)
                          : cur.castillo,
                        cementerio: shuffledToCastle ? cur.cementerio : [...cur.cementerio, candidateCard],
                      },
                      playerRef.current
                    );
                  });
                  addLog(`⚡ La jugada de "${candidateCard.name}" del rival fue ANULADA.`);
                } else {
                  cpuPausedForChoiceRef.current = false;
                  executeCpuPlayCandidateCard(candidateCard, () => {
                    if (playsLeft - 1 > 0) {
                      setTimeout(() => playNextCpuCard(playsLeft - 1), 650);
                    } else {
                      setTimeout(() => executeCpuAttackPhase(), 1100);
                    }
                  });
                }
                setTimeout(() => {
                  if (cpuPausedForChoiceRef.current) return;
                  if (playsLeft - 1 > 0) {
                    playNextCpuCard(playsLeft - 1);
                  } else {
                    executeCpuAttackPhase();
                  }
                }, 650);
              },
            });
            return;
          }

          cpuPausedForChoiceRef.current = false;
          executeCpuPlayCandidateCard(candidateCard, () => {
            if (playsLeft - 1 > 0) {
              setTimeout(() => playNextCpuCard(playsLeft - 1), 650);
            } else {
              setTimeout(() => executeCpuAttackPhase(), 1100);
            }
          });
          setTimeout(() => {
            if (cpuPausedForChoiceRef.current) return;
            if (playsLeft - 1 > 0) {
              playNextCpuCard(playsLeft - 1);
            } else {
              executeCpuAttackPhase();
            }
          }, 650);
        };

        playNextCpuCard(maxPlaysThisTurn);
      }, 1000);
    }, 1000);
  };

  // 3. CPU Attack Phase (DAR 5.3)
  const executeCpuAttackPhase = () => {
    executeCpuAttackPhaseRef.current = executeCpuAttackPhase;
    if (activePlayerRef.current !== 'cpu') return;
    let curCpu = cpuRef.current || cpu;
    const curPlayerState = playerRef.current || player;
    const readyAttackers = curCpu.lineaDefensa.filter(
      (a) => a.canAttack && !allyCannotAttack(a.card, curCpu, curPlayerState, a)
    );
    if (readyAttackers.length === 0) {
      addLog('🤖 Rival no tiene Aliados preparados para atacar este turno.');
      setTimeout(() => {
        if (activePlayerRef.current !== 'cpu') return;
        executeFaseFinal('cpu', playerRef.current || player, cpuRef.current || curCpu);
        setIsProcessingStep(false);
      }, 1200);
      return;
    }

    const mandatoryCpuAttackers = readyAttackers.filter((a) =>
      isMandatoryAttacker(a, curCpu, curPlayerState)
    );
    const nonSuicidalAttackers =
      curCpu.castillo.length <= 3
        ? readyAttackers.filter(
            (a) => !isLordFergusCard(a.card) || a.abilityNegatedThisTurn || a.fergusMillPaidThisTurn
          )
        : readyAttackers;
    const candidatePool = mandatoryCpuAttackers.length > 0 ? mandatoryCpuAttackers : nonSuicidalAttackers;
    if (candidatePool.length === 0) {
      addLog('🤖 Rival conserva su defensa para no vaciar su Mazo Castillo.');
      setTimeout(() => {
        if (activePlayerRef.current !== 'cpu') return;
        executeFaseFinal('cpu', playerRef.current || player, cpuRef.current || curCpu);
        setIsProcessingStep(false);
      }, 1000);
      return;
    }
    let attacker = candidatePool[0];
    if (mandatoryCpuAttackers.length === 0 && effectiveDifficulty >= 2) {
      const pDef = curPlayerState.lineaDefensa.filter((b) => !b.cannotDefend);
      const maxPlayerBlocker = pDef.reduce((m, b) => Math.max(m, b.currentStrength), 0);
      const scored = [...candidatePool].sort((a, b) => {
        const aScore = (a.unblockable ? 50 : 0) + a.currentStrength * 10 - (a.currentStrength < maxPlayerBlocker ? 15 : 0);
        const bScore = (b.unblockable ? 50 : 0) + b.currentStrength * 10 - (b.currentStrength < maxPlayerBlocker ? 15 : 0);
        return bScore - aScore;
      });
      attacker = scored[0];
      // Difficulty 4-5 avoids throwing away a weak non-unblockable ally into an unbeatable wall unless lethal
      if (
        effectiveDifficulty >= 4 &&
        pDef.length > 0 &&
        !attacker.unblockable &&
        attacker.currentStrength < pDef.reduce((min, b) => Math.min(min, b.currentStrength), 99) &&
        curPlayerState.castillo.length > attacker.currentStrength
      ) {
        addLog('🤖 Rival evalúa tus defensores y mantiene su línea de defensa en guardia.');
        setTimeout(() => {
          if (activePlayerRef.current !== 'cpu') return;
          executeFaseFinal('cpu', playerRef.current || player, cpuRef.current || curCpu);
          setIsProcessingStep(false);
        }, 1000);
        return;
      }
    }

    // Lord Fergus Macloud: botar 3 cartas de su Mazo Castillo al Cementerio para atacar ese turno
    if (isLordFergusCard(attacker.card) && !attacker.abilityNegatedThisTurn && !attacker.fergusMillPaidThisTurn) {
      if (curCpu.castillo.length >= 3) {
        const milled = curCpu.castillo.slice(0, 3);
        curCpu = {
          ...curCpu,
          castillo: curCpu.castillo.slice(3),
          cementerio: [...curCpu.cementerio, ...milled],
          lineaDefensa: curCpu.lineaDefensa.map((a) =>
            a.instanceId === attacker.instanceId ? { ...a, fergusMillPaidThisTurn: true } : a
          ),
        };
        attacker = { ...attacker, fergusMillPaidThisTurn: true };
        addLog(
          `🏰 Lord Fergus Macloud (Rival): Bota 3 cartas de su Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) al Cementerio para poder declararlo atacante este turno.`
        );
      } else {
        setTimeout(() => {
          if (activePlayerRef.current !== 'cpu') return;
          executeFaseFinal('cpu', playerRef.current || player, cpuRef.current || curCpu);
          setIsProcessingStep(false);
        }, 1000);
        return;
      }
    }

    let remainingDef = curCpu.lineaDefensa.filter((a) => a.instanceId !== attacker.instanceId);

              const normStr = (s: string) =>
                (s || '')
                  .toLowerCase()
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .trim();

              const normName = normStr(attacker.card.name);
              const normAbility = normStr(attacker.card.ability || '');
              const willSuicide =
                normName.includes('dragon montaa') ||
                normName.includes('dragon montana') ||
                normName.includes('dregon') ||
                normName.includes('ravido') ||
                /si\s+.*ataca.*(?:debe\s+ser|es)\s+destruido.*final\s+del\s+turno/i.test(normAbility) ||
                /declarado\s+atacante.*destruir.*final\s+del\s+turno/i.test(normAbility) ||
                /destruir.*(?:al\s+)?final\s+del\s+turno/i.test(normAbility);

              if (willSuicide) {
                abilityLogger.logAttackDeclarationTrigger(
                  'Autodestrucción al Fin del Turno (CPU)',
                  attacker.card.name,
                  'Marcado para autodestrucción al final del turno por haber sido declarado atacante.'
                );
              }

              if (normName.includes('dragon demonio') || normAbility.includes('destierralo')) {
                abilityLogger.logAttackDeclarationTrigger(
                  'Destierro al Fin del Turno (CPU)',
                  attacker.card.name,
                  'Marcado para destierro a la Zona de Destierro al final del turno ("Al final de este turno, destiérralo").'
                );
              }

              attacker = {
                ...attacker,
                hasAttackedThisTurn: true,
                destroyAtTurnEndIfAttacked: willSuicide,
              };

              // Triggers when CPU declares attack:
              // 1) Dragón de Eter
              if (normName.includes('dragon de eter')) {
                abilityLogger.logAttackDeclarationTrigger(
                  'Dragón de Eter (CPU)',
                  attacker.card.name,
                  'Todos los Aliados del Jugador reciben -1 a la Fuerza hasta el final del turno.'
                );
                setPlayer((prev) =>
                  recalculateContinuousAuras(
                    {
                      ...prev,
                      lineaDefensa: prev.lineaDefensa.map((b) => {
                        const prevF = b.currentStrength;
                        const newF = Math.max(0, b.currentStrength - 1);
                        abilityLogger.logStrengthModification({
                          sourceCardName: 'Dragón de Eter',
                          sourceType: 'Declaración_Ataque',
                          targetAlly: b,
                          targetOwner: 'player',
                          changeType: 'debuff',
                          amount: 1,
                          isPermanent: false,
                          previousStrength: prevF,
                          newStrength: newF,
                          reason: 'Disparado por Dragón de Eter rival al atacar.',
                        });
                        return {
                          ...b,
                          turnStrengthBonus: (b.turnStrengthBonus || 0) - 1,
                          currentStrength: newF,
                        };
                      }),
                      lineaAtaque: (prev.lineaAtaque || []).map((b) => {
                        const prevF = b.currentStrength;
                        const newF = Math.max(0, b.currentStrength - 1);
                        abilityLogger.logStrengthModification({
                          sourceCardName: 'Dragón de Eter',
                          sourceType: 'Declaración_Ataque',
                          targetAlly: b,
                          targetOwner: 'player',
                          changeType: 'debuff',
                          amount: 1,
                          isPermanent: false,
                          previousStrength: prevF,
                          newStrength: newF,
                          reason: 'Disparado por Dragón de Eter rival al atacar.',
                        });
                        return {
                          ...b,
                          turnStrengthBonus: (b.turnStrengthBonus || 0) - 1,
                          currentStrength: newF,
                        };
                      }),
                    },
                    curCpu
                  )
                );
                addLog('✨ "Dragón de Eter" rival es declarado atacante: ¡Todos tus Aliados ganan -1 a la Fuerza hasta el final del turno!');
              }

              // 2) Sir Thomas
              if (normName.includes('sir thomas')) {
                const prevF = attacker.currentStrength;
                const newF = attacker.currentStrength + 2;
                abilityLogger.logAttackDeclarationTrigger(
                  'Sir Thomas (CPU)',
                  attacker.card.name,
                  'Gana +2 a la Fuerza hasta el final del turno.'
                );
                abilityLogger.logStrengthModification({
                  sourceCardName: 'Sir Thomas',
                  sourceType: 'Declaración_Ataque',
                  targetAlly: attacker,
                  targetOwner: 'cpu',
                  changeType: 'buff',
                  amount: 2,
                  isPermanent: false,
                  previousStrength: prevF,
                  newStrength: newF,
                  reason: 'Disparado por Sir Thomas rival al atacar.',
                });
                attacker = {
                  ...attacker,
                  turnStrengthBonus: (attacker.turnStrengthBonus || 0) + 2,
                  currentStrength: newF,
                };
                addLog('✨ "Sir Thomas" rival es declarado atacante: ¡Gana +2 a la Fuerza hasta el final del turno!');
              }

              // 3) Ciervo Sagrado
              if (normName.includes('ciervo sagrado')) {
                abilityLogger.logAttackDeclarationTrigger(
                  'Ciervo Sagrado (CPU)',
                  attacker.card.name,
                  'Aliados imbloqueables rivales ganan +1 a la Fuerza hasta el final del turno.'
                );
                remainingDef = remainingDef.map((a) => {
                  if (!a.unblockable) return a;
                  const prevF = a.currentStrength;
                  const newF = a.currentStrength + 1;
                  abilityLogger.logStrengthModification({
                    sourceCardName: 'Ciervo Sagrado',
                    sourceType: 'Declaración_Ataque',
                    targetAlly: a,
                    targetOwner: 'cpu',
                    changeType: 'buff',
                    amount: 1,
                    isPermanent: false,
                    previousStrength: prevF,
                    newStrength: newF,
                    reason: 'Disparado por Ciervo Sagrado rival al atacar.',
                  });
                  return {
                    ...a,
                    turnStrengthBonus: (a.turnStrengthBonus || 0) + 1,
                    currentStrength: newF,
                  };
                });
                addLog('✨ "Ciervo Sagrado" rival ataca: ¡Aliados imbloqueables rivales ganan +1 a la Fuerza!');
              }

              // 4) Dragón de Luz in remainingDef
              let nextCpuCastillo = curCpu.castillo;
              let nextCpuCementerio = curCpu.cementerio;
              const cpuDragonDeLuz = remainingDef.find(
                (a) => normStr(a.card.name).includes('dragon de luz') && !a.dragonDeLuzTriggeredTurn
              );
              if (cpuDragonDeLuz && nextCpuCementerio.length > 0) {
                const eligibleCards = nextCpuCementerio.filter(
                  (c) => !isProtectedByElPoeta(c.name, playerRef.current || player, curCpu)
                );
                if (eligibleCards.length > 0) {
                  const recycleCount = Math.min(3, eligibleCards.length);
                  const recycledCards = eligibleCards.slice(-recycleCount);
                  const recycledIds = new Set(recycledCards.map((c) => c.id));
                  nextCpuCementerio = nextCpuCementerio.filter((c) => !recycledIds.has(c.id));
                  nextCpuCastillo = [...nextCpuCastillo, ...recycledCards].sort(() => Math.random() - 0.5);
                  remainingDef = remainingDef.map((a) =>
                    a.instanceId === cpuDragonDeLuz.instanceId ? { ...a, dragonDeLuzTriggeredTurn: 1 } : a
                  );
                  abilityLogger.logAttackDeclarationTrigger(
                    'Dragón de Luz (CPU)',
                    cpuDragonDeLuz.card.name,
                    `Al no ser declarado atacante, el Rival barajó ${recycledCards.length} cartas del Cementerio al Mazo Castillo.`
                  );
                  addLog(
                    `✨ "Dragón de Luz": Al no ser declarado atacante, el Rival barajó ${recycledCards.length} cartas de su Cementerio en su Mazo Castillo.`
                  );
                }
              }

              soundFx.playSummon();
              setPhase('DECLARACION_ATAQUE');
              addLog(`⚔️ Rival declara ataque con "${attacker.card.name}" (${attacker.currentStrength} F).`);

              // CPU Ettin trigger when declared attacker
              if (attacker.card.name.toUpperCase().includes('ETTIN')) {
                const idx = nextCpuCastillo.findIndex((c) => c.type === 'Aliado' && c.strength === 2);
                if (idx !== -1) {
                  const found = nextCpuCastillo[idx];
                  nextCpuCastillo = [
                    ...nextCpuCastillo.slice(0, idx),
                    ...nextCpuCastillo.slice(idx + 1),
                  ];
                  const newAlly: AllyInPlay = {
                    instanceId: `cpu-ally-${found.id}-${Date.now()}`,
                    card: found,
                    baseStrength: found.strength,
                    currentStrength: found.strength,
                    exhausted: false,
                    canAttack: false,
                    attachedWeapons: [],
                  };
                  remainingDef.push(newAlly);
                  addLog(`🤖 Ettin (Rival) declarado atacante: Pone a "${found.name}" (Fuerza 2) en su Línea de Defensa sin pagar su coste.`);
                }
              }

              // Check if player controls Codex Artúricus in Oro Cards (disabled by Stonehage)
              const playerHasCodex =
                !areGoldAbilitiesDisabled(playerRef.current || player, cpuRef.current || curCpu) &&
                (playerRef.current || player).oroCards.some((o) => o.name.toUpperCase().includes('CODEX'));

              const resolveCombatDamage = (
                finalBlockMap: Record<string, string> = {},
                banishedCodexNow?: boolean
              ) => {
                setPhase('ASIGNACION_DANO');
                let nextPlayerState = { ...(playerRef.current || player) };
                let nextCpuState = { ...(cpuRef.current || curCpu) };

                const activeAttackers = [...(nextCpuState.lineaAtaque || [])];
                if (activeAttackers.length === 0) {
                  addLog(`⚔️ No quedan atacantes rivales activos durante la Guerra de Talismanes. ¡Tu Mazo Castillo no recibe daño!`);
                  const finalPlayer = recalculateContinuousAuras(nextPlayerState, nextCpuState);
                  const finalCpu = recalculateContinuousAuras(nextCpuState, nextPlayerState);
                  setPlayer(finalPlayer);
                  playerRef.current = finalPlayer;
                  setCpu(finalCpu);
                  cpuRef.current = finalCpu;
                  setTimeout(() => {
                    executeFaseFinal('cpu', finalPlayer, finalCpu);
                    setIsProcessingStep(false);
                  }, 1200);
                  return;
                }

                const playerDefenseSnapshot = [...nextPlayerState.lineaDefensa];
                const destroyedPlayerBlockerIds = new Set<string>();
                let totalUnblockedDamage = 0;
                const attackersDealingDamage: Array<{ atk: AllyInPlay; damage: number }> = [];
                let combatLeavingPlayChoice: ChoiceRequest | undefined;
                let combatLeavingPlayDiscard: DiscardRequest | undefined;
                const combatDestroyCandidates: DestroyedCardSaveCandidate[] = [];
                let combatReorderReq: TopCastilloReorderRequest | undefined;
                const playerCanSave = Boolean(canPlaySantoGrialResponse(nextPlayerState, nextCpuState));
                const cpuCanSave = Boolean(canPlaySantoGrialResponse(nextCpuState, nextPlayerState));

                const routeWeaponsToCemetery = (weapons: CardData[] = [], fallbackOwner: 'player' | 'cpu') => {
                  weapons.forEach((w) => {
                    const wOwner = w.ownerId === 'cpu' || w.ownerId === 'player' ? w.ownerId : fallbackOwner;
                    if (wOwner === 'cpu') {
                      nextCpuState = { ...nextCpuState, cementerio: [...nextCpuState.cementerio, w] };
                    } else {
                      nextPlayerState = { ...nextPlayerState, cementerio: [...nextPlayerState.cementerio, w] };
                    }
                  });
                };

                const destroyPlayerBlockerOnce = (blocker: AllyInPlay, killerAttacker: AllyInPlay) => {
                  if (destroyedPlayerBlockerIds.has(blocker.instanceId)) return;
                  destroyedPlayerBlockerIds.add(blocker.instanceId);
                  const blockerOriginalOwner = blocker.forcedBlockOriginalOwner || 'player';
                  const banishBlocker = shouldBanishAllyOnDestroy(blocker);
                  const ownerCanSave = !banishBlocker && (blockerOriginalOwner === 'player' ? playerCanSave : cpuCanSave);
                  nextPlayerState = {
                    ...nextPlayerState,
                    lineaDefensa: nextPlayerState.lineaDefensa.filter((a) => a.instanceId !== blocker.instanceId),
                    cementerio:
                      blockerOriginalOwner === 'cpu' || banishBlocker
                        ? nextPlayerState.cementerio
                        : [...nextPlayerState.cementerio, blocker.card],
                    destierro:
                      blockerOriginalOwner === 'player' && banishBlocker
                        ? [...nextPlayerState.destierro, blocker.card]
                        : nextPlayerState.destierro,
                  };
                  if (blockerOriginalOwner === 'cpu') {
                    nextCpuState = {
                      ...nextCpuState,
                      cementerio: banishBlocker ? nextCpuState.cementerio : [...nextCpuState.cementerio, blocker.card],
                      destierro: banishBlocker ? [...nextCpuState.destierro, blocker.card] : nextCpuState.destierro,
                    };
                  }
                  routeWeaponsToCemetery(blocker.attachedWeapons, blockerOriginalOwner);
                  const res = checkLeavingPlayAllies([blocker], blockerOriginalOwner, nextPlayerState, nextCpuState, {
                    cause: banishBlocker ? 'banish' : 'destroy',
                    suppressBaldwin: ownerCanSave,
                  });
                  nextPlayerState = res.updatedPlayer;
                  nextCpuState = res.updatedCpu;
                  res.logMessages.forEach((msg) => addLog(msg));
                  if (res.pendingTopCastilloReorder && !combatReorderReq) {
                    combatReorderReq = res.pendingTopCastilloReorder;
                  }
                  if (!banishBlocker) {
                    combatDestroyCandidates.push({
                      card: blocker.card,
                      owner: blockerOriginalOwner,
                      kind: 'ally',
                      ally: blocker,
                      deferredBaldwinTrigger: ownerCanSave && isSirBaldwinCard(blocker.card),
                    });
                  }
                  if (shouldBanishDestroyerOfAlly(blocker)) {
                    const killerOwnerIsPlayer = killerAttacker.forcedAttackOriginalOwner === 'player';
                    const wyvRes = banishCardThatDestroyedWyvern({
                      destroyerKind: 'ally',
                      destroyerAlly: killerAttacker,
                      destroyerOwnerState: killerOwnerIsPlayer ? nextPlayerState : nextCpuState,
                      otherState: killerOwnerIsPlayer ? nextCpuState : nextPlayerState,
                    });
                    nextPlayerState = killerOwnerIsPlayer ? wyvRes.updatedOwner : wyvRes.updatedOther;
                    nextCpuState = killerOwnerIsPlayer ? wyvRes.updatedOther : wyvRes.updatedOwner;
                    wyvRes.logMessages.forEach((m) => addLog(m));
                  }
                };

                const destroyCpuAttacker = (activeAttacker: AllyInPlay, banishAttacker: boolean) => {
                  const atkOwner: 'player' | 'cpu' = activeAttacker.forcedAttackOriginalOwner === 'player' ? 'player' : 'cpu';
                  const ownerCanSave = !banishAttacker && (atkOwner === 'player' ? playerCanSave : cpuCanSave);
                  nextCpuState = {
                    ...nextCpuState,
                    lineaAtaque: nextCpuState.lineaAtaque.filter((a) => a.instanceId !== activeAttacker.instanceId),
                    cementerio:
                      atkOwner === 'cpu' && !banishAttacker
                        ? [...nextCpuState.cementerio, activeAttacker.card]
                        : nextCpuState.cementerio,
                    destierro:
                      atkOwner === 'cpu' && banishAttacker
                        ? [...nextCpuState.destierro, activeAttacker.card]
                        : nextCpuState.destierro,
                  };
                  if (atkOwner === 'player') {
                    nextPlayerState = {
                      ...nextPlayerState,
                      cementerio: banishAttacker ? nextPlayerState.cementerio : [...nextPlayerState.cementerio, activeAttacker.card],
                      destierro: banishAttacker ? [...nextPlayerState.destierro, activeAttacker.card] : nextPlayerState.destierro,
                    };
                  }
                  if (banishAttacker) {
                    addLog(
                      `🌀 "${activeAttacker.card.name}" (${atkOwner === 'player' ? 'tuyo, forzado a atacar' : 'Rival'}) es desterrada a la Zona de Destierro al ser destruida.`
                    );
                  }
                  routeWeaponsToCemetery(activeAttacker.attachedWeapons, atkOwner);
                  const res = checkLeavingPlayAllies([activeAttacker], atkOwner, nextPlayerState, nextCpuState, {
                    cause: banishAttacker ? 'banish' : 'destroy',
                    suppressBaldwin: ownerCanSave,
                  });
                  nextPlayerState = res.updatedPlayer;
                  nextCpuState = res.updatedCpu;
                  res.logMessages.forEach((msg) => addLog(msg));
                  if (res.pendingDiscard && !combatLeavingPlayDiscard) {
                    combatLeavingPlayDiscard = res.pendingDiscard;
                  }
                  if (res.pendingChoice && !combatLeavingPlayChoice) {
                    combatLeavingPlayChoice = res.pendingChoice;
                  }
                  if (res.pendingTopCastilloReorder && !combatReorderReq) {
                    combatReorderReq = res.pendingTopCastilloReorder;
                  }
                  if (!banishAttacker) {
                    combatDestroyCandidates.push({
                      card: activeAttacker.card,
                      owner: atkOwner,
                      kind: 'ally',
                      ally: activeAttacker,
                      deferredBaldwinTrigger: ownerCanSave && isSirBaldwinCard(activeAttacker.card),
                    });
                  }
                };

                for (const activeAttacker of activeAttackers) {
                  const chosenBlockerId = finalBlockMap[activeAttacker.instanceId];
                  const chosenBlocker = chosenBlockerId
                    ? playerDefenseSnapshot.find((b) => b.instanceId === chosenBlockerId)
                    : undefined;
                  const activeBlocker = chosenBlocker
                    ? nextPlayerState.lineaDefensa.find((b) => b.instanceId === chosenBlocker.instanceId) ||
                      (destroyedPlayerBlockerIds.has(chosenBlocker.instanceId) ? chosenBlocker : undefined)
                    : undefined;

                  let dmgForAtk = activeAttacker.currentStrength;

                  if (activeBlocker) {
                    soundFx.playShieldBlock();
                    addLog(
                      `🛡️ Bloqueaste a "${activeAttacker.card.name}" (${activeAttacker.currentStrength} F) con "${activeBlocker.card.name}" (${activeBlocker.currentStrength} F).`
                    );
                    nextPlayerState = {
                      ...nextPlayerState,
                      lineaDefensa: nextPlayerState.lineaDefensa.map((a) =>
                        a.instanceId === activeBlocker.instanceId ? { ...a, hasBlockedThisTurn: true } : a
                      ),
                    };

                    if (activeAttacker.onBlockedDiscard && nextPlayerState.mano.length > 0 && !combatLeavingPlayDiscard) {
                      combatLeavingPlayDiscard = {
                        targetZone: 'mano',
                        targetOwner: 'player',
                        count: 1,
                        reason: `Catapulta: Al bloquear a "${activeAttacker.card.name}", debes descartar 1 carta.`,
                        cardName: 'CATAPULTA',
                      };
                    }

                    const blockerIsIndestructible =
                      Boolean(activeBlocker.indestructibleInCombat) ||
                      (activeBlocker.attachedWeapons || []).some(
                        (w) =>
                          (w.name || '').toUpperCase().includes('ESCUDO SIDHE') ||
                          (w.ability || '').toLowerCase().includes('no puede ser destruido')
                      ) ||
                      (activeBlocker.card.ability || '').toLowerCase().includes('no puede ser destruido');

                    if (activeAttacker.currentStrength > activeBlocker.currentStrength) {
                      dmgForAtk = activeAttacker.currentStrength - activeBlocker.currentStrength;
                      if (!blockerIsIndestructible) {
                        destroyPlayerBlockerOnce(activeBlocker, activeAttacker);
                        const blockerOriginalOwner = activeBlocker.forcedBlockOriginalOwner || 'player';
                        addLog(
                          blockerOriginalOwner === 'cpu'
                            ? `💥 "${activeBlocker.card.name}" (forzado por Tótem Maldito) fue destruido y vuelve al Cementerio/Destierro rival.`
                            : `💥 Tu "${activeBlocker.card.name}" fue destruido en combate.`
                        );
                      } else {
                        addLog(`🛡️ "${activeBlocker.card.name}" está protegido por Escudo Sidhe / Indestructible y no es destruido en combate.`);
                      }
                    } else if (activeAttacker.currentStrength === activeBlocker.currentStrength) {
                      dmgForAtk = 0;
                      const blockerOriginalOwner = activeBlocker.forcedBlockOriginalOwner || 'player';
                      if (!blockerIsIndestructible) {
                        addLog(`⚖️ Choque equilibrado: Ambos Aliados son destruidos (DAR 5.3.4).`);
                        destroyPlayerBlockerOnce(activeBlocker, activeAttacker);
                      } else {
                        addLog(`⚖️ Choque equilibrado: "${activeAttacker.card.name}" es destruido, mientras que "${activeBlocker.card.name}" sobrevive gracias a Escudo Sidhe.`);
                      }
                      const banishAtk =
                        shouldBanishAllyOnDestroy(activeAttacker) ||
                        (!blockerIsIndestructible && shouldBanishDestroyerOfAlly(activeBlocker));
                      destroyCpuAttacker(activeAttacker, banishAtk);
                      if (shouldBanishDestroyerOfAlly(activeAttacker)) {
                        const blkOwnerIsPlayer = blockerOriginalOwner === 'player';
                        const wyvRes = banishCardThatDestroyedWyvern({
                          destroyerKind: 'ally',
                          destroyerAlly: activeBlocker,
                          destroyerOwnerState: blkOwnerIsPlayer ? nextPlayerState : nextCpuState,
                          otherState: blkOwnerIsPlayer ? nextCpuState : nextPlayerState,
                        });
                        nextPlayerState = blkOwnerIsPlayer ? wyvRes.updatedOwner : wyvRes.updatedOther;
                        nextCpuState = blkOwnerIsPlayer ? wyvRes.updatedOther : wyvRes.updatedOwner;
                        wyvRes.logMessages.forEach((m) => addLog(m));
                      }
                    } else {
                      dmgForAtk = 0;
                      const banishAtk = shouldBanishAllyOnDestroy(activeAttacker);
                      addLog(
                        `🛡️ Tu defensor "${activeBlocker.card.name}" superó al atacante ("${activeAttacker.card.name}" es ${
                          banishAtk ? 'desterrada a la Zona de Destierro' : 'destruido'
                        }).`
                      );
                      destroyCpuAttacker(activeAttacker, banishAtk);
                      if (shouldBanishDestroyerOfAlly(activeAttacker)) {
                        const blkOwnerIsPlayer = activeBlocker.forcedBlockOriginalOwner !== 'cpu';
                        const wyvRes = banishCardThatDestroyedWyvern({
                          destroyerKind: 'ally',
                          destroyerAlly: activeBlocker,
                          destroyerOwnerState: blkOwnerIsPlayer ? nextPlayerState : nextCpuState,
                          otherState: blkOwnerIsPlayer ? nextCpuState : nextPlayerState,
                        });
                        nextPlayerState = blkOwnerIsPlayer ? wyvRes.updatedOwner : wyvRes.updatedOther;
                        nextCpuState = blkOwnerIsPlayer ? wyvRes.updatedOther : wyvRes.updatedOwner;
                        wyvRes.logMessages.forEach((m) => addLog(m));
                      }
                    }
                  } else {
                    if (chosenBlockerId && chosenBlocker) {
                      addLog(`⚡ Tu bloqueador "${chosenBlocker.card.name}" fue removido durante la Guerra de Talismanes -> Ataque de "${activeAttacker.card.name}" (${activeAttacker.currentStrength} F) impacta directo.`);
                    } else {
                      addLog(`⚡ "${activeAttacker.card.name}" (${activeAttacker.currentStrength} F) ataca sin bloqueo -> Impacta directo al Mazo Castillo.`);
                    }
                  }

                  if (dmgForAtk > 0) {
                    totalUnblockedDamage += dmgForAtk;
                    attackersDealingDamage.push({ atk: activeAttacker, damage: dmgForAtk });
                  }
                }

                if (combatDamagePrevented || banishedCodexNow) {
                  totalUnblockedDamage = 0;
                  addLog(`🌌 ¡Codex Artúricus protegió tu reino! Todo el daño de combate se redujo a 0.`);
                } else if (totalUnblockedDamage > 0) {
                  soundFx.playDamage();
                  const milled = nextPlayerState.castillo.slice(0, totalUnblockedDamage);
                  nextPlayerState = {
                    ...nextPlayerState,
                    castillo: nextPlayerState.castillo.slice(totalUnblockedDamage),
                    cementerio: [...nextPlayerState.cementerio, ...milled],
                  };
                  addLog(`💔 El ataque rival te inflige ${totalUnblockedDamage} de Daño al Mazo Castillo.`);

                  attackersDealingDamage.forEach(({ atk: dmgAtk, damage }) => {
                    const combatTrigRes = executeCombatDamageAbilities(dmgAtk, damage, nextCpuState, nextPlayerState, true);
                    if (combatTrigRes.logMessages.length > 0) {
                      combatTrigRes.logMessages.forEach((msg) => addLog(msg));
                      nextCpuState = combatTrigRes.updatedAttackerOwner;
                      nextPlayerState = combatTrigRes.updatedDefender;
                    }
                    if (combatTrigRes.pendingDiscard && !combatLeavingPlayDiscard) {
                      combatLeavingPlayDiscard = combatTrigRes.pendingDiscard;
                    }
                  });
                }

                const finalPlayer = recalculateContinuousAuras(nextPlayerState, nextCpuState);
                const finalCpu = recalculateContinuousAuras(nextCpuState, nextPlayerState);
                setPlayer(finalPlayer);
                playerRef.current = finalPlayer;
                setCpu(finalCpu);
                cpuRef.current = finalCpu;

                const finishOrRespondDamage = (pState: PlayerState, cState: PlayerState) => {
                  const hasAffordableAliento =
                    totalUnblockedDamage > 0 &&
                    pState.castillo.length > 0 &&
                    pState.mano.some(
                      (c) =>
                        isAtaqueDeAlientoCard(c) &&
                        getEligibleGoldCards(pState.oroCards, c).length >= c.cost
                    );
                  if (hasAffordableAliento) {
                    triggerResponseWindow(
                      'PRE_ASIGNACION_DANO',
                      '¡Daño de Combate Resuelto! (DAR 5.3.4)',
                      `Se resolvió el daño tras la defensa y recibiste ${totalUnblockedDamage} de daño en tu Mazo Castillo. Puedes jugar "Ataque de Aliento" para que el Rival reciba el mismo daño (${totalUnblockedDamage}):`,
                      activeAttackers[0]?.card || attacker.card,
                      () => {
                        setIsProcessingStep(false);
                        setTimeout(() => {
                          executeFaseFinal('cpu', playerRef.current || pState, cpuRef.current || cState);
                        }, 600);
                      },
                      () => {
                        setIsProcessingStep(false);
                        setTimeout(() => {
                          executeFaseFinal('cpu', playerRef.current || pState, cpuRef.current || cState);
                        }, 600);
                      },
                      totalUnblockedDamage
                    );
                    return;
                  }
                  setTimeout(() => {
                    executeFaseFinal('cpu', pState, cState);
                    setIsProcessingStep(false);
                  }, 1500);
                };

                const afterCombatSaves = (pPost: PlayerState, cPost: PlayerState) => {
                  if (combatLeavingPlayChoice) {
                    setDecisionState({
                      isOpen: true,
                      choiceInfo: combatLeavingPlayChoice,
                      pendingPlayerState: pPost,
                      pendingCpuState: cPost,
                      onComplete: (updatedP, updatedC) => {
                        finishOrRespondDamage(updatedP, updatedC);
                      },
                    });
                  } else if (combatLeavingPlayDiscard) {
                    setDiscardPickerState({
                      isOpen: true,
                      title: 'DESCARTAR DE TU MANO',
                      subtitle: combatLeavingPlayDiscard.reason,
                      filterLabel: `Selecciona ${combatLeavingPlayDiscard.count || 1} carta(s) para enviar al Cementerio`,
                      cards: pPost.mano,
                      maxSelect: combatLeavingPlayDiscard.count || 1,
                      discardInfo: combatLeavingPlayDiscard,
                      onComplete: (updatedP, updatedC) => {
                        finishOrRespondDamage(updatedP, updatedC);
                      },
                    });
                  } else {
                    finishOrRespondDamage(pPost, cPost);
                  }
                };

                if (combatDestroyCandidates.length > 0 || combatReorderReq) {
                  runDestroyedSavesAndTriggers(
                    combatDestroyCandidates,
                    finalPlayer,
                    finalCpu,
                    combatReorderReq,
                    afterCombatSaves
                  );
                } else {
                  afterCombatSaves(finalPlayer, finalCpu);
                }
              };

              const proceedWithDamageAssignment = (finalBlockMap: Record<string, string> = {}) => {
                const liveCpuAttackers = (cpuRef.current || curCpu).lineaAtaque || [attacker];
                const totalIncomingF = liveCpuAttackers.reduce((s, a) => s + a.currentStrength, 0);
                const canUseCodexNow =
                  playerHasCodex &&
                  !areGoldAbilitiesDisabled(playerRef.current || player, cpuRef.current || curCpu) &&
                  (playerRef.current || player).oroCards.some((o) => o.name.toUpperCase().includes('CODEX'));
                if (canUseCodexNow) {
                  setCodexPromptState({
                    isOpen: true,
                    pendingAttackerStrength: totalIncomingF,
                    pendingAttackerName: liveCpuAttackers.map((a) => a.card.name).join(', '),
                    onConfirmBanish: () => {
                      setCodexPromptState(null);
                      soundFx.playShieldBlock();
                      setCombatDamagePrevented(true);
                      setPlayer((prev) => {
                        const codexCard = prev.oroCards.find((o) =>
                          o.name.toUpperCase().includes('CODEX')
                        );
                        const remainingGold = prev.oroCards.filter(
                          (o) => !o.name.toUpperCase().includes('CODEX')
                        );
                        return {
                          ...prev,
                          oroCards: remainingGold,
                          reservaOro: remainingGold.length,
                          destierro: codexCard ? [...prev.destierro, codexCard] : prev.destierro,
                        };
                      });
                      addLog('🌌 ¡Activaste y desterraste Codex Artúricus! Todo el daño de combate se reduce a 0.');
                      resolveCombatDamage(finalBlockMap, true);
                    },
                    onDecline: () => {
                      setCodexPromptState(null);
                      resolveCombatDamage(finalBlockMap, false);
                    },
                  });
                } else {
                  setTimeout(() => {
                    resolveCombatDamage(finalBlockMap, false);
                  }, 800);
                }
              };

              // Step 5.3.1->5.3.2: Offer POST_DECLARAR_ATAQUE if player holds Cuatro Fuertes Vientos / Tótem Maldito / attack-response talisman, then Declaración de Bloqueo
              setTimeout(() => {
                const startCpuTalismanWar = (finalBlockMap: Record<string, string> = {}) => {
                  const resetP = { ...(playerRef.current || player), talismansPlayedInWarThisTurn: 0 };
                  const resetC = { ...(cpuRef.current || curCpu), talismansPlayedInWarThisTurn: 0 };
                  playerRef.current = resetP;
                  cpuRef.current = resetC;
                  setPlayer(resetP);
                  setCpu(resetC);

                  const liveAttackers = resetC.lineaAtaque || [attacker];
                  setPhase('GUERRA_TALISMANES');
                  setTalismansPriority('defender');
                  setTalismansConsecutivePasses(0);
                  addLog('📜 Paso de Guerra de Talismanes (DAR 5.3.3): Como Defensor, tienes la prioridad inicial para jugar Talismanes o pasar.');
                  setPendingCpuCombatResolution(() => () => proceedWithDamageAssignment(finalBlockMap));

                  consultTalismanWarBanishes(() => {
                    const latestP = playerRef.current || player;
                    const latestC = cpuRef.current || curCpu;
                    const remainingActions = getAvailableResponseActions(
                      'INICIO_GUERRA_TALISMANES',
                      latestP,
                      latestC,
                      liveAttackers[0]?.card || attacker.card,
                      'GUERRA_TALISMANES',
                      abilitiesUsedThisTurn
                    );
                    if (remainingActions.length > 0) {
                      const summaryText = liveAttackers
                        .map((atk) => {
                          const bId = finalBlockMap[atk.instanceId];
                          const bAlly = bId ? latestP.lineaDefensa.find((d) => d.instanceId === bId) : undefined;
                          return `"${atk.card.name}" (${atk.currentStrength} F)${
                            bAlly ? ` bloqueado por "${bAlly.card.name}" (${bAlly.currentStrength} F)` : ' sin bloqueo'
                          }`;
                        })
                        .join(' + ');
                      triggerResponseWindow(
                        'INICIO_GUERRA_TALISMANES',
                        'Guerra de Talismanes (DAR 5.3.3)',
                        `El Rival ataca con ${summaryText}. Como Defensor, tienes la prioridad inicial para jugar un Talismán de tu mano o ceder prioridad.`,
                        liveAttackers[0]?.card || attacker.card,
                        () => {
                          handlePassPriority();
                        },
                        () => {
                          // Mantener abierta la Guerra de Talismanes para poder jugar múltiples Talismanes
                        }
                      );
                    } else {
                      setTimeout(() => {
                        handlePassPriority();
                      }, 500);
                    }
                  });
                };

                const proceedToPlayerBlockDeclaration = (initialBlockMap: Record<string, string> = {}) => {
                  const activeCpuAttackers = (cpuRef.current || curCpu).lineaAtaque || [attacker];
                  if (activeCpuAttackers.length === 0) {
                    executeFaseFinal('cpu', playerRef.current || player, cpuRef.current || curCpu);
                    setIsProcessingStep(false);
                    return;
                  }
                  setPhase('DECLARACION_BLOQUEO');
                  addLog('🛡️ Declaración de Bloqueo (DAR 5.3.2): Como defensor, elige con qué Aliado bloquear o si dejas pasar el daño.');

                  const currentDefenders = (playerRef.current || player).lineaDefensa;
                  const restrictedDefenders = currentDefenders.filter((a) => a.cannotDefend);
                  if (restrictedDefenders.length > 0) {
                    restrictedDefenders.forEach((b) => {
                      addLog(`🚫 Tu "${b.card.name}" no puede defender ni bloquear este turno (afectado por Talismán/Efecto).`);
                    });
                  }

                  const blockMap: Record<string, string> = { ...initialBlockMap };
                  const usedCounts: Record<string, number> = {};
                  Object.values(blockMap).forEach((bId) => {
                    usedCounts[bId] = (usedCounts[bId] || 0) + 1;
                  });

                  const assignStep = (idx: number) => {
                    if (idx >= activeCpuAttackers.length) {
                      setBlockAssignments(blockMap);
                      startCpuTalismanWar(blockMap);
                      return;
                    }
                    const curAtk = activeCpuAttackers[idx];
                    if (blockMap[curAtk.instanceId]) {
                      assignStep(idx + 1);
                      return;
                    }

                    const liveDefenders = (playerRef.current || player).lineaDefensa;
                    const eligibleForAtk = liveDefenders.filter(
                      (a) =>
                        !a.cannotDefend &&
                        (!curAtk.unblockable || a.canBlockUnblockableThisTurn) &&
                        (usedCounts[a.instanceId] || 0) < getAllyBlockLimit(a)
                    );

                    if (isDragonDeBronceCard(curAtk.card) && !curAtk.abilityNegatedThisTurn && eligibleForAtk.length > 0) {
                      const forcedByCpu = pickSmartDragonDeBronceBlockerForCpu(
                        curAtk,
                        playerRef.current || player,
                        effectiveDifficulty,
                        usedCounts
                      );
                      if (forcedByCpu) {
                        blockMap[curAtk.instanceId] = forcedByCpu.instanceId;
                        usedCounts[forcedByCpu.instanceId] = (usedCounts[forcedByCpu.instanceId] || 0) + 1;
                        setBlockAssignments({ ...blockMap });
                        addLog(
                          `🐉 Dragón de Bronce (Rival): El oponente elige a tu "${forcedByCpu.card.name}" (${forcedByCpu.currentStrength} F) para bloquear obligatoriamente a "${curAtk.card.name}".`
                        );
                        assignStep(idx + 1);
                        return;
                      }
                    }

                    if (eligibleForAtk.length > 0) {
                      setPlayerBlockPromptState({
                        isOpen: true,
                        attacker: curAtk,
                        eligibleBlockers: eligibleForAtk,
                        onSelectBlocker: (blocker) => {
                          setPlayerBlockPromptState(null);
                          blockMap[curAtk.instanceId] = blocker.instanceId;
                          usedCounts[blocker.instanceId] = (usedCounts[blocker.instanceId] || 0) + 1;
                          setBlockAssignments({ ...blockMap });
                          assignStep(idx + 1);
                        },
                        onLetDamagePass: () => {
                          setPlayerBlockPromptState(null);
                          assignStep(idx + 1);
                        },
                      });
                    } else {
                      if (curAtk.unblockable && liveDefenders.length > 0) {
                        addLog(`💨 El atacante rival "${curAtk.card.name}" es Imbloqueable y ninguno de tus Aliados puede bloquearlo.`);
                      } else if (liveDefenders.length > 0) {
                        addLog(`⚠️ Sin defensores habilitados disponibles para bloquear a "${curAtk.card.name}".`);
                      } else {
                        addLog(`⚠️ No tienes Aliados en tu Línea de Defensa para bloquear a "${curAtk.card.name}".`);
                      }
                      assignStep(idx + 1);
                    }
                  };

                  assignStep(0);
                };

                const playerAttackResponses = getAvailableResponseActions(
                  'POST_DECLARAR_ATAQUE',
                  playerRef.current || player,
                  cpuRef.current || curCpu,
                  attacker.card,
                  'DECLARACION_ATAQUE',
                  abilitiesUsedThisTurn
                ).filter(
                  (a) =>
                    a.canAfford &&
                    (isCuatroFuertesVientosCard(a.card) ||
                      isSerIncorporeoCard(a.card) ||
                      a.card.name.toUpperCase().includes('MALDITO') ||
                      a.card.name.toUpperCase().includes('CONGELAR') ||
                      a.card.name.toUpperCase().includes('LEPRECHAUN'))
                );

                if (playerAttackResponses.length > 0) {
                  triggerResponseWindow(
                    'POST_DECLARAR_ATAQUE',
                    '¡Ataque Rival Declarado! (DAR 5.3.1)',
                    `El Rival declara ataque con "${attacker.card.name}" (${attacker.currentStrength} F). Puedes responder al ataque antes de asignar bloqueos:`,
                    attacker.card,
                    () => {
                      proceedToPlayerBlockDeclaration();
                    },
                    (_annulled, _shuffled, forcedBlocker) => {
                      const latestCpu = cpuRef.current || curCpu;
                      const stillAttacking = latestCpu.lineaAtaque || [];
                      if (stillAttacking.length === 0) {
                        addLog(`⚔️ Los atacantes rivales fueron removidos en respuesta al ataque. ¡Ataque cancelado!`);
                        setTimeout(() => {
                          executeFaseFinal('cpu', playerRef.current, cpuRef.current);
                          setIsProcessingStep(false);
                        }, 900);
                      } else if (forcedBlocker) {
                        const targetAtk = stillAttacking.find((a) => a.instanceId === attacker.instanceId) || stillAttacking[0];
                        addLog(
                          `🗿 Tótem Maldito: "${forcedBlocker.card.name}" (${forcedBlocker.currentStrength} F) bloquea obligatoriamente el ataque de "${targetAtk.card.name}".`
                        );
                        proceedToPlayerBlockDeclaration({ [targetAtk.instanceId]: forcedBlocker.instanceId });
                      } else {
                        proceedToPlayerBlockDeclaration();
                      }
                    }
                  );
                } else {
                  proceedToPlayerBlockDeclaration();
                }
              }, 1000);

    // Tótem de Runas Élficas (Rival #63): En respuesta a declarar su ataque, elige 1 Aliado de la Defensa del Jugador para atacar junto a sus Aliados
    const cpuAttackers: AllyInPlay[] = [attacker];
    const cpuRunasTotem = curCpu.lineaApoyo.find(
      (s) =>
        !s.abilityNegatedThisTurn &&
        isTotemDeRunasElficasCard(s.card) &&
        (abilitiesUsedThisTurn[s.instanceId] || 0) < 1
    );
    const liveHumanForRunas = playerRef.current || player;
    if (cpuRunasTotem && liveHumanForRunas.lineaDefensa.length > 0) {
      const sortedHumanDef = [...liveHumanForRunas.lineaDefensa].sort((a, b) => {
        const blockDiff = (a.cannotDefend ? 1 : 0) - (b.cannotDefend ? 1 : 0);
        if (blockDiff !== 0) return blockDiff;
        return b.currentStrength - a.currentStrength;
      });
      const stolenAlly = sortedHumanDef[0];
      if (stolenAlly) {
        const nextHumanAfterRunas = recalculateContinuousAuras(
          {
            ...liveHumanForRunas,
            lineaDefensa: liveHumanForRunas.lineaDefensa.filter((a) => a.instanceId !== stolenAlly.instanceId),
          },
          curCpu
        );
        playerRef.current = nextHumanAfterRunas;
        setPlayer(nextHumanAfterRunas);
        setAbilitiesUsedThisTurn((prev) => ({ ...prev, [cpuRunasTotem.instanceId]: 1 }));
        cpuAttackers.push({
          ...stolenAlly,
          exhausted: false,
          hasAttackedThisTurn: true,
          forcedAttackOriginalOwner: 'player',
        });
        addLog(
          `🤖🗿 Tótem de Runas Élficas (Rival): En respuesta a declarar su ataque, elige a tu "${stolenAlly.card.name}" (${stolenAlly.currentStrength} F) para que ataque junto a sus Aliados!`
        );
      }
    }

    const cpuLothSoloAttacker =
      cpuAttackers.length === 1 && isLothCard(attacker.card) && !attacker.abilityNegatedThisTurn;
    const nextCpu = recalculateContinuousAuras(
      {
        ...curCpu,
        castillo: nextCpuCastillo,
        cementerio: nextCpuCementerio,
        lineaDefensa: remainingDef,
        lineaAtaque: cpuAttackers,
        talismansBlockedThisTurn: cpuLothSoloAttacker ? true : curCpu.talismansBlockedThisTurn,
      },
      playerRef.current
    );
    if (cpuLothSoloAttacker) {
      addLog('⚔️ Loth es el único Aliado declarado atacante por el Rival: ¡Nadie puede jugar Talismanes hasta el final del turno!');
    }
    setCpu(nextCpu);
    cpuRef.current = nextCpu;
  };

  // Phase badge color
  const getPhaseBadge = (p: TurnPhase) => {
    switch (p) {
      case 'AGRUPACION':
        return { label: '5.1 Agrupación', bg: 'bg-blue-600' };
      case 'VIGILIA':
        return { label: '5.2 Vigilia', bg: 'bg-emerald-600' };
      case 'DECLARACION_ATAQUE':
        return { label: '5.3.1 Declaración de Ataque', bg: 'bg-amber-600' };
      case 'DECLARACION_BLOQUEO':
        return { label: '5.3.2 Declaración de Bloqueo', bg: 'bg-indigo-600' };
      case 'GUERRA_TALISMANES':
        return { label: '5.3.3 Guerra de Talismanes', bg: 'bg-purple-600 animate-pulse' };
      case 'ASIGNACION_DANO':
        return { label: '5.3.4 Asignación de Daño', bg: 'bg-red-600' };
      case 'FASE_FINAL':
        return { label: '5.4 Fase Final', bg: 'bg-neutral-700' };
      case 'FINAL_TURNO':
        return { label: '5.5 Final del Turno', bg: 'bg-neutral-800' };
    }
  };

  const badge = getPhaseBadge(phase);

  return (
    <div className="relative min-h-screen lg:h-screen lg:overflow-hidden bg-[#0b0c10] text-neutral-100 flex flex-col select-none">
      {/* Background Ambience */}
      <div className="absolute inset-0 pointer-events-none opacity-20 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]" />

      {/* Top Banner: Turn info, Phase, Actions & Rules (pl-[96px] reserves space for floating TopBar Menú button) */}
      <div className="relative z-30 shrink-0 pl-[96px] pr-2.5 py-1 bg-neutral-900/95 border-b border-neutral-800 backdrop-blur-md flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 shadow-lg">
        {/* Left Section: Turn & Phase */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {campaignStage && (
            <>
              <span className="text-[11px] font-cinzel font-bold text-amber-300 truncate max-w-[140px]">
                {campaignStage.title}
              </span>
              <span className="text-neutral-600">·</span>
            </>
          )}
          <span className="text-[11px] font-cinzel font-bold text-amber-400 whitespace-nowrap">
            T{turn}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[10.5px] font-cinzel font-bold text-white shadow-xs whitespace-nowrap ${
              activePlayer === 'player' ? 'bg-amber-600' : 'bg-red-700'
            }`}
          >
            {activePlayer === 'player' ? 'Tu Turno' : 'Rival'}
          </span>
          <span className={`px-2 py-0.5 rounded text-[10.5px] font-cinzel font-semibold text-white whitespace-nowrap ${badge.bg}`}>
            {badge.label}
          </span>

          <button
            onClick={() => setShowFieldInspector(true)}
            className="px-2 py-0.5 rounded bg-amber-900/60 hover:bg-amber-800 text-amber-200 border border-amber-600/70 text-[11px] font-cinzel font-bold transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Revisar cartas en juego y armas equipadas de ambos jugadores"
          >
            <span>🔍</span> Campo
          </button>

          <button
            onClick={() => setShowRulesModal(true)}
            className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-[11px] font-medium border border-amber-600/40 transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Consultar Reglamento Oficial D.A.R. 1.0"
          >
            <span>📜</span> Reglas
          </button>

          <button
            onClick={() => setShowAuditModal(true)}
            className="hidden xl:flex px-2 py-0.5 rounded bg-amber-950/70 hover:bg-amber-900 text-amber-200 border border-amber-500/50 text-[11px] font-cinzel font-bold transition-all items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Ver auditoría de ejecución de habilidades en las 236 cartas canónicas"
          >
            <span>📊</span> Auditoría
          </button>

          <button
            onClick={() => setShowLogDrawer(!showLogDrawer)}
            className="lg:hidden px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[11px] font-medium border border-neutral-700 transition-colors flex items-center gap-1"
          >
            <span>📜</span> Registro ({logs.length})
          </button>
        </div>

        {/* Center Section: Mat Switcher (Dual Cara a Cara | Solo Jugador | Solo Rival) */}
        <div className="flex items-center bg-black/70 p-0.5 rounded-lg border border-neutral-700 shadow-inner shrink-0">
          <button
            onClick={() => {
              soundFx.playCardFlick();
              setViewMode('dual');
            }}
            className={`px-2 py-0.5 text-[11px] font-cinzel font-bold rounded-md transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              viewMode === 'dual'
                ? 'bg-gradient-to-r from-amber-600 to-red-600 text-white shadow-sm font-black'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="Ver los 2 tapetes cara a cara al mismo tiempo"
          >
            <span>⚔️</span> Ambos
          </button>
          <button
            onClick={() => {
              soundFx.playCardFlick();
              setViewMode('player');
            }}
            className={`px-2 py-0.5 text-[11px] font-cinzel font-bold rounded-md transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              viewMode === 'player'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="Ver solo tu tapete"
          >
            <span>🛡️</span> Tu Tapete
          </button>
          <button
            onClick={() => {
              soundFx.playCardFlick();
              setViewMode('cpu');
            }}
            className={`px-2 py-0.5 text-[11px] font-cinzel font-bold rounded-md transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              viewMode === 'cpu'
                ? 'bg-red-700 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="Ver solo el tapete del rival"
          >
            <span>👹</span> Rival
          </button>
        </div>

        {/* Right Section: Phase Actions */}
        <div className="flex items-center gap-2">
          {activePlayer === 'player' && phase === 'AGRUPACION' && (
            <button
              onClick={() => executeAgrupacion('player')}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold font-cinzel animate-pulse shadow-md"
            >
              🔄 Agrupar y Pasar a Vigilia
            </button>
          )}

          {activePlayer === 'player' && phase === 'VIGILIA' && (
            <>
              <button
                onClick={handleStartAttackDeclaration}
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white text-xs font-bold font-cinzel transition-all shadow-md shadow-amber-950 flex items-center gap-1"
              >
                <span>⚔️</span> Declarar Ataque (5.3)
              </button>
              <button
                onClick={() => {
                  const mandatory = player.lineaDefensa.filter((a) =>
                    isMandatoryAttacker(a, player, cpu)
                  );
                  if (mandatory.length > 0) {
                    notify(
                      `⚔️ Ataque Obligatorio: ${mandatory.map((a) => `"${a.card.name}"`).join(', ')} porta un Arma y debe atacar este turno. Pulsa "Declarar Ataque (5.3)".`
                    );
                    return;
                  }
                  executeFaseFinal('player', player, cpu);
                }}
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium transition-colors"
              >
                ⏭️ Pasar Turno (DAR 5.4)
              </button>
            </>
          )}

          {activePlayer === 'player' && phase === 'DECLARACION_ATAQUE' && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleConfirmAttackDeclaration}
                disabled={selectedAttackerIds.length === 0}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold font-cinzel transition-colors disabled:opacity-50 shadow-md flex items-center gap-1"
              >
                <span>💥</span> Confirmar Ataque ({selectedAttackerIds.length})
              </button>
              <button
                onClick={() => setPhase('VIGILIA')}
                className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300"
              >
                Cancelar
              </button>
            </div>
          )}

          {phase === 'GUERRA_TALISMANES' && (
            <button
              onClick={handlePassPriority}
              className="px-3.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-600 text-white text-xs font-bold font-cinzel shadow-md flex items-center gap-1.5"
            >
              <span>✋</span> Ceder Prioridad (DAR 6.7)
            </button>
          )}

          {activePlayer === 'cpu' && phase === 'VIGILIA' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-amber-300 font-cinzel animate-pulse flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900/80 border border-amber-500/30">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
                Turno Rival (Vigilia) — Puedes jugar Talismanes
              </span>
              <button
                onClick={() => {
                  addLog('⏩ Continuando el turno del Rival hacia la Fase de Batalla...');
                  if (executeCpuAttackPhaseRef.current) {
                    executeCpuAttackPhaseRef.current();
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-cinzel transition-colors border border-neutral-700 flex items-center gap-1 cursor-pointer"
                title="Continuar el turno del rival si no vas a jugar más Talismanes"
              >
                <span>⏩</span> Continuar Turno Rival
              </button>
            </div>
          )}

          {onGoToMultiplayer && (
            <button
              onClick={onGoToMultiplayer}
              className="px-2.5 py-1.5 rounded bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>🌐 Online</span>
            </button>
          )}

          <button
            onClick={onExitDuel}
            className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white text-xs"
          >
            Salir
          </button>
        </div>
      </div>

      {/* WEAPON TARGETING PROMPT OVERLAY (Floating so board layout stays 100vh locked) */}
      {assigningWeaponCard && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-2xl p-2.5 rounded-xl bg-gradient-to-r from-amber-950/95 via-amber-900/95 to-amber-950/95 border-2 border-amber-400 text-amber-100 flex items-center justify-between gap-3 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl animate-bounce shrink-0">🗡️</span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-xs font-cinzel font-bold text-amber-200 truncate">
                  ASIGNAR ARMA: "{assigningWeaponCard.name}"
                </h4>
                {assigningWeaponCard.strength > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-600 text-white font-mono text-[10px] font-bold">
                    +{assigningWeaponCard.strength} F
                  </span>
                )}
                <span className="px-1.5 py-0.2 rounded bg-neutral-900 text-amber-400 text-[10px] font-mono border border-amber-500/50">
                  {(assigningWeaponCard as any).freeCost ? '0 Oro' : `${assigningWeaponCard.cost} Oro`}
                </span>
              </div>
              <p className="text-[11px] text-emerald-300 font-semibold truncate">
                👉 Haz clic sobre un Aliado compatible (halo verde) para equiparla.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              soundFx.playCardFlick();
              setAssigningWeaponCard(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-amber-400 border border-amber-500 text-xs font-semibold shrink-0 cursor-pointer"
          >
            ✕ Cancelar
          </button>
        </div>
      )}

      {/* Floating Notice Banner */}
      {gameAlert && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-lg bg-amber-950/95 border border-amber-500 text-amber-200 text-xs font-medium flex items-center justify-between shadow-2xl backdrop-blur-md">
          <span>⚠️ {gameAlert}</span>
          <button onClick={() => setGameAlert(null)} className="text-amber-400 hover:text-white ml-3 cursor-pointer">✕</button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MAIN WORKSPACE: FULL-VIEWPORT PLAYMATS + HAND (LEFT) & LOGS (RIGHT)       */}
      {/* ========================================================================= */}
      <div className="relative z-10 flex-1 min-h-0 flex gap-1.5 p-1 lg:p-1.5 w-full">
        {/* LEFT COLUMN: PLAYMATS + HAND */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1">
          <div className="flex-1 min-h-0 flex flex-col">
            {/* DUAL VIEW: Both tapetes face-to-face simultaneously */}
            {viewMode === "dual" && (
              <div className="flex-1 min-h-0 flex flex-col gap-1">
                {/* 1. TOP TAPETE: Rival (CPU) - Gira 180° vista mesa real */}
                <div className="flex-1 min-h-0">
            <PlaymatBoard
              owner="cpu"
              state={cpu}
              rivalState={player}
              isPlayer={false}
              activePlayer={activePlayer}
              phase={phase}
              deckName={currentCpuDeckName}
              isDualView={true}
              hideHeader={true}
              rotated180={true}
              externalRotated180={rivalRotated180}
              externalCardsUpright={rivalCardsUpright}
              selectedAttackerIds={selectedAttackerIds}
              blockAssignments={blockAssignments}
              abilitiesUsedThisTurn={abilitiesUsedThisTurn}
              assigningWeaponCard={assigningWeaponCard}
              talismansPriority={talismansPriority}
              goldAbilitiesDisabled={areGoldAbilitiesDisabled(player, cpu)}
              canActivateGuerraAbilities={
                phase === 'GUERRA_TALISMANES' &&
                ((activePlayer === 'player' && talismansPriority === 'attacker') ||
                  (activePlayer === 'cpu' && talismansPriority === 'defender'))
              }
              playerOroJugadoEsteTurno={player.oroJugadoEsteTurno}
              onOpenCardDetail={openCardDetail}
              onOpenGraveyard={(title, cards) => setGraveyardViewer({ title, cards, isPlayerCementerio: true })}
              onOpenBanish={(title, cards) => setGraveyardViewer({ title, cards })}
              onActivateAbility={(card, instanceId, allyInstanceId) =>
                handleActivateInPlayAbility(card, instanceId, allyInstanceId)
              }
              onAssignWeaponTarget={handleAssignWeaponToAlly}
              onToggleAttacker={toggleSelectAttacker}
              onChangeCpuDeckClick={() => setShowCpuDeckModal(true)}
              onOpenFieldInspector={() => setShowFieldInspector(true)}
            />

            </div>

            {/* Central Battle Confrontation Divider + Unified HUD */}
            <div className="relative shrink-0 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-red-950/90 via-neutral-900 to-amber-950/90 border border-neutral-700/80 flex items-center justify-between gap-2 text-[10.5px] backdrop-blur-md shadow-md">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-cinzel font-bold text-red-400">👹 Rival</span>
                <span className="text-[10px] font-mono text-neutral-300 tabular-nums">
                  🏰<strong className="text-amber-400">{cpu.castillo.length}</strong> · 🎴<strong className="text-amber-300">{cpu.mano.length}</strong> · 🪙<strong className="text-amber-400">{cpu.reservaOro}</strong>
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
              </div>

              <div className="flex items-center gap-2 text-[11px] font-cinzel text-neutral-300 flex-wrap justify-center">
                {phase === "DECLARACION_ATAQUE" && (
                  <span className="text-amber-400 font-bold animate-pulse">
                    ⚔️ Selecciona atacantes en tu Línea de Defensa abajo y confirma ataque
                  </span>
                )}
                {phase === "DECLARACION_BLOQUEO" && (
                  <span className="text-indigo-400 font-bold">
                    🛡️ El Rival está asignando bloqueadores
                  </span>
                )}
                {phase === "GUERRA_TALISMANES" && (
                  <span className="text-purple-400 font-bold animate-pulse">
                    📜 Guerra de Talismanes (Prioridad: {
                      activePlayer === 'player'
                        ? (talismansPriority === 'defender' ? 'Rival (Defensor)' : 'Tú (Atacante)')
                        : (talismansPriority === 'defender' ? 'Tú (Defensor)' : 'Rival (Atacante)')
                    })
                  </span>
                )}
                {phase === "VIGILIA" && (
                  <span className="text-neutral-400">
                    Fase de Vigilia · Juega Oros, Aliados, Armas o Tótems
                  </span>
                )}
                {phase === "AGRUPACION" && (
                  <span className="text-blue-400 font-bold">
                    Fase de Agrupación · Pulsa "Agrupar" para comenzar
                  </span>
                )}
                {areTalismansBlockedThisTurn(player, cpu) && (
                  <span className="px-2 py-0.5 rounded bg-rose-950/90 border border-rose-500/60 text-rose-300 text-[10px] font-bold">
                    🚫 Sir Gawein o Loth: Talismanes bloqueados este turno
                  </span>
                )}
                {phase === 'GUERRA_TALISMANES' && isTotemDeFeInPlay(player, cpu) && (
                  <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/60 text-amber-200 text-[10px] font-bold">
                    ✝️ Tótem de Fe: Máx. 1 Talismán/jugador ({player.talismansPlayedInWarThisTurn || 0}/1)
                  </span>
                )}
                {(player.dragonsImmuneToTalismansThisTurn || cpu.dragonsImmuneToTalismansThisTurn) && (
                  <span className="px-2 py-0.5 rounded bg-cyan-950/90 border border-cyan-500/60 text-cyan-300 text-[10px] font-bold">
                    🌊 Dragón del Agua: Dragones inmunes a Talismanes
                  </span>
                )}
                {((player.revealHandTurnsRemaining || 0) > 0 || (cpu.revealHandTurnsRemaining || 0) > 0) && (
                  <span className="px-2 py-0.5 rounded bg-indigo-950/90 border border-indigo-500/60 text-indigo-200 text-[10px] font-bold">
                    👁️ Gwyllion: Manos reveladas ({Math.max(player.revealHandTurnsRemaining || 0, cpu.revealHandTurnsRemaining || 0)} turno(s))
                  </span>
                )}
                {areGoldAbilitiesDisabled(player, cpu) && (
                  <span className="px-2 py-0.5 rounded bg-stone-900/95 border border-stone-500/60 text-stone-200 text-[10px] font-bold">
                    🪨 Stonehage: Oros sin habilidad
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-mono text-neutral-300 tabular-nums hidden md:inline">
                  🛡️ <strong className="font-cinzel text-amber-400">Tú</strong> · 🏰<strong className="text-amber-400">{player.castillo.length}</strong> · 🪙<strong className="text-amber-400">{player.reservaOro}</strong>
                </span>
                <button
                  onClick={() => setShowCpuDeckModal(true)}
                  className="px-2 py-0.2 rounded bg-red-950/80 hover:bg-red-900 text-red-300 border border-red-700/60 text-[10px] font-cinzel font-bold transition-colors cursor-pointer whitespace-nowrap"
                  title="Cambiar mazo asignado al CPU"
                >
                  🤖 Mazo Rival
                </button>
              </div>
            </div>

            {/* 2. BOTTOM TAPETE: Player (Tú) */}
            <div className="flex-1 min-h-0">
              <PlaymatBoard
                owner="player"
                state={player}
                rivalState={cpu}
                isPlayer={true}
                activePlayer={activePlayer}
                phase={phase}
                deckName={playerDeckName}
                isDualView={true}
                hideHeader={true}
                playmatId={playerPlaymatId}
                cardBackId={playerCardBackId}
                selectedAttackerIds={selectedAttackerIds}
                blockAssignments={blockAssignments}
                abilitiesUsedThisTurn={abilitiesUsedThisTurn}
                assigningWeaponCard={assigningWeaponCard}
                talismansPriority={talismansPriority}
                goldAbilitiesDisabled={areGoldAbilitiesDisabled(player, cpu)}
                canActivateGuerraAbilities={
                  phase === 'GUERRA_TALISMANES' &&
                  ((activePlayer === 'player' && talismansPriority === 'attacker') ||
                    (activePlayer === 'cpu' && talismansPriority === 'defender'))
                }
                playerOroJugadoEsteTurno={player.oroJugadoEsteTurno}
                onOpenCardDetail={openCardDetail}
                onOpenGraveyard={(title, cards) => setGraveyardViewer({ title, cards, isPlayerCementerio: true })}
                onOpenBanish={(title, cards) => setGraveyardViewer({ title, cards })}
                onActivateAbility={(card, instanceId, allyInstanceId) =>
                  handleActivateInPlayAbility(card, instanceId, allyInstanceId)
                }
                onAssignWeaponTarget={handleAssignWeaponToAlly}
                onToggleAttacker={toggleSelectAttacker}
                onChangeCpuDeckClick={() => setShowCpuDeckModal(true)}
                onOpenFieldInspector={() => setShowFieldInspector(true)}
              />
            </div>
          </div>
        )}

        {/* SOLO JUGADOR VIEW */}
        {viewMode === "player" && (
          <div className="flex-1 min-h-0 flex flex-col gap-1.5">
            {/* Quick Rival Bar */}
            <div className="shrink-0 p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <span className="font-cinzel font-bold text-red-400 flex items-center gap-1">
                  <span>👹</span> Rival (CPU): <strong>{currentCpuDeckName}</strong>
                </span>
                <span className="text-neutral-500">·</span>
                <span>Castillo: <strong className="text-amber-400 font-mono">{cpu.castillo.length}</strong></span>
                <span className="text-neutral-500">·</span>
                <span>Mano: <strong className="text-amber-400 font-mono">{cpu.mano.length}</strong></span>
                <span className="text-neutral-500">·</span>
                <span>Oro: <strong className="text-amber-400 font-mono">{cpu.reservaOro}</strong></span>
                <span className="text-neutral-500">·</span>
                <span>Defensores: <strong className="text-red-400 font-mono">{cpu.lineaDefensa.length}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowCpuDeckModal(true)}
                  className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-red-300 text-[11px] font-cinzel font-semibold cursor-pointer"
                >
                  🤖 Cambiar Mazo Rival
                </button>
                <button
                  onClick={() => setViewMode("dual")}
                  className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-cinzel font-semibold cursor-pointer"
                >
                  ⚔️ Ver Ambos Tapetes
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <PlaymatBoard
                owner="player"
                state={player}
                rivalState={cpu}
                isPlayer={true}
                activePlayer={activePlayer}
                phase={phase}
                deckName={playerDeckName}
                isDualView={false}
                playmatId={playerPlaymatId}
                cardBackId={playerCardBackId}
                selectedAttackerIds={selectedAttackerIds}
                blockAssignments={blockAssignments}
                abilitiesUsedThisTurn={abilitiesUsedThisTurn}
                assigningWeaponCard={assigningWeaponCard}
                talismansPriority={talismansPriority}
                goldAbilitiesDisabled={areGoldAbilitiesDisabled(player, cpu)}
                canActivateGuerraAbilities={
                  phase === 'GUERRA_TALISMANES' &&
                  ((activePlayer === 'player' && talismansPriority === 'attacker') ||
                    (activePlayer === 'cpu' && talismansPriority === 'defender'))
                }
                playerOroJugadoEsteTurno={player.oroJugadoEsteTurno}
                onOpenCardDetail={openCardDetail}
                onOpenGraveyard={(title, cards) => setGraveyardViewer({ title, cards })}
                onOpenBanish={(title, cards) => setGraveyardViewer({ title, cards })}
                onActivateAbility={(card, instanceId, allyInstanceId) =>
                  handleActivateInPlayAbility(card, instanceId, allyInstanceId)
                }
                onAssignWeaponTarget={handleAssignWeaponToAlly}
                onToggleAttacker={toggleSelectAttacker}
                onOpenFieldInspector={() => setShowFieldInspector(true)}
              />
            </div>
          </div>
        )}

        {/* SOLO RIVAL VIEW */}
        {viewMode === "cpu" && (
          <div className="flex-1 min-h-0 flex flex-col gap-1.5">
            {/* Quick Player Bar */}
            <div className="shrink-0 p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <span className="font-cinzel font-bold text-amber-400 flex items-center gap-1">
                  <span>🛡️</span> Tu Estado: <strong>{playerDeckName}</strong>
                </span>
                <span className="text-neutral-500">·</span>
                <span>Castillo: <strong className="text-amber-400 font-mono">{player.castillo.length}</strong></span>
                <span className="text-neutral-500">·</span>
                <span>Oro: <strong className="text-amber-400 font-mono">{player.reservaOro}</strong></span>
                <span className="text-neutral-500">·</span>
                <span>Defensores: <strong className="text-emerald-400 font-mono">{player.lineaDefensa.length}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowCpuDeckModal(true)}
                  className="px-2.5 py-1 rounded bg-red-900 hover:bg-red-800 text-white text-[11px] font-cinzel font-semibold cursor-pointer"
                >
                  🤖 Cambiar Mazo Rival
                </button>
                <button
                  onClick={() => setViewMode("dual")}
                  className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-cinzel font-semibold cursor-pointer"
                >
                  ⚔️ Ver Ambos Tapetes
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <PlaymatBoard
                owner="cpu"
                state={cpu}
                rivalState={player}
                isPlayer={false}
                activePlayer={activePlayer}
                phase={phase}
                deckName={currentCpuDeckName}
                isDualView={false}
                rotated180={true}
                selectedAttackerIds={selectedAttackerIds}
                blockAssignments={blockAssignments}
                abilitiesUsedThisTurn={abilitiesUsedThisTurn}
                assigningWeaponCard={assigningWeaponCard}
                talismansPriority={talismansPriority}
                goldAbilitiesDisabled={areGoldAbilitiesDisabled(player, cpu)}
                canActivateGuerraAbilities={
                  phase === 'GUERRA_TALISMANES' &&
                  ((activePlayer === 'player' && talismansPriority === 'attacker') ||
                    (activePlayer === 'cpu' && talismansPriority === 'defender'))
                }
                playerOroJugadoEsteTurno={player.oroJugadoEsteTurno}
                onOpenCardDetail={openCardDetail}
                onOpenGraveyard={(title, cards) => setGraveyardViewer({ title, cards })}
                onOpenBanish={(title, cards) => setGraveyardViewer({ title, cards })}
                onActivateAbility={(card, instanceId, allyInstanceId) =>
                  handleActivateInPlayAbility(card, instanceId, allyInstanceId)
                }
                onAssignWeaponTarget={handleAssignWeaponToAlly}
                onToggleAttacker={toggleSelectAttacker}
                onChangeCpuDeckClick={() => setShowCpuDeckModal(true)}
                onOpenFieldInspector={() => setShowFieldInspector(true)}
              />
            </div>
          </div>
        )}
          </div>

          {/* ========================================================================= */}
          {/* PLAYER HAND AT BOTTOM (DESPLEGABLE AL ACERCAR EL MOUSE)                   */}
          {/* ========================================================================= */}
          <div
            className="relative z-30 shrink-0 w-full h-8"
            onMouseEnter={() => setIsHandHovered(true)}
            onMouseLeave={() => setIsHandHovered(false)}
          >
            {/* Compact collapsed trigger bar (siempre visible en la parte inferior) */}
            <div
              onClick={() => setIsHandHovered((prev) => !prev)}
              className="h-8 w-full bg-neutral-900/95 border border-amber-600/35 hover:border-amber-400/70 rounded-xl px-3 flex items-center justify-between backdrop-blur-md shadow-lg cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 text-[11px] font-cinzel font-bold text-amber-300">
                <span>🎴 Tu Mano ({player.mano.length})</span>
                {(responseWindowState.isOpen ||
                  (activePlayer === 'cpu' && phase === 'GUERRA_TALISMANES')) && (
                  <span className="px-1.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-500/60 text-fuchsia-300 text-[9px] font-sans animate-pulse">
                    ⚡ Respuesta disponible
                  </span>
                )}
              </div>
              <span className="hidden md:inline text-[10px] text-amber-200/75 font-medium tracking-wide">
                ▲ Acerca el cursor aquí para ver y jugar tu mano
              </span>
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <span>
                  Oro: <strong className="text-amber-400 font-mono font-bold">{player.reservaOro} 🪙</strong>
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
                <div className="flex items-center justify-between text-[11px] font-cinzel font-bold text-amber-300 px-1 pb-1 border-b border-amber-500/20 mb-1">
                  <span className="flex items-center gap-2">
                    <span>🎴</span> Tu Mano ({player.mano.length})
                    {(responseWindowState.isOpen ||
                      (activePlayer === 'cpu' && phase === 'GUERRA_TALISMANES')) && (
                      <span className="text-[10px] text-fuchsia-300 font-sans font-normal animate-pulse">
                        · Puedes responder con Talismanes
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2.5 text-[10px] font-sans font-normal text-neutral-300">
                    <span>
                      Oro: <strong className="text-amber-400 font-mono font-bold">{player.reservaOro} 🪙</strong>
                    </span>
                    <span className="hidden sm:inline text-neutral-500">·</span>
                    <span className="hidden sm:inline text-neutral-400">Límite fin de turno: 8</span>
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
                  {player.mano.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-neutral-500 italic">
                      Tu mano está vacía. Robarás 1 carta al inicio de tu siguiente turno.
                    </div>
                  ) : (
                    <div
                      className={`absolute inset-0 flex items-center ${
                        player.mano.length > 9
                          ? '-space-x-3'
                          : player.mano.length > 7
                          ? '-space-x-1.5'
                          : 'gap-2'
                      } ${player.mano.length > 10 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                    >
                  {player.mano.map((card) => {
                const isGold = card.type === 'Oro';
                const isSupportWeapon = card.type === 'Arma' && isWeaponSupportLineOnly(card);
                const alreadyInGold =
                  isGold &&
                  card.uniqueCard &&
                  player.oroCards.some(
                    (o) => o.name.toUpperCase().trim() === card.name.toUpperCase().trim()
                  );

                const eligibleGold = getEligibleGoldCards(player.oroCards, card);
                const isDragonDorado =
                  card.name.toUpperCase().includes('DRAGON DORADO') ||
                  card.name.toUpperCase().includes('DRAGÓN DORADO');
                const isCuatroFuertes = isCuatroFuertesVientosCard(card);
                const isAtaqueAliento = isAtaqueDeAlientoCard(card);
                const isSantoGrial = isSantoGrialCard(card);
                const isVigiliaOnlyTalisman = isBarcoCard(card) || isElJuezCard(card) || isTransmutacionCard(card);
                const blockedByUniqueness =
                  !isGold &&
                  isCardEffectivelyUnique(card, player, cpu) &&
                  hasDuplicateCopyInPlayForSide(card, player, cpu);
                const isDestroySaveWindow =
                  responseWindowState.isOpen &&
                  (responseWindowState.triggerEvent === 'ALIADO_DESTRUIDO_RESPUESTA' ||
                    responseWindowState.triggerEvent === 'ORO_DESTRUIDO_RESPUESTA' ||
                    responseWindowState.triggerEvent === 'CARTA_DESTRUIDA_RESPUESTA');
                const attackIsActive = isAttackActiveInGame(
                  phase,
                  player.lineaAtaque,
                  cpu.lineaAtaque,
                  responseWindowState.isOpen ? responseWindowState.triggerEvent : undefined
                );
                const canRespondAliento =
                  isAtaqueAliento &&
                  responseWindowState.isOpen &&
                  responseWindowState.triggerEvent === 'PRE_ASIGNACION_DANO' &&
                  (responseWindowState.lastDamageDealt || 0) > 0;
                const canRespondGrial = isSantoGrial && isDestroySaveWindow;

                const talismansLocked = areTalismansBlockedThisTurn(player, cpu);
                const totemDeFeLimitReached =
                  phase === 'GUERRA_TALISMANES' && !canPlayTalismanInGuerra(player, cpu);
                const isTalismanResponsePlayable =
                  card.type === 'Talismán' &&
                  !isVigiliaOnlyTalisman &&
                  !talismansLocked &&
                  !totemDeFeLimitReached &&
                  eligibleGold.length >= card.cost &&
                  (!isDragonDorado || (responseWindowState.isOpen && responseWindowState.triggerEvent === 'CARTA_JUGADA_RESPUESTA')) &&
                  (!isCuatroFuertes || attackIsActive) &&
                  (!isAtaqueAliento || canRespondAliento) &&
                  (!isSantoGrial || isDestroySaveWindow) &&
                  (
                    canRespondAliento ||
                    canRespondGrial ||
                    (isCuatroFuertes && attackIsActive && (
                      responseWindowState.triggerEvent === 'POST_DECLARAR_ATAQUE' ||
                      phase === 'DECLARACION_BLOQUEO' ||
                      (phase === 'GUERRA_TALISMANES' && (activePlayer === 'player' ? talismansPriority === 'attacker' : talismansPriority === 'defender'))
                    )) ||
                    (!isCuatroFuertes && !isAtaqueAliento && !isSantoGrial && (
                      responseWindowState.isOpen ||
                      activePlayer === 'cpu' ||
                      (phase === 'GUERRA_TALISMANES' && (activePlayer === 'player' ? talismansPriority === 'attacker' : talismansPriority === 'defender'))
                    ))
                  );

                const canPlayGold =
                  isGold &&
                  activePlayer === 'player' &&
                  (phase === 'VIGILIA' || phase === 'AGRUPACION') &&
                  !player.oroJugadoEsteTurno &&
                  !alreadyInGold;

                const canPlayRegular =
                  !isGold &&
                  !blockedByUniqueness &&
                  !isDragonDorado &&
                  !isCuatroFuertes &&
                  !isAtaqueAliento &&
                  !isSantoGrial &&
                  !(card.type === 'Talismán' && (talismansLocked || totemDeFeLimitReached)) &&
                  activePlayer === 'player' &&
                  (phase === 'VIGILIA' ||
                    phase === 'AGRUPACION' ||
                    (phase === 'GUERRA_TALISMANES' && card.type === 'Talismán' && !isVigiliaOnlyTalisman)) &&
                  eligibleGold.length >= card.cost;

                const isPlayable = canPlayGold || canPlayRegular || isTalismanResponsePlayable;

                const isAnnulCard =
                  card.name.toUpperCase().includes('FE SIN LIMITE') ||
                  isDragonDorado ||
                  card.name.toUpperCase().includes('CAPA DE INVISIBILIDAD') ||
                  card.name.toUpperCase().includes('ATRAER LA TORMENTA');

                const cannotPlayReason =
                  card.type === 'Talismán' && talismansLocked
                    ? 'Sir Gawein o Loth impide jugar Talismanes durante el resto de este turno.'
                    : card.type === 'Talismán' && totemDeFeLimitReached
                    ? '✝️ Tótem de Fe está en juego: durante la Guerra de Talismanes solo puedes jugar 1 Talismán.'
                    : blockedByUniqueness
                    ? isCirculoEternoInPlay(player, cpu) && !card.uniqueCard
                      ? `⭕ El Círculo Eterno: "${card.name}" se considera Carta Única y ya tienes una copia en juego.`
                      : `Regla DAR 4.1.2: "${card.name}" es una Carta Única y ya tienes una copia en juego.`
                    : isVigiliaOnlyTalisman && (activePlayer !== 'player' || (phase !== 'VIGILIA' && phase !== 'AGRUPACION'))
                    ? `"${card.name}" solo se puede jugar durante tu Fase de Vigilia.`
                    : isSantoGrial && !isDestroySaveWindow
                    ? 'Santo Grial solo se puede jugar en respuesta a que una carta bajo tu control en juego sea destruida.'
                    : isSantoGrial && isDestroySaveWindow && eligibleGold.length < card.cost
                    ? `No tienes suficiente Oro (${player.reservaOro}/${card.cost} 🪙) para jugar Santo Grial.`
                    : isDragonDorado && (!responseWindowState.isOpen || responseWindowState.triggerEvent !== 'CARTA_JUGADA_RESPUESTA')
                    ? 'Dragón Dorado solo puede ser jugado en el momento en que una carta es jugada para anularla (DAR 6.2).'
                    : isAtaqueAliento && !canRespondAliento
                    ? 'Ataque de Aliento solo se puede jugar en respuesta después de resolver el daño de ataque contra tu Mazo Castillo.'
                    : isAtaqueAliento && canRespondAliento && eligibleGold.length < card.cost
                    ? `No tienes suficiente Oro (${player.reservaOro}/${card.cost} 🪙) para jugar Ataque de Aliento.`
                    : isCuatroFuertes && !attackIsActive
                    ? 'Cuatro Fuertes Vientos solo se puede utilizar en respuesta a un ataque (del usuario o rival).'
                    : isCuatroFuertes && attackIsActive && eligibleGold.length < card.cost
                    ? `No tienes suficiente Oro (${player.reservaOro}/${card.cost} 🪙) para jugar Cuatro Fuertes Vientos en respuesta al ataque.`
                    : (responseWindowState.isOpen || activePlayer === 'cpu') && card.type === 'Talismán' && !isCuatroFuertes && !isAtaqueAliento && !isSantoGrial
                    ? eligibleGold.length < card.cost
                      ? `No tienes suficiente Oro (${player.reservaOro}/${card.cost} 🪙) para jugar este Talismán en respuesta.`
                      : undefined
                    : phase === 'GUERRA_TALISMANES' && card.type === 'Talismán' && !isAtaqueAliento && !isSantoGrial
                    ? eligibleGold.length < card.cost
                      ? `No tienes suficiente Oro (${player.reservaOro}/${card.cost} 🪙) en Guerra de Talismanes.`
                      : undefined
                    : activePlayer !== 'player'
                    ? 'No es tu turno de juego.'
                    : isGold && player.oroJugadoEsteTurno
                    ? 'Regla DAR 4.2.5: Solo puedes jugar 1 carta de Oro por turno en tu Fase de Vigilia.'
                    : isGold && alreadyInGold
                    ? `Regla DAR 4.1.2: "${card.name}" es una Carta Única y ya tienes una en tu Reserva de Oro.`
                    : !isGold &&
                      phase !== 'VIGILIA' &&
                      phase !== 'AGRUPACION' &&
                      !(phase === 'GUERRA_TALISMANES' && card.type === 'Talismán' && !isVigiliaOnlyTalisman)
                    ? 'Esta carta solo se puede jugar durante tu Fase de Vigilia.'
                    : !isGold && eligibleGold.length < card.cost
                    ? player.reservaOro >= card.cost
                      ? `Oro restringido: Tienes ${player.reservaOro} Oro, pero solo ${eligibleGold.length} es aplicable para "${card.name}" (el oro de Dragón Cobrizo solo sirve para bajar Dragones).`
                      : `No tienes suficiente Oro en Reserva (${player.reservaOro}/${card.cost} 🪙).`
                    : undefined;

                const playLabel = isGold
                  ? phase === 'AGRUPACION'
                    ? 'Agrupar y Bajar Oro'
                    : 'Bajar Oro'
                  : canRespondGrial
                  ? `🏆 Subir a la Mano (${card.cost} 🪙)`
                  : canRespondAliento
                  ? `🐉 Reflejar ${responseWindowState.lastDamageDealt} de Daño (${card.cost} 🪙)`
                  : isCuatroFuertes && attackIsActive
                  ? `🌪️ Responder al Ataque (${card.cost} 🪙)`
                  : (responseWindowState.isOpen || activePlayer === 'cpu') && card.type === 'Talismán'
                  ? isAnnulCard
                    ? `🚫 Anular Carta (${card.cost} 🪙)`
                    : `⚡ Jugar en Respuesta (${card.cost} 🪙)`
                  : phase === 'GUERRA_TALISMANES' && card.type === 'Talismán'
                  ? `📜 Guerra de Talismanes (${card.cost} 🪙)`
                  : card.type === 'Tótem'
                  ? phase === 'AGRUPACION'
                    ? `Agrupar y Bajar Tótem (${card.cost} 🪙)`
                    : `Bajar a Línea de Apoyo (${card.cost} 🪙)`
                  : isSupportWeapon
                  ? phase === 'AGRUPACION'
                    ? `Agrupar y Jugar Arma (${card.cost} 🪙)`
                    : `Jugar en Línea de Apoyo (${card.cost} 🪙)`
                  : card.type === 'Arma'
                  ? phase === 'AGRUPACION'
                    ? `Agrupar y Asignar (${card.cost} 🪙)`
                    : `Asignar a un Aliado (${card.cost} 🪙)`
                  : card.type === 'Aliado'
                  ? phase === 'AGRUPACION'
                    ? `Agrupar e Invocar (${card.cost} 🪙)`
                    : `Invocar en Línea de Defensa (${card.cost} 🪙)`
                  : phase === 'AGRUPACION'
                  ? `Agrupar y Jugar Talismán (${card.cost} 🪙)`
                  : `Jugar Talismán (${card.cost} 🪙)`;

                return (
                  <div
                    key={card.id}
                    className={`relative h-full aspect-[63/88] shrink-0 group/handCard transition-transform duration-150 origin-bottom hover:z-40 hover:-translate-y-2 hover:scale-[1.15] ${
                      isPlayable
                        ? isTalismanResponsePlayable
                          ? 'ring-2 ring-fuchsia-400/90 rounded-md shadow-[0_0_12px_rgba(232,121,249,0.5)] animate-pulse'
                          : 'ring-2 ring-amber-500/80 rounded-md'
                        : 'opacity-80'
                    }`}
                  >
                    <div
                      className="w-full h-full cursor-pointer"
                      onClick={() => {
                        if (isPlayable) {
                          if (responseWindowState.isOpen && card.type === 'Talismán') {
                            handleExecuteResponseAction({
                              id: `talisman-${card.id}`,
                              type: 'talisman',
                              card,
                              label: card.name,
                              description: card.ability || 'Talismán',
                              cost: card.cost,
                              canAfford: true,
                            });
                          } else {
                            handlePlayCardFromAnywhere(card);
                          }
                        } else {
                          openCardDetail(
                            card,
                            'Tu Mano',
                            isPlayable,
                            playLabel,
                            undefined,
                            undefined,
                            false,
                            undefined,
                            false,
                            cannotPlayReason
                          );
                        }
                      }}
                      title={isPlayable ? `${card.name} — ${playLabel}` : (cannotPlayReason || card.name)}
                    >
                      <MythosCard card={card} size="fill" interactive={false} />
                    </div>

                    {/* Dedicated corner inspect button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openCardDetail(
                          card,
                          'Tu Mano',
                          isPlayable,
                          playLabel,
                          undefined,
                          undefined,
                          false,
                          undefined,
                          false,
                          cannotPlayReason
                        );
                      }}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/85 hover:bg-amber-600 text-white text-[8px] flex items-center justify-center shadow opacity-0 group-hover/handCard:opacity-100 transition-opacity z-20 cursor-pointer"
                      title="Ver detalle 3D"
                    >
                      🔍
                    </button>

                    {/* Overlaid quick play pill at bottom */}
                    {isPlayable && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (responseWindowState.isOpen && card.type === 'Talismán') {
                            handleExecuteResponseAction({
                              id: `talisman-${card.id}`,
                              type: 'talisman',
                              card,
                              label: card.name,
                              description: card.ability || 'Talismán',
                              cost: card.cost,
                              canAfford: true,
                            });
                          } else {
                            handlePlayCardFromAnywhere(card);
                          }
                        }}
                        className={`absolute bottom-0.5 inset-x-0.5 py-0.2 px-1 rounded text-[7px] font-cinzel font-bold truncate z-20 shadow cursor-pointer ${
                          isTalismanResponsePlayable
                            ? 'bg-gradient-to-r from-fuchsia-600 to-amber-600 text-white'
                            : 'bg-amber-500 hover:bg-amber-400 text-black'
                        }`}
                        title={playLabel}
                      >
                        {isGold
                          ? '🪙 Bajar'
                          : isTalismanResponsePlayable
                          ? isAnnulCard
                            ? '🚫 Anular'
                            : '⚡ Resp.'
                          : card.type === 'Tótem'
                          ? '🗿 Apoyo'
                          : isSupportWeapon
                          ? '🏹 Apoyo'
                          : card.type === 'Arma'
                          ? '⚔️ Equip.'
                          : card.type === 'Aliado'
                          ? '🛡️ Invoc.'
                          : '🔮 Jugar'}
                      </button>
                    )}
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

        {/* RIGHT SIDEBAR: RESUMEN DE ACTIVIDADES */}
        <ActivityLogSidebar logs={logs} title="Resumen de Actividades" />
      </div>

      {/* ========================================================================= */}
      {/* DRAWER / POPUP FOR COMBAT LOGS (REGISTRO DE COMBATE)                      */}
      {/* ========================================================================= */}
      {showLogDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-black/80 backdrop-blur-xs animate-in fade-in"
          onClick={() => setShowLogDrawer(false)}
        >
          <div
            className="w-full max-w-xl max-h-[75vh] rounded-2xl bg-neutral-900 border border-neutral-800 p-4 shadow-2xl flex flex-col text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <h3 className="font-cinzel font-bold text-amber-200 text-sm flex items-center gap-2">
                <span>📜</span> Registro Oficial de Batalla D.A.R. 1.0
              </h3>
              <button
                onClick={() => setShowLogDrawer(false)}
                className="w-7 h-7 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 py-3 pr-1 text-xs font-mono text-neutral-300">
              {logs.map((log, i) => (
                <div key={i} className="p-2 rounded bg-neutral-950 border border-neutral-800/80">
                  {log}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal D.A.R. 1.0 */}
      <DarRulesModal isOpen={showRulesModal} onClose={() => setShowRulesModal(false)} />

      {/* 3D Card Detail Inspection Modal */}
      {inspectedCardData && (
        <CardModal
          card={inspectedCardData.card}
          onClose={() => setInspectedCardData(null)}
          onPlayCard={
            inspectedCardData.sourceZone === 'Tu Mano'
              ? (c) => {
                  setInspectedCardData(null);
                  handlePlayCardFromAnywhere(c);
                }
              : inspectedCardData.canPlay
              ? (c) => {
                  setInspectedCardData(null);
                  handlePlayCardFromAnywhere(c);
                }
              : undefined
          }
          canPlay={inspectedCardData.canPlay}
          playLabel={inspectedCardData.playLabel}
          cannotPlayReason={inspectedCardData.cannotPlayReason}
          sourceZone={inspectedCardData.sourceZone}
          attachedWeapons={inspectedCardData.attachedWeapons}
          effectiveStrength={inspectedCardData.effectiveStrength}
          onActivateAbility={
            inspectedCardData.canActivate ||
            (inspectedCardData.sourceZone !== 'Tu Mano' &&
              hasActivatedInPlayAbility(inspectedCardData.card))
              ? (c) => {
                  setInspectedCardData(null);
                  handleActivateInPlayAbility(
                    c,
                    inspectedCardData.instanceId || c.id,
                    inspectedCardData.allyInstanceId
                  );
                }
              : undefined
          }
          canActivate={inspectedCardData.canActivate}
          activateLabel={inspectedCardData.activateLabel}
          isExhausted={inspectedCardData.isExhausted}
        />
      )}

      {/* Codex Artúricus Combat Defense Prompt Modal */}
      {codexPromptState && codexPromptState.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="bg-neutral-900 border-2 border-amber-500 rounded-2xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 text-center">
            <div className="text-3xl">🌌</div>
            <h3 className="text-lg font-cinzel font-bold text-amber-300">
              ¡Respuesta de Combate: Codex Artúricus!
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed">
              El rival está atacando con <strong className="text-red-400 font-cinzel">"{codexPromptState.pendingAttackerName}"</strong> ({codexPromptState.pendingAttackerStrength} Fuerza).
            </p>
            <div className="p-3 rounded-lg bg-neutral-950 border border-amber-500/40 text-left text-xs font-mono text-amber-200">
              📜 <em>"En la fase de asignación de daño, destierra Codex Artúricos para reducir todo el daño a 0." (D.A.R. 5.3.4)</em>
            </div>
            <p className="text-xs text-neutral-400">
              ¿Deseas desterrar Codex Artúricus de tu Reserva de Oro para anular completamente este daño?
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={codexPromptState.onConfirmBanish}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-black font-cinzel font-bold text-xs shadow-lg shadow-amber-950/60 cursor-pointer transition-transform hover:scale-102"
              >
                🌌 Desterrar Codex (Daño = 0)
              </button>
              <button
                onClick={codexPromptState.onDecline}
                className="py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-cinzel text-xs cursor-pointer transition-colors"
              >
                Recibir Daño Normal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Player Defender Block Choice Modal (DAR 5.3.2) */}
      {playerBlockPromptState && playerBlockPromptState.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-2xl bg-gradient-to-b from-neutral-900 via-neutral-950 to-black border-2 border-indigo-500/80 rounded-2xl shadow-[0_0_50px_rgba(99,102,241,0.3)] p-4 sm:p-6 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-indigo-400 to-transparent" />

            <div className="text-center mb-4 shrink-0">
              <span className="inline-block text-3xl mb-1">🛡️</span>
              <h2 className="font-cinzel text-lg sm:text-xl font-bold text-indigo-300 tracking-wider">
                DECLARACIÓN DE BLOQUEO (DAR 5.3.2)
              </h2>
              <p className="text-xs text-neutral-300 mt-1 max-w-lg mx-auto">
                El rival te ataca con <strong className="text-red-400 font-cinzel text-sm">"{playerBlockPromptState.attacker.card.name}"</strong> (Fuerza: <span className="text-amber-300 font-bold font-mono">{playerBlockPromptState.attacker.currentStrength}</span>).
              </p>
              <p className="text-xs text-indigo-400/90 font-medium mt-1">
                Elige con qué Aliado bloquear o decide dejar pasar el daño directamente a tu Mazo Castillo:
              </p>
            </div>

            {/* List of eligible blockers */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 py-1">
              <div className="text-[11px] font-cinzel font-bold text-neutral-400 uppercase tracking-wider mb-1">
                Tus Aliados defensores disponibles ({playerBlockPromptState.eligibleBlockers.length}):
              </div>

              {playerBlockPromptState.eligibleBlockers.map((blocker) => {
                const diff = blocker.currentStrength - playerBlockPromptState.attacker.currentStrength;
                let outcomeLabel = '';
                let outcomeClass = '';

                if (diff > 0) {
                  outcomeLabel = `Vences y destruyes al atacante (Bloqueador sobrevive)`;
                  outcomeClass = 'text-emerald-400 bg-emerald-950/60 border-emerald-600/60';
                } else if (diff === 0) {
                  outcomeLabel = `Empate: Ambos Aliados son destruidos en combate`;
                  outcomeClass = 'text-amber-400 bg-amber-950/60 border-amber-600/60';
                } else {
                  const castleDamage = Math.abs(diff);
                  outcomeLabel = `Tu Aliado es destruido; ${castleDamage} de Daño pasa a tu Castillo`;
                  outcomeClass = 'text-rose-400 bg-rose-950/60 border-rose-600/60';
                }

                return (
                  <button
                    key={blocker.instanceId}
                    onClick={() => playerBlockPromptState.onSelectBlocker(blocker)}
                    className="w-full text-left p-3 rounded-xl border border-indigo-500/40 bg-neutral-900/90 hover:bg-indigo-950/40 hover:border-indigo-400 transition-all group flex items-center justify-between gap-3 shadow-md hover:shadow-[0_0_20px_rgba(99,102,241,0.25)] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-indigo-500/20 border border-indigo-500/50 flex items-center justify-center text-lg shrink-0 group-hover:bg-indigo-500/30">
                        🛡️
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-cinzel text-sm font-bold text-indigo-200 group-hover:text-white truncate">
                            {blocker.card.name}
                          </h4>
                          <span className="px-1.5 py-0.2 rounded bg-black/80 text-amber-300 font-mono text-[10px] font-bold border border-amber-500/40">
                            {blocker.currentStrength} F
                          </span>
                          {getAllyBlockLimit(blocker) > 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-950/90 text-sky-200 font-mono text-[10px] font-bold border border-sky-500/50">
                              🛡️🛡️ Bloquea {getAllyBlockLimit(blocker)}
                            </span>
                          )}
                        </div>
                        <div className="mt-1">
                          <span className={`inline-block text-[10px] px-2 py-0.5 rounded border font-mono ${outcomeClass}`}>
                            {outcomeLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 group-hover:bg-indigo-500 text-white font-cinzel text-xs font-bold shadow transition-transform group-hover:scale-105">
                      <span>Bloquear</span>
                      <span>➔</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Bottom Actions: Let damage pass directly */}
            <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] text-neutral-400">
                ⚡ Si dejas pasar el daño, no pierdes defensores pero recibes <strong className="text-red-400 font-mono">{playerBlockPromptState.attacker.currentStrength}</strong> de daño al Castillo.
              </div>
              <button
                onClick={playerBlockPromptState.onLetDamagePass}
                className="py-2.5 px-4 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-600/80 text-red-200 font-cinzel font-bold text-xs cursor-pointer transition-colors shadow flex items-center gap-1.5 shrink-0"
              >
                <span>⚡</span>
                <span>Dejar Pasar el Daño ({playerBlockPromptState.attacker.currentStrength})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Graveyard / Exile Viewer Modal */}
      {graveyardViewer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in"
          onClick={() => setGraveyardViewer(null)}
        >
          <div
            className="p-6 rounded-2xl bg-neutral-900 border border-neutral-800 max-w-2xl w-full max-h-[85vh] flex flex-col gap-4 text-left shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <span className="text-[10px] uppercase font-cinzel text-amber-500 font-bold tracking-wider">
                  Zona de Juego DAR
                </span>
                <h3 className="font-cinzel font-bold text-amber-100 text-lg">
                  {graveyardViewer.title} ({graveyardViewer.cards.length} cartas)
                </h3>
              </div>
              <button
                onClick={() => setGraveyardViewer(null)}
                className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-neutral-400">
              Esta zona es de conocimiento público. Haz clic en cualquier carta para examinarla en 3D.
            </p>
            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3 py-2 pr-1">
              {graveyardViewer.cards.length === 0 ? (
                <div className="col-span-2 sm:col-span-4 text-center py-10 text-neutral-500 italic">
                  No hay cartas en esta zona actualmente.
                </div>
              ) : (
                graveyardViewer.cards.map((c, i) => {
                  const canSummonPiqueros =
                    Boolean(graveyardViewer.isPlayerCementerio) &&
                    isPiquerosCard(c) &&
                    activePlayer === 'player' &&
                    phase === 'VIGILIA';
                  const piquerosAffordable =
                    canSummonPiqueros && getEligibleGoldCards(player.oroCards, c).length >= (c.cost || 0);
                  return (
                    <div
                      key={`${c.id}-${i}`}
                      className="flex flex-col items-center gap-1 cursor-pointer transform hover:scale-105 transition-transform p-2 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-amber-600/50"
                      onClick={() => {
                        openCardDetail(c, graveyardViewer.title, false);
                      }}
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
                            handleSummonPiquerosFromGraveyard(c);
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
                onClick={() => setGraveyardViewer(null)}
                className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-200 font-medium"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

            {/* CPU RIVAL DECK SELECTION MODAL */}
      {showCpuDeckModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowCpuDeckModal(false)}
        >
          <div
            className="p-6 rounded-2xl bg-neutral-900 border border-red-800/80 max-w-xl w-full max-h-[85vh] flex flex-col gap-4 text-left shadow-2xl shadow-red-950/50"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <span className="text-[10px] uppercase font-cinzel text-red-400 font-bold tracking-wider">
                  Configuración de Rival D.A.R. 1.0
                </span>
                <h3 className="font-cinzel font-bold text-amber-100 text-lg flex items-center gap-2">
                  <span>🤖</span> Asignar Mazo al Bot Rival
                </h3>
              </div>
              <button
                onClick={() => setShowCpuDeckModal(false)}
                className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-neutral-300">
              Selecciona cualquier mazo guardado o preconstruido para que el Rival juegue con él. Al seleccionarlo, se reiniciará el duelo con este nuevo mazo.
            </p>

            {/* Quick Generator Button for CPU */}
            <button
              onClick={handleGenerateRandomCpuDeck}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-800 via-red-900 to-amber-700 hover:from-purple-700 hover:to-amber-600 text-white font-cinzel font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer border border-purple-500/50 hover:scale-[1.01]"
              title="Genera instantáneamente un mazo aleatorio legal de 50 cartas para el CPU y reinicia el duelo"
            >
              <span>🎲</span>
              <span>¡Generar Mazo Aleatorio para Rival (50 Cartas, 12-15 Oros)!</span>
            </button>

            <div className="flex-1 overflow-y-auto space-y-2 py-1 pr-1 max-h-[50vh]">
              {availableSavedDecks.length === 0 ? (
                <div className="text-center py-8 text-neutral-500 text-xs italic">
                  No hay mazos guardados aún. Ve al Constructor de Mazos para crear y guardar nuevos mazos.
                </div>
              ) : (
                availableSavedDecks.map((d) => {
                  const isCurrent = currentCpuDeckName === d.name;
                  return (
                    <div
                      key={d.id}
                      className={"p-3 rounded-xl border flex items-center justify-between gap-3 transition-all " + (
                        isCurrent
                          ? "bg-red-950/60 border-red-600 shadow-md shadow-red-950"
                          : "bg-neutral-950 border-neutral-800 hover:border-red-700/60 hover:bg-neutral-900"
                      )}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-cinzel font-bold text-amber-200 text-sm">
                            {d.name}
                          </h4>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-cinzel font-bold bg-red-600 text-white">
                              Actualmente en uso
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-400 mt-0.5 flex items-center gap-2">
                          <span>{d.cards.length} cartas ({d.cards.length === 50 ? "✓ DAR 50" : "Personalizado"})</span>
                          <span>·</span>
                          <span>Aliados: {d.cards.filter((c) => c.type === "Aliado").length}</span>
                          <span>·</span>
                          <span>Oros: {d.cards.filter((c) => c.type === "Oro").length}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleSelectCpuDeck(d)}
                        className={"px-3 py-1.5 rounded-lg text-xs font-cinzel font-bold transition-all cursor-pointer " + (
                          isCurrent
                            ? "bg-neutral-800 text-neutral-400 cursor-default"
                            : "bg-red-700 hover:bg-red-600 text-white shadow-md"
                        )}
                      >
                        {isCurrent ? "Asignado" : "Asignar al Bot"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 border-t border-neutral-800 flex items-center justify-between">
              <button
                onClick={() => {
                  setShowCpuDeckModal(false);
                  onGoToDeckBuilder();
                }}
                className="text-xs text-amber-400 hover:underline font-cinzel cursor-pointer"
              >
                🛠️ Crear / Editar Mazos en Constructor
              </button>
              <button
                onClick={() => setShowCpuDeckModal(false)}
                className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-200 font-medium cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL (DAR 4.3.1 & 7.1: Game Ends When Castillo Reaches 0) */}
      {winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in zoom-in-95">
          <div className="w-full max-w-lg rounded-2xl bg-neutral-900 border-2 border-amber-500/80 p-6 md:p-8 text-center shadow-2xl space-y-5">
            <div className="text-6xl animate-bounce">
              {winner === 'player' ? '🏆' : '💀'}
            </div>

            <div>
              <span className="text-xs font-cinzel text-amber-400 font-bold uppercase tracking-widest">
                Fin del Duelo Mitológico · DAR 7.1
              </span>
              <h2 className="text-2xl md:text-3xl font-cinzel font-black text-amber-100 mt-1">
                {winner === 'player' ? '¡VICTORIA MITOLÓGICA!' : 'DERROTA: TU CASTILLO HA CAÍDO'}
              </h2>
              <p className="text-sm text-neutral-300 mt-2 max-w-md mx-auto">
                {winner === 'player'
                  ? 'El Mazo Castillo del rival ha llegado a 0 cartas. ¡Has vencido y conquistado el reino!'
                  : 'Tu Mazo Castillo ha llegado a 0 cartas. Tu reino ha caído ante las fuerzas del rival.'}
              </p>
            </div>

            {/* Match Stats */}
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono">
              <div className="flex flex-col items-center">
                <span className="text-neutral-500 text-[10px]">Turnos</span>
                <span className="text-amber-400 font-bold text-sm">{turn}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-neutral-500 text-[10px]">Tu Castillo</span>
                <span className="text-white font-bold text-sm">{player.castillo.length} cartas</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-neutral-500 text-[10px]">Castillo Rival</span>
                <span className="text-red-400 font-bold text-sm">{cpu.castillo.length} cartas</span>
              </div>
            </div>

            {matchReward && (
              <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-200 font-medium">
                    Recompensa de Combate ({winner === 'player' ? 'Victoria' : 'Derrota'})
                  </span>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">
                    +{matchReward.pointsEarned} Pts · Total: {matchReward.totalPoints} Pts
                  </span>
                </div>
                {Boolean(matchReward.campaignBonusEarned && matchReward.campaignBonusEarned > 0) && (
                  <div className="text-[11px] text-emerald-400 text-left font-semibold tabular-nums">
                    Incluye +{matchReward.campaignBonusEarned} Pts de bono por primera victoria de Campaña.
                  </div>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2 flex-wrap">
              {winner === 'player' && campaignStage && nextCampaignStage && onStartNextCampaignStage && (
                <button
                  onClick={() => onStartNextCampaignStage(nextCampaignStage)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-cinzel font-bold text-sm transition-all shadow-lg cursor-pointer whitespace-nowrap"
                >
                  Siguiente Combate ({nextCampaignStage.stageNumber}/5)
                </button>
              )}
              <button
                onClick={() => initGame()}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white font-cinzel font-bold text-sm transition-all shadow-lg shadow-amber-950 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>⚔️</span> Jugar Revancha
              </button>
              {onGoToShop && (
                <button
                  onClick={onGoToShop}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-cinzel font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🎴</span> Tienda de Sobres
                </button>
              )}
              {campaignStage && onGoToCampaigns && (
                <button
                  onClick={onGoToCampaigns}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-200 font-cinzel font-semibold text-xs transition-colors cursor-pointer"
                >
                  Volver a Campañas
                </button>
              )}
              <button
                onClick={onGoToDeckBuilder}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 font-cinzel font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>🏰</span> Ajustar Mazo
              </button>
              <button
                onClick={onExitDuel}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-neutral-400 hover:text-white text-xs transition-colors cursor-pointer"
              >
                Salir al Menú
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CARD PICKER MODAL (For Deck & Graveyard Searching / Tutors) */}
      <CardPickerModal
        isOpen={cardPickerState.isOpen}
        title={cardPickerState.title}
        subtitle={cardPickerState.subtitle}
        filterLabel={cardPickerState.filterLabel}
        cards={cardPickerState.cards}
        maxSelect={cardPickerState.maxSelect}
        onSelect={handleSelectTutorCards}
        onClose={() => {
          const cb = cardPickerState.onComplete;
          setCardPickerState((prev) => ({ ...prev, isOpen: false, onComplete: undefined }));
          if (cb) {
            cb(playerRef.current || player, cpuRef.current || cpu);
          }
        }}
      />

      {/* DISCARD PICKER MODAL (User Decides What to Discard) */}
      <CardPickerModal
        isOpen={discardPickerState.isOpen}
        title={discardPickerState.title}
        subtitle={discardPickerState.subtitle}
        filterLabel={discardPickerState.filterLabel}
        cards={discardPickerState.cards}
        maxSelect={discardPickerState.maxSelect}
        minSelect={discardPickerState.minSelect}
        onSelect={handleSelectDiscardCards}
        onClose={() => {
          const cb = discardPickerState.onComplete;
          const onCancelCb = discardPickerState.onCancel;
          setDiscardPickerState((prev) => ({ ...prev, isOpen: false }));
          if (onCancelCb) {
            onCancelCb();
          } else if (cb) {
            cb(playerRef.current || player, cpuRef.current || cpu);
          }
        }}
      />

      {/* DECISION MODAL (Choices like Misil Mágico, Hobgoblin, etc.) */}
      <DecisionModal
        isOpen={decisionState.isOpen}
        title={decisionState.choiceInfo?.title || 'TOMA UNA DECISIÓN'}
        cardName={decisionState.choiceInfo?.cardName || ''}
        description={decisionState.choiceInfo?.description || ''}
        options={decisionState.choiceInfo?.options || []}
        onChoose={handleChooseDecisionOption}
        onCancel={() => {
          const cb = decisionState.onComplete;
          const pFallback = decisionState.pendingPlayerState || playerRef.current || player;
          const cFallback = decisionState.pendingCpuState || cpuRef.current || cpu;
          setDecisionState({ isOpen: false });
          if (cb) {
            cb(pFallback, cFallback);
          }
        }}
      />

      {/* TOP CASTILLO REORDER MODAL (Caballo de Batalla Top-4 / Sir Baldwin Top-3) */}
      {top4ReorderState && top4ReorderState.isOpen && (
        <CastilloReorderModal
          isOpen={top4ReorderState.isOpen}
          mode={top4ReorderState.mode || 'caballo'}
          allyName={top4ReorderState.allyName}
          cards={top4ReorderState.cards}
          onConfirm={(orderedCards) => {
            const { mode, allyName, allyInstanceId, pendingPlayer, pendingCpu, onComplete } = top4ReorderState;
            const remaining = pendingPlayer.castillo.slice(orderedCards.length);
            const isBaldwinMode = mode === 'baldwin';
            const updatedPlayer: PlayerState = {
              ...pendingPlayer,
              castillo: [...orderedCards, ...remaining],
              lineaDefensa: isBaldwinMode
                ? pendingPlayer.lineaDefensa
                : pendingPlayer.lineaDefensa.map((a) =>
                    a.instanceId === allyInstanceId ? { ...a, caballoBatallaUsedTurn: true } : a
                  ),
            };
            playerRef.current = updatedPlayer;
            setPlayer(updatedPlayer);
            soundFx.playCardFlick();
            addLog(
              isBaldwinMode
                ? `📜 Sir Baldwin: Observaste y ordenaste las ${orderedCards.length} carta(s) superiores de tu Mazo Castillo.`
                : `🐎 Caballo de Batalla: "${allyName}" no fue declarado atacante. Observaste y ordenaste las ${orderedCards.length} cartas superiores de tu Mazo Castillo.`
            );
            setTop4ReorderState(null);
            if (onComplete) {
              onComplete(updatedPlayer, pendingCpu);
            } else {
              executeFaseFinal('player', updatedPlayer, pendingCpu);
            }
          }}
        />
      )}

      {/* REVEALED OPPONENT HAND MODAL (Dragón Espía, etc.) */}
      {revealedOpponentHand && revealedOpponentHand.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in"
          onClick={() => {
            const cb = revealedOpponentHand.onClose;
            setRevealedOpponentHand(null);
            cb?.();
          }}
        >
          <div
            className="p-6 rounded-2xl bg-neutral-900 border border-amber-600/50 max-w-2xl w-full max-h-[85vh] flex flex-col gap-4 text-left shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-xl">
                  👁️
                </div>
                <div>
                  <span className="text-[10px] uppercase font-cinzel text-amber-500 font-bold tracking-wider">
                    Habilidad Condicional · {revealedOpponentHand.sourceCardName}
                  </span>
                  <h3 className="font-cinzel font-bold text-amber-100 text-lg">
                    Mano Revelada del Oponente ({revealedOpponentHand.cards.length} cartas)
                  </h3>
                </div>
              </div>
              <button
                onClick={() => {
                  const cb = revealedOpponentHand.onClose;
                  setRevealedOpponentHand(null);
                  cb?.();
                }}
                className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-neutral-400">
              Al infligir daño de combate al Mazo Castillo rival con <strong>{revealedOpponentHand.sourceCardName}</strong>, puedes observar todas las cartas en la mano de tu oponente. Haz clic en cualquier carta para examinarla en detalle.
            </p>
            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3 py-2 pr-1">
              {revealedOpponentHand.cards.length === 0 ? (
                <div className="col-span-2 sm:col-span-4 text-center py-10 text-neutral-500 italic">
                  La mano del rival está vacía en este momento.
                </div>
              ) : (
                revealedOpponentHand.cards.map((c, i) => (
                  <div
                    key={`${c.id}-${i}`}
                    className="flex flex-col items-center gap-1 cursor-pointer transform hover:scale-105 transition-transform p-2 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-amber-500/60"
                    onClick={() => {
                      openCardDetail(c, 'Mano del Oponente', false);
                    }}
                    title="Clic para examinar carta"
                  >
                    <MythosCard card={c} size="sm" interactive={false} />
                    <span className="text-[11px] text-neutral-300 font-cinzel truncate max-w-[130px] font-semibold text-center mt-1">
                      {c.name}
                    </span>
                    <span className="text-[9px] text-amber-500/80">
                      Coste: {c.cost} {c.strength !== undefined ? `· F:${c.strength}` : ''}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="pt-3 border-t border-neutral-800 flex justify-end">
              <button
                onClick={() => {
                  const cb = revealedOpponentHand.onClose;
                  setRevealedOpponentHand(null);
                  cb?.();
                }}
                className="px-5 py-2 rounded-xl font-cinzel font-bold text-xs bg-amber-600 hover:bg-amber-500 text-white transition-all shadow-lg hover:shadow-amber-500/20"
              >
                Continuar Duelo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FIELD INSPECTOR MODAL (Revisar cartas en juego y armas equipadas de ambos jugadores) */}
      <FieldInspectorModal
        isOpen={showFieldInspector}
        onClose={() => setShowFieldInspector(false)}
        playerState={player}
        cpuState={cpu}
        playerDeckName={playerDeckName}
        cpuDeckName={currentCpuDeckName}
        activePlayer={activePlayer}
        phase={phase}
        abilitiesUsedThisTurn={abilitiesUsedThisTurn}
        onInspectCard={(card, sourceZone, canPlay, playLabel, attachedWeapons, effectiveStrength) => {
          setInspectedCardData({
            card,
            sourceZone,
            canPlay,
            playLabel,
            attachedWeapons,
            effectiveStrength,
          });
        }}
        onActivateAbility={handleActivateInPlayAbility}
      />

      {/* RESPONSE WINDOW MODAL (Talismanes y Habilidades en Respuesta) */}
      <ResponseWindowModal
        isOpen={responseWindowState.isOpen}
        triggerEvent={responseWindowState.triggerEvent}
        title={responseWindowState.title}
        description={responseWindowState.description}
        sourceCard={responseWindowState.sourceCard}
        activeTurnPlayer={activePlayer}
        availableActions={availableResponseActions}
        onExecuteAction={handleExecuteResponseAction}
        onPassPriority={handlePassResponsePriority}
        onInspectCard={(card) => openCardDetail(card, 'Ventana de Respuesta')}
      />

      {/* ABILITY AUDIT MODAL (Auditoría completa de las 236 cartas) */}
      <AbilityAuditModal
        isOpen={showAuditModal}
        onClose={() => setShowAuditModal(false)}
        onInspectCard={(card) => openCardDetail(card, 'Auditoría D.A.R.')}
      />
    </div>
  );
};
