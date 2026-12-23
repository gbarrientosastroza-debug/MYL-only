export type CosmeticKind = 'playmat' | 'cardBack' | 'initialGold';

export interface PlaymatItem {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  pricePoints: number;
  borderClass: string;
  headerClass: string;
  accentTextClass: string;
  swatchGradient: string;
}

export interface CardBackItem {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  pricePoints: number;
  borderClass: string;
  accentTextClass: string;
  swatchGradient: string;
}

export interface InitialGoldItem {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  pricePoints: number;
  imageUrl: string;
  borderClass: string;
  accentTextClass: string;
  swatchGradient: string;
}

export const PLAYMAT_CATALOG: PlaymatItem[] = [
  {
    id: 'classic',
    name: 'Tapete Clásico Espada Sagrada',
    subtitle: 'Incluido · Edición Base',
    description: 'Superficie oscura tradicional con marco dorado y cuadrícula táctica estándar.',
    pricePoints: 0,
    borderClass: 'border-amber-900/60 shadow-[0_0_30px_rgba(245,158,11,0.15)]',
    headerClass: 'bg-amber-950/40 border-amber-800/40 text-amber-200',
    accentTextClass: 'text-amber-300',
    swatchGradient: 'from-[#181105] via-[#0e0a02] to-black',
  },
  {
    id: 'myl-espada-sagrada',
    name: 'Tapete Oficial Mitos y Leyendas',
    subtitle: 'Tapete de Batalla · Zonas Oficiales',
    description: 'Tapete ilustrado oficial con Merlín, la guerrera y la distribución clásica de Mitos y Leyendas.',
    pricePoints: 150,
    borderClass: 'border-sky-400/70 shadow-[0_0_32px_rgba(56,189,248,0.24)]',
    headerClass: 'bg-slate-950/80 border-sky-500/50 text-sky-100',
    accentTextClass: 'text-sky-300',
    swatchGradient: 'from-[#10253a] via-[#091522] to-black',
  },
  {
    id: 'dragon-forge',
    name: 'Dominio del Dragón Escarlata',
    subtitle: 'Tapete de Batalla · Forja Volcánica',
    description: 'Obsidiana volcánica con grietas incandescentes y relieves de escamas de bronce antiguo.',
    pricePoints: 140,
    borderClass: 'border-amber-500/70 shadow-[0_0_32px_rgba(234,88,12,0.22)]',
    headerClass: 'bg-stone-950/75 border-amber-600/50 text-amber-200',
    accentTextClass: 'text-orange-300',
    swatchGradient: 'from-[#28120c] via-[#150b08] to-black',
  },
  {
    id: 'camelot-sanctuary',
    name: 'Santuario de Camelot',
    subtitle: 'Tapete de Batalla · Mesa Redonda',
    description: 'Piedra catedralicia azul real grabada con la Mesa Redonda y filigrana de latón dorado.',
    pricePoints: 140,
    borderClass: 'border-sky-400/65 shadow-[0_0_32px_rgba(56,189,248,0.2)]',
    headerClass: 'bg-slate-950/75 border-sky-500/45 text-sky-100',
    accentTextClass: 'text-sky-300',
    swatchGradient: 'from-[#0d1c36] via-[#071121] to-black',
  },
  {
    id: 'faerie-grove',
    name: 'Bosque de los Faeries',
    subtitle: 'Tapete de Batalla · Bruma Celta',
    description: 'Roca esmeralda nocturna cubierta de musgo ancestral y nudos celtas de plata.',
    pricePoints: 160,
    borderClass: 'border-emerald-400/65 shadow-[0_0_32px_rgba(16,185,129,0.2)]',
    headerClass: 'bg-emerald-950/70 border-emerald-500/45 text-emerald-100',
    accentTextClass: 'text-emerald-300',
    swatchGradient: 'from-[#09211b] via-[#051410] to-black',
  },
];

