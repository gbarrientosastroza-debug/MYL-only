import playmatDragonForgeImg from '../assets/images/playmat_dragon_forge_1795951280546.jpg';
import playmatCamelotSanctuaryImg from '../assets/images/playmat_camelot_sanctuary_1795951280874.jpg';
import playmatFaerieGroveImg from '../assets/images/playmat_faerie_grove_1795951281577.jpg';
import sleeveDragonCrimsonImg from '../assets/images/sleeve_dragon_crimson_1795951281575.jpg';
import sleeveCamelotRoyalImg from '../assets/images/sleeve_camelot_royal_1795951282705.jpg';
import sleeveCelticRunesImg from '../assets/images/sleeve_celtic_runes_1795951282781.jpg';
import sleeveArtReyArturoImg from '../assets/images/sleeve_art_rey_arturo_1795951592244.jpg';
import sleeveArtDragonDoradoImg from '../assets/images/sleeve_art_dragon_dorado_1795951592128.jpg';
import sleeveArtDragonAbismoImg from '../assets/images/sleeve_art_dragon_abismo_1795951592813.jpg';
import sleeveArtMagoMerlinImg from '../assets/images/sleeve_art_mago_merlin_1795951593024.jpg';
import sleeveArtExcaliburRocaImg from '../assets/images/sleeve_art_excalibur_roca_1795951593884.jpg';
import sleeveArtDamaFaerieImg from '../assets/images/sleeve_art_dama_faerie_1795951593972.jpg';

export const PLAYMAT_IMAGE_MAP: Record<string, string | null> = {
  classic: null,
  'myl-espada-sagrada':
    '/assets/aistudio/D_NQ_NP_2X_787476-MLC115975879437_082026-F-tapete-mitos-y-leyendas-playmat-6035-cm-escoge-el-tuyo_bd14543e.webp',
  'dragon-forge': playmatDragonForgeImg,
  'camelot-sanctuary': playmatCamelotSanctuaryImg,
  'faerie-grove': playmatFaerieGroveImg,
};

export const CARD_BACK_IMAGE_MAP: Record<string, string> = {
  classic: '/card-back.png',
  'myl-original-back': '/assets/aistudio/back_card71-1-e1776717254443_f7466d83.png',
  'dragon-crimson': sleeveDragonCrimsonImg,
  'camelot-royal': sleeveCamelotRoyalImg,
  'celtic-runes': sleeveCelticRunesImg,
  'art-rey-arturo': sleeveArtReyArturoImg,
  'art-dragon-dorado': sleeveArtDragonDoradoImg,
  'art-dragon-abismo': sleeveArtDragonAbismoImg,
  'art-mago-merlin': sleeveArtMagoMerlinImg,
  'art-excalibur-roca': sleeveArtExcaliburRocaImg,
  'art-dama-faerie': sleeveArtDamaFaerieImg,
};

export function getPlaymatImageUrl(id?: string): string | null {
  if (!id) return null;
  return PLAYMAT_IMAGE_MAP[id] ?? null;
}

export function getCardBackImageUrl(id?: string): string {
  if (!id) return '/card-back.png';
  return CARD_BACK_IMAGE_MAP[id] || '/card-back.png';
}

export { getInitialGoldImageUrl } from './cosmetics';
