import { CardData, CardRarity, CardRace } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';

export type CpuDifficulty = 1 | 2 | 3 | 4 | 5;

export interface CampaignStage {
  id: string;
  campaignId: string;
  stageNumber: number; // 1..5
  title: string;
  enemyName: string;
  enemyTitle: string;
  difficulty: CpuDifficulty;
  difficultyLabel: string;
  description: string;
  firstClearBonusPoints: number;
  themeRace: CardRace | 'Mixto';
  aceCardNumber: number;
  deckProfile: {
    maxReal: number;
    maxUltraReal: number;
    maxCortesano: number;
    preferredKeywords: string[];
  };
}

export interface CampaignDefinition {
  id: string;
  name: string;
  subtitle: string;
  themeRace: CardRace | 'Mixto';
  description: string;
  completionAchievementId: string;
  stages: CampaignStage[];
}

export const CAMPAIGNS: CampaignDefinition[] = [
  {
    id: 'camp_camelot',
    name: 'Campaña I: La Mesa Redonda',
    subtitle: 'Caballeros de Britania · Dificultad Progresiva',
    themeRace: 'Caballero',
    description:
      'Enfrenta a las huestes de Camelot desde jóvenes escuderos hasta el propio Rey Arturo con Excalibur y aliados legendarios.',
    completionAchievementId: 'ach_camp_camelot',
    stages: [
      {
        id: 'camp_camelot_1',
        campaignId: 'camp_camelot',
        stageNumber: 1,
        title: 'Escaramuza en la Frontera',
        enemyName: 'Escudero Percival',
        enemyTitle: 'Aprendiz de Camelot',
        difficulty: 1,
        difficultyLabel: 'Nivel 1 · Aprendiz',
        description:
          'Mazo introductorio compuesto exclusivamente por cartas Vasallo de bajo coste y ataques individuales.',
        firstClearBonusPoints: 20,
        themeRace: 'Caballero',
        aceCardNumber: 74,
        deckProfile: {
          maxCortesano: 0,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['CABALLERO'],
        },
      },
      {
        id: 'camp_camelot_2',
        campaignId: 'camp_camelot',
        stageNumber: 2,
        title: 'Murallas de Winchester',
        enemyName: 'Capitán Kay',
        enemyTitle: 'Guardia de la Corte',
        difficulty: 2,
        difficultyLabel: 'Nivel 2 · Veterano',
        description:
          'Incorpora Caballeros Cortesanos, armas básicas de refuerzo y mejor defensa en Línea.',
        firstClearBonusPoints: 30,
        themeRace: 'Caballero',
        aceCardNumber: 79,
        deckProfile: {
          maxCortesano: 14,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['CABALLERO', 'ESPADA'],
        },
      },
      {
        id: 'camp_camelot_3',
        campaignId: 'camp_camelot',
        stageNumber: 3,
        title: 'Torneo de la Tabla',
        enemyName: 'Sir Gawain',
        enemyTitle: 'Caballero del Sol',
        difficulty: 3,
        difficultyLabel: 'Nivel 3 · Comandante',
        description:
          'Despliega aliados con armas equipadas, talismanes tácticos y sus primeras cartas Reales.',
        firstClearBonusPoints: 45,
        themeRace: 'Caballero',
        aceCardNumber: 13,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 5,
          maxUltraReal: 0,
          preferredKeywords: ['GAWAIN', 'CABALLERO', 'ESPADA', 'LANZA'],
        },
      },
      {
        id: 'camp_camelot_4',
        campaignId: 'camp_camelot',
        stageNumber: 4,
        title: 'Duelo en el Puente',
        enemyName: 'Sir Lancelot',
        enemyTitle: 'Paladín Invencible',
        difficulty: 4,
        difficultyLabel: 'Nivel 4 · Maestro',
        description:
          'Mazo optimizado con abundantes cartas Reales, armas legendarias y agresividad constante.',
        firstClearBonusPoints: 60,
        themeRace: 'Caballero',
        aceCardNumber: 8,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 11,
          maxUltraReal: 1,
          preferredKeywords: ['LANCELOT', 'EXCALIBUR', 'FE SIN LIMITES'],
        },
      },
      {
        id: 'camp_camelot_5',
        campaignId: 'camp_camelot',
        stageNumber: 5,
        title: 'El Trono de Britania',
        enemyName: 'Rey Arturo Pendragon',
        enemyTitle: 'Soberano de Camelot',
        difficulty: 5,
        difficultyLabel: 'Nivel 5 · Leyenda',
        description:
          'Mazo definitivo de élite con Rey Arturo, Merlín, Excalibur y estrategia coordinada de torneo.',
        firstClearBonusPoints: 90,
        themeRace: 'Caballero',
        aceCardNumber: 1,
        deckProfile: {
          maxCortesano: 16,
          maxReal: 14,
          maxUltraReal: 4,
          preferredKeywords: ['REY ARTURO', 'EXCALIBUR', 'MERLIN', 'FE SIN LIMITES', 'CABALLERO'],
        },
      },
    ],
  },
  {
    id: 'camp_dragons',
    name: 'Campaña II: Furia de Dragones',
    subtitle: 'Nido Escarlata · Poder Bruto Escalonado',
    themeRace: 'Dragón',
    description:
      'Asciende por las cumbres volcánicas enfrentando dragones cada vez más feroces hasta despertar al Dragón Dorado.',
    completionAchievementId: 'ach_camp_dragons',
    stages: [
      {
        id: 'camp_dragons_1',
        campaignId: 'camp_dragons',
        stageNumber: 1,
        title: 'Cueva del Cenizal',
        enemyName: 'Cría de Fuego',
        enemyTitle: 'Explorador Alado',
        difficulty: 1,
        difficultyLabel: 'Nivel 1 · Aprendiz',
        description:
          'Dragones Vasallo de fuerza moderada y talismanes simples para iniciar la travesía.',
        firstClearBonusPoints: 20,
        themeRace: 'Dragón',
        aceCardNumber: 160,
        deckProfile: {
          maxCortesano: 0,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['DRAGON'],
        },
      },
      {
        id: 'camp_dragons_2',
        campaignId: 'camp_dragons',
        stageNumber: 2,
        title: 'Desfiladero de Obsidiana',
        enemyName: 'Dragón de Cobre',
        enemyTitle: 'Guardián del Paso',
        difficulty: 2,
        difficultyLabel: 'Nivel 2 · Veterano',
        description:
          'Acelera su reserva con oros temáticos e invoca dragones Cortesanos de mayor fuerza.',
        firstClearBonusPoints: 30,
        themeRace: 'Dragón',
        aceCardNumber: 164,
        deckProfile: {
          maxCortesano: 14,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['DRAGON', 'COBRIZO'],
        },
      },
      {
        id: 'camp_dragons_3',
        campaignId: 'camp_dragons',
        stageNumber: 3,
        title: 'Santuario de la Cuna',
        enemyName: 'Guardián de la Cuna',
        enemyTitle: 'Señor de Escamas',
        difficulty: 3,
        difficultyLabel: 'Nivel 3 · Comandante',
        description:
          'Combina tótems de apoyo, dragones Reales y daño directo constante contra tu Mazo Castillo.',
        firstClearBonusPoints: 45,
        themeRace: 'Dragón',
        aceCardNumber: 27,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 5,
          maxUltraReal: 0,
          preferredKeywords: ['CUNA', 'DRAGON', 'BOLA DE FUEGO'],
        },
      },
      {
        id: 'camp_dragons_4',
        campaignId: 'camp_dragons',
        stageNumber: 4,
        title: 'Tormenta de Plata',
        enemyName: 'Dragón de la Plata',
        enemyTitle: 'Azote Celestial',
        difficulty: 4,
        difficultyLabel: 'Nivel 4 · Maestro',
        description:
          'Presión aérea implacable con dragones Reales, robo adicional y desgaste masivo de castillo.',
        firstClearBonusPoints: 60,
        themeRace: 'Dragón',
        aceCardNumber: 162,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 11,
          maxUltraReal: 1,
          preferredKeywords: ['PLATA', 'ETER', 'DEMONIO', 'DRAGON'],
        },
      },
      {
        id: 'camp_dragons_5',
        campaignId: 'camp_dragons',
        stageNumber: 5,
        title: 'Nido del Dragón Dorado',
        enemyName: 'Dragón Dorado Ancestral',
        enemyTitle: 'Emperador del Cielo',
        difficulty: 5,
        difficultyLabel: 'Nivel 5 · Leyenda',
        description:
          'Mazo maestro con Dragón Dorado, múltiples dragones Ultra Reales y control total de combate.',
        firstClearBonusPoints: 90,
        themeRace: 'Dragón',
        aceCardNumber: 4,
        deckProfile: {
          maxCortesano: 16,
          maxReal: 14,
          maxUltraReal: 4,
          preferredKeywords: ['DORADO', 'PLATA', 'CUNA', 'DRAGON'],
        },
      },
    ],
  },
  {
    id: 'camp_avalon',
    name: 'Campaña III: Sombras de Avalon',
    subtitle: 'Corte Faerie y Control · Estrategia Avanzada',
    themeRace: 'Faerie',
    description:
      'Supera las ilusiones del bosque encantado enfrentando estrategias de robo, reciclaje, tótems y destierro.',
    completionAchievementId: 'ach_camp_avalon',
    stages: [
      {
        id: 'camp_avalon_1',
        campaignId: 'camp_avalon',
        stageNumber: 1,
        title: 'Sendero del Claro',
        enemyName: 'Pixie Travieso',
        enemyTitle: 'Centinela del Bosque',
        difficulty: 1,
        difficultyLabel: 'Nivel 1 · Aprendiz',
        description:
          'Hadas Vasallo ágiles con trucos sencillos de combate y defensa inicial.',
        firstClearBonusPoints: 20,
        themeRace: 'Faerie',
        aceCardNumber: 170,
        deckProfile: {
          maxCortesano: 0,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['FAERIE', 'PIXIE'],
        },
      },
      {
        id: 'camp_avalon_2',
        campaignId: 'camp_avalon',
        stageNumber: 2,
        title: 'Circulo de Niebla',
        enemyName: 'Silfide del Lago',
        enemyTitle: 'Tejedora Arcana',
        difficulty: 2,
        difficultyLabel: 'Nivel 2 · Veterano',
        description:
          'Introduce Faeries Cortesanas, tótems de desgaste y manipulación del cementerio.',
        firstClearBonusPoints: 30,
        themeRace: 'Faerie',
        aceCardNumber: 173,
        deckProfile: {
          maxCortesano: 14,
          maxReal: 0,
          maxUltraReal: 0,
          preferredKeywords: ['FAERIE', 'POOKA', 'BRUJA'],
        },
      },
      {
        id: 'camp_avalon_3',
        campaignId: 'camp_avalon',
        stageNumber: 3,
        title: 'Aquelarre de Anís',
        enemyName: 'Bruja Anís',
        enemyTitle: 'Oráculo del Bosque',
        difficulty: 3,
        difficultyLabel: 'Nivel 3 · Comandante',
        description:
          'Mazo de ventaja de cartas que recicla recursos y castiga cada turno con tótems Reales.',
        firstClearBonusPoints: 45,
        themeRace: 'Faerie',
        aceCardNumber: 19,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 5,
          maxUltraReal: 0,
          preferredKeywords: ['ANIS', 'TOTEM', 'FAERIE'],
        },
      },
      {
        id: 'camp_avalon_4',
        campaignId: 'camp_avalon',
        stageNumber: 4,
        title: 'Orillas del Olvido',
        enemyName: 'Dama del Lago',
        enemyTitle: 'Guardiana Eterna',
        difficulty: 4,
        difficultyLabel: 'Nivel 4 · Maestro',
        description:
          'Control implacable con cartas Reales de destierro, baraje y bloqueo estratégico.',
        firstClearBonusPoints: 60,
        themeRace: 'Faerie',
        aceCardNumber: 5,
        deckProfile: {
          maxCortesano: 18,
          maxReal: 11,
          maxUltraReal: 1,
          preferredKeywords: ['DAMA DEL LAGO', 'DESTIERRA', 'BARAJA', 'FAERIE'],
        },
      },
      {
        id: 'camp_avalon_5',
        campaignId: 'camp_avalon',
        stageNumber: 5,
        title: 'Santuario de Avalon',
        enemyName: 'Morgana la Hechicera',
        enemyTitle: 'Reina de las Brumas',
        difficulty: 5,
        difficultyLabel: 'Nivel 5 · Leyenda',
        description:
          'Mazo supremo con cartas Ultra Reales, tótems opresivos y anulación de amenazas.',
        firstClearBonusPoints: 90,
        themeRace: 'Faerie',
        aceCardNumber: 3,
        deckProfile: {
          maxCortesano: 16,
          maxReal: 14,
          maxUltraReal: 4,
          preferredKeywords: ['MORGANA', 'MORDRED', 'DAMA DEL LAGO', 'EXCALIBUR', 'TOTEM'],
        },
      },
    ],
  },
];

