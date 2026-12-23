import { CardData, CardType, PlayerState, AllyInPlay, CardRace, SupportInPlay, TurnPhase } from '../types/card';
import {
  analyzeCardAbility,
  parseCardAbilityParts,
  CardAbilityPartAnalysis,
  classifyAbilityComplexity,
} from './cardAbilityAnalyzer';
import { abilityLogger, DestructionAuditItem } from './abilityLogger';

export interface WeaponTraits {
  unblockable?: boolean;
  indestructibleInCombat?: boolean;
  furyCanAttackImmediately?: boolean;
  cannotBeDestroyedByTalismans?: boolean;
  immuneToOpponentAllies?: boolean;
  extraTurnEndDraw?: boolean;
  mustPayGoldToAttack?: number;
  onBlockedDiscard?: number;
  banishAtTurnEnd?: boolean;
  allowsExtraWeapon?: boolean;
  canAttackOverride?: boolean;
  scryTop4IfNotAttacked?: boolean;
}

export interface WeaponBearerCheck {
  allowed: boolean;
  reason?: string;
  bonusStrength: number;
  traits: WeaponTraits;
}

/**
 * Validates whether an Ally card can legally attack in the Battle Phase
 * of the very same turn in which it entered play (Haste / Furia / DAR exemption).
 */
export function allyCanAttackOnEntry(card: CardData, player: PlayerState): boolean {
  if (!card) return false;
  const typeNorm = (card.type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (typeNorm !== 'aliado') return false;

  const text = (card.ability || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  const cardNameUpper = (card.name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // 1. Direct text granting immediate attack (Furia / Carga / DAR exemption)
  if (
    text.includes('puede atacar cuando entra') ||
    text.includes('pueden atacar cuando entran') ||
    text.includes('puede atacar al entrar') ||
    text.includes('pueden atacar al entrar') ||
    text.includes('puede atacar el turno que entra') ||
    text.includes('pueden atacar el turno que entran') ||
    text.includes('puede atacar en el turno que entra') ||
    text.includes('pueden atacar en el turno que entran') ||
    text.includes('debe atacar cuando entra') ||
    text.includes('debe atacar al entrar') ||
    text.includes('debe ser declarado atacante') ||
    text.includes('deben ser declarados atacantes') ||
    text.includes('al entrar en juego, debe ser declarado atacante') ||
    text.includes('furia') ||
    text.includes('carga')
  ) {
    // Condition for Sir Jason de la Sangre: "Si tienes algún Dragón en juego, Sir Jason de la Sangre puede atacar cuando entra en juego"
    if (cardNameUpper.includes('JASON') || text.includes('si tienes algun dragon en juego')) {
      const hasOtherDragon =
        player.lineaDefensa.some((a) => (a.card.race || '').toLowerCase().includes('drag')) ||
        player.lineaAtaque.some((a) => (a.card.race || '').toLowerCase().includes('drag'));
      return hasOtherDragon;
    }
    return true;
  }

  // 2. Global continuous field auras active on the player's side:
  // El Gran Wyrm: "tus demás Dragones ganan + 1 a la fuerza y pueden atacar cuando entran en juego"
  const isDragon = (card.race || '').toLowerCase().includes('drag');
  if (isDragon && !cardNameUpper.includes('EL GRAN WYRM')) {
    const hasWyrm =
      player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('EL GRAN WYRM')) ||
      player.lineaAtaque.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('EL GRAN WYRM'));
    if (hasWyrm) return true;
  }

  // Titania: "tus demás Faeries ganan + 1 a la fuerza y pueden atacar cuando entran en juego"
  const isFaerie = (card.race || '').toLowerCase().includes('faer') || (card.race || '').toLowerCase().includes('feer');
  if (isFaerie && !cardNameUpper.includes('TITANIA')) {
    const hasTitania =
      player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('TITANIA')) ||
      player.lineaAtaque.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('TITANIA'));
    if (hasTitania) return true;
  }

  return false;
}

export function isLordFergusCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = (card.name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const text = (card.ability || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return (
    card.number === 79 ||
    upper.includes('LORD FERGUS') ||
    upper.includes('FERGUS MACLOUD') ||
    text.includes('solo puede atacar si descartas 3')
  );
}

/**
 * Validates whether an Ally card is strictly prohibited from being declared an attacker
 * (e.g. "sólo puede bloquear", "solo puede defender", "no puede ser declarado atacante",
 * "Alto Druida", "Sir Mador del Portal", "Dragonel", or unfulfilled conditional attack requirements).
 */
export function allyCannotAttack(
  card: CardData,
  player?: PlayerState,
  rival?: PlayerState,
  ally?: AllyInPlay
): boolean {
  if (!card) return true;
  const typeNorm = (card.type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (typeNorm !== 'aliado' && !ally?.isTransmutedTotem) return true;

  // External locks (still apply even if this ally's own ability was negated by El Juez):
  if (ally && isAllyAttackLockedByBanshee(ally, rival)) {
    return true;
  }

  // La Espada en la Piedra: los Caballeros no pueden ser declarados atacantes
  if (isKnightBlockedByEspadaEnLaPiedra(card, player, rival, ally)) {
    return true;
  }

  // If El Juez (or similar) negated this ally's own ability until turn end, ignore its own attack restrictions
  if (ally?.abilityNegatedThisTurn) {
    return false;
  }

  const text = (card.ability || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  const nameUpper = (card.name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // 1. Direct absolute restrictions: "solo puede bloquear", "solo puede defender", "no puede ser declarado atacante", "no puede atacar"
  if (
    text.includes('solo puede bloquear') ||
    text.includes('solo puede defender') ||
    text.includes('solo defiende') ||
    text.includes('solo para defender') ||
    text.includes('solo para bloquear') ||
    text.includes('unicamente puede bloquear') ||
    text.includes('unicamente puede defender') ||
    text.includes('no puede ser declarado atacante') ||
    text.includes('no pueden ser declarados atacantes') ||
    text.includes('no puede ser declarado como atacante') ||
    text.includes('no pueden ser declarados como atacantes') ||
    text.includes('no puede ser atacante') ||
    text.includes('no pueden ser atacantes') ||
    text.includes('no puede atacar') ||
    text.includes('no pueden atacar') ||
    text.includes('no podra atacar') ||
    text.includes('no podran atacar') ||
    nameUpper.includes('ALTO DRUIDA') ||
    nameUpper.includes('MADOR DEL PORTAL') ||
    nameUpper.includes('DRAGONEL')
  ) {
    return true;
  }

  // 2. Conditional attack restrictions:
  // Duque Thurk Bloodline: "Sólo puede atacar, si designas como atacantes a otros 2 Dragones."
  if (nameUpper.includes('DUQUE THURK') || text.includes('designas como atacantes a otros 2 dragones')) {
    if (player) {
      const otherDragons = [
        ...player.lineaDefensa,
        ...player.lineaAtaque,
      ].filter(
        (a) =>
          a.card.id !== card.id &&
          ((a.card.race || '').toLowerCase() === 'dragón' || (a.card.race || '').toLowerCase() === 'dragon')
      );
      if (otherDragons.length < 2) return true;
    }
  }

  // "Sólo puede atacar si Rey Arturo Pendragón está en juego"
  if (text.includes('sólo puede atacar si rey arturo') || text.includes('solo puede atacar si rey arturo')) {
    if (player) {
      const hasArturo =
        player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO')) ||
        player.lineaAtaque.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO'));
      if (!hasArturo) return true;
    }
  }

  // "Sólo puede atacar si descartas 3" (Lord Fergus Macloud — en MyL equivale a botar 3 cartas del Mazo Castillo al Cementerio)
  if (isLordFergusCard(card)) {
    if (!ally?.fergusMillPaidThisTurn && player && player.castillo.length < 3) return true;
  }

  // "Sólo puede atacar, si tu oponente tiene algún Caballero en juego"
  if (text.includes('si tu oponente tiene algún caballero') || text.includes('si tu oponente tiene algun caballero')) {
    if (rival) {
      const rivalHasKnight =
        rival.lineaDefensa.some((a) => isEffectiveCaballero(a, rival)) ||
        (rival.lineaAtaque || []).some((a) => isEffectiveCaballero(a, rival));
      if (!rivalHasKnight) return true;
    }
  }

  return false;
}

export function isKnightBlockedByEspadaEnLaPiedra(
  card?: CardData | null,
  player?: PlayerState,
  rival?: PlayerState,
  ally?: AllyInPlay
): boolean {
  if (!card) return false;
  const isKnight = ally
    ? isEffectiveCaballero(ally, player)
    : (card.race || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes('caballero') || Boolean(player?.allAlliesAreCaballerosThisTurn && card.type === 'Aliado');
  if (!isKnight) return false;
  return (player?.knightsCannotAttackTurns || 0) > 0 || (rival?.knightsCannotAttackTurns || 0) > 0;
}

export function isReyArturoInPlay(player?: PlayerState, rival?: PlayerState): boolean {
  const check = (state?: PlayerState) =>
    Boolean(
      state &&
        [...state.lineaDefensa, ...(state.lineaAtaque || [])].some((a) => {
          if (a.abilityNegatedThisTurn) return false;
          const n = (a.card.name || '')
            .toUpperCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          return n.includes('REY ARTURO PENDRAGON') || n.includes('REY ARTURO');
        })
    );
  return check(player) || check(rival);
}

const normalizeUpperNoAccents = (s?: string | null): string =>
  (s || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export function isSirGaweinCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return upper.includes('SIR GAWEIN') || upper.includes('SIR GAWIEN') || upper.includes('GAWEIN');
}

export function isCorneliusCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return upper.includes('CORNELIUS');
}

export function isDragonDelAguaCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return upper.includes('DRAGON DEL AGUA') || upper.includes('DRAGON DE AGUA');
}

export function isCaballoDeBatallaCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return upper.includes('CABALLO DE BATALLA');
}

export function isArmaduraDelSolCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 72 || upper.includes('ARMADURA DEL SOL');
}

export function isElJuicioDeDiosCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 125 || upper.includes('JUICIO DE DIOS');
}

export function isSirGarethCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 154 || upper.includes('SIR GARETH');
}

export function isFuneralParaUnAmigoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 196 || upper.includes('FUNERAL PARA UN AMIGO');
}

export function isSerIncorporeoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 203 || upper.includes('SER INCORPOREO');
}

export function isGwyllionCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 204 || upper.includes('GWYLLION');
}

export function isMagoMerlinCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 30 || upper.includes('MAGO MERLIN');
}

export function isMerlinInPlay(state?: PlayerState): boolean {
  if (!state) return false;
  return [...state.lineaDefensa, ...(state.lineaAtaque || [])].some(
    (a) => !a.abilityNegatedThisTurn && normalizeUpperNoAccents(a.card.name).includes('MERLIN')
  );
}

export function isBarcoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 58 || (card.type === 'Talismán' && upper === 'BARCO');
}

export function isBansheeCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 105 || upper.includes('BANSHEE');
}

export function isGuerrerosDelDragonCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 164 || upper.includes('GUERREROS DEL DRAGON');
}

export function isTalsoiCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 181 || upper.includes('TALSOI');
}

export function isElJuezCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 198 || (card.type === 'Talismán' && upper === 'EL JUEZ');
}

export function isFaerieRace(race?: string): boolean {
  const norm = (race || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return norm.includes('faer') || norm.includes('feer');
}

export function isAllyAttackLockedByBanshee(
  ally?: AllyInPlay | null,
  rival?: PlayerState
): boolean {
  if (!ally?.bansheeLockedByInstanceId) return false;
  if (!rival) return true;
  return [...rival.lineaDefensa, ...(rival.lineaAtaque || [])].some(
    (b) => b.instanceId === ally.bansheeLockedByInstanceId && !b.abilityNegatedThisTurn
  );
}

export function isMandatoryAttacker(
  ally?: AllyInPlay | null,
  owner?: PlayerState,
  rival?: PlayerState
): boolean {
  if (!ally || !owner) return false;
  if (!isTalsoiCard(ally.card) || ally.abilityNegatedThisTurn) return false;
  if ((ally.attachedWeapons || []).length === 0) return false;
  if (!owner.lineaDefensa.some((a) => a.instanceId === ally.instanceId)) return false;
  const hasEspadaLarga = (ally.attachedWeapons || []).some((w) =>
    normalizeUpperNoAccents(w.name).includes('ESPADA LARGA')
  );
  const readyToAttack = ally.canAttack || Boolean(ally.canAttackOverride || hasEspadaLarga);
  if (!readyToAttack) return false;
  if (allyCannotAttack(ally.card, owner, rival, ally)) return false;
  if (ally.mustPayGoldToAttack && owner.reservaOro < ally.mustPayGoldToAttack) return false;
  return true;
}

export function shouldBanishAllyOnDestroy(ally?: AllyInPlay | null): boolean {
  if (!ally) return false;
  return isGuerrerosDelDragonCard(ally.card) && !ally.abilityNegatedThisTurn;
}

export function routeDestroyedAllyToZone(
  state: PlayerState,
  ally: AllyInPlay
): { nextState: PlayerState; banished: boolean } {
  const banished = shouldBanishAllyOnDestroy(ally);
  const weapons = ally.attachedWeapons || [];
  return {
    nextState: {
      ...state,
      cementerio: [
        ...state.cementerio,
        ...(banished ? [] : [ally.card]),
        ...weapons,
      ],
      destierro: banished ? [...state.destierro, ally.card] : state.destierro,
    },
    banished,
  };
}

export interface MagoMerlinTarget {
  optionId: string;
  zone: 'castillo' | 'cementerio';
  index: number;
  card: CardData;
  label: string;
  description: string;
}

export function getMagoMerlinTargets(actor: PlayerState): MagoMerlinTarget[] {
  const targets: MagoMerlinTarget[] = [];
  actor.cementerio.forEach((c, idx) => {
    if (c.type === 'Talismán') {
      targets.push({
        optionId: `online_merlin_pick::cementerio::${idx}::${c.id}`,
        zone: 'cementerio',
        index: idx,
        card: c,
        label: `${c.name} (Coste ${c.cost}) [Cementerio]`,
        description: c.ability || 'Talismán en tu Cementerio.',
      });
    }
  });
  actor.castillo.forEach((c, idx) => {
    if (c.type === 'Talismán') {
      targets.push({
        optionId: `online_merlin_pick::castillo::${idx}::${c.id}`,
        zone: 'castillo',
        index: idx,
        card: c,
        label: `${c.name} (Coste ${c.cost}) [Mazo Castillo]`,
        description: c.ability || 'Talismán en tu Mazo Castillo.',
      });
    }
  });
  return targets;
}

export function resolveMagoMerlinPick(
  choiceId: string,
  actor: PlayerState,
  rival: PlayerState
): {
  updatedActor: PlayerState;
  updatedRival: PlayerState;
  pickedCard: CardData | null;
  fromZone: 'castillo' | 'cementerio' | null;
  success: boolean;
  logMessages: string[];
} {
  const { paid, remaining, success } = payGoldForCard(actor.oroCards, 3);
  if (!success) {
    return {
      updatedActor: actor,
      updatedRival: rival,
      pickedCard: null,
      fromZone: null,
      success: false,
      logMessages: [
        `⚠️ Oro insuficiente: "Mago Merlín" requiere pagar 3 de Oro sin restricción (tienes ${getEligibleGoldCards(actor.oroCards).length}).`,
      ],
    };
  }

  const parts = choiceId.split('::');
  const zone = parts[1] as 'castillo' | 'cementerio';
  const idx = Number(parts[2]);
  const cardId = parts.slice(3).join('::');

  const sourceList = zone === 'cementerio' ? actor.cementerio : actor.castillo;
  let resolvedIdx = idx >= 0 && idx < sourceList.length && sourceList[idx].id === cardId ? idx : -1;
  if (resolvedIdx === -1) {
    resolvedIdx = sourceList.findIndex((c) => c.id === cardId && c.type === 'Talismán');
  }
  if (resolvedIdx === -1) {
    return {
      updatedActor: actor,
      updatedRival: rival,
      pickedCard: null,
      fromZone: null,
      success: false,
      logMessages: ['⚠️ No se encontró el Talismán seleccionado para Mago Merlín.'],
    };
  }

  const pickedCard = sourceList[resolvedIdx];
  const filteredSource = sourceList.filter((_, i) => i !== resolvedIdx);
  const nextCastillo =
    zone === 'castillo' ? [...filteredSource].sort(() => Math.random() - 0.5) : actor.castillo;
  const nextCementerio = zone === 'cementerio' ? filteredSource : actor.cementerio;

  const updatedActor = recalculateContinuousAuras(
    {
      ...actor,
      oroCards: remaining,
      oroPagado: [...actor.oroPagado, ...paid],
      reservaOro: remaining.length,
      castillo: nextCastillo,
      cementerio: nextCementerio,
      mano: [...actor.mano, pickedCard],
    },
    rival
  );
  const updatedRival = recalculateContinuousAuras(rival, updatedActor);

  return {
    updatedActor,
    updatedRival,
    pickedCard,
    fromZone: zone,
    success: true,
    logMessages: [
      `🧙‍♂️ Mago Merlín: Pagas 3 de Oro, buscas "${pickedCard.name}" en tu ${
        zone === 'cementerio' ? 'Cementerio' : 'Mazo Castillo'
      } y lo pones en tu mano.`,
    ],
  };
}

export function hasCaballoDeBatallaTrait(ally: AllyInPlay): boolean {
  return Boolean(ally.scryTop4IfNotAttacked) || (ally.attachedWeapons || []).some(isCaballoDeBatallaCard);
}

export function isDragonRace(race?: string): boolean {
  const norm = (race || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return norm.includes('dragon');
}

export function isAllyImmuneToTalismans(ally: AllyInPlay, owner?: PlayerState): boolean {
  return Boolean(
    ally.cannotBeDestroyedByTalismans ||
      (owner?.dragonsImmuneToTalismansThisTurn && isDragonRace(ally.card.race))
  );
}

export function areTalismansBlockedThisTurn(p1?: PlayerState, p2?: PlayerState): boolean {
  return Boolean(p1?.talismansBlockedThisTurn || p2?.talismansBlockedThisTurn);
}

export function isTotemDeFeCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 62 || upper.includes('TOTEM DE FE');
}

export function isTotemDeFeInPlay(sideA?: PlayerState, sideB?: PlayerState): boolean {
  return Boolean(
    sideA?.lineaApoyo?.some((s) => !s.abilityNegatedThisTurn && isTotemDeFeCard(s.card)) ||
      sideB?.lineaApoyo?.some((s) => !s.abilityNegatedThisTurn && isTotemDeFeCard(s.card))
  );
}

export function canPlayTalismanInGuerra(
  actor: PlayerState | undefined,
  rival: PlayerState | undefined,
  options?: { extraTalismansBlocked?: boolean }
): { allowed: boolean; reason?: string } {
  if (options?.extraTalismansBlocked || areTalismansBlockedThisTurn(actor, rival)) {
    return {
      allowed: false,
      reason: 'Sir Gawein o Loth impide jugar más Talismanes durante el resto de este turno.',
    };
  }
  if (isTotemDeFeInPlay(actor, rival) && (actor?.talismansPlayedInWarThisTurn || 0) >= 1) {
    return {
      allowed: false,
      reason: 'Tótem de Fe está en juego: durante la Guerra de Talismanes cada jugador solo puede jugar 1 Talismán.',
    };
  }
  return { allowed: true };
}

export function isLothCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 82 || upper === 'LOTH' || /\bLOTH\b/.test(upper);
}

export function isWyvernCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 96 || upper === 'WYVERN' || /\bWYVERN\b/.test(upper);
}

export function shouldBanishDestroyerOfAlly(victim?: AllyInPlay | null): boolean {
  return Boolean(victim && isWyvernCard(victim.card) && !victim.abilityNegatedThisTurn);
}

export function isNombradoCaballeroCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 119 || upper.includes('NOMBRADO CABALLERO');
}

export function isEffectiveCaballero(ally?: AllyInPlay | null, owner?: PlayerState): boolean {
  if (!ally) return false;
  if (ally.card.race === 'Caballero') return true;
  const raceNorm = normalizeUpperNoAccents(ally.card.race);
  if (raceNorm === 'CABALLERO') return true;
  return Boolean(owner?.allAlliesAreCaballerosThisTurn && ally.card.type === 'Aliado');
}

export function getAllyEffectiveRace(ally?: AllyInPlay | null, owner?: PlayerState): CardRace {
  if (!ally) return 'Sin Raza';
  if (owner?.allAlliesAreCaballerosThisTurn && ally.card.type === 'Aliado') {
    return 'Caballero';
  }
  return ally.card.race;
}

export function isFavorDeLaCorteCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 127 || upper.includes('FAVOR DE LA CORTE');
}

export function isPiquerosCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 149 || upper === 'PIQUEROS' || /\bPIQUEROS\b/.test(upper);
}

export function isTotemDeBossusCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 208 || upper.includes('TOTEM DE BOSSUS') || upper.includes('BOSSUS');
}

export function isTotemCeltaCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 207 || upper.includes('TOTEM CELTA');
}

export function isYermoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 195 || (card.type === 'Talismán' && upper === 'YERMO');
}

export function isTalismanCeltaCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 192 || upper.includes('TALISMAN CELTA');
}

export function isDragonDeBronceCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 24 || upper.includes('DRAGON DE BRONCE');
}

export function getDragonDeBronceEligibleBlockers(
  attacker: AllyInPlay,
  defenderState: PlayerState,
  usedBlockCounts: Record<string, number> = {}
): AllyInPlay[] {
  return defenderState.lineaDefensa.filter(
    (b) =>
      !b.cannotDefend &&
      (!attacker.unblockable || Boolean(b.canBlockUnblockableThisTurn)) &&
      (usedBlockCounts[b.instanceId] || 0) < getAllyBlockLimit(b)
  );
}

export function pickSmartDragonDeBronceBlockerForCpu(
  attacker: AllyInPlay,
  defenderState: PlayerState,
  effectiveDifficulty: number,
  usedBlockCounts: Record<string, number> = {}
): AllyInPlay | null {
  const eligible = getDragonDeBronceEligibleBlockers(attacker, defenderState, usedBlockCounts);
  if (eligible.length === 0) return null;
  if (effectiveDifficulty <= 1) return eligible[0];

  const isIndestructible = (b: AllyInPlay) =>
    Boolean(b.indestructibleInCombat) ||
    (b.attachedWeapons || []).some(
      (w) =>
        (w.name || '').toUpperCase().includes('ESCUDO SIDHE') ||
        (w.ability || '').toLowerCase().includes('no puede ser destruido')
    ) ||
    (b.card.ability || '').toLowerCase().includes('no puede ser destruido');

  const sorted = [...eligible].sort((a, b) => {
    const aKillable = attacker.currentStrength > a.currentStrength && !isIndestructible(a) ? 1 : 0;
    const bKillable = attacker.currentStrength > b.currentStrength && !isIndestructible(b) ? 1 : 0;
    if (bKillable !== aKillable) return bKillable - aKillable;
    if (aKillable === 1) {
      // Among killable defenders, pick the highest value / strength ally to remove
      const aVal = a.currentStrength * 10 + (a.attachedWeapons?.length || 0) * 6 + a.card.cost;
      const bVal = b.currentStrength * 10 + (b.attachedWeapons?.length || 0) * 6 + b.card.cost;
      return bVal - aVal;
    }
    const aTie = attacker.currentStrength === a.currentStrength ? 1 : 0;
    const bTie = attacker.currentStrength === b.currentStrength ? 1 : 0;
    if (bTie !== aTie) return bTie - aTie;
    return a.currentStrength - b.currentStrength;
  });
  return sorted[0];
}

export function isSanJorgeYElDragonCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 114 || upper.includes('SAN JORGE Y EL DRAGON');
}

export function countOpponentDragonsInPlay(opponent?: PlayerState | null): number {
  if (!opponent) return 0;
  return [...opponent.lineaDefensa, ...(opponent.lineaAtaque || [])].filter(
    (a) => a.card.race === 'Dragón'
  ).length;
}

export interface SanJorgeTarget {
  optionId: string;
  ally: AllyInPlay;
  owner: 'player' | 'rival';
  zoneLabel: string;
}

export function getSanJorgeYElDragonTargets(
  actor: PlayerState,
  rival: PlayerState,
  options?: { includeRivalFallback?: boolean }
): SanJorgeTarget[] {
  const friendly: SanJorgeTarget[] = [];
  actor.lineaDefensa.forEach((ally) => {
    if (!isAllyImmuneToTalismans(ally, actor)) {
      friendly.push({
        optionId: `san_jorge_pick::${ally.instanceId}`,
        ally,
        owner: 'player',
        zoneLabel: 'Tu Línea de Defensa',
      });
    }
  });
  (actor.lineaAtaque || []).forEach((ally) => {
    if (!isAllyImmuneToTalismans(ally, actor)) {
      friendly.push({
        optionId: `san_jorge_pick::${ally.instanceId}`,
        ally,
        owner: 'player',
        zoneLabel: 'Tu Línea de Ataque',
      });
    }
  });

  if (friendly.length > 0 || !options?.includeRivalFallback) {
    return friendly;
  }

  const enemyTargets: SanJorgeTarget[] = [];
  rival.lineaDefensa.forEach((ally) => {
    if (!isAllyImmuneToTalismans(ally, rival)) {
      enemyTargets.push({
        optionId: `san_jorge_pick::${ally.instanceId}`,
        ally,
        owner: 'rival',
        zoneLabel: 'Línea de Defensa Rival',
      });
    }
  });
  (rival.lineaAtaque || []).forEach((ally) => {
    if (!isAllyImmuneToTalismans(ally, rival)) {
      enemyTargets.push({
        optionId: `san_jorge_pick::${ally.instanceId}`,
        ally,
        owner: 'rival',
        zoneLabel: 'Línea de Ataque Rival',
      });
    }
  });
  return enemyTargets;
}

export const TOTEM_CELTA_CARD_TYPES: CardType[] = ['Oro', 'Aliado', 'Arma', 'Tótem', 'Talismán'];

export function countTotemDeBossusInPlay(state?: PlayerState): number {
  if (!state) return 0;
  return state.lineaApoyo.filter((s) => !s.abilityNegatedThisTurn && isTotemDeBossusCard(s.card)).length;
}

export function banishCementerioCardForBossus(
  targetState: PlayerState,
  indexHint: number,
  cardIdHint?: string
): {
  updatedState: PlayerState;
  banishedCard: CardData | null;
} {
  let targetIdx =
    !Number.isNaN(indexHint) &&
    indexHint >= 0 &&
    indexHint < targetState.cementerio.length &&
    (!cardIdHint || targetState.cementerio[indexHint].id === cardIdHint)
      ? indexHint
      : -1;
  if (targetIdx === -1 && cardIdHint) {
    targetIdx = targetState.cementerio.findIndex((c) => c.id === cardIdHint);
  }
  if (targetIdx === -1) {
    return { updatedState: targetState, banishedCard: null };
  }
  const banishedCard = targetState.cementerio[targetIdx];
  return {
    updatedState: {
      ...targetState,
      cementerio: targetState.cementerio.filter((_, idx) => idx !== targetIdx),
      destierro: [...targetState.destierro, banishedCard],
    },
    banishedCard,
  };
}

export function autoBanishLowestCementerioForCpu(cpuState: PlayerState): {
  updatedState: PlayerState;
  banishedCard: CardData | null;
} {
  if (cpuState.cementerio.length === 0) {
    return { updatedState: cpuState, banishedCard: null };
  }
  const scoreCard = (c: CardData): number => {
    if (isPiquerosCard(c)) return 50; // CPU can re-summon Piqueros from Cementerio
    const rarityScore =
      c.rarity === 'Ultra Real' ? 18 : c.rarity === 'Real' ? 12 : c.rarity === 'Cortesano' ? 6 : 2;
    if (c.type === 'Oro') return 1;
    if (c.type === 'Talismán') return 4 + c.cost + rarityScore;
    if (c.type === 'Arma') return 5 + c.cost + rarityScore;
    if (c.type === 'Tótem') return 7 + c.cost + rarityScore;
    return 8 + (c.strength || 1) * 2 + rarityScore;
  };

  let bestIdx = 0;
  let bestScore = Infinity;
  cpuState.cementerio.forEach((c, idx) => {
    const s = scoreCard(c);
    if (s < bestScore) {
      bestScore = s;
      bestIdx = idx;
    }
  });
  return banishCementerioCardForBossus(cpuState, bestIdx, cpuState.cementerio[bestIdx].id);
}

export function buildTotemDeBossusChoice(
  targetState: PlayerState,
  remainingCount: number,
  controllerLabel: string,
  optionPrefix: string = 'bossus_banish'
): ChoiceRequest {
  const totemCard =
    CANONICAL_CARDS_FALLBACK_BOSSUS ||
    ({
      id: 'mylo-208',
      number: 208,
      totalInSet: 236,
      edition: 'PRIMERA EDICION',
      name: 'TOTEM DE BOSSUS',
      type: 'Tótem',
      race: 'Sin Raza',
      strength: 0,
      cost: 3,
      flavorText: '',
      ability: 'En cada fase de agrupar, tu oponente destierra 1 carta de su cementerio.',
      illustrator: 'SALO S.A.',
      rarity: 'Vasallo',
      foil: 'none',
      imageUrl: '/cards/208.png',
    } as CardData);

  return {
    title:
      remainingCount > 1
        ? `🗿 TÓTEM DE BOSSUS — DESTERRAR DEL CEMENTERIO (${remainingCount} RESTANTES)`
        : '🗿 TÓTEM DE BOSSUS — DESTERRAR CARTA DE TU CEMENTERIO',
    cardName: 'TOTEM DE BOSSUS',
    description: `Por el efecto de Tótem de Bossus (${controllerLabel}) en Fase de Agrupación, debes elegir 1 carta de tu Cementerio para enviarla a la Zona de Destierro:`,
    options: targetState.cementerio.map((c, idx) => ({
      id: `${optionPrefix}::${remainingCount}::${idx}::${c.id}`,
      label: `${c.name} (${c.type}${c.type === 'Aliado' ? ` · ${c.strength} F` : ''} · Coste ${c.cost})`,
      description: c.ability || `Enviar "${c.name}" de tu Cementerio a la Zona de Destierro.`,
      icon: c.type === 'Aliado' ? '⚔️' : c.type === 'Talismán' ? '🔮' : c.type === 'Arma' ? '🗡️' : c.type === 'Tótem' ? '🗿' : '🪙',
    })),
    invokingCard: totemCard,
  };
}

const CANONICAL_CARDS_FALLBACK_BOSSUS: CardData | null = null;

export function getTotemCeltaTypeChoice(card: CardData, supportInstanceId?: string): ChoiceRequest {
  const typeIcons: Record<CardType, string> = {
    Oro: '🪙',
    Aliado: '⚔️',
    Arma: '🗡️',
    Tótem: '🗿',
    Talismán: '🔮',
  };
  return {
    title: '🗿 TÓTEM CELTA — NOMBRAR TIPO DE CARTA',
    cardName: card.name,
    description:
      'Cuando el Tótem Celta entra en juego, debes elegir un tipo de carta. Mientras esté en juego, cada vez que tu oponente juegue una carta de ese tipo, deberá botar 2 cartas de su Mazo Castillo:',
    options: TOTEM_CELTA_CARD_TYPES.map((t) => ({
      id: `totem_celta_type::${supportInstanceId || ''}::${t}`,
      label: t,
      description: `Tu oponente botará 2 cartas de su Mazo Castillo cada vez que juegue un(a) ${t}.`,
      icon: typeIcons[t],
    })),
    invokingCard: card,
  };
}

export function pickSmartTotemCeltaTypeForCpu(playerState: PlayerState): CardType {
  const counts: Record<CardType, number> = {
    Aliado: 0,
    Talismán: 0,
    Oro: 0,
    Arma: 0,
    Tótem: 0,
  };
  const observe = (c?: CardData) => {
    if (c && counts[c.type] !== undefined) counts[c.type] += 1;
  };
  playerState.cementerio.forEach(observe);
  playerState.lineaDefensa.forEach((a) => observe(a.card));
  (playerState.lineaAtaque || []).forEach((a) => observe(a.card));
  playerState.lineaApoyo.forEach((s) => observe(s.card));
  playerState.oroCards.forEach(observe);

  // Exclude Oro if player already has lots of Gold on board; Alliances & Talismans are played continuously
  const candidateTypes: CardType[] = ['Aliado', 'Talismán', 'Arma', 'Tótem', 'Oro'];
  let bestType: CardType = 'Aliado';
  let bestScore = -1;
  candidateTypes.forEach((t) => {
    const bias = t === 'Aliado' ? 3 : t === 'Talismán' ? 2 : t === 'Oro' ? (playerState.oroCards.length < 4 ? 1 : 0) : 0.5;
    const score = counts[t] + bias;
    if (score > bestScore) {
      bestScore = score;
      bestType = t;
    }
  });
  return bestType;
}

export function resolveTotemCeltaTypeChoice(
  optionId: string,
  controllerState: PlayerState
): {
  updatedController: PlayerState;
  chosenType?: CardType;
  logMessage?: string;
} {
  if (!optionId.startsWith('totem_celta_type::')) {
    return { updatedController: controllerState };
  }
  const parts = optionId.split('::');
  const instId = parts[1];
  const rawType = parts[2] as CardType;
  if (!TOTEM_CELTA_CARD_TYPES.includes(rawType)) {
    return { updatedController: controllerState };
  }

  let matched = false;
  const nextApoyo = controllerState.lineaApoyo.map((sup) => {
    if (!matched && isTotemCeltaCard(sup.card) && (instId ? sup.instanceId === instId : !sup.declaredCardType)) {
      matched = true;
      return { ...sup, declaredCardType: rawType };
    }
    return sup;
  });
  if (!matched) {
    // Fallback to latest Tótem Celta without declaredCardType
    for (let i = nextApoyo.length - 1; i >= 0; i--) {
      if (isTotemCeltaCard(nextApoyo[i].card) && !nextApoyo[i].declaredCardType) {
        nextApoyo[i] = { ...nextApoyo[i], declaredCardType: rawType };
        matched = true;
        break;
      }
    }
  }

  return {
    updatedController: {
      ...controllerState,
      lineaApoyo: nextApoyo,
    },
    chosenType: rawType,
    logMessage: `🗿 Tótem Celta: Nombras "${rawType}". Cada vez que el oponente juegue un(a) ${rawType}, botará 2 cartas de su Mazo Castillo.`,
  };
}

export function applyTotemCeltaMillOnPlay(
  playedCard: CardData,
  moverState: PlayerState,
  opponentState: PlayerState,
  options?: { moverLabel?: string; isMoverHumanPlayer?: boolean }
): {
  updatedMover: PlayerState;
  triggeringTotems: number;
  milledCards: CardData[];
  logMessages: string[];
} {
  const matchingTotems = opponentState.lineaApoyo.filter(
    (sup) => !sup.abilityNegatedThisTurn && isTotemCeltaCard(sup.card) && sup.declaredCardType === playedCard.type
  );
  if (matchingTotems.length === 0) {
    return {
      updatedMover: moverState,
      triggeringTotems: 0,
      milledCards: [],
      logMessages: [],
    };
  }

  const totalToMill = matchingTotems.length * 2;
  const actualMill = Math.min(totalToMill, moverState.castillo.length);
  const milledCards = moverState.castillo.slice(0, actualMill);
  const updatedMover: PlayerState = {
    ...moverState,
    castillo: moverState.castillo.slice(actualMill),
    cementerio: [...moverState.cementerio, ...milledCards],
  };

  const moverLabel = options?.moverLabel || (options?.isMoverHumanPlayer ? 'Tú' : 'El Rival');
  const logMsg = options?.moverLabel
    ? `🗿 Tótem Celta (${playedCard.type}): ${moverLabel} jugó "${playedCard.name}" y bota ${actualMill} carta(s) de su Mazo Castillo.`
    : options?.isMoverHumanPlayer
    ? `🗿 Tótem Celta rival (${playedCard.type}): Al jugar "${playedCard.name}", botas ${actualMill} carta(s) de tu Mazo Castillo.`
    : `🗿 Tu Tótem Celta (${playedCard.type}): El rival jugó "${playedCard.name}" y bota ${actualMill} carta(s) de su Mazo Castillo.`;

  return {
    updatedMover,
    triggeringTotems: matchingTotems.length,
    milledCards,
    logMessages: [logMsg],
  };
}

export interface YermoTarget {
  optionId: string;
  zone: 'def' | 'atk';
  ally: AllyInPlay;
  label: string;
  description: string;
}

export function getYermoTargets(rival: PlayerState): YermoTarget[] {
  const targets: YermoTarget[] = [];
  const collect = (list: AllyInPlay[] | undefined, zone: 'def' | 'atk', zoneLabel: string) => {
    (list || []).forEach((ally) => {
      if ((ally.attachedWeapons?.length || 0) === 0) return;
      if (isAllyImmuneToTalismans(ally, rival)) return;
      const weaponNames = (ally.attachedWeapons || []).map((w) => w.name).join(', ');
      targets.push({
        optionId: `yermo_pick::${zone}::${ally.instanceId}`,
        zone,
        ally,
        label: `${ally.card.name} (${ally.currentStrength} F · Armas: ${weaponNames})`,
        description: `Devolver "${ally.card.name}" desde ${zoneLabel} oponente a la mano de su dueño (sus Armas van al Cementerio).`,
      });
    });
  };
  collect(rival.lineaDefensa, 'def', 'Línea de Defensa');
  collect(rival.lineaAtaque, 'atk', 'Línea de Ataque');
  return targets;
}

export function resolveYermoBounce(
  optionId: string,
  actorState: PlayerState,
  rivalState: PlayerState,
  roleContext?: {
    actorRole: 'player' | 'cpu' | 'host' | 'guest';
    rivalRole: 'player' | 'cpu' | 'host' | 'guest';
    treatCpuAsHuman?: boolean;
  }
): {
  success: boolean;
  updatedActor: PlayerState;
  updatedRival: PlayerState;
  bouncedAlly?: AllyInPlay;
  pendingDiscard?: DiscardRequest;
  pendingChoice?: ChoiceRequest;
  logMessages: string[];
} {
  const parts = optionId.split('::');
  const zone = parts[1] as 'def' | 'atk';
  const instId = parts[2];
  let nextActor: PlayerState = { ...actorState };
  let nextRival: PlayerState = { ...rivalState };
  const logMessages: string[] = [];

  const sourceList = zone === 'atk' ? nextRival.lineaAtaque || [] : nextRival.lineaDefensa;
  const target =
    sourceList.find((a) => a.instanceId === instId) ||
    nextRival.lineaDefensa.find((a) => a.instanceId === instId) ||
    (nextRival.lineaAtaque || []).find((a) => a.instanceId === instId);

  if (!target || (target.attachedWeapons?.length || 0) === 0 || isAllyImmuneToTalismans(target, nextRival)) {
    return {
      success: false,
      updatedActor: actorState,
      updatedRival: rivalState,
      logMessages: ['⚠️ Yermo: El Aliado objetivo ya no está en juego, no porta Arma o es inmune a Talismanes.'],
    };
  }

  const isOwnedByActor = (c: CardData, ally?: AllyInPlay): boolean => {
    if (ally?.forcedBlockOriginalOwner && roleContext) {
      return ally.forcedBlockOriginalOwner === roleContext.actorRole;
    }
    if (ally?.forcedBlockOriginalOwner && !roleContext) {
      return ally.forcedBlockOriginalOwner === nextActor.id;
    }
    if (c.ownerId && roleContext) {
      return c.ownerId === roleContext.actorRole;
    }
    if (c.ownerId && (c.ownerId === 'player' || c.ownerId === 'cpu')) {
      return c.ownerId === nextActor.id;
    }
    return false;
  };

  nextRival = {
    ...nextRival,
    lineaDefensa: nextRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId),
    lineaAtaque: (nextRival.lineaAtaque || []).filter((a) => a.instanceId !== target.instanceId),
  };

  if (isOwnedByActor(target.card, target)) {
    nextActor = { ...nextActor, mano: [...nextActor.mano, target.card] };
  } else {
    nextRival = { ...nextRival, mano: [...nextRival.mano, target.card] };
  }

  (target.attachedWeapons || []).forEach((w) => {
    if (isOwnedByActor(w)) {
      nextActor = { ...nextActor, cementerio: [...nextActor.cementerio, w] };
    } else {
      nextRival = { ...nextRival, cementerio: [...nextRival.cementerio, w] };
    }
  });

  logMessages.push(
    `🏜️ Yermo: "${target.card.name}" (que portaba ${(target.attachedWeapons || []).map((w) => `"${w.name}"`).join(', ')}) regresa a la mano de su dueño.`
  );

  const rivalIsPlayerId = nextRival.id === 'player';
  const leavingRes = checkLeavingPlayAllies(
    [target],
    nextRival.id,
    rivalIsPlayerId ? nextRival : nextActor,
    rivalIsPlayerId ? nextActor : nextRival,
    { cause: 'bounce', treatCpuAsHuman: Boolean(roleContext?.treatCpuAsHuman) }
  );
  nextRival = rivalIsPlayerId ? leavingRes.updatedPlayer : leavingRes.updatedCpu;
  nextActor = rivalIsPlayerId ? leavingRes.updatedCpu : leavingRes.updatedPlayer;
  if (leavingRes.logMessages.length > 0) logMessages.push(...leavingRes.logMessages);

  nextActor = recalculateContinuousAuras(nextActor, nextRival);
  nextRival = recalculateContinuousAuras(nextRival, nextActor);

  return {
    success: true,
    updatedActor: nextActor,
    updatedRival: nextRival,
    bouncedAlly: target,
    pendingDiscard: leavingRes.pendingDiscard,
    pendingChoice: leavingRes.pendingChoice,
    logMessages,
  };
}

export interface TalismanCeltaTarget {
  ally: AllyInPlay;
  zone: 'def' | 'atk';
  zoneLabel: string;
  score: number;
}

export function getTalismanCeltaTargets(ownerState: PlayerState): TalismanCeltaTarget[] {
  const targets: TalismanCeltaTarget[] = [];
  const collect = (list: AllyInPlay[] | undefined, zone: 'def' | 'atk', zoneLabel: string) => {
    (list || []).forEach((ally) => {
      if (isAllyImmuneToTalismans(ally, ownerState)) return;
      const wpnCount = (ally.attachedWeapons || []).length;
      targets.push({
        ally,
        zone,
        zoneLabel,
        score: ally.currentStrength * 10 + ally.card.cost * 3 + wpnCount * 12,
      });
    });
  };
  collect(ownerState.lineaDefensa, 'def', 'Línea de Defensa');
  collect(ownerState.lineaAtaque, 'atk', 'Línea de Ataque');
  return targets;
}

export function destroyTalismanCeltaTarget(
  allyInstanceId: string,
  ownerState: PlayerState,
  casterState: PlayerState,
  ownerRole?: 'host' | 'guest',
  options?: { suppressBaldwin?: boolean; talismansBlocked?: boolean }
): {
  updatedOwner: PlayerState;
  updatedCaster: PlayerState;
  destroyedCard: CardData | null;
  destroyedWasWyvern: boolean;
  saveCandidate?: DestroyedCardSaveCandidate;
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
  logMessages: string[];
} {
  const res = destroyJuicioDeDiosTarget(
    `ally::${ownerState.lineaAtaque?.some((a) => a.instanceId === allyInstanceId) ? 'atk' : 'def'}::${allyInstanceId}`,
    ownerState,
    casterState,
    ownerRole,
    options
  );
  return {
    updatedOwner: res.updatedOwner,
    updatedCaster: res.updatedRival,
    destroyedCard: res.destroyedCard,
    destroyedWasWyvern: res.destroyedWasWyvern,
    saveCandidate: res.saveCandidate,
    pendingTopCastilloReorder: res.pendingTopCastilloReorder,
    logMessages: res.logMessages,
  };
}

export interface FavorDeLaCorteTarget {
  optionId: string;
  card: CardData;
  kind: 'ally' | 'support' | 'attachedWeapon';
  zoneLabel: string;
  label: string;
  description: string;
  ally?: AllyInPlay;
}

export function getFavorDeLaCorteTargets(rival: PlayerState): FavorDeLaCorteTarget[] {
  const targets: FavorDeLaCorteTarget[] = [];

  const pushAllyAndWeapons = (ally: AllyInPlay, zone: 'def' | 'atk', zoneLabel: string) => {
    if (!isAllyImmuneToTalismans(ally, rival)) {
      targets.push({
        optionId: `favor_corte::ally::${zone}::${ally.instanceId}`,
        card: ally.card,
        kind: 'ally',
        zoneLabel,
        label: `${ally.card.name} (${ally.currentStrength} F · Aliado)`,
        description: `Devolver a "${ally.card.name}" desde ${zoneLabel} oponente a la mano de su dueño.`,
        ally,
      });
    }
    (ally.attachedWeapons || []).forEach((wpn, idx) => {
      targets.push({
        optionId: `favor_corte::wpn::${zone}::${ally.instanceId}::${idx}`,
        card: wpn,
        kind: 'attachedWeapon',
        zoneLabel: `${zoneLabel} (Arma en ${ally.card.name})`,
        label: `${wpn.name} (Arma en ${ally.card.name})`,
        description: `Devolver el Arma "${wpn.name}" portada por "${ally.card.name}" a la mano de su dueño.`,
      });
    });
  };

  rival.lineaDefensa.forEach((a) => pushAllyAndWeapons(a, 'def', 'Línea de Defensa'));
  (rival.lineaAtaque || []).forEach((a) => pushAllyAndWeapons(a, 'atk', 'Línea de Ataque'));

  rival.lineaApoyo.forEach((sup) => {
    if (sup.card.type === 'Oro') return;
    targets.push({
      optionId: `favor_corte::sup::${sup.instanceId}`,
      card: sup.card,
      kind: 'support',
      zoneLabel: 'Línea de Apoyo',
      label: `${sup.card.name} (${sup.card.type} · Apoyo)`,
      description: `Devolver "${sup.card.name}" de la Línea de Apoyo oponente a la mano de su dueño.`,
    });
  });

  return targets;
}

export function resolveFavorDeLaCorteBounce(
  optionId: string,
  actorState: PlayerState,
  rivalState: PlayerState,
  roleContext?: {
    actorRole: 'player' | 'cpu' | 'host' | 'guest';
    rivalRole: 'player' | 'cpu' | 'host' | 'guest';
    treatCpuAsHuman?: boolean;
  }
): {
  success: boolean;
  updatedActor: PlayerState;
  updatedRival: PlayerState;
  bouncedAlly?: AllyInPlay;
  bouncedCard?: CardData;
  returnedToActorHand: boolean;
  pendingDiscard?: DiscardRequest;
  pendingChoice?: ChoiceRequest;
  logMessages: string[];
} {
  const parts = optionId.split('::');
  if (parts[0] !== 'favor_corte') {
    return {
      success: false,
      updatedActor: actorState,
      updatedRival: rivalState,
      returnedToActorHand: false,
      logMessages: [],
    };
  }

  let nextActor: PlayerState = { ...actorState };
  let nextRival: PlayerState = { ...rivalState };
  const logMessages: string[] = [];
  let bouncedAlly: AllyInPlay | undefined;
  let bouncedCard: CardData | undefined;
  let returnedToActorHand = false;
  let pendingDiscard: DiscardRequest | undefined;
  let pendingChoice: ChoiceRequest | undefined;

  const isOwnedByActor = (c: CardData, ally?: AllyInPlay): boolean => {
    if (ally?.forcedBlockOriginalOwner && roleContext) {
      return ally.forcedBlockOriginalOwner === roleContext.actorRole;
    }
    if (ally?.forcedBlockOriginalOwner && !roleContext) {
      return ally.forcedBlockOriginalOwner === nextActor.id;
    }
    if (c.ownerId && roleContext) {
      return c.ownerId === roleContext.actorRole;
    }
    if (c.ownerId && (c.ownerId === 'player' || c.ownerId === 'cpu')) {
      return c.ownerId === nextActor.id;
    }
    return false;
  };

  const kind = parts[1];
  if (kind === 'ally') {
    const zone = parts[2];
    const instId = parts[3];
    const sourceList = zone === 'atk' ? nextRival.lineaAtaque || [] : nextRival.lineaDefensa;
    const target = sourceList.find((a) => a.instanceId === instId);
    if (!target || isAllyImmuneToTalismans(target, nextRival)) {
      return {
        success: false,
        updatedActor: actorState,
        updatedRival: rivalState,
        returnedToActorHand: false,
        logMessages: ['⚠️ Favor de la Corte: El objetivo ya no está en juego o es inmune a Talismanes.'],
      };
    }

    bouncedAlly = target;
    bouncedCard = target.card;
    if (zone === 'atk') {
      nextRival = {
        ...nextRival,
        lineaAtaque: (nextRival.lineaAtaque || []).filter((a) => a.instanceId !== instId),
      };
    } else {
      nextRival = {
        ...nextRival,
        lineaDefensa: nextRival.lineaDefensa.filter((a) => a.instanceId !== instId),
      };
    }

    const toActor = isOwnedByActor(target.card, target);
    returnedToActorHand = toActor;
    if (toActor) {
      nextActor = { ...nextActor, mano: [...nextActor.mano, target.card] };
    } else {
      nextRival = { ...nextRival, mano: [...nextRival.mano, target.card] };
    }

    (target.attachedWeapons || []).forEach((w) => {
      if (isOwnedByActor(w)) {
        nextActor = { ...nextActor, cementerio: [...nextActor.cementerio, w] };
      } else {
        nextRival = { ...nextRival, cementerio: [...nextRival.cementerio, w] };
      }
    });

    logMessages.push(
      `📜 Favor de la Corte: "${target.card.name}" regresa a la mano de su dueño.`
    );

    const rivalIsPlayerId = nextRival.id === 'player';
    const leavingRes = checkLeavingPlayAllies(
      [target],
      nextRival.id,
      rivalIsPlayerId ? nextRival : nextActor,
      rivalIsPlayerId ? nextActor : nextRival,
      { cause: 'bounce', treatCpuAsHuman: Boolean(roleContext?.treatCpuAsHuman) }
    );
    nextRival = rivalIsPlayerId ? leavingRes.updatedPlayer : leavingRes.updatedCpu;
    nextActor = rivalIsPlayerId ? leavingRes.updatedCpu : leavingRes.updatedPlayer;
    if (leavingRes.logMessages.length > 0) logMessages.push(...leavingRes.logMessages);
    if (leavingRes.pendingDiscard) pendingDiscard = leavingRes.pendingDiscard;
    if (leavingRes.pendingChoice) pendingChoice = leavingRes.pendingChoice;
  } else if (kind === 'sup') {
    const instId = parts.slice(2).join('::');
    const sup = nextRival.lineaApoyo.find((s) => s.instanceId === instId);
    if (!sup || sup.card.type === 'Oro') {
      return {
        success: false,
        updatedActor: actorState,
        updatedRival: rivalState,
        returnedToActorHand: false,
        logMessages: ['⚠️ Favor de la Corte: El objetivo ya no está en juego.'],
      };
    }
    bouncedCard = sup.card;
    nextRival = {
      ...nextRival,
      lineaApoyo: nextRival.lineaApoyo.filter((s) => s.instanceId !== instId),
    };
    const toActor = isOwnedByActor(sup.card);
    returnedToActorHand = toActor;
    if (toActor) {
      nextActor = { ...nextActor, mano: [...nextActor.mano, sup.card] };
    } else {
      nextRival = { ...nextRival, mano: [...nextRival.mano, sup.card] };
    }
    logMessages.push(
      `📜 Favor de la Corte: "${sup.card.name}" (${sup.card.type}) regresa desde Línea de Apoyo a la mano de su dueño.`
    );
  } else if (kind === 'wpn') {
    const zone = parts[2];
    const allyInstId = parts[3];
    const wpnIdx = Number(parts[4]);
    const list = zone === 'atk' ? nextRival.lineaAtaque || [] : nextRival.lineaDefensa;
    let foundWpn: CardData | undefined;
    const updatedList = list.map((a) => {
      if (a.instanceId !== allyInstId) return a;
      const wpns = a.attachedWeapons || [];
      if (wpnIdx < 0 || wpnIdx >= wpns.length) return a;
      foundWpn = wpns[wpnIdx];
      return {
        ...a,
        attachedWeapons: wpns.filter((_, i) => i !== wpnIdx),
      };
    });
    if (!foundWpn) {
      return {
        success: false,
        updatedActor: actorState,
        updatedRival: rivalState,
        returnedToActorHand: false,
        logMessages: ['⚠️ Favor de la Corte: El Arma objetivo ya no está en juego.'],
      };
    }
    bouncedCard = foundWpn;
    if (zone === 'atk') {
      nextRival = { ...nextRival, lineaAtaque: updatedList };
    } else {
      nextRival = { ...nextRival, lineaDefensa: updatedList };
    }
    const toActor = isOwnedByActor(foundWpn);
    returnedToActorHand = toActor;
    if (toActor) {
      nextActor = { ...nextActor, mano: [...nextActor.mano, foundWpn] };
    } else {
      nextRival = { ...nextRival, mano: [...nextRival.mano, foundWpn] };
    }
    logMessages.push(
      `📜 Favor de la Corte: El Arma "${foundWpn.name}" regresa a la mano de su dueño.`
    );
  }

  nextActor = recalculateContinuousAuras(nextActor, nextRival);
  nextRival = recalculateContinuousAuras(nextRival, nextActor);

  return {
    success: Boolean(bouncedCard),
    updatedActor: nextActor,
    updatedRival: nextRival,
    bouncedAlly,
    bouncedCard,
    returnedToActorHand,
    pendingDiscard,
    pendingChoice,
    logMessages,
  };
}

export function summonPiquerosFromGraveyard(
  cardId: string,
  actorState: PlayerState,
  rivalState?: PlayerState
): {
  success: boolean;
  updatedActor: PlayerState;
  updatedRival?: PlayerState;
  summonedAlly?: AllyInPlay;
  logMessage: string;
} {
  const cemIdx = actorState.cementerio.findIndex((c) => c.id === cardId && isPiquerosCard(c));
  const fallbackIdx = cemIdx !== -1 ? cemIdx : actorState.cementerio.findIndex((c) => isPiquerosCard(c));
  if (fallbackIdx === -1) {
    return {
      success: false,
      updatedActor: actorState,
      updatedRival: rivalState,
      logMessage: '⚠️ Piqueros no se encuentra en tu Cementerio.',
    };
  }
  const card = actorState.cementerio[fallbackIdx];
  const eligible = getEligibleGoldCards(actorState.oroCards, card);
  if (eligible.length < card.cost) {
    return {
      success: false,
      updatedActor: actorState,
      updatedRival: rivalState,
      logMessage: `⚠️ Oro insuficiente para invocar a "${card.name}" desde el Cementerio (requiere ${card.cost} 🪙).`,
    };
  }
  const { paid, remaining } = payGoldForCard(actorState.oroCards, card.cost, card);
  const newAlly: AllyInPlay = {
    instanceId: `piqueros_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    card,
    baseStrength: card.strength || 2,
    currentStrength: card.strength || 2,
    exhausted: false,
    attachedWeapons: [],
    canAttack: false,
    hasBlockedThisTurn: false,
  };
  let nextActor: PlayerState = {
    ...actorState,
    cementerio: actorState.cementerio.filter((_, idx) => idx !== fallbackIdx),
    oroCards: remaining,
    oroPagado: [...actorState.oroPagado, ...paid],
    reservaOro: remaining.length,
    lineaDefensa: [...actorState.lineaDefensa, newAlly],
  };
  nextActor = recalculateContinuousAuras(nextActor, rivalState);
  const nextRival = rivalState ? recalculateContinuousAuras(rivalState, nextActor) : undefined;
  return {
    success: true,
    updatedActor: nextActor,
    updatedRival: nextRival,
    summonedAlly: newAlly,
    logMessage: `🛡️ Piqueros: Pagas ${card.cost} Oro en Vigilia e invocas a "${card.name}" desde tu Cementerio a tu Línea de Defensa.`,
  };
}

export function banishCardThatDestroyedWyvern(params: {
  destroyerKind: 'card' | 'ally';
  destroyerCard?: CardData;
  destroyerAlly?: AllyInPlay;
  destroyerOwnerState: PlayerState;
  otherState: PlayerState;
  treatCpuAsHuman?: boolean;
}): {
  updatedOwner: PlayerState;
  updatedOther: PlayerState;
  banished: boolean;
  logMessages: string[];
} {
  let nextOwner: PlayerState = { ...params.destroyerOwnerState };
  let nextOther: PlayerState = { ...params.otherState };
  const logMessages: string[] = [];
  let banished = false;

  const findLastMatchingIdx = (list: CardData[], target: CardData): number => {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].id === target.id) return i;
    }
    const targetUpper = normalizeUpperNoAccents(target.name);
    for (let i = list.length - 1; i >= 0; i--) {
      if (normalizeUpperNoAccents(list[i].name) === targetUpper) return i;
    }
    return -1;
  };

  if (params.destroyerKind === 'ally' && params.destroyerAlly) {
    const dAlly = params.destroyerAlly;
    const inDef = nextOwner.lineaDefensa.some((a) => a.instanceId === dAlly.instanceId);
    const inAtk = (nextOwner.lineaAtaque || []).some((a) => a.instanceId === dAlly.instanceId);
    if (inDef || inAtk) {
      nextOwner = {
        ...nextOwner,
        lineaDefensa: nextOwner.lineaDefensa.filter((a) => a.instanceId !== dAlly.instanceId),
        lineaAtaque: (nextOwner.lineaAtaque || []).filter((a) => a.instanceId !== dAlly.instanceId),
        destierro: [...nextOwner.destierro, dAlly.card],
        cementerio: [...nextOwner.cementerio, ...(dAlly.attachedWeapons || [])],
      };
      const ownerIsPlayerId = nextOwner.id === 'player';
      const leaving = checkLeavingPlayAllies(
        [dAlly],
        nextOwner.id,
        ownerIsPlayerId ? nextOwner : nextOther,
        ownerIsPlayerId ? nextOther : nextOwner,
        { cause: 'banish', suppressBaldwin: true, treatCpuAsHuman: params.treatCpuAsHuman }
      );
      nextOwner = ownerIsPlayerId ? leaving.updatedPlayer : leaving.updatedCpu;
      nextOther = ownerIsPlayerId ? leaving.updatedCpu : leaving.updatedPlayer;
      if (leaving.logMessages.length > 0) logMessages.push(...leaving.logMessages);
      banished = true;
      logMessages.push(
        `🐉 Wyvern: "${dAlly.card.name}" destruyó a Wyvern y es desterrada a la Zona de Destierro.`
      );
    } else {
      // May have already moved to Cementerio during mutual combat tie
      const cemIdx = findLastMatchingIdx(nextOwner.cementerio, dAlly.card);
      if (cemIdx !== -1) {
        const moved = nextOwner.cementerio[cemIdx];
        nextOwner = {
          ...nextOwner,
          cementerio: nextOwner.cementerio.filter((_, idx) => idx !== cemIdx),
          destierro: [...nextOwner.destierro, moved],
        };
        banished = true;
        logMessages.push(
          `🐉 Wyvern: "${moved.name}" destruyó a Wyvern y es desterrada a la Zona de Destierro.`
        );
      }
    }
  } else if (params.destroyerCard) {
    const dCard = params.destroyerCard;
    const cemIdx = findLastMatchingIdx(nextOwner.cementerio, dCard);
    if (cemIdx !== -1) {
      const moved = nextOwner.cementerio[cemIdx];
      nextOwner = {
        ...nextOwner,
        cementerio: nextOwner.cementerio.filter((_, idx) => idx !== cemIdx),
        destierro: [...nextOwner.destierro, moved],
      };
      banished = true;
      logMessages.push(
        `🐉 Wyvern: "${moved.name}" destruyó a Wyvern y es desterrada a la Zona de Destierro.`
      );
    } else {
      const supIdx = nextOwner.lineaApoyo.findIndex(
        (s) => s.card.id === dCard.id || normalizeUpperNoAccents(s.card.name) === normalizeUpperNoAccents(dCard.name)
      );
      if (supIdx !== -1) {
        const sup = nextOwner.lineaApoyo[supIdx];
        nextOwner = {
          ...nextOwner,
          lineaApoyo: nextOwner.lineaApoyo.filter((_, idx) => idx !== supIdx),
          destierro: [...nextOwner.destierro, sup.card],
        };
        banished = true;
        logMessages.push(
          `🐉 Wyvern: "${sup.card.name}" destruyó a Wyvern y es desterrada a la Zona de Destierro.`
        );
      } else {
        const allyMatch = [...nextOwner.lineaDefensa, ...(nextOwner.lineaAtaque || [])].find(
          (a) => a.card.id === dCard.id || normalizeUpperNoAccents(a.card.name) === normalizeUpperNoAccents(dCard.name)
        );
        if (allyMatch) {
          return banishCardThatDestroyedWyvern({
            destroyerKind: 'ally',
            destroyerAlly: allyMatch,
            destroyerOwnerState: nextOwner,
            otherState: nextOther,
            treatCpuAsHuman: params.treatCpuAsHuman,
          });
        }
      }
    }
  }

  return {
    updatedOwner: recalculateContinuousAuras(nextOwner, nextOther),
    updatedOther: recalculateContinuousAuras(nextOther, nextOwner),
    banished,
    logMessages,
  };
}

export function isLasTresHermanasCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 36 || upper.includes('TRES HERMANAS');
}

export function isSantoGrialCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 50 || upper.includes('SANTO GRIAL');
}

export function isStonehageCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 60 || upper.includes('STONEHAGE') || upper.includes('STONEHENGE');
}

export function isTransmutacionCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 45 || upper === 'TRANSMUTACION' || upper.includes('TRANSMUTACION');
}

export function isTotemDeRunasElficasCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 63 || upper.includes('RUNAS ELFICAS') || upper.includes('TOTEM DE RUNAS');
}

export function isElCirculoEternoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 66 || upper.includes('CIRCULO ETERNO');
}

export function isCirculoEternoInPlay(sideA?: PlayerState, sideB?: PlayerState): boolean {
  const hasActive = (state?: PlayerState) =>
    Boolean(
      state?.lineaApoyo?.some((s) => !s.abilityNegatedThisTurn && isElCirculoEternoCard(s.card)) ||
        state?.lineaDefensa?.some((a) => !a.abilityNegatedThisTurn && isElCirculoEternoCard(a.card)) ||
        (state?.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && isElCirculoEternoCard(a.card))
    );
  return hasActive(sideA) || hasActive(sideB);
}

export function isCardEffectivelyUnique(
  card?: CardData | null,
  sideA?: PlayerState,
  sideB?: PlayerState
): boolean {
  if (!card) return false;
  if (card.uniqueCard) return true;
  if (card.type === 'Oro') return false;
  return isCirculoEternoInPlay(sideA, sideB);
}

export function hasDuplicateCopyInPlayForSide(
  card: CardData,
  side: PlayerState,
  rival?: PlayerState
): boolean {
  const targetName = normalizeUpperNoAccents(card.name);
  if (!targetName) return false;
  if (card.type === 'Oro') {
    if (!card.uniqueCard) return false;
    return (
      side.oroCards.some((o) => normalizeUpperNoAccents(o.name) === targetName) ||
      side.oroPagado.some((o) => normalizeUpperNoAccents(o.name) === targetName)
    );
  }
  const hasInSideAllies = [...side.lineaDefensa, ...(side.lineaAtaque || [])].some(
    (a) =>
      normalizeUpperNoAccents(a.card.name) === targetName ||
      (a.attachedWeapons || []).some(
        (w) => (!w.ownerId || w.ownerId === side.id) && normalizeUpperNoAccents(w.name) === targetName
      )
  );
  if (hasInSideAllies) return true;
  if (side.lineaApoyo.some((s) => normalizeUpperNoAccents(s.card.name) === targetName)) return true;
  if (rival) {
    const onRival = [...rival.lineaDefensa, ...(rival.lineaAtaque || [])].some((a) =>
      (a.attachedWeapons || []).some(
        (w) => w.ownerId === side.id && normalizeUpperNoAccents(w.name) === targetName
      )
    );
    if (onRival) return true;
  }
  return false;
}

export interface CirculoDuplicateItem {
  key: string;
  zone: 'defensa' | 'ataque' | 'apoyo' | 'arma';
  card: CardData;
  instanceId: string;
  bearerAllyInstanceId?: string;
  weaponIndex?: number;
  label: string;
  description: string;
  strength?: number;
  attachedCount?: number;
}

export interface CirculoDuplicateGroup {
  sideId: 'player' | 'cpu';
  cardName: string;
  normalizedName: string;
  items: CirculoDuplicateItem[];
}

export function getDuplicateNonGoldGroupsForSide(
  side: PlayerState,
  rival?: PlayerState
): CirculoDuplicateGroup[] {
  const groups = new Map<string, { cardName: string; items: CirculoDuplicateItem[] }>();

  const pushItem = (item: CirculoDuplicateItem) => {
    if (item.card.type === 'Oro') return;
    const norm = normalizeUpperNoAccents(item.card.name);
    if (!norm) return;
    const entry = groups.get(norm) || { cardName: item.card.name, items: [] };
    entry.items.push(item);
    groups.set(norm, entry);
  };

  side.lineaDefensa.forEach((ally, idx) => {
    pushItem({
      key: `def::${ally.instanceId}`,
      zone: 'defensa',
      card: ally.card,
      instanceId: ally.instanceId,
      label: `${ally.card.name} (${ally.currentStrength} F · Defensa #${idx + 1})`,
      description:
        (ally.attachedWeapons?.length || 0) > 0
          ? `En Línea de Defensa con ${ally.attachedWeapons!.length} Arma(s) equipada(s).`
          : `En Línea de Defensa (${ally.currentStrength} F).`,
      strength: ally.currentStrength,
      attachedCount: ally.attachedWeapons?.length || 0,
    });
    (ally.attachedWeapons || []).forEach((w, wIdx) => {
      if (!w.ownerId || w.ownerId === side.id) {
        pushItem({
          key: `wpn::${ally.instanceId}::${wIdx}`,
          zone: 'arma',
          card: w,
          instanceId: `${ally.instanceId}::${wIdx}`,
          bearerAllyInstanceId: ally.instanceId,
          weaponIndex: wIdx,
          label: `${w.name} (Arma en ${ally.card.name})`,
          description: `Arma equipada a "${ally.card.name}" en tu Línea de Defensa.`,
        });
      }
    });
  });

  (side.lineaAtaque || []).forEach((ally, idx) => {
    pushItem({
      key: `atk::${ally.instanceId}`,
      zone: 'ataque',
      card: ally.card,
      instanceId: ally.instanceId,
      label: `${ally.card.name} (${ally.currentStrength} F · Ataque #${idx + 1})`,
      description:
        (ally.attachedWeapons?.length || 0) > 0
          ? `En Línea de Ataque con ${ally.attachedWeapons!.length} Arma(s) equipada(s).`
          : `En Línea de Ataque (${ally.currentStrength} F).`,
      strength: ally.currentStrength,
      attachedCount: ally.attachedWeapons?.length || 0,
    });
    (ally.attachedWeapons || []).forEach((w, wIdx) => {
      if (!w.ownerId || w.ownerId === side.id) {
        pushItem({
          key: `wpn::${ally.instanceId}::${wIdx}`,
          zone: 'arma',
          card: w,
          instanceId: `${ally.instanceId}::${wIdx}`,
          bearerAllyInstanceId: ally.instanceId,
          weaponIndex: wIdx,
          label: `${w.name} (Arma en ${ally.card.name})`,
          description: `Arma equipada a "${ally.card.name}" en tu Línea de Ataque.`,
        });
      }
    });
  });

  side.lineaApoyo.forEach((sup, idx) => {
    pushItem({
      key: `sup::${sup.instanceId}`,
      zone: 'apoyo',
      card: sup.card,
      instanceId: sup.instanceId,
      label: `${sup.card.name} (Línea de Apoyo #${idx + 1})`,
      description: `${sup.card.type} en Línea de Apoyo.`,
    });
  });

  if (rival) {
    [...rival.lineaDefensa, ...(rival.lineaAtaque || [])].forEach((ally) => {
      (ally.attachedWeapons || []).forEach((w, wIdx) => {
        if (w.ownerId === side.id) {
          pushItem({
            key: `wpn::${ally.instanceId}::${wIdx}`,
            zone: 'arma',
            card: w,
            instanceId: `${ally.instanceId}::${wIdx}`,
            bearerAllyInstanceId: ally.instanceId,
            weaponIndex: wIdx,
            label: `${w.name} (Arma en ${ally.card.name} rival)`,
            description: `Arma equipada al Aliado "${ally.card.name}".`,
          });
        }
      });
    });
  }

  const duplicates: CirculoDuplicateGroup[] = [];
  groups.forEach((entry, normalizedName) => {
    if (entry.items.length >= 2) {
      duplicates.push({
        sideId: side.id,
        cardName: entry.cardName,
        normalizedName,
        items: entry.items,
      });
    }
  });
  return duplicates;
}

export function pickBestCirculoKeeperKey(group: CirculoDuplicateGroup): string {
  const sorted = [...group.items].sort((a, b) => {
    const scoreA = (a.strength || 0) * 10 + (a.attachedCount || 0) * 15;
    const scoreB = (b.strength || 0) * 10 + (b.attachedCount || 0) * 15;
    return scoreB - scoreA;
  });
  return sorted[0]?.key || group.items[0].key;
}

export function resolveCirculoEternoDuplicateGroup(
  keepKey: string,
  group: CirculoDuplicateGroup,
  sideA: PlayerState,
  sideB: PlayerState,
  options?: {
    ownerLabel?: string;
    suppressBaldwinForAllies?: boolean;
    treatCpuAsHuman?: boolean;
  }
): {
  updatedSideA: PlayerState;
  updatedSideB: PlayerState;
  destroyedForSave: Array<{ card: CardData; owner: 'player' | 'cpu'; kind: 'ally' | 'support' | 'weapon'; ally?: AllyInPlay }>;
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
  logMessages: string[];
} {
  let nextA = { ...sideA };
  let nextB = { ...sideB };
  const logMessages: string[] = [];
  const destroyedForSave: Array<{ card: CardData; owner: 'player' | 'cpu'; kind: 'ally' | 'support' | 'weapon'; ally?: AllyInPlay }> = [];
  let pendingTopCastilloReorder: TopCastilloReorderRequest | undefined;

  const ownerIsSideA = group.sideId === sideA.id;
  const resolvedKeepKey = group.items.some((i) => i.key === keepKey)
    ? keepKey
    : pickBestCirculoKeeperKey(group);
  const toDestroy = group.items.filter((i) => i.key !== resolvedKeepKey);
  const keeper = group.items.find((i) => i.key === resolvedKeepKey);

  const destroyAllyIds = new Set<string>();
  const destroySupportIds = new Set<string>();
  const destroyWeaponRefs = new Map<string, Set<number>>();

  toDestroy.forEach((item) => {
    if (item.zone === 'defensa' || item.zone === 'ataque') {
      destroyAllyIds.add(item.instanceId);
    } else if (item.zone === 'apoyo') {
      destroySupportIds.add(item.instanceId);
    } else if (item.zone === 'arma' && item.bearerAllyInstanceId && typeof item.weaponIndex === 'number') {
      const set = destroyWeaponRefs.get(item.bearerAllyInstanceId) || new Set<number>();
      set.add(item.weaponIndex);
      destroyWeaponRefs.set(item.bearerAllyInstanceId, set);
    }
  });

  const ownerState = ownerIsSideA ? nextA : nextB;
  const otherState = ownerIsSideA ? nextB : nextA;

  const destroyedAllies: AllyInPlay[] = [];
  const nextDef = ownerState.lineaDefensa.filter((a) => {
    if (destroyAllyIds.has(a.instanceId)) {
      destroyedAllies.push(a);
      return false;
    }
    return true;
  });
  const nextAtk = (ownerState.lineaAtaque || []).filter((a) => {
    if (destroyAllyIds.has(a.instanceId)) {
      destroyedAllies.push(a);
      return false;
    }
    return true;
  });

  const destroyedSupports: SupportInPlay[] = [];
  const nextSup = ownerState.lineaApoyo.filter((s) => {
    if (destroySupportIds.has(s.instanceId)) {
      destroyedSupports.push(s);
      return false;
    }
    return true;
  });

  let updatedOwner: PlayerState = {
    ...ownerState,
    lineaDefensa: nextDef,
    lineaAtaque: nextAtk,
    lineaApoyo: nextSup,
  };
  let updatedOther: PlayerState = { ...otherState };

  // Process destroyed allies
  destroyedAllies.forEach((ally) => {
    const routed = routeDestroyedAllyToZone(updatedOwner, ally);
    updatedOwner = routed.nextState;
    if (!routed.banished) {
      destroyedForSave.push({
        card: ally.card,
        owner: updatedOwner.id,
        kind: 'ally',
        ally,
      });
    }
  });

  // Process destroyed supports
  if (destroyedSupports.length > 0) {
    updatedOwner = {
      ...updatedOwner,
      cementerio: [...updatedOwner.cementerio, ...destroyedSupports.map((s) => s.card)],
    };
    destroyedSupports.forEach((s) => {
      destroyedForSave.push({
        card: s.card,
        owner: updatedOwner.id,
        kind: 'support',
      });
    });
  }

  // Process destroyed individual attached weapons on surviving allies (both sides)
  if (destroyWeaponRefs.size > 0) {
    const stripWeapons = (allies: AllyInPlay[], holderSide: PlayerState): AllyInPlay[] =>
      allies.map((ally) => {
        const wIdxSet = destroyWeaponRefs.get(ally.instanceId);
        if (!wIdxSet || !ally.attachedWeapons) return ally;
        const keptWeapons: CardData[] = [];
        ally.attachedWeapons.forEach((w, idx) => {
          if (wIdxSet.has(idx)) {
            if (w.ownerId === updatedOther.id) {
              updatedOther = { ...updatedOther, cementerio: [...updatedOther.cementerio, w] };
              destroyedForSave.push({ card: w, owner: updatedOther.id, kind: 'weapon' });
            } else {
              updatedOwner = { ...updatedOwner, cementerio: [...updatedOwner.cementerio, w] };
              destroyedForSave.push({ card: w, owner: updatedOwner.id, kind: 'weapon' });
            }
          } else {
            keptWeapons.push(w);
          }
        });
        return {
          ...ally,
          attachedWeapons: keptWeapons,
        };
      });

    updatedOwner = {
      ...updatedOwner,
      lineaDefensa: stripWeapons(updatedOwner.lineaDefensa, updatedOwner),
      lineaAtaque: stripWeapons(updatedOwner.lineaAtaque || [], updatedOwner),
    };
    updatedOther = {
      ...updatedOther,
      lineaDefensa: stripWeapons(updatedOther.lineaDefensa, updatedOther),
      lineaAtaque: stripWeapons(updatedOther.lineaAtaque || [], updatedOther),
    };
  }

  if (ownerIsSideA) {
    nextA = updatedOwner;
    nextB = updatedOther;
  } else {
    nextB = updatedOwner;
    nextA = updatedOther;
  }

  // Leaving-play triggers for destroyed allies
  if (destroyedAllies.length > 0) {
    const pSide = nextA.id === 'player' ? nextA : nextB;
    const cSide = nextA.id === 'cpu' ? nextA : nextB;
    const nonBanished = destroyedAllies.filter((a) => !shouldBanishAllyOnDestroy(a));
    if (nonBanished.length > 0) {
      const lRes = checkLeavingPlayAllies(nonBanished, updatedOwner.id, pSide, cSide, {
        cause: 'destroy',
        suppressBaldwin: options?.suppressBaldwinForAllies,
        treatCpuAsHuman: options?.treatCpuAsHuman,
      });
      if (nextA.id === 'player') {
        nextA = lRes.updatedPlayer;
        nextB = lRes.updatedCpu;
      } else {
        nextB = lRes.updatedPlayer;
        nextA = lRes.updatedCpu;
      }
      logMessages.push(...lRes.logMessages);
      if (lRes.pendingTopCastilloReorder) pendingTopCastilloReorder = lRes.pendingTopCastilloReorder;
    }
    const banished = destroyedAllies.filter((a) => shouldBanishAllyOnDestroy(a));
    if (banished.length > 0) {
      const lBanRes = checkLeavingPlayAllies(banished, updatedOwner.id, nextA.id === 'player' ? nextA : nextB, nextA.id === 'cpu' ? nextA : nextB, {
        cause: 'banish',
        suppressBaldwin: true,
        treatCpuAsHuman: options?.treatCpuAsHuman,
      });
      if (nextA.id === 'player') {
        nextA = lBanRes.updatedPlayer;
        nextB = lBanRes.updatedCpu;
      } else {
        nextB = lBanRes.updatedPlayer;
        nextA = lBanRes.updatedCpu;
      }
      logMessages.push(...lBanRes.logMessages);
    }
  }

  nextA = recalculateContinuousAuras(nextA, nextB);
  nextB = recalculateContinuousAuras(nextB, nextA);

  const label = options?.ownerLabel || (updatedOwner.id === 'cpu' ? 'Rival' : 'Jugador');
  if (toDestroy.length > 0) {
    logMessages.unshift(
      `⭕ El Círculo Eterno (${label}): Se conserva ${keeper ? `"${keeper.label}"` : group.cardName} y se destruyen ${toDestroy.length} copia(s) excedente(s) de "${group.cardName}".`
    );
  }

  return {
    updatedSideA: nextA,
    updatedSideB: nextB,
    destroyedForSave,
    pendingTopCastilloReorder,
    logMessages,
  };
}

export function buildCirculoEternoChoice(
  group: CirculoDuplicateGroup,
  prefix: string,
  invokingCard: CardData,
  playerLabel?: string
): ChoiceRequest {
  return {
    title: '⭕ EL CÍRCULO ETERNO — CARTA ÚNICA',
    cardName: invokingCard.name,
    description: `${
      playerLabel ? `${playerLabel} tiene` : 'Tienes'
    } ${group.items.length} copias de "${group.cardName}" en juego. Elige cuál copia CONSERVAR en juego (las demás serán destruidas):`,
    options: group.items.map((item) => ({
      id: `${prefix}::${group.sideId}::${item.key}`,
      label: `Conservar: ${item.label}`,
      description: item.description,
      icon: '⭕',
    })),
    invokingCard,
  };
}

export function isHerreroCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 225 || (card.type === 'Oro' && upper.includes('HERRERO'));
}

export function isCodexArturicusCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 221 || upper.includes('CODEX ARTURICUS') || (card.type === 'Oro' && upper.includes('CODEX'));
}

export function isMesaRedondaCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 235 || (card.type === 'Oro' && upper.includes('MESA REDONDA'));
}

export function isSirBadallorCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 81 || upper.includes('SIR BADALLOR') || upper.includes('BADALLOR');
}

export function isCaballeriaLigeraCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 150 || upper.includes('CABALLERIA LIGERA');
}

export function isSirBaldwinCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 83 || upper.includes('SIR BALDWIN') || upper.includes('BALDWIN');
}

export function isBasoonCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 27 || upper === 'BASOON' || upper.includes('BASOON');
}

export function applyBasoonOnDragonPlay(
  playedCard: CardData,
  controllerState: PlayerState,
  opponentState: PlayerState,
  options?: {
    excludeInstanceId?: string;
    opponentLabel?: string;
  }
): {
  updatedOpponent: PlayerState;
  milledCount: number;
  activeBasoonCount: number;
  logMessages: string[];
} {
  if (!playedCard || playedCard.type !== 'Aliado' || !isDragonRace(playedCard.race)) {
    return {
      updatedOpponent: opponentState,
      milledCount: 0,
      activeBasoonCount: 0,
      logMessages: [],
    };
  }

  const activeBasoons = [...controllerState.lineaDefensa, ...(controllerState.lineaAtaque || [])].filter(
    (a) =>
      isBasoonCard(a.card) &&
      !a.abilityNegatedThisTurn &&
      (!options?.excludeInstanceId || a.instanceId !== options.excludeInstanceId)
  );

  if (activeBasoons.length === 0) {
    return {
      updatedOpponent: opponentState,
      milledCount: 0,
      activeBasoonCount: 0,
      logMessages: [],
    };
  }

  const mill = Math.min(activeBasoons.length, opponentState.castillo.length);
  const milled = opponentState.castillo.slice(0, mill);
  const updatedOpponent: PlayerState =
    mill > 0
      ? {
          ...opponentState,
          castillo: opponentState.castillo.slice(mill),
          cementerio: [...opponentState.cementerio, ...milled],
        }
      : opponentState;

  const oppLabel = options?.opponentLabel || 'tu oponente';
  const basoonNote = activeBasoons.length > 1 ? ` (${activeBasoons.length} Basoon en juego)` : '';
  const logMessages =
    mill > 0
      ? [
          `🐉 Basoon${basoonNote}: Al bajar a "${playedCard.name}" (Dragón), ${oppLabel} bota ${mill} carta(s) de su Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}).`,
        ]
      : [
          `🐉 Basoon${basoonNote}: Al bajar a "${playedCard.name}" (Dragón), el Mazo Castillo de ${oppLabel} ya no tiene cartas.`,
        ];

  return {
    updatedOpponent,
    milledCount: mill,
    activeBasoonCount: activeBasoons.length,
    logMessages,
  };
}

export function isSirBedivereCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = normalizeUpperNoAccents(card.name);
  return card.number === 14 || upper.includes('SIR BEDIVERE') || upper.includes('BEDIVERE');
}

export function getSirBedivereRivalAllyPool(rivalState: PlayerState): CardData[] {
  const allRivalCards: CardData[] = [
    ...(rivalState.mano || []),
    ...(rivalState.castillo || []),
    ...(rivalState.cementerio || []),
    ...(rivalState.destierro || []),
    ...(rivalState.lineaDefensa || []).map((a) => a.card),
    ...(rivalState.lineaAtaque || []).map((a) => a.card),
  ];

  const seenNames = new Set<string>();
  const uniqueAllies: CardData[] = [];
  allRivalCards.forEach((c) => {
    if (!c || c.type !== 'Aliado') return;
    const key = normalizeUpperNoAccents(c.name);
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    uniqueAllies.push(c);
  });

  return uniqueAllies.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function getSirBedivereChoice(
  bedivereCard: CardData,
  rivalState: PlayerState,
  instanceId?: string
): ChoiceRequest {
  const rivalAllies = getSirBedivereRivalAllyPool(rivalState);
  return {
    title: '🛡️ SIR BEDIVERE — NOMBRAR ALIADO RIVAL',
    cardName: bedivereCard.name,
    description:
      'Elige un Aliado del listado de Aliados del mazo rival. Si tu oponente lo tiene en su mano, bajará a tu Línea de Defensa sin pagar su coste y será tuyo hasta el final del juego:',
    options: [
      ...rivalAllies.map((c) => ({
        id: `bedivere_pick::${instanceId || ''}::${c.number || 0}::${encodeURIComponent(normalizeUpperNoAccents(c.name))}`,
        label: `${c.name} (${c.race} · ${c.strength} F · Coste ${c.cost} 🪙)`,
        description: c.ability || c.flavorText || `Aliado ${c.race} de Fuerza ${c.strength}.`,
        icon: isDragonRace(c.race) ? '🐉' : '⚔️',
      })),
      {
        id: 'bedivere_cancel',
        label: 'Cancelar',
        description: 'No activar a Sir Bedivere todavía.',
        icon: '✖️',
      },
    ],
    invokingCard: bedivereCard,
  };
}

export function resolveSirBedivereGuess(
  optionId: string,
  controllerState: PlayerState,
  rivalState: PlayerState,
  options?: {
    controllerRole?: 'player' | 'cpu' | 'host' | 'guest';
    controllerName?: string;
    rivalName?: string;
    triggerBasoon?: boolean;
  }
): {
  resolved: boolean;
  found: boolean;
  summonedAlly?: AllyInPlay;
  updatedController: PlayerState;
  updatedRival: PlayerState;
  logMessages: string[];
} {
  if (!optionId.startsWith('bedivere_pick::')) {
    return {
      resolved: false,
      found: false,
      updatedController: controllerState,
      updatedRival: rivalState,
      logMessages: [],
    };
  }

  const parts = optionId.split('::');
  const targetNumber = Number(parts[2] || 0);
  const targetNameUpper = decodeURIComponent(parts[3] || '');
  const poolMatch = getSirBedivereRivalAllyPool(rivalState).find(
    (c) =>
      (targetNameUpper && normalizeUpperNoAccents(c.name) === targetNameUpper) ||
      (targetNumber > 0 && c.number === targetNumber)
  );
  const displayName = poolMatch?.name || targetNameUpper || 'Aliado';

  const handIdx = rivalState.mano.findIndex((c) => {
    if (c.type !== 'Aliado') return false;
    const cUpper = normalizeUpperNoAccents(c.name);
    if (targetNameUpper && cUpper === targetNameUpper) return true;
    if (!targetNameUpper && targetNumber > 0 && c.number === targetNumber) return true;
    return false;
  });

  if (handIdx === -1) {
    const actorLabel = options?.controllerName ? `${options.controllerName} nombra` : 'Nombras';
    const oppLabel = options?.rivalName || 'tu oponente';
    return {
      resolved: true,
      found: false,
      updatedController: controllerState,
      updatedRival: rivalState,
      logMessages: [
        `🛡️ Sir Bedivere: ${actorLabel} a "${displayName}", pero ${oppLabel} no lo tiene en su mano.`,
      ],
    };
  }

  const foundCard = rivalState.mano[handIdx];
  const controllerOwnerId = options?.controllerRole || controllerState.id;
  const stolenCard: CardData = {
    ...foundCard,
    ownerId: controllerOwnerId,
  };

  const abilityLower = (stolenCard.ability || '').toLowerCase();
  const upperName = (stolenCard.name || '').toUpperCase();
  const isDemonio =
    upperName.includes('DRAGON DEMONIO') ||
    upperName.includes('DEMONIO') ||
    abilityLower.includes('destiérralo al final') ||
    abilityLower.includes('al final de este turno, destiérralo') ||
    abilityLower.includes('destierralo al final') ||
    abilityLower.includes('al final de este turno destierralo');
  const isTalismanImmune =
    isDemonio ||
    abilityLower.includes('no puede ser afectado por talismanes') ||
    abilityLower.includes('no puede ser destruido por talismanes');

  const summonedAlly: AllyInPlay = {
    instanceId: `ally-bedivere-${stolenCard.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    card: stolenCard,
    baseStrength: stolenCard.strength,
    currentStrength: stolenCard.strength,
    exhausted: false,
    canAttack:
      allyCanAttackOnEntry(stolenCard, controllerState) &&
      !allyCannotAttack(stolenCard, controllerState, rivalState),
    attachedWeapons: [],
    banishAtTurnEnd: isDemonio || undefined,
    cannotBeDestroyedByTalismans: isTalismanImmune || undefined,
  };

  let nextRival: PlayerState = {
    ...rivalState,
    mano: [...rivalState.mano.slice(0, handIdx), ...rivalState.mano.slice(handIdx + 1)],
  };
  let nextController: PlayerState = {
    ...controllerState,
    lineaDefensa: [...controllerState.lineaDefensa, summonedAlly],
  };

  const actorLabel = options?.controllerName || 'Tú';
  const logMessages: string[] = [
    `🛡️ Sir Bedivere: ¡Acertaste! ${actorLabel} nombra a "${stolenCard.name}", estaba en la mano rival y baja a su Línea de Defensa sin pagar su coste (se considera tuyo hasta el final del juego).`,
  ];

  if (options?.triggerBasoon) {
    const basoonRes = applyBasoonOnDragonPlay(stolenCard, nextController, nextRival, {
      excludeInstanceId: summonedAlly.instanceId,
      opponentLabel: options?.rivalName || 'tu oponente',
    });
    if (basoonRes.activeBasoonCount > 0) {
      nextRival = basoonRes.updatedOpponent;
      logMessages.push(...basoonRes.logMessages);
    }
  }

  nextController = recalculateContinuousAuras(nextController, nextRival);
  nextRival = recalculateContinuousAuras(nextRival, nextController);

  return {
    resolved: true,
    found: true,
    summonedAlly,
    updatedController: nextController,
    updatedRival: nextRival,
    logMessages,
  };
}

export function pickSmartSirBedivereGuessForCpu(
  controllerState: PlayerState,
  rivalState: PlayerState,
  difficulty: number = 3
): string | null {
  const pool = getSirBedivereRivalAllyPool(rivalState);
  if (pool.length === 0) return null;

  const alliesInHand = rivalState.mano.filter((c) => c.type === 'Aliado');
  const hitChance = difficulty >= 4 ? 0.72 : difficulty === 3 ? 0.45 : 0;
  let chosen: CardData;

  if (alliesInHand.length > 0 && Math.random() < hitChance) {
    chosen = [...alliesInHand].sort(
      (a, b) => (b.strength || 0) * 10 + (b.cost || 0) - ((a.strength || 0) * 10 + (a.cost || 0))
    )[0];
  } else if (difficulty <= 1) {
    chosen = pool[Math.floor(Math.random() * pool.length)];
  } else {
    const topPool = [...pool].sort(
      (a, b) => (b.strength || 0) * 10 + (b.cost || 0) - ((a.strength || 0) * 10 + (a.cost || 0))
    );
    const slice = topPool.slice(0, Math.min(4, topPool.length));
    chosen = slice[Math.floor(Math.random() * slice.length)];
  }

  return `bedivere_pick::cpu::${chosen.number || 0}::${encodeURIComponent(normalizeUpperNoAccents(chosen.name))}`;
}

export function isStonehageInPlay(sideA?: PlayerState, sideB?: PlayerState): boolean {
  const hasStonehage = (state?: PlayerState) =>
    Boolean(state?.lineaApoyo?.some((s) => !s.abilityNegatedThisTurn && isStonehageCard(s.card)));
  return hasStonehage(sideA) || hasStonehage(sideB);
}

export function areGoldAbilitiesDisabled(sideA?: PlayerState, sideB?: PlayerState): boolean {
  return isStonehageInPlay(sideA, sideB);
}

export function getAllyBlockLimit(ally?: AllyInPlay | null): number {
  if (!ally || ally.abilityNegatedThisTurn) return 1;
  if (isCaballeriaLigeraCard(ally.card)) {
    return 2;
  }
  if (isSirBadallorCard(ally.card) && (ally.attachedWeapons?.length || 0) > 0) {
    return 2;
  }
  return 1;
}

export interface DestroyedCardSaveCandidate {
  card: CardData;
  owner: 'player' | 'cpu';
  kind: 'ally' | 'support' | 'attachedWeapon' | 'oro';
  ally?: AllyInPlay;
  deferredBaldwinTrigger?: boolean;
}

export interface TopCastilloReorderRequest {
  owner: 'player' | 'cpu';
  cards: CardData[];
  allyName: string;
  mode: 'baldwin' | 'caballo';
}

export function autoReorderTop3ForCpu(state: PlayerState): {
  updatedState: PlayerState;
  topCards: CardData[];
  logMessage?: string;
} {
  const topCount = Math.min(3, state.castillo.length);
  if (topCount <= 1) {
    return {
      updatedState: state,
      topCards: state.castillo.slice(0, topCount),
    };
  }
  const top = state.castillo.slice(0, topCount);
  const rest = state.castillo.slice(topCount);
  const totalGolds = state.oroCards.length + state.oroPagado.length;

  const scoreCard = (c: CardData): number => {
    if (c.type === 'Oro') {
      return totalGolds < 4 ? 42 : 8;
    }
    if (c.type === 'Aliado') {
      return 22 + (c.strength || 1) * 4 - Math.max(0, c.cost - state.oroCards.length) * 3;
    }
    if (c.type === 'Arma') {
      return 15 + (c.strength || 1) * 3;
    }
    if (c.type === 'Talismán') {
      return 16;
    }
    return 12;
  };

  const reordered = [...top].sort((a, b) => scoreCard(b) - scoreCard(a));
  return {
    updatedState: {
      ...state,
      castillo: [...reordered, ...rest],
    },
    topCards: reordered,
    logMessage: `📜 Sir Baldwin (Rival): Observa las ${topCount} cartas superiores de su Mazo Castillo y las reordena estratégicamente.`,
  };
}

export function canPlaySantoGrialResponse(
  holderState?: PlayerState,
  otherState?: PlayerState,
  extraTalismansBlocked?: boolean
): CardData | null {
  if (!holderState) return null;
  if (extraTalismansBlocked || areTalismansBlockedThisTurn(holderState, otherState)) {
    return null;
  }
  const grial = holderState.mano.find((c) => isSantoGrialCard(c));
  if (!grial) return null;
  if (getEligibleGoldCards(holderState.oroCards, grial).length < (grial.cost || 1)) {
    return null;
  }
  return grial;
}

export function resolveSantoGrialSaveCard(
  savedCard: CardData,
  holderState: PlayerState,
  otherState?: PlayerState,
  roleContext?: {
    holderRole: 'player' | 'cpu' | 'host' | 'guest';
    otherRole: 'player' | 'cpu' | 'host' | 'guest';
  }
): {
  updatedHolder: PlayerState;
  updatedOther?: PlayerState;
  saved: boolean;
  returnedToOtherOwner: boolean;
  logMessage: string;
} {
  if (areTalismansBlockedThisTurn(holderState, otherState)) {
    return {
      updatedHolder: holderState,
      updatedOther: otherState,
      saved: false,
      returnedToOtherOwner: false,
      logMessage: '🚫 Sir Gawein impide jugar Santo Grial durante este turno.',
    };
  }

  const grialIdx = holderState.mano.findIndex((c) => isSantoGrialCard(c));
  if (grialIdx === -1) {
    return {
      updatedHolder: holderState,
      updatedOther: otherState,
      saved: false,
      returnedToOtherOwner: false,
      logMessage: '⚠️ No tienes Santo Grial en mano.',
    };
  }

  const grialCard = holderState.mano[grialIdx];
  const cost = grialCard.cost || 1;
  const { paid, remaining, success } = payGoldForCard(holderState.oroCards, cost, grialCard);
  if (!success) {
    return {
      updatedHolder: holderState,
      updatedOther: otherState,
      saved: false,
      returnedToOtherOwner: false,
      logMessage: `⚠️ Oro insuficiente para jugar Santo Grial (requiere ${cost} Oro).`,
    };
  }

  const nextHolderMano = holderState.mano.filter((_, idx) => idx !== grialIdx);
  let nextHolder: PlayerState = {
    ...holderState,
    mano: nextHolderMano,
    oroCards: remaining,
    oroPagado: [...holderState.oroPagado, ...paid],
    reservaOro: remaining.length,
    cementerio: [...holderState.cementerio, grialCard],
  };
  let nextOther: PlayerState | undefined = otherState ? { ...otherState } : undefined;

  // Locate savedCard in holder's cementerio (search from top/end first), fallback to other's cementerio
  const findLastIdx = (list: CardData[]) => {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].id === savedCard.id) return i;
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (normalizeUpperNoAccents(list[i].name) === normalizeUpperNoAccents(savedCard.name)) return i;
    }
    return -1;
  };

  let rescued: CardData = savedCard;
  const holderCemIdx = findLastIdx(nextHolder.cementerio);
  if (holderCemIdx !== -1) {
    rescued = nextHolder.cementerio[holderCemIdx];
    nextHolder = {
      ...nextHolder,
      cementerio: nextHolder.cementerio.filter((_, i) => i !== holderCemIdx),
    };
  } else if (nextOther) {
    const otherCemIdx = findLastIdx(nextOther.cementerio);
    if (otherCemIdx !== -1) {
      rescued = nextOther.cementerio[otherCemIdx];
      nextOther = {
        ...nextOther,
        cementerio: nextOther.cementerio.filter((_, i) => i !== otherCemIdx),
      };
    }
  }

  const holderRole = roleContext?.holderRole || (holderState.id === 'cpu' ? 'cpu' : 'player');
  const otherRole = roleContext?.otherRole || (holderRole === 'cpu' ? 'player' : 'cpu');
  const trueOwnerIsOther = Boolean(
    nextOther && rescued.ownerId && rescued.ownerId === otherRole && rescued.ownerId !== holderRole
  );

  if (trueOwnerIsOther && nextOther) {
    nextOther = {
      ...nextOther,
      mano: [...nextOther.mano, rescued],
    };
  } else {
    nextHolder = {
      ...nextHolder,
      mano: [...nextHolder.mano, rescued],
    };
  }

  return {
    updatedHolder: recalculateContinuousAuras(nextHolder, nextOther),
    updatedOther: nextOther ? recalculateContinuousAuras(nextOther, nextHolder) : undefined,
    saved: true,
    returnedToOtherOwner: trueOwnerIsOther,
    logMessage: `🏆 Santo Grial: Evita que "${rescued.name}" sea destruida y enviada al Cementerio; regresa a la mano de su dueño.`,
  };
}

export function enforceStonehageGoldEffects(
  sideA: PlayerState,
  sideB?: PlayerState
): {
  updatedSideA: PlayerState;
  updatedSideB?: PlayerState;
  destroyedHerrerosA: CardData[];
  destroyedHerrerosB: CardData[];
  logMessages: string[];
} {
  if (!isStonehageInPlay(sideA, sideB)) {
    return {
      updatedSideA: sideA,
      updatedSideB: sideB,
      destroyedHerrerosA: [],
      destroyedHerrerosB: [],
      logMessages: [],
    };
  }

  const purgeHerreros = (state: PlayerState): { next: PlayerState; destroyed: CardData[] } => {
    const destroyedFromReserve = state.oroCards.filter((c) => isHerreroCard(c));
    const destroyedFromPaid = state.oroPagado.filter((c) => isHerreroCard(c));
    const destroyed = [...destroyedFromReserve, ...destroyedFromPaid];
    if (destroyed.length === 0) {
      return { next: state, destroyed: [] };
    }
    const nextOroCards = state.oroCards.filter((c) => !isHerreroCard(c));
    const nextOroPagado = state.oroPagado.filter((c) => !isHerreroCard(c));
    return {
      next: {
        ...state,
        oroCards: nextOroCards,
        oroPagado: nextOroPagado,
        reservaOro: nextOroCards.length,
        cementerio: [...state.cementerio, ...destroyed],
      },
      destroyed,
    };
  };

  const resA = purgeHerreros(sideA);
  const resB = sideB ? purgeHerreros(sideB) : { next: undefined, destroyed: [] as CardData[] };
  const logMessages: string[] = [];

  if (resA.destroyed.length > 0) {
    logMessages.push(
      `🪨 Stonehage: Todos los Oros pierden sus habilidades — "Herrero" (${resA.destroyed.length}) es destruido y enviado al Cementerio.`
    );
  }
  if (resB.destroyed.length > 0) {
    logMessages.push(
      `🪨 Stonehage: Todos los Oros pierden sus habilidades — "Herrero" rival (${resB.destroyed.length}) es destruido y enviado al Cementerio.`
    );
  }

  return {
    updatedSideA: resA.next,
    updatedSideB: resB.next,
    destroyedHerrerosA: resA.destroyed,
    destroyedHerrerosB: resB.destroyed,
    logMessages,
  };
}

export interface TresHermanasBounceTarget {
  optionId: string;
  side: 'actor' | 'rival';
  zone: 'def' | 'atk';
  ally: AllyInPlay;
  label: string;
  description: string;
}

export function getTresHermanasBounceTargets(
  actor: PlayerState,
  rival: PlayerState
): TresHermanasBounceTarget[] {
  const targets: TresHermanasBounceTarget[] = [];
  const pushAllies = (
    list: AllyInPlay[] | undefined,
    side: 'actor' | 'rival',
    zone: 'def' | 'atk',
    sideLabel: string,
    zoneLabel: string
  ) => {
    (list || []).forEach((ally) => {
      targets.push({
        optionId: `tres_hermanas_bounce::${side}::${zone}::${ally.instanceId}`,
        side,
        zone,
        ally,
        label: `${ally.card.name} (${ally.currentStrength} F) [${sideLabel} - ${zoneLabel}]`,
        description: `Devolver "${ally.card.name}" (${ally.card.race || 'Aliado'}) a la mano de su dueño.`,
      });
    });
  };

  pushAllies(rival.lineaDefensa, 'rival', 'def', 'Rival', 'Defensa');
  pushAllies(rival.lineaAtaque, 'rival', 'atk', 'Rival', 'Ataque');
  pushAllies(actor.lineaDefensa, 'actor', 'def', 'Propio', 'Defensa');
  pushAllies(actor.lineaAtaque, 'actor', 'atk', 'Propio', 'Ataque');
  return targets;
}

export function resolveTresHermanasBounce(
  choiceId: string,
  actor: PlayerState,
  rival: PlayerState,
  options?: {
    actorRole?: 'player' | 'cpu' | 'host' | 'guest';
    rivalRole?: 'player' | 'cpu' | 'host' | 'guest';
  }
): {
  updatedActor: PlayerState;
  updatedRival: PlayerState;
  bouncedAlly: AllyInPlay | null;
  bouncedFromSide: 'actor' | 'rival' | null;
  bouncedToOwnerSide: 'actor' | 'rival' | null;
  success: boolean;
  logMessages: string[];
  pendingDiscard?: DiscardRequest;
  pendingChoice?: ChoiceRequest;
} {
  const { paid, remaining, success } = payGoldForCard(actor.oroCards, 2);
  if (!success) {
    return {
      updatedActor: actor,
      updatedRival: rival,
      bouncedAlly: null,
      bouncedFromSide: null,
      bouncedToOwnerSide: null,
      success: false,
      logMessages: [
        `⚠️ Oro insuficiente: "Las Tres Hermanas" requiere pagar 2 de Oro sin restricción (tienes ${getEligibleGoldCards(actor.oroCards).length}).`,
      ],
    };
  }

  const targets = getTresHermanasBounceTargets(actor, rival);
  const picked = targets.find((t) => t.optionId === choiceId);
  if (!picked) {
    return {
      updatedActor: actor,
      updatedRival: rival,
      bouncedAlly: null,
      bouncedFromSide: null,
      bouncedToOwnerSide: null,
      success: false,
      logMessages: ['⚠️ No se encontró el Aliado seleccionado para Las Tres Hermanas.'],
    };
  }

  let nextActor: PlayerState = {
    ...actor,
    oroCards: remaining,
    oroPagado: [...actor.oroPagado, ...paid],
    reservaOro: remaining.length,
  };
  let nextRival: PlayerState = { ...rival };

  const ally = picked.ally;
  if (picked.side === 'actor') {
    if (picked.zone === 'def') {
      nextActor = {
        ...nextActor,
        lineaDefensa: nextActor.lineaDefensa.filter((a) => a.instanceId !== ally.instanceId),
      };
    } else {
      nextActor = {
        ...nextActor,
        lineaAtaque: (nextActor.lineaAtaque || []).filter((a) => a.instanceId !== ally.instanceId),
      };
    }
  } else {
    if (picked.zone === 'def') {
      nextRival = {
        ...nextRival,
        lineaDefensa: nextRival.lineaDefensa.filter((a) => a.instanceId !== ally.instanceId),
      };
    } else {
      nextRival = {
        ...nextRival,
        lineaAtaque: (nextRival.lineaAtaque || []).filter((a) => a.instanceId !== ally.instanceId),
      };
    }
  }

  const actorRole = options?.actorRole || (actor.id === 'cpu' ? 'cpu' : 'player');
  const rivalRole = options?.rivalRole || (rival.id === 'cpu' ? 'cpu' : 'player');

  const resolveOwnerSide = (cardObj: CardData, forcedOwner?: string): 'actor' | 'rival' => {
    if (forcedOwner) {
      if (forcedOwner === actorRole) return 'actor';
      if (forcedOwner === rivalRole) return 'rival';
    }
    if (cardObj.ownerId) {
      if (cardObj.ownerId === actorRole) return 'actor';
      if (cardObj.ownerId === rivalRole) return 'rival';
    }
    return picked.side;
  };

  const handOwnerSide = resolveOwnerSide(
    ally.card,
    ally.forcedAttackOriginalOwner || ally.forcedBlockOriginalOwner
  );
  if (handOwnerSide === 'actor') {
    nextActor = { ...nextActor, mano: [...nextActor.mano, ally.card] };
  } else {
    nextRival = { ...nextRival, mano: [...nextRival.mano, ally.card] };
  }

  // Attached weapons leave play to their owners' cementerio
  (ally.attachedWeapons || []).forEach((wpn) => {
    const wpnSide = resolveOwnerSide(wpn);
    if (wpnSide === 'actor') {
      nextActor = { ...nextActor, cementerio: [...nextActor.cementerio, wpn] };
    } else {
      nextRival = { ...nextRival, cementerio: [...nextRival.cementerio, wpn] };
    }
  });

  const logMessages: string[] = [
    `🧚‍♀️ Las Tres Hermanas: Pagas 2 de Oro y "${ally.card.name}" regresa a la mano de su dueño.`,
  ];

  // Leaving play triggers (Ellyllon, etc. with cause: 'bounce' so destroy-only triggers like Baldwin do not fire)
  const leavingRes = checkLeavingPlayAllies(
    [ally],
    picked.side === 'actor' ? 'player' : 'cpu',
    nextActor,
    nextRival,
    { cause: 'bounce' }
  );
  nextActor = leavingRes.updatedPlayer;
  nextRival = leavingRes.updatedCpu;
  if (leavingRes.logMessages.length > 0) {
    logMessages.push(...leavingRes.logMessages);
  }

  nextActor = recalculateContinuousAuras(nextActor, nextRival);
  nextRival = recalculateContinuousAuras(nextRival, nextActor);

  return {
    updatedActor: nextActor,
    updatedRival: nextRival,
    bouncedAlly: ally,
    bouncedFromSide: picked.side,
    bouncedToOwnerSide: handOwnerSide,
    success: true,
    logMessages,
    pendingDiscard: leavingRes.pendingDiscard,
    pendingChoice: leavingRes.pendingChoice,
  };
}

export function resolveSirGaweinBanish(
  allyInstanceId: string,
  player: PlayerState,
  rival: PlayerState
): {
  updatedPlayer: PlayerState;
  updatedRival: PlayerState;
  banishedAlly: AllyInPlay | null;
  logMessages: string[];
} {
  const allAllies = [...player.lineaDefensa, ...(player.lineaAtaque || [])];
  const gawein = allAllies.find((a) => a.instanceId === allyInstanceId && isSirGaweinCard(a.card));
  if (!gawein) {
    return {
      updatedPlayer: player,
      updatedRival: rival,
      banishedAlly: null,
      logMessages: [],
    };
  }

  let updatedPlayer: PlayerState = {
    ...player,
    lineaDefensa: player.lineaDefensa.filter((a) => a.instanceId !== gawein.instanceId),
    lineaAtaque: (player.lineaAtaque || []).filter((a) => a.instanceId !== gawein.instanceId),
    destierro: [...player.destierro, gawein.card],
    cementerio: [...player.cementerio, ...(gawein.attachedWeapons || [])],
    talismansBlockedThisTurn: true,
  };
  let updatedRival: PlayerState = {
    ...rival,
    talismansBlockedThisTurn: true,
  };

  const logMessages: string[] = [
    `⚔️ Sir Gawein: "${gawein.card.name}" es desterrado en Guerra de Talismanes. ¡No se podrán jugar más Talismanes durante el resto del turno!`,
  ];

  const isOwnerPlayerId = player.id === 'player';
  const leavingRes = checkLeavingPlayAllies(
    [gawein],
    player.id,
    isOwnerPlayerId ? updatedPlayer : updatedRival,
    isOwnerPlayerId ? updatedRival : updatedPlayer,
    { cause: 'banish' }
  );
  updatedPlayer = isOwnerPlayerId ? leavingRes.updatedPlayer : leavingRes.updatedCpu;
  updatedRival = isOwnerPlayerId ? leavingRes.updatedCpu : leavingRes.updatedPlayer;
  if (leavingRes.logMessages.length > 0) {
    logMessages.push(...leavingRes.logMessages);
  }

  updatedPlayer = recalculateContinuousAuras({ ...updatedPlayer, talismansBlockedThisTurn: true }, updatedRival);
  updatedRival = recalculateContinuousAuras({ ...updatedRival, talismansBlockedThisTurn: true }, updatedPlayer);

  return {
    updatedPlayer,
    updatedRival,
    banishedAlly: gawein,
    logMessages,
  };
}

export function getCorneliusEligibleTargets(
  cornelius: AllyInPlay,
  rival: PlayerState
): Array<{ ally: AllyInPlay; zone: 'defensa' | 'ataque' }> {
  const maxStr = cornelius.currentStrength;
  return [
    ...rival.lineaDefensa.map((ally) => ({ ally, zone: 'defensa' as const })),
    ...(rival.lineaAtaque || []).map((ally) => ({ ally, zone: 'ataque' as const })),
  ].filter(({ ally }) => ally.currentStrength <= maxStr);
}

export function resolveCorneliusBanishAndDestroy(
  corneliusInstanceId: string,
  targetInstanceId: string | null,
  player: PlayerState,
  rival: PlayerState,
  options?: { suppressBaldwinOnTarget?: boolean; treatCpuAsHuman?: boolean; talismansBlocked?: boolean }
): {
  updatedPlayer: PlayerState;
  updatedRival: PlayerState;
  banishedAlly: AllyInPlay | null;
  destroyedTarget: AllyInPlay | null;
  saveCandidate?: DestroyedCardSaveCandidate;
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
  destroyedWasWyvern?: boolean;
  logMessages: string[];
} {
  const allAllies = [...player.lineaDefensa, ...(player.lineaAtaque || [])];
  const cornelius = allAllies.find((a) => a.instanceId === corneliusInstanceId && isCorneliusCard(a.card));
  if (!cornelius) {
    return {
      updatedPlayer: player,
      updatedRival: rival,
      banishedAlly: null,
      destroyedTarget: null,
      logMessages: [],
    };
  }

  const eligible = getCorneliusEligibleTargets(cornelius, rival);
  const chosenTarget = targetInstanceId
    ? eligible.find((t) => t.ally.instanceId === targetInstanceId)?.ally || null
    : null;

  let updatedPlayer: PlayerState = {
    ...player,
    lineaDefensa: player.lineaDefensa.filter((a) => a.instanceId !== cornelius.instanceId),
    lineaAtaque: (player.lineaAtaque || []).filter((a) => a.instanceId !== cornelius.instanceId),
    destierro: [...player.destierro, cornelius.card],
    cementerio: [...player.cementerio, ...(cornelius.attachedWeapons || [])],
  };
  let updatedRival: PlayerState = { ...rival };

  const logMessages: string[] = [];
  let saveCandidate: DestroyedCardSaveCandidate | undefined;
  let pendingTopCastilloReorder: TopCastilloReorderRequest | undefined;

  const isOwnerPlayerId = player.id === 'player';
  const leavingCornelius = checkLeavingPlayAllies(
    [cornelius],
    player.id,
    isOwnerPlayerId ? updatedPlayer : updatedRival,
    isOwnerPlayerId ? updatedRival : updatedPlayer,
    { cause: 'banish' }
  );
  updatedPlayer = isOwnerPlayerId ? leavingCornelius.updatedPlayer : leavingCornelius.updatedCpu;
  updatedRival = isOwnerPlayerId ? leavingCornelius.updatedCpu : leavingCornelius.updatedPlayer;
  if (leavingCornelius.logMessages.length > 0) {
    logMessages.push(...leavingCornelius.logMessages);
  }

  if (chosenTarget) {
    const targetOwner: 'player' | 'cpu' = rival.id === 'cpu' ? 'cpu' : 'player';
    const banishOnDestroy = shouldBanishAllyOnDestroy(chosenTarget);
    const targetCanSave =
      !banishOnDestroy &&
      Boolean(canPlaySantoGrialResponse(updatedRival, updatedPlayer, options?.talismansBlocked));
    const suppressBaldwin = Boolean(options?.suppressBaldwinOnTarget) || targetCanSave;

    updatedRival = {
      ...updatedRival,
      lineaDefensa: updatedRival.lineaDefensa.filter((a) => a.instanceId !== chosenTarget.instanceId),
      lineaAtaque: (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== chosenTarget.instanceId),
    };
    const routed = routeDestroyedAllyToZone(updatedRival, chosenTarget);
    updatedRival = routed.nextState;
    const wyvernMsg = shouldBanishDestroyerOfAlly(chosenTarget)
      ? ' Por habilidad de Wyvern, Cornelius ya ha sido enviado a la Zona de Destierro.'
      : '';
    logMessages.push(
      `🛡️ Cornelius de York: Desterrado en Guerra de Talismanes para destruir a "${chosenTarget.card.name}" (${chosenTarget.currentStrength} F ≤ ${cornelius.currentStrength} F).${
        banishOnDestroy ? ' Por su habilidad, es enviado a la Zona de Destierro.' : ''
      }${wyvernMsg}`
    );

    const isRivalPlayerId = rival.id === 'player';
    const leavingTarget = checkLeavingPlayAllies(
      [chosenTarget],
      rival.id,
      isRivalPlayerId ? updatedRival : updatedPlayer,
      isRivalPlayerId ? updatedPlayer : updatedRival,
      { cause: banishOnDestroy ? 'banish' : 'destroy', suppressBaldwin, treatCpuAsHuman: options?.treatCpuAsHuman }
    );
    updatedRival = isRivalPlayerId ? leavingTarget.updatedPlayer : leavingTarget.updatedCpu;
    updatedPlayer = isRivalPlayerId ? leavingTarget.updatedCpu : leavingTarget.updatedPlayer;
    if (leavingTarget.logMessages.length > 0) {
      logMessages.push(...leavingTarget.logMessages);
    }
    if (leavingTarget.pendingTopCastilloReorder) {
      pendingTopCastilloReorder = leavingTarget.pendingTopCastilloReorder;
    }
    if (!banishOnDestroy) {
      saveCandidate = {
        card: chosenTarget.card,
        owner: targetOwner,
        kind: 'ally',
        ally: chosenTarget,
        deferredBaldwinTrigger: targetCanSave && isSirBaldwinCard(chosenTarget.card),
      };
    }
  } else {
    logMessages.push(
      `🛡️ Cornelius de York: "${cornelius.card.name}" (${cornelius.currentStrength} F) es desterrado en Guerra de Talismanes (sin Aliados enemigos de fuerza ≤ ${cornelius.currentStrength}).`
    );
  }

  updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
  updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);

  return {
    updatedPlayer,
    updatedRival,
    banishedAlly: cornelius,
    destroyedTarget: chosenTarget,
    saveCandidate,
    pendingTopCastilloReorder,
    logMessages,
  };
}

/**
 * Armadura del Sol (#72):
 * "Por cada Talismán jugado en guerra de Talismanes, el portador de La Armadura del Sol gana + 1 a la fuerza hasta el final del turno."
 * Applies +1 temporary turnStrengthBonus per Armadura del Sol equipped on any Ally in play on either side.
 */
export function applyArmaduraDelSolOnTalismanWarPlay(
  sideA: PlayerState,
  sideB: PlayerState
): {
  updatedSideA: PlayerState;
  updatedSideB: PlayerState;
  logMessages: string[];
} {
  const logMessages: string[] = [];

  const buffAllies = (allies: AllyInPlay[], ownerLabel: string): AllyInPlay[] =>
    allies.map((ally) => {
      const armaduraCount = (ally.attachedWeapons || []).filter(isArmaduraDelSolCard).length;
      if (armaduraCount <= 0) return ally;
      const newBonus = (ally.turnStrengthBonus || 0) + armaduraCount;
      const newStr = ally.currentStrength + armaduraCount;
      logMessages.push(
        `☀️ Armadura del Sol (${ownerLabel}): "${ally.card.name}" gana +${armaduraCount} F por Talismán jugado en Guerra de Talismanes (hasta el final del turno).`
      );
      return {
        ...ally,
        turnStrengthBonus: newBonus,
        currentStrength: newStr,
      };
    });

  const labelA = sideA.id === 'player' ? 'Jugador' : 'Rival';
  const labelB = sideB.id === 'player' ? 'Jugador' : 'Rival';

  const nextA: PlayerState = recalculateContinuousAuras(
    {
      ...sideA,
      lineaDefensa: buffAllies(sideA.lineaDefensa, labelA),
      lineaAtaque: buffAllies(sideA.lineaAtaque || [], labelA),
    },
    sideB
  );

  const nextB: PlayerState = recalculateContinuousAuras(
    {
      ...sideB,
      lineaDefensa: buffAllies(sideB.lineaDefensa, labelB),
      lineaAtaque: buffAllies(sideB.lineaAtaque || [], labelB),
    },
    nextA
  );

  return {
    updatedSideA: recalculateContinuousAuras(nextA, nextB),
    updatedSideB: nextB,
    logMessages,
  };
}

export interface JuicioTarget {
  id: string; // e.g. 'ally::def::instId' | 'ally::atk::instId' | 'sup::instId' | 'wpn::allyInstId::wpnIdx'
  kind: 'ally' | 'support' | 'attachedWeapon';
  card: CardData;
  zoneLabel: string;
  score: number; // Lower score = preferred sacrifice for CPU
  description: string;
}

/**
 * Collects all non-Gold cards in play controlled/owned by `state` for El Juicio de Dios (#125).
 * Never includes Oros (`oroCards` / `oroPagado`). Respects allies immune to Talismans.
 */
export function getJuicioDeDiosTargets(
  state: PlayerState,
  ownerRole?: 'host' | 'guest'
): JuicioTarget[] {
  const targets: JuicioTarget[] = [];

  const collectAlly = (ally: AllyInPlay, zone: 'def' | 'atk') => {
    const zoneLabel = zone === 'def' ? 'Línea de Defensa' : 'Línea de Ataque';
    const wpnCount = (ally.attachedWeapons || []).length;
    if (!isAllyImmuneToTalismans(ally, state)) {
      targets.push({
        id: `ally::${zone}::${ally.instanceId}`,
        kind: 'ally',
        card: ally.card,
        zoneLabel,
        score: ally.currentStrength * 10 + ally.card.cost * 3 + wpnCount * 12,
        description: `Aliado (${ally.currentStrength} F · Coste ${ally.card.cost}) en ${zoneLabel}${wpnCount > 0 ? ` con ${wpnCount} Arma(s)` : ''}.`,
      });
    }

    (ally.attachedWeapons || []).forEach((wpn, idx) => {
      if (wpn.ownerId && ownerRole && wpn.ownerId !== ownerRole) return;
      if (wpn.ownerId && !ownerRole && (wpn.ownerId === 'player' || wpn.ownerId === 'cpu') && wpn.ownerId !== state.id) {
        return;
      }
      targets.push({
        id: `wpn::${zone}::${ally.instanceId}::${idx}`,
        kind: 'attachedWeapon',
        card: wpn,
        zoneLabel: `Equipada en ${ally.card.name}`,
        score: wpn.cost * 3 + (wpn.strength || 1) * 4,
        description: `Arma equipada en "${ally.card.name}" (${zoneLabel}).`,
      });
    });
  };

  state.lineaDefensa.forEach((a) => collectAlly(a, 'def'));
  (state.lineaAtaque || []).forEach((a) => collectAlly(a, 'atk'));

  state.lineaApoyo.forEach((sup) => {
    targets.push({
      id: `sup::${sup.instanceId}`,
      kind: 'support',
      card: sup.card,
      zoneLabel: 'Línea de Apoyo',
      score: sup.card.cost * 4 + (sup.card.type === 'Tótem' ? 8 : 5),
      description: `${sup.card.type} (Coste ${sup.card.cost}) en Línea de Apoyo.`,
    });
  });

  return targets;
}

/**
 * Destroys one chosen non-Gold target belonging to `ownerState` for El Juicio de Dios (#125).
 */
export function destroyJuicioDeDiosTarget(
  targetId: string,
  ownerState: PlayerState,
  rivalState: PlayerState,
  ownerRole?: 'host' | 'guest',
  options?: { suppressBaldwin?: boolean; talismansBlocked?: boolean }
): {
  updatedOwner: PlayerState;
  updatedRival: PlayerState;
  destroyedCard: CardData | null;
  destroyedWasWyvern: boolean;
  saveCandidate?: DestroyedCardSaveCandidate;
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
  logMessages: string[];
} {
  let nextOwner: PlayerState = { ...ownerState };
  let nextRival: PlayerState = { ...rivalState };
  const logMessages: string[] = [];
  let destroyedCard: CardData | null = null;
  let saveCandidate: DestroyedCardSaveCandidate | undefined;
  let pendingTopCastilloReorder: TopCastilloReorderRequest | undefined;
  let destroyedWasWyvern = false;

  const ownerIsCpu = nextOwner.id === 'cpu';
  const canOwnerSave = Boolean(
    canPlaySantoGrialResponse(nextOwner, nextRival, options?.talismansBlocked)
  );

  const routeCardToOwnerCemetery = (c: CardData) => {
    if (c.ownerId && ownerRole) {
      if (c.ownerId !== ownerRole) {
        nextRival = { ...nextRival, cementerio: [...nextRival.cementerio, c] };
        return;
      }
    } else if (c.ownerId && (c.ownerId === 'player' || c.ownerId === 'cpu') && c.ownerId !== nextOwner.id) {
      nextRival = { ...nextRival, cementerio: [...nextRival.cementerio, c] };
      return;
    }
    nextOwner = { ...nextOwner, cementerio: [...nextOwner.cementerio, c] };
  };

  if (targetId.startsWith('ally::')) {
    const [, zone, instId] = targetId.split('::');
    const sourceList = zone === 'atk' ? nextOwner.lineaAtaque || [] : nextOwner.lineaDefensa;
    const victim = sourceList.find((a) => a.instanceId === instId);
    if (victim) {
      destroyedCard = victim.card;
      if (shouldBanishDestroyerOfAlly(victim)) {
        destroyedWasWyvern = true;
      }
      if (zone === 'atk') {
        nextOwner = {
          ...nextOwner,
          lineaAtaque: (nextOwner.lineaAtaque || []).filter((a) => a.instanceId !== instId),
        };
      } else {
        nextOwner = {
          ...nextOwner,
          lineaDefensa: nextOwner.lineaDefensa.filter((a) => a.instanceId !== instId),
        };
      }
      const banishOnDestroy = shouldBanishAllyOnDestroy(victim);
      const routeBanishedCardToOwnerDestierro = (c: CardData) => {
        if (c.ownerId && ownerRole) {
          if (c.ownerId !== ownerRole) {
            nextRival = { ...nextRival, destierro: [...nextRival.destierro, c] };
            return;
          }
        } else if (c.ownerId && (c.ownerId === 'player' || c.ownerId === 'cpu') && c.ownerId !== nextOwner.id) {
          nextRival = { ...nextRival, destierro: [...nextRival.destierro, c] };
          return;
        }
        nextOwner = { ...nextOwner, destierro: [...nextOwner.destierro, c] };
      };
      if (banishOnDestroy) {
        routeBanishedCardToOwnerDestierro(victim.card);
        logMessages.push(`🌀 "${victim.card.name}" es destruida y enviada a la Zona de Destierro.`);
      } else {
        routeCardToOwnerCemetery(victim.card);
      }
      (victim.attachedWeapons || []).forEach(routeCardToOwnerCemetery);

      const suppressBaldwin = Boolean(options?.suppressBaldwin) || canOwnerSave;
      const ownerIsPlayerId = nextOwner.id === 'player';
      const leavingRes = checkLeavingPlayAllies(
        [victim],
        nextOwner.id,
        ownerIsPlayerId ? nextOwner : nextRival,
        ownerIsPlayerId ? nextRival : nextOwner,
        { cause: banishOnDestroy ? 'banish' : 'destroy', suppressBaldwin, treatCpuAsHuman: Boolean(ownerRole) }
      );
      nextOwner = ownerIsPlayerId ? leavingRes.updatedPlayer : leavingRes.updatedCpu;
      nextRival = ownerIsPlayerId ? leavingRes.updatedCpu : leavingRes.updatedPlayer;
      if (leavingRes.logMessages.length > 0) {
        logMessages.push(...leavingRes.logMessages);
      }
      if (leavingRes.pendingTopCastilloReorder) {
        pendingTopCastilloReorder = leavingRes.pendingTopCastilloReorder;
      }
      if (!banishOnDestroy) {
        saveCandidate = {
          card: victim.card,
          owner: ownerIsCpu ? 'cpu' : 'player',
          kind: 'ally',
          ally: victim,
          deferredBaldwinTrigger: canOwnerSave && isSirBaldwinCard(victim.card),
        };
      }
    }
  } else if (targetId.startsWith('sup::')) {
    const instId = targetId.slice('sup::'.length);
    const sup = nextOwner.lineaApoyo.find((s) => s.instanceId === instId);
    if (sup) {
      destroyedCard = sup.card;
      nextOwner = {
        ...nextOwner,
        lineaApoyo: nextOwner.lineaApoyo.filter((s) => s.instanceId !== instId),
      };
      routeCardToOwnerCemetery(sup.card);
      saveCandidate = {
        card: sup.card,
        owner: ownerIsCpu ? 'cpu' : 'player',
        kind: 'support',
      };
    }
  } else if (targetId.startsWith('wpn::')) {
    const [, zone, allyInstId, idxStr] = targetId.split('::');
    const wpnIdx = Number(idxStr);
    const updateAllies = (list: AllyInPlay[]): AllyInPlay[] =>
      list.map((a) => {
        if (a.instanceId !== allyInstId) return a;
        const weapons = a.attachedWeapons || [];
        if (wpnIdx < 0 || wpnIdx >= weapons.length) return a;
        destroyedCard = weapons[wpnIdx];
        routeCardToOwnerCemetery(destroyedCard);
        saveCandidate = {
          card: destroyedCard,
          owner: ownerIsCpu ? 'cpu' : 'player',
          kind: 'attachedWeapon',
        };
        return {
          ...a,
          attachedWeapons: weapons.filter((_, i) => i !== wpnIdx),
        };
      });
    if (zone === 'atk') {
      nextOwner = { ...nextOwner, lineaAtaque: updateAllies(nextOwner.lineaAtaque || []) };
    } else {
      nextOwner = { ...nextOwner, lineaDefensa: updateAllies(nextOwner.lineaDefensa) };
    }
  }

  nextOwner = recalculateContinuousAuras(nextOwner, nextRival);
  nextRival = recalculateContinuousAuras(nextRival, nextOwner);

  return {
    updatedOwner: nextOwner,
    updatedRival: nextRival,
    destroyedCard,
    destroyedWasWyvern,
    saveCandidate,
    pendingTopCastilloReorder,
    logMessages,
  };
}

/**
 * Automatically selects and destroys up to `count` lowest-value non-Gold cards controlled by CPU
 * for El Juicio de Dios (#125).
 */
export function autoDestroyJuicioDeDiosForCpu(
  cpuState: PlayerState,
  playerState: PlayerState,
  count: number = 2
): {
  updatedCpu: PlayerState;
  updatedPlayer: PlayerState;
  destroyedCards: CardData[];
  destroyedWyvern: boolean;
  saveCandidates: DestroyedCardSaveCandidate[];
  logMessages: string[];
} {
  let curCpu = cpuState;
  let curPlayer = playerState;
  const destroyedCards: CardData[] = [];
  const saveCandidates: DestroyedCardSaveCandidate[] = [];
  const logMessages: string[] = [];
  let destroyedWyvern = false;

  for (let i = 0; i < count; i++) {
    const targets = getJuicioDeDiosTargets(curCpu);
    if (targets.length === 0) break;
    targets.sort((a, b) => a.score - b.score);
    const chosen = targets[0];
    const res = destroyJuicioDeDiosTarget(chosen.id, curCpu, curPlayer);
    curCpu = res.updatedOwner;
    curPlayer = res.updatedRival;
    if (res.destroyedWasWyvern) {
      destroyedWyvern = true;
    }
    if (res.destroyedCard) {
      destroyedCards.push(res.destroyedCard);
    }
    if (res.saveCandidate) {
      saveCandidates.push(res.saveCandidate);
    }
    if (res.logMessages.length > 0) {
      logMessages.push(...res.logMessages);
    }
  }

  return {
    updatedCpu: curCpu,
    updatedPlayer: curPlayer,
    destroyedCards,
    destroyedWyvern,
    saveCandidates,
    logMessages,
  };
}

/**
 * Checks if a card name is protected by "El Poeta" in play on either side.
 * "El poeta al entrar en juego se debe elegir una carta, mientras el poeta este en juego dicha carta no puede ser afectada por efectos que la barajen."
 */
export function isProtectedByElPoeta(cardName: string, player?: PlayerState, rival?: PlayerState): boolean {
  if (!cardName) return false;
  const norm = (s: string) =>
    (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const targetNorm = norm(cardName);

  const checkAllies = (allies?: AllyInPlay[]): boolean => {
    if (!allies) return false;
    return allies.some((a) => {
      if (a.abilityNegatedThisTurn) return false;
      const isPoeta = norm(a.card.name).includes('el poeta') || norm(a.card.name) === 'poeta';
      if (!isPoeta || !a.poetaChosenCard) return false;
      return norm(a.poetaChosenCard) === targetNorm;
    });
  };

  if (player && (checkAllies(player.lineaDefensa) || checkAllies(player.lineaAtaque))) {
    return true;
  }
  if (rival && (checkAllies(rival.lineaDefensa) || checkAllies(rival.lineaAtaque))) {
    return true;
  }
  return false;
}


export type TutorFilterType =
  | 'Tótem'
  | 'Talismán'
  | 'Arma'
  | 'Caballero'
  | 'Faerie'
  | 'Dragón'
  | 'Oro_Normal'
  | 'Aliado'
  | 'any';

export interface TutorRequest {
  sourceZone: 'castillo' | 'cementerio' | 'both';
  filterType?: TutorFilterType;
  filterName?: string;
  filterStrength?: number;
  destination: 'mano' | 'reserva' | 'castillo_shuffle' | 'lineaDefensa' | 'juego_arma' | 'castillo_shuffle_pay_cost' | 'destierro' | 'poeta_choose';
  maxCount: number;
  reason: string;
  cardName: string;
  drawExtraAfter?: number;
  targetOwner?: 'player' | 'cpu';
  payGoldCost?: number;
}

export interface DiscardRequest {
  targetZone: 'mano';
  targetOwner: 'player' | 'rival';
  count: number;
  reason: string;
  cardName: string;
  invokingCard?: CardData;
  afterDiscardEffect?: 'draw' | 'buff' | 'damage';
  afterDiscardAmount?: number;
}

export interface ChoiceOption {
  id: string;
  label: string;
  description: string;
  icon?: string;
}

export interface ChoiceRequest {
  title: string;
  cardName: string;
  description: string;
  options: ChoiceOption[];
  invokingCard: CardData;
}

export interface AbilityExecutionResult {
  updatedPlayer: PlayerState;
  updatedRival: PlayerState;
  logMessage: string;
  sound?: 'summon' | 'damage' | 'shield' | 'victory' | 'flick';
  abilityName: string;
  activatedSuccessfully: boolean;
  pendingTutor?: TutorRequest;
  pendingChoice?: ChoiceRequest;
  pendingDiscard?: DiscardRequest;
  destroyedCardsForSave?: DestroyedCardSaveCandidate[];
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
  banishSourceCardForWyvern?: boolean;
  modularPlan?: ModularCardPlan;
}

/**
 * Modular Ability Execution Pipeline Types
 * Handles sequential multi-step card effects (costs, choices, searches, follow-ups)
 */
export type ModularStepAction =
  | 'pay_gold'
  | 'discard_cards'
  | 'destroy_self'
  | 'banish_self'
  | 'sacrifice_ally'
  | 'draw_cards'
  | 'generate_gold'
  | 'buff_strength'
  | 'destroy_opp_ally'
  | 'destroy_opp_totem'
  | 'banish_opp_ally'
  | 'banish_opp_graveyard'
  | 'shuffle_to_castle'
  | 'mill_castle'
  | 'tutor_search'
  | 'choice_branch'
  | 'nullify_ability'
  | 'prevent_combat_damage';

export interface ModularAbilityStep {
  stepNumber: number;
  totalSteps: number;
  action: ModularStepAction;
  description: string;
  isMandatoryCost?: boolean;
  params?: {
    count?: number;
    amount?: number;
    filterType?: string;
    filterRace?: string;
    filterName?: string;
    sourceZone?: 'castillo' | 'cementerio' | 'mano' | 'mesa';
    destination?: 'mano' | 'castillo_shuffle' | 'cementerio' | 'destierro';
    targetOwner?: 'player' | 'cpu' | 'both';
    options?: ChoiceOption[];
    reason?: string;
  };
}

export interface ModularCardPlan {
  cardName: string;
  triggerTiming: 'entry' | 'vigilia' | 'combat' | 'response' | 'continuous';
  darRule: string;
  steps: ModularAbilityStep[];
}

/**
 * Returns the modular multi-step execution plan for cards with complex
 * or sequential triggers under DAR regulations.
 */
export function getModularAbilityPlan(card: CardData): ModularCardPlan | null {
  if (!card || !card.ability) return null;
  const cardNameUpper = card.name.toUpperCase().trim();
  const abilityText = card.ability.toLowerCase();

  // Sir Owen: Roba 3 cartas y luego descarta 2
  if (cardNameUpper.includes('SIR OWEN') || abilityText.includes('roba 3 cartas y descarta 2')) {
    return {
      cardName: card.name,
      triggerTiming: 'entry',
      darRule: 'D.A.R. 5.2.1 / 6.1 Secuencia de Ingreso',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'draw_cards',
          description: 'Paso 1: Robar 3 cartas del Mazo Castillo a la mano.',
          params: { count: 3 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'discard_cards',
          description: 'Paso 2: Descartar 2 cartas de la mano al Cementerio.',
          isMandatoryCost: false,
          params: { count: 2, sourceZone: 'mano', destination: 'cementerio' },
        },
      ],
    };
  }

  // Brag: Baraja 1 carta de tu mano en tu Mazo Castillo y roba 2 cartas
  if (cardNameUpper.includes('BRAG') || (abilityText.includes('baraja 1 carta de tu mano') && abilityText.includes('roba 2'))) {
    return {
      cardName: card.name,
      triggerTiming: 'entry',
      darRule: 'D.A.R. 5.2.1 Secuencia de Ingreso',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'shuffle_to_castle',
          description: 'Paso 1: Barajar 1 carta de tu mano en tu Mazo Castillo.',
          isMandatoryCost: true,
          params: { count: 1 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'draw_cards',
          description: 'Paso 2: Robar 2 cartas de tu Mazo Castillo.',
          params: { count: 2 },
        },
      ],
    };
  }

  // Tótem de Cristal: Paga 3 oro para barajar un Talismán de cementerio a castillo
  if (cardNameUpper.includes('TOTEM DE CRISTAL') || (card.type === 'Tótem' && cardNameUpper.includes('CRISTAL'))) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada de Tótem',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'pay_gold',
          description: 'Paso 1: Pagar 3 de Oro de la Reserva.',
          isMandatoryCost: true,
          params: { amount: 3 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'tutor_search',
          description: 'Paso 2: Seleccionar 1 Talismán del Cementerio para barajarlo en el Mazo Castillo.',
          params: { sourceZone: 'cementerio', filterType: 'Talismán', destination: 'castillo_shuffle', count: 1 },
        },
      ],
    };
  }

  // Argusthat: Paga 2 oro para barajar un Aliado de cementerio a castillo
  if (cardNameUpper.includes('ARGUSTHAT')) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'pay_gold',
          description: 'Paso 1: Pagar 2 de Oro de la Reserva.',
          isMandatoryCost: true,
          params: { amount: 2 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'tutor_search',
          description: 'Paso 2: Seleccionar 1 Aliado del Cementerio para barajarlo en el Mazo Castillo.',
          params: { sourceZone: 'cementerio', filterType: 'Aliado', destination: 'castillo_shuffle', count: 1 },
        },
      ],
    };
  }

  // Darg el Semi Dragón: Paga 1 oro para ganar +1 Fuerza
  if (
    cardNameUpper.includes('DARG') ||
    (cardNameUpper.includes('DRAG') && cardNameUpper.includes('SEMI')) ||
    abilityText.includes('semi drag') ||
    abilityText.includes('el semi dragón, gane + 1')
  ) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada de Aliado',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'pay_gold',
          description: 'Paso 1: Pagar 1 de Oro de la Reserva.',
          isMandatoryCost: true,
          params: { amount: 1 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'buff_strength',
          description: 'Paso 2: Darg gana +1 a la Fuerza hasta el final del turno.',
          params: { amount: 1 },
        },
      ],
    };
  }

  // Dragón de Plata: 3 opciones de pago en Fase de Vigilia
  if (
    cardNameUpper.includes('DRAGON DE PLATA') ||
    cardNameUpper.includes('DRAGÓN DE PLATA') ||
    cardNameUpper.includes('DRAGON DE LA PLATA') ||
    cardNameUpper.includes('DRAGÓN DE LA PLATA')
  ) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada de Aliado con Coste Variable',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'choice_branch',
          description: 'Paso 1: Elige entre pagar 1 Oro (robar 1), pagar 2 Oros (rival bota 1) o pagar 3 Oros (rival bota 2).',
          isMandatoryCost: true,
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'pay_gold',
          description: 'Paso 2: Paga el coste en Oro seleccionado y ejecuta el efecto correspondiente.',
        },
      ],
    };
  }

  // Excalibur: Descarta 1 para que Arturo gane bono de fuerza igual al coste
  if (cardNameUpper.includes('EXCALIBUR')) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 4.2.2 Habilidad de Arma Legendaria',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'discard_cards',
          description: 'Paso 1: Descartar 1 carta de la mano.',
          isMandatoryCost: true,
          params: { count: 1 },
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'buff_strength',
          description: 'Paso 2: Rey Arturo gana Fuerza igual al coste en oro de la carta descartada.',
        },
      ],
    };
  }

  // Codex Artúricus: En daño, destierra Codex para reducir todo el daño a 0
  if (cardNameUpper.includes('CODEX')) {
    return {
      cardName: card.name,
      triggerTiming: 'combat',
      darRule: 'D.A.R. 5.3.4 Asignación de Daño de Combate',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'banish_self',
          description: 'Paso 1: Desterrar Codex Artúricus de la Reserva de Oro.',
          isMandatoryCost: true,
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'prevent_combat_damage',
          description: 'Paso 2: Reducir todo el daño de combate a 0.',
        },
      ],
    };
  }

  // Sir Gaerín: Destruir para anular habilidad de Caballero
  if (cardNameUpper.includes('SIR GAERIN') || abilityText.includes('destruir a sir gaerin')) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'destroy_self',
          description: 'Paso 1: Destruir a Sir Gaerín el Blanco.',
          isMandatoryCost: true,
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'nullify_ability',
          description: 'Paso 2: Anular la habilidad de un Caballero rival hasta el final del turno.',
        },
      ],
    };
  }

  // Atha-Uk: Destruir para desterrar 1 carta del cementerio oponente
  if (cardNameUpper.includes('ATHA-UK') || abilityText.includes('destruir a atha-uk')) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'destroy_self',
          description: 'Paso 1: Destruir a Atha-Uk.',
          isMandatoryCost: true,
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'banish_opp_graveyard',
          description: 'Paso 2: Desterrar 1 carta del Cementerio oponente.',
          params: { count: 1 },
        },
      ],
    };
  }

  // Comisario: Desterrar para que oponente no robe
  if (cardNameUpper.includes('COMISARIO') || abilityText.includes('destierra a comisario')) {
    return {
      cardName: card.name,
      triggerTiming: 'vigilia',
      darRule: 'D.A.R. 5.2 Habilidad Activada',
      steps: [
        {
          stepNumber: 1,
          totalSteps: 2,
          action: 'banish_self',
          description: 'Paso 1: Desterrar a Comisario.',
          isMandatoryCost: true,
        },
        {
          stepNumber: 2,
          totalSteps: 2,
          action: 'nullify_ability',
          description: 'Paso 2: El oponente no podrá robar cartas en su próximo turno.',
        },
      ],
    };
  }

  return null;
}

/**
 * Checks whether an entry ability can be legally executed when a card enters play.
 * If requirements or costs (discard, gold, ally sacrifice, opponent targets, cemetery cards,
 * castle cards) cannot be met, simply returns { canExecute: false } so the ability
 * is skipped gracefully without interrupting play.
 */
export function canExecuteEntryAbility(
  card: CardData,
  player: PlayerState,
  rival: PlayerState
): { canExecute: boolean; reason?: string } {
  if (!card.ability || card.type === 'Oro') {
    return { canExecute: true };
  }

  const analysis = analyzeCardAbility(card);
  const text = card.ability.toLowerCase();
  const cardNameUpper = card.name.toUpperCase().trim();

  // Deferred / Attack / End-of-turn / In-Play Activated abilities should NEVER execute on entry:
  if (cardNameUpper.includes('ETTIN')) {
    return { canExecute: false, reason: 'Habilidad se activa en respuesta a ser declarado atacante' };
  }
  if (cardNameUpper.includes('BRUJA ANIS') || cardNameUpper.includes('BRUJA ANÍS')) {
    return { canExecute: false, reason: 'Habilidad se activa al finalizar tu turno' };
  }
  if (cardNameUpper.includes('EACH USIGE') || cardNameUpper.includes('EACH UISGE')) {
    return { canExecute: false, reason: 'Habilidad de Aliado se activa en tu Fase de Vigilia' };
  }
  if (cardNameUpper.includes('ULTIMA CANCION') || cardNameUpper.includes('ÚLTIMA CANCIÓN')) {
    return { canExecute: false, reason: 'Habilidad de Tótem se activa en tu Fase de Vigilia pulsando "⚡ Activar Habilidad"' };
  }
  if (isTotemDeRunasElficasCard(card)) {
    return { canExecute: false, reason: 'Habilidad de Tótem se activa en respuesta a declarar tu ataque (1 vez por turno)' };
  }
  if (
    isSirGaweinCard(card) ||
    isCorneliusCard(card) ||
    isMagoMerlinCard(card) ||
    isBansheeCard(card) ||
    isBarcoCard(card) ||
    isTransmutacionCard(card) ||
    isElCirculoEternoCard(card)
  ) {
    return { canExecute: true };
  }
  if (isElJuezCard(card)) {
    const eligibleRival = [...rival.lineaDefensa, ...(rival.lineaAtaque || [])].filter(
      (a) => !isAllyImmuneToTalismans(a, rival)
    );
    if (eligibleRival.length === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene Aliados afectables por Talismanes en juego',
      };
    }
    return { canExecute: true };
  }
  if (isFavorDeLaCorteCard(card)) {
    const targets = getFavorDeLaCorteTargets(rival);
    if (targets.length === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene cartas en juego (que no sean Oro) para devolver a su mano',
      };
    }
    return { canExecute: true };
  }
  if (
    isNombradoCaballeroCard(card) ||
    isTotemDeFeCard(card) ||
    isLothCard(card) ||
    isWyvernCard(card) ||
    isPiquerosCard(card) ||
    isTotemDeBossusCard(card) ||
    isTotemCeltaCard(card) ||
    isYermoCard(card) ||
    isTalismanCeltaCard(card) ||
    isSanJorgeYElDragonCard(card) ||
    isCaballeriaLigeraCard(card) ||
    isDragonDeBronceCard(card) ||
    isBasoonCard(card) ||
    isSirBedivereCard(card)
  ) {
    return { canExecute: true };
  }

  // If the card has no entry trigger parts and is not a talisman, entry gatekeeper allows it
  const hasEntryPart =
    analysis.abilityParts?.some(
      (p) => p.isEntryTrigger || p.timingCategory === 'Al Entrar'
    ) || analysis.timingCategory === 'Al Entrar';

  if (!hasEntryPart && card.type !== 'Talismán') {
    return { canExecute: true };
  }

  // 1. Specific card prerequisite checks:
  // Pixie requires Morgana in defense or attack
  if (cardNameUpper.includes('PIXIE')) {
    const hasMorgana =
      player.lineaDefensa.some((a) => a.card.name.toUpperCase().includes('MORGANA')) ||
      player.lineaAtaque.some((a) => a.card.name.toUpperCase().includes('MORGANA'));
    if (!hasMorgana) {
      return { canExecute: false, reason: 'requiere tener a Morgana en juego' };
    }
  }

  // Sir Jason de la Sangre: "si tienes algún Dragón en juego"
  if (cardNameUpper.includes('JASON') || text.includes('si tienes algún dragón en juego')) {
    const hasDragon =
      player.lineaDefensa.some((a) => a.card.race === 'Dragón') ||
      player.lineaAtaque.some((a) => a.card.race === 'Dragón');
    if (!hasDragon) {
      return { canExecute: false, reason: 'requiere controlar al menos un Dragón en juego' };
    }
  }

  // Kelpie: "uno de tus dragones gana +2 a la fuerza..."
  if (cardNameUpper.includes('KELPIE')) {
    const hasDragon =
      player.lineaDefensa.some((a) => a.card.race === 'Dragón') ||
      player.lineaAtaque.some((a) => a.card.race === 'Dragón');
    if (!hasDragon) {
      return { canExecute: false, reason: 'no controlas ningún Dragón en juego para potenciar' };
    }
  }

  // 2. Discard requirement as a mandatory cost:
  if (
    (text.includes('para que') && (text.includes('descarta') || text.includes('descartar'))) ||
    text.includes('al entrar en juego, descarta') ||
    text.includes('al entrar al juego, descarta') ||
    text.includes('debes descartar')
  ) {
    const handCount = player.mano.filter((c) => c.id !== card.id).length;
    let needed = 1;
    if (text.includes('descarta 2') || text.includes('descarta dos')) needed = 2;
    if (text.includes('descarta 3') || text.includes('descarta tres')) needed = 3;
    if (handCount < needed) {
      return {
        canExecute: false,
        reason: `requiere descartar ${needed} carta(s) de tu mano pero sólo tienes ${handCount}`,
      };
    }
  }

  // 3. Hand shuffle requirement (e.g. Brag: "baraja 1 carta de tu mano en tu mazo castillo")
  if (text.includes('baraja 1 carta de tu mano') || text.includes('baraja una carta de tu mano')) {
    const handCount = player.mano.filter((c) => c.id !== card.id).length;
    if (handCount === 0) {
      return {
        canExecute: false,
        reason: 'no tienes cartas en tu mano para barajar en el mazo',
      };
    }
  }

  // 4. Extra Gold cost required upon entry:
  if (analysis.costAnalysis.goldCost > 0) {
    if (player.reservaOro < analysis.costAnalysis.goldCost) {
      return {
        canExecute: false,
        reason: `requiere ${analysis.costAnalysis.goldCost} de Oro en reserva pero tienes ${player.reservaOro}`,
      };
    }
  }

  // 5. Sacrifice / destroy another ally required:
  if (
    analysis.costAnalysis.mustSacrificeAlly ||
    text.includes('destruye otro aliado') ||
    text.includes('sacrifica otro aliado') ||
    text.includes('destierra otro aliado')
  ) {
    const otherAllies = player.lineaDefensa.filter((a) => a.card.id !== card.id).length;
    if (otherAllies === 0) {
      return {
        canExecute: false,
        reason: 'requiere controlar y destruir otro Aliado en tu Línea de Defensa',
      };
    }
  }

  // Incinerar requirement:
  if (cardNameUpper.includes('INCINERAR')) {
    const myAllies = player.lineaDefensa.length + (player.lineaAtaque || []).length;
    if (myAllies < 2) {
      return { canExecute: false, reason: 'requiere tener al menos 2 Aliados en juego para destruir como coste' };
    }
    const rivalNonGolds = rival.lineaDefensa.length + (rival.lineaAtaque || []).length + rival.lineaApoyo.length;
    if (rivalNonGolds === 0) {
      return { canExecute: false, reason: 'el oponente no tiene ninguna carta en juego (que no sea Oro) como objetivo' };
    }
  }

  // Justa requirement:
  if (cardNameUpper.includes('JUSTA')) {
    const myAllies = [...player.lineaDefensa, ...(player.lineaAtaque || [])];
    const rivalAllies = [...rival.lineaDefensa, ...(rival.lineaAtaque || [])];
    const hasMatch = myAllies.some((p) => rivalAllies.some((r) => r.currentStrength === p.currentStrength));
    if (!hasMatch) {
      return { canExecute: false, reason: 'no hay ningún Aliado propio y rival con la misma fuerza para la Justa' };
    }
  }

  // Camino a Valon requirement:
  if (cardNameUpper.includes('CAMINO A VALON')) {
    const myAllies = player.lineaDefensa.length + (player.lineaAtaque || []).length;
    if (myAllies === 0) {
      return { canExecute: false, reason: 'requiere tener al menos 1 Aliado en juego para destruir' };
    }
  }

  // Vegetación Animada requirement:
  if (cardNameUpper.includes('VEGETACION ANIMADA')) {
    if (player.oroCards.length === 0) {
      return { canExecute: false, reason: 'requiere tener al menos 1 Oro en juego para destruir' };
    }
    const rivalAllies = rival.lineaDefensa.length + (rival.lineaAtaque || []).length;
    if (rivalAllies === 0) {
      return { canExecute: false, reason: 'el oponente no tiene ningún Aliado en juego' };
    }
  }

  // 6. Target required: Opponent Ally in play:
  if (
    (text.includes('destruye un aliado oponente') ||
      text.includes('destruye un aliado rival') ||
      text.includes('destruye un aliado del oponente') ||
      text.includes('baraja un aliado oponente') ||
      text.includes('baraja un aliado rival') ||
      text.includes('sube a su mano un aliado oponente') ||
      text.includes('elige un aliado oponente') ||
      text.includes('hace daño a un aliado rival') ||
      text.includes('al entrar en juego destruye un aliado oponente')) &&
    !text.includes('o ')
  ) {
    const rivalAllies = rival.lineaDefensa.length + rival.lineaAtaque.length;
    if (rivalAllies === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene ningún Aliado en juego como objetivo',
      };
    }
  }

  // 7. Target required: Opponent Totem / Support in play:
  if (
    (text.includes('destruye un tótem oponente') ||
      text.includes('destruye un totem rival') ||
      text.includes('destruye un tótem del oponente')) &&
    !text.includes('o ')
  ) {
    const rivalTotems = rival.lineaApoyo.filter((s) => s.card.type === 'Tótem').length;
    if (rivalTotems === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene ningún Tótem en su Línea de Apoyo',
      };
    }
  }

  // 8. Target required: Opponent Gold with ability (e.g. Bane):
  if (cardNameUpper.includes('BANE') || (text.includes('un oro con habilidad') && text.includes('baraje'))) {
    const hasGoldWithAbility = rival.oroCards.some(
      (c) => c.ability && c.ability.trim().length > 5
    );
    if (!hasGoldWithAbility) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene ningún Oro con habilidad en juego',
      };
    }
  }

  // 9. Target required: Opponent Hand discard (e.g. Sir Héctor):
  if (
    (text.includes('oponente descarta') ||
      text.includes('rival descarta') ||
      text.includes('tu oponente se descarta')) &&
    !text.includes('a menos que') &&
    !text.includes('o ')
  ) {
    if (rival.mano.length === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene cartas en su mano para descartar',
      };
    }
  }

  // 10. Dragón Nival: Destroy all allies of strength 2 or less
  if (cardNameUpper.includes('NIVAL')) {
    const smallAllies = [
      ...player.lineaDefensa,
      ...player.lineaAtaque,
      ...rival.lineaDefensa,
      ...rival.lineaAtaque,
    ].filter((a) => a.currentStrength <= 2);
    if (smallAllies.length === 0) {
      return {
        canExecute: false,
        reason: 'no hay ningún Aliado de fuerza 2 o menor en juego para destruir',
      };
    }
  }

  // 11. Target required: Cards in Graveyard (Cementerio) or Defense Line (Ser Incorpóreo):
  if (isFuneralParaUnAmigoCard(card)) {
    if (!player.cementerio.some((c) => c.type === 'Aliado')) {
      return {
        canExecute: false,
        reason: 'no tienes Aliados en tu Cementerio',
      };
    }
  }

  if (isSerIncorporeoCard(card)) {
    if (!player.lineaDefensa.some((a) => !isAllyImmuneToTalismans(a, player))) {
      return {
        canExecute: false,
        reason: 'no tienes Aliados elegibles en tu Línea de Defensa',
      };
    }
  }

  if (
    text.includes('de tu cementerio') &&
    (text.includes('rescata') ||
      text.includes('baraja') ||
      text.includes('recicla') ||
      text.includes('pon en tu mano'))
  ) {
    if (player.cementerio.length === 0) {
      return {
        canExecute: false,
        reason: 'tu Cementerio está vacío para recuperar o barajar cartas',
      };
    }
    if (
      (text.includes('faerie') || cardNameUpper.includes('POOKA')) &&
      !player.cementerio.some((c) => c.race === 'Faerie')
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Faeries en tu Cementerio',
      };
    }
    if (
      text.includes('aliado de tu cementerio') &&
      !player.cementerio.some((c) => c.type === 'Aliado')
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Aliados en tu Cementerio',
      };
    }
    if (
      text.includes('tótem de tu cementerio') &&
      !player.cementerio.some((c) => c.type === 'Tótem')
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Tótems en tu Cementerio',
      };
    }
  }

  // 12. Search / Tutor requirement: Castle (Castillo):
  if (
    (text.includes('en tu mazo castillo') || text.includes('de tu mazo castillo')) &&
    (text.includes('busca') || text.includes('añade a tu mano') || text.includes('ponlo en tu mano'))
  ) {
    if (player.castillo.length === 0) {
      return {
        canExecute: false,
        reason: 'tu Mazo Castillo está vacío para buscar',
      };
    }
    if (
      (text.includes('caballero') || cardNameUpper.includes('GUINIVERE')) &&
      !player.castillo.some((c) => c.race === 'Caballero')
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Caballeros en tu Mazo Castillo',
      };
    }
    if (
      (text.includes('faerie') || cardNameUpper.includes('ESMERALDA')) &&
      !player.castillo.some((c) => c.race === 'Faerie')
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Faeries en tu Mazo Castillo',
      };
    }
    if (
      (cardNameUpper.includes('CONJURADOR') || text.includes('oro normal')) &&
      !player.castillo.some((c) => c.type === 'Oro' && (!c.ability || c.ability.length < 5))
    ) {
      return {
        canExecute: false,
        reason: 'no tienes Oros Normales en tu Mazo Castillo',
      };
    }
    if (
      (text.includes('galahad') || cardNameUpper.includes('SHEE DIA')) &&
      !player.castillo.some((c) => c.name.toUpperCase().includes('GALAHAD'))
    ) {
      return {
        canExecute: false,
        reason: 'Sir Galahad no está en tu Mazo Castillo',
      };
    }
    if (cardNameUpper.includes('ETTIN')) {
      return {
        canExecute: false,
        reason: 'Habilidad se activa en respuesta a ser declarado atacante',
      };
    }
    if (cardNameUpper.includes('BRUJA ANIS') || cardNameUpper.includes('BRUJA ANÍS')) {
      return {
        canExecute: false,
        reason: 'Habilidad se activa al finalizar tu turno',
      };
    }

    if (cardNameUpper.includes('NODRIZA')) {
      const hasAnotherNodriza = player.castillo.some((c) =>
        c.name.toUpperCase().includes('NODRIZA')
      );
      if (!hasAnotherNodriza) {
        return {
          canExecute: false,
          reason: 'no quedan más copias de "Dragón Nodriza" en tu Mazo Castillo',
        };
      }
    }
    if (
      cardNameUpper.includes('LUCAN') &&
      !player.castillo.some((c) => c.name.toUpperCase().includes('LUCAN'))
    ) {
      return {
        canExecute: false,
        reason: `no quedan más copias de "${card.name}" en tu Mazo Castillo`,
      };
    }
  }

  // 13. Target required: Strength debuff on opponent ally (e.g. Fuerza Caótica)
  if (
    (text.includes('aliado oponente gana -') ||
      text.includes('aliados oponentes ganan -') ||
      text.includes('aliado oponente pierde') ||
      text.includes('aliado oponente tenga fuerza cero') ||
      text.includes('aliado oponente tenga fuerza 0')) &&
    !text.includes('o ')
  ) {
    const rivalAlliesCount = rival.lineaDefensa.length + (rival.lineaAtaque || []).length;
    if (rivalAlliesCount === 0) {
      return {
        canExecute: false,
        reason: 'el oponente no tiene ningún Aliado en juego para debilitar',
      };
    }
  }

  // 14. Target required: Strength buff on friendly ally (e.g. Furia del Dragón, Knockers, etc.)
  if (
    card.type === 'Talismán' &&
    (text.includes('un aliado gana +') ||
      text.includes('un dragón gana +') ||
      text.includes('un dragon gana +') ||
      text.includes('uno de tus aliados gana +') ||
      text.includes('porte un arma') ||
      text.includes('porte arma')) &&
    !text.includes('todos')
  ) {
    const isDragonBuff = text.includes('drag');
    const isWeaponBuff = text.includes('porte un arma') || text.includes('porte arma');
    let eligibleFriendly = [...player.lineaDefensa, ...(player.lineaAtaque || [])];

    if (isDragonBuff) {
      eligibleFriendly = eligibleFriendly.filter((a) => a.card.race === 'Dragón');
    } else if (isWeaponBuff) {
      eligibleFriendly = eligibleFriendly.filter((a) => (a.attachedWeapons?.length || 0) > 0);
    }

    if (eligibleFriendly.length === 0) {
      return {
        canExecute: false,
        reason: isDragonBuff
          ? 'no controlas ningún Dragón en juego para potenciar'
          : isWeaponBuff
          ? 'no controlas ningún Aliado que porte un arma para potenciar'
          : 'no controlas ningún Aliado en juego para potenciar',
      };
    }
  }

  // 15. Cost requirement: Gold destruction (e.g. Vegetación Animada)
  if (text.includes('destruye uno de tus oros')) {
    const totalGolds = player.oroCards.length + player.oroPagado.length;
    if (totalGolds === 0) {
      return {
        canExecute: false,
        reason: 'no tienes Oros en juego para destruir como coste',
      };
    }
  }

  return { canExecute: true };
}

/**
 * Creates a temporary gold token that is added to oroCards so that
 * gold generated by abilities (Campesino, Juglares, Totem Alquímico, Herrero, Dragón Cobrizo)
 * can actually be spent in any payment interface.
 * Supports goldRestriction (e.g. 'Dragón', 'Arma', 'Arma o Caballero').
 */
export function createTemporaryGoldToken(name = 'Oro Generado', goldRestriction?: string): CardData {
  return {
    id: `oro-temp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    number: 0,
    totalInSet: 236,
    edition: 'PRIMERA EDICION',
    name: goldRestriction ? `${name} [${goldRestriction}]` : name,
    type: 'Oro',
    race: 'Sin Raza',
    strength: 0,
    cost: 0,
    flavorText: goldRestriction
      ? `Oro temporal que solo puede ser usado para pagar: ${goldRestriction}.`
      : 'Oro efímero invocado por la magia de tus cartas.',
    ability: goldRestriction
      ? `Oro temporal. Restricción de uso: Solo para ${goldRestriction}. Desaparece al final del turno.`
      : 'Oro temporal que desaparece al final del turno.',
    illustrator: 'Mitos y Leyendas',
    rarity: 'Cortesano',
    foil: 'none',
    uniqueCard: false,
    imagePreset: 'dragon',
    imageUrl: '/cards/basic_oro.png',
    goldRestriction,
  };
}

/**
 * Checks whether a specific gold card can legally pay for targetCard.
 * Unrestricted gold can pay for anything.
 * Restricted gold (Dragón Cobrizo, Herrero, Reina Guinivere) can only pay for matching cards.
 */
export function canGoldPayForCard(gold: CardData, targetCard?: CardData): boolean {
  if (!gold.goldRestriction) return true;
  if (!targetCard) return false; // Generic non-card payments (e.g. attack taxes) cannot use restricted gold

  const rest = gold.goldRestriction.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (rest.includes('dragon')) {
    const isDragon =
      targetCard.type === 'Aliado' &&
      (targetCard.race || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('drag');
    return isDragon;
  }

  if (rest.includes('arma')) {
    if (rest.includes('caballero')) {
      const isKnight =
        targetCard.type === 'Aliado' &&
        (targetCard.race || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('caballer');
      return targetCard.type === 'Arma' || isKnight;
    }
    return targetCard.type === 'Arma';
  }

  if (rest.includes('caballero')) {
    return (
      targetCard.type === 'Aliado' &&
      (targetCard.race || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('caballer')
    );
  }

  return true;
}

/**
 * Filters the player's available gold cards to those legally eligible to pay for targetCard.
 */
export function getEligibleGoldCards(oroCards: CardData[], targetCard?: CardData): CardData[] {
  if (!targetCard) {
    return oroCards.filter((g) => !g.goldRestriction);
  }
  return oroCards.filter((g) => canGoldPayForCard(g, targetCard));
}

/**
 * Safely calculates and pays gold for targetCard from oroCards,
 * prioritizing restricted gold that matches targetCard first so that unrestricted gold remains available.
 */
export function payGoldForCard(
  oroCards: CardData[],
  cost: number,
  targetCard?: CardData
): { paid: CardData[]; remaining: CardData[]; success: boolean } {
  if (cost <= 0) {
    return { paid: [], remaining: oroCards, success: true };
  }

  const eligible = getEligibleGoldCards(oroCards, targetCard);
  if (eligible.length < cost) {
    return { paid: [], remaining: oroCards, success: false };
  }

  // Prioritize restricted gold first
  const sortedEligible = [...eligible].sort((a, b) => {
    const aRest = a.goldRestriction ? 1 : 0;
    const bRest = b.goldRestriction ? 1 : 0;
    return bRest - aRest;
  });

  const toPay = sortedEligible.slice(0, cost);
  const toPayIds = new Set(toPay.map((c) => c.id));
  const remaining = oroCards.filter((c) => !toPayIds.has(c.id));

  return { paid: toPay, remaining, success: true };
}

/**
 * Checks whether an Arma (Weapon) explicitly states in its ability text
 * that it must/can be played directly in Línea de Apoyo.
 */
export function isWeaponSupportLineOnly(card: CardData): boolean {
  if (card.type !== 'Arma') return false;
  const text = (card.ability || '').toLowerCase();
  return (
    text.includes('línea de apoyo') ||
    text.includes('linea de apoyo') ||
    text.includes('zona de apoyo') ||
    text.includes('va a la línea de apoyo') ||
    text.includes('se juega en la línea de apoyo') ||
    text.includes('en tu línea de apoyo')
  );
}

/**
 * Returns true if the card's ability is strictly an entry trigger
 * (e.g. "Cuando este Aliado entra en juego", "Al entrar al juego", etc.)
 * and does NOT have an in-play activated ability.
 */
export function isEntryAbilityOnly(card: CardData): boolean {
  if (!card.ability || card.type === 'Oro') return false;
  if (card.type === 'Talismán') return true; // Talismans always resolve on play
  if (isMagoMerlinCard(card)) return false; // Mago Merlín only activates during Guerra de Talismanes
  if (isBansheeCard(card)) return true; // Banshee only triggers on entry

  const parts = parseCardAbilityParts(card);
  const hasEntryPart = parts.some((p) => p.isEntryTrigger || p.timingCategory === 'Al Entrar');
  const hasActivatedPart = parts.some(
    (p) => p.isActivatedTrigger || p.timingCategory === 'Activada en Vigilia' || p.isOncePerTurn
  );

  if (hasEntryPart && !hasActivatedPart) return true;
  if (hasActivatedPart) return false;

  const text = card.ability.toLowerCase();

  const hasEntryPhrase =
    text.includes('entra en juego') ||
    text.includes('entra al juego') ||
    text.includes('al entrar en juego') ||
    text.includes('al entrar al juego') ||
    text.includes('cuando entra en juego') ||
    text.includes('cuando entra al juego') ||
    text.includes('al entrar') ||
    text.includes('cuando entra') ||
    text.includes('en su fase de ingreso') ||
    text.includes('al ser jugado') ||
    text.includes('cuando es jugado') ||
    text.includes('al ser invocado') ||
    text.includes('al ser puesto en juego') ||
    text.includes('cuando juegues') ||
    text.includes('al jugar');

  const hasActivatedPhrase =
    text.includes('en tu fase de vigilia') ||
    text.includes('fase de vigilia') ||
    text.includes('una vez por turno') ||
    text.includes('hasta 3 veces por turno') ||
    text.includes('puedes pagar') ||
    text.includes('paga ') ||
    text.includes('destierra este aliado') ||
    text.includes('destierra esta carta') ||
    text.includes('destruye a campesino') ||
    text.includes('destruye este') ||
    (text.includes('destruye') && text.includes('para')) ||
    (text.includes('genera') && text.includes('oro') && !text.includes('entra'));

  return hasEntryPhrase && !hasActivatedPhrase;
}

/**
 * Returns true if the card has an activated in-play ability that can be manually activated
 * during the player's Vigilia phase.
 */
export function hasActivatedInPlayAbility(card: CardData): boolean {
  if (!card.ability || card.type === 'Talismán') return false;
  if (
    isSirGaweinCard(card) ||
    isCorneliusCard(card) ||
    isLasTresHermanasCard(card) ||
    isMagoMerlinCard(card) ||
    isBansheeCard(card) ||
    isBasoonCard(card) ||
    isTotemDeRunasElficasCard(card) ||
    isElCirculoEternoCard(card)
  ) {
    return false;
  }
  if (isEntryAbilityOnly(card)) return false;

  const parts = parseCardAbilityParts(card);
  if (
    parts.some(
      (p) => p.isActivatedTrigger || p.timingCategory === 'Activada en Vigilia' || p.isOncePerTurn
    )
  ) {
    return true;
  }

  const text = card.ability.toLowerCase();
  const cardNameUpper = (card.name || '').toUpperCase();

  // Cards with explicit voluntary destruction or exile abilities on demand
  const isVoluntarySacrificeOrActivated =
    isSirBedivereCard(card) ||
    cardNameUpper.includes('BANDIDOS PICTOS') ||
    cardNameUpper.includes('CULTISTAS DEL DRAGON') ||
    cardNameUpper.includes('CULTISTAS DEL DRAGÓN') ||
    cardNameUpper.includes('KERNUAC') ||
    cardNameUpper.includes('MORGANA') ||
    cardNameUpper.includes('OBERON') ||
    cardNameUpper.includes('CAMPESINO') ||
    cardNameUpper.includes('SIR GAERIN') ||
    cardNameUpper.includes('ATHA-UK') ||
    cardNameUpper.includes('LADY RACHEL') ||
    cardNameUpper.includes('HOBGOBLIN') ||
    cardNameUpper.includes('TOTEM ALQUIMICO') ||
    cardNameUpper.includes('TÓTEM ALQUÍMICO') ||
    cardNameUpper.includes('VEGETACION ANIMADA') ||
    cardNameUpper.includes('ESPADA LARGA') ||
    cardNameUpper.includes('DARG') ||
    (cardNameUpper.includes('DRAG') && cardNameUpper.includes('SEMI')) ||
    text.includes('semi drag') ||
    cardNameUpper.includes('EACH USIGE') ||
    cardNameUpper.includes('EXCALIBUR') ||
    cardNameUpper.includes('ESPADA DRAGON') ||
    cardNameUpper.includes('ALABARDA') ||
    cardNameUpper.includes('COMISARIO') ||
    cardNameUpper.includes('COBRIZO') ||
    cardNameUpper.includes('HERRERO') ||
    cardNameUpper.includes('DRAGON DE PLATA') ||
    cardNameUpper.includes('DRAGÓN DE PLATA') ||
    cardNameUpper.includes('DRAGON DE LA PLATA') ||
    cardNameUpper.includes('DRAGÓN DE LA PLATA') ||
    cardNameUpper.includes('GUINIVERE');

  if (isVoluntarySacrificeOrActivated) return true;

  return (
    text.includes('en tu fase de vigilia') ||
    text.includes('fase de vigilia') ||
    text.includes('una vez por turno') ||
    text.includes('hasta 3 veces por turno') ||
    text.includes('puedes pagar') ||
    text.includes('paga 1 de oro') ||
    text.includes('paga 2 de oro') ||
    text.includes('paga 3 de oro') ||
    text.includes('paga 4 de oro') ||
    text.includes('puedes destruir') ||
    text.includes('destruye este') ||
    text.includes('destruir este') ||
    text.includes('destruye esta') ||
    text.includes('destruir esta') ||
    text.includes('puedes desterrar') ||
    text.includes('destierra este') ||
    text.includes('destierra esta') ||
    (text.includes('destruye') && text.includes('para')) ||
    (text.includes('destierra') && text.includes('para')) ||
    (text.includes('puedes descartar') && text.includes('para')) ||
    (text.includes('genera') && text.includes('oro') && !text.includes('entra'))
  );
}

/**
 * Returns true if the card has an activated in-play ability that can be used
 * during the Guerra de Talismanes phase (DAR 5.3.3).
 */
export function hasGuerraTalismanAbility(card: CardData): boolean {
  if (!card || !card.ability) return false;
  const nameUpper = (card.name || '').toUpperCase();
  const text = card.ability.toLowerCase();

  return (
    isSirGaweinCard(card) ||
    isCorneliusCard(card) ||
    isLasTresHermanasCard(card) ||
    isMagoMerlinCard(card) ||
    nameUpper.includes('VALIANT') ||
    nameUpper.includes('CORNELIUS') ||
    nameUpper.includes('TRES HERMANAS') ||
    nameUpper.includes('PUCK') ||
    nameUpper.includes('ORG EL HECHICERO') ||
    nameUpper.includes('SERPENTINO') ||
    nameUpper.includes('CODEX') ||
    nameUpper.includes('ESPADA DE CRISTAL') ||
    text.includes('en guerra de talismanes') ||
    text.includes('guerra de talismanes')
  );
}

/**
 * Returns the maximum number of times this card's activated ability can be activated per turn.
 */
export function getMaxActivationsPerTurn(card: CardData): number {
  if (isMagoMerlinCard(card)) {
    return 99;
  }
  const text = (card.ability || '').toLowerCase();
  if (text.includes('hasta 3 veces por turno') || text.includes('3 veces por turno')) {
    return 3;
  }
  return 1;
}

/**
 * Returns true if the card is "Cuatro Fuertes Vientos", which can only be played
 * in response to an attack (by either the user or the rival).
 */
export function isCuatroFuertesVientosCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = (card.name || '').toUpperCase();
  return upper.includes('CUATRO FUERTES VIENTOS') || upper.includes('CUATRO FUERTES');
}

/**
 * Returns true if the card is "Ataque de Aliento", which can only be played
 * in response right after combat damage to the castle is resolved.
 */
export function isAtaqueDeAlientoCard(card?: CardData | null): boolean {
  if (!card) return false;
  const upper = (card.name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return upper.includes('ATAQUE DE ALIENTO');
}

/**
 * Returns true when an attack has been declared and is currently active
 * (attacker or defender can respond to the attack).
 */
export function isAttackActiveInGame(
  phase: TurnPhase,
  playerAttackLine: AllyInPlay[] = [],
  rivalAttackLine: AllyInPlay[] = [],
  triggerEvent?: string
): boolean {
  if (triggerEvent === 'POST_DECLARAR_ATAQUE') return true;
  const hasAttackers = playerAttackLine.length > 0 || rivalAttackLine.length > 0;
  if (!hasAttackers) return false;
  return (
    phase === 'DECLARACION_ATAQUE' ||
    phase === 'DECLARACION_BLOQUEO' ||
    phase === 'GUERRA_TALISMANES'
  );
}

/**
 * Validates whether an ally is legally eligible to bear this weapon.
 */
export function checkWeaponBearerEligibility(
  weapon: CardData,
  ally: AllyInPlay,
  options?: { isRecalculation?: boolean; owner?: PlayerState }
): WeaponBearerCheck {
  const text = (weapon.ability || '').toLowerCase();
  const weaponNameUpper = weapon.name.toUpperCase().trim();
  const allyNameUpper = ally.card.name.toUpperCase().trim();
  const allyAbility = (ally.card.ability || '').toLowerCase();
  const effectiveRace = getAllyEffectiveRace(ally, options?.owner);
  const effectiveIsKnight = isEffectiveCaballero(ally, options?.owner);

  // 1. ALLY SELF-RESTRICTION AGAINST BEARING WEAPONS (DAR 4.2.2)
  if (
    allyAbility.includes('no puede portar armas') ||
    allyAbility.includes('no puede portar arma')
  ) {
    return {
      allowed: false,
      reason: `Restricción del Aliado: "${ally.card.name}" tiene una habilidad propia que le impide portar armas.`,
      bonusStrength: 0,
      traits: {},
    };
  }

  // 2. SPECIFIC ALLY NAME RESTRICTIONS
  if (
    text.includes('sólo puede ser portada por rey arturo') ||
    text.includes('solo puede ser portada por rey arturo') ||
    text.includes('su portador debe ser rey arturo') ||
    text.includes('sólo puede ser portada por el rey arturo') ||
    text.includes('solo puede portarla rey arturo') ||
    (weaponNameUpper.includes('EXCALIBUR') && text.includes('arturo'))
  ) {
    if (!allyNameUpper.includes('ARTURO')) {
      return {
        allowed: false,
        reason: `Requisito de Portador: "${weapon.name}" sólo puede ser portada por Rey Arturo Pendragón. (Seleccionaste a "${ally.card.name}")`,
        bonusStrength: 0,
        traits: {},
      };
    }
  }

  if (
    text.includes('sólo puede ser portada por sir lancelot') ||
    text.includes('solo puede ser portada por sir lancelot') ||
    text.includes('su portador debe ser sir lancelot') ||
    text.includes('solo puede portarla sir lancelot')
  ) {
    if (!allyNameUpper.includes('LANCELOT')) {
      return {
        allowed: false,
        reason: `Requisito de Portador: "${weapon.name}" sólo puede ser portada por Sir Lancelot. (Seleccionaste a "${ally.card.name}")`,
        bonusStrength: 0,
        traits: {},
      };
    }
  }

  // 3. RACE RESTRICTIONS (DAR 4.2.2)
  const raceMap: Record<string, CardRace> = {
    caballero: 'Caballero',
    caballeros: 'Caballero',
    dragon: 'Dragón',
    dragón: 'Dragón',
    dragones: 'Dragón',
    faerie: 'Faerie',
    faeries: 'Faerie',
    heroe: 'Héroe',
    héroe: 'Héroe',
    heroes: 'Héroe',
    héroes: 'Héroe',
    olimpico: 'Olímpico',
    olímpico: 'Olímpico',
    olimpicos: 'Olímpico',
    olímpicos: 'Olímpico',
    sombra: 'Sombra',
    sombras: 'Sombra',
    eterno: 'Eterno',
    eternos: 'Eterno',
    bestia: 'Bestia',
    bestias: 'Bestia',
    sacerdote: 'Sacerdote',
    sacerdotes: 'Sacerdote',
  };

  const racePatterns = [
    /s[oó]lo puede ser portad[ao] por un?a?\s+([a-záéíóúñ]+)/i,
    /su portador s[oó]lo puede ser un?a?\s+([a-záéíóúñ]+)/i,
    /su portador debe ser un?a?\s+([a-záéíóúñ]+)/i,
    /s[oó]lo puede portarl[ao] un?a?\s+([a-záéíóúñ]+)/i,
    /debe ser portad[ao] por un?a?\s+([a-záéíóúñ]+)/i,
    /s[oó]lo para ([a-záéíóúñ]+)/i,
  ];

  for (const pat of racePatterns) {
    const match = text.match(pat);
    if (match) {
      const rawRace = match[1].toLowerCase();
      const requiredRace = raceMap[rawRace];
      const satisfiesRace =
        requiredRace === 'Caballero'
          ? effectiveIsKnight
          : effectiveRace === requiredRace;
      if (requiredRace && !satisfiesRace) {
        return {
          allowed: false,
          reason: `Restricción de Raza: "${weapon.name}" sólo puede ser portada por un ${requiredRace}. El Aliado "${ally.card.name}" es de raza ${effectiveRace}.`,
          bonusStrength: 0,
          traits: {},
        };
      }
    }
  }

  if (isCaballoDeBatallaCard(weapon) && !effectiveIsKnight) {
    return {
      allowed: false,
      reason: `Restricción de Raza: "${weapon.name}" sólo puede ser portada por un Caballero. El Aliado "${ally.card.name}" es de raza ${effectiveRace}.`,
      bonusStrength: 0,
      traits: {},
    };
  }

  // 4. WEAPON LIMIT PER ALLY (DAR 4.2.2)
  const currentWeapons = ally.attachedWeapons || [];
  const isRecalc = Boolean(options?.isRecalculation);
  const isSirLancelot =
    allyNameUpper.includes('LANCELOT') ||
    allyAbility.includes('no tiene límite de armas') ||
    allyAbility.includes('no tiene limite de armas');

  const isSirGareth =
    isSirGarethCard(ally.card) ||
    allyAbility.includes('puede portar dos armas') ||
    allyAbility.includes('limite de dos armas') ||
    allyAbility.includes('límite de dos armas');

  if (!isSirLancelot) {
    if (isSirGareth) {
      const maxAllowed = 2;
      const exceeds = isRecalc ? currentWeapons.length > maxAllowed : currentWeapons.length >= maxAllowed;
      if (exceeds) {
        return {
          allowed: false,
          reason: `Requisito DAR 4.2.2: "${ally.card.name}" (Sir Gareth) ya porta el límite máximo de 2 Armas permitidas.`,
          bonusStrength: 0,
          traits: {},
        };
      }
    } else {
      const relevantExisting = isRecalc
        ? (() => {
            const firstIdx = currentWeapons.findIndex((w) => w.id === weapon.id);
            return firstIdx === -1 ? currentWeapons : currentWeapons.filter((_, i) => i !== firstIdx);
          })()
        : currentWeapons;

      if (relevantExisting.length > 0) {
        const hasMultipleWeaponPermit =
          relevantExisting.some((w) =>
            (w.ability || '').toLowerCase().includes('puede portar otra arma')
          ) || text.includes('puede portar otra arma');

        if (!hasMultipleWeaponPermit) {
          return {
            allowed: false,
            reason: `Requisito DAR 4.2.2: "${ally.card.name}" ya tiene un Arma equipada ("${relevantExisting[0].name}"). Un Aliado sólo puede portar 1 Arma a la vez, salvo excepciones como Sir Lancelot, Sir Gareth (hasta 2 Armas) o cartas como Espada Corta.`,
            bonusStrength: 0,
            traits: {},
          };
        }
      }
    }
  }

  // 5. ACCURATE STRENGTH BONUS CALCULATION
  let bonusStrength = 0;
  const traits: WeaponTraits = {};

  if (weaponNameUpper === 'MANDOBLE' || text.includes('duplica su fuerza')) {
    bonusStrength = ally.baseStrength;
    traits.mustPayGoldToAttack = 2;
  } else if (
    text.includes('si su portador es un dragón') &&
    (text.includes('no es un dragón') || text.includes('si no lo es'))
  ) {
    bonusStrength = ally.card.race === 'Dragón' ? 2 : 1;
  } else if (
    text.includes('si su portador es un faerie') &&
    (text.includes('no es un faerie') || text.includes('si no lo es'))
  ) {
    bonusStrength = ally.card.race === 'Faerie' ? 2 : 1;
  } else if (
    text.includes('si su portador es un caballero') &&
    (text.includes('no es un caballero') || text.includes('si no lo es'))
  ) {
    bonusStrength = effectiveIsKnight ? 2 : 1;
  } else if (weaponNameUpper === 'EXCALIBUR' || text.includes('gana + 3') || text.includes('gana +3')) {
    bonusStrength = 3;
  } else if (weaponNameUpper === 'LA LANZA DE LOS DIOSES' || text.includes('gana + 4') || text.includes('gana +4')) {
    bonusStrength = 4;
  } else if (weaponNameUpper === 'DARDOS ENVENENADOS' || text.includes('gana - 1') || text.includes('gana -1')) {
    bonusStrength = -1;
  } else {
    const strengthMatch =
      text.match(/gana\s*\+?\s*(\d+)\s*a\s*la\s*fuerza/i) ||
      text.match(/gana\s*\+\s*(\d+)/i) ||
      text.match(/\+\s*(\d+)\s*a\s*la\s*fuerza/i);

    if (strengthMatch) {
      bonusStrength = parseInt(strengthMatch[1], 10);
    } else if (weapon.strength > 0) {
      bonusStrength = weapon.strength;
    } else {
      bonusStrength = 0;
    }
  }

  // 6. SPECIAL CHARACTERISTICS AND TRAITS
  if (
    text.includes('se considera imbloqueable') ||
    text.includes('imbloqueable') ||
    text.includes('no puede ser bloqueado') ||
    weaponNameUpper === 'CABALLO LIGERO' ||
    weaponNameUpper === 'MORNING STAR'
  ) {
    traits.unblockable = true;
  }

  if (
    text.includes('no puede ser destruido en batalla') ||
    text.includes('no puede ser destruido en la asignación de daño') ||
    text.includes('cuando el portador de escudo sidhe bloquea, no puede ser destruido') ||
    text.includes('cuando bloquea, no puede ser destruido') ||
    weaponNameUpper === 'ESCUDO SIDHE'
  ) {
    traits.indestructibleInCombat = true;
  }

  if (
    text.includes('puede ser declarado como atacante') ||
    text.includes('puede atacar cuando entra en juego') ||
    text.includes('puede atacar el turno que entra') ||
    weaponNameUpper === 'BOTAS ELFICAS'
  ) {
    traits.furyCanAttackImmediately = true;
  }

  if (
    text.includes('no puede ser destruido por talismanes') ||
    text.includes('no puede ser afectado por talismanes') ||
    weaponNameUpper === 'MALLA DE MITRIL'
  ) {
    traits.cannotBeDestroyedByTalismans = true;
  }

  if (
    text.includes('no puede ser afectado por habilidades de aliados oponentes') ||
    text.includes('no puede ser afectado por habilidades de aliados') ||
    weaponNameUpper === 'ARMADURA COMPLETA'
  ) {
    traits.immuneToOpponentAllies = true;
  }

  if (
    text.includes('robar 1 carta extra al final del turno') ||
    text.includes('roba 1 carta extra al final del turno') ||
    weaponNameUpper === 'HACHA DE BATALLA'
  ) {
    traits.extraTurnEndDraw = true;
  }

  if (
    (text.includes('debe pagar 2 de oro') && text.includes('atacar')) ||
    weaponNameUpper === 'MANDOBLE'
  ) {
    traits.mustPayGoldToAttack = 2;
  }

  if (weaponNameUpper === 'ESPADA LARGA') {
    traits.mustPayGoldToAttack = 1;
    traits.canAttackOverride = true;
  }

  if (
    (text.includes('si su portador es bloqueado') &&
      (text.includes('descarta') || text.includes('descarte'))) ||
    weaponNameUpper === 'CATAPULTA'
  ) {
    traits.onBlockedDiscard = 1;
  }

  if (
    text.includes('destierra la lanza de los dioses') ||
    (text.includes('destierra') && text.includes('al final del turno')) ||
    weaponNameUpper === 'LA LANZA DE LOS DIOSES'
  ) {
    traits.banishAtTurnEnd = true;
  }

  if (text.includes('puede portar otra arma') || weaponNameUpper === 'ESPADA CORTA') {
    traits.allowsExtraWeapon = true;
  }

  if (
    isCaballoDeBatallaCard(weapon) ||
    (text.includes('4 cartas superiores') && text.includes('no sea declarado atacante'))
  ) {
    traits.scryTop4IfNotAttacked = true;
  }

  return {
    allowed: true,
    bonusStrength,
    traits,
  };
}

/**
 * Helper to draw cards from Castillo to Mano.
 */
function drawCardsFromCastillo(
  player: PlayerState,
  count: number
): { player: PlayerState; drawn: CardData[] } {
  const actualCount = Math.min(count, player.castillo.length);
  const drawn = player.castillo.slice(0, actualCount);
  const remaining = player.castillo.slice(actualCount);
  return {
    player: {
      ...player,
      castillo: remaining,
      mano: [...player.mano, ...drawn],
    },
    drawn,
  };
}

/**
 * Universal Ability Execution Engine.
 * Supports:
 * - Precise gold generation (adds temporary gold tokens to oroCards & reservaOro).
 * - Precise card drawing.
 * - Interactive Decision Requests (Choice Modal).
 * - Interactive Search / Tutor Requests (Card Picker Modal).
 */
export function executeCardOnPlayAbility(
  card: CardData,
  player: PlayerState,
  rival: PlayerState,
  options?: {
    isManualActivation?: boolean;
    instanceId?: string;
    allyInstanceId?: string;
    chosenOptionId?: string;
    isCpu?: boolean;
    isOnlineMultiplayer?: boolean;
    talismansBlocked?: boolean;
    triggerSourceCard?: CardData;
    lastDamageDealt?: number;
  }
): AbilityExecutionResult {
  let updatedPlayer: PlayerState = { ...player };
  let updatedRival: PlayerState = { ...rival };
  const cardNameUpper = card.name.toUpperCase().trim();
  const abilityText = (card.ability || '').toLowerCase();
  const logClauses: string[] = [];
  let sound: 'summon' | 'damage' | 'shield' | 'victory' | 'flick' = 'summon';
  let executedAny = false;
  let pendingTutor: TutorRequest | undefined;
  let pendingChoice: ChoiceRequest | undefined;
  let pendingDiscard: DiscardRequest | undefined;
  const destroyedCardsForSave: DestroyedCardSaveCandidate[] = [];
  let pendingTopCastilloReorder: TopCastilloReorderRequest | undefined;
  let banishSourceCardForWyvern = false;

  const isManual = Boolean(options?.isManualActivation);
  const isCpu = Boolean(options?.isCpu);
  const chosenOptionId = options?.chosenOptionId;
  const isTalismanCard = card.type === 'Talismán';

  const casterRealOwner: 'player' | 'cpu' = isCpu ? 'cpu' : 'player';
  const oppRealOwner: 'player' | 'cpu' = isCpu ? 'player' : 'cpu';

  const runLeavingPlayTrigger = (
    leavingAllies: (AllyInPlay | CardData)[],
    victimSide: 'caster' | 'opp',
    cause: 'destroy' | 'banish' | 'bounce' = 'destroy',
    suppressBaldwin = false
  ) => {
    const victimRealOwner = victimSide === 'caster' ? casterRealOwner : oppRealOwner;
    const humanState = isCpu ? updatedRival : updatedPlayer;
    const cpuState = isCpu ? updatedPlayer : updatedRival;
    const res = checkLeavingPlayAllies(leavingAllies, victimRealOwner, humanState, cpuState, {
      cause,
      suppressBaldwin,
      treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
    });
    if (isCpu) {
      updatedRival = res.updatedPlayer;
      updatedPlayer = res.updatedCpu;
    } else {
      updatedPlayer = res.updatedPlayer;
      updatedRival = res.updatedCpu;
    }
    if (res.logMessages.length > 0) {
      logClauses.push(...res.logMessages);
    }
    if (res.pendingDiscard && !pendingDiscard) {
      pendingDiscard = res.pendingDiscard;
    }
    if (res.pendingChoice && !pendingChoice) {
      pendingChoice = res.pendingChoice;
    }
    if (res.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
      pendingTopCastilloReorder = res.pendingTopCastilloReorder;
    }
  };

  const handleDestroyedAllyEffects = (
    victim: AllyInPlay,
    victimSide: 'caster' | 'opp'
  ) => {
    const victimOwnerRole = victimSide === 'caster' ? casterRealOwner : oppRealOwner;
    const ownerState = victimSide === 'caster' ? updatedPlayer : updatedRival;
    const otherState = victimSide === 'caster' ? updatedRival : updatedPlayer;
    if (shouldBanishDestroyerOfAlly(victim)) {
      banishSourceCardForWyvern = true;
    }
    if (shouldBanishAllyOnDestroy(victim)) {
      runLeavingPlayTrigger([victim], victimSide, 'banish', true);
      logClauses.push(
        `🌀 "${victim.card.name}" es destruida y por su habilidad se envía a la Zona de Destierro.`
      );
      return;
    }
    const canSave = Boolean(canPlaySantoGrialResponse(ownerState, otherState, options?.talismansBlocked));
    runLeavingPlayTrigger([victim], victimSide, 'destroy', canSave);
    destroyedCardsForSave.push({
      card: victim.card,
      owner: victimOwnerRole,
      kind: 'ally',
      ally: victim,
      deferredBaldwinTrigger: canSave && isSirBaldwinCard(victim.card),
    });
  };

  // Helper to safely pay gold from player's reserve respecting gold restrictions
  const payGold = (amount: number, forCard?: CardData): boolean => {
    const { paid, remaining, success } = payGoldForCard(updatedPlayer.oroCards, amount, forCard);
    if (!success) return false;
    updatedPlayer.oroCards = remaining;
    updatedPlayer.oroPagado = [...updatedPlayer.oroPagado, ...paid];
    updatedPlayer.reservaOro = remaining.length;
    return true;
  };

  // Helper to safely refund gold to player's reserve
  const refundGold = (amount: number): void => {
    const actual = Math.min(amount, updatedPlayer.oroPagado.length);
    if (actual <= 0) return;
    const refunded = updatedPlayer.oroPagado.slice(-actual);
    updatedPlayer.oroPagado = updatedPlayer.oroPagado.slice(0, updatedPlayer.oroPagado.length - actual);
    updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...refunded];
    updatedPlayer.reservaOro += actual;
  };

  if (isTalismanCard && areTalismansBlockedThisTurn(updatedPlayer, updatedRival)) {
    return {
      updatedPlayer,
      updatedRival,
      logMessage: '🚫 Sir Gawein o Loth impide jugar más Talismanes durante este turno.',
      abilityName: card.name,
      activatedSuccessfully: false,
    };
  }

  // Santo Grial (#50): En respuesta a que una de tus cartas en juego sea destruida, juega a Santo Grial para subirla a la mano
  if (isSantoGrialCard(card)) {
    if (!options?.triggerSourceCard) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '🏆 Santo Grial sólo puede jugarse en respuesta a que una de tus cartas en juego sea destruida.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    const saveRes = resolveSantoGrialSaveCard(
      options.triggerSourceCard,
      updatedPlayer,
      updatedRival,
      { holderRole: casterRealOwner, otherRole: oppRealOwner }
    );
    return {
      updatedPlayer: saveRes.updatedHolder,
      updatedRival: saveRes.updatedOther || updatedRival,
      logMessage: saveRes.logMessage,
      sound: saveRes.saved ? 'shield' : 'flick',
      abilityName: card.name,
      activatedSuccessfully: saveRes.saved,
    };
  }

  // Stonehage (#60): Mientras Stonehage esté en juego, los oros en juego pierden sus habilidades
  if (card.type === 'Oro' && areGoldAbilitiesDisabled(updatedPlayer, updatedRival)) {
    const stonehageRes = enforceStonehageGoldEffects(updatedPlayer, updatedRival);
    updatedPlayer = stonehageRes.updatedSideA;
    updatedRival = stonehageRes.updatedSideB || updatedRival;
    stonehageRes.destroyedHerrerosA.forEach((h) => {
      destroyedCardsForSave.push({ card: h, owner: casterRealOwner, kind: 'oro' });
    });
    stonehageRes.destroyedHerrerosB.forEach((h) => {
      destroyedCardsForSave.push({ card: h, owner: oppRealOwner, kind: 'oro' });
    });
    if (isManual) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🪨 Stonehage está en juego: todos los Oros se consideran sin habilidad y no pueden activar habilidades.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: false,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
      };
    }
    return {
      updatedPlayer,
      updatedRival,
      logMessage:
        stonehageRes.logMessages.length > 0
          ? stonehageRes.logMessages.join(' ')
          : `🪨 "${card.name}" entra como Oro sin habilidad mientras Stonehage esté en juego.`,
      sound: 'summon',
      abilityName: card.name,
      activatedSuccessfully: true,
      destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
    };
  }

  // =========================================================================
  // GATEKEEPER 0: PREREQUISITE CHECK FOR ENTRY ABILITIES (DAR 4.2 / 5.2)
  // If an entry ability requires prerequisites or costs that cannot be met,
  // simply do NOT execute or apply the ability; card enters play normally.
  // =========================================================================
  if (!isManual && !chosenOptionId && card.type !== 'Oro') {
    const entryCheck = canExecuteEntryAbility(card, updatedPlayer, updatedRival);
    if (!entryCheck.canExecute) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `📜 "${card.name}" entra en juego normalmente. Su habilidad no se aplica (${entryCheck.reason}).`,
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }
  }

  // =========================================================================
  // GATEKEEPER 1: ENTRY TRIGGER VS ACTIVATED IN-PLAY ABILITY
  // =========================================================================
  if (!isManual && !chosenOptionId && card.type !== 'Talismán') {
    // Stonehage entry: enforce immediately against any Herrero in play on either side
    if (isStonehageCard(card)) {
      const stonehageRes = enforceStonehageGoldEffects(updatedPlayer, updatedRival);
      updatedPlayer = stonehageRes.updatedSideA;
      updatedRival = stonehageRes.updatedSideB || updatedRival;
      stonehageRes.destroyedHerrerosA.forEach((h) => {
        destroyedCardsForSave.push({ card: h, owner: casterRealOwner, kind: 'oro' });
      });
      stonehageRes.destroyedHerrerosB.forEach((h) => {
        destroyedCardsForSave.push({ card: h, owner: oppRealOwner, kind: 'oro' });
      });
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          stonehageRes.logMessages.length > 0
            ? `🪨 "Stonehage" entra en Línea de Apoyo: todos los Oros en juego pierden sus habilidades. ${stonehageRes.logMessages.join(' ')}`
            : '🪨 "Stonehage" entra en Línea de Apoyo: mientras esté en juego, todos los Oros se consideran sin habilidad.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
      };
    }

    // Tótem Celta (#207): Al entrar en juego, nombra un tipo de carta
    if (isTotemCeltaCard(card)) {
      if (isCpu) {
        const chosenType = pickSmartTotemCeltaTypeForCpu(updatedRival);
        const resolveRes = resolveTotemCeltaTypeChoice(
          `totem_celta_type::${options?.instanceId || ''}::${chosenType}`,
          updatedPlayer
        );
        return {
          updatedPlayer: resolveRes.updatedController,
          updatedRival,
          logMessage: `🤖 Tótem Celta (Rival): El oponente nombra el tipo "${chosenType}". Cada vez que juegues un(a) ${chosenType}, botarás 2 cartas.`,
          sound: 'shield',
          abilityName: card.name,
          activatedSuccessfully: true,
        };
      }
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🗿 Tótem Celta entra en juego: Elige un tipo de carta.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: getTotemCeltaTypeChoice(card, options?.instanceId),
      };
    }

    // El Círculo Eterno (#66): Habilidad continua (Carta Única global no-Oro) y limpieza de copias al entrar
    if (isElCirculoEternoCard(card)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '⭕ "El Círculo Eterno" entra en Línea de Apoyo: mientras esté en juego, todas las cartas (excepto Oros) se consideran Carta Única y cualquier copia excedente en juego será destruida.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    // Tótem de Bossus (#208): Pasiva en Agrupación
    if (isTotemDeBossusCard(card)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '🗿 "Tótem de Bossus" entra en Línea de Apoyo: en cada Fase de Agrupación, el oponente deberá desterrar 1 carta a su elección de su Cementerio.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    // For Oro cards: if it has no on-entry trigger (e.g. Codex Artúricus, or standard gold), it enters play as gold successfully!
    if (card.type === 'Oro') {
      const hasOroEntry =
        abilityText.includes('roba') ||
        abilityText.includes('busca') ||
        abilityText.includes('entra en juego') ||
        abilityText.includes('al entrar');
      if (!hasOroEntry) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `🪙 "${card.name}" entra en tu Reserva de Oro (${card.ability || 'Oro estándar'}).`,
          sound: 'summon',
          abilityName: card.name,
          activatedSuccessfully: true,
        };
      }
    }

    const isDeferredOrAttackTrigger =
      isSirGaweinCard(card) ||
      isCorneliusCard(card) ||
      isLasTresHermanasCard(card) ||
      isMagoMerlinCard(card) ||
      isSirBadallorCard(card) ||
      isCaballeriaLigeraCard(card) ||
      isDragonDeBronceCard(card) ||
      isSirBaldwinCard(card) ||
      isBasoonCard(card) ||
      isSirBedivereCard(card) ||
      isTotemDeRunasElficasCard(card) ||
      cardNameUpper.includes('ETTIN') ||
      cardNameUpper.includes('BRUJA ANIS') ||
      cardNameUpper.includes('BRUJA ANÍS') ||
      cardNameUpper.includes('EACH USIGE') ||
      cardNameUpper.includes('EACH UISGE') ||
      abilityText.includes('en respuesta a que') ||
      abilityText.includes('en respuesta a finalizar tu turno');

    const isDestructionTrigger =
      cardNameUpper.includes('BOGGART') ||
      cardNameUpper.includes('MESA REDONDA') ||
      cardNameUpper.includes('AULLADORES BLANCOS') ||
      cardNameUpper.includes('MONTADRAGONES') ||
      cardNameUpper.includes('MONTA DRAGONES') ||
      abilityText.includes('si boggart es destruido') ||
      abilityText.includes('es destruido') ||
      abilityText.includes('sea destruido') ||
      abilityText.includes('al ser destruido') ||
      abilityText.includes('cuando sea destruido') ||
      abilityText.includes('si es destruido');

    const hasEntryTrigger =
      !isDeferredOrAttackTrigger &&
      !isDestructionTrigger &&
      (isBansheeCard(card) ||
        abilityText.includes('entra en juego') ||
        abilityText.includes('entra al juego') ||
        abilityText.includes('entre o salga del juego') ||
        abilityText.includes('al entrar en juego') ||
        abilityText.includes('al entrar al juego') ||
        abilityText.includes('al entrar') ||
        abilityText.includes('cuando entra') ||
        abilityText.includes('al ser jugado') ||
        abilityText.includes('cuando es jugado') ||
        abilityText.includes('al ser invocado') ||
        abilityText.includes('al ser puesto en juego') ||
        abilityText.includes('cuando juegues') ||
        abilityText.includes('cuando juegas') ||
        abilityText.includes('al jugar') ||
        abilityText.includes('en su fase de ingreso') ||
        abilityText.includes('puede atacar cuando entra') ||
        cardNameUpper.includes('ELLYLLON') ||
        (!hasActivatedInPlayAbility(card) && (
          abilityText.includes('roba') ||
          abilityText.includes('busca') ||
          abilityText.includes('genera') ||
          abilityText.includes('produce') ||
          abilityText.includes('agrega') ||
          abilityText.includes('elige') ||
          abilityText.includes('escoge')
        )));

    if (!hasEntryTrigger) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `📜 "${card.name}" entra en juego (${card.ability ? `Habilidad: "${card.ability}"` : 'Sin habilidad'}).`,
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }
  }

  // =========================================================================
  // SIR BEDIVERE (#14) - ACTIVACIÓN MANUAL EN VIGILIA (1 VEZ POR TURNO)
  // Nombra un Aliado del listado del mazo rival; si está en mano rival, baja
  // a tu Línea de Defensa sin pagar coste y se considera tuyo hasta el final.
  // =========================================================================
  if (isSirBedivereCard(card) && (isManual || chosenOptionId)) {
    if (chosenOptionId === 'bedivere_cancel') {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '✖️ Cancelaste la activación de Sir Bedivere.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    if (chosenOptionId && chosenOptionId.startsWith('bedivere_pick::')) {
      const res = resolveSirBedivereGuess(chosenOptionId, updatedPlayer, updatedRival, {
        controllerRole: casterRealOwner,
        controllerName: isCpu ? 'Rival' : 'Tú',
        rivalName: isCpu ? 'tú' : 'el rival',
        triggerBasoon: true,
      });
      return {
        updatedPlayer: res.updatedController,
        updatedRival: res.updatedRival,
        logMessage: res.logMessages.join(' '),
        sound: res.found ? 'summon' : 'flick',
        abilityName: card.name,
        activatedSuccessfully: res.resolved,
      };
    }

    const pool = getSirBedivereRivalAllyPool(updatedRival);
    if (pool.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚠️ Sir Bedivere: No hay Aliados en el mazo o zonas del rival para nombrar.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    if (isCpu) {
      const cpuGuess = pickSmartSirBedivereGuessForCpu(updatedPlayer, updatedRival, 3);
      if (!cpuGuess) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Sir Bedivere (Rival): No hay Aliados elegibles para nombrar.',
          sound: 'flick',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const res = resolveSirBedivereGuess(cpuGuess, updatedPlayer, updatedRival, {
        controllerRole: casterRealOwner,
        controllerName: 'Rival',
        rivalName: 'tú',
        triggerBasoon: true,
      });
      return {
        updatedPlayer: res.updatedController,
        updatedRival: res.updatedRival,
        logMessage: res.logMessages.join(' '),
        sound: res.found ? 'summon' : 'flick',
        abilityName: card.name,
        activatedSuccessfully: res.resolved,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '🛡️ Sir Bedivere: Elige un Aliado del listado del mazo rival para intentar bajarlo a tu Línea de Defensa.',
      sound: 'flick',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: getSirBedivereChoice(card, updatedRival, options?.instanceId),
    };
  }

  // =========================================================================
  // DARG, EL SEMI DRAGÓN - ACTIVACIÓN MANUAL EN VIGILIA (DAR 5.2)
  // En tu fase de vigilia y hasta 3 veces por turno: paga 1 de oro para que
  // Darg, El Semi Dragón, gane + 1 a la fuerza hasta el final del turno.
  // =========================================================================
  if (
    isManual &&
    (cardNameUpper.includes('DARG') ||
      (cardNameUpper.includes('DRAG') && cardNameUpper.includes('SEMI')) ||
      abilityText.includes('semi drag') ||
      abilityText.includes('el semi dragón'))
  ) {
    if (!payGold(1)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Darg, El Semi Dragón" requiere pagar 1 de Oro disponible en tu Reserva (tienes ${updatedPlayer.reservaOro}).`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    let foundDarg = false;
    const applyDargBuff = (a: AllyInPlay): AllyInPlay => {
      const isTarget =
        (options?.instanceId && a.instanceId === options.instanceId) ||
        a.card.name.toUpperCase().includes('DARG') ||
        (a.card.name.toUpperCase().includes('DRAG') && a.card.name.toUpperCase().includes('SEMI')) ||
        a.card.id === card.id;

      if (isTarget && !foundDarg) {
        foundDarg = true;
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + 1,
          currentStrength: a.currentStrength + 1,
        };
      }
      return a;
    };

    updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyDargBuff);
    updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyDargBuff);

    const finalLog = '🪙 Pagas 1 Oro: "Darg, El Semi Dragón" gana +1 a la Fuerza hasta el final del turno.';
    return {
      updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
      updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
      logMessage: finalLog,
      sound: 'shield',
      abilityName: card.name,
      activatedSuccessfully: true,
    };
  }

  // =========================================================================
  // 0. EXPLICIT SPECIAL TALISMANS (GWYLLION, SER INCORPÓREO, FUNERAL PARA UN AMIGO, EL JUICIO DE DIOS)
  // =========================================================================
  if (isGwyllionCard(card)) {
    updatedPlayer = { ...updatedPlayer, revealHandTurnsRemaining: 2 };
    updatedRival = { ...updatedRival, revealHandTurnsRemaining: 2 };
    return {
      updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
      updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
      logMessage: '👁️ Gwyllion: ¡Ambos jugadores deben mostrar su mano durante los próximos 2 turnos!',
      sound: 'flick',
      abilityName: card.name,
      activatedSuccessfully: true,
    };
  }

  if (isSerIncorporeoCard(card)) {
    const eligibleDefenders = updatedPlayer.lineaDefensa.filter(
      (a) => !isAllyImmuneToTalismans(a, updatedPlayer)
    );

    if (chosenOptionId && chosenOptionId.startsWith('ser_incorporeo_')) {
      const targetId = chosenOptionId.replace('ser_incorporeo_', '');
      let grantedAlly: AllyInPlay | null = null;
      updatedPlayer = {
        ...updatedPlayer,
        lineaDefensa: updatedPlayer.lineaDefensa.map((a) => {
          if (a.instanceId === targetId) {
            grantedAlly = a;
            return { ...a, canBlockUnblockableThisTurn: true };
          }
          return a;
        }),
      };
      const finalMsg = grantedAlly
        ? `👻 Ser Incorpóreo: "${(grantedAlly as AllyInPlay).card.name}" en tu Línea de Defensa ahora puede bloquear Aliados imbloqueables hasta el final del turno.`
        : '👻 Ser Incorpóreo: El Aliado seleccionado ya no se encuentra en tu Línea de Defensa.';
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: finalMsg,
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (eligibleDefenders.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '👻 Ser Incorpóreo: No tienes Aliados elegibles en tu Línea de Defensa para recibir el efecto.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (isCpu) {
      const sorted = [...eligibleDefenders].sort((a, b) => {
        const aUnflagged = a.canBlockUnblockableThisTurn ? 0 : 1;
        const bUnflagged = b.canBlockUnblockableThisTurn ? 0 : 1;
        if (bUnflagged !== aUnflagged) return bUnflagged - aUnflagged;
        return b.currentStrength - a.currentStrength;
      });
      const chosen = sorted[0];
      updatedPlayer = {
        ...updatedPlayer,
        lineaDefensa: updatedPlayer.lineaDefensa.map((a) =>
          a.instanceId === chosen.instanceId ? { ...a, canBlockUnblockableThisTurn: true } : a
        ),
      };
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: `👻 Ser Incorpóreo (Rival): "${chosen.card.name}" ahora puede bloquear Aliados imbloqueables hasta el final del turno.`,
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '👻 Ser Incorpóreo: Selecciona un Aliado de tu Línea de Defensa para poder bloquear Aliados imbloqueables hasta el final del turno.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '👻 SER INCORPÓREO — ELEGIR DEFENSOR',
        cardName: card.name,
        description:
          'Elige un Aliado en tu Línea de Defensa: podrá bloquear Aliados Imbloqueables hasta el final del turno.',
        options: eligibleDefenders.map((a) => ({
          id: `ser_incorporeo_${a.instanceId}`,
          label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
          description: a.canBlockUnblockableThisTurn
            ? 'Ya posee bloqueo contra Imbloqueables este turno.'
            : 'Podrá bloquear Aliados Imbloqueables hasta el final del turno.',
          icon: '👻',
        })),
        invokingCard: card,
      },
    };
  }

  if (isFuneralParaUnAmigoCard(card)) {
    if (chosenOptionId && chosenOptionId.startsWith('funeral_pick::')) {
      const parts = chosenOptionId.split('::');
      const idxHint = Number(parts[1]);
      const cardIdHint = parts[2];
      let targetIdx =
        !Number.isNaN(idxHint) &&
        idxHint >= 0 &&
        idxHint < updatedPlayer.cementerio.length &&
        updatedPlayer.cementerio[idxHint].id === cardIdHint &&
        updatedPlayer.cementerio[idxHint].type === 'Aliado'
          ? idxHint
          : updatedPlayer.cementerio.findIndex((c) => c.id === cardIdHint && c.type === 'Aliado');

      if (targetIdx !== -1) {
        const picked = updatedPlayer.cementerio[targetIdx];
        if (isProtectedByElPoeta(picked.name, updatedPlayer, updatedRival)) {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: `🛡️ El Poeta protege a "${picked.name}": no puede ser barajado en el Mazo Castillo.`,
            sound: 'shield',
            abilityName: card.name,
            activatedSuccessfully: true,
          };
        }
        const nextCem = [
          ...updatedPlayer.cementerio.slice(0, targetIdx),
          ...updatedPlayer.cementerio.slice(targetIdx + 1),
        ];
        const nextCastillo = [...updatedPlayer.castillo, picked].sort(() => Math.random() - 0.5);
        updatedPlayer = { ...updatedPlayer, cementerio: nextCem, castillo: nextCastillo };
        return {
          updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
          updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
          logMessage: `⚰️ Funeral para un Amigo: Elegiste a "${picked.name}" de tu Cementerio y lo barajaste en tu Mazo Castillo.`,
          sound: 'summon',
          abilityName: card.name,
          activatedSuccessfully: true,
        };
      }
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚰️ Funeral para un Amigo: No se encontró el Aliado seleccionado en el Cementerio.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    const eligibleAllies = updatedPlayer.cementerio
      .map((c, index) => ({ c, index }))
      .filter(
        ({ c }) =>
          c.type === 'Aliado' && !isProtectedByElPoeta(c.name, updatedPlayer, updatedRival)
      );

    if (eligibleAllies.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚰️ Funeral para un Amigo: No hay Aliados elegibles en tu Cementerio para barajar.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (isCpu) {
      eligibleAllies.sort(
        (a, b) => (b.c.strength || 0) - (a.c.strength || 0) || (b.c.cost || 0) - (a.c.cost || 0)
      );
      const chosen = eligibleAllies[0];
      const nextCem = [
        ...updatedPlayer.cementerio.slice(0, chosen.index),
        ...updatedPlayer.cementerio.slice(chosen.index + 1),
      ];
      const nextCastillo = [...updatedPlayer.castillo, chosen.c].sort(() => Math.random() - 0.5);
      updatedPlayer = { ...updatedPlayer, cementerio: nextCem, castillo: nextCastillo };
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: `⚰️ Funeral para un Amigo (Rival): Elige a "${chosen.c.name}" de su Cementerio y lo baraja en su Mazo Castillo.`,
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '⚰️ Funeral para un Amigo: Selecciona un Aliado de tu Cementerio para barajarlo en tu Mazo Castillo.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingTutor: {
        sourceZone: 'cementerio',
        filterType: 'Aliado',
        destination: 'castillo_shuffle',
        maxCount: 1,
        reason: 'Funeral para un Amigo: Elige un Aliado de tu Cementerio y barájalo en tu Mazo Castillo.',
        cardName: card.name,
      },
    };
  }

  // Las Tres Hermanas (#36): Durante la Guerra de Talismanes y una vez por turno, paga 2 de oro para subir un aliado en juego a la mano de su dueño
  if (
    isLasTresHermanasCard(card) &&
    (isManual || Boolean(chosenOptionId?.startsWith('tres_hermanas_bounce::')))
  ) {
    if (!chosenOptionId) {
      if (getEligibleGoldCards(updatedPlayer.oroCards).length < 2) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Las Tres Hermanas" requiere pagar 2 de Oro sin restricción (tienes ${getEligibleGoldCards(updatedPlayer.oroCards).length}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const targets = getTresHermanasBounceTargets(updatedPlayer, updatedRival);
      if (targets.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Las Tres Hermanas: No hay Aliados en juego para devolver a la mano.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (isCpu) {
        const rivalTargets = targets.filter((t) => t.side === 'rival');
        if (rivalTargets.length === 0) {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: '⚠️ Las Tres Hermanas (Rival): No hay Aliados enemigos convenientes en juego.',
            abilityName: card.name,
            activatedSuccessfully: false,
          };
        }
        rivalTargets.sort((a, b) => b.ally.currentStrength - a.ally.currentStrength);
        const picked = rivalTargets[0];
        const res = resolveTresHermanasBounce(picked.optionId, updatedPlayer, updatedRival, {
          actorRole: casterRealOwner,
          rivalRole: oppRealOwner,
        });
        return {
          updatedPlayer: res.updatedActor,
          updatedRival: res.updatedRival,
          logMessage: res.logMessages.join(' '),
          sound: 'flick',
          abilityName: card.name,
          activatedSuccessfully: res.success,
          pendingDiscard: res.pendingDiscard,
          pendingChoice: res.pendingChoice,
        };
      }

      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '🧚‍♀️ Las Tres Hermanas: Elige cualquier Aliado en juego para devolverlo a la mano de su dueño (Coste: 2 Oro).',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'LAS TRES HERMANAS — ELEGIR ALIADO EN JUEGO',
          cardName: card.name,
          description:
            'Pagas 2 de Oro durante la Guerra de Talismanes. Elige un Aliado en juego para devolverlo a la mano de su dueño:',
          options: targets.map((t) => ({
            id: t.optionId,
            label: t.label,
            description: t.description,
            icon: t.side === 'rival' ? '🎯' : '🔄',
          })),
          invokingCard: card,
        },
      };
    }

    const res = resolveTresHermanasBounce(chosenOptionId, updatedPlayer, updatedRival, {
      actorRole: casterRealOwner,
      rivalRole: oppRealOwner,
    });
    return {
      updatedPlayer: res.updatedActor,
      updatedRival: res.updatedRival,
      logMessage: res.logMessages.join(' '),
      sound: 'flick',
      abilityName: card.name,
      activatedSuccessfully: res.success,
      pendingDiscard: res.pendingDiscard,
      pendingChoice: res.pendingChoice,
    };
  }

  // Mago Merlín (#30): En Guerra de Talismanes puedes pagar 3 de Oro para buscar un Talismán en tu Mazo Castillo o Cementerio y ponerlo en tu mano
  if (isMagoMerlinCard(card)) {
    if (!isManual && !chosenOptionId) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '🧙‍♂️ Mago Merlín entra en juego. Durante la Guerra de Talismanes puedes pagar 3 de Oro para buscar un Talismán en tu Mazo Castillo o Cementerio y ponerlo en tu mano.',
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    const merlinInst = [...updatedPlayer.lineaDefensa, ...(updatedPlayer.lineaAtaque || [])].find(
      (a) => (options?.instanceId && a.instanceId === options.instanceId) || a.card.id === card.id
    );
    if (merlinInst?.abilityNegatedThisTurn) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚖️ La habilidad de Mago Merlín está anulada hasta el final del turno.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    if (chosenOptionId?.startsWith('online_merlin_pick::')) {
      const res = resolveMagoMerlinPick(chosenOptionId, updatedPlayer, updatedRival);
      return {
        updatedPlayer: res.updatedActor,
        updatedRival: res.updatedRival,
        logMessage: res.logMessages.join(' '),
        sound: res.success ? 'flick' : 'shield',
        abilityName: card.name,
        activatedSuccessfully: res.success,
      };
    }

    if (getEligibleGoldCards(updatedPlayer.oroCards).length < 3) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Mago Merlín" requiere pagar 3 de Oro sin restricción (tienes ${getEligibleGoldCards(updatedPlayer.oroCards).length}).`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    const targets = getMagoMerlinTargets(updatedPlayer);
    if (targets.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚠️ Mago Merlín: No tienes ningún Talismán en tu Mazo Castillo ni en tu Cementerio.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    if (isCpu) {
      const picked = targets.sort((a, b) => (b.card.cost || 0) - (a.card.cost || 0))[0];
      const res = resolveMagoMerlinPick(picked.optionId, updatedPlayer, updatedRival);
      return {
        updatedPlayer: res.updatedActor,
        updatedRival: res.updatedRival,
        logMessage: res.logMessages.join(' '),
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: res.success,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage:
        '🧙‍♂️ Mago Merlín: Elige un Talismán de tu Mazo Castillo o Cementerio para ponerlo en tu mano (Coste: 3 Oro).',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingTutor: {
        sourceZone: 'both',
        filterType: 'Talismán',
        destination: 'mano',
        maxCount: 1,
        reason: 'Mago Merlín: Paga 3 de Oro y elige un Talismán de tu Mazo Castillo o Cementerio para ponerlo en tu mano.',
        cardName: card.name,
        payGoldCost: 3,
      },
    };
  }

  // Barco (#58): En tu fase de vigilia, si tienes a Merlín en juego, tus Faeries son imbloqueables hasta el final del turno
  if (isBarcoCard(card)) {
    if (isMerlinInPlay(updatedPlayer)) {
      updatedPlayer = recalculateContinuousAuras(
        {
          ...updatedPlayer,
          faeriesUnblockableThisTurn: true,
        },
        updatedRival
      );
      updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '⛵ Barco: Tienes a Merlín en juego. ¡Todos tus Aliados de raza Faerie se consideran imbloqueables hasta el final del turno!',
        sound: 'victory',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }
    return {
      updatedPlayer,
      updatedRival,
      logMessage:
        '⛵ Barco: No controlas a Merlín en juego, por lo que tus Aliados Faerie no ganan Imbloqueable.',
      sound: 'flick',
      abilityName: card.name,
      activatedSuccessfully: true,
    };
  }

  // Banshee (#105): Cuando entra en juego, puedes elegir un Aliado oponente para que no pueda atacar mientras Banshee esté en juego
  if (isBansheeCard(card)) {
    const bansheeId =
      options?.instanceId ||
      [...updatedPlayer.lineaDefensa, ...(updatedPlayer.lineaAtaque || [])].find(
        (a) => a.card.id === card.id && isBansheeCard(a.card)
      )?.instanceId ||
      card.id;

    if (chosenOptionId === 'banshee_skip') {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '👻 Banshee entra en juego sin seleccionar ningún Aliado rival.',
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (chosenOptionId?.startsWith('banshee_lock::')) {
      const parts = chosenOptionId.split('::');
      const lockSourceId = parts[1] || bansheeId;
      const targetId = parts.slice(2).join('::');
      const targetAlly = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].find(
        (a) => a.instanceId === targetId
      );
      if (!targetAlly || targetAlly.immuneToOpponentAllies) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '🛡️ Banshee: El Aliado seleccionado ya no es elegible o es inmune a habilidades de Aliados oponentes.',
          sound: 'shield',
          abilityName: card.name,
          activatedSuccessfully: true,
        };
      }
      updatedRival = {
        ...updatedRival,
        lineaDefensa: updatedRival.lineaDefensa.map((a) =>
          a.instanceId === targetId ? { ...a, bansheeLockedByInstanceId: lockSourceId } : a
        ),
        lineaAtaque: (updatedRival.lineaAtaque || []).map((a) =>
          a.instanceId === targetId ? { ...a, bansheeLockedByInstanceId: lockSourceId } : a
        ),
      };
      updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
      updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `👻 Banshee: "${targetAlly.card.name}" no podrá ser declarado atacante mientras Banshee esté en juego.`,
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    const eligibleRival = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].filter(
      (a) => !a.immuneToOpponentAllies
    );
    if (eligibleRival.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '👻 Banshee entra en juego (no hay Aliados oponentes elegibles para inhabilitar).',
        sound: 'summon',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (isCpu) {
      const preferred = [...eligibleRival]
        .filter((a) => !a.bansheeLockedByInstanceId)
        .sort((a, b) => b.currentStrength - a.currentStrength)[0] ||
        [...eligibleRival].sort((a, b) => b.currentStrength - a.currentStrength)[0];
      updatedRival = {
        ...updatedRival,
        lineaDefensa: updatedRival.lineaDefensa.map((a) =>
          a.instanceId === preferred.instanceId ? { ...a, bansheeLockedByInstanceId: bansheeId } : a
        ),
        lineaAtaque: (updatedRival.lineaAtaque || []).map((a) =>
          a.instanceId === preferred.instanceId ? { ...a, bansheeLockedByInstanceId: bansheeId } : a
        ),
      };
      updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
      updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `👻 Banshee (Rival): Elige a tu "${preferred.card.name}" — no podrá ser declarado atacante mientras Banshee esté en juego.`,
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '👻 Banshee entra en juego: Puedes elegir un Aliado oponente para impedir que ataque mientras Banshee siga en juego.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '👻 BANSHEE — IMPEDIR ATAQUE',
        cardName: card.name,
        description:
          'Cuando entra en juego, puedes elegir un Aliado oponente para que no pueda ser declarado atacante mientras Banshee esté en juego:',
        options: [
          ...eligibleRival.map((a) => ({
            id: `banshee_lock::${bansheeId}::${a.instanceId}`,
            label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
            description: `Impedir que "${a.card.name}" ataque mientras Banshee permanezca en juego.`,
            icon: '👻',
          })),
          {
            id: 'banshee_skip',
            label: 'No elegir ningún Aliado (Omitir)',
            description: 'Banshee entra en juego sin seleccionar objetivo.',
            icon: '⏭️',
          },
        ],
        invokingCard: card,
      },
    };
  }

  // El Juez (#198): En tu fase de vigilia, elige un Aliado oponente para que pierda su habilidad hasta el final del turno
  if (isElJuezCard(card)) {
    const eligibleRival = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].filter(
      (a) => !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (eligibleRival.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚖️ El Juez: El oponente no tiene Aliados afectables por Talismanes en juego.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (chosenOptionId?.startsWith('el_juez_pick::') || isCpu) {
      const chosenId = chosenOptionId?.startsWith('el_juez_pick::')
        ? chosenOptionId.slice('el_juez_pick::'.length)
        : (
            [...eligibleRival]
              .filter((a) => !a.abilityNegatedThisTurn)
              .sort((a, b) => {
                const aScore = (a.card.ability ? 20 : 0) + a.currentStrength;
                const bScore = (b.card.ability ? 20 : 0) + b.currentStrength;
                return bScore - aScore;
              })[0] || eligibleRival[0]
          ).instanceId;

      const target = eligibleRival.find((a) => a.instanceId === chosenId) || eligibleRival[0];
      updatedRival = {
        ...updatedRival,
        lineaDefensa: updatedRival.lineaDefensa.map((a) =>
          a.instanceId === target.instanceId ? { ...a, abilityNegatedThisTurn: true } : a
        ),
        lineaAtaque: (updatedRival.lineaAtaque || []).map((a) =>
          a.instanceId === target.instanceId ? { ...a, abilityNegatedThisTurn: true } : a
        ),
      };
      updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
      updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚖️ El Juez: "${target.card.name}" pierde su habilidad hasta el final del turno.`,
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '⚖️ El Juez: Elige un Aliado oponente para que pierda su habilidad hasta el final del turno.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '⚖️ EL JUEZ — ANULAR HABILIDAD',
        cardName: card.name,
        description:
          'Elige un Aliado oponente para que pierda su habilidad hasta el final del turno:',
        options: eligibleRival.map((a) => ({
          id: `el_juez_pick::${a.instanceId}`,
          label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
          description: a.card.ability
            ? `Habilidad actual: ${a.card.ability}`
            : 'Sin habilidad impresa (anula efectos de texto propios hasta fin de turno).',
          icon: '⚖️',
        })),
        invokingCard: card,
      },
    };
  }

  // Transmutación (#45): En tu fase de vigilia y hasta el final del turno, todos tus Tótem se consideran Aliados
  // con fuerza igual a su coste, y todos los Tótem en juego pierden su habilidad hasta el final del turno.
  if (isTransmutacionCard(card)) {
    const playerTotems = updatedPlayer.lineaApoyo.filter((s) => s.card.type === 'Tótem');
    const remainingSupports = updatedPlayer.lineaApoyo.filter((s) => s.card.type !== 'Tótem');
    const transmutedAllies: AllyInPlay[] = playerTotems.map((sup) => ({
      instanceId: sup.instanceId,
      card: sup.card,
      baseStrength: sup.card.cost || 0,
      currentStrength: sup.card.cost || 0,
      exhausted: false,
      canAttack: true,
      attachedWeapons: [],
      abilityNegatedThisTurn: true,
      isTransmutedTotem: true,
      originalSupportDeclaredType: sup.declaredCardType,
    }));

    const rivalHadTotems = updatedRival.lineaApoyo.some((s) => s.card.type === 'Tótem');

    updatedPlayer = {
      ...updatedPlayer,
      lineaApoyo: remainingSupports,
      lineaDefensa: [...updatedPlayer.lineaDefensa, ...transmutedAllies],
    };
    updatedRival = {
      ...updatedRival,
      lineaApoyo: updatedRival.lineaApoyo.map((s) =>
        s.card.type === 'Tótem' ? { ...s, abilityNegatedThisTurn: true } : s
      ),
      lineaDefensa: updatedRival.lineaDefensa.map((a) =>
        a.isTransmutedTotem ? { ...a, abilityNegatedThisTurn: true } : a
      ),
      lineaAtaque: (updatedRival.lineaAtaque || []).map((a) =>
        a.isTransmutedTotem ? { ...a, abilityNegatedThisTurn: true } : a
      ),
    };

    updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
    updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);

    return {
      updatedPlayer,
      updatedRival,
      logMessage:
        transmutedAllies.length > 0
          ? `🔮 Transmutación: ¡${transmutedAllies.length} Tótem(s) (${transmutedAllies
              .map((a) => `"${a.card.name}" ${a.currentStrength} F`)
              .join(', ')}) se convierten en Aliados atacantes en tu Línea de Defensa y todos los Tótems pierden su habilidad hasta el final del turno!`
          : rivalHadTotems
          ? '🔮 Transmutación: Todos los Tótems en juego pierden su habilidad hasta el final del turno.'
          : '🔮 Transmutación: No había Tótems activos en tu Línea de Apoyo.',
      sound: 'victory',
      abilityName: card.name,
      activatedSuccessfully: true,
    };
  }

  // Favor de la Corte (#127): Elige una carta oponente y devuélvela a su mano. No afecta oros.
  if (isFavorDeLaCorteCard(card)) {
    const targets = getFavorDeLaCorteTargets(updatedRival);
    if (targets.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '📜 Favor de la Corte: El oponente no tiene cartas no-Oro afectables en juego.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (chosenOptionId?.startsWith('favor_corte::') || isCpu) {
      const pickedOptId = chosenOptionId?.startsWith('favor_corte::')
        ? chosenOptionId
        : (
            [...targets].sort((a, b) => {
              const scoreA = a.ally ? a.ally.currentStrength * 10 : a.card.cost * 5;
              const scoreB = b.ally ? b.ally.currentStrength * 10 : b.card.cost * 5;
              return scoreB - scoreA;
            })[0] || targets[0]
          ).optionId;
      const bounceRes = resolveFavorDeLaCorteBounce(pickedOptId, updatedPlayer, updatedRival, {
        actorRole: casterRealOwner,
        rivalRole: oppRealOwner,
        treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
      });
      return {
        updatedPlayer: bounceRes.updatedActor,
        updatedRival: bounceRes.updatedRival,
        logMessage: bounceRes.logMessages.join(' '),
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: bounceRes.success,
        pendingDiscard: bounceRes.pendingDiscard,
        pendingChoice: bounceRes.pendingChoice,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '📜 Favor de la Corte: Elige una carta oponente (que no sea Oro) para devolverla a su mano.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '📜 FAVOR DE LA CORTE — SUBIR CARTA OPONENTE',
        cardName: card.name,
        description:
          'Elige una carta en juego de tu oponente (Aliado, Tótem o Arma — no afecta Oros) para devolverla a la mano de su dueño:',
        options: targets.map((t) => ({
          id: t.optionId,
          label: t.label,
          description: t.description,
          icon: t.kind === 'ally' ? '⚔️' : t.kind === 'attachedWeapon' ? '🗡️' : '🗿',
        })),
        invokingCard: card,
      },
    };
  }

  // Nombrado Caballero (#119): Tus Aliados son Caballeros hasta el final del turno
  if (isNombradoCaballeroCard(card)) {
    updatedPlayer = recalculateContinuousAuras(
      { ...updatedPlayer, allAlliesAreCaballerosThisTurn: true },
      updatedRival
    );
    updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
    return {
      updatedPlayer,
      updatedRival,
      logMessage:
        '🛡️ Nombrado Caballero: Todos tus Aliados en juego se consideran de raza Caballero hasta el final del turno.',
      sound: 'shield',
      abilityName: card.name,
      activatedSuccessfully: true,
    };
  }

  if (isElJuicioDeDiosCard(card)) {
    // Handle sequential choice option if invoked via executeCardOnPlayAbility
    if (chosenOptionId && (chosenOptionId.startsWith('juicio_self_pick::') || chosenOptionId.startsWith('juicio_rival_pick::'))) {
      const parts = chosenOptionId.split('::');
      const isRivalMode = chosenOptionId.startsWith('juicio_rival_pick::');
      const remaining = Number(parts[1]) || 1;
      const targetId = parts.slice(2).join('::');

      // Human owner state is updatedPlayer (if self) or updatedRival (if rival mode)
      const ownerState = isRivalMode ? updatedRival : updatedPlayer;
      const otherState = isRivalMode ? updatedPlayer : updatedRival;
      const destroyRes = destroyJuicioDeDiosTarget(targetId, ownerState, otherState);
      if (destroyRes.destroyedWasWyvern) {
        banishSourceCardForWyvern = true;
      }
      if (isRivalMode) {
        updatedRival = destroyRes.updatedOwner;
        updatedPlayer = destroyRes.updatedRival;
      } else {
        updatedPlayer = destroyRes.updatedOwner;
        updatedRival = destroyRes.updatedRival;
      }
      if (destroyRes.saveCandidate) {
        destroyedCardsForSave.push(destroyRes.saveCandidate);
      }
      if (destroyRes.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
        pendingTopCastilloReorder = destroyRes.pendingTopCastilloReorder;
      }
      const logs: string[] = [];
      if (destroyRes.destroyedCard) {
        logs.push(`⚖️ El Juicio de Dios: Destruyes "${destroyRes.destroyedCard.name}".`);
      }
      if (destroyRes.logMessages.length > 0) logs.push(...destroyRes.logMessages);

      if (remaining > 1) {
        const nextOwner = isRivalMode ? updatedRival : updatedPlayer;
        const nextTargets = getJuicioDeDiosTargets(nextOwner);
        if (nextTargets.length === 1) {
          const autoSecond = destroyJuicioDeDiosTarget(
            nextTargets[0].id,
            nextOwner,
            isRivalMode ? updatedPlayer : updatedRival
          );
          if (autoSecond.destroyedWasWyvern) {
            banishSourceCardForWyvern = true;
          }
          if (isRivalMode) {
            updatedRival = autoSecond.updatedOwner;
            updatedPlayer = autoSecond.updatedRival;
          } else {
            updatedPlayer = autoSecond.updatedOwner;
            updatedRival = autoSecond.updatedRival;
          }
          if (autoSecond.saveCandidate) {
            destroyedCardsForSave.push(autoSecond.saveCandidate);
          }
          if (autoSecond.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
            pendingTopCastilloReorder = autoSecond.pendingTopCastilloReorder;
          }
          if (autoSecond.destroyedCard) {
            logs.push(`⚖️ El Juicio de Dios: También se destruye "${autoSecond.destroyedCard.name}".`);
          }
          if (autoSecond.logMessages.length > 0) logs.push(...autoSecond.logMessages);
        }
        if (banishSourceCardForWyvern) {
          const wyvBan = banishCardThatDestroyedWyvern({
            destroyerKind: 'card',
            destroyerCard: card,
            destroyerOwnerState: updatedPlayer,
            otherState: updatedRival,
            treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
          });
          updatedPlayer = wyvBan.updatedOwner;
          updatedRival = wyvBan.updatedOther;
          if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
        }
        if (nextTargets.length > 1) {
          const prefix = isRivalMode ? 'juicio_rival_pick' : 'juicio_self_pick';
          return {
            updatedPlayer,
            updatedRival,
            logMessage: logs.join(' '),
            sound: 'damage',
            abilityName: card.name,
            activatedSuccessfully: true,
            destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
            pendingTopCastilloReorder,
            banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
            pendingChoice: {
              title: '⚖️ EL JUICIO DE DIOS (2/2) — ELIGE TU SEGUNDA CARTA A DESTRUIR',
              cardName: card.name,
              description:
                'Debes destruir tu segunda carta no-Oro en juego a elección (no afecta Oros):',
              options: nextTargets.map((t) => ({
                id: `${prefix}::1::${t.id}`,
                label: `${t.card.name} (${t.zoneLabel})`,
                description: t.description,
                icon: t.kind === 'ally' ? '⚔️' : t.kind === 'attachedWeapon' ? '🗡️' : '🗿',
              })),
              invokingCard: card,
            },
          };
        }
      }

      if (banishSourceCardForWyvern) {
        const wyvBan = banishCardThatDestroyedWyvern({
          destroyerKind: 'card',
          destroyerCard: card,
          destroyerOwnerState: updatedPlayer,
          otherState: updatedRival,
          treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
        });
        updatedPlayer = wyvBan.updatedOwner;
        updatedRival = wyvBan.updatedOther;
        if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
      }

      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: logs.join(' ') || '⚖️ El Juicio de Dios resuelto.',
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
        pendingTopCastilloReorder,
        banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      };
    }

    // Initial play resolution for Solo (or generic fallback):
    const logs: string[] = [];
    // Step 1: CPU destroys up to 2 lowest-value non-Gold cards in play
    const cpuSide = isCpu ? updatedPlayer : updatedRival;
    const humanSide = isCpu ? updatedRival : updatedPlayer;
    const cpuRes = autoDestroyJuicioDeDiosForCpu(cpuSide, humanSide, 2);
    if (cpuRes.destroyedWyvern) {
      banishSourceCardForWyvern = true;
    }
    if (isCpu) {
      updatedPlayer = cpuRes.updatedCpu;
      updatedRival = cpuRes.updatedPlayer;
    } else {
      updatedRival = cpuRes.updatedCpu;
      updatedPlayer = cpuRes.updatedPlayer;
    }
    if (cpuRes.saveCandidates.length > 0) {
      destroyedCardsForSave.push(...cpuRes.saveCandidates);
    }
    if (cpuRes.destroyedCards.length > 0) {
      logs.push(
        `⚖️ El Juicio de Dios (Rival): El Rival destruye ${cpuRes.destroyedCards.map((c) => `"${c.name}"`).join(' y ')}.`
      );
    } else {
      logs.push('⚖️ El Juicio de Dios (Rival): El Rival no tiene cartas no-Oro en juego para destruir.');
    }
    if (cpuRes.logMessages.length > 0) logs.push(...cpuRes.logMessages);

    // Step 2: Human side destroys 2 non-Gold cards of their choice (auto if <= 2 eligible)
    const curHuman = isCpu ? updatedRival : updatedPlayer;
    const curCpu = isCpu ? updatedPlayer : updatedRival;
    const humanTargets = getJuicioDeDiosTargets(curHuman);

    if (humanTargets.length === 0) {
      logs.push('⚖️ El Juicio de Dios (Tú): No tienes cartas no-Oro en juego para destruir.');
      if (banishSourceCardForWyvern) {
        const wyvBan = banishCardThatDestroyedWyvern({
          destroyerKind: 'card',
          destroyerCard: card,
          destroyerOwnerState: updatedPlayer,
          otherState: updatedRival,
          treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
        });
        updatedPlayer = wyvBan.updatedOwner;
        updatedRival = wyvBan.updatedOther;
        if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
      }
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: logs.join(' '),
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
        pendingTopCastilloReorder,
        banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      };
    }

    if (humanTargets.length <= 2) {
      let nextH = curHuman;
      let nextC = curCpu;
      const destroyedNames: string[] = [];
      for (const t of humanTargets) {
        const res = destroyJuicioDeDiosTarget(t.id, nextH, nextC);
        nextH = res.updatedOwner;
        nextC = res.updatedRival;
        if (res.destroyedWasWyvern) banishSourceCardForWyvern = true;
        if (res.destroyedCard) destroyedNames.push(`"${res.destroyedCard.name}"`);
        if (res.saveCandidate) destroyedCardsForSave.push(res.saveCandidate);
        if (res.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
          pendingTopCastilloReorder = res.pendingTopCastilloReorder;
        }
        if (res.logMessages.length > 0) logs.push(...res.logMessages);
      }
      if (isCpu) {
        updatedRival = nextH;
        updatedPlayer = nextC;
      } else {
        updatedPlayer = nextH;
        updatedRival = nextC;
      }
      logs.push(
        `⚖️ El Juicio de Dios (Tú): Se destruyen tus única(s) ${destroyedNames.length} carta(s) no-Oro en juego (${destroyedNames.join(' y ')}).`
      );
      if (banishSourceCardForWyvern) {
        const wyvBan = banishCardThatDestroyedWyvern({
          destroyerKind: 'card',
          destroyerCard: card,
          destroyerOwnerState: updatedPlayer,
          otherState: updatedRival,
          treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
        });
        updatedPlayer = wyvBan.updatedOwner;
        updatedRival = wyvBan.updatedOther;
        if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
      }
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: logs.join(' '),
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
        pendingTopCastilloReorder,
        banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      };
    }

    if (banishSourceCardForWyvern) {
      const wyvBan = banishCardThatDestroyedWyvern({
        destroyerKind: 'card',
        destroyerCard: card,
        destroyerOwnerState: updatedPlayer,
        otherState: updatedRival,
        treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
      });
      updatedPlayer = wyvBan.updatedOwner;
      updatedRival = wyvBan.updatedOther;
      if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
    }

    const prefix = isCpu ? 'juicio_rival_pick' : 'juicio_self_pick';
    return {
      updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
      updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
      logMessage: logs.join(' '),
      sound: 'damage',
      abilityName: card.name,
      activatedSuccessfully: true,
      destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
      pendingTopCastilloReorder,
      banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      pendingChoice: {
        title: '⚖️ EL JUICIO DE DIOS (1/2) — ELIGE 2 CARTAS EN JUEGO A DESTRUIR',
        cardName: card.name,
        description:
          'Ambos jugadores deben destruir 2 cartas en juego de su posesión (no afecta a los Oros). Elige tu primera carta a destruir:',
        options: humanTargets.map((t) => ({
          id: `${prefix}::2::${t.id}`,
          label: `${t.card.name} (${t.zoneLabel})`,
          description: t.description,
          icon: t.kind === 'ally' ? '⚔️' : t.kind === 'attachedWeapon' ? '🗡️' : '🗿',
        })),
        invokingCard: card,
      },
    };
  }

  // Tótem Celta type choice follow-up (when resolved via executeCardOnPlayAbility)
  if (isTotemCeltaCard(card) && chosenOptionId?.startsWith('totem_celta_type::')) {
    const res = resolveTotemCeltaTypeChoice(chosenOptionId, updatedPlayer);
    return {
      updatedPlayer: res.updatedController,
      updatedRival,
      logMessage: res.logMessage || '🗿 Tótem Celta configurado.',
      sound: 'shield',
      abilityName: card.name,
      activatedSuccessfully: Boolean(res.chosenType),
    };
  }

  // Yermo (#195): Sube a la mano un Aliado oponente que porte un arma.
  if (isYermoCard(card)) {
    const targets = getYermoTargets(updatedRival);
    if (targets.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🏜️ Yermo: El oponente no tiene Aliados afectables que porten al menos un Arma.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (chosenOptionId?.startsWith('yermo_pick::') || isCpu) {
      const pickedOptId = chosenOptionId?.startsWith('yermo_pick::')
        ? chosenOptionId
        : (
            [...targets].sort((a, b) => {
              const aScore = a.ally.currentStrength * 10 + (a.ally.attachedWeapons?.length || 0) * 6;
              const bScore = b.ally.currentStrength * 10 + (b.ally.attachedWeapons?.length || 0) * 6;
              return bScore - aScore;
            })[0] || targets[0]
          ).optionId;
      const bounceRes = resolveYermoBounce(pickedOptId, updatedPlayer, updatedRival, {
        actorRole: casterRealOwner,
        rivalRole: oppRealOwner,
        treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
      });
      return {
        updatedPlayer: bounceRes.updatedActor,
        updatedRival: bounceRes.updatedRival,
        logMessage: bounceRes.logMessages.join(' '),
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: bounceRes.success,
        pendingDiscard: bounceRes.pendingDiscard,
        pendingChoice: bounceRes.pendingChoice,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '🏜️ Yermo: Elige un Aliado oponente que porte un Arma para devolverlo a la mano de su dueño.',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '🏜️ YERMO — SUBIR ALIADO ARMADO',
        cardName: card.name,
        description:
          'Elige un Aliado oponente que porte al menos un Arma para devolverlo a la mano de su dueño:',
        options: targets.map((t) => ({
          id: t.optionId,
          label: t.label,
          description: t.description,
          icon: '🏜️',
        })),
        invokingCard: card,
      },
    };
  }

  // Talismán Celta (#192): Tu oponente debe destruir un Aliado a su elección.
  if (isTalismanCeltaCard(card)) {
    const victimTargets = getTalismanCeltaTargets(updatedRival);
    if (victimTargets.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🪨 Talismán Celta: El oponente no tiene Aliados afectables en juego para destruir.',
        sound: 'shield',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    // Choice picked by opponent (or CPU choosing its own lowest-value ally)
    if (chosenOptionId?.startsWith('talisman_celta_pick::') || !isCpu) {
      let chosenTarget = victimTargets[0];
      if (chosenOptionId?.startsWith('talisman_celta_pick::')) {
        const allyId = chosenOptionId.slice('talisman_celta_pick::'.length);
        chosenTarget = victimTargets.find((t) => t.ally.instanceId === allyId) || victimTargets[0];
      } else {
        // Solo: Player played Talismán Celta -> CPU chooses its own lowest-value Ally
        chosenTarget = [...victimTargets].sort((a, b) => a.score - b.score)[0] || victimTargets[0];
      }

      const dRes = destroyTalismanCeltaTarget(
        chosenTarget.ally.instanceId,
        updatedRival,
        updatedPlayer,
        options?.isOnlineMultiplayer ? (oppRealOwner as 'host' | 'guest') : undefined,
        { talismansBlocked: options?.talismansBlocked }
      );
      updatedRival = dRes.updatedOwner;
      updatedPlayer = dRes.updatedCaster;
      if (dRes.destroyedWasWyvern) {
        banishSourceCardForWyvern = true;
      }
      if (dRes.saveCandidate) {
        destroyedCardsForSave.push(dRes.saveCandidate);
      }
      if (dRes.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
        pendingTopCastilloReorder = dRes.pendingTopCastilloReorder;
      }

      const logs: string[] = [];
      if (dRes.destroyedCard) {
        logs.push(
          isCpu
            ? `🪨 Talismán Celta (Rival): Destruiste a tu "${dRes.destroyedCard.name}".`
            : `🪨 Talismán Celta: El Rival elige destruir a su "${dRes.destroyedCard.name}".`
        );
      }
      if (dRes.logMessages.length > 0) logs.push(...dRes.logMessages);

      if (banishSourceCardForWyvern) {
        const wyvBan = banishCardThatDestroyedWyvern({
          destroyerKind: 'card',
          destroyerCard: card,
          destroyerOwnerState: updatedPlayer,
          otherState: updatedRival,
          treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
        });
        updatedPlayer = wyvBan.updatedOwner;
        updatedRival = wyvBan.updatedOther;
        if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
      }

      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: logs.join(' '),
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
        pendingTopCastilloReorder,
        banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      };
    }

    // CPU played Talismán Celta -> Human Player must choose 1 of their own Allies
    if (victimTargets.length === 1) {
      const sole = victimTargets[0];
      const dRes = destroyTalismanCeltaTarget(
        sole.ally.instanceId,
        updatedRival,
        updatedPlayer,
        options?.isOnlineMultiplayer ? (oppRealOwner as 'host' | 'guest') : undefined,
        { talismansBlocked: options?.talismansBlocked }
      );
      updatedRival = dRes.updatedOwner;
      updatedPlayer = dRes.updatedCaster;
      if (dRes.destroyedWasWyvern) banishSourceCardForWyvern = true;
      if (dRes.saveCandidate) destroyedCardsForSave.push(dRes.saveCandidate);
      if (dRes.pendingTopCastilloReorder && !pendingTopCastilloReorder) {
        pendingTopCastilloReorder = dRes.pendingTopCastilloReorder;
      }
      const logs = [
        `🪨 Talismán Celta (Rival): Se destruye tu único Aliado afectable en juego ("${sole.ally.card.name}").`,
        ...dRes.logMessages,
      ];
      if (banishSourceCardForWyvern) {
        const wyvBan = banishCardThatDestroyedWyvern({
          destroyerKind: 'card',
          destroyerCard: card,
          destroyerOwnerState: updatedPlayer,
          otherState: updatedRival,
          treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
        });
        updatedPlayer = wyvBan.updatedOwner;
        updatedRival = wyvBan.updatedOther;
        if (wyvBan.logMessages.length > 0) logs.push(...wyvBan.logMessages);
      }
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: logs.join(' '),
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
        destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
        pendingTopCastilloReorder,
        banishSourceCardForWyvern: banishSourceCardForWyvern || undefined,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: '🪨 Talismán Celta (Rival): Debes elegir uno de tus Aliados en juego para destruirlo.',
      sound: 'damage',
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: '🪨 TALISMÁN CELTA — DESTRUYE UNO DE TUS ALIADOS',
        cardName: card.name,
        description:
          'El oponente jugó Talismán Celta. Debes elegir uno de tus Aliados en juego para destruirlo:',
        options: victimTargets.map((t) => ({
          id: `talisman_celta_pick::${t.ally.instanceId}`,
          label: `${t.ally.card.name} (${t.ally.currentStrength} F · ${t.zoneLabel})`,
          description: `Destruir a "${t.ally.card.name}"${t.ally.attachedWeapons?.length ? ` y enviar sus ${t.ally.attachedWeapons.length} arma(s) al Cementerio` : ''}.`,
          icon: '💀',
        })),
        invokingCard: card,
      },
    };
  }

  // San Jorge y el Dragón (#114): Un Aliado a elección gana +1 F por cada Aliado raza Dragón oponente, hasta el final del turno.
  if (isSanJorgeYElDragonCard(card)) {
    const dragonCount = countOpponentDragonsInPlay(updatedRival);
    const targets = getSanJorgeYElDragonTargets(updatedPlayer, updatedRival, {
      includeRivalFallback: !isCpu,
    });

    if (targets.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🐉 San Jorge y el Dragón: No hay Aliados afectables en juego para recibir el bono.',
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    if (chosenOptionId?.startsWith('san_jorge_pick::') || isCpu || dragonCount === 0 || targets.length === 1) {
      const targetId = chosenOptionId?.startsWith('san_jorge_pick::')
        ? chosenOptionId.slice('san_jorge_pick::'.length)
        : ([...targets].sort((a, b) => b.ally.currentStrength - a.ally.currentStrength)[0] || targets[0]).ally
            .instanceId;

      const picked = targets.find((t) => t.ally.instanceId === targetId) || targets[0];
      if (dragonCount === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `🐉 San Jorge y el Dragón: El oponente no controla Aliados de raza Dragón en juego (+0 a la Fuerza para "${picked.ally.card.name}").`,
          sound: 'flick',
          abilityName: card.name,
          activatedSuccessfully: true,
        };
      }

      const applyBuff = (a: AllyInPlay, ownerTag: 'player' | 'cpu'): AllyInPlay => {
        if (a.instanceId !== picked.ally.instanceId) return a;
        const prevF = a.currentStrength;
        const newF = prevF + dragonCount;
        abilityLogger.logStrengthModification({
          sourceCardName: card.name,
          sourceType: 'Talismán',
          targetAlly: a,
          targetOwner: ownerTag,
          changeType: 'buff',
          amount: dragonCount,
          isPermanent: false,
          previousStrength: prevF,
          newStrength: newF,
          reason: `San Jorge y el Dragón (+1 F por cada uno de los ${dragonCount} Dragón(es) oponente(s)).`,
        });
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + dragonCount,
          currentStrength: newF,
        };
      };

      if (picked.owner === 'player') {
        const ownerTag: 'player' | 'cpu' = isCpu ? 'cpu' : 'player';
        updatedPlayer = {
          ...updatedPlayer,
          lineaDefensa: updatedPlayer.lineaDefensa.map((a) => applyBuff(a, ownerTag)),
          lineaAtaque: (updatedPlayer.lineaAtaque || []).map((a) => applyBuff(a, ownerTag)),
        };
      } else {
        const ownerTag: 'player' | 'cpu' = isCpu ? 'player' : 'cpu';
        updatedRival = {
          ...updatedRival,
          lineaDefensa: updatedRival.lineaDefensa.map((a) => applyBuff(a, ownerTag)),
          lineaAtaque: (updatedRival.lineaAtaque || []).map((a) => applyBuff(a, ownerTag)),
        };
      }

      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: `🐉 San Jorge y el Dragón: "${picked.ally.card.name}" gana +${dragonCount} a la Fuerza hasta el final del turno (${dragonCount} Dragón/es rival/es en juego).`,
        sound: 'victory',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }

    return {
      updatedPlayer,
      updatedRival,
      logMessage: `🐉 San Jorge y el Dragón: Elige un Aliado para que gane +${dragonCount} a la Fuerza hasta el final del turno.`,
      abilityName: card.name,
      activatedSuccessfully: true,
      pendingChoice: {
        title: `🐉 SAN JORGE Y EL DRAGÓN (+${dragonCount} F)`,
        cardName: card.name,
        description: `El oponente controla ${dragonCount} Aliado(s) de raza Dragón. Elige qué Aliado ganará +${dragonCount} a la Fuerza hasta el final del turno:`,
        options: targets.map((t) => ({
          id: t.optionId,
          label: `${t.ally.card.name} (${t.ally.currentStrength} F → ${t.ally.currentStrength + dragonCount} F)`,
          description: `${t.zoneLabel} · Raza: ${t.ally.card.race || 'Sin Raza'}.`,
          icon: '🐉',
        })),
        invokingCard: card,
      },
    };
  }

  // =========================================================================
  // 1. DECISION / CHOICE ABILITIES (User Decision Modal)
  // =========================================================================

  // Dragón de Plata: 3 opciones con distinto coste de Oro en Vigilia
  const isDragonDePlata =
    cardNameUpper.includes('DRAGON DE PLATA') ||
    cardNameUpper.includes('DRAGÓN DE PLATA') ||
    cardNameUpper.includes('DRAGON DE LA PLATA') ||
    cardNameUpper.includes('DRAGÓN DE LA PLATA') ||
    (abilityText.includes('dragón de plata') && abilityText.includes('fase de vigilia')) ||
    (abilityText.includes('dragon de plata') && abilityText.includes('fase de vigilia'));

  if (isDragonDePlata && (isManual || chosenOptionId || isCpu)) {
    if (!chosenOptionId && !isCpu) {
      if (updatedPlayer.reservaOro < 1) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Dragón de Plata" requiere al menos 1 de Oro en Reserva para activar cualquiera de sus opciones (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }

      return {
        updatedPlayer,
        updatedRival,
        logMessage: 'Dragón de Plata: Selecciona la opción a activar en tu Fase de Vigilia.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'DRAGÓN DE PLATA',
          cardName: card.name,
          description: `Elige una de las 3 opciones de pago en tu Fase de Vigilia (Tienes ${updatedPlayer.reservaOro} Oro en Reserva):`,
          options: [
            {
              id: 'plata_opt_1',
              label: 'Pagar 1 Oro: Robar 1 carta',
              description: 'Paga 1 de Oro de tu Reserva para robar 1 carta de tu Mazo Castillo a tu mano.',
              icon: '🪙',
            },
            {
              id: 'plata_opt_2',
              label: 'Pagar 2 Oros: Rival bota 1 carta',
              description: 'Paga 2 de Oro de tu Reserva para que tu oponente bote 1 carta de su Mazo Castillo al Cementerio.',
              icon: '💥',
            },
            {
              id: 'plata_opt_3',
              label: 'Pagar 3 Oros: Rival bota 2 cartas',
              description: 'Paga 3 de Oro de tu Reserva para que tu oponente bote 2 cartas de su Mazo Castillo al Cementerio.',
              icon: '⚡',
            },
          ],
          invokingCard: card,
        },
      };
    }

    const choice =
      chosenOptionId ||
      (updatedPlayer.reservaOro >= 3
        ? 'plata_opt_3'
        : updatedPlayer.reservaOro >= 2
        ? 'plata_opt_2'
        : 'plata_opt_1');

    if (choice === 'plata_opt_1') {
      if (!payGold(1)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: La opción 1 de "Dragón de Plata" requiere pagar 1 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
      updatedPlayer = withDraw;
      const drawnNames = drawn.map((c) => `"${c.name}"`).join(', ');
      const finalLog = `🪙 Pagas 1 Oro con "Dragón de Plata": Robas 1 carta${drawnNames ? ` (${drawnNames})` : ''}.`;
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: finalLog,
        sound: 'flick',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    } else if (choice === 'plata_opt_2') {
      if (!payGold(2)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: La opción 2 de "Dragón de Plata" requiere pagar 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const millCount = Math.min(1, updatedRival.castillo.length);
      const milled = updatedRival.castillo.slice(0, millCount);
      updatedRival.castillo = updatedRival.castillo.slice(millCount);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
      const milledNames = milled.map((c) => `"${c.name}"`).join(', ');
      const finalLog = `💥 Pagas 2 Oros con "Dragón de Plata": Tu oponente bota 1 carta de su Mazo Castillo${milledNames ? ` (${milledNames})` : ''} al Cementerio.`;
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: finalLog,
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    } else if (choice === 'plata_opt_3') {
      if (!payGold(3)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: La opción 3 de "Dragón de Plata" requiere pagar 3 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const millCount = Math.min(2, updatedRival.castillo.length);
      const milled = updatedRival.castillo.slice(0, millCount);
      updatedRival.castillo = updatedRival.castillo.slice(millCount);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
      const milledNames = milled.map((c) => `"${c.name}"`).join(', ');
      const finalLog = `⚡ Pagas 3 Oros con "Dragón de Plata": Tu oponente bota ${millCount} cartas de su Mazo Castillo${milledNames ? ` (${milledNames})` : ''} al Cementerio.`;
      return {
        updatedPlayer: recalculateContinuousAuras(updatedPlayer, updatedRival),
        updatedRival: recalculateContinuousAuras(updatedRival, updatedPlayer),
        logMessage: finalLog,
        sound: 'damage',
        abilityName: card.name,
        activatedSuccessfully: true,
      };
    }
  }

  // A. Misil Mágico: Elige entre robar 2 cartas o que un Aliado gane +2 Fuerza
  if (cardNameUpper.includes('MISIL MAGICO') || (abilityText.includes('misil') && abilityText.includes('elige entre robar 2'))) {
    if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `Misil Mágico: Selecciona qué efecto deseas activar.`,
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'MISIL MÁGICO',
          cardName: card.name,
          description: 'Elige uno de los siguientes efectos para aplicar:',
          options: [
            { id: 'draw_2', label: 'Robar 2 cartas', description: 'Roba 2 cartas de tu Mazo Castillo a tu mano.', icon: '🎴' },
            { id: 'buff_2', label: 'Ganar +2 a la Fuerza', description: 'Tus Aliados en juego ganan +2 a la fuerza hasta el final del turno.', icon: '⚔️' },
          ],
          invokingCard: card,
        },
      };
    }

    const choice = chosenOptionId || (updatedPlayer.mano.length < 3 ? 'draw_2' : 'buff_2');
    if (choice === 'draw_2') {
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 2);
      updatedPlayer = withDraw;
      logClauses.push(`Misil Mágico: Robas 2 cartas (${drawn.map((c) => c.name).join(', ')}).`);
      sound = 'flick';
    } else {
      const applyMisilBuff = (a: AllyInPlay): AllyInPlay => {
        if (isTalismanCard && isAllyImmuneToTalismans(a, updatedPlayer)) {
          return a;
        }
        const prevF = a.currentStrength;
        const newF = a.currentStrength + 2;
        abilityLogger.logStrengthModification({
          sourceCardName: 'Misil Mágico',
          sourceType: 'Talismán',
          targetAlly: a,
          targetOwner: isCpu ? 'cpu' : 'player',
          changeType: 'buff',
          amount: 2,
          isPermanent: false,
          previousStrength: prevF,
          newStrength: newF,
          reason: 'Misil Mágico: +2 a la Fuerza hasta el final del turno.',
        });
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + 2,
          currentStrength: newF,
        };
      };
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyMisilBuff);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyMisilBuff);
      logClauses.push('Misil Mágico: Tus Aliados ganan +2 a la Fuerza este turno.');
      sound = 'victory';
    }
    executedAny = true;
  }

  // B. Tótem de Hobgoblin: Pagar 4 oro para que rival bote 4, o destruir tótem para robar 2
  else if (cardNameUpper.includes('HOBGOBLIN')) {
    if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `Tótem de Hobgoblin: Selecciona la opción a activar.`,
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'TÓTEM DE HOBGOBLIN',
          cardName: card.name,
          description: 'Puedes elegir entre pagar 4 de oro o destruir este Tótem:',
          options: [
            { id: 'mill_4', label: 'Pagar 4 Oro (Rival bota 4)', description: 'Paga 4 de Oro disponible para que tu oponente bote 4 cartas de su Mazo Castillo.', icon: '💥' },
            { id: 'destroy_draw_2', label: 'Destruir Tótem (Robas 2)', description: 'Destruye a Tótem Hobgoblin para robar 2 cartas de tu Mazo Castillo.', icon: '🎴' },
          ],
          invokingCard: card,
        },
      };
    }

    const choice = chosenOptionId || (updatedPlayer.reservaOro >= 4 ? 'mill_4' : 'destroy_draw_2');
    if (choice === 'mill_4') {
      if (!payGold(4)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: Requiere 4 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const mill = Math.min(4, updatedRival.castillo.length);
      const milled = updatedRival.castillo.slice(0, mill);
      updatedRival.castillo = updatedRival.castillo.slice(mill);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
      sound = 'damage';
      logClauses.push(`Pagas 4 Oro: Tu rival bota ${mill} cartas de su Mazo Castillo.`);
    } else {
      updatedPlayer.lineaApoyo = updatedPlayer.lineaApoyo.filter((s) => s.card.id !== card.id);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 2);
      updatedPlayer = withDraw;
      sound = 'flick';
      logClauses.push(`Destruyes Tótem Hobgoblin: Robas 2 cartas (${drawn.map((c) => c.name).join(', ')}).`);
    }
    executedAny = true;
  }

  // C. Pixie: Si tienes a Morgana en juego, roba 3 cartas o busca 2 en cementerio y barájalas en castillo
  else if (cardNameUpper.includes('PIXIE')) {
    const hasMorgana = updatedPlayer.lineaDefensa.some((a) => a.card.name.toUpperCase().includes('MORGANA'));
    if (!hasMorgana) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚠️ Requisito no cumplido: Pixie requiere tener a Morgana en juego.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }

    if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: 'Pixie: Elige entre robar 3 cartas o reciclar 2 del cementerio.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'PIXIE (Poder de Morgana)',
          cardName: card.name,
          description: 'Morgana está en juego. Elige el efecto que deseas ejecutar:',
          options: [
            { id: 'draw_3', label: 'Robar 3 cartas', description: 'Roba 3 cartas de tu Mazo Castillo a tu mano.', icon: '🎴' },
            { id: 'recycle_2', label: 'Reciclar 2 cartas del Cementerio', description: 'Busca 2 cartas en tu Cementerio y barájalas en tu Mazo Castillo.', icon: '♻️' },
          ],
          invokingCard: card,
        },
      };
    }

    const choice = chosenOptionId || 'draw_3';
    if (choice === 'draw_3') {
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 3);
      updatedPlayer = withDraw;
      sound = 'flick';
      logClauses.push(`Pixie: Robas 3 cartas (${drawn.map((c) => c.name).join(', ')}).`);
    } else {
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'any',
        destination: 'castillo_shuffle',
        maxCount: 2,
        reason: 'Pixie: Elige 2 cartas de tu Cementerio para barajarlas en tu Mazo Castillo',
        cardName: card.name,
      };
      logClauses.push('Pixie: Selecciona 2 cartas de tu Cementerio para barajar en tu Mazo Castillo.');
    }
    executedAny = true;
  }

  // El Poeta: Al entrar en juego se debe elegir una carta. Mientras El Poeta esté en juego, dicha carta no puede ser afectada por efectos que la barajen.
  else if (cardNameUpper.includes('EL POETA') || cardNameUpper === 'POETA') {
    if (isCpu) {
      const pool = [
        ...updatedPlayer.lineaDefensa.map((a) => a.card),
        ...updatedPlayer.castillo,
        ...updatedPlayer.cementerio,
      ];
      const best = pool.sort((a, b) => (b.strength || 0) - (a.strength || 0))[0] || card;
      const chosenName = best.name;
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) => {
        const normName = a.card.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if ((normName.includes('el poeta') || normName === 'poeta') && !a.poetaChosenCard) {
          return { ...a, poetaChosenCard: chosenName };
        }
        return a;
      });
      logClauses.push(
        `📜 El Poeta (Rival): Rival ha elegido "${chosenName}". Mientras El Poeta esté en juego, dicha carta no puede ser afectada por efectos que la barajen.`
      );
      sound = 'summon';
    } else {
      pendingTutor = {
        sourceZone: 'both',
        destination: 'poeta_choose',
        maxCount: 1,
        reason: 'El Poeta: Elige una carta. Mientras El Poeta esté en juego, dicha carta no puede ser afectada por efectos que la barajen.',
        cardName: card.name,
        targetOwner: 'player',
      };
      logClauses.push('📜 El Poeta: Elige una carta para protegerla de efectos que la barajen mientras El Poeta esté en juego.');
      sound = 'summon';
    }
    executedAny = true;
  }


  // D. Elección General: "al entrar al juego roba 2 o bota cartas de la mano del rival" / "roba ... o descarta ..."
  else if (
    !cardNameUpper.includes('BOGGART') &&
    !abilityText.includes('es destruido') &&
    !abilityText.includes('sea destruido') &&
    !abilityText.includes('al ser destruido') &&
    ((abilityText.includes('roba') && (abilityText.includes('bota') || abilityText.includes('descarta')) && (abilityText.includes('mano') || abilityText.includes('rival') || abilityText.includes('oponente') || abilityText.includes('o bota') || abilityText.includes(' o '))) ||
    ((abilityText.includes('elige') || abilityText.includes('escoge') || abilityText.includes('puedes elegir')) && abilityText.includes(' o ')))
  ) {
    if (!chosenOptionId && !isCpu) {
      // Determine draw count from ability text
      let drawCount = 2;
      const dMatch = abilityText.match(/roba\s+(\d+|una|dos|tres)/i);
      if (dMatch) {
        const raw = dMatch[1].toLowerCase();
        if (raw === 'una' || raw === '1') drawCount = 1;
        else if (raw === 'tres' || raw === '3') drawCount = 3;
      }

      return {
        updatedPlayer,
        updatedRival,
        logMessage: `${card.name}: Selecciona qué efecto deseas activar.`,
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: `DECISIÓN: ${card.name.toUpperCase()}`,
          cardName: card.name,
          description: 'Esta carta te permite elegir cuál de los 2 efectos deseas utilizar:',
          options: [
            {
              id: 'choice_draw_option',
              label: `Robar ${drawCount} carta${drawCount > 1 ? 's' : ''}`,
              description: `Roba ${drawCount} carta(s) de tu Mazo Castillo a tu mano.`,
              icon: '🎴',
            },
            {
              id: 'choice_bota_rival_option',
              label: 'Botar cartas de la mano del rival',
              description: 'Tu oponente descarta / bota cartas de su mano a su Cementerio.',
              icon: '💥',
            },
          ],
          invokingCard: card,
        },
      };
    }

    const choice = chosenOptionId || (updatedPlayer.mano.length < 3 ? 'choice_draw_option' : 'choice_bota_rival_option');
    if (choice === 'choice_draw_option') {
      let count = 2;
      const drawMatch = abilityText.match(/roba\s+(\d+|una|dos|tres)/i);
      if (drawMatch) {
        const raw = drawMatch[1].toLowerCase();
        if (raw === 'una' || raw === '1') count = 1;
        else if (raw === 'tres' || raw === '3') count = 3;
      }
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, count);
      updatedPlayer = withDraw;
      logClauses.push(`Decisión elegida: Robas ${drawn.length} carta(s) (${drawn.map((c) => c.name).join(', ')}).`);
      sound = 'flick';
    } else {
      let discardCount = 2;
      const botaMatch = abilityText.match(/(?:bota|descarta)\s+(\d+|una|dos|tres)/i);
      if (botaMatch) {
        const raw = botaMatch[1].toLowerCase();
        if (raw === 'una' || raw === '1') discardCount = 1;
        else if (raw === 'tres' || raw === '3') discardCount = 3;
      }
      const rivalHand = updatedRival.mano;
      if (rivalHand.length > 0) {
        const actualCount = Math.min(discardCount, rivalHand.length);
        const discarded = rivalHand.slice(0, actualCount);
        updatedRival.mano = rivalHand.slice(actualCount);
        updatedRival.cementerio = [...updatedRival.cementerio, ...discarded];
        logClauses.push(`Decisión elegida: Tu oponente botó ${actualCount} carta(s) de su mano (${discarded.map((c) => c.name).join(', ')}).`);
      } else {
        const mill = Math.min(discardCount, updatedRival.castillo.length);
        const milled = updatedRival.castillo.slice(0, mill);
        updatedRival.castillo = updatedRival.castillo.slice(mill);
        updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
        logClauses.push(`Decisión elegida: El rival no tenía cartas en mano; botó ${mill} carta(s) de su Mazo Castillo.`);
      }
      sound = 'damage';
    }
    executedAny = true;
  }

  // =========================================================================
  // 2. GOLD GENERATION (CAMPESINO, JUGLARES, TOTEM ALQUIMICO, HERRERO, ALQUIMISTA)
  // =========================================================================

  // Campesino: destruye a Campesino para generar 1 oro por este turno
  else if (cardNameUpper.includes('CAMPESINO') || abilityText.includes('destruye a campesino para generar 1 oro')) {
    const campVictim = updatedPlayer.lineaDefensa.find((a) => a.card.id === card.id);
    updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
    updatedPlayer.cementerio = [
      ...updatedPlayer.cementerio,
      campVictim ? campVictim.card : card,
      ...(campVictim?.attachedWeapons || []),
    ];
    const goldToken = createTemporaryGoldToken('Oro de Campesino');
    updatedPlayer.oroCards = [...updatedPlayer.oroCards, goldToken];
    updatedPlayer.reservaOro += 1;
    logClauses.push('Destruyes a Campesino: Generas +1 Oro en tu Reserva para este turno.');
    sound = 'shield';
    executedAny = true;
  }

  // Juglares: Genera un oro hasta el final del turno
  else if (cardNameUpper.includes('JUGLARES') || abilityText.includes('genera un oro hasta el final del turno')) {
    const goldToken = createTemporaryGoldToken('Oro de Juglares');
    updatedPlayer.oroCards = [...updatedPlayer.oroCards, goldToken];
    updatedPlayer.reservaOro += 1;
    logClauses.push('Juglares: Generas +1 Oro en tu Reserva hasta el final del turno.');
    sound = 'shield';
    executedAny = true;
  }

  // Tótem Alquímico: destruir a uno de tus Aliados para generar tanto oro como fuerza tenga
  else if (cardNameUpper.includes('ALQUIMICO') || abilityText.includes('destruir a uno de tus aliados para generar tanto oro')) {
    if (updatedPlayer.lineaDefensa.length === 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '⚠️ No tienes Aliados en mesa para sacrificar con Tótem Alquímico.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    const sacrificed = updatedPlayer.lineaDefensa[0];
    updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.slice(1);
    updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, sacrificed).nextState;
    handleDestroyedAllyEffects(sacrificed, 'caster');
    const goldCount = Math.max(1, sacrificed.currentStrength);
    const goldTokens = Array.from({ length: goldCount }, (_, i) =>
      createTemporaryGoldToken(`Oro Alquímico (${i + 1})`)
    );
    updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...goldTokens];
    updatedPlayer.reservaOro += goldCount;
    logClauses.push(
      `Tótem Alquímico: Sacrificas a "${sacrificed.card.name}" (${sacrificed.currentStrength} F) y generas +${goldCount} Oro en tu Reserva.`
    );
    sound = 'shield';
    executedAny = true;
  }

  // Herrero: En tu fase de vigilia, genera 2 oros para jugar armas
  else if (cardNameUpper.includes('HERRERO')) {
    if (isManual || isCpu) {
      const goldTokens = [
        createTemporaryGoldToken('Oro Herrero (1)', 'Arma'),
        createTemporaryGoldToken('Oro Herrero (2)', 'Arma'),
      ];
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...goldTokens];
      updatedPlayer.reservaOro += 2;
      logClauses.push('Herrero: Generas +2 Oros en tu Reserva exclusivamente para jugar Armas.');
      sound = 'shield';
      executedAny = true;
    }
  }

  // Dragón Cobrizo: En tu fase de vigilia, genera 2 oros para bajar Dragones
  else if (cardNameUpper.includes('COBRIZO') || abilityText.includes('bajar dragones')) {
    if (isManual || isCpu) {
      const goldTokens = [
        createTemporaryGoldToken('Oro Dragón Cobrizo (1)', 'Dragón'),
        createTemporaryGoldToken('Oro Dragón Cobrizo (2)', 'Dragón'),
      ];
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...goldTokens];
      updatedPlayer.reservaOro += 2;
      logClauses.push('🐉 Dragón Cobrizo: Generas +2 Oros en tu Reserva exclusivamente para bajar Dragones.');
      sound = 'shield';
      executedAny = true;
    }
  }

  // Alquimista: En tu fase de vigilia, busca un oro normal en tu mazo castillo y pónlo en tu reserva
  else if (cardNameUpper.includes('ALQUIMISTA')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Oro_Normal',
        destination: 'reserva',
        maxCount: 1,
        reason: 'Alquimista: Busca un Oro Normal en tu Mazo Castillo y ponlo en tu Reserva de Oro',
        cardName: card.name,
      };
      logClauses.push('Alquimista: Busca un Oro Normal en tu Mazo Castillo para tu Reserva.');
    } else {
      const idx = updatedPlayer.castillo.findIndex(
        (c) => c.type === 'Oro' && (!c.ability || c.ability.length < 5)
      );
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.oroCards = [...updatedPlayer.oroCards, found];
        updatedPlayer.reservaOro += 1;
        logClauses.push(`Alquimista: Añade "${found.name}" a tu Reserva de Oro.`);
      }
    }
    executedAny = true;
  }

  // Generación General de Oro (ej: "genera 1 oro", "produce 2 oros", "agrega 1 de oro a tu reserva", etc.)
  else if (
    !cardNameUpper.includes('ESPADA LARGA') &&
    !cardNameUpper.includes('MANDOBLE') &&
    (abilityText.includes('genera') || abilityText.includes('produce') || abilityText.includes('agrega') || abilityText.includes('añade') || /\bda\s+(?:de\s+)?(?:\d+|un|una|dos|tres|cuatro)\s+oro/i.test(abilityText)) &&
    (abilityText.includes('oro') || abilityText.includes('reserva'))
  ) {
    const isVigiliaActivated = (abilityText.includes('vigilia') || abilityText.includes('una vez por turno')) && !abilityText.includes('entra');
    if (isVigiliaActivated && !isManual && !isCpu) {
      // Activated ability for Vigilia, do not trigger on entry
    } else {
      let goldAmount = 1;
      const goldMatch =
        abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)(?:\s+de)?\s+oro[s]?/i) ||
        abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)/i);
      if (goldMatch) {
        const raw = goldMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') goldAmount = 2;
        else if (raw === 'tres' || raw === '3') goldAmount = 3;
        else if (raw === 'cuatro' || raw === '4') goldAmount = 4;
        else if (raw === 'un' || raw === 'una' || raw === '1') goldAmount = 1;
      }

      let restriction: string | undefined = undefined;
      if (abilityText.includes('bajar dragones') || abilityText.includes('para dragones')) {
        restriction = 'Dragón';
      } else if (abilityText.includes('bajar armas o caballeros') || abilityText.includes('armas o caballeros')) {
        restriction = 'Arma o Caballero';
      } else if (abilityText.includes('jugar armas') || abilityText.includes('para armas')) {
        restriction = 'Arma';
      } else if (abilityText.includes('bajar caballeros') || abilityText.includes('para caballeros')) {
        restriction = 'Caballero';
      }

      const goldTokens = Array.from({ length: goldAmount }, (_, idx) =>
        createTemporaryGoldToken(`Oro de ${card.name} (${idx + 1})`, restriction)
      );
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...goldTokens];
      updatedPlayer.reservaOro += goldAmount;
      const restMsg = restriction ? ` exclusivamente para ${restriction}` : '';
      logClauses.push(`${card.name}: Generas +${goldAmount} Oro en tu Reserva${restMsg} para este turno.`);
      sound = 'shield';
      executedAny = true;

      // Check if card ALSO specifies drawing cards (e.g. "Genera 1 oro y roba 1 carta")
      if (abilityText.includes('roba') || abilityText.includes('robas')) {
        const extraDrawMatch =
          abilityText.match(/(?:roba|robas)\s+(\d+|una|dos|tres|cuatro)\s+carta[s]?/i) ||
          abilityText.match(/(?:roba|robas)\s+(\d+|un|una|dos|tres|cuatro)/i);
        if (extraDrawMatch) {
          let drawCount = 1;
          const dRaw = extraDrawMatch[1].toLowerCase();
          if (dRaw === 'dos' || dRaw === '2') drawCount = 2;
          else if (dRaw === 'tres' || dRaw === '3') drawCount = 3;
          else if (dRaw === 'cuatro' || dRaw === '4') drawCount = 4;
          const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, drawCount);
          updatedPlayer = withDraw;
          if (drawn.length > 0) {
            logClauses.push(`Además robas ${drawn.length} carta(s) (${drawn.map((c) => c.name).join(', ')}).`);
          }
        }
      }
    }
  }

  // =========================================================================
  // 3. TUTORING & SEARCHING (USER INTERACTIVE CARD PICKER)
  // =========================================================================


  // Oldhage: paga 2 oro y bota 1 carta para buscar un Tótem en castillo
  else if (cardNameUpper.includes('OLDHAGE')) {
    if (!payGold(2)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Oldhage" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    if (updatedPlayer.mano.length > 0) {
      pendingDiscard = {
        targetZone: 'mano',
        targetOwner: isCpu ? 'rival' : 'player',
        count: 1,
        reason: 'Oldhage: Selecciona qué carta de tu mano deseas botar al Cementerio.',
        cardName: card.name,
        invokingCard: card,
      };
      logClauses.push('Oldhage: Pagas 2 Oro. Selecciona 1 carta de tu mano para botar al Cementerio.');
    } else if (updatedPlayer.castillo.length > 0) {
      const milled = updatedPlayer.castillo[0];
      updatedPlayer.castillo = updatedPlayer.castillo.slice(1);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, milled];
      logClauses.push(`Oldhage: Botas 1 carta del Castillo ("${milled.name}").`);
    }
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Tótem',
        destination: 'mano',
        maxCount: 1,
        reason: 'Oldhage: Busca un Tótem en tu Mazo Castillo y ponlo en tu mano',
        cardName: card.name,
      };
      logClauses.push('Pagas 2 Oro y botas 1 carta: Elige un Tótem de tu Mazo Castillo.');
    } else {
      const idx = updatedPlayer.castillo.findIndex((c) => c.type === 'Tótem');
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, found];
        logClauses.push(`Oldhage: Buscas "${found.name}" en tu Mazo Castillo y lo añades a tu mano.`);
      }
    }
    executedAny = true;
  }

  // Goblin Conjurador: paga 3 oro para buscar un Talismán en mazo castillo
  else if (cardNameUpper.includes('CONJURADOR') && card.type === 'Aliado') {
    if (!payGold(3)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Goblin Conjurador" requiere 3 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Talismán',
        destination: 'mano',
        maxCount: 1,
        reason: 'Goblin Conjurador: Busca un Talismán en tu Mazo Castillo y ponlo en tu mano',
        cardName: card.name,
      };
      logClauses.push('Pagas 3 Oro: Elige un Talismán de tu Mazo Castillo.');
    } else {
      const idx = updatedPlayer.castillo.findIndex((c) => c.type === 'Talismán');
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, found];
        logClauses.push(`Goblin Conjurador: Buscas "${found.name}" en tu Mazo Castillo.`);
      }
    }
    executedAny = true;
  }

  // Pergamino Mágico: Busca un Talismán en tu mazo castillo y ponlo en tu mano. Tu oponente puede botar 3 cartas para anular Pergamino Mágico.
  else if (
    cardNameUpper.includes('PERGAMINO MAGICO') ||
    cardNameUpper.includes('PERGAMINO MÁGICO') ||
    card.name.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes('PERGAMINO MAGICO')
  ) {
    if (!isCpu) {
      // Player played Pergamino Mágico -> Opponent is CPU
      const cpuCanMill = updatedRival.castillo.length >= 3;
      if (cpuCanMill) {
        // CPU decides to mill 3 cards to annul Pergamino Mágico so it has no effect!
        const milled = updatedRival.castillo.slice(0, 3);
        updatedRival.castillo = updatedRival.castillo.slice(3);
        updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
        logClauses.push(
          `📜🚫 ¡El Rival botó 3 cartas de su Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) para anular "Pergamino Mágico"! El Talismán ha sido anulado y no tiene efecto.`
        );
        sound = 'shield';
      } else {
        logClauses.push(
          '📜 El Rival no tiene suficientes cartas (menos de 3) en su Mazo Castillo para botar. "Pergamino Mágico": Busca un Talismán en tu Mazo Castillo.'
        );
        pendingTutor = {
          sourceZone: 'castillo',
          filterType: 'Talismán',
          destination: 'mano',
          maxCount: 1,
          reason: 'Pergamino Mágico: Busca un Talismán en tu Mazo Castillo y ponlo en tu mano',
          cardName: card.name,
        };
      }
    } else {
      // CPU played Pergamino Mágico -> Opponent is Player!
      if (!chosenOptionId) {
        const playerCanMill = updatedRival.castillo.length >= 3;
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `📜 Rival jugó "Pergamino Mágico". ${
            playerCanMill
              ? 'Puedes botar 3 cartas de tu Mazo Castillo para anularlo y que no tenga efecto.'
              : 'Tienes menos de 3 cartas en tu Mazo Castillo y no puedes botar cartas para anularlo.'
          }`,
          abilityName: card.name,
          activatedSuccessfully: true,
          pendingChoice: {
            title: '📜 PERGAMINO MÁGICO (RIVAL)',
            cardName: card.name,
            description:
              'El Rival jugó "Pergamino Mágico" para buscar un Talismán en su Mazo Castillo. ¿Deseas botar 3 cartas de tu Mazo Castillo para que no tenga efecto?',
            options: [
              ...(playerCanMill
                ? [
                    {
                      id: 'pergamino_mill_3_annul',
                      label: 'Botar 3 cartas de tu Castillo (Sin efecto)',
                      description:
                        'Envía las 3 primeras cartas de tu Mazo Castillo al Cementerio para anular Pergamino Mágico (el rival no buscará nada).',
                      icon: '🚫',
                    },
                  ]
                : []),
              {
                id: 'pergamino_allow',
                label: 'Permitir búsqueda del rival (No botar)',
                description: 'No botar cartas. El Rival buscará 1 Talismán en su Mazo Castillo.',
                icon: '✅',
              },
            ],
            invokingCard: card,
          },
        };
      }

      if (chosenOptionId === 'pergamino_mill_3_annul' && updatedRival.castillo.length >= 3) {
        const milled = updatedRival.castillo.slice(0, 3);
        updatedRival.castillo = updatedRival.castillo.slice(3);
        updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
        logClauses.push(
          `📜🚫 ¡Elegiste botar 3 cartas de tu Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) para anular "Pergamino Mágico" rival! El Talismán ha sido destruido sin efecto.`
        );
        sound = 'shield';
      } else {
        const idx = updatedPlayer.castillo.findIndex((c) => c.type === 'Talismán');
        if (idx !== -1) {
          const found = updatedPlayer.castillo[idx];
          updatedPlayer.castillo = [
            ...updatedPlayer.castillo.slice(0, idx),
            ...updatedPlayer.castillo.slice(idx + 1),
          ].sort(() => Math.random() - 0.5);
          updatedPlayer.mano = [...updatedPlayer.mano, found];
          logClauses.push(`📜 Pergamino Mágico: Rival busca "${found.name}" y lo pone en su mano.`);
        } else {
          logClauses.push('📜 Pergamino Mágico: Rival no encontró Talismanes en su Mazo Castillo.');
        }
      }
    }
    executedAny = true;
  }

  // Relatos en la Mesa Redonda: Si no tienes Talismán en mano, busca uno de tu mazo
  else if (cardNameUpper.includes('RELATOS EN LA MESA REDONDA')) {
    const hasTalisman = updatedPlayer.mano.some((c) => c.type === 'Talismán' && c.id !== card.id);
    if (!hasTalisman) {
      if (!isCpu) {
        pendingTutor = {
          sourceZone: 'castillo',
          filterType: 'Talismán',
          destination: 'mano',
          maxCount: 1,
          reason: 'Relatos en la Mesa Redonda: Busca un Talismán en tu Mazo Castillo y ponlo en tu mano',
          cardName: card.name,
        };
        logClauses.push('Sin Talismanes en mano: Elige un Talismán de tu Mazo Castillo.');
      } else {
        const idx = updatedPlayer.castillo.findIndex((c) => c.type === 'Talismán');
        if (idx !== -1) {
          const found = updatedPlayer.castillo[idx];
          updatedPlayer.castillo = [
            ...updatedPlayer.castillo.slice(0, idx),
            ...updatedPlayer.castillo.slice(idx + 1),
          ].sort(() => Math.random() - 0.5);
          updatedPlayer.mano = [...updatedPlayer.mano, found];
          logClauses.push(`Relatos: Buscas "${found.name}" y lo pones en tu mano.`);
        }
      }
    } else {
      logClauses.push('Relatos en la Mesa Redonda: Ya posees Talismanes en mano.');
    }
    executedAny = true;
  }

  // Reina Guinivere: Cuando entra en juego, busca un Caballero en tu mazo castillo. En tu fase de vigilia, genera 2 para bajar armas o 1 para bajar Caballeros.
  else if (cardNameUpper.includes('GUINIVERE')) {
    if (isManual) {
      // Vigilia activated ability (Parte 2): Genera 2 Oro para bajar Armas o Caballeros
      const goldTokens = [
        createTemporaryGoldToken('Oro Reina Guinivere (1)', 'Arma o Caballero'),
        createTemporaryGoldToken('Oro Reina Guinivere (2)', 'Arma o Caballero'),
      ];
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...goldTokens];
      updatedPlayer.reservaOro += 2;
      logClauses.push('👑 Reina Guinivere (Fase de Vigilia): Genera 2 de Oro exclusivamente para bajar Armas o Caballeros este turno.');
      sound = 'summon';
      executedAny = true;
    } else {
      // Entry ability (Parte 1): Busca un Caballero en el Mazo Castillo
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Caballero',
        destination: 'mano',
        maxCount: 1,
        reason: isCpu
          ? 'Reina Guinivere (Rival): Busca un Caballero en su Mazo Castillo'
          : 'Reina Guinivere: Busca un Caballero en tu Mazo Castillo y ponlo en tu mano',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      logClauses.push(
        isCpu
          ? 'Reina Guinivere (Rival): Selecciona qué Caballero de su Mazo Castillo añade a su mano.'
          : 'Reina Guinivere: Elige un Aliado Caballero de tu Mazo Castillo.'
      );
    }
    executedAny = true;
  }

  // Draco Esmeralda: busca un Faerie en mazo castillo
  else if (cardNameUpper.includes('DRACO ESMERALDA')) {
    pendingTutor = {
      sourceZone: 'castillo',
      filterType: 'Faerie',
      destination: 'mano',
      maxCount: 1,
      reason: isCpu
        ? 'Draco Esmeralda (Rival): Busca un Faerie en su Mazo Castillo'
        : 'Draco Esmeralda: Busca un Faerie en tu Mazo Castillo y ponlo en tu mano',
      cardName: card.name,
      targetOwner: isCpu ? 'cpu' : 'player',
    };
    logClauses.push(
      isCpu
        ? 'Draco Esmeralda (Rival): Selecciona qué Faerie añade a su mano.'
        : 'Draco Esmeralda: Elige un Aliado Faerie de tu Mazo Castillo.'
    );
    executedAny = true;
  }

  // Draco Conjurador: busca un oro normal en tu mazo castillo
  else if (cardNameUpper.includes('DRACO CONJURADOR')) {
    pendingTutor = {
      sourceZone: 'castillo',
      filterType: 'Oro_Normal',
      destination: 'mano',
      maxCount: 1,
      reason: isCpu
        ? 'Draco Conjurador (Rival): Busca un Oro Normal en su Mazo Castillo'
        : 'Draco Conjurador: Busca un Oro Normal en tu Mazo Castillo y ponlo en tu mano',
      cardName: card.name,
      targetOwner: isCpu ? 'cpu' : 'player',
    };
    logClauses.push(
      isCpu
        ? 'Draco Conjurador (Rival): Selecciona qué Oro Normal añade a su mano.'
        : 'Draco Conjurador: Elige un Oro Normal de tu Mazo Castillo.'
    );
    executedAny = true;
  }

  // Rey Arturo Pendragón: busca a Excalibur en tu mazo castillo o cementerio
  else if (cardNameUpper.includes('REY ARTURO') && !isManual) {
    pendingTutor = {
      sourceZone: 'castillo',
      filterName: 'EXCALIBUR',
      destination: 'mano',
      maxCount: 1,
      reason: isCpu
        ? 'Rey Arturo (Rival): Busca a Excalibur en su Mazo Castillo'
        : 'Rey Arturo: Busca a Excalibur en tu Mazo Castillo y ponla en tu mano',
      cardName: card.name,
      targetOwner: isCpu ? 'cpu' : 'player',
    };
    logClauses.push(
      isCpu
        ? 'Rey Arturo (Rival): Selecciona a Excalibur de su Mazo Castillo.'
        : 'Rey Arturo Pendragón: Busca la espada legendaria Excalibur en tu Mazo Castillo.'
    );
    executedAny = true;
  }

  // Sir Boores: Tus Caballeros ganan + 2 a la fuerza, mientras Sir Boores esté en juego
  else if (cardNameUpper.includes('BOORES')) {
    logClauses.push('¡Sir Boores entra en juego! Todos tus Caballeros ganan +2 a la Fuerza mientras esté en juego.');
    executedAny = true;
  }

  // Josofones: Cuando Josofones entra en juego, puedes buscar en tu mazo castillo a Sir Boores y ponerlo en tu mano. Al final del turno, no puedes robar.
  else if (cardNameUpper.includes('JOSOFONES') && !isManual) {
    updatedPlayer.skipEndOfTurnDraw = true;
    pendingTutor = {
      sourceZone: 'castillo',
      filterName: 'SIR BOORES',
      destination: 'mano',
      maxCount: 1,
      reason: isCpu
        ? 'Josofones (Rival): Busca a Sir Boores en su Mazo Castillo'
        : 'Josofones: Busca a Sir Boores en tu Mazo Castillo y ponlo en tu mano',
      cardName: card.name,
      targetOwner: isCpu ? 'cpu' : 'player',
    };
    logClauses.push(
      isCpu
        ? 'Josofones (Rival): Busca únicamente a Sir Boores en su Mazo Castillo. Al final de este turno, no podrá robar.'
        : 'Josofones: Solo puedes buscar a Sir Boores en tu Mazo Castillo y ponerlo en tu mano. Al final del turno, no podrás robar.'
    );
    sound = 'summon';
    executedAny = true;
  }

  // Lady Shee Dia: busca a Sir Galahad en mazo castillo
  else if (cardNameUpper.includes('SHEE DIA')) {
    pendingTutor = {
      sourceZone: 'castillo',
      filterName: 'GALAHAD',
      destination: 'mano',
      maxCount: 1,
      reason: isCpu
        ? 'Lady Shee Dia (Rival): Busca a Sir Galahad en su Mazo Castillo'
        : 'Lady Shee Dia: Busca a Sir Galahad en tu Mazo Castillo y ponlo en tu mano',
      cardName: card.name,
      targetOwner: isCpu ? 'cpu' : 'player',
    };
    logClauses.push(
      isCpu
        ? 'Lady Shee Dia (Rival): Selecciona a Sir Galahad de su Mazo Castillo.'
        : 'Lady Shee Dia: Busca a Sir Galahad en tu Mazo Castillo.'
    );
    executedAny = true;
  }

  // La Dama del Lago: Cuando entra en juego, puedes buscar un arma en tu mazo castillo o cementerio y ponerla en juego sin pagar su coste.
  else if (cardNameUpper.includes('DAMA DEL LAGO')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'both',
        filterType: 'Arma',
        destination: 'juego_arma',
        maxCount: 1,
        reason: 'La Dama del Lago: Busca un Arma en tu Mazo Castillo o Cementerio y ponla en juego sin pagar su coste',
        cardName: card.name,
      };
      logClauses.push('La Dama del Lago: Busca un Arma en tu Mazo Castillo o Cementerio para ponerla en juego sin pagar su coste.');
    } else {
      const fromCast = updatedPlayer.castillo.find((c) => c.type === 'Arma');
      const fromCem = updatedPlayer.cementerio.find((c) => c.type === 'Arma');
      const found = fromCast || fromCem;
      if (found) {
        if (fromCast) {
          updatedPlayer.castillo = updatedPlayer.castillo.filter((c) => c.id !== found.id);
        } else {
          updatedPlayer.cementerio = updatedPlayer.cementerio.filter((c) => c.id !== found.id);
        }
        const dama =
          updatedPlayer.lineaDefensa.find((a) => a.card.name.toUpperCase().includes('DAMA DEL LAGO')) ||
          updatedPlayer.lineaDefensa[0];
        if (dama) {
          dama.attachedWeapons = [...(dama.attachedWeapons || []), found];
          dama.currentStrength += found.strength || 0;
        }
        logClauses.push(`La Dama del Lago (Rival): Pone "${found.name}" en juego sin pagar su coste.`);
      }
    }
    executedAny = true;
  }

  // Lobos de Avalon: busca otro Lobos de Avalon
  else if (cardNameUpper.includes('LOBOS DE AVALON') || cardNameUpper.includes('LOBO DE AVALON')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterName: 'LOBOS DE AVALON',
        filterType: 'Aliado',
        destination: 'mano',
        maxCount: 1,
        reason: 'Lobos de Avalon: Busca otro Lobos de Avalon en tu Mazo Castillo y ponlo en tu mano',
        cardName: card.name,
      };
      logClauses.push('Lobos de Avalon: Llama a otro Lobo de Avalon de tu Mazo Castillo.');
    } else {
      const idx = updatedPlayer.castillo.findIndex(
        (c) => c.name.toUpperCase().includes('LOBO') && c.name.toUpperCase().includes('AVALON')
      );
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, found];
        logClauses.push(`Lobos de Avalon (Rival): Añade a "${found.name}" a su mano.`);
      }
    }
    executedAny = true;
  }

  // Dragón Nodriza: Cuando entra en juego, puedes buscar otra copia de Dragón Nodriza en tu mazo castillo y ponerla en tu mano
  else if (cardNameUpper.includes('NODRIZA')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterName: 'NODRIZA',
        filterType: 'Aliado',
        destination: 'mano',
        maxCount: 1,
        reason: 'Dragón Nodriza: Busca otra copia de Dragón Nodriza en tu Mazo Castillo y ponla en tu mano',
        cardName: card.name,
      };
      logClauses.push('Dragón Nodriza: Busca otra copia de Dragón Nodriza en tu Mazo Castillo.');
    } else {
      const idx = updatedPlayer.castillo.findIndex((c) => c.name.toUpperCase().includes('NODRIZA'));
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, found];
        logClauses.push(`Dragón Nodriza (Rival): Añade a "${found.name}" a su mano.`);
      }
    }
    executedAny = true;
  }

  // Aghast el Dragón: busca un arma en tu mazo castillo
  else if (cardNameUpper.includes('AGHAST')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Arma',
        destination: 'mano',
        maxCount: 1,
        reason: 'Aghast El Dragón: Busca un Arma en tu Mazo Castillo y ponla en tu mano',
        cardName: card.name,
      };
      logClauses.push('Aghast El Dragón: Elige un Arma de tu Mazo Castillo.');
    } else {
      const idx = updatedPlayer.castillo.findIndex((c) => c.type === 'Arma');
      if (idx !== -1) {
        const found = updatedPlayer.castillo[idx];
        updatedPlayer.castillo = [
          ...updatedPlayer.castillo.slice(0, idx),
          ...updatedPlayer.castillo.slice(idx + 1),
        ].sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, found];
        logClauses.push(`Aghast: Añade "${found.name}" a tu mano.`);
      }
    }
    executedAny = true;
  }

  // La Piedra de los Sueños: busca dos armas en tu mazo castillo y ponlas en tu mano
  else if (cardNameUpper.includes('PIEDRA DE LOS SUE') || abilityText.includes('dos armas en tu mazo castillo')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Arma',
        destination: 'mano',
        maxCount: 2,
        reason: 'La Piedra de los Sueños: Elige hasta 2 Armas de tu Mazo Castillo para poner en tu mano',
        cardName: card.name,
      };
      logClauses.push('La Piedra de los Sueños: Busca 2 Armas en tu Mazo Castillo.');
    } else {
      const weapons = updatedPlayer.castillo.filter((c) => c.type === 'Arma').slice(0, 2);
      if (weapons.length > 0) {
        const wIds = new Set(weapons.map((w) => w.id));
        updatedPlayer.castillo = updatedPlayer.castillo.filter((c) => !wIds.has(c.id)).sort(() => Math.random() - 0.5);
        updatedPlayer.mano = [...updatedPlayer.mano, ...weapons];
        logClauses.push(`Piedra de los Sueños: Añade ${weapons.length} Arma(s) a tu mano.`);
      }
    }
    executedAny = true;
  }

  // Argusthat: paga 2 de oro para buscar un Aliado en cementerio y barajarlo con castillo
  else if (cardNameUpper.includes('ARGUSTHAT')) {
    if (!payGold(2)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Argusthat" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'Aliado',
        destination: 'castillo_shuffle',
        maxCount: 1,
        reason: 'Argusthat: Elige 1 Aliado de tu Cementerio para barajarlo en tu Mazo Castillo',
        cardName: card.name,
      };
      logClauses.push('Pagas 2 Oro: Elige un Aliado de tu Cementerio para barajarlo.');
    } else {
      const idx = updatedPlayer.cementerio.findIndex((c) => c.type === 'Aliado');
      if (idx !== -1) {
        const found = updatedPlayer.cementerio[idx];
        updatedPlayer.cementerio = [
          ...updatedPlayer.cementerio.slice(0, idx),
          ...updatedPlayer.cementerio.slice(idx + 1),
        ];
        updatedPlayer.castillo = [...updatedPlayer.castillo, found].sort(() => Math.random() - 0.5);
        logClauses.push(`Argusthat: Baraja a "${found.name}" de regreso en tu Mazo Castillo.`);
      }
    }
    executedAny = true;
  }

  // Pooka: busca hasta 3 Faeries en tu cementerio y barájalos en tu mazo castillo
  else if (cardNameUpper.includes('POOKA')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'Faerie',
        destination: 'castillo_shuffle',
        maxCount: 3,
        reason: 'Pooka: Elige hasta 3 Faeries de tu Cementerio para barajarlos en tu Mazo Castillo',
        cardName: card.name,
      };
      logClauses.push('Pooka: Elige hasta 3 Faeries de tu Cementerio para barajarlos.');
    } else {
      const faeries = updatedPlayer.cementerio.filter((c) => c.race === 'Faerie').slice(0, 3);
      if (faeries.length > 0) {
        const fIds = new Set(faeries.map((f) => f.id));
        updatedPlayer.cementerio = updatedPlayer.cementerio.filter((c) => !fIds.has(c.id));
        updatedPlayer.castillo = [...updatedPlayer.castillo, ...faeries].sort(() => Math.random() - 0.5);
        logClauses.push(`Pooka: Baraja ${faeries.length} Faeries en tu Mazo Castillo.`);
      }
    }
    executedAny = true;
  }

  // Cuna de Dragones: Busca 2 cartas en tu cementerio y barájalas con tu mazo castillo. Puedes robar 1 carta.
  else if (cardNameUpper.includes('CUNA DE DRAGONES')) {
    if (!isCpu) {
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'any',
        destination: 'castillo_shuffle',
        maxCount: 2,
        drawExtraAfter: 1,
        reason: 'Cuna de Dragones: Elige 2 cartas de tu Cementerio para barajarlas (Luego robarás 1 carta)',
        cardName: card.name,
      };
      logClauses.push('Cuna de Dragones: Selecciona 2 cartas de tu Cementerio.');
    } else {
      const recycled = updatedPlayer.cementerio.slice(0, 2);
      const remainingCem = updatedPlayer.cementerio.slice(2);
      updatedPlayer.cementerio = remainingCem;
      updatedPlayer.castillo = [...updatedPlayer.castillo, ...recycled].sort(() => Math.random() - 0.5);
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
      updatedPlayer = withDraw;
      logClauses.push(`Cuna de Dragones: Recicla 2 cartas y roba 1 ("${drawn[0]?.name || ''}").`);
    }
    executedAny = true;
  }

  // Búsqueda General / Tutor (ej: "busca un Tótem en tu mazo castillo", "busca un Talismán", etc.)
  else if (
    !cardNameUpper.includes('ULTIMA CANCION') &&
    !cardNameUpper.includes('ÚLTIMA CANCIÓN') &&
    !cardNameUpper.includes('ETTIN') &&
    !cardNameUpper.includes('KERNUAC') &&
    !cardNameUpper.includes('JOSOFONES') &&
    !abilityText.includes('mazo castillo oponente') &&
    !abilityText.includes('mazo oponente') &&
    !abilityText.includes('desterrarlas') &&
    !(
      !isManual &&
      (abilityText.includes('en tu fase de vigilia') ||
        abilityText.includes('en fase de vigilia') ||
        abilityText.includes('en vigilia')) &&
      !abilityText.includes('cuando entra') &&
      !abilityText.includes('al entrar')
    ) &&
    (abilityText.includes('busca ') ||
      abilityText.includes('buscar ') ||
      abilityText.includes('busca un') ||
      abilityText.includes('busca dos') ||
      abilityText.includes('busca hasta'))
  ) {
    // Check gold payment if required
    const payMatch = abilityText.match(/(?:pagar|paga)\s+(\d+|un|una|dos|tres)\s+de\s+oro/i);
    if (payMatch && isManual) {
      let cost = 1;
      const raw = payMatch[1].toLowerCase();
      if (raw === 'dos' || raw === '2') cost = 2;
      else if (raw === 'tres' || raw === '3') cost = 3;
      if (!payGold(cost)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: Requiere pagar ${cost} de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
    }

    let filterType: TutorFilterType = 'any';
    let filterName: string | undefined;

    if (abilityText.includes('otra copia') || abilityText.includes('otra copia de') || abilityText.includes('una copia de')) {
      filterName = card.name.toUpperCase();
    }

    if (abilityText.includes('tótem') || abilityText.includes('totem')) {
      filterType = 'Tótem';
    } else if (abilityText.includes('talismán') || abilityText.includes('talisman')) {
      filterType = 'Talismán';
    } else if (abilityText.includes('arma')) {
      filterType = 'Arma';
    } else if (abilityText.includes('caballero')) {
      filterType = 'Caballero';
    } else if (abilityText.includes('faerie')) {
      filterType = 'Faerie';
    } else if (abilityText.includes('dragón') || abilityText.includes('dragon')) {
      filterType = 'Dragón';
    } else if (abilityText.includes('oro normal') || (abilityText.includes('oro') && !abilityText.includes('pagar'))) {
      filterType = 'Oro_Normal';
    } else if (abilityText.includes('aliado')) {
      filterType = 'Aliado';
    }

    const sourceZone: 'castillo' | 'cementerio' =
      abilityText.includes('en tu cementerio') || abilityText.includes('de tu cementerio')
        ? 'cementerio'
        : 'castillo';

    let destination: 'mano' | 'reserva' | 'castillo_shuffle' = 'mano';
    if (abilityText.includes('en tu reserva') || abilityText.includes('a tu reserva')) {
      destination = 'reserva';
    } else if (abilityText.includes('barajar') || abilityText.includes('barájalo') || abilityText.includes('barájalas')) {
      destination = 'castillo_shuffle';
    }

    let maxCount = 1;
    if (abilityText.includes('dos') || abilityText.includes(' 2 ')) maxCount = 2;
    if (abilityText.includes('tres') || abilityText.includes(' 3 ') || abilityText.includes('hasta 3')) maxCount = 3;

    if (!isCpu) {
      pendingTutor = {
        sourceZone,
        filterType,
        filterName,
        destination,
        maxCount,
        reason: `${card.name}: Busca ${maxCount > 1 ? maxCount : 'un(a)'} ${filterType} en tu ${sourceZone === 'cementerio' ? 'Cementerio' : 'Mazo Castillo'}`,
        cardName: card.name,
      };
      logClauses.push(`${card.name}: Iniciando búsqueda de ${filterType} en tu ${sourceZone}.`);
    } else {
      const source = sourceZone === 'cementerio' ? updatedPlayer.cementerio : updatedPlayer.castillo;
      const found = source.find((c) => {
        if (filterType === 'Tótem') return c.type === 'Tótem';
        if (filterType === 'Talismán') return c.type === 'Talismán';
        if (filterType === 'Arma') return c.type === 'Arma';
        if (filterType === 'Caballero') return c.race === 'Caballero';
        if (filterType === 'Faerie') return c.race === 'Faerie';
        if (filterType === 'Dragón') return c.race === 'Dragón';
        if (filterType === 'Aliado') return c.type === 'Aliado';
        if (filterType === 'Oro_Normal') return c.type === 'Oro' && (!c.ability || c.ability.length < 5);
        return true;
      });
      if (found) {
        if (sourceZone === 'cementerio') {
          updatedPlayer.cementerio = updatedPlayer.cementerio.filter((c) => c.id !== found.id);
        } else {
          updatedPlayer.castillo = updatedPlayer.castillo.filter((c) => c.id !== found.id);
        }
        if (destination === 'mano') {
          updatedPlayer.mano = [...updatedPlayer.mano, found];
        } else if (destination === 'reserva') {
          updatedPlayer.oroCards = [...updatedPlayer.oroCards, found];
          updatedPlayer.reservaOro += 1;
        } else {
          updatedPlayer.castillo = [...updatedPlayer.castillo, found].sort(() => Math.random() - 0.5);
        }
        logClauses.push(`${card.name}: Busca y obtiene "${found.name}".`);
      }
    }
    executedAny = true;
  }

  // =========================================================================
  // 4. DRAWING & DISCARDING
  // =========================================================================

  // Halconero Real: Cuando entra en juego roba 1 carta, a menos que tu oponente descarte 1
  else if (cardNameUpper.includes('HALCONERO REAL') || (abilityText.includes('halconero') && abilityText.includes('a menos que tu oponente descarte'))) {
    if (!isCpu) {
      // Player played Halconero Real -> Opponent is CPU
      const cpuHasHand = updatedRival.mano.length > 0;
      const cpuChoosesDiscard = cpuHasHand && (updatedRival.mano.length >= 2 ? Math.random() > 0.35 : Math.random() > 0.6);

      if (cpuChoosesDiscard) {
        const discarded = updatedRival.mano[0];
        updatedRival.mano = updatedRival.mano.slice(1);
        updatedRival.cementerio = [...updatedRival.cementerio, discarded];
        logClauses.push(
          `🦅 ¡El Rival eligió descartar 1 carta de su mano ("${discarded.name}") para anular el robo de "Halconero Real"! No robas carta.`
        );
        sound = 'shield';
      } else {
        const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
        updatedPlayer = withDraw;
        logClauses.push(
          `🦅 El Rival no descartó cartas. "Halconero Real": ¡Robas 1 carta (${drawn[0]?.name || ''})!`
        );
        sound = 'flick';
      }
    } else {
      // CPU played Halconero Real -> Opponent is Player!
      if (!chosenOptionId && updatedRival.mano.length > 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `🦅 Rival jugó "Halconero Real". Robará 1 carta, a menos que descartes 1 carta de tu mano.`,
          abilityName: card.name,
          activatedSuccessfully: true,
          pendingChoice: {
            title: 'HALCONERO REAL RIVAL',
            cardName: card.name,
            description: 'El Rival jugó "Halconero Real". Al entrar en juego robará 1 carta, a menos que descartes 1 carta de tu mano. ¿Deseas descartar?',
            options: [
              {
                id: 'halconero_discard_deny',
                label: '🦅 Descartar 1 carta (Impedir robo rival)',
                description: 'Descarta 1 carta de tu mano al Cementerio para anular el efecto de robo de Halconero Real.',
                icon: '🗑️',
              },
              {
                id: 'halconero_allow_draw',
                label: 'Permitir robo rival (No descartar)',
                description: 'No descartar nada. El Rival robará 1 carta de su Mazo Castillo.',
                icon: '✅',
              },
            ],
            invokingCard: card,
          },
        };
      }

      if (chosenOptionId === 'halconero_discard_deny' && updatedRival.mano.length > 0) {
        const discarded = updatedRival.mano[0];
        updatedRival.mano = updatedRival.mano.slice(1);
        updatedRival.cementerio = [...updatedRival.cementerio, discarded];
        logClauses.push(
          `🦅 ¡Elegiste descartar "${discarded.name}" de tu mano! El efecto de robo de "Halconero Real" rival fue anulado.`
        );
        sound = 'shield';
      } else {
        const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
        updatedPlayer = withDraw;
        logClauses.push(
          `🦅 No descartaste cartas. El Rival roba 1 carta (${drawn[0]?.name || ''}) gracias a "Halconero Real".`
        );
        sound = 'flick';
      }
    }
    executedAny = true;
  }

  // Sir Owen: roba 3 cartas y descarta 2
  else if (cardNameUpper.includes('SIR OWEN') || abilityText.includes('roba 3 cartas y descarta 2')) {
    const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 3);
    updatedPlayer = withDraw;

    if (updatedPlayer.mano.length > 0) {
      const neededDiscard = Math.min(2, updatedPlayer.mano.length);
      pendingDiscard = {
        targetZone: 'mano',
        targetOwner: isCpu ? 'rival' : 'player',
        count: neededDiscard,
        reason: 'Sir Owen: Robaste 3 cartas. Debes seleccionar qué cartas deseas descartar al Cementerio.',
        cardName: card.name,
        invokingCard: card,
      };
      logClauses.push(
        `Sir Owen: Roba 3 cartas (${drawn.map((c) => c.name).join(', ')}). Selecciona ${neededDiscard} carta(s) de la mano para descartar.`
      );
    } else {
      logClauses.push(`Sir Owen: Roba 3 cartas (${drawn.map((c) => c.name).join(', ')}).`);
    }
    sound = 'flick';
    executedAny = true;
  }

  // Duendes: Cuando Duendes entre en juego, debes descartar 1 carta.
  else if (cardNameUpper.includes('DUENDES') || (abilityText.includes('duendes') && abilityText.includes('descartar 1 carta'))) {
    if (updatedPlayer.mano.length > 0) {
      pendingDiscard = {
        targetZone: 'mano',
        targetOwner: isCpu ? 'rival' : 'player',
        count: 1,
        reason: 'Duendes: Al entrar en juego, debes seleccionar 1 carta de tu mano para descartar al Cementerio.',
        cardName: card.name,
        invokingCard: card,
      };
      logClauses.push('Duendes: Al entrar en juego, debes seleccionar 1 carta de tu mano para descartar.');
    } else {
      logClauses.push('Duendes entra en juego.');
    }
    sound = 'flick';
    executedAny = true;
  }

  // Flecha Ácida: Destruye un Aliado oponente de fuerza 2 o menor. Luego roba 1 carta.
  else if (cardNameUpper.includes('FLECHA') || abilityText.includes('destruye un aliado oponente de fuerza 2 o menor')) {
    const candidates = [
      ...updatedRival.lineaDefensa.map((a) => ({ ally: a, zone: 'defensa' as const })),
      ...(updatedRival.lineaAtaque || []).map((a) => ({ ally: a, zone: 'ataque' as const })),
    ].filter(({ ally }) => ally.currentStrength <= 2 && (!isTalismanCard || !isAllyImmuneToTalismans(ally, updatedRival)));

    if (candidates.length === 0) {
      logClauses.push('🏹 Flecha Ácida: No hay Aliados oponentes de fuerza 2 o menor en juego.');
      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
      updatedPlayer = withDraw;
      if (drawn.length > 0) {
        logClauses.push(`Robas 1 carta ("${drawn[0].name}").`);
      }
      sound = 'damage';
      executedAny = true;
    } else if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🏹 Flecha Ácida: Elige qué Aliado oponente de fuerza 2 o menor deseas destruir.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'FLECHA ÁCIDA — ELEGIR OBJETIVO',
          cardName: card.name,
          description: 'Destruye un Aliado oponente de fuerza 2 o menor. Luego roba 1 carta. Selecciona tu objetivo:',
          options: candidates.map(({ ally, zone }) => ({
            id: ally.instanceId,
            label: `${ally.card.name} (${ally.currentStrength} F) [${zone === 'defensa' ? 'Defensa' : 'Ataque'}]`,
            description: `Destruir a "${ally.card.name}" y robar 1 carta.`,
            icon: '🏹',
          })),
          invokingCard: card,
        },
      };
    } else {
      const chosenId =
        chosenOptionId ||
        [...candidates].sort((a, b) => b.ally.currentStrength - a.ally.currentStrength)[0].ally.instanceId;
      const targetObj = candidates.find((o) => o.ally.instanceId === chosenId) || candidates[0];
      const target = targetObj.ally;

      if (targetObj.zone === 'defensa') {
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId);
      } else {
        updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== target.instanceId);
      }
      updatedRival = routeDestroyedAllyToZone(updatedRival, target).nextState;

      handleDestroyedAllyEffects(target, 'opp');

      logClauses.push(`🏹 Flecha Ácida impacta y destruye a "${target.card.name}" (${target.currentStrength} F).`);

      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
      updatedPlayer = withDraw;
      if (drawn.length > 0) {
        logClauses.push(`Robas 1 carta ("${drawn[0].name}").`);
      }
      sound = 'damage';
      executedAny = true;
    }
  }

  // Legado del Bosque: Cada jugador baraja 2 cartas de su cementerio con su mazo castillo y luego roba 1 carta
  else if (cardNameUpper.includes('LEGADO DEL BOSQUE')) {
    const pEligible = updatedPlayer.cementerio.filter((c) => !isProtectedByElPoeta(c.name, updatedPlayer, updatedRival));
    const pRecycled = pEligible.slice(0, 2);
    const pRecycledIds = new Set(pRecycled.map((c) => c.id));
    updatedPlayer.cementerio = updatedPlayer.cementerio.filter((c) => !pRecycledIds.has(c.id));
    updatedPlayer.castillo = [...updatedPlayer.castillo, ...pRecycled].sort(() => Math.random() - 0.5);

    const rEligible = updatedRival.cementerio.filter((c) => !isProtectedByElPoeta(c.name, updatedPlayer, updatedRival));
    const rRecycled = rEligible.slice(0, 2);
    const rRecycledIds = new Set(rRecycled.map((c) => c.id));
    updatedRival.cementerio = updatedRival.cementerio.filter((c) => !rRecycledIds.has(c.id));
    updatedRival.castillo = [...updatedRival.castillo, ...rRecycled].sort(() => Math.random() - 0.5);

    const { player: withDraw, drawn: pDrawn } = drawCardsFromCastillo(updatedPlayer, 1);
    updatedPlayer = withDraw;
    const { player: withRivalDraw, drawn: rDrawn } = drawCardsFromCastillo(updatedRival, 1);
    updatedRival = withRivalDraw;

    logClauses.push(
      `Legado del Bosque: Ambos jugadores reciclan cartas elegibles y roban 1 carta (Robaste "${pDrawn[0]?.name || ''}").`
    );
    sound = 'flick';
    executedAny = true;
  }

  // Urisk: Cada jugador roba 2 cartas
  else if (cardNameUpper.includes('URISK') || abilityText.includes('cada jugador roba 2 cartas')) {
    const { player: withDraw, drawn: pDrawn } = drawCardsFromCastillo(updatedPlayer, 2);
    updatedPlayer = withDraw;
    const { player: withRivalDraw } = drawCardsFromCastillo(updatedRival, 2);
    updatedRival = withRivalDraw;

    logClauses.push(`Urisk: Ambos jugadores roban 2 cartas (Robaste: ${pDrawn.map((c) => c.name).join(', ')}).`);
    sound = 'flick';
    executedAny = true;
  }

  // Brag: puedes barajar 1 carta de tu mano en tu mazo castillo. Luego robar 1 carta
  else if (cardNameUpper.includes('BRAG')) {
    const eligibleMano = updatedPlayer.mano.filter((c) => !isProtectedByElPoeta(c.name, updatedPlayer, updatedRival));
    if (eligibleMano.length > 0) {
      const shuffled = eligibleMano[0];
      updatedPlayer.mano = updatedPlayer.mano.filter((c) => c.id !== shuffled.id);
      updatedPlayer.castillo = [...updatedPlayer.castillo, shuffled].sort(() => Math.random() - 0.5);
    }
    const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
    updatedPlayer = withDraw;
    logClauses.push(`Brag: Baraja 1 carta de tu mano y roba 1 ("${drawn[0]?.name || ''}").`);
    sound = 'flick';
    executedAny = true;
  }

  // Totem de Nwyre: Paga 1 de oro y roba 1 carta
  else if (cardNameUpper.includes('NWYRE') && isManual) {
    if (!payGold(1)) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `⚠️ Oro insuficiente: "Tótem de Nwyre" requiere 1 de Oro disponible.`,
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
    updatedPlayer = withDraw;
    logClauses.push(`Tótem de Nwyre: Pagas 1 Oro y robas 1 carta ("${drawn[0]?.name || ''}").`);
    sound = 'flick';
    executedAny = true;
  }

  // Bors de Ganis: Cuando entra en juego, roba 1 carta
  else if (cardNameUpper.includes('BORS') || (cardNameUpper.includes('ELFO OSCURO') && !isManual)) {
    const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 1);
    updatedPlayer = withDraw;
    logClauses.push(`Robas 1 carta ("${drawn[0]?.name || ''}").`);
    sound = 'flick';
    executedAny = true;
  }

  // Cantrip / Robo general: "roba 1 carta" / "roba 2 cartas" / "roba 2" / "roba 1"
  else {
    const drawMatch =
      abilityText.match(/(?:roba|robas)\s+(\d+|una|dos|tres|cuatro)\s+carta[s]?/i) ||
      abilityText.match(/puedes\s+robar\s+(\d+|una|dos|tres)\s+carta[s]?/i) ||
      abilityText.match(/(?:roba|robas)\s+(\d+|un|una|dos|tres|cuatro)/i);

    if (drawMatch && !cardNameUpper.includes('REY ARTURO')) {
      let count = 1;
      const rawCount = drawMatch[1].toLowerCase();
      if (rawCount === 'dos' || rawCount === '2') count = 2;
      else if (rawCount === 'tres' || rawCount === '3') count = 3;
      else if (rawCount === 'cuatro' || rawCount === '4') count = 4;
      else if (rawCount === 'una' || rawCount === 'un' || rawCount === '1') count = 1;

      const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, count);
      updatedPlayer = withDraw;
      if (drawn.length > 0) {
        logClauses.push(`Robas ${drawn.length} carta(s) (${drawn.map((c) => c.name).join(', ')}).`);
        sound = 'flick';
        executedAny = true;
      }

      // Check if card also generates gold
      if (abilityText.includes('genera') || abilityText.includes('produce') || abilityText.includes('agrega')) {
        const extraGoldMatch =
          abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)(?:\s+de)?\s+oro[s]?/i) ||
          abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)/i);
        if (extraGoldMatch) {
          let gCount = 1;
          const gRaw = extraGoldMatch[1].toLowerCase();
          if (gRaw === 'dos' || gRaw === '2') gCount = 2;
          else if (gRaw === 'tres' || gRaw === '3') gCount = 3;
          else if (gRaw === 'cuatro' || gRaw === '4') gCount = 4;
          const extraTokens = Array.from({ length: gCount }, (_, idx) =>
            createTemporaryGoldToken(`Oro de ${card.name} (${idx + 1})`)
          );
          updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...extraTokens];
          updatedPlayer.reservaOro += gCount;
          logClauses.push(`Además generas +${gCount} Oro en tu Reserva.`);
        }
      }
    }

    if (!executedAny && !isManual) {
      if (abilityText.includes('genera') || abilityText.includes('produce') || abilityText.includes('agrega')) {
        const extraGoldMatch =
          abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)(?:\s+de)?\s+oro[s]?/i) ||
          abilityText.match(/(?:genera|produce|agrega|añade|da)\s+(\d+|un|una|dos|tres|cuatro)/i);
        if (extraGoldMatch) {
          let gCount = 1;
          const gRaw = extraGoldMatch[1].toLowerCase();
          if (gRaw === 'dos' || gRaw === '2') gCount = 2;
          else if (gRaw === 'tres' || gRaw === '3') gCount = 3;
          else if (gRaw === 'cuatro' || gRaw === '4') gCount = 4;
          const extraTokens = Array.from({ length: gCount }, (_, idx) =>
            createTemporaryGoldToken(`Oro de ${card.name} (${idx + 1})`)
          );
          updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...extraTokens];
          updatedPlayer.reservaOro += gCount;
          logClauses.push(`Generas +${gCount} Oro en tu Reserva.`);
          sound = 'summon';
          executedAny = true;
        }
      }
    }
  }

  // =========================================================================
  // 5. OPPONENT DISCARD & MILL DAMAGE
  // =========================================================================
  if (
    abilityText.includes('mira la mano de tu oponente y descarta todos los aliados') ||
    cardNameUpper.includes('CABALLO LUNAR')
  ) {
    const nonAllies = updatedRival.mano.filter((c) => c.type !== 'Aliado');
    const discardedAllies = updatedRival.mano.filter((c) => c.type === 'Aliado');
    updatedRival.mano = nonAllies;
    updatedRival.cementerio = [...updatedRival.cementerio, ...discardedAllies];
    logClauses.push(
      `Descarta todos los Aliados de la mano rival (${discardedAllies.length} descartados: ${discardedAllies.map((c) => c.name).join(', ') || 'ninguno'}).`
    );
    executedAny = true;
  } else {
    const oppDiscardMatch =
      abilityText.match(/(?:oponente|rival)\s+(?:se\s+)?descarta\s+(?:de\s+)?(\d+|un|una|dos|tres)?\s*carta[s]?/i) ||
      abilityText.match(/descártale\s+(\d+|un|una|dos)?/i) ||
      abilityText.match(/tu oponente descarta\s+(\d+|un|una|dos)?/i);

    if (oppDiscardMatch && !cardNameUpper.includes('SIR OWEN') && !cardNameUpper.includes('HALCONERO') && !abilityText.includes('a menos que')) {
      let count = 1;
      const raw = (oppDiscardMatch[1] || '1').toLowerCase();
      if (raw === 'dos' || raw === '2') count = 2;
      else if (raw === 'tres' || raw === '3') count = 3;

      const targetHand = updatedRival.mano;
      const actualDiscard = Math.min(count, targetHand.length);
      if (actualDiscard > 0) {
        pendingDiscard = {
          targetZone: 'mano',
          targetOwner: isCpu ? 'player' : 'rival',
          count: actualDiscard,
          reason: `${card.name}: Obliga a descartar ${actualDiscard} carta(s). Elige qué carta(s) descartar al Cementerio.`,
          cardName: card.name,
          invokingCard: card,
        };
        logClauses.push(
          `${card.name}: Obliga a descartar ${actualDiscard} carta(s). Selecciona qué carta descartar.`
        );
        executedAny = true;
      }
    }
  }

  // Mill damage
  const millMatch =
    abilityText.match(/(?:tu oponente|el rival|éste)?\s*bota[r]?\s+(\d+|una|dos|tres|cuatro)\s+carta[s]?/i);

  if (
    millMatch &&
    !cardNameUpper.includes('REY ARTURO') &&
    !cardNameUpper.includes('ELLYLLON') &&
    !abilityText.includes('una vez por turno') &&
    !cardNameUpper.includes('HOBGOBLIN')
  ) {
    let count = 1;
    const raw = millMatch[1].toLowerCase();
    if (raw === 'dos' || raw === '2') count = 2;
    else if (raw === 'tres' || raw === '3') count = 3;
    else if (raw === 'cuatro' || raw === '4') count = 4;

    const actualMill = Math.min(count, updatedRival.castillo.length);
    if (actualMill > 0) {
      const milled = updatedRival.castillo.slice(0, actualMill);
      updatedRival.castillo = updatedRival.castillo.slice(actualMill);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
      logClauses.push(`El rival bota ${actualMill} carta(s) de su Mazo Castillo.`);
      sound = 'damage';
      executedAny = true;
    }
  }

  // Ellyllon: Cada vez que Ellyllon entre o salga del juego, tu oponente bota 2 cartas.
  if (cardNameUpper.includes('ELLYLLON')) {
    const mill = Math.min(2, updatedRival.castillo.length);
    const milled = updatedRival.castillo.slice(0, mill);
    updatedRival.castillo = updatedRival.castillo.slice(mill);
    updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
    logClauses.push(`🧚 Ellyllon entra en juego: Tu oponente bota ${mill} cartas de su Mazo Castillo.`);
    sound = 'damage';
    executedAny = true;
  }

  // =========================================================================
  // 6. DESTRUCTION / BOUNCE / BANISH
  // =========================================================================
  if (cardNameUpper.includes('PLAGA') || abilityText.includes('destruye dos aliados oponentes')) {
    const eligibleRivalDef = updatedRival.lineaDefensa.filter(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    const destroyCount = Math.min(2, eligibleRivalDef.length);
    if (destroyCount > 0) {
      const destroyed = eligibleRivalDef.slice(0, destroyCount);
      const destroyedIds = new Set(destroyed.map((d) => d.instanceId));
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => !destroyedIds.has(a.instanceId));
      destroyed.forEach((d) => {
        updatedRival = routeDestroyedAllyToZone(updatedRival, d).nextState;
      });
      destroyed.forEach((d) => handleDestroyedAllyEffects(d, 'opp'));
      sound = 'damage';
      logClauses.push(
        `Destruye a ${destroyCount} Aliado(s) oponente(s): ${destroyed.map((d) => `"${d.card.name}"`).join(', ')}.`
      );
      executedAny = true;
    } else if (updatedRival.lineaDefensa.length > 0 && isTalismanCard) {
      logClauses.push('🌊 Los Aliados oponentes afectados son inmunes a Talismanes.');
      sound = 'shield';
      executedAny = true;
    }
  } else if (
    cardNameUpper.includes('DRAGON NIVAL') ||
    abilityText.includes('destruidos todos los aliados de fuerza 2 o menos')
  ) {
    const rivalDestroyed = updatedRival.lineaDefensa.filter((a) => a.currentStrength <= 2);
    const rivalRemaining = updatedRival.lineaDefensa.filter((a) => a.currentStrength > 2);
    const playerDestroyed = updatedPlayer.lineaDefensa.filter(
      (a) => a.currentStrength <= 2 && a.card.id !== card.id
    );
    const playerRemaining = updatedPlayer.lineaDefensa.filter(
      (a) => a.currentStrength > 2 || a.card.id === card.id
    );

    updatedRival.lineaDefensa = rivalRemaining;
    rivalDestroyed.forEach((d) => {
      updatedRival = routeDestroyedAllyToZone(updatedRival, d).nextState;
    });

    updatedPlayer.lineaDefensa = playerRemaining;
    playerDestroyed.forEach((d) => {
      updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, d).nextState;
    });

    rivalDestroyed.forEach((d) => handleDestroyedAllyEffects(d, 'opp'));
    playerDestroyed.forEach((d) => handleDestroyedAllyEffects(d, 'caster'));

    sound = 'damage';
    logClauses.push(
      `Tormenta de Nieve: Destruye todos los Aliados con fuerza 2 o menos en mesa (${rivalDestroyed.length} rivales, ${playerDestroyed.length} propios).`
    );
    executedAny = true;
  } else if (
    cardNameUpper.includes('GUILLOTINA') ||
    cardNameUpper.includes('CUATRO FUERTES VIENTOS') ||
    abilityText.includes('mayor fuerza')
  ) {
    const allRivalAllies = [...(updatedRival.lineaAtaque || []), ...updatedRival.lineaDefensa].filter(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (allRivalAllies.length > 0) {
      const sorted = [...allRivalAllies].sort(
        (a, b) => b.currentStrength - a.currentStrength
      );
      const target = sorted[0];
      updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter(
        (a) => a.instanceId !== target.instanceId
      );
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter(
        (a) => a.instanceId !== target.instanceId
      );
      updatedRival = routeDestroyedAllyToZone(updatedRival, target).nextState;
      handleDestroyedAllyEffects(target, 'opp');
      sound = 'damage';
      logClauses.push(
        `🌪️ Cuatro Fuertes Vientos: Destruye al Aliado oponente más fuerte: "${target.card.name}" (${target.currentStrength} F).`
      );
      executedAny = true;
    } else {
      logClauses.push(
        updatedRival.lineaDefensa.length + (updatedRival.lineaAtaque?.length || 0) > 0 && isTalismanCard
          ? '🌊 Cuatro Fuertes Vientos: Los Aliados oponentes no pueden ser afectados por Talismanes.'
          : '🌪️ Cuatro Fuertes Vientos: El oponente no tiene Aliados en juego para destruir.'
      );
      executedAny = true;
    }
  } else if (
    cardNameUpper.includes('MIRADA DE MORDRED') ||
    (abilityText.includes('declarar tu bloqueo') && abilityText.includes('vuelven a la línea de defensa'))
  ) {
    const returning = updatedPlayer.lineaAtaque || [];
    updatedPlayer.lineaAtaque = [];
    updatedPlayer.lineaDefensa = [
      ...updatedPlayer.lineaDefensa,
      ...returning.map((a) => ({
        ...a,
        exhausted: false,
        canAttack: true,
      })),
    ];
    sound = 'shield';
    logClauses.push(
      `👁️ La Mirada de Mordred: Tus ${returning.length} Aliado(s) en Línea de Ataque regresan a la Línea de Defensa y pueden ser declarados bloqueadores.`
    );
    executedAny = true;
  } else if (
    cardNameUpper.includes('CONGELAR') ||
    (abilityText.includes('en respuesta a un ataque') && abilityText.includes('pierde su habilidad'))
  ) {
    const rivalAllies = [...(updatedRival.lineaAtaque || []), ...updatedRival.lineaDefensa].filter(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (rivalAllies.length > 0) {
      const target = rivalAllies[0];
      updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).map((a) =>
        a.instanceId === target.instanceId ? { ...a, card: { ...a.card, ability: '' } } : a
      );
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.map((a) =>
        a.instanceId === target.instanceId ? { ...a, card: { ...a.card, ability: '' } } : a
      );
      sound = 'flick';
      logClauses.push(
        `❄️ Congelar: El Aliado rival "${target.card.name}" pierde su habilidad hasta el final del turno.`
      );
      executedAny = true;
    } else if (isTalismanCard) {
      sound = 'shield';
      logClauses.push('🌊 Congelar: No hay Aliados oponentes que puedan ser afectados por Talismanes.');
      executedAny = true;
    }
  } else if (
    cardNameUpper.includes('LEPRECHAUN') ||
    (abilityText.includes('en respuesta a un ataque') && abilityText.includes('- 1 a la fuerza'))
  ) {
    updatedRival.lineaDefensa = updatedRival.lineaDefensa.map((a) =>
      isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)
        ? a
        : {
            ...a,
            currentStrength: Math.max(0, a.currentStrength - 1),
            turnStrengthBonus: (a.turnStrengthBonus || 0) - 1,
          }
    );
    updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).map((a) =>
      isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)
        ? a
        : {
            ...a,
            currentStrength: Math.max(0, a.currentStrength - 1),
            turnStrengthBonus: (a.turnStrengthBonus || 0) - 1,
          }
    );
    sound = 'damage';
    logClauses.push(
      `🍀 Leprechaun: Todos los Aliados oponentes afectados sufren -1 a la Fuerza hasta el final del turno.`
    );
    executedAny = true;
  } else if (
    cardNameUpper.includes('CAPA DE INVISIBILIDAD') ||
    abilityText.includes('ésta es barajada en su mazo castillo')
  ) {
    if (options?.triggerSourceCard && options.triggerSourceCard.type !== 'Oro') {
      if (
        isTalismanCard &&
        options.triggerSourceCard.type === 'Aliado' &&
        updatedRival.dragonsImmuneToTalismansThisTurn &&
        isDragonRace(options.triggerSourceCard.race)
      ) {
        logClauses.push(
          `🌊 Dragón del Agua protege a "${options.triggerSourceCard.name}": Los Aliados Dragón no pueden ser afectados por Talismanes este turno.`
        );
        sound = 'shield';
        executedAny = true;
      } else if (isProtectedByElPoeta(options.triggerSourceCard.name, updatedPlayer, updatedRival)) {
        logClauses.push(
          `🛡️ "El Poeta" protege a "${options.triggerSourceCard.name}": No puede ser afectada por efectos que la barajen.`
        );
        sound = 'shield';
        executedAny = true;
      } else {
        const srcId = options.triggerSourceCard.id;
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.card.id !== srcId);
        updatedRival.lineaApoyo = updatedRival.lineaApoyo.filter((s) => s.card.id !== srcId);
        updatedRival.castillo = [...updatedRival.castillo, options.triggerSourceCard].sort(
          () => Math.random() - 0.5
        );
        sound = 'flick';
        logClauses.push(
          `🧥 Capa de Invisibilidad: "${options.triggerSourceCard.name}" es barajada de regreso en el Mazo Castillo rival.`
        );
        executedAny = true;
      }
    } else {
      const candidate = [...updatedRival.lineaDefensa].reverse().find(
        (a) =>
          !isProtectedByElPoeta(a.card.name, updatedPlayer, updatedRival) &&
          (!isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival))
      );
      if (candidate) {
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== candidate.instanceId);
        updatedRival.castillo = [...updatedRival.castillo, candidate.card].sort(
          () => Math.random() - 0.5
        );
        sound = 'flick';
        logClauses.push(
          `🧥 Capa de Invisibilidad: Baraja al Aliado rival "${candidate.card.name}" de regreso en su Mazo Castillo.`
        );
        executedAny = true;
      } else {
        logClauses.push('🛡️ Los Aliados rivales están protegidos y no pueden ser afectados.');
        executedAny = true;
      }
    }
  } else if (
    cardNameUpper.includes('LA ESPADA EN LA PIEDRA') ||
    cardNameUpper.includes('ESPADA EN LA PIEDRA')
  ) {
    if (isReyArturoInPlay(updatedPlayer, updatedRival)) {
      sound = 'shield';
      logClauses.push(
        `🗡️ La Espada en la Piedra: Rey Arturo Pendragón está en juego, por lo que los Aliados Caballero pueden atacar normalmente.`
      );
      executedAny = true;
    } else {
      updatedPlayer = {
        ...updatedPlayer,
        knightsCannotAttackTurns: Math.max(updatedPlayer.knightsCannotAttackTurns || 0, 3),
      };
      updatedRival = {
        ...updatedRival,
        knightsCannotAttackTurns: Math.max(updatedRival.knightsCannotAttackTurns || 0, 3),
      };
      sound = 'shield';
      logClauses.push(
        `🗡️ La Espada en la Piedra: Rey Arturo Pendragón no está en juego. ¡Ningún Aliado de raza Caballero podrá ser declarado atacante durante los siguientes 2 turnos!`
      );
      executedAny = true;
    }
  } else if (isAtaqueDeAlientoCard(card)) {
    const damageDealt = typeof options?.lastDamageDealt === 'number' ? options.lastDamageDealt : 0;
    if (damageDealt <= 0) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage:
          '⚠️ Ataque de Aliento solo puede jugarse en respuesta después de resolver daño (> 0) contra tu Mazo Castillo.',
        abilityName: card.name,
        activatedSuccessfully: false,
      };
    }
    const millCount = Math.min(damageDealt, updatedRival.castillo.length);
    const milled = updatedRival.castillo.slice(0, millCount);
    updatedRival.castillo = updatedRival.castillo.slice(millCount);
    updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
    sound = 'damage';
    logClauses.push(
      `🐉 Ataque de Aliento: En respuesta a resolver el daño de ataque (${damageDealt}), tu oponente recibe el mismo daño (${millCount} carta(s) al Cementerio).`
    );
    executedAny = true;
  } else if (
    cardNameUpper.includes('ATAQUE SORPRESA') ||
    (abilityText.includes('en respuesta a resolver el daño') && abilityText.includes('reciba el mismo daño'))
  ) {
    const damageDealt = options?.lastDamageDealt || 3;
    const millCount = Math.min(damageDealt, updatedRival.castillo.length);
    const milled = updatedRival.castillo.slice(0, millCount);
    updatedRival.castillo = updatedRival.castillo.slice(millCount);
    updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
    sound = 'damage';
    logClauses.push(
      `💥 ${card.name}: En respuesta a resolver el daño, tu oponente recibe el mismo daño (${millCount} carta(s) al Cementerio).`
    );
    executedAny = true;
  } else if (
    cardNameUpper.includes('ESTAMPIDA') ||
    (abilityText.includes('finalizar tu turno') && abilityText.includes('estampida'))
  ) {
    const chosen = updatedRival.lineaDefensa.find(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (chosen) {
      sound = 'damage';
      logClauses.push(
        `🦬 Estampida: "${chosen.card.name}" del oponente queda obligado a atacar en su próximo turno o será destruido.`
      );
      executedAny = true;
    } else if (isTalismanCard && updatedRival.lineaDefensa.length > 0) {
      sound = 'shield';
      logClauses.push('🌊 Estampida: Los Aliados oponentes no pueden ser afectados por Talismanes.');
      executedAny = true;
    }
  } else if (cardNameUpper.includes('DESLEAL') || abilityText.includes('destierra un aliado oponente')) {
    const target = updatedRival.lineaDefensa.find(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (target) {
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId);
      updatedRival.destierro = [
        ...updatedRival.destierro,
        target.card,
        ...(target.attachedWeapons || []),
      ];
      sound = 'shield';
      logClauses.push(`Destierra al Aliado oponente "${target.card.name}" a la Zona de Destierro.`);
      executedAny = true;
    } else if (isTalismanCard && updatedRival.lineaDefensa.length > 0) {
      sound = 'shield';
      logClauses.push('🌊 Desleal: Los Aliados oponentes no pueden ser afectados por Talismanes.');
      executedAny = true;
    }
  } else if (
    cardNameUpper.includes('LLEWELYN') ||
    cardNameUpper.includes('LLEWEN') ||
    abilityText.includes('súbelo a su mano') ||
    abilityText.includes('sube a su mano')
  ) {
    const oppAllies = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])];
    if (oppAllies.length === 0) {
      logClauses.push('🎭 Llewelyn Voz de Plata: El oponente no tiene Aliados en juego para subir a su mano.');
      executedAny = true;
    } else if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🎭 Llewelyn Voz de Plata: Elige qué Aliado oponente debe volver a la mano de su dueño.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'LLEWELYN VOZ DE PLATA — ELEGIR ALIADO',
          cardName: card.name,
          description: 'Elige un Aliado oponente para subirlo a la mano de su dueño:',
          options: oppAllies.map((a) => ({
            id: a.instanceId,
            label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
            description: `Regresa "${a.card.name}" a la mano de su dueño${a.attachedWeapons?.length ? ` (sus ${a.attachedWeapons.length} arma(s) van al Cementerio)` : ''}.`,
            icon: '🎭',
          })),
          invokingCard: card,
        },
      };
    } else {
      const chosenId =
        chosenOptionId ||
        [...oppAllies].sort((a, b) => b.currentStrength - a.currentStrength)[0]?.instanceId;
      const target = oppAllies.find((a) => a.instanceId === chosenId) || oppAllies[0];
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId);
      updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== target.instanceId);
      updatedRival.mano = [...updatedRival.mano, target.card];
      const weapons = target.attachedWeapons || [];
      if (weapons.length > 0) {
        updatedRival.cementerio = [...updatedRival.cementerio, ...weapons];
      }
      sound = 'flick';
      logClauses.push(`🎭 Llewelyn Voz de Plata: Regresa al Aliado rival "${target.card.name}" a la mano de su dueño.`);
      executedAny = true;
    }
  } else if (cardNameUpper.includes('PERSIVAL') || abilityText.includes('baraja un aliado oponente')) {
    const eligibleAllies = updatedRival.lineaDefensa.filter(
      (a) =>
        !isProtectedByElPoeta(a.card.name, updatedPlayer, updatedRival) &&
        (!isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival))
    );
    if (eligibleAllies.length > 0) {
      const target = eligibleAllies[0];
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId);
      updatedRival.castillo = [...updatedRival.castillo, target.card].sort(
        () => Math.random() - 0.5
      );
      const weapons = target.attachedWeapons || [];
      if (weapons.length > 0) {
        updatedRival.cementerio = [...updatedRival.cementerio, ...weapons];
      }
      sound = 'flick';
      logClauses.push(`Baraja al Aliado rival "${target.card.name}" de regreso en su Mazo Castillo.`);
      executedAny = true;
    } else if (updatedRival.lineaDefensa.length > 0) {
      sound = 'shield';
      logClauses.push('🛡️ El Aliado rival está protegido y no puede ser afectado por este efecto.');
      executedAny = true;
    }
  } else if (
    cardNameUpper.includes('BOLA DE FUEGO') ||
    abilityText.includes('destruye una carta en juego, que no sea un oro')
  ) {
    interface DestructibleTarget {
      id: string;
      label: string;
      description: string;
      owner: 'rival' | 'player';
      zone: 'defensa' | 'ataque' | 'apoyo';
      card: CardData;
      ally?: AllyInPlay;
      support?: SupportInPlay;
    }
    const targets: DestructibleTarget[] = [];

    // Rival defense allies
    updatedRival.lineaDefensa.forEach((a) => {
      if (isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)) return;
      targets.push({
        id: a.instanceId,
        label: `${a.card.name} (${a.currentStrength} F) [Rival - Defensa]`,
        description: `Aliado rival en Defensa. ${a.attachedWeapons?.length ? `Tiene ${a.attachedWeapons.length} arma(s).` : ''}`,
        owner: 'rival',
        zone: 'defensa',
        card: a.card,
        ally: a,
      });
    });

    // Rival attack allies
    (updatedRival.lineaAtaque || []).forEach((a) => {
      if (isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)) return;
      targets.push({
        id: a.instanceId,
        label: `${a.card.name} (${a.currentStrength} F) [Rival - Ataque]`,
        description: `Aliado atacante rival.`,
        owner: 'rival',
        zone: 'ataque',
        card: a.card,
        ally: a,
      });
    });

    // Rival support line
    updatedRival.lineaApoyo.forEach((s) => {
      targets.push({
        id: s.instanceId,
        label: `${s.card.name} [Rival - ${s.card.type}]`,
        description: `${s.card.type} en la Línea de Apoyo rival.`,
        owner: 'rival',
        zone: 'apoyo',
        card: s.card,
        support: s,
      });
    });

    // Player defense allies
    updatedPlayer.lineaDefensa.forEach((a) => {
      if (isTalismanCard && isAllyImmuneToTalismans(a, updatedPlayer)) return;
      targets.push({
        id: a.instanceId,
        label: `${a.card.name} (${a.currentStrength} F) [Propio - Defensa]`,
        description: `Aliado propio en Defensa.`,
        owner: 'player',
        zone: 'defensa',
        card: a.card,
        ally: a,
      });
    });

    // Player support line
    updatedPlayer.lineaApoyo.forEach((s) => {
      targets.push({
        id: s.instanceId,
        label: `${s.card.name} [Propio - ${s.card.type}]`,
        description: `${s.card.type} en tu Línea de Apoyo.`,
        owner: 'player',
        zone: 'apoyo',
        card: s.card,
        support: s,
      });
    });

    if (targets.length === 0) {
      logClauses.push('Bola de Fuego: No hay cartas en juego (que no sean Oro) para destruir.');
      executedAny = true;
    } else if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🔥 Bola de Fuego: Elige qué carta en juego deseas destruir.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'BOLA DE FUEGO — ELEGIR OBJETIVO',
          cardName: card.name,
          description: 'Destruye una carta en juego, que no sea un oro. Elige tu objetivo:',
          options: targets.map((t) => ({
            id: t.id,
            label: t.label,
            description: t.description,
            icon: '🔥',
          })),
          invokingCard: card,
        },
      };
    } else {
      const targetId = chosenOptionId || targets.sort((a, b) => (b.ally?.currentStrength || 0) - (a.ally?.currentStrength || 0))[0]?.id;
      const target = targets.find((t) => t.id === targetId) || targets[0];

      if (target.owner === 'rival') {
        if (target.zone === 'defensa') {
          updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.id);
          if (target.ally) {
            updatedRival = routeDestroyedAllyToZone(updatedRival, target.ally).nextState;
            handleDestroyedAllyEffects(target.ally, 'opp');
          }
        } else if (target.zone === 'ataque') {
          updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== target.id);
          if (target.ally) {
            updatedRival = routeDestroyedAllyToZone(updatedRival, target.ally).nextState;
            handleDestroyedAllyEffects(target.ally, 'opp');
          }
        } else {
          updatedRival.lineaApoyo = updatedRival.lineaApoyo.filter((s) => s.instanceId !== target.id);
          updatedRival.cementerio = [...updatedRival.cementerio, target.card];
          destroyedCardsForSave.push({ card: target.card, owner: oppRealOwner, kind: 'support' });
        }
      } else {
        if (target.zone === 'defensa') {
          updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.instanceId !== target.id);
          if (target.ally) {
            updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, target.ally).nextState;
            handleDestroyedAllyEffects(target.ally, 'caster');
          }
        } else {
          updatedPlayer.lineaApoyo = updatedPlayer.lineaApoyo.filter((s) => s.instanceId !== target.id);
          updatedPlayer.cementerio = [...updatedPlayer.cementerio, target.card];
          destroyedCardsForSave.push({ card: target.card, owner: casterRealOwner, kind: 'support' });
        }
      }
      sound = 'damage';
      logClauses.push(`🔥 Bola de Fuego: Destruye a "${target.card.name}". Enviada al Cementerio.`);
      executedAny = true;
    }
  }

  // La Traición de Lancelot: Destruye uno de tus Aliados para que tu oponente bote tantas cartas como fuerza tenga el Aliado.
  else if (
    cardNameUpper.includes('TRAICION DE LANCELOT') ||
    cardNameUpper.includes('TRAICIÓN DE LANCELOT') ||
    (abilityText.includes('destruye uno de tus aliados') && abilityText.includes('fuerza tenga el aliado'))
  ) {
    const myAllies = [...updatedPlayer.lineaDefensa, ...(updatedPlayer.lineaAtaque || [])].filter(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedPlayer)
    );
    if (myAllies.length === 0) {
      logClauses.push('La Traición de Lancelot: No controlas ningún Aliado afectable en juego para destruir.');
      executedAny = true;
    } else if (!chosenOptionId && !isCpu) {
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🗡️ La Traición de Lancelot: Elige qué Aliado tuyo deseas destruir.',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'LA TRAICIÓN DE LANCELOT',
          cardName: card.name,
          description: 'Destruye uno de tus Aliados para que tu oponente bote tantas cartas de su Mazo Castillo como fuerza tenga el Aliado:',
          options: myAllies.map((a) => ({
            id: a.instanceId,
            label: `${a.card.name} (${a.currentStrength} F)`,
            description: `Destruir a este Aliado para que el rival bote ${a.currentStrength} carta(s).`,
            icon: '🗡️',
          })),
          invokingCard: card,
        },
      };
    } else {
      const chosenId = chosenOptionId || [...myAllies].sort((a, b) => b.currentStrength - a.currentStrength)[0].instanceId;
      const chosenAlly = myAllies.find((a) => a.instanceId === chosenId) || myAllies[0];
      const str = chosenAlly.currentStrength;

      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.instanceId !== chosenAlly.instanceId);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.instanceId !== chosenAlly.instanceId);
      updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, chosenAlly).nextState;

      handleDestroyedAllyEffects(chosenAlly, 'caster');

      const mill = Math.min(str, updatedRival.castillo.length);
      const milled = updatedRival.castillo.slice(0, mill);
      updatedRival.castillo = updatedRival.castillo.slice(mill);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];

      sound = 'damage';
      logClauses.push(`🗡️ La Traición de Lancelot: Destruyes a "${chosenAlly.card.name}" (${str} F). Tu rival bota ${mill} carta(s) de su Mazo Castillo.`);
      executedAny = true;
    }
  } else if (
    abilityText.includes('destruye un aliado oponente') ||
    abilityText.includes('destruye a un aliado')
  ) {
    const target = updatedRival.lineaDefensa.find(
      (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
    );
    if (target) {
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.instanceId);
      updatedRival = routeDestroyedAllyToZone(updatedRival, target).nextState;
      handleDestroyedAllyEffects(target, 'opp');
      sound = 'damage';
      logClauses.push(`Destruye al Aliado rival "${target.card.name}".`);
      executedAny = true;
    } else if (isTalismanCard && updatedRival.lineaDefensa.length > 0) {
      sound = 'shield';
      logClauses.push('🌊 Los Aliados oponentes son inmunes a Talismanes este turno.');
      executedAny = true;
    }
  }

  // =========================================================================
  // 6.5. RESTRICTIONS TO DEFEND / BLOCK (Talismans & Effects)
  // "si un talismán dice que un aliado no puede defender este no podrá bloquear ataque"
  // =========================================================================
  const isCannotDefendEffect =
    abilityText.includes('no puede defender') ||
    abilityText.includes('no pueda defender') ||
    abilityText.includes('no podrá defender') ||
    abilityText.includes('no podra defender') ||
    abilityText.includes('no pueden defender') ||
    abilityText.includes('no puedan defender') ||
    abilityText.includes('no puede bloquear') ||
    abilityText.includes('no pueda bloquear') ||
    abilityText.includes('no podrá bloquear') ||
    abilityText.includes('no podra bloquear') ||
    abilityText.includes('no pueden bloquear') ||
    abilityText.includes('no puedan bloquear');

  if (isCannotDefendEffect && (!isManual || (isManual && (abilityText.includes('no pueda bloquear') || abilityText.includes('no puede defender'))))) {
    const affectsAllRival =
      abilityText.includes('todos los aliados oponentes') ||
      abilityText.includes('los aliados oponentes no') ||
      abilityText.includes('todos los defensores');

    if (affectsAllRival) {
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.map((a) =>
        isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)
          ? a
          : { ...a, cannotDefend: true }
      );
      logClauses.push('🚫 Los Aliados oponentes afectados no podrán defender ni bloquear ataques durante este turno.');
      sound = 'shield';
      executedAny = true;
    } else {
      const eligibleDefenders = updatedRival.lineaDefensa.filter(
        (a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival)
      );
      if (isCpu) {
        if (eligibleDefenders.length > 0) {
          const sorted = [...eligibleDefenders].sort((a, b) => b.currentStrength - a.currentStrength);
          const target = sorted[0];
          updatedRival.lineaDefensa = updatedRival.lineaDefensa.map((a) =>
            a.instanceId === target.instanceId ? { ...a, cannotDefend: true } : a
          );
          logClauses.push(`🚫 Tu "${target.card.name}" (${target.currentStrength} F) no podrá defender ni bloquear ataques este turno.`);
          sound = 'shield';
          executedAny = true;
        }
      } else {
        if (chosenOptionId) {
          updatedRival.lineaDefensa = updatedRival.lineaDefensa.map((a) =>
            a.instanceId === chosenOptionId && (!isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival))
              ? { ...a, cannotDefend: true }
              : a
          );
          const chosen = updatedRival.lineaDefensa.find((a) => a.instanceId === chosenOptionId);
          logClauses.push(
            `🚫 "${chosen?.card.name || 'Aliado rival'}" no podrá defender ni bloquear ataques durante este turno.`
          );
          sound = 'shield';
          executedAny = true;
        } else if (eligibleDefenders.length > 0) {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: `Elige qué Aliado oponente no podrá defender ni bloquear ataques este turno.`,
            abilityName: card.name,
            activatedSuccessfully: true,
            pendingChoice: {
              title: card.name.toUpperCase(),
              cardName: card.name,
              description: 'Selecciona qué Aliado oponente no podrá bloquear ataques este turno:',
              options: eligibleDefenders.map((a) => ({
                id: a.instanceId,
                label: `${a.card.name} (${a.currentStrength} F)`,
                description: `Raza: ${a.card.race || 'Sin Raza'}. Quedará inhabilitado para bloquear ataques este turno.`,
                icon: '🚫',
              })),
              invokingCard: card,
            },
          };
        } else {
          logClauses.push('El oponente no tiene Aliados afectables en Línea de Defensa para inhabilitar.');
          executedAny = true;
        }
      }
    }
  }

  // =========================================================================
  // 6.6. STRENGTH MODIFIERS (BUFFS & DEBUFFS FROM TALISMANS & ENTRY ABILITIES)
  // =========================================================================
  const isActivatedInPlayCard = hasActivatedInPlayAbility(card);
  const debuffMatch =
    !isManual &&
    !isActivatedInPlayCard &&
    (abilityText.match(/gana[n]?\s*-\s*(\d+)/i) ||
      abilityText.match(/pierde[n]?\s*(\d+)\s*(?:a\s+la\s+)?fuerza/i) ||
      abilityText.match(/pierde[n]?\s*(\d+)\s*de\s*fuerza/i) ||
      abilityText.match(/resta[n]?\s*(\d+)\s*(?:a\s+la\s+)?fuerza/i) ||
      abilityText.match(/-\s*(\d+)\s*a\s*la\s*fuerza/i) ||
      (abilityText.includes('fuerza 0') || abilityText.includes('fuerza cero') ? ['fuerza 0', '0'] : null));

  const buffMatch =
    !isManual &&
    !isActivatedInPlayCard &&
    !debuffMatch &&
    (abilityText.match(/gana[n]?\s*\+?\s*(\d+)\s*(?:a\s+la\s+)?fuerza/i) ||
      abilityText.match(/gana[n]?\s*\+\s*(\d+)/i) ||
      abilityText.match(/\+\s*(\d+)\s*a\s*la\s*fuerza/i) ||
      abilityText.match(/aumenta[n]?\s*(?:en\s+)?(\d+)/i) ||
      (abilityText.includes('duplica su fuerza') || abilityText.includes('duplicar su fuerza') ? ['duplica', '0'] : null));

  if (debuffMatch) {
    const isZeroStrength = abilityText.includes('fuerza 0') || abilityText.includes('fuerza cero');
    const debuffVal = isZeroStrength
      ? 0
      : (parseInt(debuffMatch[1], 10) || 1);

    const affectsAllRival =
      abilityText.includes('todos los aliados oponentes') ||
      abilityText.includes('los aliados oponentes ganen') ||
      abilityText.includes('los aliados oponentes ganan') ||
      abilityText.includes('aliados oponentes ganan -');

    if (affectsAllRival) {
      const mapDebuff = (a: AllyInPlay): AllyInPlay => {
        if (isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)) return a;
        const prevF = a.currentStrength;
        const newF = Math.max(0, a.currentStrength - debuffVal);
        abilityLogger.logStrengthModification({
          sourceCardName: card.name,
          sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
          targetAlly: a,
          targetOwner: isCpu ? 'player' : 'cpu',
          changeType: 'debuff',
          amount: debuffVal,
          isPermanent: false,
          previousStrength: prevF,
          newStrength: newF,
          reason: 'Afecta a todos los Aliados oponentes hasta el final del turno.',
        });
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) - debuffVal,
          currentStrength: newF,
        };
      };
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.map(mapDebuff);
      updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).map(mapDebuff);
      logClauses.push(
        `📉 Los Aliados oponentes afectados ganan -${debuffVal} a la Fuerza hasta el final del turno.`
      );
      sound = 'damage';
      executedAny = true;
    } else {
      const allRivalAllies = [
        ...updatedRival.lineaDefensa,
        ...(updatedRival.lineaAtaque || []),
      ].filter((a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedRival));

      if (chosenOptionId) {
        const applyDebuff = (a: AllyInPlay): AllyInPlay => {
          if (a.instanceId !== chosenOptionId) return a;
          const drop = isZeroStrength ? a.currentStrength : debuffVal;
          const newF = isZeroStrength ? 0 : Math.max(0, a.currentStrength - debuffVal);
          abilityLogger.logStrengthModification({
            sourceCardName: card.name,
            sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
            targetAlly: a,
            targetOwner: isCpu ? 'player' : 'cpu',
            changeType: isZeroStrength ? 'fuerza_cero' : 'debuff',
            amount: drop,
            isPermanent: false,
            previousStrength: a.currentStrength,
            newStrength: newF,
            reason: isZeroStrength ? 'Fuerza reducida a cero hasta fin de turno.' : `Debuff de -${drop} F hasta fin de turno.`,
          });
          return {
            ...a,
            turnStrengthBonus: (a.turnStrengthBonus || 0) - drop,
            currentStrength: newF,
          };
        };
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.map(applyDebuff);
        updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).map(applyDebuff);

        const target = allRivalAllies.find((a) => a.instanceId === chosenOptionId);
        logClauses.push(
          `📉 "${target?.card.name || 'Aliado rival'}" ${
            isZeroStrength
              ? 'pasa a tener Fuerza 0'
              : `gana -${debuffVal} a la Fuerza`
          } hasta el final del turno.`
        );
        sound = 'damage';
        executedAny = true;
      } else if (allRivalAllies.length > 0) {
        if (isCpu || allRivalAllies.length === 1) {
          const sorted = [...allRivalAllies].sort((a, b) => b.currentStrength - a.currentStrength);
          const target = sorted[0];
          const drop = isZeroStrength ? target.currentStrength : debuffVal;
          const applyDebuff = (a: AllyInPlay): AllyInPlay => {
            if (a.instanceId !== target.instanceId) return a;
            const newF = isZeroStrength ? 0 : Math.max(0, a.currentStrength - debuffVal);
            abilityLogger.logStrengthModification({
              sourceCardName: card.name,
              sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
              targetAlly: a,
              targetOwner: isCpu ? 'player' : 'cpu',
              changeType: isZeroStrength ? 'fuerza_cero' : 'debuff',
              amount: drop,
              isPermanent: false,
              previousStrength: a.currentStrength,
              newStrength: newF,
              reason: isZeroStrength ? 'Fuerza reducida a cero hasta fin de turno.' : `Debuff de -${drop} F hasta fin de turno.`,
            });
            return {
              ...a,
              turnStrengthBonus: (a.turnStrengthBonus || 0) - drop,
              currentStrength: newF,
            };
          };
          updatedRival.lineaDefensa = updatedRival.lineaDefensa.map(applyDebuff);
          updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).map(applyDebuff);
          logClauses.push(
            `📉 "${target.card.name}" ${
              isZeroStrength
                ? 'pasa a tener Fuerza 0'
                : `gana -${debuffVal} a la Fuerza`
            } hasta el final del turno.`
          );
          sound = 'damage';
          executedAny = true;
        } else {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: `Elige qué Aliado oponente recibirá el efecto de Fuerza.`,
            abilityName: card.name,
            activatedSuccessfully: true,
            pendingChoice: {
              title: card.name.toUpperCase(),
              cardName: card.name,
              description: `Selecciona el Aliado oponente que ${
                isZeroStrength
                  ? 'tendrá Fuerza 0'
                  : `ganará -${debuffVal} a la Fuerza`
              } hasta el final del turno:`,
              options: allRivalAllies.map((a) => ({
                id: a.instanceId,
                label: `${a.card.name} (${a.currentStrength} F)`,
                description: `Raza: ${a.card.race || 'Sin Raza'}. Pasará a tener ${
                  isZeroStrength ? 0 : Math.max(0, a.currentStrength - debuffVal)
                } F hasta el final del turno.`,
                icon: '📉',
              })),
              invokingCard: card,
            },
          };
        }
      }
    }
  } else if (buffMatch) {
    const isMulvan =
      cardNameUpper.includes('MULVAN') || abilityText.includes('duplicar su fuerza');
    const buffVal = isMulvan ? 0 : (parseInt(buffMatch[1], 10) || 1);

    const isPermanent =
      abilityText.includes('permanente') ||
      abilityText.includes('permanentemente') ||
      abilityText.includes('de forma permanente') ||
      cardNameUpper.includes('KELPIE');

    const affectsAllFriendly =
      abilityText.includes('todos tus aliados') ||
      abilityText.includes('cada uno de tus aliados');

    if (affectsAllFriendly) {
      const applyBuff = (a: AllyInPlay): AllyInPlay => {
        if (isTalismanCard && isAllyImmuneToTalismans(a, updatedPlayer)) return a;
        const prevF = a.currentStrength;
        const newF = a.currentStrength + buffVal;
        abilityLogger.logStrengthModification({
          sourceCardName: card.name,
          sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
          targetAlly: a,
          targetOwner: isCpu ? 'cpu' : 'player',
          changeType: 'buff',
          amount: buffVal,
          isPermanent,
          previousStrength: prevF,
          newStrength: newF,
          reason: `Afecta a todos tus Aliados (${isPermanent ? 'permanente' : 'hasta fin de turno'}).`,
        });
        if (isPermanent) {
          return {
            ...a,
            permanentStrengthBonus: (a.permanentStrengthBonus || 0) + buffVal,
            currentStrength: newF,
          };
        }
        return {
          ...a,
          turnStrengthBonus: (a.turnStrengthBonus || 0) + buffVal,
          currentStrength: newF,
        };
      };
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyBuff);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyBuff);
      logClauses.push(
        `🛡️ Tus Aliados afectados ganan +${buffVal} a la Fuerza ${
          isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
        }.`
      );
      sound = 'victory';
      executedAny = true;
    } else {
      let candidates = [
        ...updatedPlayer.lineaDefensa,
        ...(updatedPlayer.lineaAtaque || []),
      ].filter((a) => !isTalismanCard || !isAllyImmuneToTalismans(a, updatedPlayer));

      if (
        abilityText.includes('un dragón') ||
        abilityText.includes('un dragon') ||
        cardNameUpper.includes('KELPIE')
      ) {
        candidates = candidates.filter((a) => a.card.race === 'Dragón');
      } else if (abilityText.includes('un faerie') || abilityText.includes('un feérico')) {
        candidates = candidates.filter((a) => a.card.race === 'Faerie');
      } else if (abilityText.includes('un caballero')) {
        candidates = candidates.filter((a) => isEffectiveCaballero(a, updatedPlayer));
      } else if (abilityText.includes('porte un arma') || abilityText.includes('porte arma')) {
        candidates = candidates.filter((a) => (a.attachedWeapons?.length || 0) > 0);
      }

      if (chosenOptionId) {
        const applyBuff = (a: AllyInPlay): AllyInPlay => {
          if (a.instanceId !== chosenOptionId) return a;
          const finalBonus = isMulvan ? a.currentStrength : buffVal;
          const prevF = a.currentStrength;
          const newF = a.currentStrength + finalBonus;
          abilityLogger.logStrengthModification({
            sourceCardName: card.name,
            sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
            targetAlly: a,
            targetOwner: isCpu ? 'cpu' : 'player',
            changeType: isMulvan ? 'duplicar' : 'buff',
            amount: finalBonus,
            isPermanent,
            previousStrength: prevF,
            newStrength: newF,
            reason: isMulvan ? 'Duplica su fuerza hasta fin de turno.' : `Bono de +${finalBonus} F.`,
          });
          if (isPermanent) {
            return {
              ...a,
              permanentStrengthBonus: (a.permanentStrengthBonus || 0) + finalBonus,
              currentStrength: newF,
              unblockable: cardNameUpper.includes('KELPIE') ? true : a.unblockable,
              permanentUnblockable: cardNameUpper.includes('KELPIE') ? true : a.permanentUnblockable,
            };
          }
          return {
            ...a,
            turnStrengthBonus: (a.turnStrengthBonus || 0) + finalBonus,
            currentStrength: newF,
            banishAtTurnEnd: isMulvan ? true : a.banishAtTurnEnd,
          };
        };
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyBuff);
        updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyBuff);

        const chosen = candidates.find((a) => a.instanceId === chosenOptionId);
        logClauses.push(
          `🛡️ "${chosen?.card.name || 'Aliado'}" gana +${
            isMulvan ? chosen?.currentStrength : buffVal
          } a la Fuerza ${
            isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
          }${cardNameUpper.includes('KELPIE') ? ' y se considera imbloqueable' : ''}.`
        );
        sound = 'summon';
        executedAny = true;
      } else if (candidates.length > 0) {
        if (candidates.length === 1 || isCpu) {
          const target = [...candidates].sort((a, b) => b.currentStrength - a.currentStrength)[0];
          const finalBonus = isMulvan ? target.currentStrength : buffVal;
          const applyBuff = (a: AllyInPlay): AllyInPlay => {
            if (a.instanceId !== target.instanceId) return a;
            const prevF = a.currentStrength;
            const newF = a.currentStrength + finalBonus;
            abilityLogger.logStrengthModification({
              sourceCardName: card.name,
              sourceType: card.type === 'Talismán' ? 'Talismán' : 'Habilidad_Entrada',
              targetAlly: a,
              targetOwner: isCpu ? 'cpu' : 'player',
              changeType: isMulvan ? 'duplicar' : 'buff',
              amount: finalBonus,
              isPermanent,
              previousStrength: prevF,
              newStrength: newF,
              reason: isMulvan ? 'Duplica su fuerza hasta fin de turno.' : `Bono de +${finalBonus} F.`,
            });
            if (isPermanent) {
              return {
                ...a,
                permanentStrengthBonus: (a.permanentStrengthBonus || 0) + finalBonus,
                currentStrength: newF,
                unblockable: cardNameUpper.includes('KELPIE') ? true : a.unblockable,
                permanentUnblockable: cardNameUpper.includes('KELPIE') ? true : a.permanentUnblockable,
              };
            }
            return {
              ...a,
              turnStrengthBonus: (a.turnStrengthBonus || 0) + finalBonus,
              currentStrength: newF,
              banishAtTurnEnd: isMulvan ? true : a.banishAtTurnEnd,
            };
          };
          updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyBuff);
          updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyBuff);
          logClauses.push(
            `🛡️ "${target.card.name}" gana +${finalBonus} a la Fuerza ${
              isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
            }${cardNameUpper.includes('KELPIE') ? ' y se considera imbloqueable' : ''}.`
          );
          sound = 'summon';
          executedAny = true;
        } else {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: `Elige qué Aliado recibirá el bono de Fuerza.`,
            abilityName: card.name,
            activatedSuccessfully: true,
            pendingChoice: {
              title: card.name.toUpperCase(),
              cardName: card.name,
              description: `Selecciona el Aliado que recibirá ${
                isMulvan ? 'el doble de' : `+${buffVal} a la`
              } Fuerza ${isPermanent ? 'permanente' : 'hasta el final del turno'}:`,
              options: candidates.map((a) => ({
                id: a.instanceId,
                label: `${a.card.name} (${a.currentStrength} F)`,
                description: `Raza: ${a.card.race || 'Sin Raza'}. Pasará a tener ${
                  isMulvan ? a.currentStrength * 2 : a.currentStrength + buffVal
                } F.`,
                icon: '🛡️',
              })),
              invokingCard: card,
            },
          };
        }
      }
    }
  }

  // =========================================================================
  // 7. SPECIFIC ACTIVATED WEAPON / ALLY ABILITIES IN VIGILIA
  // =========================================================================
  if (isManual) {
    // Espada Larga: activación pagando 1 oro para que el portador pueda atacar aunque sólo pueda defender
    if (cardNameUpper.includes('ESPADA LARGA')) {
      const requiredGold = 1;
      const canPay = payGold(requiredGold);
      if (!canPay) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Espada Larga" requiere pagar ${requiredGold} de Oro en Reserva para habilitar el ataque.`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }

      let bearerName = 'Portador';
      const enableBearer = (ally: AllyInPlay): AllyInPlay => {
        const isBearer =
          (options?.allyInstanceId && ally.instanceId === options.allyInstanceId) ||
          (ally.attachedWeapons || []).some((w) => w.id === card.id || w.name.toUpperCase().includes('ESPADA LARGA'));
        if (isBearer) {
          bearerName = ally.card.name;
          return {
            ...ally,
            canAttack: true,
            canAttackOverride: true,
            mustPayGoldToAttack: 0,
          };
        }
        return ally;
      };

      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(enableBearer);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(enableBearer);

      logClauses.push(`🗡️ "Espada Larga" activada: Pagas ${requiredGold} Oro. "${bearerName}" ahora puede ser declarado atacante este turno (incluso si solo puede defender).`);
      sound = 'shield';
      executedAny = true;
    }

    // Note: Darg, El Semi Dragón is handled at the top of executeCardOnPlayAbility for immediate resolution

    // Each Usige: En tu fase de vigilia y una vez por turno, puedes pagar el coste de una carta en tu cementerio para barajarla en tu mazo castillo
    else if (cardNameUpper.includes('EACH USIGE') || cardNameUpper.includes('EACH UISGE')) {
      if (updatedPlayer.cementerio.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ No tienes ninguna carta en tu Cementerio para barajar con Each Usige.`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      pendingTutor = {
        sourceZone: 'cementerio',
        destination: 'castillo_shuffle_pay_cost',
        maxCount: 1,
        reason: 'Each Usige: Selecciona 1 carta de tu Cementerio. Pagarás su coste en Oro para barajarla en tu Mazo Castillo.',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      logClauses.push('Each Usige: Selecciona una carta de tu Cementerio para pagar su coste y barajarla en tu Castillo.');
      executedAny = true;
    }

    // Excalibur
    else if (cardNameUpper.includes('EXCALIBUR')) {
      if (updatedPlayer.mano.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ No tienes cartas en mano para descartar con Excalibur.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      pendingDiscard = {
        targetZone: 'mano',
        targetOwner: isCpu ? 'rival' : 'player',
        count: 1,
        reason: 'Excalibur: Elige qué carta de tu mano deseas descartar. Rey Arturo ganará Fuerza equivalente a su coste (mínimo +1 F).',
        cardName: card.name,
        invokingCard: card,
        afterDiscardEffect: 'buff',
      };
      logClauses.push('Excalibur: Selecciona 1 carta de tu mano para descartar y potenciar a Rey Arturo.');
      executedAny = true;
    }

    // Espada Dragón
    else if (cardNameUpper.includes('ESPADA DRAGON') || abilityText.includes('destierra espada dragón')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) => ({
        ...a,
        attachedWeapons: (a.attachedWeapons || []).filter((w) => !w.name.toUpperCase().includes('ESPADA DRAGON')),
      }));
      updatedPlayer.destierro = [...updatedPlayer.destierro, card];
      logClauses.push('Destierras Espada Dragón: Anulas la habilidad de una carta en juego hasta el final del turno.');
      executedAny = true;
    }

    // Alabarda
    else if (cardNameUpper.includes('ALABARDA') || abilityText.includes('destierra a alabarda')) {
      let targetAllyName = '';
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) => {
        const hasAlabarda = (a.attachedWeapons || []).some((w) =>
          w.name.toUpperCase().includes('ALABARDA')
        );
        if (hasAlabarda) {
          targetAllyName = a.card.name;
          return {
            ...a,
            baseStrength: a.baseStrength + 2,
            currentStrength: a.currentStrength + 2,
            attachedWeapons: (a.attachedWeapons || []).filter(
              (w) => !w.name.toUpperCase().includes('ALABARDA')
            ),
          };
        }
        return a;
      });
      updatedPlayer.destierro = [...updatedPlayer.destierro, card];
      logClauses.push(
        `Destierras Alabarda: "${targetAllyName || 'El Aliado portador'}" gana +2 a la Fuerza de forma permanente.`
      );
      executedAny = true;
    }

    // Comisario
    else if (cardNameUpper.includes('COMISARIO') || abilityText.includes('destierra a comisario')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      updatedPlayer.destierro = [...updatedPlayer.destierro, card];
      logClauses.push('Destierras a Comisario: Tu oponente no podrá robar cartas en su próximo turno.');
      executedAny = true;
    }

    // Lady Rachel: Puedes desterrar a Lady Rachel para destruir un Dragón oponente a elección
    else if (cardNameUpper.includes('LADY RACHEL')) {
      const normRace = (r: string) =>
        (r || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const oppDragons = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].filter((a) =>
        normRace(a.card.race).includes('dragon')
      );
      if (oppDragons.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Lady Rachel: El oponente no controla ningún Aliado de raza Dragón en juego.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (!chosenOptionId && !isCpu) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚔️ Lady Rachel: Elige qué Aliado Dragón oponente deseas destruir desterrando a Lady Rachel.',
          abilityName: card.name,
          activatedSuccessfully: true,
          pendingChoice: {
            title: 'LADY RACHEL — DESTRUIR DRAGÓN OPONENTE',
            cardName: card.name,
            description: 'Destierra a Lady Rachel para destruir a uno de los siguientes Dragones del oponente:',
            options: oppDragons.map((d) => ({
              id: d.instanceId,
              label: `${d.card.name} (${d.currentStrength} F)`,
              description: `Destruir a "${d.card.name}" y enviarlo al Cementerio rival.`,
              icon: '🐉',
            })),
            invokingCard: card,
          },
        };
      }
      const targetId =
        chosenOptionId ||
        [...oppDragons].sort((a, b) => b.currentStrength - a.currentStrength)[0]?.instanceId;
      const targetDragon = oppDragons.find((d) => d.instanceId === targetId) || oppDragons[0];

      // Banish Lady Rachel (match by instanceId if available, otherwise card.id)
      const rachelInstance =
        updatedPlayer.lineaDefensa.find(
          (a) => (options?.instanceId && a.instanceId === options.instanceId) || a.card.id === card.id
        ) ||
        (updatedPlayer.lineaAtaque || []).find(
          (a) => (options?.instanceId && a.instanceId === options.instanceId) || a.card.id === card.id
        );
      if (rachelInstance) {
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter(
          (a) => a.instanceId !== rachelInstance.instanceId
        );
        updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter(
          (a) => a.instanceId !== rachelInstance.instanceId
        );
        updatedPlayer.destierro = [...updatedPlayer.destierro, rachelInstance.card];
        if (rachelInstance.attachedWeapons && rachelInstance.attachedWeapons.length > 0) {
          updatedPlayer.cementerio = [...updatedPlayer.cementerio, ...rachelInstance.attachedWeapons];
        }
      } else {
        updatedPlayer.destierro = [...updatedPlayer.destierro, card];
      }

      // Destroy chosen opponent Dragon
      updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter(
        (a) => a.instanceId !== targetDragon.instanceId
      );
      updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter(
        (a) => a.instanceId !== targetDragon.instanceId
      );
      updatedRival = routeDestroyedAllyToZone(updatedRival, targetDragon).nextState;

      handleDestroyedAllyEffects(targetDragon, 'opp');

      sound = 'damage';
      logClauses.push(
        `✨ Lady Rachel es desterrada a la Zona de Destierro para destruir al Dragón rival "${targetDragon.card.name}".`
      );
      executedAny = true;
    }

    // Tótem Maldito: En respuesta a un ataque oponente y sólo una vez por turno, elige un Aliado en su línea de defensa para bloquear su ataque.
    else if (cardNameUpper.includes('TOTEM MALDITO') || cardNameUpper.includes('TÓTEM MALDITO')) {
      const rivalDefense = updatedRival.lineaDefensa || [];
      if (rivalDefense.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Tótem Maldito: El oponente no tiene Aliados en su Línea de Defensa para bloquear su ataque.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (!chosenOptionId && !isCpu) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '🗿 Tótem Maldito: Elige un Aliado de la Línea de Defensa rival para forzarlo a bloquear su ataque.',
          abilityName: card.name,
          activatedSuccessfully: true,
          pendingChoice: {
            title: 'TÓTEM MALDITO — FORZAR BLOQUEO RIVAL',
            cardName: card.name,
            description:
              'Elige un Aliado de la Línea de Defensa del oponente para que defienda el ataque rival. Si no es destruido, regresará al final del turno:',
            options: rivalDefense.map((a) => ({
              id: `totem_maldito_pick_${a.instanceId}`,
              label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
              description: `Forzar a "${a.card.name}" a defender este ataque.`,
              icon: '🗿',
            })),
            invokingCard: card,
          },
        };
      }
      const targetId = chosenOptionId
        ? chosenOptionId.replace('totem_maldito_pick_', '')
        : [...rivalDefense].sort((a, b) => b.currentStrength - a.currentStrength)[0]?.instanceId;
      const chosenAlly = rivalDefense.find((a) => a.instanceId === targetId) || rivalDefense[0];

      updatedRival.lineaDefensa = rivalDefense.filter((a) => a.instanceId !== chosenAlly.instanceId);
      const originalOwner: 'player' | 'cpu' = updatedRival.id;
      updatedPlayer.lineaDefensa = [
        ...updatedPlayer.lineaDefensa,
        {
          ...chosenAlly,
          forcedBlockOriginalOwner: originalOwner,
          hasBlockedThisTurn: true,
          exhausted: false,
        },
      ];
      sound = 'shield';
      logClauses.push(
        `🗿 Tótem Maldito: Eliges a "${chosenAlly.card.name}" (${chosenAlly.currentStrength} F) de la Línea de Defensa rival para bloquear su ataque.`
      );
      executedAny = true;
    }

    // Tótem de Runas Élficas (#63): En respuesta a declarar tu ataque y 1 vez por turno, elige un Aliado oponente y ponlo en tu línea de ataque
    else if (isTotemDeRunasElficasCard(card)) {
      const rivalDefense = updatedRival.lineaDefensa || [];
      if (rivalDefense.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Tótem de Runas Élficas: El oponente no tiene Aliados en su Línea de Defensa.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (!chosenOptionId && !isCpu) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '🗿 Tótem de Runas Élficas: Elige un Aliado de la Línea de Defensa rival para que ataque junto a tus Aliados.',
          abilityName: card.name,
          activatedSuccessfully: true,
          pendingChoice: {
            title: 'TÓTEM DE RUNAS ÉLFICAS — ALIADO RIVAL ATACANTE',
            cardName: card.name,
            description:
              'Elige un Aliado de la Línea de Defensa del oponente para colocarlo en tu Línea de Ataque en este combate. Si no es destruido, regresará al final del turno:',
            options: rivalDefense.map((a) => ({
              id: `totem_runas_pick_${a.instanceId}`,
              label: `${a.card.name} (${a.currentStrength} F · ${a.card.race || 'Sin Raza'})`,
              description: `Sumar a "${a.card.name}" a tu Línea de Ataque para este combate.`,
              icon: '⚔️',
            })),
            invokingCard: card,
          },
        };
      }
      const targetId = chosenOptionId
        ? chosenOptionId.replace('totem_runas_pick_', '')
        : [...rivalDefense].sort((a, b) => b.currentStrength - a.currentStrength)[0]?.instanceId;
      const chosenAlly = rivalDefense.find((a) => a.instanceId === targetId) || rivalDefense[0];

      updatedRival.lineaDefensa = rivalDefense.filter((a) => a.instanceId !== chosenAlly.instanceId);
      const originalOwner: 'player' | 'cpu' = updatedRival.id;
      updatedPlayer.lineaAtaque = [
        ...(updatedPlayer.lineaAtaque || []),
        {
          ...chosenAlly,
          forcedAttackOriginalOwner: originalOwner,
          hasAttackedThisTurn: true,
          exhausted: true,
        },
      ];
      updatedPlayer = recalculateContinuousAuras(updatedPlayer, updatedRival);
      updatedRival = recalculateContinuousAuras(updatedRival, updatedPlayer);
      sound = 'summon';
      logClauses.push(
        `🗿 Tótem de Runas Élficas: "${chosenAlly.card.name}" (${chosenAlly.currentStrength} F) se une a tu Línea de Ataque para este combate.`
      );
      executedAny = true;
    }

    // Sir Gaerin el Blanco
    else if (cardNameUpper.includes('SIR GAERIN') || abilityText.includes('destruir a sir gaerin')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];
      logClauses.push('Destruyes a Sir Gaerin El Blanco: Anulas la habilidad de un Caballero rival.');
      executedAny = true;
    }

    // Atha-Uk: En tu fase de vigilia, puedes destruir a Atha-Uk para desterrar 1 carta del cementerio oponente
    else if (cardNameUpper.includes('ATHA-UK') || abilityText.includes('destruir a atha-uk')) {
      if (!isManual) {
        logClauses.push(`"${card.name}" entra en juego en tu Línea de Defensa.`);
        sound = 'summon';
        executedAny = true;
      } else {
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
        updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.card.id !== card.id);
        updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];

        if (updatedRival.cementerio.length === 0) {
          logClauses.push('Destruyes a Atha-Uk: El Cementerio rival está vacío.');
        } else if (!isCpu) {
          pendingTutor = {
            sourceZone: 'cementerio',
            targetOwner: 'cpu',
            destination: 'destierro',
            maxCount: 1,
            filterType: 'any',
            reason: 'Atha-Uk: Elige qué carta del Cementerio rival deseas desterrar',
            cardName: 'ATHA-UK',
          };
          logClauses.push('Destruyes a Atha-Uk: Elige 1 carta del Cementerio rival para desterrarla.');
        } else {
          // CPU chooses the best card from player's cemetery to exile
          const sorted = [...updatedRival.cementerio].sort((a, b) => (b.strength + b.cost) - (a.strength + a.cost));
          const target = sorted[0];
          updatedRival.cementerio = updatedRival.cementerio.filter((c) => c.id !== target.id);
          updatedRival.destierro = [...updatedRival.destierro, target];
          logClauses.push(`Destruyes a Atha-Uk (Rival): Destierra "${target.name}" de tu Cementerio.`);
        }
        sound = 'damage';
        executedAny = true;
      }
    }

    // Cultistas del Dragón: Destruir para ver la mano de tu oponente y barajar en su mazo castillo una carta de Aliado de su mano
    else if (cardNameUpper.includes('CULTISTAS DEL DRAGON') || cardNameUpper.includes('CULTISTAS DEL DRAGÓN')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.card.id !== card.id);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];

      const rivalAllies = updatedRival.mano.filter(
        (c) => c.type === 'Aliado' && !isProtectedByElPoeta(c.name, updatedPlayer, updatedRival)
      );
      if (rivalAllies.length > 0) {
        const targetAlly = rivalAllies.sort((a, b) => (b.strength || 0) - (a.strength || 0))[0];
        updatedRival.mano = updatedRival.mano.filter((c) => c.id !== targetAlly.id);
        updatedRival.castillo = [...updatedRival.castillo, targetAlly].sort(() => Math.random() - 0.5);
        logClauses.push(
          `Destruyes a Cultistas del Dragón: Ves la mano rival y barajas a su Aliado "${targetAlly.name}" en su Mazo Castillo.`
        );
      } else {
        const hasProtected = updatedRival.mano.some((c) => c.type === 'Aliado' && isProtectedByElPoeta(c.name, updatedPlayer, updatedRival));
        logClauses.push(
          hasProtected
            ? `Destruyes a Cultistas del Dragón: Los Aliados en mano rival están protegidos por "El Poeta" y no pueden ser barajados.`
            : `Destruyes a Cultistas del Dragón: Ves la mano rival [${updatedRival.mano.map((c) => c.name).join(', ') || 'Vacía'}], pero no contiene cartas de Aliado.`
        );
      }
      sound = 'damage';
      executedAny = true;
    }

    // Bandidos Pictos: Destruir para barajar a un Aliado oponente de igual fuerza en su mazo castillo
    else if (cardNameUpper.includes('BANDIDOS PICTOS')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.card.id !== card.id);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];

      const myStrength = card.strength || 2;
      const rivalAllies = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].filter(
        (a) => !isProtectedByElPoeta(a.card.name, updatedPlayer, updatedRival)
      );
      const targetAlly = rivalAllies.find((a) => a.currentStrength === myStrength || a.baseStrength === myStrength);
      if (targetAlly) {
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== targetAlly.instanceId);
        updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== targetAlly.instanceId);
        updatedRival.castillo = [...updatedRival.castillo, targetAlly.card].sort(() => Math.random() - 0.5);
        if (targetAlly.attachedWeapons && targetAlly.attachedWeapons.length > 0) {
          updatedRival.cementerio = [...updatedRival.cementerio, ...targetAlly.attachedWeapons];
        }
        logClauses.push(
          `Destruyes a Bandidos Pictos: Barajas al Aliado rival "${targetAlly.card.name}" (Fuerza ${myStrength}) en su Mazo Castillo.`
        );
      } else {
        const protectedAlly = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])].find(
          (a) => (a.currentStrength === myStrength || a.baseStrength === myStrength) && isProtectedByElPoeta(a.card.name, updatedPlayer, updatedRival)
        );
        logClauses.push(
          protectedAlly
            ? `Destruyes a Bandidos Pictos: "${protectedAlly.card.name}" está protegido por "El Poeta" y no puede ser barajado.`
            : `Destruyes a Bandidos Pictos: No hay Aliados rivales de Fuerza ${myStrength} en juego.`
        );
      }
      sound = 'summon';
      executedAny = true;
    }

    // Kernuac el Cazador: En tu fase de vigilia, destruir para buscar 2 cartas del mazo castillo oponente y desterrarlas
    else if (cardNameUpper.includes('KERNUAC')) {
      if (!isManual) {
        // Kernuac has NO entry ability
        logClauses.push(`"${card.name}" entra en juego en tu Línea de Defensa.`);
        sound = 'summon';
        executedAny = true;
      } else {
        // Voluntary destruction in Vigilia
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
        updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.card.id !== card.id);
        updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];

        if (updatedRival.castillo.length === 0) {
          logClauses.push('Destruyes a Kernuac, El Cazador: El Mazo Castillo rival está vacío.');
        } else if (!isCpu) {
          pendingTutor = {
            sourceZone: 'castillo',
            targetOwner: 'cpu',
            destination: 'destierro',
            maxCount: Math.min(2, updatedRival.castillo.length),
            filterType: 'any',
            reason: 'Kernuac, El Cazador: Busca hasta 2 cartas del Mazo Castillo rival para desterrarlas',
            cardName: 'KERNUAC EL CAZADOR',
          };
          logClauses.push('Destruyes a Kernuac, El Cazador: Buscas hasta 2 cartas en el Mazo Castillo rival para desterrarlas.');
        } else {
          // CPU chooses the 2 highest value cards from player's castle to banish
          const sorted = [...updatedRival.castillo].sort(
            (a, b) => (b.strength + b.cost) - (a.strength + a.cost)
          );
          const banishCount = Math.min(2, sorted.length);
          const toBanish = sorted.slice(0, banishCount);
          const toBanishIds = new Set(toBanish.map((c) => c.id));
          updatedRival.castillo = updatedRival.castillo
            .filter((c) => !toBanishIds.has(c.id))
            .sort(() => Math.random() - 0.5);
          updatedRival.destierro = [...updatedRival.destierro, ...toBanish];
          logClauses.push(
            `Destruyes a Kernuac, El Cazador (Rival): Busca y destierra ${banishCount} carta(s) de tu Mazo Castillo ("${toBanish.map((c) => c.name).join(', ')}").`
          );
        }
        sound = 'damage';
        executedAny = true;
      }
    }

    // Campesino: En tu fase de vigilia, destruye a Campesino para generar 1 oro por este turno
    else if (cardNameUpper.includes('CAMPESINO')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).filter((a) => a.card.id !== card.id);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];

      const extraGold = createTemporaryGoldToken('Oro de Campesino');
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, extraGold];
      updatedPlayer.reservaOro += 1;
      logClauses.push('Destruyes a Campesino: Generas 1 Oro adicional en tu Reserva para este turno.');
      sound = 'summon';
      executedAny = true;
    }

    // Morgana: En tu fase de vigilia y una vez por turno, destruir uno de tus aliados para desterrar un aliado oponente
    else if (cardNameUpper.includes('MORGANA') && isManual) {
      const otherAllies = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
      if (otherAllies.length === 0 && updatedPlayer.lineaDefensa.length <= 1) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Morgana requiere al menos otro Aliado en juego para destruir como sacrificio.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const sacrificed = otherAllies[0] || updatedPlayer.lineaDefensa[0];
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.instanceId !== sacrificed.instanceId);
      updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, sacrificed).nextState;
      handleDestroyedAllyEffects(sacrificed, 'caster');

      const rivalAllies = [...updatedRival.lineaDefensa, ...(updatedRival.lineaAtaque || [])];
      if (rivalAllies.length > 0) {
        const rivalTarget = rivalAllies[0];
        updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== rivalTarget.instanceId);
        updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== rivalTarget.instanceId);
        updatedRival.destierro = [...updatedRival.destierro, rivalTarget.card];
        if (rivalTarget.attachedWeapons) {
          updatedRival.cementerio = [...updatedRival.cementerio, ...rivalTarget.attachedWeapons];
        }
        logClauses.push(
          `Morgana: Destruyes a "${sacrificed.card.name}" para desterrar al Aliado rival "${rivalTarget.card.name}".`
        );
      } else {
        logClauses.push(
          `Morgana: Destruyes a "${sacrificed.card.name}", pero el rival no controla Aliados.`
        );
      }
      sound = 'damage';
      executedAny = true;
    }

    // Tótem Alquímico: En tu fase de vigilia y sólo una vez por turno, puedes destruir a uno de tus Aliados para generar tanto oro como fuerza tenga ese Aliado
    else if (cardNameUpper.includes('ALQUIMICO') || cardNameUpper.includes('ALQUÍMICO')) {
      if (updatedPlayer.lineaDefensa.length === 0) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ Tótem Alquímico: No controlas ningún Aliado en juego para destruir.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const sacrificed = updatedPlayer.lineaDefensa[0];
      const goldCount = Math.max(1, sacrificed.currentStrength);
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.instanceId !== sacrificed.instanceId);
      updatedPlayer = routeDestroyedAllyToZone(updatedPlayer, sacrificed).nextState;
      handleDestroyedAllyEffects(sacrificed, 'caster');
      const extraTokens = Array.from({ length: goldCount }, (_, idx) =>
        createTemporaryGoldToken(`Oro Alquímico (${idx + 1})`)
      );
      updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...extraTokens];
      updatedPlayer.reservaOro += goldCount;
      logClauses.push(
        `Tótem Alquímico: Destruyes a "${sacrificed.card.name}" (${sacrificed.currentStrength} F) y generas +${goldCount} Oro en Reserva.`
      );
      sound = 'summon';
      executedAny = true;
    }

    // Tótem de Hobgoblin: En tu fase de vigilia, puedes elegir: Pagar 4 de oro para que tu oponente bote 4 cartas; o destruir a Tótem Hobgoblin para robar 2 cartas
    else if (cardNameUpper.includes('HOBGOBLIN') && card.type === 'Tótem') {
      if (updatedPlayer.reservaOro >= 4) {
        payGold(4);
        const millCount = Math.min(4, updatedRival.castillo.length);
        const milled = updatedRival.castillo.slice(0, millCount);
        updatedRival.castillo = updatedRival.castillo.slice(millCount);
        updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
        logClauses.push(`Tótem de Hobgoblin: Pagas 4 Oro. El rival bota ${millCount} cartas de su Mazo Castillo.`);
      } else {
        updatedPlayer.lineaApoyo = updatedPlayer.lineaApoyo.filter((s) => s.card.id !== card.id);
        updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];
        const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, 2);
        updatedPlayer = withDraw;
        logClauses.push(
          `Tótem de Hobgoblin: Destruyes el Tótem para robar 2 cartas (${drawn.map((c) => c.name).join(', ')}).`
        );
      }
      sound = 'flick';
      executedAny = true;
    }

    // Príncipe Valiant: En guerra de Talismanes, puedes destruir Príncipe Valiant para que tus Caballeros sean imbloqueables hasta el final del turno
    else if (cardNameUpper.includes('VALIANT')) {
      updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa
        .filter((a) => a.card.id !== card.id)
        .map((a) => {
          if (isEffectiveCaballero(a, updatedPlayer)) {
            return { ...a, unblockable: true, turnUnblockable: true };
          }
          return a;
        });
      updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || [])
        .filter((a) => a.card.id !== card.id)
        .map((a) => {
          if (isEffectiveCaballero(a, updatedPlayer)) {
            return { ...a, unblockable: true, turnUnblockable: true };
          }
          return a;
        });
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];
      logClauses.push('Destruyes a Príncipe Valiant: ¡Tus Caballeros son imbloqueables hasta el final del turno!');
      sound = 'shield';
      executedAny = true;
    }

    // Tótem de Cristal: En tu fase de vigilia y una vez por turno, pagar 3 de oro para barajar un Talismán de tu cementerio a tu mazo castillo
    else if (cardNameUpper.includes('TOTEM DE CRISTAL') || (card.type === 'Tótem' && cardNameUpper.includes('CRISTAL'))) {
      if (!payGold(3)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Tótem de Cristal" requiere 3 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const hasTalisman = updatedPlayer.cementerio.some((c) => c.type === 'Talismán');
      if (!hasTalisman) {
        refundGold(3);
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ No tienes ningún Talismán en tu Cementerio para barajar con Tótem de Cristal.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'Talismán',
        destination: 'castillo_shuffle',
        maxCount: 1,
        reason: 'Tótem de Cristal: Selecciona un Talismán de tu Cementerio para barajarlo en tu Mazo Castillo.',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      logClauses.push('Tótem de Cristal: Pagas 3 de Oro. Elige 1 Talismán de tu Cementerio para barajarlo en tu Mazo Castillo.');
      executedAny = true;
    }

    // Tótem de la Última Canción: En tu fase de vigilia y una vez por turno, pagar 2 de oro para buscar un Tótem en tu mazo castillo y ponerlo en tu mano
    else if (cardNameUpper.includes('ULTIMA CANCION') || cardNameUpper.includes('ÚLTIMA CANCIÓN')) {
      if (!payGold(2)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Tótem de la Última Canción" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Tótem',
        destination: 'mano',
        maxCount: 1,
        reason: 'Tótem de la Última Canción: Busca un Tótem en tu Mazo Castillo y ponlo en tu mano.',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      if (isCpu) {
        const found = updatedPlayer.castillo.find((c) => c.type === 'Tótem');
        if (found) {
          updatedPlayer.castillo = updatedPlayer.castillo.filter((c) => c.id !== found.id);
          updatedPlayer.mano = [...updatedPlayer.mano, found];
          logClauses.push(`Tótem de la Última Canción (Rival): Busca y añade a su mano "${found.name}".`);
        }
      }
      logClauses.push('Tótem de la Última Canción: Pagas 2 de Oro para buscar un Tótem en tu Mazo Castillo.');
      executedAny = true;
    }

    // Tótem Goblin: En tu fase de vigilia y una vez por turno, pagar 3 de oro para que tu oponente bote 3 cartas
    else if (cardNameUpper.includes('TOTEM GOBLIN') || (cardNameUpper.includes('GOBLIN') && card.type === 'Tótem')) {
      if (!payGold(3)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Tótem Goblin" requiere 3 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const millCount = Math.min(3, updatedRival.castillo.length);
      const milled = updatedRival.castillo.slice(0, millCount);
      updatedRival.castillo = updatedRival.castillo.slice(millCount);
      updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
      sound = 'damage';
      logClauses.push(`Tótem Goblin: Pagas 3 de Oro. Tu oponente bota ${millCount} cartas de su Mazo Castillo.`);
      executedAny = true;
    }

    // Oldhage: En tu fase de vigilia, pagar 2 de oro y botar 1 carta para buscar un Tótem en tu mazo castillo y ponerlo en tu mano
    else if (cardNameUpper.includes('OLDHAGE')) {
      if (!payGold(2)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Oldhage" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (updatedPlayer.mano.length > 0) {
        pendingDiscard = {
          targetZone: 'mano',
          targetOwner: isCpu ? 'rival' : 'player',
          count: 1,
          reason: 'Oldhage: Selecciona qué carta de tu mano deseas botar al Cementerio.',
          cardName: card.name,
          invokingCard: card,
        };
        logClauses.push('Oldhage: Pagas 2 de Oro. Selecciona 1 carta de tu mano para botar al Cementerio.');
      } else if (updatedPlayer.castillo.length > 0) {
        const milled = updatedPlayer.castillo.slice(0, 1);
        updatedPlayer.castillo = updatedPlayer.castillo.slice(1);
        updatedPlayer.cementerio = [...updatedPlayer.cementerio, ...milled];
        logClauses.push(`Botaste 1 carta (${milled[0]?.name}).`);
      }
      pendingTutor = {
        sourceZone: 'castillo',
        filterType: 'Tótem',
        destination: 'mano',
        maxCount: 1,
        reason: 'Oldhage: Busca un Tótem en tu Mazo Castillo y ponlo en tu mano.',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      logClauses.push('Oldhage: Pagas 2 de Oro para buscar un Tótem en tu Mazo Castillo.');
      executedAny = true;
    }

    // Tótem de Nwyre: Paga 1 de oro y roba 1 carta
    else if (cardNameUpper.includes('NWYRE')) {
      if (!payGold(1)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Tótem de Nwyre" requiere 1 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (updatedPlayer.castillo.length > 0) {
        const drawn = updatedPlayer.castillo.slice(0, 1);
        updatedPlayer.castillo = updatedPlayer.castillo.slice(1);
        updatedPlayer.mano = [...updatedPlayer.mano, ...drawn];
        logClauses.push(`Tótem de Nwyre: Pagas 1 de Oro y robas "${drawn[0]?.name}".`);
      } else {
        logClauses.push('Tótem de Nwyre: Pagas 1 de Oro pero tu Mazo Castillo está vacío.');
      }
      sound = 'flick';
      executedAny = true;
    }

    // Tótem del Errante: En tu fase de vigilia, pagar 2 de oro para desterrar la carta superior del mazo castillo oponente
    else if (cardNameUpper.includes('ERRANTE')) {
      if (!payGold(2)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Tótem del Errante" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      if (updatedRival.castillo.length > 0) {
        const banished = updatedRival.castillo[0];
        updatedRival.castillo = updatedRival.castillo.slice(1);
        updatedRival.destierro = [...updatedRival.destierro, banished];
        logClauses.push(`Tótem del Errante: Pagas 2 de Oro y destierras "${banished.name}" del Mazo Castillo rival.`);
      } else {
        logClauses.push('Tótem del Errante: El Mazo Castillo rival está vacío.');
      }
      sound = 'damage';
      executedAny = true;
    }

    // Argusthat: En tu fase de vigilia y una vez por turno, pagar 2 de oro para buscar un Aliado en tu cementerio y barajarlo con tu mazo castillo
    else if (cardNameUpper.includes('ARGUSTHAT')) {
      if (!payGold(2)) {
        return {
          updatedPlayer,
          updatedRival,
          logMessage: `⚠️ Oro insuficiente: "Argusthat" requiere 2 de Oro disponible (tienes ${updatedPlayer.reservaOro}).`,
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      const hasAlly = updatedPlayer.cementerio.some((c) => c.type === 'Aliado');
      if (!hasAlly) {
        refundGold(2);
        return {
          updatedPlayer,
          updatedRival,
          logMessage: '⚠️ No tienes ningún Aliado en tu Cementerio para barajar con Argusthat.',
          abilityName: card.name,
          activatedSuccessfully: false,
        };
      }
      pendingTutor = {
        sourceZone: 'cementerio',
        filterType: 'Aliado',
        destination: 'castillo_shuffle',
        maxCount: 1,
        reason: 'Argusthat: Selecciona un Aliado de tu Cementerio para barajarlo en tu Mazo Castillo.',
        cardName: card.name,
        targetOwner: isCpu ? 'cpu' : 'player',
      };
      logClauses.push('Argusthat: Pagas 2 de Oro. Elige 1 Aliado de tu Cementerio para barajarlo en tu Mazo Castillo.');
      executedAny = true;
    }

    // Codex Artúricus: Destierra Codex Artúricos para reducir todo el daño a 0
    else if (cardNameUpper.includes('CODEX')) {
      updatedPlayer.oroCards = updatedPlayer.oroCards.filter(
        (o) => !o.name.toUpperCase().includes('CODEX')
      );
      updatedPlayer.destierro = [...updatedPlayer.destierro, card];
      updatedPlayer.reservaOro = Math.max(0, updatedPlayer.reservaOro - 1);
      sound = 'shield';
      logClauses.push('¡Destierras Codex Artúricus! Todo el daño de combate se reduce a 0.');
      executedAny = true;
    }

    // Generic dynamic interpreter for in-play activated / multi-action abilities
    else {
      // 1. Check gold payment condition
      const payMatch =
        abilityText.match(/(?:paga|pagar)\s+(\d+|un|una|dos|tres|cuatro)\s+(?:de\s+)?oro/i) ||
        abilityText.match(/paga\s+(\d+|un|una|dos|tres|cuatro)/i);
      let costPaid = 0;
      if (payMatch) {
        let goldCost = 1;
        const raw = payMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') goldCost = 2;
        else if (raw === 'tres' || raw === '3') goldCost = 3;
        else if (raw === 'cuatro' || raw === '4') goldCost = 4;
        if (!payGold(goldCost)) {
          return {
            updatedPlayer,
            updatedRival,
            logMessage: `⚠️ Oro insuficiente: "${card.name}" requiere ${goldCost} de Oro en Reserva (tienes ${updatedPlayer.reservaOro}).`,
            abilityName: card.name,
            activatedSuccessfully: false,
          };
        }
        costPaid = goldCost;
      }

      // 2. Check sacrifice or exile cost
      if (abilityText.includes('destierra este aliado') || abilityText.includes('destierra esta carta')) {
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
        updatedPlayer.lineaApoyo = updatedPlayer.lineaApoyo.filter((s) => s.card.id !== card.id);
        updatedPlayer.destierro = [...updatedPlayer.destierro, card];
        logClauses.push(`Destierras "${card.name}" como coste.`);
        executedAny = true;
      } else if (
        abilityText.includes('destruye este aliado') ||
        abilityText.includes('destruye este tótem') ||
        abilityText.includes('destruye esta carta')
      ) {
        updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.filter((a) => a.card.id !== card.id);
        updatedPlayer.lineaApoyo = updatedPlayer.lineaApoyo.filter((s) => s.card.id !== card.id);
        updatedPlayer.cementerio = [...updatedPlayer.cementerio, card];
        logClauses.push(`Destruyes "${card.name}" como coste.`);
        executedAny = true;
      }

      // 3. Effect: Card Draw
      const drawMatch = abilityText.match(/(?:roba|robas)\s+(\d+|un|una|dos|tres)\s+carta[s]?/i);
      if (drawMatch) {
        let count = 1;
        const raw = drawMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') count = 2;
        else if (raw === 'tres' || raw === '3') count = 3;
        const { player: withDraw, drawn } = drawCardsFromCastillo(updatedPlayer, count);
        updatedPlayer = withDraw;
        logClauses.push(
          `${costPaid > 0 ? `Pagas ${costPaid} Oro: ` : ''}Robas ${drawn.length} carta(s) (${drawn.map((c) => c.name).join(', ')}).`
        );
        sound = 'flick';
        executedAny = true;
      }

      // 4. Effect: Generate Gold
      const goldMatch = abilityText.match(/(?:genera|produce|agrega|da)\s+(\d+|un|una|dos|tres)\s+(?:de\s+)?oro[s]?/i);
      if (goldMatch) {
        let gCount = 1;
        const raw = goldMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') gCount = 2;
        else if (raw === 'tres' || raw === '3') gCount = 3;
        const extraTokens = Array.from({ length: gCount }, (_, idx) =>
          createTemporaryGoldToken(`Oro de ${card.name} (${idx + 1})`)
        );
        updatedPlayer.oroCards = [...updatedPlayer.oroCards, ...extraTokens];
        updatedPlayer.reservaOro += gCount;
        logClauses.push(`Generas +${gCount} de Oro en tu Reserva.`);
        sound = 'summon';
        executedAny = true;
      }

      // 5. Effect: Mill Rival Castle
      if (abilityText.includes('bota') || abilityText.includes('bote') || abilityText.includes('botar')) {
        let millCount = 1;
        const millMatch = abilityText.match(/bota[r]?\s+(\d+|una|dos|tres)\s+carta[s]?/i);
        if (millMatch) {
          const raw = millMatch[1].toLowerCase();
          if (raw === 'dos' || raw === '2') millCount = 2;
          else if (raw === 'tres' || raw === '3') millCount = 3;
        }
        const actualMill = Math.min(millCount, updatedRival.castillo.length);
        if (actualMill > 0) {
          const milled = updatedRival.castillo.slice(0, actualMill);
          updatedRival.castillo = updatedRival.castillo.slice(actualMill);
          updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
          logClauses.push(
            `${costPaid > 0 ? `Pagas ${costPaid} Oro: ` : ''}El oponente bota ${actualMill} carta(s) de su Mazo Castillo.`
          );
          sound = 'damage';
          executedAny = true;
        }
      }

      // 6. Effect: Buff Ally Strength (Permanent vs Turn)
      const buffMatch =
        abilityText.match(/gana[n]?\s*\+?\s*(\d+)/i) ||
        abilityText.match(/gana[n]?\s*(\d+)\s*(?:a\s+la\s+)?fuerza/i) ||
        abilityText.match(/obtiene[n]?\s*\+?\s*(\d+)/i) ||
        abilityText.match(/suma[n]?\s*\+?\s*(\d+)/i) ||
        abilityText.match(/aumenta[n]?\s*(?:en\s+)?(\d+)/i);

      if (buffMatch) {
        const bonus = parseInt(buffMatch[1], 10) || 1;
        const isTurnOnly =
          abilityText.includes('hasta el final del turno') ||
          abilityText.includes('hasta la fase final') ||
          abilityText.includes('por este turno') ||
          abilityText.includes('durante este turno') ||
          abilityText.includes('este turno');
        const isPermanent =
          abilityText.includes('permanente') ||
          abilityText.includes('permanentemente') ||
          abilityText.includes('de forma permanente') ||
          abilityText.includes('de manera permanente') ||
          abilityText.includes('hasta el final del juego') ||
          !isTurnOnly;

        const affectsAllAllies =
          abilityText.includes('todos tus aliados') ||
          abilityText.includes('tus aliados ganan') ||
          abilityText.includes('cada uno de tus aliados');

        const applyStrengthBonus = (a: AllyInPlay): AllyInPlay => {
          if (isPermanent) {
            return {
              ...a,
              permanentStrengthBonus: (a.permanentStrengthBonus || 0) + bonus,
              currentStrength: Math.max(0, a.currentStrength + bonus),
            };
          } else {
            return {
              ...a,
              turnStrengthBonus: (a.turnStrengthBonus || 0) + bonus,
              currentStrength: Math.max(0, a.currentStrength + bonus),
            };
          }
        };

        if (affectsAllAllies) {
          updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(applyStrengthBonus);
          updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(applyStrengthBonus);
          logClauses.push(
            `${costPaid > 0 ? `Pagas ${costPaid} Oro: ` : ''}Todos tus Aliados ganan +${bonus} a la Fuerza ${
              isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
            }.`
          );
        } else if (options?.allyInstanceId) {
          updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) =>
            a.instanceId === options.allyInstanceId ? applyStrengthBonus(a) : a
          );
          updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map((a) =>
            a.instanceId === options.allyInstanceId ? applyStrengthBonus(a) : a
          );
          const target = [...updatedPlayer.lineaDefensa, ...(updatedPlayer.lineaAtaque || [])].find(
            (a) => a.instanceId === options.allyInstanceId
          );
          logClauses.push(
            `${costPaid > 0 ? `Pagas ${costPaid} Oro: ` : ''}"${target?.card.name || 'Aliado'}" gana +${bonus} a la Fuerza ${
              isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
            }.`
          );
        } else {
          updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) =>
            a.card.id === card.id ? applyStrengthBonus(a) : a
          );
          updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map((a) =>
            a.card.id === card.id ? applyStrengthBonus(a) : a
          );
          logClauses.push(
            `${costPaid > 0 ? `Pagas ${costPaid} Oro: ` : ''}"${card.name}" gana +${bonus} a la Fuerza ${
              isPermanent ? 'de forma permanente 🛡️' : 'hasta el final del turno ⏳'
            }.`
          );
        }
        sound = 'summon';
        executedAny = true;
      }
    }
  }

  // Fe Sin Límites: puede ser jugada, en cualquier momento, para anular un Talismán
  if (cardNameUpper.includes('FE SIN LIMITES') || cardNameUpper.includes('FE SIN LIMITE')) {
    logClauses.push('Fe sin Límites: Anula un Talismán.');
    sound = 'shield';
    executedAny = true;
  } else if (abilityText.includes('todos tus aliados ganan + 2 a la fuerza')) {
    updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map((a) => ({
      ...a,
      turnStrengthBonus: (a.turnStrengthBonus || 0) + 2,
      currentStrength: a.currentStrength + 2,
    }));
    updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map((a) => ({
      ...a,
      turnStrengthBonus: (a.turnStrengthBonus || 0) + 2,
      currentStrength: a.currentStrength + 2,
    }));
    sound = 'victory';
    logClauses.push('¡Todos tus Aliados en mesa ganan +2 a la Fuerza!');
    executedAny = true;
  }

  // Atraer la Tormenta: Anula una carta oponente, a menos que éste bote 3 cartas
  if (cardNameUpper.includes('ATRAER LA TORMENTA')) {
    interface DestructibleTarget {
      id: string;
      label: string;
      description: string;
      card: CardData;
      ally?: AllyInPlay;
      support?: SupportInPlay;
      zone: 'defensa' | 'ataque' | 'apoyo';
    }
    const oppTargets: DestructibleTarget[] = [];
    updatedRival.lineaDefensa.forEach((a) => {
      if (isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)) return;
      oppTargets.push({
        id: a.instanceId,
        label: `${a.card.name} (${a.currentStrength} F) [Defensa]`,
        description: `Aliado en Línea de Defensa.`,
        card: a.card,
        ally: a,
        zone: 'defensa',
      });
    });
    (updatedRival.lineaAtaque || []).forEach((a) => {
      if (isTalismanCard && isAllyImmuneToTalismans(a, updatedRival)) return;
      oppTargets.push({
        id: a.instanceId,
        label: `${a.card.name} (${a.currentStrength} F) [Ataque]`,
        description: `Aliado en Línea de Ataque.`,
        card: a.card,
        ally: a,
        zone: 'ataque',
      });
    });
    updatedRival.lineaApoyo.forEach((s) => {
      oppTargets.push({
        id: s.instanceId,
        label: `${s.card.name} [${s.card.type}]`,
        description: `${s.card.type} en Línea de Apoyo.`,
        card: s.card,
        support: s,
        zone: 'apoyo',
      });
    });

    if (oppTargets.length === 0) {
      logClauses.push('Atraer la Tormenta: El rival no tiene cartas en juego (que no sean Oro) para anular.');
      sound = 'shield';
      executedAny = true;
    } else if (!chosenOptionId && !isCpu) {
      // Human player needs to choose which opponent card to target
      return {
        updatedPlayer,
        updatedRival,
        logMessage: '🌪️ Atraer la Tormenta: Elige una carta oponente para anular (a menos que el rival bote 3 cartas).',
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: 'ATRAER LA TORMENTA — ELEGIR OBJETIVO',
          cardName: card.name,
          description: 'Anula una carta oponente (que no sea Oro), a menos que éste bote 3 cartas de su Mazo Castillo:',
          options: oppTargets.map((t) => ({
            id: t.id,
            label: t.label,
            description: t.description,
            icon: '🌪️',
          })),
          invokingCard: card,
        },
      };
    } else if (isCpu) {
      // CPU plays Atraer la Tormenta targeting a human player's card:
      // Human player is offered the choice to mill 3 cards to save it!
      const target = oppTargets.sort((a, b) => (b.ally?.currentStrength || 0) - (a.ally?.currentStrength || 0))[0];
      return {
        updatedPlayer,
        updatedRival,
        logMessage: `🌪️ Rival juega "Atraer la Tormenta" apuntando a tu "${target.card.name}".`,
        abilityName: card.name,
        activatedSuccessfully: true,
        pendingChoice: {
          title: '🌪️ ATRAER LA TORMENTA (RIVAL)',
          cardName: card.name,
          description: `El Rival juega "Atraer la Tormenta" para anular tu "${target.card.name}". ¿Deseas botar 3 cartas de tu Mazo Castillo para salvarla?`,
          options: [
            ...(updatedRival.castillo.length >= 3
              ? [
                  {
                    id: `atraer_mill_3_${target.id}`,
                    label: 'Botar 3 cartas de tu Mazo Castillo (Salvar carta)',
                    description: 'Botas 3 cartas superiores de tu Castillo al Cementerio para evitar su anulación.',
                    icon: '🏰',
                  },
                ]
              : []),
            {
              id: `atraer_destroy_${target.id}`,
              label: `Permitir que "${target.card.name}" sea destruida`,
              description: 'Tu carta será anulada y enviada al Cementerio.',
              icon: '💀',
            },
          ],
          invokingCard: card,
        },
      };
    } else {
      // Target was chosen by player: opponent is CPU
      const target = oppTargets.find((t) => t.id === chosenOptionId) || oppTargets[0];
      const cpuCanMill = updatedRival.castillo.length >= 3;
      const cpuDecidesToMill = cpuCanMill && (Math.random() > 0.35 || (target.ally && target.ally.currentStrength >= 3));
      if (cpuDecidesToMill) {
        const milled = updatedRival.castillo.slice(0, 3);
        updatedRival.castillo = updatedRival.castillo.slice(3);
        updatedRival.cementerio = [...updatedRival.cementerio, ...milled];
        sound = 'shield';
        logClauses.push(
          `¡Atraer la Tormenta! El Rival botó 3 cartas de su Mazo Castillo (${milled.map((c) => `"${c.name}"`).join(', ')}) para salvar a "${target.card.name}". La carta permanece en juego.`
        );
        executedAny = true;
      } else {
        sound = 'damage';
        logClauses.push(
          `¡Atraer la Tormenta! El Rival no botó cartas. "${target.card.name}" ha sido ANULADA y enviada al Cementerio.`
        );
        if (target.zone === 'defensa') {
          updatedRival.lineaDefensa = updatedRival.lineaDefensa.filter((a) => a.instanceId !== target.id);
          if (target.ally) {
            updatedRival = routeDestroyedAllyToZone(updatedRival, target.ally).nextState;
            handleDestroyedAllyEffects(target.ally, 'opp');
          }
        } else if (target.zone === 'ataque') {
          updatedRival.lineaAtaque = (updatedRival.lineaAtaque || []).filter((a) => a.instanceId !== target.id);
          if (target.ally) {
            updatedRival = routeDestroyedAllyToZone(updatedRival, target.ally).nextState;
            handleDestroyedAllyEffects(target.ally, 'opp');
          }
        } else if (target.zone === 'apoyo') {
          updatedRival.lineaApoyo = updatedRival.lineaApoyo.filter((s) => s.instanceId !== target.id);
          updatedRival.cementerio = [...updatedRival.cementerio, target.card];
          destroyedCardsForSave.push({ card: target.card, owner: oppRealOwner, kind: 'support' });
        }
        executedAny = true;
      }
    }
  }

  // Dragón Demonio entry handling
  if (cardNameUpper.includes('DRAGON DEMONIO')) {
    const markDemonio = (a: AllyInPlay): AllyInPlay => {
      if (a.card.id === card.id || a.card.name.toUpperCase().includes('DRAGON DEMONIO')) {
        return {
          ...a,
          canAttack: true,
          banishAtTurnEnd: true,
          cannotBeDestroyedByTalismans: true,
        };
      }
      return a;
    };
    updatedPlayer.lineaDefensa = updatedPlayer.lineaDefensa.map(markDemonio);
    updatedPlayer.lineaAtaque = (updatedPlayer.lineaAtaque || []).map(markDemonio);
    logClauses.push('Debe atacar cuando entra en juego, no puede ser afectado por Talismanes y será desterrado al final de este turno.');
    sound = 'summon';
    executedAny = true;
  }

  // Dragón del Agua: En el turno que entra en juego, todos los Aliados Dragón de su jugador no pueden ser afectados por Talismanes
  if (!isManual && isDragonDelAguaCard(card)) {
    updatedPlayer = {
      ...updatedPlayer,
      dragonsImmuneToTalismansThisTurn: true,
    };
    logClauses.push(
      '🌊 Dragón del Agua: Durante este turno, todos tus Aliados de raza Dragón no pueden ser afectados por Talismanes.'
    );
    sound = 'shield';
    executedAny = true;
  }

  // Dragón Dorado: puede ser jugado en cualquier momento para anular una carta (DAR 6.2)
  if (cardNameUpper.includes('DRAGON DORADO')) {
    logClauses.push('🐉 Dragón Dorado: Anula la carta en el momento en que es jugada y la envía al Cementerio sin efecto.');
    sound = 'shield';
    executedAny = true;
  }

  // Summary log message formatted by simple vs complex ability steps (DAR 4.6.2 & 4.6.7)
  const complexityDetails = classifyAbilityComplexity(card);
  const isComplex = complexityDetails.complexity === 'complex';

  let finalLog = '';
  if (logClauses.length > 1) {
    const formattedSteps = logClauses.map(
      (clause, idx) => `[Paso ${idx + 1}/${logClauses.length}]: ${clause}`
    );
    finalLog = `✨ [Habilidad Compleja - DAR 4.6.7] "${card.name}": ${formattedSteps.join(' ')}`;
    logClauses.forEach((clause, idx) => {
      abilityLogger.logAbilityStepExecution(
        card.name,
        idx + 1,
        logClauses.length,
        `Paso ${idx + 1}`,
        true,
        clause,
        'DAR 4.6.7 Resolución de Múltiples Habilidades'
      );
    });
  } else if (logClauses.length === 1) {
    finalLog = isComplex
      ? `✨ [Habilidad Compleja] "${card.name}": ${logClauses[0]}`
      : `✨ [Habilidad Simple] "${card.name}": ${logClauses[0]}`;
    abilityLogger.logAbilityStepExecution(
      card.name,
      1,
      1,
      'Efecto Unificado',
      isComplex,
      logClauses[0],
      isComplex ? 'DAR 4.6.7' : 'DAR 4.6.2'
    );
  } else {
    finalLog = `📜 "${card.name}" entra en juego (${card.ability || 'Sin habilidad'}).`;
  }

  let banishedSourceAlready = false;
  if (banishSourceCardForWyvern) {
    const sourceAllyInstance =
      card.type === 'Aliado'
        ? [...updatedPlayer.lineaDefensa, ...(updatedPlayer.lineaAtaque || [])].find(
            (a) => (options?.instanceId && a.instanceId === options.instanceId) || a.card.id === card.id
          )
        : undefined;
    const wyvRes = banishCardThatDestroyedWyvern({
      destroyerKind: sourceAllyInstance ? 'ally' : 'card',
      destroyerAlly: sourceAllyInstance,
      destroyerCard: card,
      destroyerOwnerState: updatedPlayer,
      otherState: updatedRival,
      treatCpuAsHuman: Boolean(options?.isOnlineMultiplayer),
    });
    updatedPlayer = wyvRes.updatedOwner;
    updatedRival = wyvRes.updatedOther;
    banishedSourceAlready = wyvRes.banished;
    if (wyvRes.logMessages.length > 0) {
      logClauses.push(...wyvRes.logMessages);
      finalLog = logClauses.join(' ').trim() || finalLog;
    }
  }

  return {
    updatedPlayer,
    updatedRival,
    logMessage: finalLog,
    sound,
    abilityName: card.name,
    activatedSuccessfully:
      executedAny || Boolean(pendingTutor) || Boolean(pendingChoice) || Boolean(pendingDiscard),
    pendingTutor,
    pendingChoice,
    pendingDiscard,
    destroyedCardsForSave: destroyedCardsForSave.length > 0 ? destroyedCardsForSave : undefined,
    pendingTopCastilloReorder,
    banishSourceCardForWyvern: banishSourceCardForWyvern && !banishedSourceAlready ? true : undefined,
    modularPlan: getModularAbilityPlan(card) || undefined,
  };
}

/**
 * Recomputes dynamic continuous auras for all allies in play.
 */
export function recalculateContinuousAuras(player: PlayerState, rival?: PlayerState): PlayerState {
  const hasArturo =
    player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO')) ||
    (player.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO'));

  const hasBoores =
    player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('BOORES')) ||
    (player.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('BOORES'));

  const hasWyrm =
    player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('EL GRAN WYRM')) ||
    (player.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('EL GRAN WYRM'));

  const hasTitania =
    player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('TITANIA')) ||
    (player.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('TITANIA'));

  // Dragón Negro: "Todos los Caballeros ganan - 1 a la fuerza, mientras Dragón Negro esté en juego"
  const hasDragonNegro =
    player.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('DRAGON NEGRO')) ||
    (player.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('DRAGON NEGRO')) ||
    (rival && (
      rival.lineaDefensa.some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('DRAGON NEGRO')) ||
      (rival.lineaAtaque || []).some((a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('DRAGON NEGRO'))
    ));

  const hasTotemFuerza = player.lineaApoyo.some(
    (s) =>
      !s.abilityNegatedThisTurn &&
      ((s.card.ability || '').toLowerCase().includes('ganan + 1') ||
        (s.card.ability || '').toLowerCase().includes('ganan +1'))
  );
  const destierroCount = player.destierro.length;
  const goldCount = player.oroCards.length + player.oroPagado.length;
  const faerieCount =
    player.lineaDefensa.filter((a) => a.card.race === 'Faerie').length +
    (player.lineaAtaque || []).filter((a) => a.card.race === 'Faerie').length;
  const allAlliesCount = player.lineaDefensa.length + (player.lineaAtaque || []).length;
  const armadaCount =
    player.lineaDefensa.filter((a) => a.card.name.toUpperCase().includes('ARMADA')).length +
    (player.lineaAtaque || []).filter((a) => a.card.name.toUpperCase().includes('ARMADA')).length;
  const dragonCemeteryCount = player.cementerio.filter((c) => c.race === 'Dragón').length;

  const hasTotemAlasEternas = player.lineaApoyo.some(
    (s) => !s.abilityNegatedThisTurn && s.card.name.toUpperCase().includes('ALAS ETERNAS')
  );

  const rivalInstanceIds = rival
    ? new Set([...rival.lineaDefensa, ...(rival.lineaAtaque || [])].map((a) => a.instanceId))
    : null;

  const calculateAllyStats = (ally: AllyInPlay, isAttackLine = false) => {
    let effectiveStrength = ally.baseStrength;
    const isNegated = Boolean(ally.abilityNegatedThisTurn);

    // Knight buff from Arturo (+1 a la fuerza a tus Caballeros)
    if (hasArturo && isEffectiveCaballero(ally, player)) {
      effectiveStrength += 1;
    }

    // Knight buff from Sir Boores (+2 a la fuerza a tus Caballeros)
    if (hasBoores && isEffectiveCaballero(ally, player)) {
      effectiveStrength += 2;
    }

    // Knight debuff from Dragón Negro (-1 a la fuerza a todos los Caballeros)
    if (hasDragonNegro && isEffectiveCaballero(ally, player)) {
      effectiveStrength -= 1;
    }

    // Dragon buff from El Gran Wyrm (+1 a la fuerza a tus demás Dragones)
    if (
      hasWyrm &&
      (ally.card.race === 'Dragón' || (ally.card.race || '').toLowerCase().includes('drag')) &&
      !ally.card.name.toUpperCase().includes('EL GRAN WYRM')
    ) {
      effectiveStrength += 1;
    }

    // Faerie buff from Titania (+1 a la fuerza a tus demás Faeries)
    if (
      hasTitania &&
      (ally.card.race === 'Faerie' || (ally.card.race || '').toLowerCase().includes('faer')) &&
      !ally.card.name.toUpperCase().includes('TITANIA')
    ) {
      effectiveStrength += 1;
    }

    // Totem global buff
    if (hasTotemFuerza) {
      effectiveStrength += 1;
    }

    if (!isNegated) {
      // Sir Gabriel destierro scaling
      if (ally.card.name.toUpperCase().includes('GABRIEL')) {
        effectiveStrength += destierroCount;
      }

      // Lord Elfo faerie scaling
      if (ally.card.name.toUpperCase().includes('LORD ELFO')) {
        effectiveStrength += faerieCount;
      }

      // Belial, El Bestial faerie scaling (+1 por cada Faerie en juego)
      if (ally.card.name.toUpperCase().includes('BELIAL')) {
        effectiveStrength += faerieCount;
      }

      // Otyugh ally scaling (+1 por cada Aliado en juego)
      if (ally.card.name.toUpperCase().includes('OTYUGH')) {
        effectiveStrength += allAlliesCount;
      }

      // Armada Élfica scaling (+1 por cada Armada Élfica en juego)
      if (ally.card.name.toUpperCase().includes('ARMADA')) {
        effectiveStrength += armadaCount;
      }

      // Greenknight gold scaling
      if (ally.card.name.toUpperCase().includes('GREENKNIGHT')) {
        effectiveStrength += goldCount;
      }

      // Dragón de Mercurio
      if (ally.card.name.toUpperCase().includes('DRAGON DE MERCURIO')) {
        effectiveStrength += dragonCemeteryCount;
      }

      // Talsoi (#181): Si Talsoi porta un arma, gana +1 a la fuerza
      if (isTalsoiCard(ally.card) && (ally.attachedWeapons?.length || 0) > 0) {
        effectiveStrength += 1;
      }
    }

    const allyAbilityNorm = (ally.card.ability || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const allyNameNorm = (ally.card.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const hasInnateUnblockable =
      !isNegated &&
      (allyNameNorm.includes('draco guila') ||
        allyNameNorm.includes('draco aguila') ||
        (allyAbilityNorm.includes('imbloqueable') &&
          !allyAbilityNorm.includes('si ') &&
          !allyAbilityNorm.includes('por ') &&
          !allyAbilityNorm.includes('mientras')));

    // Weapon stat and trait assignments
    let isUnblockable =
      Boolean(ally.permanentUnblockable) ||
      Boolean(ally.turnUnblockable) ||
      Boolean(player.faeriesUnblockableThisTurn && isFaerieRace(ally.card.race)) ||
      hasInnateUnblockable;
    let isIndestructible = ally.indestructibleInCombat || false;
    let cannotBeDestroyedByTalismans = false;
    let immuneToOpponentAllies = ally.immuneToOpponentAllies || false;
    let extraTurnEndDraw = ally.extraTurnEndDraw || false;
    let scryTop4IfNotAttacked = false;
    let mustPayGoldToAttack = ally.mustPayGoldToAttack;
    let onBlockedDiscard = ally.onBlockedDiscard;
    let canAttack = ally.canAttack;

    // Preserve and grant immediate attack if ally inherently has haste or field aura grants it
    if (!isNegated && allyCanAttackOnEntry(ally.card, player)) {
      canAttack = true;
    }
    if (
      hasWyrm &&
      (ally.card.race || '').toLowerCase().includes('drag') &&
      !ally.card.name.toUpperCase().includes('EL GRAN WYRM')
    ) {
      canAttack = true;
    }
    if (
      hasTitania &&
      ((ally.card.race || '').toLowerCase().includes('faer') ||
        (ally.card.race || '').toLowerCase().includes('feér')) &&
      !ally.card.name.toUpperCase().includes('TITANIA')
    ) {
      canAttack = true;
    }

    if (ally.attachedWeapons && ally.attachedWeapons.length > 0) {
      ally.attachedWeapons.forEach((wpn) => {
        const check = checkWeaponBearerEligibility(wpn, ally, { isRecalculation: true, owner: player });
        effectiveStrength += check.bonusStrength;

        if (!isNegated && ally.card.name.toUpperCase().includes('LANCELOT')) {
          effectiveStrength += 2;
        }

        if (!isNegated && ally.card.name.toUpperCase().includes('NIXX')) {
          effectiveStrength += 2;
        }

        if (check.traits.unblockable) isUnblockable = true;
        if (check.traits.indestructibleInCombat) isIndestructible = true;
        if (check.traits.cannotBeDestroyedByTalismans) cannotBeDestroyedByTalismans = true;
        if (check.traits.immuneToOpponentAllies) immuneToOpponentAllies = true;
        if (check.traits.extraTurnEndDraw) extraTurnEndDraw = true;
        if (check.traits.scryTop4IfNotAttacked) scryTop4IfNotAttacked = true;
        if (check.traits.furyCanAttackImmediately) canAttack = true;
        if (check.traits.mustPayGoldToAttack) {
          mustPayGoldToAttack = check.traits.mustPayGoldToAttack;
        }
        if (check.traits.onBlockedDiscard) {
          onBlockedDiscard = check.traits.onBlockedDiscard;
        }
      });
    }

    // Clear stale Banshee lock only if that Banshee instance has left the rival's board
    const activeBansheeLockId =
      ally.bansheeLockedByInstanceId && rivalInstanceIds && !rivalInstanceIds.has(ally.bansheeLockedByInstanceId)
        ? undefined
        : ally.bansheeLockedByInstanceId;

    const allyWithCurrentFlags: AllyInPlay = {
      ...ally,
      bansheeLockedByInstanceId: activeBansheeLockId,
    };

    // Totem de las Alas Eternas: tus Aliados imbloqueables ganan +1 a la fuerza
    if (hasTotemAlasEternas && isUnblockable) {
      effectiveStrength += 1;
    }

    // Strict Attack Prohibition: "sólo puede bloquear", "solo puede defender", "no puede atacar", Banshee lock, etc.
    const hasEspadaLarga = (ally.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
    const attackOverridden = Boolean(ally.canAttackOverride || hasEspadaLarga);
    if (allyCannotAttack(ally.card, player, rival, allyWithCurrentFlags)) {
      canAttack = false;
    } else if (attackOverridden) {
      canAttack = true;
    }

    const totalBonusStrength = (ally.permanentStrengthBonus || 0) + (ally.turnStrengthBonus || 0);
    const finalStrength = Math.max(0, effectiveStrength + totalBonusStrength);

    let banishAtTurnEnd = !isNegated && Boolean(ally.banishAtTurnEnd);
    if (
      !isNegated &&
      (allyNameNorm.includes('dragon demonio') ||
        allyAbilityNorm.includes('al final de este turno, destierralo') ||
        allyAbilityNorm.includes('destierralo al final de este turno') ||
        allyAbilityNorm.includes('destierralo al final del turno') ||
        (allyAbilityNorm.includes('destierralo') && allyAbilityNorm.includes('final')))
    ) {
      banishAtTurnEnd = true;
    }

    if (
      !isNegated &&
      (allyNameNorm.includes('dragon demonio') ||
        allyAbilityNorm.includes('no puede ser afectado por talismanes') ||
        allyAbilityNorm.includes('no puede ser destruido por talismanes'))
    ) {
      cannotBeDestroyedByTalismans = true;
    }

    if (player.dragonsImmuneToTalismansThisTurn && isDragonRace(ally.card.race)) {
      cannotBeDestroyedByTalismans = true;
    }

    return {
      ...ally,
      currentStrength: finalStrength,
      cannotDefend: ally.cannotDefend || false,
      turnStrengthBonus: ally.turnStrengthBonus || 0,
      permanentStrengthBonus: ally.permanentStrengthBonus || 0,
      hasAttackedThisTurn: ally.hasAttackedThisTurn || false,
      destroyAtTurnEndIfAttacked: ally.destroyAtTurnEndIfAttacked || false,
      banishAtTurnEnd,
      dragonDeLuzTriggeredTurn: ally.dragonDeLuzTriggeredTurn,
      canAttackOverride: attackOverridden || undefined,
      unblockable: isUnblockable,
      turnUnblockable: ally.turnUnblockable || false,
      permanentUnblockable: ally.permanentUnblockable || false,
      abilityNegatedThisTurn: ally.abilityNegatedThisTurn || false,
      bansheeLockedByInstanceId: activeBansheeLockId,
      indestructibleInCombat: isIndestructible,
      cannotBeDestroyedByTalismans,
      immuneToOpponentAllies,
      extraTurnEndDraw,
      scryTop4IfNotAttacked,
      mustPayGoldToAttack,
      onBlockedDiscard,
      canBlockUnblockableThisTurn: ally.canBlockUnblockableThisTurn || false,
      canAttack: isAttackLine ? ally.canAttack : canAttack,
    };
  };

  const updatedDefense: AllyInPlay[] = player.lineaDefensa.map((ally) => calculateAllyStats(ally, false));
  const updatedAtaque: AllyInPlay[] = (player.lineaAtaque || []).map((ally) => calculateAllyStats(ally, true));

  // Developer Console Logger for Auras
  const activeAuraNames: string[] = [];
  if (hasArturo) activeAuraNames.push('Rey Arturo (+1 F a Caballeros)');
  if (hasBoores) activeAuraNames.push('Sir Boores (+2 F a Caballeros)');
  if (hasDragonNegro) activeAuraNames.push('Dragón Negro (-1 F a Caballeros)');
  if (hasWyrm) activeAuraNames.push('El Gran Wyrm (+1 F a otros Dragones)');
  if (hasTitania) activeAuraNames.push('Titania (+1 F a otros Faeries)');
  if (hasTotemFuerza) activeAuraNames.push('Tótem de Fuerza (+1 F general)');
  if (hasTotemAlasEternas) activeAuraNames.push('Tótem de las Alas Eternas (+1 F a Imbloqueables)');
  if (player.faeriesUnblockableThisTurn) activeAuraNames.push('Barco (Faeries Imbloqueables)');
  if (player.allAlliesAreCaballerosThisTurn) activeAuraNames.push('Nombrado Caballero (Aliados = Caballero)');

  const auditAllies = [...updatedDefense, ...updatedAtaque].map((a) => ({
    name: a.card.name,
    base: a.baseStrength,
    auras: Math.max(0, a.currentStrength - (a.turnStrengthBonus || 0) - (a.permanentStrengthBonus || 0)) - a.baseStrength,
    bonuses: (a.turnStrengthBonus || 0) + (a.permanentStrengthBonus || 0),
    final: a.currentStrength,
  }));

  abilityLogger.logAuraRecalculation(
    player.id === 'player' ? 'Jugador' : 'Rival',
    activeAuraNames,
    allAlliesCount,
    auditAllies
  );

  return {
    ...player,
    lineaDefensa: updatedDefense,
    lineaAtaque: updatedAtaque,
  };
}

/**
 * Triggers abilities at the start of Agrupación (DAR 5.1).
 */
export function executeAgrupacionAbilities(
  activeTurnPlayer: 'player' | 'cpu',
  player: PlayerState,
  cpu: PlayerState
): {
  updatedPlayer: PlayerState;
  updatedCpu: PlayerState;
  logMessages: string[];
  pendingBossusChoice?: ChoiceRequest;
} {
  let updatedPlayer = { ...player };
  let updatedCpu = { ...cpu };
  const logMessages: string[] = [];
  let pendingBossusChoice: ChoiceRequest | undefined;

  if (activeTurnPlayer === 'player') {
    const cpuHasArturo = cpu.lineaDefensa.some(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO')
    );
    if (cpuHasArturo && updatedPlayer.castillo.length > 0) {
      const millCount = Math.min(2, updatedPlayer.castillo.length);
      const milled = updatedPlayer.castillo.slice(0, millCount);
      updatedPlayer.castillo = updatedPlayer.castillo.slice(millCount);
      updatedPlayer.cementerio = [...updatedPlayer.cementerio, ...milled];
      logMessages.push(
        `👑 Habilidad pasiva de Rey Arturo rival: Botas ${millCount} carta(s) de tu Mazo Castillo en Agrupación.`
      );
    }
  } else {
    const playerHasArturo = player.lineaDefensa.some(
      (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('REY ARTURO')
    );
    if (playerHasArturo && updatedCpu.castillo.length > 0) {
      const millCount = Math.min(2, updatedCpu.castillo.length);
      const milled = updatedCpu.castillo.slice(0, millCount);
      updatedCpu.castillo = updatedCpu.castillo.slice(millCount);
      updatedCpu.cementerio = [...updatedCpu.cementerio, ...milled];
      logMessages.push(
        `👑 Habilidad pasiva de tu Rey Arturo: El rival bota ${millCount} carta(s) de su Mazo Castillo en su Agrupación.`
      );
    }
  }

  // Tótem de Bossus (#208): "En cada fase de agrupar, tu oponente destierra 1 carta de su cementerio."
  const playerBossusCount = countTotemDeBossusInPlay(updatedPlayer);
  if (playerBossusCount > 0) {
    if (updatedCpu.cementerio.length === 0) {
      logMessages.push(
        '🗿 Tu Tótem de Bossus: El Rival no tiene cartas en su Cementerio para desterrar.'
      );
    } else {
      const banishedNames: string[] = [];
      for (let i = 0; i < playerBossusCount; i++) {
        if (updatedCpu.cementerio.length === 0) break;
        const banRes = autoBanishLowestCementerioForCpu(updatedCpu);
        updatedCpu = banRes.updatedState;
        if (banRes.banishedCard) banishedNames.push(`"${banRes.banishedCard.name}"`);
      }
      if (banishedNames.length > 0) {
        logMessages.push(
          `🗿 Tu Tótem de Bossus (Agrupación): El Rival destierra ${banishedNames.join(' y ')} de su Cementerio.`
        );
      }
    }
  }

  const cpuBossusCount = countTotemDeBossusInPlay(updatedCpu);
  if (cpuBossusCount > 0) {
    if (updatedPlayer.cementerio.length === 0) {
      logMessages.push(
        '🗿 Tótem de Bossus (Rival): No tienes cartas en tu Cementerio para desterrar.'
      );
    } else if (updatedPlayer.cementerio.length <= cpuBossusCount) {
      const allBanished = updatedPlayer.cementerio;
      updatedPlayer = {
        ...updatedPlayer,
        cementerio: [],
        destierro: [...updatedPlayer.destierro, ...allBanished],
      };
      logMessages.push(
        `🗿 Tótem de Bossus (Rival): Destierras tu(s) única(s) carta(s) del Cementerio (${allBanished.map((c) => `"${c.name}"`).join(' y ')}).`
      );
    } else {
      pendingBossusChoice = buildTotemDeBossusChoice(
        updatedPlayer,
        cpuBossusCount,
        'Rival',
        'bossus_banish'
      );
    }
  }

  return { updatedPlayer, updatedCpu, logMessages, pendingBossusChoice };
}

/**
 * Identifies if an ally must be banished at the end of the turn (Dragón Demonio, Mulvan, El Dragón, etc.)
 */
export function isBanishAtTurnEndAlly(ally: AllyInPlay): boolean {
  if (ally.abilityNegatedThisTurn) return false;
  if (ally.banishAtTurnEnd) return true;
  const aName = (ally.card.name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const aText = (ally.card.ability || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (aName.includes('demonio')) return true;
  if (aName.includes('mulvan')) return true;
  if (aText.includes('destierralo')) return true;
  if (aText.includes('destierra este aliado')) return true;
  if (aText.includes('final de este turno') && aText.includes('destierr')) return true;
  if (aText.includes('final del turno') && aText.includes('destierr')) return true;
  if (/destierr.*(?:al\s+)?final.*turno/i.test(aText) && !aText.includes('lanza de los dioses')) return true;
  return false;
}

/**
 * Handles end-of-turn abilities (DAR 5.4 & 5.5).
 */
export function executeTurnEndAbilities(
  activeTurnPlayer: 'player' | 'cpu',
  player: PlayerState,
  cpu: PlayerState
): {
  updatedPlayer: PlayerState;
  updatedCpu: PlayerState;
  logMessages: string[];
  pendingDiscard?: DiscardRequest;
} {
  let updatedPlayer = { ...player };
  let updatedCpu = { ...cpu };
  const logMessages: string[] = [];
  let pendingDiscard: DiscardRequest | undefined;

  const target = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const setTarget = (newState: PlayerState) => {
    if (activeTurnPlayer === 'player') updatedPlayer = newState;
    else updatedCpu = newState;
  };

  // 1. Extra draw from Hacha de Batalla
  const hasExtraDraw = target.lineaDefensa.some((a) => a.extraTurnEndDraw);
  const auditList: DestructionAuditItem[] = [];
  const specialTriggerLogs: string[] = [];

  if (target.skipEndOfTurnDraw) {
    const skipMsg = `🚫 Josofones: ${activeTurnPlayer === 'player' ? 'No puedes robar' : 'El Rival no puede robar'} cartas al final de este turno.`;
    logMessages.push(skipMsg);
    specialTriggerLogs.push(skipMsg);
  } else {
    if (hasExtraDraw && target.castillo.length > 0) {
      const drawn = target.castillo[0];
      const newTarget: PlayerState = {
        ...target,
        castillo: target.castillo.slice(1),
        mano: [...target.mano, drawn],
      };
      setTarget(newTarget);
      const drawMsg = `🪓 Hacha de Batalla: ${activeTurnPlayer === 'player' ? 'Robas' : 'Rival roba'} 1 carta extra al final del turno ("${drawn.name}").`;
      logMessages.push(drawMsg);
      specialTriggerLogs.push(drawMsg);
    }

    // 1b. Extra draw from Bruja Anís: "En respuesta a finalizar tu turno, y si todos tus aliados son Faeries, roba 1 carta extra."
    const targetAllies = [...target.lineaDefensa, ...(target.lineaAtaque || [])];
    const hasBrujaAnis = targetAllies.some(
      (a) =>
        !a.abilityNegatedThisTurn &&
        (a.card.name.toUpperCase().includes('BRUJA ANIS') || a.card.name.toUpperCase().includes('BRUJA ANÍS'))
    );
    if (hasBrujaAnis && targetAllies.length > 0) {
      const allFaeries = targetAllies.every(
        (a) => (a.card.race || '').toLowerCase().trim() === 'faerie'
      );
      if (allFaeries && target.castillo.length > 0) {
        const drawn = target.castillo[0];
        const withAnisTarget: PlayerState = {
          ...target,
          castillo: target.castillo.slice(1),
          mano: [...target.mano, drawn],
        };
        setTarget(withAnisTarget);
        const anisMsg = `🧙‍♀️ Bruja Anís: Al finalizar el turno (todos tus Aliados son Faeries), ${activeTurnPlayer === 'player' ? 'robas' : 'rival roba'} 1 carta extra ("${drawn.name}").`;
        logMessages.push(anisMsg);
        specialTriggerLogs.push(anisMsg);
      }
    }
  }

  // 2. Regrouping bearer of La Lanza de Los Dioses & banishing the weapon at turn end (DAR 5.4)
  const currentTarget = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  let lanceBanished = false;
  const banishedLances: CardData[] = [];
  let regroupedBearer: AllyInPlay | null = null;

  // Check if bearer is in attack line:
  const newAtkWithoutLanceBearer = currentTarget.lineaAtaque.filter((ally) => {
    const hasLance = (ally.attachedWeapons || []).some((w) =>
      w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
    );
    if (hasLance) {
      lanceBanished = true;
      const lance = ally.attachedWeapons!.find((w) =>
        w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
      )!;
      banishedLances.push(lance);
      regroupedBearer = {
        ...ally,
        exhausted: false,
        attachedWeapons: ally.attachedWeapons!.filter(
          (w) => !w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
        ),
      };
      return false;
    }
    return true;
  });

  const updatedDef = currentTarget.lineaDefensa.map((ally) => {
    const hasLance = (ally.attachedWeapons || []).some((w) =>
      w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
    );
    if (hasLance) {
      lanceBanished = true;
      const lance = ally.attachedWeapons!.find((w) =>
        w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
      )!;
      banishedLances.push(lance);
      return {
        ...ally,
        attachedWeapons: ally.attachedWeapons!.filter(
          (w) => !w.name.toUpperCase().includes('LANZA DE LOS DIOSES')
        ),
      };
    }
    return ally;
  });

  if (regroupedBearer) {
    updatedDef.push(regroupedBearer);
  }

  if (lanceBanished) {
    const withBanishedLance: PlayerState = {
      ...currentTarget,
      lineaDefensa: updatedDef,
      lineaAtaque: newAtkWithoutLanceBearer,
      destierro: [...currentTarget.destierro, ...banishedLances],
    };
    setTarget(recalculateContinuousAuras(withBanishedLance));
    const lanceMsg = `⚡ La Lanza de Los Dioses: El portador ${regroupedBearer ? `("${(regroupedBearer as AllyInPlay).card.name}") se reagrupa a Línea de Defensa y ` : ''}la lanza se destierra a la Zona de Destierro.`;
    logMessages.push(lanceMsg);
    specialTriggerLogs.push(lanceMsg);
  }

  // Helper for accent-insensitive text matching
  const normStr = (s: string) =>
    (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  // 3. Self-destruction of allies that attacked and must be destroyed at turn end (DAR 5.4)
  // Cards: Dragón Montaña, Dregon, Rávido, and cards specifying destruction at turn end after attacking.
  const activeSide = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const destroyedAttackers: AllyInPlay[] = [];

  const checkAttackerSuicide = (ally: AllyInPlay, zone: 'lineaDefensa' | 'lineaAtaque'): { willDestroy: boolean; matched: boolean; reason: string } => {
    if (ally.abilityNegatedThisTurn) {
      return { willDestroy: false, matched: false, reason: 'Habilidad anulada hasta el final del turno (El Juez).' };
    }
    const normName = normStr(ally.card.name);
    const normAbility = normStr(ally.card.ability || '');

    const isSuicideCard =
      normName.includes('dragon montaa') ||
      normName.includes('dragon montana') ||
      normName.includes('dregon') ||
      normName.includes('ravido') ||
      /si\s+.*ataca.*(?:debe\s+ser|es)\s+destruido.*final\s+del\s+turno/i.test(normAbility) ||
      /declarado\s+atacante.*destruir.*final\s+del\s+turno/i.test(normAbility) ||
      /destruir.*(?:al\s+)?final\s+del\s+turno/i.test(normAbility);

    const hasAttacked =
      Boolean(ally.hasAttackedThisTurn) ||
      activeSide.lineaAtaque.some((atk) => atk.instanceId === ally.instanceId);

    const flagged = Boolean(ally.destroyAtTurnEndIfAttacked);

    if (flagged || (isSuicideCard && hasAttacked)) {
      return {
        willDestroy: true,
        matched: isSuicideCard || flagged,
        reason: `Atacó este turno y su habilidad ("${ally.card.ability || 'Efecto'}") exige ser destruido al final del turno.`,
      };
    }

    if (isSuicideCard && !hasAttacked) {
      return {
        willDestroy: false,
        matched: true,
        reason: 'Posee habilidad de autodestrucción pero NO fue declarado atacante este turno. Se conserva.',
      };
    }

    return { willDestroy: false, matched: false, reason: 'No cumple condición de autodestrucción por ataque.' };
  };

  const remainingDefenseAfterSuicide = activeSide.lineaDefensa.filter((ally) => {
    const evalResult = checkAttackerSuicide(ally, 'lineaDefensa');
    const hasAttacked = Boolean(ally.hasAttackedThisTurn) || activeSide.lineaAtaque.some((atk) => atk.instanceId === ally.instanceId);
    if (evalResult.willDestroy) {
      destroyedAttackers.push(ally);
      auditList.push({
        allyName: ally.card.name,
        instanceId: ally.instanceId,
        zone: 'lineaDefensa',
        hasAttackedThisTurn: hasAttacked,
        destroyAtTurnEndIfAttackedFlag: Boolean(ally.destroyAtTurnEndIfAttacked),
        matchedSuicideCardText: evalResult.matched,
        willBeDestroyed: true,
        decisionReason: evalResult.reason,
        cardAbility: ally.card.ability || 'Sin habilidad',
      });
      return false;
    }
    return true;
  });

  const remainingAttackAfterSuicide = activeSide.lineaAtaque.filter((ally) => {
    const evalResult = checkAttackerSuicide(ally, 'lineaAtaque');
    const hasAttacked = true;
    if (evalResult.willDestroy) {
      destroyedAttackers.push(ally);
      auditList.push({
        allyName: ally.card.name,
        instanceId: ally.instanceId,
        zone: 'lineaAtaque',
        hasAttackedThisTurn: hasAttacked,
        destroyAtTurnEndIfAttackedFlag: Boolean(ally.destroyAtTurnEndIfAttacked),
        matchedSuicideCardText: evalResult.matched,
        willBeDestroyed: true,
        decisionReason: evalResult.reason,
        cardAbility: ally.card.ability || 'Sin habilidad',
      });
      return false;
    }
    return true;
  });

  if (destroyedAttackers.length > 0) {
    let nextState: PlayerState = {
      ...activeSide,
      lineaDefensa: remainingDefenseAfterSuicide,
      lineaAtaque: remainingAttackAfterSuicide,
    };
    destroyedAttackers.forEach((ally) => {
      const banished = shouldBanishAllyOnDestroy(ally);
      nextState = routeDestroyedAllyToZone(nextState, ally).nextState;
      logMessages.push(
        `💥 "${ally.card.name}" atacó este turno y es ${banished ? 'desterrado al Destierro' : 'destruido'} al final del turno según su habilidad.`
      );
    });
    setTarget(nextState);
  }

  // 4. Guardia Real: If did not attack this turn, it must be destroyed
  const currentActiveSide = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const guardiaToDestroy: AllyInPlay[] = [];
  const defWithoutGuardia = currentActiveSide.lineaDefensa.filter((ally) => {
    if (ally.abilityNegatedThisTurn) return true;
    const normName = normStr(ally.card.name);
    if (normName.includes('guardia real')) {
      const hasAttacked = Boolean(ally.hasAttackedThisTurn) || currentActiveSide.lineaAtaque.some((atk) => atk.instanceId === ally.instanceId);
      if (!hasAttacked) {
        guardiaToDestroy.push(ally);
        auditList.push({
          allyName: ally.card.name,
          instanceId: ally.instanceId,
          zone: 'lineaDefensa',
          hasAttackedThisTurn: false,
          destroyAtTurnEndIfAttackedFlag: false,
          matchedSuicideCardText: true,
          willBeDestroyed: true,
          decisionReason: 'Guardia Real debe atacar cada turno. Al no haber atacado este turno, es destruido.',
          cardAbility: ally.card.ability || 'Sin habilidad',
        });
        return false;
      }
    }
    return true;
  });

  if (guardiaToDestroy.length > 0) {
    let nextState: PlayerState = {
      ...currentActiveSide,
      lineaDefensa: defWithoutGuardia,
    };
    guardiaToDestroy.forEach((g) => {
      const banished = shouldBanishAllyOnDestroy(g);
      nextState = routeDestroyedAllyToZone(nextState, g).nextState;
      logMessages.push(`💥 "${g.card.name}": Al no haber atacado este turno, debe ser ${banished ? 'desterrado al Destierro' : 'destruido'} al final del turno.`);
    });
    setTarget(nextState);
  }

  // 4b. Arquero Elfo: "Si Arquero Elfo es declarado bloqueador, destrúyelo al final del turno."
  const processArqueroElfoDestruction = (state: PlayerState, ownerLabel: string): PlayerState => {
    const elfoToDestroy: AllyInPlay[] = [];
    const cleanDef = state.lineaDefensa.filter((ally) => {
      if (ally.abilityNegatedThisTurn) return true;
      const normName = normStr(ally.card.name);
      if (normName.includes('arquero elfo') && ally.hasBlockedThisTurn) {
        elfoToDestroy.push(ally);
        return false;
      }
      return true;
    });
    if (elfoToDestroy.length > 0) {
      let nextState: PlayerState = {
        ...state,
        lineaDefensa: cleanDef,
      };
      elfoToDestroy.forEach((e) => {
        const banished = shouldBanishAllyOnDestroy(e);
        nextState = routeDestroyedAllyToZone(nextState, e).nextState;
        logMessages.push(`💥 "Arquero Elfo" (${ownerLabel}) fue declarado bloqueador este turno y es ${banished ? 'desterrado al Destierro' : 'destruido'} al final del turno.`);
      });
      return nextState;
    }
    return state;
  };

  updatedPlayer = processArqueroElfoDestruction(updatedPlayer, 'Jugador');
  updatedCpu = processArqueroElfoDestruction(updatedCpu, 'Rival');

  // 5. Bárbaros Enfurecidos: "Si no tienes otro Aliado Dragón en juego, destruye a los Bárbaros Enfurecidos al final de este turno."
  const sideForBarbaros = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const barbarosToDestroy: AllyInPlay[] = [];
  const allCurrentAllies = [...sideForBarbaros.lineaDefensa, ...sideForBarbaros.lineaAtaque];

  const defWithoutBarbaros = sideForBarbaros.lineaDefensa.filter((ally) => {
    if (ally.abilityNegatedThisTurn) return true;
    const normName = normStr(ally.card.name);
    if (normName.includes('barbaros enfurecidos')) {
      const otherDragons = allCurrentAllies.filter(
        (a) => a.instanceId !== ally.instanceId && normStr(a.card.race || '').includes('dragon')
      );
      if (otherDragons.length === 0) {
        barbarosToDestroy.push(ally);
        auditList.push({
          allyName: ally.card.name,
          instanceId: ally.instanceId,
          zone: 'lineaDefensa',
          hasAttackedThisTurn: Boolean(ally.hasAttackedThisTurn),
          destroyAtTurnEndIfAttackedFlag: false,
          matchedSuicideCardText: true,
          willBeDestroyed: true,
          decisionReason: 'Bárbaros Enfurecidos: No controlas ningún otro Aliado Dragón en juego al final del turno.',
          cardAbility: ally.card.ability || 'Sin habilidad',
        });
        return false;
      } else {
        auditList.push({
          allyName: ally.card.name,
          instanceId: ally.instanceId,
          zone: 'lineaDefensa',
          hasAttackedThisTurn: Boolean(ally.hasAttackedThisTurn),
          destroyAtTurnEndIfAttackedFlag: false,
          matchedSuicideCardText: true,
          willBeDestroyed: false,
          decisionReason: `Bárbaros Enfurecidos: Hay ${otherDragons.length} otro(s) Dragón(es) en juego (${otherDragons.map((d) => d.card.name).join(', ')}). Sobrevive.`,
          cardAbility: ally.card.ability || 'Sin habilidad',
        });
      }
    }
    return true;
  });

  const atkWithoutBarbaros = sideForBarbaros.lineaAtaque.filter((ally) => {
    if (ally.abilityNegatedThisTurn) return true;
    const normName = normStr(ally.card.name);
    if (normName.includes('barbaros enfurecidos')) {
      const otherDragons = allCurrentAllies.filter(
        (a) => a.instanceId !== ally.instanceId && normStr(a.card.race || '').includes('dragon')
      );
      if (otherDragons.length === 0) {
        barbarosToDestroy.push(ally);
        auditList.push({
          allyName: ally.card.name,
          instanceId: ally.instanceId,
          zone: 'lineaAtaque',
          hasAttackedThisTurn: true,
          destroyAtTurnEndIfAttackedFlag: false,
          matchedSuicideCardText: true,
          willBeDestroyed: true,
          decisionReason: 'Bárbaros Enfurecidos: No controlas ningún otro Aliado Dragón en juego al final del turno.',
          cardAbility: ally.card.ability || 'Sin habilidad',
        });
        return false;
      } else {
        auditList.push({
          allyName: ally.card.name,
          instanceId: ally.instanceId,
          zone: 'lineaAtaque',
          hasAttackedThisTurn: true,
          destroyAtTurnEndIfAttackedFlag: false,
          matchedSuicideCardText: true,
          willBeDestroyed: false,
          decisionReason: `Bárbaros Enfurecidos: Hay ${otherDragons.length} otro(s) Dragón(es) en juego (${otherDragons.map((d) => d.card.name).join(', ')}). Sobrevive.`,
          cardAbility: ally.card.ability || 'Sin habilidad',
        });
      }
    }
    return true;
  });

  if (barbarosToDestroy.length > 0) {
    let nextState: PlayerState = {
      ...sideForBarbaros,
      lineaDefensa: defWithoutBarbaros,
      lineaAtaque: atkWithoutBarbaros,
    };
    barbarosToDestroy.forEach((b) => {
      const banished = shouldBanishAllyOnDestroy(b);
      nextState = routeDestroyedAllyToZone(nextState, b).nextState;
      logMessages.push(`💥 "Bárbaros Enfurecidos": Al no haber otro Dragón en juego, son ${banished ? 'desterrados al Destierro' : 'destruidos'} al final del turno.`);
    });
    setTarget(nextState);
  }

  // 6. Ally Banish at turn end (Dragón Demonio, Mulvan, El Dragón, etc.)
  // Process Player side
  const playerBanished: AllyInPlay[] = [];
  const playerBanishedWeapons: CardData[] = [];
  const pDefWithout = updatedPlayer.lineaDefensa.filter((ally) => {
    if (isBanishAtTurnEndAlly(ally)) {
      playerBanished.push(ally);
      if (ally.attachedWeapons) playerBanishedWeapons.push(...ally.attachedWeapons);
      return false;
    }
    return true;
  });
  const pAtkWithout = updatedPlayer.lineaAtaque.filter((ally) => {
    if (isBanishAtTurnEndAlly(ally)) {
      playerBanished.push(ally);
      if (ally.attachedWeapons) playerBanishedWeapons.push(...ally.attachedWeapons);
      return false;
    }
    return true;
  });

  if (playerBanished.length > 0) {
    playerBanished.forEach((m) => {
      const inAtk = updatedPlayer.lineaAtaque.some((a) => a.instanceId === m.instanceId);
      const isDemonio = (m.card.name || '').toUpperCase().includes('DEMONIO');
      const isMulvan = (m.card.name || '').toUpperCase().includes('MULVAN');
      const msg = isDemonio
        ? `🌀 "${m.card.name}" es desterrado a la Zona de Destierro al final del turno ("Al final de este turno, destiérralo").`
        : isMulvan
        ? `🌀 "${m.card.name}" es desterrado a la Zona de Destierro al final del turno tras duplicar su fuerza.`
        : `🌀 "${m.card.name}" es desterrado a la Zona de Destierro al final del turno según su habilidad.`;

      logMessages.push(msg);
      specialTriggerLogs.push(msg);

      auditList.push({
        allyName: m.card.name,
        instanceId: m.instanceId,
        zone: inAtk ? 'lineaAtaque' : 'lineaDefensa',
        hasAttackedThisTurn: Boolean(m.hasAttackedThisTurn) || inAtk,
        destroyAtTurnEndIfAttackedFlag: false,
        matchedSuicideCardText: true,
        willBeDestroyed: true,
        decisionReason: msg,
        cardAbility: m.card.ability || 'Destierro al final del turno',
      });
    });

    updatedPlayer = {
      ...updatedPlayer,
      lineaDefensa: pDefWithout,
      lineaAtaque: pAtkWithout,
      destierro: [...updatedPlayer.destierro, ...playerBanished.map((m) => m.card)],
      cementerio: playerBanishedWeapons.length > 0 ? [...updatedPlayer.cementerio, ...playerBanishedWeapons] : updatedPlayer.cementerio,
    };
  }

  // Process CPU side
  const cpuBanished: AllyInPlay[] = [];
  const cpuBanishedWeapons: CardData[] = [];
  const cDefWithout = updatedCpu.lineaDefensa.filter((ally) => {
    if (isBanishAtTurnEndAlly(ally)) {
      cpuBanished.push(ally);
      if (ally.attachedWeapons) cpuBanishedWeapons.push(...ally.attachedWeapons);
      return false;
    }
    return true;
  });
  const cAtkWithout = updatedCpu.lineaAtaque.filter((ally) => {
    if (isBanishAtTurnEndAlly(ally)) {
      cpuBanished.push(ally);
      if (ally.attachedWeapons) cpuBanishedWeapons.push(...ally.attachedWeapons);
      return false;
    }
    return true;
  });

  if (cpuBanished.length > 0) {
    cpuBanished.forEach((m) => {
      const inAtk = updatedCpu.lineaAtaque.some((a) => a.instanceId === m.instanceId);
      const isDemonio = (m.card.name || '').toUpperCase().includes('DEMONIO');
      const isMulvan = (m.card.name || '').toUpperCase().includes('MULVAN');
      const msg = isDemonio
        ? `🌀 "${m.card.name}" (Rival) es desterrado a la Zona de Destierro al final del turno ("Al final de este turno, destiérralo").`
        : isMulvan
        ? `🌀 "${m.card.name}" (Rival) es desterrado a la Zona de Destierro al final del turno tras duplicar su fuerza.`
        : `🌀 "${m.card.name}" (Rival) es desterrado a la Zona de Destierro al final del turno según su habilidad.`;

      logMessages.push(msg);
      specialTriggerLogs.push(msg);

      auditList.push({
        allyName: m.card.name,
        instanceId: m.instanceId,
        zone: inAtk ? 'lineaAtaque' : 'lineaDefensa',
        hasAttackedThisTurn: Boolean(m.hasAttackedThisTurn) || inAtk,
        destroyAtTurnEndIfAttackedFlag: false,
        matchedSuicideCardText: true,
        willBeDestroyed: true,
        decisionReason: msg,
        cardAbility: m.card.ability || 'Destierro al final del turno',
      });
    });

    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: cDefWithout,
      lineaAtaque: cAtkWithout,
      destierro: [...updatedCpu.destierro, ...cpuBanished.map((m) => m.card)],
      cementerio: cpuBanishedWeapons.length > 0 ? [...updatedCpu.cementerio, ...cpuBanishedWeapons] : updatedCpu.cementerio,
    };
  }

  // 7. Record audit entries for all surviving allies that weren't destroyed or banished
  const currentSideFinal = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  [...currentSideFinal.lineaDefensa, ...currentSideFinal.lineaAtaque].forEach((ally) => {
    const alreadyAudited = auditList.some((item) => item.instanceId === ally.instanceId);
    if (!alreadyAudited) {
      const inAtk = currentSideFinal.lineaAtaque.some((a) => a.instanceId === ally.instanceId);
      auditList.push({
        allyName: ally.card.name,
        instanceId: ally.instanceId,
        zone: inAtk ? 'lineaAtaque' : 'lineaDefensa',
        hasAttackedThisTurn: Boolean(ally.hasAttackedThisTurn) || inAtk,
        destroyAtTurnEndIfAttackedFlag: Boolean(ally.destroyAtTurnEndIfAttacked),
        matchedSuicideCardText: false,
        willBeDestroyed: false,
        decisionReason: 'Aliado regular sin cláusula de autodestrucción. Permanece en mesa.',
        cardAbility: ally.card.ability || 'Sin habilidad',
      });
    }
  });

  // 8. Dragón de Luz: "Si Dragón de Luz no es declarado atacante, puedes tomar las 3 cartas superiores de tu cementerio y barajarlas con tu mazo castillo."
  const currentActiveSide3 = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const dragonDeLuz = currentActiveSide3.lineaDefensa.find(
    (ally) =>
      !ally.abilityNegatedThisTurn &&
      normStr(ally.card.name).includes('dragon de luz') &&
      !ally.hasAttackedThisTurn &&
      !ally.dragonDeLuzTriggeredTurn
  );

  const eligibleCemetery = currentActiveSide3.cementerio.filter(
    (c) => !isProtectedByElPoeta(c.name, updatedPlayer, updatedCpu)
  );

  if (dragonDeLuz && eligibleCemetery.length > 0) {
    const recycleCount = Math.min(3, eligibleCemetery.length);
    const recycledCards = eligibleCemetery.slice(-recycleCount);
    const recycledIds = new Set(recycledCards.map((c) => c.id));
    const remainingCemetery = currentActiveSide3.cementerio.filter((c) => !recycledIds.has(c.id));
    const updatedCastillo = [...currentActiveSide3.castillo, ...recycledCards].sort(
      () => Math.random() - 0.5
    );

    const updatedDef = currentActiveSide3.lineaDefensa.map((a) =>
      a.instanceId === dragonDeLuz.instanceId
        ? { ...a, dragonDeLuzTriggeredTurn: 1 }
        : a
    );

    setTarget({
      ...currentActiveSide3,
      lineaDefensa: updatedDef,
      cementerio: remainingCemetery,
      castillo: updatedCastillo,
    });

    const luzMsg = `✨ "Dragón de Luz": Al no ser declarado atacante, ${
      activeTurnPlayer === 'player' ? 'tomas' : 'el Rival toma'
    } las ${recycledCards.length} cartas superiores del Cementerio (${recycledCards
      .map((c) => `"${c.name}"`)
      .join(', ')}) y las barajas en el Mazo Castillo.`;
    logMessages.push(luzMsg);
    specialTriggerLogs.push(luzMsg);
  }

  // 9. Remove temporary gold tokens from reserve at end of turn
  const cleanPlayerGolds = updatedPlayer.oroCards.filter((c) => !c.id.startsWith('oro-temp-'));
  const cleanPlayerPaidGolds = updatedPlayer.oroPagado.filter((c) => !c.id.startsWith('oro-temp-'));
  updatedPlayer = {
    ...updatedPlayer,
    oroCards: cleanPlayerGolds,
    oroPagado: cleanPlayerPaidGolds,
    reservaOro: cleanPlayerGolds.length,
  };

  const cleanCpuGolds = updatedCpu.oroCards.filter((c) => !c.id.startsWith('oro-temp-'));
  const cleanCpuPaidGolds = updatedCpu.oroPagado.filter((c) => !c.id.startsWith('oro-temp-'));
  updatedCpu = {
    ...updatedCpu,
    oroCards: cleanCpuGolds,
    oroPagado: cleanCpuPaidGolds,
    reservaOro: cleanCpuGolds.length,
  };

  // 11. Hobglobin: "Mientras tengas a Hobglobin en juego, al final de tu turno, debes descartar 1 carta."
  const hobglobinSide = activeTurnPlayer === 'player' ? updatedPlayer : updatedCpu;
  const hasHobglobin = [...hobglobinSide.lineaDefensa, ...hobglobinSide.lineaAtaque].some(
    (a) => !a.abilityNegatedThisTurn && a.card.name.toUpperCase().includes('HOBGLOBIN')
  );

  if (hasHobglobin && hobglobinSide.mano.length > 0) {
    if (activeTurnPlayer === 'player') {
      pendingDiscard = {
        targetZone: 'mano',
        targetOwner: 'player',
        count: 1,
        reason: 'Hobglobin: Al final de tu turno, debes seleccionar 1 carta de tu mano para descartar al Cementerio.',
        cardName: 'HOBGLOBIN',
      };
      logMessages.push('👺 Hobglobin: Al final de tu turno, debes seleccionar 1 carta de tu mano para descartar.');
    } else {
      const disc = hobglobinSide.mano[0];
      updatedCpu = {
        ...updatedCpu,
        mano: updatedCpu.mano.slice(1),
        cementerio: [...updatedCpu.cementerio, disc],
      };
      logMessages.push(`👺 Hobglobin rival: Al final de su turno, el Rival descarta 1 carta ("${disc.name}").`);
    }
  }

  // 11b. Tótem Maldito: Return surviving forced blockers back to rival's defense line
  const returnForcedFromPlayer = [...updatedPlayer.lineaDefensa, ...updatedPlayer.lineaAtaque].filter(
    (a) => a.forcedBlockOriginalOwner && a.forcedBlockOriginalOwner !== updatedPlayer.id
  );
  if (returnForcedFromPlayer.length > 0) {
    const returningIds = new Set(returnForcedFromPlayer.map((a) => a.instanceId));
    updatedPlayer = {
      ...updatedPlayer,
      lineaDefensa: updatedPlayer.lineaDefensa.filter((a) => !returningIds.has(a.instanceId)),
      lineaAtaque: updatedPlayer.lineaAtaque.filter((a) => !returningIds.has(a.instanceId)),
    };
    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: [
        ...updatedCpu.lineaDefensa,
        ...returnForcedFromPlayer.map((a) => ({
          ...a,
          forcedBlockOriginalOwner: undefined,
          hasBlockedThisTurn: false,
          exhausted: false,
        })),
      ],
    };
    returnForcedFromPlayer.forEach((a) => {
      logMessages.push(
        `🗿 Tótem Maldito: "${a.card.name}" no fue destruido y regresa a la Línea de Defensa rival al final del turno.`
      );
    });
  }

  const returnForcedFromCpu = [...updatedCpu.lineaDefensa, ...updatedCpu.lineaAtaque].filter(
    (a) => a.forcedBlockOriginalOwner && a.forcedBlockOriginalOwner !== updatedCpu.id
  );
  if (returnForcedFromCpu.length > 0) {
    const returningIds = new Set(returnForcedFromCpu.map((a) => a.instanceId));
    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: updatedCpu.lineaDefensa.filter((a) => !returningIds.has(a.instanceId)),
      lineaAtaque: updatedCpu.lineaAtaque.filter((a) => !returningIds.has(a.instanceId)),
    };
    updatedPlayer = {
      ...updatedPlayer,
      lineaDefensa: [
        ...updatedPlayer.lineaDefensa,
        ...returnForcedFromCpu.map((a) => ({
          ...a,
          forcedBlockOriginalOwner: undefined,
          hasBlockedThisTurn: false,
          exhausted: false,
        })),
      ],
    };
    returnForcedFromCpu.forEach((a) => {
      logMessages.push(
        `🗿 Tótem Maldito: "${a.card.name}" no fue destruido y regresa a tu Línea de Defensa al final del turno.`
      );
    });
  }

  // 11b2. Tótem de Runas Élficas: Return surviving forced attackers back to rival's defense line
  const returnForcedAtkFromPlayer = [...updatedPlayer.lineaDefensa, ...updatedPlayer.lineaAtaque].filter(
    (a) => a.forcedAttackOriginalOwner && a.forcedAttackOriginalOwner !== updatedPlayer.id
  );
  if (returnForcedAtkFromPlayer.length > 0) {
    const returningIds = new Set(returnForcedAtkFromPlayer.map((a) => a.instanceId));
    updatedPlayer = {
      ...updatedPlayer,
      lineaDefensa: updatedPlayer.lineaDefensa.filter((a) => !returningIds.has(a.instanceId)),
      lineaAtaque: updatedPlayer.lineaAtaque.filter((a) => !returningIds.has(a.instanceId)),
    };
    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: [
        ...updatedCpu.lineaDefensa,
        ...returnForcedAtkFromPlayer.map((a) => ({
          ...a,
          forcedAttackOriginalOwner: undefined,
          hasAttackedThisTurn: false,
          exhausted: false,
        })),
      ],
    };
    returnForcedAtkFromPlayer.forEach((a) => {
      logMessages.push(
        `🗿 Tótem de Runas Élficas: "${a.card.name}" no fue destruido y regresa a la Línea de Defensa rival al final del turno.`
      );
    });
  }

  const returnForcedAtkFromCpu = [...updatedCpu.lineaDefensa, ...updatedCpu.lineaAtaque].filter(
    (a) => a.forcedAttackOriginalOwner && a.forcedAttackOriginalOwner !== updatedCpu.id
  );
  if (returnForcedAtkFromCpu.length > 0) {
    const returningIds = new Set(returnForcedAtkFromCpu.map((a) => a.instanceId));
    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: updatedCpu.lineaDefensa.filter((a) => !returningIds.has(a.instanceId)),
      lineaAtaque: updatedCpu.lineaAtaque.filter((a) => !returningIds.has(a.instanceId)),
    };
    updatedPlayer = {
      ...updatedPlayer,
      lineaDefensa: [
        ...updatedPlayer.lineaDefensa,
        ...returnForcedAtkFromCpu.map((a) => ({
          ...a,
          forcedAttackOriginalOwner: undefined,
          hasAttackedThisTurn: false,
          exhausted: false,
        })),
      ],
    };
    returnForcedAtkFromCpu.forEach((a) => {
      logMessages.push(
        `🗿 Tótem de Runas Élficas: "${a.card.name}" no fue destruido y regresa a tu Línea de Defensa al final del turno.`
      );
    });
  }

  // 11b3. Transmutación (#45): Revert surviving transmuted Tótems back to Línea de Apoyo
  const revertTransmutedForSide = (side: PlayerState, otherSide: PlayerState) => {
    const transmuted = [...side.lineaDefensa, ...(side.lineaAtaque || [])].filter(
      (a) => a.isTransmutedTotem
    );
    if (transmuted.length === 0) return { side, otherSide };
    const transmutedIds = new Set(transmuted.map((a) => a.instanceId));
    const revertedSupports: SupportInPlay[] = [];
    const extraSelfCem: CardData[] = [];
    const extraOtherCem: CardData[] = [];

    transmuted.forEach((ally) => {
      revertedSupports.push({
        instanceId: ally.instanceId,
        card: ally.card,
        declaredCardType: ally.originalSupportDeclaredType,
        abilityNegatedThisTurn: false,
      });
      (ally.attachedWeapons || []).forEach((w) => {
        if (w.ownerId && w.ownerId === otherSide.id) {
          extraOtherCem.push(w);
        } else {
          extraSelfCem.push(w);
        }
      });
      logMessages.push(
        `🔮 Fin de Transmutación: "${ally.card.name}" deja de ser Aliado y regresa a Línea de Apoyo.`
      );
    });

    return {
      side: {
        ...side,
        lineaDefensa: side.lineaDefensa.filter((a) => !transmutedIds.has(a.instanceId)),
        lineaAtaque: (side.lineaAtaque || []).filter((a) => !transmutedIds.has(a.instanceId)),
        lineaApoyo: [...side.lineaApoyo, ...revertedSupports],
        cementerio: extraSelfCem.length > 0 ? [...side.cementerio, ...extraSelfCem] : side.cementerio,
      },
      otherSide:
        extraOtherCem.length > 0
          ? { ...otherSide, cementerio: [...otherSide.cementerio, ...extraOtherCem] }
          : otherSide,
    };
  };

  const revP = revertTransmutedForSide(updatedPlayer, updatedCpu);
  updatedPlayer = revP.side;
  updatedCpu = revP.otherSide;
  const revC = revertTransmutedForSide(updatedCpu, updatedPlayer);
  updatedCpu = revC.side;
  updatedPlayer = revC.otherSide;

  // 11c. La Espada en la Piedra: Decrement remaining turns at end of turn
  if ((updatedPlayer.knightsCannotAttackTurns || 0) > 0 || (updatedCpu.knightsCannotAttackTurns || 0) > 0) {
    const nextPlayerTurns = Math.max(0, (updatedPlayer.knightsCannotAttackTurns || 0) - 1);
    const nextCpuTurns = Math.max(0, (updatedCpu.knightsCannotAttackTurns || 0) - 1);
    updatedPlayer = { ...updatedPlayer, knightsCannotAttackTurns: nextPlayerTurns };
    updatedCpu = { ...updatedCpu, knightsCannotAttackTurns: nextCpuTurns };
    const remaining = Math.max(nextPlayerTurns, nextCpuTurns);
    if (remaining > 0) {
      logMessages.push(
        `🗡️ La Espada en la Piedra: Quedan ${remaining} turno(s) donde los Aliados Caballero no pueden ser declarados atacantes.`
      );
    } else {
      logMessages.push(
        `🗡️ La Espada en la Piedra: Su efecto ha terminado; los Aliados Caballero pueden volver a atacar.`
      );
    }
  }

  // 11d. Caballo de Batalla (CPU automated end-of-turn scry when bearer did not attack)
  if (activeTurnPlayer === 'cpu' && updatedCpu.castillo.length > 0) {
    let scriedThisTurn = false;
    updatedCpu = {
      ...updatedCpu,
      lineaDefensa: updatedCpu.lineaDefensa.map((ally) => {
        if (scriedThisTurn || !hasCaballoDeBatallaTrait(ally) || ally.hasAttackedThisTurn || ally.caballoBatallaUsedTurn) {
          return ally;
        }
        scriedThisTurn = true;
        const count = Math.min(4, updatedCpu.castillo.length);
        const top = updatedCpu.castillo.slice(0, count);
        const rest = updatedCpu.castillo.slice(count);
        const reorderedTop = [...top].sort((a, b) => {
          const score = (c: CardData) =>
            c.type === 'Oro' ? 3 : c.type === 'Aliado' && c.cost <= updatedCpu.reservaOro + 1 ? 2 : 1;
          return score(b) - score(a);
        });
        updatedCpu.castillo = [...reorderedTop, ...rest];
        logMessages.push(
          `🐎 Caballo de Batalla (Rival): "${ally.card.name}" no fue declarado atacante; el Rival observa y ordena las ${count} cartas superiores de su Mazo Castillo.`
        );
        return { ...ally, caballoBatallaUsedTurn: true };
      }),
    };
  }

  // 11e. Reset temporary end-of-turn flags (Sir Gawein, Loth, Dragón del Agua, Caballo de Batalla, Ser Incorpóreo, Armadura del Sol, Barco, Príncipe Valiant, El Juez, Nombrado Caballero, Transmutación, Guerra de Talismanes)
  updatedPlayer = recalculateContinuousAuras({
    ...updatedPlayer,
    talismansBlockedThisTurn: false,
    dragonsImmuneToTalismansThisTurn: false,
    faeriesUnblockableThisTurn: false,
    allAlliesAreCaballerosThisTurn: false,
    talismansPlayedInWarThisTurn: 0,
    lineaApoyo: updatedPlayer.lineaApoyo.map((s) => ({
      ...s,
      abilityNegatedThisTurn: false,
    })),
    lineaDefensa: updatedPlayer.lineaDefensa.map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      caballoBatallaUsedTurn: false,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
    })),
    lineaAtaque: (updatedPlayer.lineaAtaque || []).map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      caballoBatallaUsedTurn: false,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
    })),
  }, updatedCpu);
  updatedCpu = recalculateContinuousAuras({
    ...updatedCpu,
    talismansBlockedThisTurn: false,
    dragonsImmuneToTalismansThisTurn: false,
    faeriesUnblockableThisTurn: false,
    allAlliesAreCaballerosThisTurn: false,
    talismansPlayedInWarThisTurn: 0,
    lineaApoyo: updatedCpu.lineaApoyo.map((s) => ({
      ...s,
      abilityNegatedThisTurn: false,
    })),
    lineaDefensa: updatedCpu.lineaDefensa.map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      caballoBatallaUsedTurn: false,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
    })),
    lineaAtaque: (updatedCpu.lineaAtaque || []).map((a) => ({
      ...a,
      turnStrengthBonus: 0,
      caballoBatallaUsedTurn: false,
      canBlockUnblockableThisTurn: false,
      abilityNegatedThisTurn: false,
      turnUnblockable: false,
      fergusMillPaidThisTurn: false,
    })),
  }, updatedPlayer);

  // 11f. Gwyllion: Decrement revealHandTurnsRemaining on BOTH players at end of every turn
  if ((updatedPlayer.revealHandTurnsRemaining || 0) > 0 || (updatedCpu.revealHandTurnsRemaining || 0) > 0) {
    const nextPlayerReveal = Math.max(0, (updatedPlayer.revealHandTurnsRemaining || 0) - 1);
    const nextCpuReveal = Math.max(0, (updatedCpu.revealHandTurnsRemaining || 0) - 1);
    updatedPlayer = { ...updatedPlayer, revealHandTurnsRemaining: nextPlayerReveal };
    updatedCpu = { ...updatedCpu, revealHandTurnsRemaining: nextCpuReveal };
    const remainingReveal = Math.max(nextPlayerReveal, nextCpuReveal);
    if (remainingReveal > 0) {
      logMessages.push(
        `👁️ Gwyllion: Quedan ${remainingReveal} turno(s) con ambas manos reveladas.`
      );
    } else {
      logMessages.push(
        `👁️ Gwyllion: Su efecto ha terminado; las manos vuelven a ocultarse.`
      );
    }
  }

  // 10. Output complete audit to Developer Console
  const totalDestroyed =
    destroyedAttackers.length +
    guardiaToDestroy.length +
    barbarosToDestroy.length +
    playerBanished.length +
    cpuBanished.length;
  abilityLogger.logTurnEndAudit(activeTurnPlayer, totalDestroyed, auditList, specialTriggerLogs);

  return { updatedPlayer, updatedCpu, logMessages, pendingDiscard };
}

/**
 * Executes abilities triggered conditionally by combat damage dealt to the Castle Deck (DAR 5.3.4).
 * Enforces the strict rule: the attacker MUST deal damage (> 0) to the Castle Deck
 * in order to trigger the subsequent conditional action(s).
 * Examples:
 * - "Si hace daño al mazo castillo rival botar una carta" -> Precondition: damage > 0 -> Result: Defender mills 1 card.
 * - "Si hace daño al mazo castillo oponente, descártale 1 al azar" (Sir Galahad) -> Result: Defender discards 1 card.
 * - "Si hace daño al mazo castillo oponente, puedes ver su mano" (Dragón Espía) -> Result: Reveals defender's hand.
 */
export function executeCombatDamageAbilities(
  attacker: AllyInPlay,
  damageDealtToCastle: number,
  attackerOwner: PlayerState,
  defender: PlayerState,
  isAttackerCpu: boolean = false
): {
  updatedAttackerOwner: PlayerState;
  updatedDefender: PlayerState;
  logMessages: string[];
  revealedHandCards?: CardData[];
  pendingDiscard?: DiscardRequest;
} {
  let updatedAttackerOwner = { ...attackerOwner };
  let updatedDefender = { ...defender };
  const logMessages: string[] = [];
  let revealedHandCards: CardData[] | undefined = undefined;
  let pendingDiscard: DiscardRequest | undefined;

  // Strict Precondition: Must deal unblocked/unprevented damage (> 0) to Castle Deck first!
  if (damageDealtToCastle <= 0) {
    return { updatedAttackerOwner, updatedDefender, logMessages };
  }

  // Collect ability texts from attacker ally card (if not negated) and attached weapons
  const abilitiesToCheck: { sourceName: string; text: string }[] = [];
  if (attacker.card.ability && !attacker.abilityNegatedThisTurn) {
    abilitiesToCheck.push({ sourceName: attacker.card.name, text: attacker.card.ability });
  }
  if (attacker.attachedWeapons) {
    attacker.attachedWeapons.forEach((w) => {
      if (w.ability) {
        abilitiesToCheck.push({ sourceName: `${w.name} (equipada a ${attacker.card.name})`, text: w.ability });
      }
    });
  }

  for (const item of abilitiesToCheck) {
    const textLower = item.text.toLowerCase();
    const isDamageTrigger =
      textLower.includes('daño al mazo castillo') ||
      textLower.includes('dano al mazo castillo') ||
      textLower.includes('daño al castillo') ||
      textLower.includes('dano al castillo') ||
      (textLower.includes('si hace daño') && textLower.includes('castillo')) ||
      (textLower.includes('cuando inflija daño') && textLower.includes('castillo')) ||
      (textLower.includes('al causar daño') && textLower.includes('castillo'));

    if (!isDamageTrigger) continue;

    // 1. MILL CASTLE DECK: "botar una carta", "botar 1 carta", "bota 2 cartas", "el rival bota X cartas"
    if (textLower.includes('bota') || textLower.includes('bote') || textLower.includes('botar')) {
      let millCount = 1;
      const countMatch =
        textLower.match(/bota[r]?\s+(\d+|una|dos|tres|cuatro)\s+carta/i) ||
        textLower.match(/bota[r]?\s+(\d+|una|dos|tres|cuatro)/i);
      if (countMatch) {
        const raw = countMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') millCount = 2;
        else if (raw === 'tres' || raw === '3') millCount = 3;
        else if (raw === 'cuatro' || raw === '4') millCount = 4;
      }

      const actualMill = Math.min(millCount, updatedDefender.castillo.length);
      if (actualMill > 0) {
        const milled = updatedDefender.castillo.slice(0, actualMill);
        updatedDefender.castillo = updatedDefender.castillo.slice(actualMill);
        updatedDefender.cementerio = [...updatedDefender.cementerio, ...milled];
        logMessages.push(
          `🎯 "${item.sourceName}": Al infligir daño al Mazo Castillo, se ejecuta la acción condicional: ${
            isAttackerCpu ? 'Tú botas' : 'El rival bota'
          } ${actualMill} carta(s) de su Mazo Castillo (${milled.map((c) => c.name).join(', ')}).`
        );
      }
    }

    // 2. DISCARD FROM HAND: "descártale 1 al azar", "descarta 1 carta", "el oponente descarta"
    if (
      textLower.includes('descártale') ||
      textLower.includes('descartale') ||
      (textLower.includes('descarta') && !textLower.includes('descarta de tu'))
    ) {
      let discardCount = 1;
      const countMatch = textLower.match(/descarta[r]?(?:le)?\s+(\d+|una|dos|tres)/i);
      if (countMatch) {
        const raw = countMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') discardCount = 2;
        else if (raw === 'tres' || raw === '3') discardCount = 3;
      }

      const actualDiscard = Math.min(discardCount, updatedDefender.mano.length);
      if (actualDiscard > 0) {
        const isRandom = textLower.includes('al azar');
        if (isAttackerCpu && !isRandom) {
          pendingDiscard = {
            targetZone: 'mano',
            targetOwner: 'player',
            count: actualDiscard,
            reason: `${item.sourceName}: Al infligir daño al Mazo Castillo, debes seleccionar ${actualDiscard} carta(s) para descartar.`,
            cardName: attacker.card.name,
          };
          logMessages.push(
            `🎯 "${item.sourceName}": Al infligir daño al Mazo Castillo, debes seleccionar ${actualDiscard} carta(s) de tu mano para descartar.`
          );
        } else {
          const discarded = updatedDefender.mano.slice(0, actualDiscard);
          updatedDefender.mano = updatedDefender.mano.slice(actualDiscard);
          updatedDefender.cementerio = [...updatedDefender.cementerio, ...discarded];
          logMessages.push(
            `🎯 "${item.sourceName}": Al infligir daño al Mazo Castillo, se ejecuta el descarte${isRandom ? ' al azar' : ''}: ${
              isAttackerCpu ? 'Tú descartas' : 'El rival descarta'
            } ${actualDiscard} carta(s) (${discarded.map((c) => c.name).join(', ')}).`
          );
        }
      }
    }

    // 3. REVEAL OPPONENT HAND: "puedes ver su mano", "ver la mano" (Dragón Espía)
    if (textLower.includes('ver su mano') || textLower.includes('ver la mano') || textLower.includes('mira la mano')) {
      revealedHandCards = [...updatedDefender.mano];
      const handNames = updatedDefender.mano.map((c) => c.name).join(', ') || 'mano vacía';
      logMessages.push(
        `👁️ "${item.sourceName}": Al infligir daño al Mazo Castillo, revela la mano rival: [${handNames}].`
      );
    }

    // 4. DRAW CARDS: "roba 1 carta", "robas 1 carta"
    if (textLower.includes('roba') || textLower.includes('robar')) {
      let drawCount = 1;
      const countMatch = textLower.match(/roba[rs]?\s+(\d+|una|dos|tres)\s+carta/i);
      if (countMatch) {
        const raw = countMatch[1].toLowerCase();
        if (raw === 'dos' || raw === '2') drawCount = 2;
        else if (raw === 'tres' || raw === '3') drawCount = 3;
      }
      const actualDraw = Math.min(drawCount, updatedAttackerOwner.castillo.length);
      if (actualDraw > 0) {
        const drawn = updatedAttackerOwner.castillo.slice(0, actualDraw);
        updatedAttackerOwner.castillo = updatedAttackerOwner.castillo.slice(actualDraw);
        updatedAttackerOwner.mano = [...updatedAttackerOwner.mano, ...drawn];
        logMessages.push(
          `🃏 "${item.sourceName}": Al infligir daño al Mazo Castillo, ${
            isAttackerCpu ? 'el Rival roba' : 'robas'
          } ${actualDraw} carta(s) (${drawn.map((c) => c.name).join(', ')}).`
        );
      }
    }
  }

  return {
    updatedAttackerOwner: recalculateContinuousAuras(updatedAttackerOwner),
    updatedDefender: recalculateContinuousAuras(updatedDefender),
    logMessages,
    revealedHandCards,
    pendingDiscard,
  };
}

/**
 * Triggers abilities when allies leave play (e.g. Ellyllon, Monta Dragones, Boggart, Sir Baldwin).
 */
export function checkLeavingPlayAllies(
  leavingAllies: (AllyInPlay | CardData)[],
  alliesOwner: 'player' | 'cpu',
  player: PlayerState,
  cpu: PlayerState,
  options?: {
    cause?: 'destroy' | 'banish' | 'bounce';
    suppressBaldwin?: boolean;
    treatCpuAsHuman?: boolean;
  }
): {
  updatedPlayer: PlayerState;
  updatedCpu: PlayerState;
  logMessages: string[];
  pendingDiscard?: DiscardRequest;
  pendingChoice?: ChoiceRequest;
  pendingTopCastilloReorder?: TopCastilloReorderRequest;
} {
  let updatedPlayer = { ...player };
  let updatedCpu = { ...cpu };
  const logMessages: string[] = [];
  let pendingDiscard: DiscardRequest | undefined;
  let pendingChoice: ChoiceRequest | undefined;
  let pendingTopCastilloReorder: TopCastilloReorderRequest | undefined;
  const cause = options?.cause || 'destroy';

  leavingAllies.forEach((item) => {
    if ('abilityNegatedThisTurn' in item && item.abilityNegatedThisTurn) return;
    const card = 'card' in item ? item.card : item;
    const nameUpper = card.name.toUpperCase();
    if (nameUpper.includes('ELLYLLON')) {
      const targetOpponent = alliesOwner === 'player' ? updatedCpu : updatedPlayer;
      const mill = Math.min(2, targetOpponent.castillo.length);
      if (mill > 0) {
        const milled = targetOpponent.castillo.slice(0, mill);
        const oppAfterMill: PlayerState = {
          ...targetOpponent,
          castillo: targetOpponent.castillo.slice(mill),
          cementerio: [...targetOpponent.cementerio, ...milled],
        };
        if (alliesOwner === 'player') {
          updatedCpu = oppAfterMill;
        } else {
          updatedPlayer = oppAfterMill;
        }
        logMessages.push(
          `🧚 Ellyllon sale del juego: ${
            alliesOwner === 'player' ? 'El rival' : 'Tu oponente'
          } bota ${mill} carta(s) de su Mazo Castillo.`
        );
      }
    }

    // Sir Baldwin (#83): "Si es destruido, puedes ver las 3 cartas superiores de tu mazo castillo y devolverlas en el orden que quieras."
    if (cause === 'destroy' && !options?.suppressBaldwin && isSirBaldwinCard(card)) {
      if (alliesOwner === 'cpu' && !options?.treatCpuAsHuman) {
        const cpuTop = autoReorderTop3ForCpu(updatedCpu);
        updatedCpu = cpuTop.updatedState;
        if (cpuTop.logMessage) {
          logMessages.push(cpuTop.logMessage);
        }
      } else {
        const ownerStateForBaldwin = alliesOwner === 'cpu' ? updatedCpu : updatedPlayer;
        const topCards = ownerStateForBaldwin.castillo.slice(0, 3);
        if (topCards.length > 0 && !pendingTopCastilloReorder) {
          pendingTopCastilloReorder = {
            owner: alliesOwner,
            cards: topCards,
            allyName: card.name,
            mode: 'baldwin',
          };
          logMessages.push(
            `📜 Sir Baldwin es destruido: Puedes ver las ${topCards.length} carta(s) superiores de tu Mazo Castillo y ordenarlas como desees.`
          );
        }
      }
    }

    // Monta Dragones: "Si es destruido, tu oponente debe botar tantas cartas como fuerza tenga Monta Dragones."
    if (cause === 'destroy' && nameUpper.includes('MONTA DRAGONES')) {
      const targetOpponent = alliesOwner === 'player' ? updatedCpu : updatedPlayer;
      const strength = 'currentStrength' in item ? item.currentStrength : card.strength || 3;
      const mill = Math.min(strength, targetOpponent.castillo.length);
      if (mill > 0) {
        const milled = targetOpponent.castillo.slice(0, mill);
        const oppAfterMill: PlayerState = {
          ...targetOpponent,
          castillo: targetOpponent.castillo.slice(mill),
          cementerio: [...targetOpponent.cementerio, ...milled],
        };
        if (alliesOwner === 'player') {
          updatedCpu = oppAfterMill;
        } else {
          updatedPlayer = oppAfterMill;
        }
        logMessages.push(
          `🐉 Monta Dragones es destruido: ${alliesOwner === 'player' ? 'El Rival' : 'Tú'} bota ${mill} cartas de su Mazo Castillo (${milled.map((c) => c.name).join(', ')}).`
        );
      }
    }

    // Boggart: "Si Boggart es destruido, tu oponente elige entre botar 2 cartas de su mazo castillo o descartar 1 de su mano."
    if (cause === 'destroy' && nameUpper.includes('BOGGART')) {
      const targetOpponent = alliesOwner === 'player' ? updatedCpu : updatedPlayer;
      if (alliesOwner === 'player') {
        // CPU is opponent: CPU chooses
        if (targetOpponent.mano.length > 0 && Math.random() > 0.5) {
          const disc = targetOpponent.mano[0];
          updatedCpu = {
            ...targetOpponent,
            mano: targetOpponent.mano.slice(1),
            cementerio: [...targetOpponent.cementerio, disc],
          };
          logMessages.push(`👹 Boggart es destruido: El Rival eligió descartar 1 carta de su mano ("${disc.name}").`);
        } else {
          const mill = Math.min(2, targetOpponent.castillo.length);
          const milled = targetOpponent.castillo.slice(0, mill);
          updatedCpu = {
            ...targetOpponent,
            castillo: targetOpponent.castillo.slice(mill),
            cementerio: [...targetOpponent.cementerio, ...milled],
          };
          logMessages.push(`👹 Boggart es destruido: El Rival eligió botar 2 cartas de su Mazo Castillo.`);
        }
      } else {
        // Player is opponent: Player chooses between milling 2 or discarding 1 (if hand has cards)
        if (targetOpponent.mano.length > 0) {
          pendingChoice = {
            title: 'BOGGART RIVAL DESTRUIDO',
            cardName: 'BOGGART',
            description: 'Boggart rival ha sido destruido. Como oponente, debes elegir una opción:',
            options: [
              {
                id: 'boggart_mill_2',
                label: 'Botar 2 cartas del Mazo Castillo',
                description: 'Botas 2 cartas superiores de tu Mazo Castillo al Cementerio.',
                icon: '🏰',
              },
              {
                id: 'boggart_discard_1',
                label: 'Descartar 1 carta de tu mano',
                description: 'Selecciona 1 carta de tu mano para enviarla al Cementerio.',
                icon: '🗑️',
              },
            ],
            invokingCard: card,
          };
          logMessages.push('👹 Boggart rival es destruido: Debes elegir entre botar 2 cartas de tu Mazo Castillo o descartar 1 de tu mano.');
        } else {
          const mill = Math.min(2, targetOpponent.castillo.length);
          const milled = targetOpponent.castillo.slice(0, mill);
          updatedPlayer = {
            ...targetOpponent,
            castillo: targetOpponent.castillo.slice(mill),
            cementerio: [...targetOpponent.cementerio, ...milled],
          };
          logMessages.push(`👹 Boggart rival es destruido: Sin cartas en mano, botas ${mill} cartas de tu Mazo Castillo.`);
        }
      }
    }
  });

  return {
    updatedPlayer,
    updatedCpu,
    logMessages,
    pendingDiscard,
    pendingChoice,
    pendingTopCastilloReorder,
  };
}

/**
 * Hijas del Caldero (#182):
 * "Si tienes 3 Hijas del Caldero en juego: en respuesta a finalizar tu turno,
 *  puedes desterrarlas para ganar un turno extra."
 */
export function isHijasDelCalderoCard(card: CardData): boolean {
  const nameUpper = (card.name || '').toUpperCase();
  return card.number === 182 || nameUpper.includes('HIJAS DEL CALDERO');
}

export function getHijasDelCalderoInPlay(state: PlayerState): AllyInPlay[] {
  return [...state.lineaDefensa, ...(state.lineaAtaque || [])].filter((ally) =>
    isHijasDelCalderoCard(ally.card)
  );
}

export function canTriggerHijasDelCalderoExtraTurn(state: PlayerState): boolean {
  const inPlay = getHijasDelCalderoInPlay(state);
  if (inPlay.length < 3) return false;
  return inPlay.some((ally) => !ally.abilityNegatedThisTurn);
}

export function banishThreeHijasDelCaldero(state: PlayerState): {
  updatedState: PlayerState;
  banishedCards: CardData[];
  logMessage: string;
} {
  const inPlay = getHijasDelCalderoInPlay(state);
  if (inPlay.length < 3) {
    return {
      updatedState: state,
      banishedCards: [],
      logMessage: '',
    };
  }

  // Prefer non-negated copies first when selecting exactly 3 copies to banish
  const sorted = [...inPlay].sort(
    (a, b) => Number(Boolean(a.abilityNegatedThisTurn)) - Number(Boolean(b.abilityNegatedThisTurn))
  );
  const selected = sorted.slice(0, 3);
  const selectedIds = new Set(selected.map((a) => a.instanceId));

  const banishedCards: CardData[] = [];
  const detachedWeapons: CardData[] = [];

  const filterLine = (allies: AllyInPlay[]): AllyInPlay[] =>
    allies.filter((ally) => {
      if (selectedIds.has(ally.instanceId)) {
        banishedCards.push(ally.card);
        if (ally.attachedWeapons && ally.attachedWeapons.length > 0) {
          detachedWeapons.push(...ally.attachedWeapons);
        }
        return false;
      }
      return true;
    });

  const nextState: PlayerState = {
    ...state,
    lineaDefensa: filterLine(state.lineaDefensa),
    lineaAtaque: filterLine(state.lineaAtaque || []),
    destierro: [...state.destierro, ...banishedCards],
    cementerio:
      detachedWeapons.length > 0 ? [...state.cementerio, ...detachedWeapons] : state.cementerio,
  };

  const recalculated = recalculateContinuousAuras(nextState);
  return {
    updatedState: recalculated,
    banishedCards,
    logMessage: `🏺 Hijas del Caldero: Se destierran las 3 Hijas del Caldero en juego para ganar un turno extra inmediatamente.${
      detachedWeapons.length > 0
        ? ` (${detachedWeapons.length} arma(s) equipadas van al Cementerio).`
        : ''
    }`,
  };
}

export function buildHijasDelCalderoTurnEndChoice(state: PlayerState): ChoiceRequest {
  const inPlay = getHijasDelCalderoInPlay(state);
  const representativeCard =
    inPlay.find((a) => !a.abilityNegatedThisTurn)?.card || inPlay[0].card;

  return {
    title: 'HIJAS DEL CALDERO — FIN DEL TURNO',
    cardName: representativeCard.name,
    description:
      'Tienes 3 Hijas del Caldero en juego. Al finalizar tu turno puedes desterrar las 3 Hijas del Caldero para obtener un nuevo turno inmediatamente.',
    options: [
      {
        id: 'hijas_caldero_extra_turn',
        label: 'Desterrar 3 Hijas del Caldero (Turno Extra)',
        description:
          'Envía las 3 Hijas del Caldero al Destierro y comienza un nuevo turno de inmediato.',
        icon: '🏺',
      },
      {
        id: 'hijas_caldero_skip',
        label: 'Conservar y Pasar Turno',
        description:
          'Mantén las 3 Hijas del Caldero en juego y finaliza tu turno normalmente.',
        icon: '⏭️',
      },
    ],
    invokingCard: representativeCard,
  };
}