export const CARD_BACK_CATALOG: CardBackItem[] = [
  {
    id: 'classic',
    name: 'Reverso Oficial Clásico',
    subtitle: 'Incluido · Edición Base',
    description: 'El dorso tradicional de Espada Sagrada para proteger tu Mazo Castillo y mano oculta.',
    pricePoints: 0,
    borderClass: 'border-amber-700/70',
    accentTextClass: 'text-amber-300',
    swatchGradient: 'from-[#331a08] via-[#1f0f04] to-black',
  },
  {
    id: 'myl-original-back',
    name: 'Reverso Original Mitos y Leyendas',
    subtitle: 'Edición Original · Back Card',
    description: 'El emblemático fondo original de las cartas con las torres del castillo y el dragón verde clásico.',
    pricePoints: 100,
    borderClass: 'border-amber-500/80',
    accentTextClass: 'text-amber-300',
    swatchGradient: 'from-[#4a260a] via-[#261204] to-black',
  },
  {
    id: 'dragon-crimson',
    name: 'Mica Dragón Carmesí',
    subtitle: 'Mica Protectora · Forja Carmesí',
    description: 'Cuero carmesí profundo con emblema de dragón en bronce forjado y marco de hierro remachado.',
    pricePoints: 80,
    borderClass: 'border-red-500/75',
    accentTextClass: 'text-red-300',
    swatchGradient: 'from-[#420c0c] via-[#1f0606] to-black',
  },
  {
    id: 'camelot-royal',
    name: 'Mica Orden Real de Camelot',
    subtitle: 'Mica Protectora · Heráldica Real',
    description: 'Terciopelo azul zafiro con corona real, espadas cruzadas y filigrana catedralicia dorada.',
    pricePoints: 80,
    borderClass: 'border-sky-400/75',
    accentTextClass: 'text-sky-300',
    swatchGradient: 'from-[#0b1f44] via-[#061026] to-black',
  },
  {
    id: 'celtic-runes',
    name: 'Mica Runas Druídicas',
    subtitle: 'Mica Protectora · Círculo Celta',
    description: 'Mármol pizarra con nudos celtas plateados, luna rúnica crepuscular y gemas esmeralda.',
    pricePoints: 90,
    borderClass: 'border-emerald-400/75',
    accentTextClass: 'text-emerald-300',
    swatchGradient: 'from-[#0b2722] via-[#051412] to-black',
  },
  {
    id: 'art-rey-arturo',
    name: 'Mica Ilustrada: Rey Arturo',
    subtitle: 'Edición Ilustrada · Caballeros',
    description: 'Arte épico de Rey Arturo alzando a Excalibur bajo la tormenta sobre las murallas de Camelot.',
    pricePoints: 110,
    borderClass: 'border-amber-400/80',
    accentTextClass: 'text-amber-300',
    swatchGradient: 'from-[#1f2937] via-[#0f172a] to-black',
  },
  {
    id: 'art-dragon-dorado',
    name: 'Mica Ilustrada: Dragón Dorado',
    subtitle: 'Edición Ilustrada · Dragones',
    description: 'Majestuoso dragón dorado desplegando sus alas sobre antiguas ruinas catedralicias entre relámpagos.',
    pricePoints: 110,
    borderClass: 'border-yellow-400/80',
    accentTextClass: 'text-yellow-300',
    swatchGradient: 'from-[#422006] via-[#1c0f02] to-black',
  },
  {
    id: 'art-dragon-abismo',
    name: 'Mica Ilustrada: Dragón Volcánico',
    subtitle: 'Edición Ilustrada · Dragones',
    description: 'Feroz dragón de obsidiana y magma rugiendo con aliento ígneo en las profundidades de la forja.',
    pricePoints: 100,
    borderClass: 'border-orange-500/80',
    accentTextClass: 'text-orange-300',
    swatchGradient: 'from-[#450a0a] via-[#1a0505] to-black',
  },
  {
    id: 'art-mago-merlin',
    name: 'Mica Ilustrada: Mago Merlín',
    subtitle: 'Edición Ilustrada · Hechicería',
    description: 'Merlín invocando runas arcanas con su báculo estelar entre monolitos celtas bajo la luna.',
    pricePoints: 100,
    borderClass: 'border-sky-400/80',
    accentTextClass: 'text-sky-300',
    swatchGradient: 'from-[#0c1a36] via-[#060d1c] to-black',
  },
  {
    id: 'art-excalibur-roca',
    name: 'Mica Ilustrada: Espada Sagrada',
    subtitle: 'Edición Ilustrada · Reliquias',
    description: 'La espada Excalibur clavada en el altar ancestral bajo un haz de luz celestial dorada.',
    pricePoints: 95,
    borderClass: 'border-amber-300/75',
    accentTextClass: 'text-amber-200',
    swatchGradient: 'from-[#1a2e1a] via-[#0b160b] to-black',
  },
  {
    id: 'art-dama-faerie',
    name: 'Mica Ilustrada: Reina Faerie',
    subtitle: 'Edición Ilustrada · Faeries',
    description: 'Guerrera faerie de alas iridiscentes custodiando el bosque encantado entre luces nocturnas.',
    pricePoints: 95,
    borderClass: 'border-teal-400/80',
    accentTextClass: 'text-teal-300',
    swatchGradient: 'from-[#082f28] via-[#041714] to-black',
  },
];

