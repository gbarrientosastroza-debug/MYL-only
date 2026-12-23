import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import confetti from 'canvas-confetti';
import { CardData } from '../types/card';
import { MythosCard } from './MythosCard';
import { soundFx } from '../utils/soundFx';

export interface PackChoiceResult {
  ok: boolean;
  cards?: CardData[];
  newCardNumbers?: number[];
  error?: string;
}

interface BoosterPackOpeningModalProps {
  isOpen: boolean;
  modeLabel: string;
  canOpenAnother: boolean;
  openAnotherLabel: string;
  userCollection: Record<number, number>;
  cardBackUrl?: string;
  onPickPack: () => Promise<PackChoiceResult>;
  onSelectCard: (card: CardData) => void;
  onClose: () => void;
}

type RitualStage = 'CHOOSE_PACK' | 'TEARING_PACK' | 'EMERGING_CARDS';

const BOOSTER_PACK_IMAGE_URL = '/assets/aistudio/SobredisenoEspadaSagrada_1_1024x1024_2x_70e64093.webp';

interface FoilPackStyle {
  id: number;
  title: string;
  subtitle: string;
  glowColor: string;
}

const FOIL_PACK_VARIANTS: FoilPackStyle[] = [
  {
    id: 0,
    title: 'Sobre I · Espada Sagrada',
    subtitle: 'Sobre I · Edición Espada Sagrada',
    glowColor: 'rgba(59, 130, 246, 0.45)',
  },
  {
    id: 1,
    title: 'Sobre II · Espada Sagrada',
    subtitle: 'Sobre II · Edición Espada Sagrada',
    glowColor: 'rgba(59, 130, 246, 0.45)',
  },
  {
    id: 2,
    title: 'Sobre III · Espada Sagrada',
    subtitle: 'Sobre III · Edición Espada Sagrada',
    glowColor: 'rgba(59, 130, 246, 0.45)',
  },
];

interface FoilBoosterPackProps {
  variant: FoilPackStyle;
  isTorn?: boolean;
  isOpeningGlow?: boolean;
  compact?: boolean;
}

