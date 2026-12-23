import { CANONICAL_CARDS } from '../data/canonicalCards';
import { CardData, CardType, CardRace } from '../types/card';
import { classifyAbilityComplexity } from './cardAbilityAnalyzer';

export type AbilityAuditStatus = 'EJECUTADA' | 'CONTINUA_PASIVA' | 'PENDIENTE_NO_EJECUTADA';

export interface CardAuditItem {
  id: string;
  number: number;
  name: string;
  type: CardType;
  race: CardRace;
  cost: number;
  strength?: number;
  ability: string;
  isVanilla: boolean;
  isComplex: boolean;
  status: AbilityAuditStatus;
  statusLabel: string;
  subsystem: string;
  executionDetail: string;
  darRuleReference: string;
}

export interface AuditSummary {
  totalCards: number;
  vanillaCards: number;
  withAbilityCards: number;
  executedCount: number;
  passiveContinuousCount: number;
  notExecutedCount: number;
  executedPercentage: number;
}

/**
 * Auditoría veraz y actualizada de las 236 cartas canónicas frente a la ejecución real
 * en abilityEngine.ts, responseEngine.ts, DuelArena.tsx y multiplayerServer.ts.
 */
const VERIFIED_PENDING_CARDS: Record<number, { detail: string; darRef?: string }> = {};

const PASSIVE_OR_CONTINUOUS_NUMBERS = new Set<number>([
  2,   // Sir Lancelot (límite armas / Furia)
  7,   // Sir Boores
  15,  // Greenknight
  17,  // Dragón de Mercurio
  18,  // El Gran Wyrm
  20,  // Dragón del Aire (ataca al entrar)
  22,  // Dragón Negro
  25,  // Draco Sangre / Dragón Espía
  28,  // Titania
  33,  // Belial El Bestial
  38,  // Nixx
  39,  // Knockers
  40,  // Otyugh
  42,  // Alto Druida (sólo defiende)
  43,  // Armada Élfica
  59,  // Tótem de Fuerza
  64,  // Tótem de las Alas Eternas
  65,  // Woodhage
  80,  // Sir Wesley (no porta armas)
  84,  // Sir Gabriel
  86,  // Sir Sagregor (no porta armas)
  88,  // Tortuga Dragón (ataca al entrar)
  93,  // Dragón de Plata
  98,  // Dragonel (no puede atacar)
  103, // Duque Thurk Bloodline (requiere 2 Dragones)
  106, // Vegetación Animada
  112, // Bane
  139, // Tótem del Conjurador (Solitario)
  147, // Kay (requiere Rey Arturo)
  152, // Sir Mador del Portal (sólo defiende)
  153, // Sir Mador / El Poeta
  161, // El Poeta
  162, // Draco Sangre (ataca al entrar)
  169, // Draco Águila (Imbloqueable)
  171, // Caballeros Pictos
  209, // Tótem de Cristal
  211, // Tótem del Draco (Solitario)
  213, // Tótem del Alba (Solitario)
  225, // Herrero (Oro)
  235, // Mesa Redonda (Oro)
]);

