import { CardData, CardRarity } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';

export type StarterRace = 'Caballero' | 'Dragón' | 'Faerie';

export const PACK_COST_POINTS = 100;
export const WIN_REWARD_POINTS = 20;   // 5 wins = 100 pts = 1 pack
export const LOSS_REWARD_POINTS = 10;  // 10 losses = 100 pts = 1 pack
export const CARDS_PER_PACK = 5;
export const STARTER_FREE_PACKS = 2;   // 2 free packs on first registration
export const PERIODIC_PACK_INTERVAL_MS = 48 * 60 * 60 * 1000; // 1 free non-stackable pack every 2 days

export const RARITY_DROP_INFO: Array<{
  rarity: CardRarity;
  label: string;
  avgRateText: string;
  description: string;
}> = [
  {
    rarity: 'Vasallo',
    label: 'Vasallo (Común)',
    avgRateText: '55.8%',
    description: 'Cartas 1–3: Vasallo o Cortesano · Carta 5: 55.8% de aparición.',
  },
  {
    rarity: 'Cortesano',
    label: 'Cortesano (Infrecuente)',
    avgRateText: '32.8%',
    description: 'Disponible en los 5 espacios del sobre · Carta 5: 32.8% de aparición.',
  },
  {
    rarity: 'Real',
    label: 'Real (Rara)',
    avgRateText: '8.9%',
    description: '8% en la 4ta carta y 8.9% en la última carta del sobre.',
  },
  {
    rarity: 'Ultra Real',
    label: 'Ultra Real (Mítica)',
    avgRateText: '2.5%',
    description: 'Exclusiva de la última carta (5ta) del sobre con 2.5% de aparición.',
  },
];

export const STARTER_RACE_INFO: Array<{
  race: StarterRace;
  title: string;
  subtitle: string;
  emblem: string;
  description: string;
}> = [
  {
    race: 'Caballero',
    title: 'Mazo Básico: Caballeros',
    subtitle: 'Orden de Camelot · Defensa y Sinergia de Armas',
    emblem: '🛡️',
    description: 'Aliados Caballeros disciplinados con apoyo de armas y talismanes tácticos para dominar la línea de batalla.',
  },
  {
    race: 'Dragón',
    title: 'Mazo Básico: Dragones',
    subtitle: 'Furia Escarlata · Fuerza Bruta y Daño al Castillo',
    emblem: '🐉',
    description: 'Aliados Dragón de gran fuerza ofensiva acompañados de talismanes de destrucción directa.',
  },
  {
    race: 'Faerie',
    title: 'Mazo Básico: Faeries',
    subtitle: 'Corte del Bosque · Control, Evasión y Reciclaje',
    emblem: '🧚',
    description: 'Aliados Faerie ágiles que controlan el cementerio, barajan amenazas y generan ventaja de cartas.',
  },
];

/**
 * Builds the official 50-card Starter Basic Deck for the chosen Ally Race.
 * Strictly uses Vasallo and Cortesano cards (no Real / Ultra Real cards)
 * so players unlock rarer cards through 5-card booster packs.
 */