export function findCampaignStageById(stageId: string): {
  campaign: CampaignDefinition;
  stage: CampaignStage;
} | null {
  for (const campaign of CAMPAIGNS) {
    const stage = campaign.stages.find((s) => s.id === stageId);
    if (stage) return { campaign, stage };
  }
  return null;
}

export function isCampaignStageUnlocked(
  stage: CampaignStage,
  completedStageIds: string[]
): boolean {
  if (stage.stageNumber <= 1) return true;
  const campaign = CAMPAIGNS.find((c) => c.id === stage.campaignId);
  if (!campaign) return false;
  const prev = campaign.stages.find((s) => s.stageNumber === stage.stageNumber - 1);
  if (!prev) return true;
  return completedStageIds.includes(prev.id);
}

/**
 * Builds a deterministic 50-card rival deck tailored to the campaign stage's
 * difficulty and strict rarity budget (Vasallo -> Cortesano -> Real -> Ultra Real).
 */
export function buildCampaignRivalDeck(stage: CampaignStage): {
  cards: CardData[];
  rarityCounts: Record<CardRarity, number>;
  aceCard: CardData;
} {
  const result: CardData[] = [];
  const usedCounts: Record<number, number> = {};
  const rarityCounts: Record<CardRarity, number> = {
    Vasallo: 0,
    Cortesano: 0,
    Real: 0,
    'Ultra Real': 0,
    Promocional: 0,
  };

  let cortesanoCount = 0;
  let realCount = 0;
  let ultraRealCount = 0;

  const canUseRarity = (r: CardRarity): boolean => {
    if (r === 'Ultra Real' || r === 'Promocional') {
      return ultraRealCount < stage.deckProfile.maxUltraReal;
    }
    if (r === 'Real') {
      return realCount < stage.deckProfile.maxReal;
    }
    if (r === 'Cortesano') {
      return cortesanoCount < stage.deckProfile.maxCortesano;
    }
    return true;
  };

  const addCopy = (card: CardData, maxCopiesRequested: number): boolean => {
    if (result.length >= 50) return false;
    const darLimit = card.uniqueCard ? 1 : Math.min(3, maxCopiesRequested);
    const cur = usedCounts[card.number] || 0;
    if (cur >= darLimit) return false;
    if (!canUseRarity(card.rarity)) return false;

    usedCounts[card.number] = cur + 1;
    rarityCounts[card.rarity] = (rarityCounts[card.rarity] || 0) + 1;
    if (card.rarity === 'Ultra Real' || card.rarity === 'Promocional') ultraRealCount += 1;
    else if (card.rarity === 'Real') realCount += 1;
    else if (card.rarity === 'Cortesano') cortesanoCount += 1;

    result.push({
      ...card,
      id: `${card.id}-${stage.id}-${result.length}`,
    });
    return true;
  };

  // 1. Always guarantee the stage's signature Ace Card (if rarity budget allows)
  const aceCard =
    CANONICAL_CARDS.find((c) => c.number === stage.aceCardNumber) || CANONICAL_CARDS[0];
  addCopy(aceCard, aceCard.uniqueCard ? 1 : 2);

  // Score cards by how well they match the stage theme and tier
  const scoreCard = (c: CardData): number => {
    let score = 0;
    const upperName = c.name.toUpperCase();
    const upperAbility = (c.ability || '').toUpperCase();
    if (c.race === stage.themeRace) score += 40;
    for (const kw of stage.deckProfile.preferredKeywords) {
      if (upperName.includes(kw) || upperAbility.includes(kw)) score += 25;
    }
    if (stage.difficulty >= 4) {
      if (c.rarity === 'Ultra Real') score += 50;
      else if (c.rarity === 'Real') score += 35;
      else if (c.rarity === 'Cortesano') score += 15;
    } else if (stage.difficulty === 3) {
      if (c.rarity === 'Real') score += 30;
      else if (c.rarity === 'Cortesano') score += 20;
    } else if (stage.difficulty === 2) {
      if (c.rarity === 'Cortesano') score += 20;
    } else {
      // Stage 1 favors lighter Vasallos
      if (c.cost <= 2 && c.strength <= 3) score += 15;
    }
    return score;
  };

  const sortedPool = [...CANONICAL_CARDS].sort((a, b) => scoreCard(b) - scoreCard(a));

  // 2. Add 14 Golds appropriate to tier (rarer Oros unlocked at higher difficulty)
  const goldPool = sortedPool.filter((c) => c.type === 'Oro' && canUseRarity(c.rarity));
  for (const g of goldPool) {
    if (result.filter((x) => x.type === 'Oro').length >= 14) break;
    addCopy(g, 2);
  }
  const basicGolds = CANONICAL_CARDS.filter((c) => c.type === 'Oro' && c.rarity === 'Vasallo');
  for (const g of basicGolds) {
    if (result.filter((x) => x.type === 'Oro').length >= 14) break;
    addCopy(g, 2);
  }

  // 3. Add Ultra Real & Real power cards up to stage budget (high priority first)
  const eliteCards = sortedPool.filter(
    (c) =>
      c.type !== 'Oro' &&
      (c.rarity === 'Ultra Real' || c.rarity === 'Real' || c.rarity === 'Cortesano')
  );
  for (const card of eliteCards) {
    if (result.length >= 42) break;
    if (!canUseRarity(card.rarity)) continue;
    const copies = stage.difficulty >= 4 ? (card.uniqueCard ? 1 : 2) : 1;
    for (let i = 0; i < copies; i++) {
      addCopy(card, copies);
    }
  }

  // 4. Fill remaining slots up to 50 with themed Allies + Talismans + Weapons (respecting rarity cap)
  const themedAllies = sortedPool.filter((c) => c.type === 'Aliado' && c.race === stage.themeRace);
  for (const ally of themedAllies) {
    if (result.length >= 44) break;
    const copies = stage.difficulty >= 3 ? 2 : 2;
    for (let i = 0; i < copies; i++) {
      addCopy(ally, copies);
    }
  }

  for (const card of sortedPool) {
    if (result.length >= 50) break;
    if (card.type === 'Oro') continue;
    for (let i = 0; i < 2; i++) {
      addCopy(card, 2);
    }
  }

  // Fallback Vasallo fill so deck is guaranteed 50 cards
  const vasallos = CANONICAL_CARDS.filter((c) => c.rarity === 'Vasallo');
  for (const card of vasallos) {
    if (result.length >= 50) break;
    addCopy(card, 3);
  }

  return {
    cards: result.slice(0, 50),
    rarityCounts,
    aceCard,
  };
}