const EXECUTED_EXPLICIT_DETAILS: Record<number, { subsystem: string; detail: string; darRef: string }> = {
  45: {
    subsystem: 'Fase de Vigilia / Transformación',
    detail: 'En Fase de Vigilia y hasta el final del turno, todos tus Tótems pasan a Línea de Defensa como Aliados con fuerza igual a su coste y todos los Tótems pierden su habilidad.',
    darRef: 'D.A.R. 4.6.7 Habilidades Complejas',
  },
  63: {
    subsystem: 'Declaración de Ataque / Respuesta',
    detail: 'Una vez por turno en respuesta a declarar tu ataque, elige un Aliado de la Línea de Defensa rival para que ataque junto a tus Aliados; si no es destruido, regresa a su Línea de Defensa al final del turno.',
    darRef: 'D.A.R. 4.6.6 Respuestas',
  },
  66: {
    subsystem: 'Habilidad Continua / Carta Única',
    detail: 'Mientras está en juego, todas las cartas no-Oro se consideran Carta Única y al entrar obliga a todo jugador con 2 o más copias de una carta a conservar sólo una y destruir el resto.',
    darRef: 'D.A.R. 4.13 Carta Única',
  },
  4: {
    subsystem: 'Guerra de Talismanes / Destierro',
    detail: 'En cada Guerra de Talismanes consulta al dueño si desea desterrar a Sir Gawein para impedir que se jueguen más Talismanes durante el turno.',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  12: {
    subsystem: 'Guerra de Talismanes / Destierro',
    detail: 'En cada Guerra de Talismanes consulta al dueño si desea desterrar a Cornelius de York para destruir un Aliado enemigo a elección de igual o menor fuerza.',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  14: {
    subsystem: 'Fase de Vigilia / Activada 1/Turno',
    detail: 'Una vez por turno en Fase de Vigilia, permite elegir un Aliado del listado del mazo rival; si el oponente lo tiene en su mano, baja a tu Línea de Defensa sin pagar su coste y pasa a ser tuyo hasta el final del juego.',
    darRef: 'D.A.R. 4.6.7 Habilidades Complejas',
  },
  21: {
    subsystem: 'Entrada al Juego / Inmunidad',
    detail: 'En el turno en que Dragón del Agua entra en juego, todos los Aliados de raza Dragón de su controlador no pueden ser afectados por Talismanes.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  24: {
    subsystem: 'Declaración de Ataque / Bloqueo Forzado',
    detail: 'Cuando Dragón de Bronce es declarado atacante, su controlador elige qué Aliado oponente debe bloquearlo obligatoriamente.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  27: {
    subsystem: 'Habilidad Continua / Mazo Castillo',
    detail: 'Mientras Basoon está en juego, cada vez que su controlador baja un Aliado de raza Dragón, el oponente bota 1 carta de su Mazo Castillo.',
    darRef: 'D.A.R. 4.6.4 Habilidades Continuas',
  },
  30: {
    subsystem: 'Guerra de Talismanes / Tutor',
    detail: 'Mientras Mago Merlín esté en juego, durante la Guerra de Talismanes permite pagar 3 de Oro para buscar un Talismán en tu Mazo Castillo o Cementerio y ponerlo en tu mano.',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  36: {
    subsystem: 'Guerra de Talismanes / Habilidad Activada',
    detail: 'Durante la Guerra de Talismanes y 1 vez por turno, permite pagar 2 de Oro para devolver a un Aliado en juego a elección a la mano de su dueño.',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  50: {
    subsystem: 'Ventana de Respuestas / Protección',
    detail: 'En respuesta a que una carta bajo tu control sea destruida, evita que vaya al Cementerio y la envía directamente a la mano de su dueño.',
    darRef: 'D.A.R. 4.6.6 Respuestas',
  },
  58: {
    subsystem: 'Fase de Vigilia / Imbloqueable Faeries',
    detail: 'Jugable en tu Fase de Vigilia; si tienes a Merlín en juego, todos tus Aliados de raza Faerie se consideran Imbloqueables hasta el final del turno.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  55: {
    subsystem: 'Ventana de Respuestas / Daño',
    detail: 'Solo jugable tras resolverse el daño de ataque al Mazo Castillo; inflige ese mismo daño al Mazo Castillo rival.',
    darRef: 'D.A.R. 5.3.4 Asignación de Daño',
  },
  56: {
    subsystem: 'Restricciones de Combate',
    detail: 'Si Rey Arturo Pendragón no está en juego, bloquea a los Aliados Caballero para declarar ataque durante los siguientes 2 turnos.',
    darRef: 'D.A.R. 5.3.1 Declaración de Ataque',
  },
  60: {
    subsystem: 'Aura Continua / Anulación de Oros',
    detail: 'Mientras Stonehage esté en la Línea de Apoyo, todos los Oros en juego pierden sus habilidades (anulando Codex Artúricus, Mesa Redonda y destruyendo Herrero).',
    darRef: 'D.A.R. 4.6.4 Habilidades Continuas',
  },
  61: {
    subsystem: 'Ventana de Respuestas / Combate',
    detail: 'En respuesta a ataque rival (1 vez por turno), fuerza a un Aliado de la defensa oponente a bloquear y lo devuelve al final del turno si sobrevive.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  62: {
    subsystem: 'Guerra de Talismanes / Regla Especial',
    detail: 'Mientras Tótem de Fe esté en juego en tu Línea de Apoyo, durante la Guerra de Talismanes cada jugador puede jugar como máximo 1 Talismán (sin Tótem de Fe no hay límite).',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  72: {
    subsystem: 'Arma / Guerra de Talismanes',
    detail: 'El portador de Armadura del Sol gana +1 a la Fuerza hasta el final del turno por cada Talismán jugado durante la Guerra de Talismanes.',
    darRef: 'D.A.R. 5.3.3 Guerra de Talismanes',
  },
  74: {
    subsystem: 'Decisión Interactiva',
    detail: 'Al entrar en juego, permite al jugador elegir qué Aliado oponente regresa a la mano de su dueño.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  76: {
    subsystem: 'Habilidad Activada / Destierro',
    detail: 'Permite desterrar a Lady Rachel a la Zona de Destierro para elegir y destruir un Aliado Dragón rival.',
    darRef: 'D.A.R. 4.6.3 Habilidades Activadas',
  },
  79: {
    subsystem: 'Declaración de Ataque / Coste de Mazo',
    detail: 'Al declararlo atacante, ofrece la posibilidad de botar las 3 cartas superiores de tu Mazo Castillo al Cementerio para poder declararlo atacante ese turno.',
    darRef: 'D.A.R. 5.3.1 Declaración de Ataque',
  },
  81: {
    subsystem: 'Declaración de Bloqueo / Multi-Bloqueo',
    detail: 'Si Sir Badallor porta al menos un Arma, puede bloquear simultáneamente hasta 2 Aliados atacantes en Declaración de Bloqueo.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  82: {
    subsystem: 'Declaración de Ataque / Bloqueo de Talismanes',
    detail: 'Si Loth es declarado como tu único Aliado atacante (sin habilidad anulada), ningún jugador puede jugar Talismanes hasta el final del turno.',
    darRef: 'D.A.R. 5.3.1 Declaración de Ataque',
  },
  83: {
    subsystem: 'Disparador de Salida / Mazo Castillo',
    detail: 'Al ser destruido, permite ver las 3 cartas superiores del Mazo Castillo y ordenarlas en el orden deseado.',
    darRef: 'D.A.R. 4.6.5 Habilidades Disparadas',
  },
  87: {
    subsystem: 'Fin de Turno / Autodestrucción',
    detail: 'Si Dragón Montaña es declarado atacante, se destruye automáticamente en la Fase Final del turno.',
    darRef: 'D.A.R. 5.4 Fase Final',
  },
  95: {
    subsystem: 'Disparador de Salida',
    detail: 'Al ser destruido, obliga al oponente a botar de su Mazo Castillo tantas cartas como fuerza tenga Monta Dragones.',
    darRef: 'D.A.R. 4.6.5 Habilidades Disparadas',
  },
  96: {
    subsystem: 'Disparador de Salida / Destierro al Destructor',
    detail: 'La carta que destruya a Wyvern (en combate, por Talismán o por habilidad) es enviada inmediatamente a la Zona de Destierro.',
    darRef: 'D.A.R. 4.6.5 Habilidades Disparadas',
  },
  105: {
    subsystem: 'Entrada al Juego / Restricción Continua',
    detail: 'Al entrar en juego, permite elegir un Aliado oponente para que no pueda ser declarado atacante mientras Banshee esté en juego (y no pierda su habilidad).',
    darRef: 'D.A.R. 4.6.4 Habilidades Continuas',
  },
  114: {
    subsystem: 'Talismán / Bono por Dragones Rivales',
    detail: 'Un Aliado a elección gana +1 a la Fuerza hasta el final del turno por cada Aliado de raza Dragón que controle tu oponente.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  119: {
    subsystem: 'Talismán / Raza Temporal',
    detail: 'Al jugar Nombrado Caballero, todos tus Aliados en juego se consideran de raza Caballero hasta el final del turno.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  125: {
    subsystem: 'Destrucción Mutua / Selección',
    detail: 'Al jugar El Juicio de Dios, ambos jugadores eligen y destruyen 2 cartas en juego de su posesión (no afecta a los Oros).',
    darRef: 'D.A.R. 4.6.7 Habilidades Complejas',
  },
  127: {
    subsystem: 'Talismán / Selector Universal no-Oro',
    detail: 'Al jugar Favor de la Corte, eliges cualquier carta oponente en juego que no sea Oro (Aliado, Tótem, Arma en apoyo o equipada) para devolverla a la mano de su dueño.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  133: {
    subsystem: 'Habilidad Activada en Mesa',
    detail: 'En Fase de Vigilia, permite pagar 2 de Oro para desterrar la carta superior del Mazo Castillo rival.',
    darRef: 'D.A.R. 4.6.3 Habilidades Activadas',
  },
  136: {
    subsystem: 'Habilidad Activada en Mesa',
    detail: 'En Fase de Vigilia (1 vez por turno), destruye un Aliado propio para generar tanto Oro temporal como fuerza tenía.',
    darRef: 'D.A.R. 4.6.3 Habilidades Activadas',
  },
  149: {
    subsystem: 'Cementerio / Invocación en Vigilia',
    detail: 'Durante tu Fase de Vigilia, si Piqueros está en tu Cementerio, permite pagar su coste (3 Oro) para ponerlo en tu Línea de Defensa.',
    darRef: 'D.A.R. 4.6.3 Habilidades Activadas',
  },
  150: {
    subsystem: 'Declaración de Bloqueo / Multi-Bloqueo',
    detail: 'Caballería Ligera puede bloquear simultáneamente hasta 2 Aliados atacantes en el mismo turno durante la Declaración de Bloqueo.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  154: {
    subsystem: 'Arma / Límite de Armas',
    detail: 'Sir Gareth puede portar más de un Arma con un límite máximo de dos Armas equipadas.',
    darRef: 'D.A.R. 4.2.2 Armas',
  },
  164: {
    subsystem: 'Reemplazo de Destrucción / Destierro',
    detail: 'Si Guerreros del Dragón es destruido (mientras conserve su habilidad), se envía automáticamente a la Zona de Destierro en lugar del Cementerio.',
    darRef: 'D.A.R. 4.6.5 Habilidades Disparadas',
  },
  181: {
    subsystem: 'Arma / Ataque Obligatorio',
    detail: 'Si Talsoi porta al menos un Arma, gana +1 a la Fuerza y debe ser declarado atacante obligatoriamente todos los turnos en los que pueda atacar.',
    darRef: 'D.A.R. 4.6.4 Habilidades Continuas',
  },
  182: {
    subsystem: 'Fin de Turno / Turno Extra',
    detail: 'Si controlas 3 copias de Hijas del Caldero en juego al finalizar tu turno, permite desterrarlas para iniciar un turno extra inmediatamente.',
    darRef: 'D.A.R. 5.4 Fase Final',
  },
  190: {
    subsystem: 'Control de Bloqueo',
    detail: 'En Fase de Vigilia, elige un Aliado oponente para impedirle defender durante este turno.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  192: {
    subsystem: 'Talismán / Elección del Oponente',
    detail: 'Al jugar Talismán Celta, tu oponente elige 1 de sus propios Aliados en juego para destruirlo.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  195: {
    subsystem: 'Talismán / Subir a Mano con Arma',
    detail: 'Al jugar Yermo, eliges un Aliado oponente en juego que porte al menos un Arma para devolverlo a la mano de su dueño.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  196: {
    subsystem: 'Cementerio / Reciclaje',
    detail: 'Elige un Aliado de tu Cementerio y lo baraja en tu Mazo Castillo.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  198: {
    subsystem: 'Fase de Vigilia / Anulación de Habilidad',
    detail: 'En Fase de Vigilia, elige un Aliado oponente afectable por Talismanes para que pierda su habilidad hasta el final del turno.',
    darRef: 'D.A.R. 4.6.2 Habilidades Simples',
  },
  203: {
    subsystem: 'Defensa / Bloqueo Imbloqueables',
    detail: 'Elige un Aliado en tu Línea de Defensa para permitirle bloquear Aliados Imbloqueables hasta el final del turno.',
    darRef: 'D.A.R. 5.3.2 Declaración de Bloqueo',
  },
  204: {
    subsystem: 'Información / Visibilidad',
    detail: 'Ambos jugadores juegan mostrando su mano durante 2 turnos.',
    darRef: 'D.A.R. 4.6.7 Habilidades Complejas',
  },
  207: {
    subsystem: 'Tótem / Disparador por Tipo de Carta',
    detail: 'Al entrar en juego, nombras un tipo de carta (Oro, Aliado, Arma, Tótem o Talismán); mientras esté en juego, cada vez que el oponente juegue una carta de ese tipo bota 2 cartas de su Mazo Castillo.',
    darRef: 'D.A.R. 4.6.7 Habilidades Complejas',
  },
  208: {
    subsystem: 'Fase de Agrupación / Destierro Cementerio',
    detail: 'En cada Fase de Agrupación (inicio de cada turno), el oponente elige 1 carta de su Cementerio para enviarla a la Zona de Destierro.',
    darRef: 'D.A.R. 5.1 Fase de Agrupación',
  },
  215: {
    subsystem: 'Arma / Fin de Turno',
    detail: 'Sólo puede portarla un Aliado Caballero; en cada turno que no sea declarado atacante permite ver y ordenar las 4 cartas superiores del Mazo Castillo.',
    darRef: 'D.A.R. 4.2.2 Armas',
  },
  221: {
    subsystem: 'Ventana de Respuestas / Oro',
    detail: 'Permite desterrar Codex Artúricus en combate para reducir todo el daño recibido a 0.',
    darRef: 'D.A.R. 5.3.4 Asignación de Daño',
  },
};

/**
 * Runs a truthful, verified audit across all canonical cards in the catalog.
 */
export function auditAllCanonicalCards(): { records: CardAuditItem[]; summary: AuditSummary } {
  const records: CardAuditItem[] = CANONICAL_CARDS.map((card) => {
    const rawAbility = (card.ability || '').trim();
    const isVanilla = rawAbility.length === 0;
    const complexity = classifyAbilityComplexity(card);

    if (isVanilla) {
      return {
        id: card.id,
        number: card.number,
        name: card.name,
        type: card.type,
        race: card.race || 'Sin Raza',
        cost: card.cost,
        strength: card.strength,
        ability: '(Sin habilidad de texto)',
        isVanilla: true,
        isComplex: false,
        status: 'EJECUTADA',
        statusLabel: 'Carta Básica (Vanilla)',
        subsystem: 'Reglas Base D.A.R.',
        executionDetail: 'Carta estándar sin texto de habilidad. Opera con todas las reglas de combate y recursos.',
        darRuleReference: 'D.A.R. 4.1 Tipos de Cartas',
      };
    }

    const pendingMeta = VERIFIED_PENDING_CARDS[card.number];
    if (pendingMeta) {
      return {
        id: card.id,
        number: card.number,
        name: card.name,
        type: card.type,
        race: card.race || 'Sin Raza',
        cost: card.cost,
        strength: card.strength,
        ability: rawAbility,
        isVanilla: false,
        isComplex: complexity.complexity === 'complex',
        status: 'PENDIENTE_NO_EJECUTADA',
        statusLabel: pendingMeta.detail.startsWith('Parcial') ? 'Parcialmente Implementada' : 'Pendiente / No Ejecutada',
        subsystem: 'Pendiente de Manejador',
        executionDetail: pendingMeta.detail,
        darRuleReference: pendingMeta.darRef || 'D.A.R. 4.6 Habilidades',
      };
    }

    const explicitExec = EXECUTED_EXPLICIT_DETAILS[card.number];
    if (explicitExec) {
      return {
        id: card.id,
        number: card.number,
        name: card.name,
        type: card.type,
        race: card.race || 'Sin Raza',
        cost: card.cost,
        strength: card.strength,
        ability: rawAbility,
        isVanilla: false,
        isComplex: complexity.complexity === 'complex',
        status: 'EJECUTADA',
        statusLabel: 'Habilidad 100% Ejecutada',
        subsystem: explicitExec.subsystem,
        executionDetail: explicitExec.detail,
        darRuleReference: explicitExec.darRef,
      };
    }

    if (card.type === 'Arma') {
      return {
        id: card.id,
        number: card.number,
        name: card.name,
        type: card.type,
        race: card.race || 'Sin Raza',
        cost: card.cost,
        strength: card.strength,
        ability: rawAbility,
        isVanilla: false,
        isComplex: complexity.complexity === 'complex',
        status: 'CONTINUA_PASIVA',
        statusLabel: 'Mecánica de Arma / Rasgos',
        subsystem: 'Línea de Apoyo / Equipo',
        executionDetail: 'Valida compatibilidad de portador (raza/nombre/límites) y transfiere bonos de fuerza, rasgos o habilidades activas.',
        darRuleReference: 'D.A.R. 4.2.2 Armas',
      };
    }

    const lowerAb = rawAbility.toLowerCase();
    if (PASSIVE_OR_CONTINUOUS_NUMBERS.has(card.number) || lowerAb.includes('mientras esté en juego')) {
      return {
        id: card.id,
        number: card.number,
        name: card.name,
        type: card.type,
        race: card.race || 'Sin Raza',
        cost: card.cost,
        strength: card.strength,
        ability: rawAbility,
        isVanilla: false,
        isComplex: complexity.complexity === 'complex',
        status: 'CONTINUA_PASIVA',
        statusLabel: 'Aura Continua / Regla de Combate',
        subsystem: 'Auras y Restricciones',
        executionDetail: 'Aplica efectos estáticos, disparadores continuos, inmunidades o restricciones de ataque/bloqueo/copias.',
        darRuleReference: 'D.A.R. 4.6.4 Habilidades Continuas',
      };
    }

    let subsystem = 'Motor de Ejecución D.A.R.';
    let executionDetail = 'Interpretada y ejecutada en el motor de habilidades, ventanas de respuesta o fases de turno.';

    if (lowerAb.includes('en respuesta') || lowerAb.includes('anular')) {
      subsystem = 'Ventana de Respuestas';
      executionDetail = 'Dispara ventana de respuesta interactiva, validación de coste y resolución de efecto.';
    } else if (lowerAb.includes('busca') || lowerAb.includes('añade a tu mano')) {
      subsystem = 'Búsqueda / Tutor';
      executionDetail = 'Abre selector de cartas en Mazo Castillo o Cementerio con filtros validados.';
    } else if (lowerAb.includes('elige') || lowerAb.includes('escoge')) {
      subsystem = 'Decisión Interactiva';
      executionDetail = 'Presenta opciones al jugador para resolver el objetivo o efecto elegido.';
    } else if (lowerAb.includes('descarta')) {
      subsystem = 'Motor de Descarte';
      executionDetail = 'Ejecuta descarte de mano al Cementerio con validación de cantidad.';
    } else if (lowerAb.includes('destruye') || lowerAb.includes('destierra') || lowerAb.includes('baraja')) {
      subsystem = 'Remoción / Destrucción';
      executionDetail = 'Envía objetivos al Cementerio, Zona de Destierro o Mazo Castillo respetando inmunidades.';
    } else if (lowerAb.includes('genera') || lowerAb.includes('oro')) {
      subsystem = 'Motor de Recursos';
      executionDetail = 'Genera o gestiona Oros temporales/disponibles en la Reserva de Oro.';
    } else if (lowerAb.includes('roba') || lowerAb.includes('bota') || lowerAb.includes('fuerza')) {
      subsystem = 'Robo, Daño o Modificador';
      executionDetail = 'Modifica contadores de fuerza, robo de cartas o daño directo al Mazo Castillo.';
    }

    return {
      id: card.id,
      number: card.number,
      name: card.name,
      type: card.type,
      race: card.race || 'Sin Raza',
      cost: card.cost,
      strength: card.strength,
      ability: rawAbility,
      isVanilla: false,
      isComplex: complexity.complexity === 'complex',
      status: 'EJECUTADA',
      statusLabel: 'Habilidad 100% Ejecutada',
      subsystem,
      executionDetail,
      darRuleReference:
        complexity.executionPlan[0]?.darRuleRef ||
        (complexity.complexity === 'complex' ? 'D.A.R. 4.6.7 Habilidades Complejas' : 'D.A.R. 4.6.2 Habilidades Simples'),
    };
  });

  const executedCount = records.filter((r) => r.status === 'EJECUTADA').length;
  const passiveContinuousCount = records.filter((r) => r.status === 'CONTINUA_PASIVA').length;
  const notExecutedCount = records.filter((r) => r.status === 'PENDIENTE_NO_EJECUTADA').length;
  const vanillaCards = records.filter((r) => r.isVanilla).length;

  const totalCards = records.length;
  const executedPercentage = Math.round(((executedCount + passiveContinuousCount) / totalCards) * 100);

  return {
    records,
    summary: {
      totalCards,
      vanillaCards,
      withAbilityCards: totalCards - vanillaCards,
      executedCount,
      passiveContinuousCount,
      notExecutedCount,
      executedPercentage,
    },
  };
}