export function buildStarterRaceDeck(race: StarterRace): CardData[] {
  const result: CardData[] = [];
  const counts: Record<number, number> = {};

  const addCopies = (card: CardData, desiredCopies: number) => {
    const maxCopy = card.uniqueCard ? 1 : Math.min(3, desiredCopies);
    for (let i = 0; i < maxCopy; i++) {
      if (result.length >= 50) return;
      const cur = counts[card.number] || 0;
      const limit = card.uniqueCard ? 1 : 3;
      if (cur >= limit) return;
      counts[card.number] = cur + 1;
      result.push({
        ...card,
        id: `${card.id}-starter-${result.length}`,
      });
    }
  };

  // 1. 24 Allies of the chosen race (Vasallo first, then Cortesano, max 2 copies each)
  const raceVasallos = CANONICAL_CARDS.filter(
    (c) => c.type === 'Aliado' && c.race === race && c.rarity === 'Vasallo'
  );
  const raceCortesanos = CANONICAL_CARDS.filter(
    (c) => c.type === 'Aliado' && c.race === race && c.rarity === 'Cortesano'
  );

  for (const ally of raceVasallos) {
    if (result.length >= 20) break;
    addCopies(ally, 2);
  }
  for (const ally of raceCortesanos) {
    if (result.length >= 24) break;
    addCopies(ally, 2);
  }
  // Top up to 24 allies if needed
  for (const ally of [...raceVasallos, ...raceCortesanos]) {
    if (result.length >= 24) break;
    addCopies(ally, 1);
  }

  // 2. 14 Golds (Vasallo Oros, max 2 copies each)
  const basicGolds = CANONICAL_CARDS.filter(
    (c) => c.type === 'Oro' && c.rarity === 'Vasallo'
  );
  for (const gold of basicGolds) {
    if (result.length >= 38) break;
    addCopies(gold, 2);
  }

  // 3. 12 Basic Spells / Weapons / Totems (Vasallo then Cortesano)
  const basicWeapons = CANONICAL_CARDS.filter(
    (c) => c.type === 'Arma' && (c.rarity === 'Vasallo' || c.rarity === 'Cortesano')
  );
  const basicTalismans = CANONICAL_CARDS.filter(
    (c) => c.type === 'Talismán' && (c.rarity === 'Vasallo' || c.rarity === 'Cortesano')
  );
  const basicTotems = CANONICAL_CARDS.filter(
    (c) => c.type === 'Tótem' && (c.rarity === 'Vasallo' || c.rarity === 'Cortesano')
  );

  for (const w of basicWeapons.slice(0, 2)) {
    if (result.length >= 42) break;
    addCopies(w, 2);
  }
  for (const tot of basicTotems.slice(0, 1)) {
    if (result.length >= 44) break;
    addCopies(tot, 2);
  }
  for (const tal of basicTalismans) {
    if (result.length >= 50) break;
    addCopies(tal, 2);
  }

  // Fallback fill to guarantee exactly 50 cards from Vasallo pool
  const vasalloFallback = CANONICAL_CARDS.filter((c) => c.rarity === 'Vasallo');
  for (const c of vasalloFallback) {
    if (result.length >= 50) break;
    addCopies(c, 1);
  }

  return result.slice(0, 50);
}

/**
 * Converts a list of cards into a card-number -> owned-quantity map.
 */
export function buildCollectionFromCards(cards: CardData[]): Record<number, number> {
  const col: Record<number, number> = {};
  for (const card of cards) {
    col[card.number] = (col[card.number] || 0) + 1;
  }
  return col;
}

/**
 * Validates that a deck complies with:
 * - Only cards owned in `collection` (count <= collection[card.number])
 * - DAR copy rules (<= 1 if uniqueCard, <= 3 otherwise)
 * - Max 50 cards (or exact 50 for official duels)
 */
export function validateDeckAgainstCollection(
  deckCards: CardData[],
  collection: Record<number, number>,
  requireExact50: boolean = false
): { valid: boolean; reason?: string } {
  if (!Array.isArray(deckCards)) {
    return { valid: false, reason: 'Mazo inválido.' };
  }
  if (requireExact50 && deckCards.length !== 50) {
    return { valid: false, reason: `El mazo debe tener exactamente 50 cartas (tiene ${deckCards.length}).` };
  }
  if (deckCards.length > 50) {
    return { valid: false, reason: 'El mazo no puede superar las 50 cartas.' };
  }

  const usedCounts: Record<number, number> = {};
  for (const rawCard of deckCards) {
    const canonical = CANONICAL_CARDS.find((c) => c.number === rawCard.number);
    if (!canonical) {
      return { valid: false, reason: `La carta "${rawCard.name}" no pertenece a la colección oficial.` };
    }
    const nextCount = (usedCounts[canonical.number] || 0) + 1;
    const owned = collection[canonical.number] || 0;
    if (nextCount > owned) {
      return {
        valid: false,
        reason: `No posees suficientes copias de "${canonical.name}" (en mazo: ${nextCount}, en colección: ${owned}).`,
      };
    }
    const maxDar = canonical.uniqueCard ? 1 : 3;
    if (nextCount > maxDar) {
      return {
        valid: false,
        reason: `Excede el límite reglamentario de ${maxDar} copia(s) para "${canonical.name}".`,
      };
    }
    usedCounts[canonical.number] = nextCount;
  }

  return { valid: true };
}

/**
 * Removes excess copies from a deck if the user lost a card (e.g. via Online Wager).
 */
export function trimDeckToCollection(
  deckCards: CardData[],
  collection: Record<number, number>
): CardData[] {
  const used: Record<number, number> = {};
  const trimmed: CardData[] = [];
  for (const c of deckCards) {
    const owned = collection[c.number] || 0;
    const cur = used[c.number] || 0;
    if (cur < owned) {
      used[c.number] = cur + 1;
      trimmed.push(c);
    }
  }
  return trimmed;
}