export const INITIAL_GOLD_CATALOG: InitialGoldItem[] = [
  {
    id: 'oro_inicial',
    name: 'Oro Inicial Clásico',
    subtitle: 'Incluido · Por Defecto',
    description: 'El tradicional Oro Inicial dorado del dragón ancestral, asignado por defecto a todos los jugadores.',
    pricePoints: 0,
    imageUrl: '/assets/aistudio/Oro_Inicial_09bf9c77.webp',
    borderClass: 'border-amber-500/75',
    accentTextClass: 'text-amber-300',
    swatchGradient: 'from-[#3a2107] via-[#1c0f03] to-black',
  },
  {
    id: 'oro_inicial_esp',
    name: 'Oro Inicial Espada Sagrada',
    subtitle: 'Oro Inicial · Edición Especial',
    description: 'Ilustración especial con Dragón, Caballero, Hechicero y Faerie uniendo su poder en la reserva.',
    pricePoints: 80,
    imageUrl: '/assets/aistudio/oro_inicial_esp_cd8cd3d5.webp',
    borderClass: 'border-purple-400/75',
    accentTextClass: 'text-purple-300',
    swatchGradient: 'from-[#281236] via-[#13081c] to-black',
  },
  {
    id: 'oro_inicial_freire',
    name: 'Oro Inicial Faerie Solar',
    subtitle: 'Oro Inicial · Raza Faerie',
    description: 'Sacerdotisa Faerie irradiando energía solar dorada para iniciar tus partidas con mística celta.',
    pricePoints: 85,
    imageUrl: '/assets/aistudio/oro_inicial_freire_56b8cb0e.jpeg',
    borderClass: 'border-yellow-400/80',
    accentTextClass: 'text-yellow-300',
    swatchGradient: 'from-[#422b08] via-[#1f1303] to-black',
  },
  {
    id: 'oro_inicial_wyrm',
    name: 'Oro Inicial Wyrm Dragón',
    subtitle: 'Oro Inicial · Raza Dragón',
    description: 'Imponente Wyrm ancestral alzado sobre el santuario ante un guerrero solitario.',
    pricePoints: 90,
    imageUrl: '/assets/aistudio/Oro_Inicial_Wyrm_49b3eed0.webp',
    borderClass: 'border-sky-400/80',
    accentTextClass: 'text-sky-300',
    swatchGradient: 'from-[#0c2138] via-[#06111e] to-black',
  },
  {
    id: 'oro_inicial_rojo',
    name: 'Oro Inicial Dragón Carmesí',
    subtitle: 'Oro Inicial · Aniversario Carmesí',
    description: 'Edición Aniversario escarlata del mítico dragón de Oro Inicial envuelto en llamas.',
    pricePoints: 85,
    imageUrl: '/assets/aistudio/oro_inicial_rojo_06960d03.webp',
    borderClass: 'border-red-500/80',
    accentTextClass: 'text-red-300',
    swatchGradient: 'from-[#450909] via-[#1e0404] to-black',
  },
  {
    id: 'oro_inicial_azul',
    name: 'Oro Inicial Dragón Zafiro',
    subtitle: 'Oro Inicial · Aniversario Zafiro',
    description: 'Edición Aniversario azul zafiro del clásico dragón de Oro Inicial con destellos arcanos.',
    pricePoints: 85,
    imageUrl: '/assets/aistudio/oro_inicial_azul_1ec52ad6.jpeg',
    borderClass: 'border-indigo-400/80',
    accentTextClass: 'text-indigo-300',
    swatchGradient: 'from-[#10184a] via-[#070b24] to-black',
  },
];

export function getPlaymatById(id?: string): PlaymatItem {
  return PLAYMAT_CATALOG.find((item) => item.id === id) || PLAYMAT_CATALOG[0];
}

export function getCardBackById(id?: string): CardBackItem {
  return CARD_BACK_CATALOG.find((item) => item.id === id) || CARD_BACK_CATALOG[0];
}

export function getInitialGoldById(id?: string): InitialGoldItem {
  return INITIAL_GOLD_CATALOG.find((item) => item.id === id) || INITIAL_GOLD_CATALOG[0];
}

export function getInitialGoldImageUrl(id?: string): string {
  return getInitialGoldById(id).imageUrl;
}

export function isValidPlaymatId(id: string): boolean {
  return PLAYMAT_CATALOG.some((item) => item.id === id);
}

export function isValidCardBackId(id: string): boolean {
  return CARD_BACK_CATALOG.some((item) => item.id === id);
}

export function isValidInitialGoldId(id: string): boolean {
  return INITIAL_GOLD_CATALOG.some((item) => item.id === id);
}
