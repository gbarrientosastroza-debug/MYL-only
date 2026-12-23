import { CardData } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import { SavedDeck, saveUserDeck } from './deckStorage';

export type DeckArchetype = 'Caballero' | 'Dragón' | 'Faerie' | 'Control' | 'Equilibrado';

export interface RandomDeckOptions {
  archetype?: 'random' | DeckArchetype;
  goldCount?: 12 | 13 | 14 | 15 | 'auto';
  deckName?: string;
  cardPool?: CardData[];
  saveToVault?: boolean;
}

export interface DeckCompositionStats {
  totalCards: number;
  goldCount: number;
  allyCount: number;
  talismanCount: number;
  weaponCount: number;
  totemCount: number;
  avgCost: number;
  avgStrength: number;
  archetype: DeckArchetype;
  raceCounts: Record<string, number>;
  curve: {
    cost1: number;
    cost2: number;
    cost3: number;
    cost4Plus: number;
  };
}

export interface GeneratedRandomDeckResult {
  deck: SavedDeck;
  stats: DeckCompositionStats;
}

// Thematic random names generator
const NAME_TEMPLATES: Record<DeckArchetype, { prefixes: string[]; cores: string[]; suffixes: string[] }> = {
  Caballero: {
    prefixes: ['Legión', 'Guardia', 'Vanguardia', 'Hueste', 'Cruzada', 'Orden', 'Balas', 'Ejército'],
    cores: ['de Camelot', 'de la Mesa Redonda', 'del Rey Arturo', 'de los Paladines', 'de Britania', 'de Pendragón', 'de Avalon'],
    suffixes: ['del Alba', 'de Acero Sagrado', 'Invencible', 'de la Victoria', 'del Sol Naciente', 'de Honor y Sangre', 'Legendaria'],
  },
  Dragón: {
    prefixes: ['Furia', 'Ira', 'Vuelo', 'Aliento', 'Cuna', 'Garra', 'Dominio', 'Despertar'],
    cores: ['de los Dragones Sagrados', 'del Volcán Ancestral', 'de Fuego y Ceniza', 'del Dragón Dorado', 'de los Dragones de Eter', 'de las Tierras Altas'],
    suffixes: ['Devastador', 'de Llamas Eternas', 'del Juicio', 'Primordial', 'de Furia Mítica', 'Indomable', 'del Caos'],
  },
  Faerie: {
    prefixes: ['Sortilegio', 'Danza', 'Susurros', 'Corte', 'Encanto', 'Hechizo', 'Niebla', 'Ecos'],
    cores: ['del Bosque de Brocelianda', 'de las Faeries del Ocaso', 'del Anillo Faerie', 'de la Reina Morgause', 'del Reino Escondido', 'de Avalon'],
    suffixes: ['Ilusorio', 'de Magia Arcana', 'del Crepúsculo', 'de Luz y Sombras', 'de la Luna Plateada', 'Eterno'],
  },
  Control: {
    prefixes: ['Fortaleza', 'Baluarte', 'Asedio', 'Dominio', 'Muralla', 'Santuario', 'Custodia'],
    cores: ['de Tótems Arcanos', 'de Piedra y Runa', 'del Silencio Élfico', 'de la Última Canción', 'del Destierro', 'de los Sabios'],
    suffixes: ['Infranqueable', 'del Juicio Silente', 'de Protección Eterna', 'de Magia Ancestral', 'del Vigía'],
  },
  Equilibrado: {
    prefixes: ['Pacto', 'Alianza', 'Vanguardia', 'Concordia', 'Hermandad', 'Unión', 'Cohorte'],
    cores: ['de los Tres Reinos', 'Mitológica D.A.R.', 'de la Primera Era', 'de Leyendas Vivas', 'de los Cuatro Elementos', 'de la Espada y Hechizo'],
    suffixes: ['Equilibrada', 'de Maestría Táctica', 'de Gran Linaje', 'Imperial', 'Suprema', 'del Equilibrio'],
  },
};

function getRandomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function generateThematicDeckName(archetype: DeckArchetype): string {
  const t = NAME_TEMPLATES[archetype];
  const p = getRandomElement(t.prefixes);
  const c = getRandomElement(t.cores);
  const s = getRandomElement(t.suffixes);
  return `${p} ${c} ${s}`;
}

/**
 * Generates a completely legal, tournament-ready 50-card D.A.R. deck
 * with balanced Gold ratios (12 to 15 Golds), curve consistency,
 * and high strategic synergy.
 */
export function generateRandomDeck(options: RandomDeckOptions = {}): GeneratedRandomDeckResult {
  const basePool = options.cardPool && options.cardPool.length > 50 ? options.cardPool : CANONICAL_CARDS;

  // 1. Determine Archetype
  let chosenArchetype: DeckArchetype;
  if (!options.archetype || options.archetype === 'random') {
    const archetypes: DeckArchetype[] = ['Caballero', 'Dragón', 'Faerie', 'Control', 'Equilibrado'];
    chosenArchetype = getRandomElement(archetypes);
  } else {
    chosenArchetype = options.archetype;
  }

  // 2. Determine Gold count (12 to 15, default auto is weighted towards 13-14)
  let targetGoldCount: number;
  if (typeof options.goldCount === 'number' && options.goldCount >= 12 && options.goldCount <= 15) {
    targetGoldCount = options.goldCount;
  } else {
    // 13 (40%), 14 (40%), 12 (10%), 15 (10%)
    const rand = Math.random();
    if (rand < 0.1) targetGoldCount = 12;
    else if (rand < 0.5) targetGoldCount = 13;
    else if (rand < 0.9) targetGoldCount = 14;
    else targetGoldCount = 15;
  }

  // Remaining cards to reach exactly 50
  const nonGoldTarget = 50 - targetGoldCount; // 35 to 38 cards

  // Archetype distribution targets
  let targetTotems: number;
  let targetWeapons: number;
  let targetTalismans: number;

  if (chosenArchetype === 'Control') {
    targetTotems = Math.floor(Math.random() * 2) + 4; // 4 to 5
    targetWeapons = Math.floor(Math.random() * 2) + 1; // 1 to 2
    targetTalismans = Math.floor(Math.random() * 2) + 8; // 8 to 9
  } else if (chosenArchetype === 'Caballero') {
    targetWeapons = Math.floor(Math.random() * 2) + 4; // 4 to 5
    targetTotems = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetTalismans = Math.floor(Math.random() * 2) + 6; // 6 to 7
  } else if (chosenArchetype === 'Dragón') {
    targetWeapons = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetTotems = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetTalismans = Math.floor(Math.random() * 3) + 7; // 7 to 9
  } else if (chosenArchetype === 'Faerie') {
    targetWeapons = Math.floor(Math.random() * 2) + 1; // 1 to 2
    targetTotems = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetTalismans = Math.floor(Math.random() * 3) + 7; // 7 to 9
  } else {
    // Equilibrado
    targetTotems = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetWeapons = Math.floor(Math.random() * 2) + 2; // 2 to 3
    targetTalismans = Math.floor(Math.random() * 3) + 6; // 6 to 8
  }

  const targetAllies = nonGoldTarget - (targetTotems + targetWeapons + targetTalismans);

  // Card pool classification
  const poolGolds = shuffle(basePool.filter((c) => c.type === 'Oro'));
  const poolWeapons = shuffle(basePool.filter((c) => c.type === 'Arma'));
  const poolTotems = shuffle(basePool.filter((c) => c.type === 'Tótem'));
  const poolTalismans = shuffle(basePool.filter((c) => c.type === 'Talismán'));
  const poolAllies = shuffle(basePool.filter((c) => c.type === 'Aliado'));

  const cardCounts: Record<string, number> = {};
  const selectedCards: CardData[] = [];

  const canAddCard = (card: CardData): boolean => {
    const cur = cardCounts[card.name] || 0;
    const max = card.uniqueCard ? 1 : 3;
    return cur < max && selectedCards.length < 50;
  };

  const addCard = (card: CardData): boolean => {
    if (!canAddCard(card)) return false;
    cardCounts[card.name] = (cardCounts[card.name] || 0) + 1;
    selectedCards.push({
      ...card,
      id: `${card.id}-rnd-${selectedCards.length}`,
    });
    return true;
  };

  // 1. ADD GOLDS (Strictly targetGoldCount: 12-15)
  // Ensure we include 1-2 utility/ability Golds (e.g. Codex Artúricus, Mesa Redonda, Herrero) and diverse regular golds
  const abilityGolds = poolGolds.filter((g) => g.ability && g.ability.trim().length > 5);
  const regularGolds = poolGolds.filter((g) => !g.ability || g.ability.trim().length <= 5);

  let goldsAdded = 0;
  // Try to add 1 or 2 special ability golds (respecting Unique restriction)
  for (const g of abilityGolds) {
    if (goldsAdded >= Math.min(2, targetGoldCount)) break;
    if (addCard(g)) goldsAdded++;
  }

  // Fill remainder of golds with regular golds (1 to 2 copies for variety)
  let goldIdx = 0;
  while (goldsAdded < targetGoldCount && regularGolds.length > 0) {
    const g = regularGolds[goldIdx % regularGolds.length];
    const copies = Math.min(2, targetGoldCount - goldsAdded);
    for (let c = 0; c < copies; c++) {
      if (goldsAdded < targetGoldCount && addCard(g)) {
        goldsAdded++;
      }
    }
    goldIdx++;
  }

  // Fallback safety to guarantee exact gold count
  while (goldsAdded < targetGoldCount) {
    for (const g of poolGolds) {
      if (goldsAdded >= targetGoldCount) break;
      if (addCard(g)) goldsAdded++;
    }
  }

  // 2. ADD TÓTEMS (targetTotems)
  let totemsAdded = 0;
  // Prioritize synergy totems if applicable
  const preferredTotems = poolTotems.filter((t) => {
    if (chosenArchetype === 'Faerie') return t.name.toUpperCase().includes('ELFO') || t.name.toUpperCase().includes('RUNAS');
    if (chosenArchetype === 'Dragón') return t.name.toUpperCase().includes('CRISTAL') || t.name.toUpperCase().includes('ORO');
    if (chosenArchetype === 'Control') return true;
    return true;
  });

  for (const tot of preferredTotems) {
    if (totemsAdded >= targetTotems) break;
    const copies = tot.uniqueCard ? 1 : Math.min(2, targetTotems - totemsAdded);
    for (let c = 0; c < copies; c++) {
      if (totemsAdded < targetTotems && addCard(tot)) totemsAdded++;
    }
  }
  // Fill remainder of totems if needed
  while (totemsAdded < targetTotems) {
    const t = poolTotems[totemsAdded % poolTotems.length];
    if (!addCard(t)) break;
    totemsAdded++;
  }

  // 3. ADD ARMAS (targetWeapons)
  let weaponsAdded = 0;
  const preferredWeapons = poolWeapons.filter((w) => {
    if (chosenArchetype === 'Caballero') return w.name.toUpperCase().includes('EXCALIBUR') || w.name.toUpperCase().includes('ESPADA') || w.name.toUpperCase().includes('ARMADURA');
    return true;
  });

  for (const w of preferredWeapons) {
    if (weaponsAdded >= targetWeapons) break;
    const copies = w.uniqueCard ? 1 : Math.min(2, targetWeapons - weaponsAdded);
    for (let c = 0; c < copies; c++) {
      if (weaponsAdded < targetWeapons && addCard(w)) weaponsAdded++;
    }
  }
  while (weaponsAdded < targetWeapons) {
    const w = poolWeapons[weaponsAdded % poolWeapons.length];
    if (!addCard(w)) break;
    weaponsAdded++;
  }

  // 4. ADD TALISMANES (targetTalismans)
  // Ensure guaranteed response / annulment representation (Fe sin Límites, Dragón Dorado, Atraer la Tormenta)
  // and combat tricks / removal
  let talismansAdded = 0;
  const responseTalismans = poolTalismans.filter(
    (t) =>
      t.name.toUpperCase().includes('FE SIN LIMITE') ||
      t.name.toUpperCase().includes('DRAGON DORADO') ||
      t.name.toUpperCase().includes('ATRAER LA TORMENTA') ||
      t.name.toUpperCase().includes('CAPA DE INVISIBILIDAD')
  );
  const removalTalismans = poolTalismans.filter(
    (t) =>
      t.name.toUpperCase().includes('BOLA DE FUEGO') ||
      t.name.toUpperCase().includes('RELAMPAGO') ||
      t.name.toUpperCase().includes('DESTRUCCION') ||
      t.name.toUpperCase().includes('MANZANA')
  );
  const archetypeTalismans = poolTalismans.filter((t) => {
    if (chosenArchetype === 'Dragón') return t.name.toUpperCase().includes('DRAGON') || t.name.toUpperCase().includes('CUNA');
    if (chosenArchetype === 'Caballero') return t.name.toUpperCase().includes('BANQUETE') || t.name.toUpperCase().includes('CORONACION');
    if (chosenArchetype === 'Faerie') return t.name.toUpperCase().includes('MAGICO') || t.name.toUpperCase().includes('VIENTOS');
    return true;
  });

  // Always include 1-2 response/counter talismans
  for (const resp of responseTalismans) {
    if (talismansAdded >= 2) break;
    if (addCard(resp)) talismansAdded++;
  }

  // Include 2 removal talismans
  for (const rem of removalTalismans) {
    if (talismansAdded >= 4) break;
    if (addCard(rem)) talismansAdded++;
  }

  // Fill with archetype & general talismans
  for (const t of [...archetypeTalismans, ...poolTalismans]) {
    if (talismansAdded >= targetTalismans) break;
    const copies = t.uniqueCard ? 1 : Math.min(2, targetTalismans - talismansAdded);
    for (let c = 0; c < copies; c++) {
      if (talismansAdded < targetTalismans && addCard(t)) talismansAdded++;
    }
  }

  // 5. ADD ALIADOS (Curve-Balanced)
  // Divide allies by cost to guarantee early drops and prevent bricking:
  // - Cost 1: early game
  // - Cost 2: core body
  // - Cost 3: mid-range power
  // - Cost 4+: finishers
  const archetypeAllies = poolAllies.filter((a) => {
    if (chosenArchetype === 'Caballero') return a.race === 'Caballero';
    if (chosenArchetype === 'Dragón') return a.race === 'Dragón';
    if (chosenArchetype === 'Faerie') return a.race === 'Faerie';
    if (chosenArchetype === 'Control') return a.strength >= 3 || (a.ability || '').toLowerCase().includes('defen') || (a.ability || '').toLowerCase().includes('roba');
    return true;
  });

  const generalAllies = poolAllies;

  // We split archetype pool into curve buckets
  const alliesPool = [...archetypeAllies, ...generalAllies];
  const cost1Allies = alliesPool.filter((a) => a.cost <= 1);
  const cost2Allies = alliesPool.filter((a) => a.cost === 2);
  const cost3Allies = alliesPool.filter((a) => a.cost === 3);
  const cost4PlusAllies = alliesPool.filter((a) => a.cost >= 4);

  // Ideal distribution of allies:
  // Cost 1: ~4-6 cards
  // Cost 2: ~8-10 cards
  // Cost 3: ~6-8 cards
  // Cost 4+: ~3-5 cards
  const targetCost1 = Math.min(5, Math.floor(targetAllies * 0.22));
  const targetCost2 = Math.min(10, Math.floor(targetAllies * 0.38));
  const targetCost3 = Math.min(7, Math.floor(targetAllies * 0.25));
  const targetCost4Plus = targetAllies - (targetCost1 + targetCost2 + targetCost3);

  let alliesAdded = 0;

  const fillBucket = (bucket: CardData[], targetCount: number) => {
    let added = 0;
    for (const ally of bucket) {
      if (added >= targetCount || selectedCards.length >= 50) break;
      const copies = ally.uniqueCard ? 1 : Math.min(2, targetCount - added);
      for (let c = 0; c < copies; c++) {
        if (added < targetCount && addCard(ally)) {
          added++;
          alliesAdded++;
        }
      }
    }
  };

  fillBucket(cost1Allies, targetCost1);
  fillBucket(cost2Allies, targetCost2);
  fillBucket(cost3Allies, targetCost3);
  fillBucket(cost4PlusAllies, targetCost4Plus);

  // 6. FINAL ROUND: ENSURE EXACTLY 50 CARDS
  // If still below 50, add high-quality allies, talismans, or weapons without violating the 3-copies rule
  if (selectedCards.length < 50) {
    const fillerCandidates = [...archetypeAllies, ...poolTalismans, ...poolWeapons, ...poolTotems, ...poolAllies];
    for (const card of fillerCandidates) {
      if (selectedCards.length >= 50) break;
      addCard(card);
    }
  }

  // Safety loop if any weird constraint was hit
  while (selectedCards.length < 50) {
    for (const card of basePool) {
      if (selectedCards.length >= 50) break;
      if (card.type !== 'Oro' && canAddCard(card)) {
        addCard(card);
      }
    }
    // If somehow even non-golds were maxed, fill with canonical cards
    if (selectedCards.length < 50) {
      const fallback = CANONICAL_CARDS[selectedCards.length % CANONICAL_CARDS.length];
      selectedCards.push({
        ...fallback,
        id: `${fallback.id}-fill-${selectedCards.length}`,
      });
    }
  }

  // Final trim to exactly 50 cards
  const finalCards = selectedCards.slice(0, 50);

  // Calculate detailed stats
  const finalGolds = finalCards.filter((c) => c.type === 'Oro').length;
  const finalAllies = finalCards.filter((c) => c.type === 'Aliado').length;
  const finalTalismans = finalCards.filter((c) => c.type === 'Talismán').length;
  const finalWeapons = finalCards.filter((c) => c.type === 'Arma').length;
  const finalTotems = finalCards.filter((c) => c.type === 'Tótem').length;

  const raceCounts: Record<string, number> = {};
  finalCards.filter((c) => c.type === 'Aliado').forEach((a) => {
    raceCounts[a.race] = (raceCounts[a.race] || 0) + 1;
  });

  const avgCost = Number((finalCards.reduce((s, c) => s + c.cost, 0) / 50).toFixed(1));
  const alliesWithStrength = finalCards.filter((c) => c.type === 'Aliado');
  const avgStrength =
    alliesWithStrength.length > 0
      ? Number((alliesWithStrength.reduce((s, c) => s + c.strength, 0) / alliesWithStrength.length).toFixed(1))
      : 0;

  const curve = {
    cost1: finalCards.filter((c) => c.type === 'Aliado' && c.cost <= 1).length,
    cost2: finalCards.filter((c) => c.type === 'Aliado' && c.cost === 2).length,
    cost3: finalCards.filter((c) => c.type === 'Aliado' && c.cost === 3).length,
    cost4Plus: finalCards.filter((c) => c.type === 'Aliado' && c.cost >= 4).length,
  };

  const deckName = options.deckName && options.deckName.trim() ? options.deckName.trim() : generateThematicDeckName(chosenArchetype);

  const description = `Mazo D.A.R. 50 Cartas (${chosenArchetype}) · ${finalGolds} Oros, ${finalAllies} Aliados, ${finalTalismans} Talismanes, ${finalWeapons} Armas, ${finalTotems} Tótems.`;

  const now = Date.now();
  let savedDeck: SavedDeck;

  if (options.saveToVault !== false) {
    savedDeck = saveUserDeck(deckName, finalCards, undefined, description);
  } else {
    savedDeck = {
      id: `rnd-deck-${now}-${Math.random().toString(36).substring(2, 7)}`,
      name: deckName,
      description,
      cards: finalCards,
      createdAt: now,
      updatedAt: now,
      archetype: chosenArchetype,
      isPreset: false,
    };
  }

  return {
    deck: savedDeck,
    stats: {
      totalCards: 50,
      goldCount: finalGolds,
      allyCount: finalAllies,
      talismanCount: finalTalismans,
      weaponCount: finalWeapons,
      totemCount: finalTotems,
      avgCost,
      avgStrength,
      archetype: chosenArchetype,
      raceCounts,
      curve,
    },
  };
}