const FoilBoosterPackVisual: React.FC<FoilBoosterPackProps> = ({
  variant,
  isTorn = false,
  isOpeningGlow = false,
  compact = false,
}) => {
  const sizeClass = compact
    ? 'w-[146px] h-[238px]'
    : 'w-[178px] h-[292px] sm:w-[202px] sm:h-[330px]';

  return (
    <div className={`relative ${sizeClass} select-none`}>
      {/* Glowing burst inside the opened mouth when torn */}
      <AnimatePresence>
        {isOpeningGlow && (
          <motion.div
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0.35, 1, 0.6], scale: [0.85, 1.15, 1] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65 }}
            className="absolute top-[3%] left-1/2 -translate-x-1/2 w-[150%] h-24 pointer-events-none z-30"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(251,191,36,0.8) 0%, rgba(59,130,246,0.32) 48%, transparent 75%)',
            }}
          />
        )}
      </AnimatePresence>

      {/* Top crimped foil tear strip (clipped top 11% of the official pack image) */}
      <motion.div
        initial={false}
        animate={
          isTorn
            ? { x: 120, y: -44, rotate: 24, opacity: 0 }
            : { x: 0, y: 0, rotate: 0, opacity: 1 }
        }
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-0 z-20 pointer-events-none"
        style={{ clipPath: 'inset(0 0 89% 0)' }}
      >
        <img
          src={BOOSTER_PACK_IMAGE_URL}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-contain select-none"
          draggable={false}
        />
      </motion.div>

      {/* Main Pack Body (clipped lower 89% when torn, seamless when closed) */}
      <div
        className="absolute inset-0 z-10"
        style={{
          clipPath: isTorn ? 'inset(11% 0 0 0)' : 'inset(10.8% 0 0 0)',
          filter: `drop-shadow(0 18px 28px ${variant.glowColor})`,
        }}
      >
        <img
          src={BOOSTER_PACK_IMAGE_URL}
          alt={variant.title}
          className="w-full h-full object-contain select-none"
          draggable={false}
        />

        {/* Subtle golden glow inside the torn seam */}
        {isTorn && (
          <div
            className="absolute top-[11%] inset-x-[8%] h-3 bg-gradient-to-b from-amber-300/85 via-amber-500/35 to-transparent pointer-events-none"
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
};

// Origin offsets so each of the 5 cards visually shoots out from the center pack mouth below
const CARD_ORIGIN_OFFSETS = [
  { x: 240, y: 230, rotate: -14 },
  { x: 120, y: 235, rotate: -7 },
  { x: 0, y: 240, rotate: 0 },
  { x: -120, y: 235, rotate: 7 },
  { x: -240, y: 230, rotate: 14 },
];

export const BoosterPackOpeningModal: React.FC<BoosterPackOpeningModalProps> = ({
  isOpen,
  modeLabel,
  canOpenAnother,
  openAnotherLabel,
  userCollection,
  cardBackUrl,
  onPickPack,
  onSelectCard,
  onClose,
}) => {
  const [stage, setStage] = useState<RitualStage>('CHOOSE_PACK');
  const [selectedPackIdx, setSelectedPackIdx] = useState<number | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [isPackTorn, setIsPackTorn] = useState<boolean>(false);
  const [cards, setCards] = useState<CardData[]>([]);
  const [newCardNumbers, setNewCardNumbers] = useState<number[]>([]);
  const [revealedFlags, setRevealedFlags] = useState<boolean[]>([false, false, false, false, false]);
  const [error, setError] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const resetRitual = useCallback(() => {
    clearTimers();
    setStage('CHOOSE_PACK');
    setSelectedPackIdx(null);
    setIsFetching(false);
    setIsPackTorn(false);
    setCards([]);
    setNewCardNumbers([]);
    setRevealedFlags([false, false, false, false, false]);
    setError(null);
  }, [clearTimers]);

  useEffect(() => {
    if (isOpen) {
      resetRitual();
    } else {
      clearTimers();
    }
    return () => clearTimers();
  }, [isOpen, resetRitual, clearTimers]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isFetching) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFetching, onClose]);

  const fireRarityCelebration = useCallback((rarity: string) => {
    if (rarity === 'Ultra Real') {
      soundFx.playRareReveal();
      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.5 },
        colors: ['#fbbf24', '#f59e0b', '#fef08a', '#ffffff'],
      });
    } else if (rarity === 'Real') {
      soundFx.playRareReveal();
      confetti({
        particleCount: 45,
        spread: 55,
        origin: { y: 0.55 },
        colors: ['#eab308', '#fde047', '#f59e0b'],
      });
    } else {
      soundFx.playCardFlick();
    }
  }, []);

  const handleChoosePack = async (packIdx: number) => {
    if (stage !== 'CHOOSE_PACK' || isFetching) return;
    soundFx.playGoldClink();
    setError(null);
    setSelectedPackIdx(packIdx);
    setStage('TEARING_PACK');
    setIsFetching(true);
    setIsPackTorn(false);

    try {
      const res = await onPickPack();
      if (!res.ok || !res.cards || res.cards.length === 0) {
        setError(res.error || 'No se pudo abrir el sobre seleccionado.');
        setIsFetching(false);
        return;
      }

      setCards(res.cards);
      setNewCardNumbers(res.newCardNumbers || []);
      setRevealedFlags(res.cards.map(() => false));
      setIsFetching(false);

      // Tear top foil strip open, then launch cards out of the pack
      scheduleTimer(() => {
        soundFx.playPackRip();
        setIsPackTorn(true);
      }, 180);

      scheduleTimer(() => {
        soundFx.playSummon();
        setStage('EMERGING_CARDS');
      }, 640);
    } catch {
      setError('Error de conexión al abrir el sobre.');
      setIsFetching(false);
    }
  };

  const handleRevealSingleCard = (idx: number) => {
    const card = cards[idx];
    if (!card) return;
    if (revealedFlags[idx]) {
      soundFx.playCardFlick();
      onSelectCard(card);
      return;
    }

    setRevealedFlags((prev) => {
      const next = [...prev];
      next[idx] = true;
      return next;
    });
    fireRarityCelebration(card.rarity);
  };

  const handleRevealAllCards = () => {
    if (cards.length === 0) return;
    const unrevealedIndices = cards
      .map((_, i) => i)
      .filter((i) => !revealedFlags[i]);

    if (unrevealedIndices.length === 0) return;

    unrevealedIndices.forEach((cardIdx, step) => {
      scheduleTimer(() => {
        setRevealedFlags((prev) => {
          if (prev[cardIdx]) return prev;
          const next = [...prev];
          next[cardIdx] = true;
          return next;
        });
        const card = cards[cardIdx];
        if (card) {
          fireRarityCelebration(card.rarity);
        }
      }, step * 150);
    });
  };

  const handleSkipAnimation = () => {
    if (cards.length === 0) return;
    clearTimers();
    setIsPackTorn(true);
    setStage('EMERGING_CARDS');
    setRevealedFlags(cards.map(() => true));
    const hasHighRarity = cards.some((c) => c.rarity === 'Ultra Real' || c.rarity === 'Real');
    if (hasHighRarity) {
      soundFx.playRareReveal();
    } else {
      soundFx.playVictory();
    }
  };

  if (!isOpen) return null;

  const chosenVariant =
    selectedPackIdx !== null ? FOIL_PACK_VARIANTS[selectedPackIdx] : FOIL_PACK_VARIANTS[0];
  const revealedCount = revealedFlags.filter(Boolean).length;
  const allRevealed = cards.length > 0 && revealedCount === cards.length;

  return (
    <MotionConfig reducedMotion="user">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Apertura interactiva de sobres"
        className="fixed inset-0 z-50 bg-neutral-950/95 backdrop-blur-md flex flex-col justify-between overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
      >
        {/* Top Header */}
        <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 border-b border-neutral-800/90 pb-4 shrink-0">
          <div>
            <p className="text-xs font-cinzel font-semibold text-amber-400">
              {modeLabel}
            </p>
            <h2 className="text-2xl sm:text-3xl font-cinzel font-bold text-amber-100 mt-0.5">
              {stage === 'CHOOSE_PACK'
                ? 'Elige 1 de los 3 Sobres'
                : stage === 'TEARING_PACK'
                ? `Abriendo ${chosenVariant.title}`
                : allRevealed
                ? 'Cartas Obtenidas del Sobre'
                : 'Tus Cartas Salen del Sobre'}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {((stage === 'TEARING_PACK' && cards.length > 0) ||
              (stage === 'EMERGING_CARDS' && !allRevealed)) && (
              <button
                type="button"
                onClick={handleSkipAnimation}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium border border-neutral-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Saltar animación
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isFetching}
              className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>

        {/* Center Stage */}
        <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col items-center justify-center py-6">
          {error ? (
            <div className="max-w-md w-full bg-neutral-900 border border-red-500/50 rounded-2xl p-6 text-center space-y-4">
              <p className="text-sm text-red-200">{error}</p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={resetRitual}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {/* STAGE 1: CHOOSE 1 OF 3 PACKS */}
              {stage === 'CHOOSE_PACK' && (
                <motion.div
                  key="stage-choose"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="w-full flex flex-col items-center gap-8"
                >
                  <p className="text-sm text-neutral-300 text-center max-w-xl">
                    Selecciona cualquiera de los tres sobres sellados para rasgar el sello y liberar tus 5 cartas coleccionables.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-10 items-center justify-items-center">
                    {FOIL_PACK_VARIANTS.map((variant, idx) => (
                      <motion.button
                        key={variant.id}
                        type="button"
                        initial={{ opacity: 0, y: 22 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.08, duration: 0.3 }}
                        whileHover={{ y: -12, scale: 1.04 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => handleChoosePack(idx)}
                        aria-label={`Elegir ${variant.title}`}
                        className="group flex flex-col items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl p-2 cursor-pointer"
                      >
                        <FoilBoosterPackVisual variant={variant} />
                        <span className="text-xs font-cinzel font-semibold text-amber-300 group-hover:text-amber-100 transition-colors whitespace-nowrap">
                          Elegir este sobre
                        </span>
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* STAGE 2: SELECTED PACK CENTERED & TEARING */}
              {stage === 'TEARING_PACK' && (
                <motion.div
                  key="stage-tearing"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="flex flex-col items-center justify-center gap-6"
                >
                  <motion.div
                    animate={
                      isFetching
                        ? { scale: [1, 1.03, 1], rotate: [0, -1.2, 1.2, 0] }
                        : isPackTorn
                        ? { scale: 1.06, y: 8 }
                        : { scale: 1.04 }
                    }
                    transition={
                      isFetching
                        ? { repeat: Infinity, duration: 0.45 }
                        : { duration: 0.35 }
                    }
                  >
                    <FoilBoosterPackVisual
                      variant={chosenVariant}
                      isTorn={isPackTorn}
                      isOpeningGlow={isPackTorn}
                    />
                  </motion.div>
                  <p className="text-sm font-cinzel text-amber-200">
                    {isFetching
                      ? 'Preparando cartas del sobre...'
                      : isPackTorn
                      ? '¡Sello rasgado! Liberando cartas...'
                      : 'Abriendo sello metálico...'}
                  </p>
                </motion.div>
              )}

              {/* STAGE 3: CARDS EMERGE OUT OF THE OPEN PACK */}
              {stage === 'EMERGING_CARDS' && (
                <motion.div
                  key="stage-emerging"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="w-full flex flex-col items-center gap-6"
                >
                  {/* 5 Card Slots emerging upward from the open pack below */}
                  <div className="w-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5 justify-items-center items-start">
                    {cards.map((card, idx) => {
                      const isRevealed = revealedFlags[idx];
                      const isNew = newCardNumbers.includes(card.number);
                      const totalOwned = userCollection[card.number] || 1;
                      const origin = CARD_ORIGIN_OFFSETS[idx] || { x: 0, y: 220, rotate: 0 };
                      const isHighRarity =
                        card.rarity === 'Ultra Real' || card.rarity === 'Real';

                      return (
                        <motion.div
                          key={`${card.number}-${idx}`}
                          initial={{
                            x: origin.x,
                            y: origin.y,
                            scale: 0.35,
                            rotate: origin.rotate,
                            opacity: 0,
                          }}
                          animate={{
                            x: 0,
                            y: 0,
                            scale: 1,
                            rotate: 0,
                            opacity: 1,
                          }}
                          transition={{
                            delay: idx * 0.13,
                            type: 'spring',
                            stiffness: 205,
                            damping: 20,
                          }}
                          className="flex flex-col items-center gap-2.5 w-full max-w-[205px]"
                        >
                          {/* Unboxed metadata header above card (Zero-Pill Rule) */}
                          <div className="h-5 flex items-center justify-center gap-2 text-xs tabular-nums">
                            {isRevealed ? (
                              <>
                                <span
                                  className={`font-cinzel font-bold ${
                                    card.rarity === 'Ultra Real'
                                      ? 'text-amber-300'
                                      : card.rarity === 'Real'
                                      ? 'text-yellow-300'
                                      : card.rarity === 'Cortesano'
                                      ? 'text-red-300'
                                      : 'text-sky-300'
                                  }`}
                                >
                                  {card.rarity}
                                </span>
                                <span aria-hidden="true" className="text-neutral-600">
                                  ·
                                </span>
                                <span
                                  className={
                                    isNew
                                      ? 'text-emerald-400 font-semibold'
                                      : 'text-neutral-400'
                                  }
                                >
                                  {isNew ? 'Nueva' : `Total x${totalOwned}`}
                                </span>
                              </>
                            ) : (
                              <span className="text-neutral-400">
                                Toca para revelar
                              </span>
                            )}
                          </div>

                          {/* Card with rarity aura & 3D flip */}
                          <motion.div
                            whileHover={!isRevealed ? { y: -6, scale: 1.03 } : { scale: 1.02 }}
                            className={`rounded-xl p-1 transition-shadow ${
                              !isRevealed && isHighRarity
                                ? 'shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                                : isRevealed && card.rarity === 'Ultra Real'
                                ? 'shadow-[0_0_28px_rgba(251,191,36,0.55)]'
                                : isRevealed && card.rarity === 'Real'
                                ? 'shadow-[0_0_20px_rgba(234,179,8,0.35)]'
                                : ''
                            }`}
                          >
                            <MythosCard
                              card={card}
                              size="sm"
                              interactive={isRevealed}
                              isFlipped={!isRevealed}
                              cardBackUrl={cardBackUrl}
                              onClick={() => handleRevealSingleCard(idx)}
                            />
                          </motion.div>

                          {/* Card Name & Type below */}
                          <div className="text-center min-h-[36px]">
                            {isRevealed ? (
                              <>
                                <div className="text-xs font-cinzel font-bold text-white truncate max-w-[165px]">
                                  {card.name}
                                </div>
                                <div className="text-[11px] text-neutral-400 tabular-nums">
                                  {card.type} · Coste {card.cost}
                                </div>
                              </>
                            ) : (
                              <div className="text-[11px] text-neutral-500">
                                Carta {idx + 1} de {cards.length}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>

                  {/* Opened Foil Pack resting right underneath the emerging cards */}
                  <div className="flex flex-col md:flex-row items-center justify-center gap-6 pt-2">
                    <motion.div
                      initial={{ y: 20, opacity: 0.9, scale: 1 }}
                      animate={{ y: 0, opacity: allRevealed ? 0.65 : 1, scale: allRevealed ? 0.88 : 0.95 }}
                      transition={{ duration: 0.35 }}
                    >
                      <FoilBoosterPackVisual
                        variant={chosenVariant}
                        isTorn={true}
                        isOpeningGlow={!allRevealed}
                        compact={true}
                      />
                    </motion.div>

                    <div className="flex flex-col items-center md:items-start gap-3 text-center md:text-left">
                      <p className="text-xs text-neutral-300 max-w-xs">
                        {allRevealed
                          ? 'Las 5 cartas ya fueron guardadas en tu colección y están disponibles en tu Mazo Castillo.'
                          : 'Haz clic en cada carta para voltearla o revélalas todas a la vez.'}
                      </p>

                      <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                        {!allRevealed ? (
                          <button
                            type="button"
                            onClick={handleRevealAllCards}
                            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Revelar Todas ({cards.length - revealedCount})
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={onClose}
                              className="px-5 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-cinzel font-bold uppercase tracking-wider border border-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Guardar y Cerrar
                            </button>
                            {canOpenAnother && (
                              <button
                                type="button"
                                onClick={resetRitual}
                                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {openAnotherLabel}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>

        {/* Bottom Quiet Footer Hint */}
        <div className="max-w-6xl w-full mx-auto pt-3 border-t border-neutral-900 flex items-center justify-between text-xs text-neutral-500 shrink-0">
          <span>{chosenVariant.subtitle}</span>
          <span>
            {allRevealed
              ? 'Toca cualquier carta para inspeccionarla en detalle'
              : 'Pulsa Esc o Cerrar para volver a la tienda'}
          </span>
        </div>
      </div>
    </MotionConfig>
  );
};