export interface AchievementUserSnapshot {
  wins: number;
  losses: number;
  onlineWins: number;
  packsOpened: number;
  decksCount: number;
  uniqueCardsOwned: number;
  completedCampaignStages: string[];
  claimedAchievements: string[];
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  rewardPoints: number;
  category: 'Combate' | 'Campaña' | 'Colección' | 'Online';
  targetValue: number;
  getCurrentValue: (snap: AchievementUserSnapshot) => number;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'ach_first_duel',
    title: 'Bautismo de Fuego',
    description: 'Completa tu primer duelo (victoria o derrota) en cualquier modo de juego.',
    rewardPoints: 35,
    category: 'Combate',
    targetValue: 1,
    getCurrentValue: (s) => s.wins + s.losses,
  },
  {
    id: 'ach_first_win',
    title: 'Primera Victoria',
    description: 'Gana tu primer duelo contra la IA, en Campaña o en modo Online.',
    rewardPoints: 40,
    category: 'Combate',
    targetValue: 1,
    getCurrentValue: (s) => s.wins,
  },
  {
    id: 'ach_duelist_3',
    title: 'Aprendiz de Campo',
    description: 'Completa 3 duelos totales en cualquier modo de juego.',
    rewardPoints: 50,
    category: 'Combate',
    targetValue: 3,
    getCurrentValue: (s) => s.wins + s.losses,
  },
  {
    id: 'ach_wins_3',
    title: 'Racha de Bronce',
    description: 'Consigue 3 victorias totales en cualquier modo de juego.',
    rewardPoints: 60,
    category: 'Combate',
    targetValue: 3,
    getCurrentValue: (s) => s.wins,
  },
  {
    id: 'ach_wins_5',
    title: 'Comandante Victorioso',
    description: 'Alcanza 5 victorias totales en cualquier modo de juego.',
    rewardPoints: 80,
    category: 'Combate',
    targetValue: 5,
    getCurrentValue: (s) => s.wins,
  },
  {
    id: 'ach_duelist_10',
    title: 'Guerrero Incansable',
    description: 'Completa 10 duelos totales (victorias o derrotas) en cualquier modo.',
    rewardPoints: 90,
    category: 'Combate',
    targetValue: 10,
    getCurrentValue: (s) => s.wins + s.losses,
  },
  {
    id: 'ach_veteran_10',
    title: 'Veterano de Guerra',
    description: 'Alcanza 10 victorias totales en cualquier modo de juego.',
    rewardPoints: 100,
    category: 'Combate',
    targetValue: 10,
    getCurrentValue: (s) => s.wins,
  },
  {
    id: 'ach_veteran_20',
    title: 'Leyenda del Tablero',
    description: 'Alcanza 20 victorias totales en cualquier modo de juego.',
    rewardPoints: 150,
    category: 'Combate',
    targetValue: 20,
    getCurrentValue: (s) => s.wins,
  },
  {
    id: 'ach_first_pack',
    title: 'Primer Sobre',
    description: 'Abre tu primer sobre de colección (gratis o comprado).',
    rewardPoints: 40,
    category: 'Colección',
    targetValue: 1,
    getCurrentValue: (s) => s.packsOpened,
  },
  {
    id: 'ach_pack_opener',
    title: 'Buscador de Reliquias',
    description: 'Abre 3 sobres de colección (incluyendo sobres gratis o comprados).',
    rewardPoints: 50,
    category: 'Colección',
    targetValue: 3,
    getCurrentValue: (s) => s.packsOpened,
  },
  {
    id: 'ach_packs_6',
    title: 'Coleccionista Frecuente',
    description: 'Abre 6 sobres de colección.',
    rewardPoints: 80,
    category: 'Colección',
    targetValue: 6,
    getCurrentValue: (s) => s.packsOpened,
  },
  {
    id: 'ach_packs_12',
    title: 'Maestro de Sobres',
    description: 'Abre 12 sobres de colección.',
    rewardPoints: 130,
    category: 'Colección',
    targetValue: 12,
    getCurrentValue: (s) => s.packsOpened,
  },
  {
    id: 'ach_deck_architect',
    title: 'Estratega de Mazos',
    description: 'Crea un segundo mazo personalizado en tu perfil.',
    rewardPoints: 40,
    category: 'Colección',
    targetValue: 2,
    getCurrentValue: (s) => s.decksCount,
  },
  {
    id: 'ach_deck_master_3',
    title: 'Arquitecto de Guerra',
    description: 'Mantén 3 mazos personalizados guardados en tu perfil.',
    rewardPoints: 70,
    category: 'Colección',
    targetValue: 3,
    getCurrentValue: (s) => s.decksCount,
  },
  {
    id: 'ach_collector_30',
    title: 'Curador Novato',
    description: 'Reúne al menos 30 cartas distintas dentro de tu colección.',
    rewardPoints: 60,
    category: 'Colección',
    targetValue: 30,
    getCurrentValue: (s) => s.uniqueCardsOwned,
  },
  {
    id: 'ach_collector_45',
    title: 'Gran Archivista',
    description: 'Reúne al menos 45 cartas distintas dentro de tu colección.',
    rewardPoints: 100,
    category: 'Colección',
    targetValue: 45,
    getCurrentValue: (s) => s.uniqueCardsOwned,
  },
  {
    id: 'ach_collector_70',
    title: 'Archivista Real',
    description: 'Reúne al menos 70 cartas distintas dentro de tu colección.',
    rewardPoints: 120,
    category: 'Colección',
    targetValue: 70,
    getCurrentValue: (s) => s.uniqueCardsOwned,
  },
  {
    id: 'ach_collector_110',
    title: 'Guardián de la Biblioteca',
    description: 'Reúne al menos 110 cartas distintas dentro de tu colección.',
    rewardPoints: 180,
    category: 'Colección',
    targetValue: 110,
    getCurrentValue: (s) => s.uniqueCardsOwned,
  },
  {
    id: 'ach_campaign_1',
    title: 'Primer Paso en Campaña',
    description: 'Completa tu primer combate en el modo Campaña.',
    rewardPoints: 50,
    category: 'Campaña',
    targetValue: 1,
    getCurrentValue: (s) => s.completedCampaignStages.length,
  },
  {
    id: 'ach_campaign_3',
    title: 'Explorador de Reinos',
    description: 'Completa 3 combates distintos en el modo Campaña.',
    rewardPoints: 60,
    category: 'Campaña',
    targetValue: 3,
    getCurrentValue: (s) => s.completedCampaignStages.length,
  },
  {
    id: 'ach_campaign_6',
    title: 'Conquistador de Rutas',
    description: 'Completa 6 combates distintos en el modo Campaña.',
    rewardPoints: 100,
    category: 'Campaña',
    targetValue: 6,
    getCurrentValue: (s) => s.completedCampaignStages.length,
  },
  {
    id: 'ach_campaign_10',
    title: 'Señor de los Reinos',
    description: 'Completa 10 combates distintos en el modo Campaña.',
    rewardPoints: 140,
    category: 'Campaña',
    targetValue: 10,
    getCurrentValue: (s) => s.completedCampaignStages.length,
  },
  {
    id: 'ach_camp_camelot',
    title: 'Campeón de Camelot',
    description: 'Completa los 5 combates de "Campaña I: La Mesa Redonda".',
    rewardPoints: 120,
    category: 'Campaña',
    targetValue: 5,
    getCurrentValue: (s) =>
      s.completedCampaignStages.filter((id) => id.startsWith('camp_camelot_')).length,
  },
  {
    id: 'ach_camp_dragons',
    title: 'Domador Escarlata',
    description: 'Completa los 5 combates de "Campaña II: Furia de Dragones".',
    rewardPoints: 120,
    category: 'Campaña',
    targetValue: 5,
    getCurrentValue: (s) =>
      s.completedCampaignStages.filter((id) => id.startsWith('camp_dragons_')).length,
  },
  {
    id: 'ach_camp_avalon',
    title: 'Señor de Avalon',
    description: 'Completa los 5 combates de "Campaña III: Sombras de Avalon".',
    rewardPoints: 120,
    category: 'Campaña',
    targetValue: 5,
    getCurrentValue: (s) =>
      s.completedCampaignStages.filter((id) => id.startsWith('camp_avalon_')).length,
  },
  {
    id: 'ach_campaign_all',
    title: 'Conquistador Supremo',
    description: 'Completa los 15 combates de las 3 campañas disponibles.',
    rewardPoints: 250,
    category: 'Campaña',
    targetValue: 15,
    getCurrentValue: (s) => s.completedCampaignStages.length,
  },
  {
    id: 'ach_online_victor',
    title: 'Gladiador en Línea',
    description: 'Consigue tu primera victoria en un duelo Multijugador Online (PvP).',
    rewardPoints: 80,
    category: 'Online',
    targetValue: 1,
    getCurrentValue: (s) => s.onlineWins,
  },
  {
    id: 'ach_online_3',
    title: 'Duelista Competitivo',
    description: 'Consigue 3 victorias en duelos Multijugador Online (PvP).',
    rewardPoints: 120,
    category: 'Online',
    targetValue: 3,
    getCurrentValue: (s) => s.onlineWins,
  },
];

export interface EvaluatedAchievement {
  definition: AchievementDefinition;
  current: number;
  target: number;
  unlocked: boolean;
  claimed: boolean;
  progressPct: number;
}

export function evaluateAchievements(snap: AchievementUserSnapshot): EvaluatedAchievement[] {
  return ACHIEVEMENTS.map((def) => {
    const raw = def.getCurrentValue(snap);
    const current = Math.min(def.targetValue, Math.max(0, raw));
    const unlocked = raw >= def.targetValue;
    const claimed = snap.claimedAchievements.includes(def.id);
    const progressPct = Math.min(100, Math.round((current / def.targetValue) * 100));
    return {
      definition: def,
      current,
      target: def.targetValue,
      unlocked,
      claimed,
      progressPct,
    };
  });
}
