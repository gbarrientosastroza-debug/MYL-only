import React from 'react';
import { CardData, TurnPhase, PlayerState } from '../types/card';
import { MythosCard } from './MythosCard';
import { getPlaymatById } from '../utils/cosmetics';
import { getPlaymatImageUrl, getCardBackImageUrl } from '../utils/cosmeticsAssets';
import {
  checkWeaponBearerEligibility,
  hasActivatedInPlayAbility,
  getMaxActivationsPerTurn,
  allyCannotAttack,
  isProtectedByElPoeta,
  isKnightBlockedByEspadaEnLaPiedra,
  isStonehageCard,
  isLasTresHermanasCard,
  isMagoMerlinCard,
  getMagoMerlinTargets,
  getEligibleGoldCards,
  isAllyAttackLockedByBanshee,
  isMandatoryAttacker,
  getAllyBlockLimit,
  isCaballeriaLigeraCard,
  isPiquerosCard,
  isTotemCeltaCard,
  isTotemDeBossusCard,
  isLordFergusCard,
  isElCirculoEternoCard,
  isTotemDeRunasElficasCard,
} from '../services/abilityEngine';

export interface PlaymatBoardProps {
  owner: 'player' | 'cpu';
  state: PlayerState;
  rivalState?: PlayerState;
  isPlayer: boolean;
  activePlayer: 'player' | 'cpu';
  phase: TurnPhase;
  deckName: string;
  isDualView: boolean;
  selectedAttackerIds: string[];
  blockAssignments: Record<string, string>;
  abilitiesUsedThisTurn: Record<string, number>;
  assigningWeaponCard: CardData | null;
  talismansPriority?: 'defender' | 'attacker';
  playerOroJugadoEsteTurno?: boolean;
  goldAbilitiesDisabled?: boolean;
  canActivateGuerraAbilities?: boolean;
  rotated180?: boolean;
  hideHeader?: boolean;
  externalRotated180?: boolean;
  externalCardsUpright?: boolean;
  playmatId?: string;
  cardBackId?: string;
  onOpenCardDetail: (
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
  ) => void;
  onOpenGraveyard: (title: string, cards: CardData[]) => void;
  onOpenBanish: (title: string, cards: CardData[]) => void;
  onActivateAbility: (card: CardData, instanceId: string, allyInstanceId?: string) => void;
  onAssignWeaponTarget?: (allyInstanceId: string) => void;
  onToggleAttacker?: (instanceId: string) => void;
  onAssignBlocker?: (attackerInstanceId: string, blockerInstanceId: string) => void;
  onChangeCpuDeckClick?: () => void;
  onOpenFieldInspector?: () => void;
}

const getWideLineOverlapClass = (count: number): string => {
  if (count <= 7) return 'gap-1.5';
  if (count <= 10) return '-space-x-4';
  if (count <= 14) return '-space-x-6';
  return '-space-x-8';
};

export const PlaymatBoard: React.FC<PlaymatBoardProps> = ({
  owner,
  state,
  rivalState,
  isPlayer,
  activePlayer,
  phase,
  deckName,
  isDualView,
  selectedAttackerIds,
  blockAssignments,
  abilitiesUsedThisTurn,
  assigningWeaponCard,
  talismansPriority = 'defender',
  playerOroJugadoEsteTurno = false,
  goldAbilitiesDisabled = false,
  canActivateGuerraAbilities = false,
  rotated180,
  hideHeader = false,
  externalRotated180,
  externalCardsUpright,
  playmatId = 'classic',
  cardBackId = 'classic',
  onOpenCardDetail,
  onOpenGraveyard,
  onOpenBanish,
  onActivateAbility,
  onAssignWeaponTarget,
  onToggleAttacker,
  onChangeCpuDeckClick,
  onOpenFieldInspector,
}) => {
  const isCpu = owner === 'cpu';
  const playmatMeta = getPlaymatById(playmatId);
  const playmatImgUrl = getPlaymatImageUrl(playmatId);
  const effectiveCardBackUrl = getCardBackImageUrl(cardBackId);
  const hasCustomPlaymat = Boolean(playmatImgUrl);
  const [isRotated180, setIsRotated180] = React.useState<boolean>(rotated180 ?? isCpu);
  const [cardsUpright, setCardsUpright] = React.useState<boolean>(true);

  const effectiveRotated180 = externalRotated180 !== undefined ? externalRotated180 : isRotated180;
  const effectiveCardsUpright = externalCardsUpright !== undefined ? externalCardsUpright : cardsUpright;
  const counterRotateClass = isCpu && effectiveRotated180 && effectiveCardsUpright ? 'transform rotate-180' : '';
  const hasRevealedRivalHand = isCpu && (state.revealHandTurnsRemaining || 0) > 0;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border-2 transition-all p-1 flex flex-col min-h-[430px] lg:min-h-0 lg:h-full ${
        hasCustomPlaymat
          ? `bg-neutral-950 ${playmatMeta.borderClass}`
          : isCpu
          ? 'bg-gradient-to-b from-[#180808]/90 via-[#0e0404]/90 to-black/90 border-red-900/60 shadow-[0_0_24px_rgba(185,28,28,0.14)]'
          : 'bg-gradient-to-b from-[#181105]/90 via-[#0e0a02]/90 to-black/90 border-amber-900/60 shadow-[0_0_24px_rgba(245,158,11,0.14)]'
      }`}
    >
      {playmatImgUrl && (
        <div className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden rounded-xl">
          <img
            src={playmatImgUrl}
            alt={playmatMeta.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-neutral-950/55" />
        </div>
      )}

      {/* Compact Board Header Bar (Hidden in Dual View when unified into VS bar) */}
      {!hideHeader && (
      <div
        className={`relative z-10 shrink-0 px-2 py-0.5 rounded-lg border mb-1 flex items-center justify-between gap-2 text-[10px] backdrop-blur-md ${
          hasCustomPlaymat
            ? playmatMeta.headerClass
            : isCpu
            ? 'bg-red-950/45 border-red-800/40 text-red-200'
            : 'bg-amber-950/45 border-amber-800/40 text-amber-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="font-cinzel font-bold text-xs flex items-center gap-1 whitespace-nowrap">
            <span>{isCpu ? '👹' : '🛡️'}</span>
            <span className={isCpu ? 'text-red-300' : 'text-amber-300'}>
              {isCpu ? 'Rival' : 'Tú'}
            </span>
          </span>

          <span className="text-neutral-500 hidden sm:inline">·</span>
          <span
            className={`text-[10px] font-cinzel truncate max-w-[110px] hidden sm:inline ${
              isCpu ? 'text-red-200/90' : 'text-amber-200/90'
            }`}
            title={deckName}
          >
            {deckName}
          </span>

          <span className="text-neutral-500">·</span>
          <span className="text-neutral-300 whitespace-nowrap tabular-nums">
            🏰 <strong className="font-mono text-amber-400">{state.castillo.length}</strong>/50
          </span>

          <span className="text-neutral-500">·</span>
          <span className="text-neutral-300 whitespace-nowrap tabular-nums">
            🎴 <strong className="font-mono text-amber-300">{state.mano.length}</strong>
          </span>

          {isCpu && !hasRevealedRivalHand && state.mano.length > 0 && (
            <div className="hidden xl:flex items-center -space-x-2 ml-0.5">
              {state.mano.slice(0, 8).map((_, idx) => (
                <div
                  key={idx}
                  className="w-3.5 h-5 rounded-[2px] border border-neutral-600 bg-neutral-900 overflow-hidden shrink-0"
                  title={`Carta oculta del rival #${idx + 1}`}
                >
                  <img
                    src={effectiveCardBackUrl}
                    alt="Dorso"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          <span className="text-neutral-500">·</span>
          <span className="text-neutral-300 whitespace-nowrap tabular-nums">
            🪙 <strong className="font-mono text-amber-400">{state.reservaOro}</strong>
            <span className="text-[9.5px] text-neutral-400 ml-0.5">(P:{state.oroPagado.length})</span>
          </span>

          <span className="text-neutral-500">·</span>
          <span className="text-neutral-300 whitespace-nowrap tabular-nums">
            🛡️ <strong className={`font-mono ${isCpu ? 'text-red-400' : 'text-emerald-400'}`}>{state.lineaDefensa.length}</strong>
          </span>

          {state.lineaAtaque.length > 0 && (
            <>
              <span className="text-neutral-500">·</span>
              <span className="text-amber-300 font-bold whitespace-nowrap tabular-nums animate-pulse">
                ⚔️ <strong className="font-mono">{state.lineaAtaque.length}</strong>
              </span>
            </>
          )}
        </div>

        {/* Compact Playmat Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenFieldInspector && (
            <button
              onClick={onOpenFieldInspector}
              className={`px-2 py-0.5 rounded border text-[10px] font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer ${
                isCpu
                  ? 'bg-red-950/80 hover:bg-red-900 text-amber-200 border-red-700/60'
                  : 'bg-amber-950/80 hover:bg-amber-900 text-amber-200 border-amber-600/60'
              }`}
              title={`Revisar cartas en juego y equipamientos de ${isCpu ? 'Rival' : 'Jugador'}`}
            >
              🔍 Campo
            </button>
          )}

          {isCpu && (
            <>
              <button
                onClick={() => setIsRotated180(!isRotated180)}
                className={`px-2 py-0.5 rounded border text-[10px] font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  isRotated180
                    ? 'bg-red-900/90 hover:bg-red-800 text-amber-200 border-amber-500/60'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border-neutral-700'
                }`}
                title="Girar tapete rival 180° para simular la vista real de mesa frente a frente"
              >
                🔄 {isRotated180 ? '180°' : '0°'}
              </button>

              {isRotated180 && (
                <button
                  onClick={() => setCardsUpright(!cardsUpright)}
                  className="px-2 py-0.5 rounded bg-neutral-800/90 hover:bg-neutral-700 text-neutral-300 text-[10px] font-cinzel border border-neutral-700 transition-colors whitespace-nowrap cursor-pointer hidden sm:inline-flex"
                  title="Alternar entre cartas invertidas (mesa real) o cartas al derecho (legibles)"
                >
                  🔤 {cardsUpright ? 'Derecho' : '180°'}
                </button>
              )}

              {onChangeCpuDeckClick && (
                <button
                  onClick={onChangeCpuDeckClick}
                  className="px-2 py-0.5 rounded bg-red-900/80 hover:bg-red-800 text-white text-[10px] font-cinzel font-bold border border-red-700/60 transition-colors whitespace-nowrap cursor-pointer"
                  title="Asignar o cambiar el mazo del Bot Rival"
                >
                  🤖 Mazo
                </button>
              )}
            </>
          )}
        </div>
      </div>
      )}

      {/* Gwyllion Revealed Rival Hand Strip (Only shown when active) */}
      {hasRevealedRivalHand && (
        <div
          className={`relative z-10 shrink-0 w-full h-12 px-2 py-1 mb-1 rounded-lg bg-indigo-950/80 border border-indigo-500/60 flex items-center justify-between gap-2 text-xs`}
        >
          <div className="flex items-center gap-1.5 font-cinzel text-indigo-200 text-[10px] shrink-0">
            <span className="font-bold">👁️ Gwyllion ({state.revealHandTurnsRemaining}t):</span>
          </div>
          <div className="relative flex-1 min-w-0 h-full">
            <div className="absolute inset-0 flex items-center gap-1 overflow-x-auto">
              {state.mano.map((c, idx) => (
                <button
                  key={`${c.id}-${idx}`}
                  type="button"
                  onClick={() => onOpenCardDetail(c, 'Mano Revelada del Rival (Gwyllion)')}
                  className="h-full aspect-[63/88] shrink-0 transition-transform hover:scale-110 hover:z-20 cursor-pointer"
                  title={`${c.name} (${c.type} · Coste ${c.cost}) — Clic para inspeccionar`}
                >
                  <MythosCard card={c} size="fill" interactive={false} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CLASSIC 9-ZONE PLAYMAT GRID (Left: Auras/Cem/Dest | Inner-Left: Pag/Mazo/Oro | Right: Battle Lines) */}
      {/* ========================================================================= */}
      <div
        className={`relative z-10 flex-1 min-h-0 w-full grid grid-cols-12 lg:grid-cols-[13%_17%_1fr] gap-1 items-stretch transition-transform duration-500 origin-center ${
          effectiveRotated180 ? 'transform rotate-180' : ''
        }`}
      >
        {/* =================================================================== */}
        {/* LEFT COLUMN: AURAS | CEMENTERIO | DESTIERRO (BAJO EL CEMENTERIO)    */}
        {/* =================================================================== */}
        <div className="col-span-3 lg:col-span-1 grid grid-rows-3 gap-1 min-h-0 h-full">
          {/* ZONE 1: EFECTOS PERMANENTES */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#092b2d] via-[#051c1d] to-[#041213]'
            } overflow-hidden shadow-lg p-0.5 group hover:border-amber-400 transition-colors`}
            title="Zona de Efectos Permanentes (DAR 4.3)"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-teal-200/35 text-center leading-tight">
                  ✨ Auras
                </span>
              </div>
              <span className="absolute top-0.5 right-0.5 z-10 px-1 rounded bg-black/75 font-mono text-[8px] font-bold text-teal-300 pointer-events-none">
                {state.efectosPermanentes.length}
              </span>

              <div className="relative z-10 w-full h-full flex flex-col items-center justify-center overflow-y-auto gap-0.5 px-1">
                {state.efectosPermanentes.map((eff, i) => (
                  <div
                    key={i}
                    className="px-1 py-0.5 rounded bg-teal-950/90 border border-teal-500/50 text-[7.5px] font-cinzel text-teal-200 text-center truncate max-w-full"
                    title={eff}
                  >
                    {eff}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ZONE 2: CEMENTERIO */}
          <div
            onClick={() => {
              if (state.cementerio.length > 0) {
                onOpenGraveyard(`Cementerio (${state.name})`, state.cementerio);
              }
            }}
            className={`relative min-h-0 h-full rounded-lg border border-dashed ${
              isPlayer && activePlayer === 'player' && phase === 'VIGILIA' && state.cementerio.some(isPiquerosCard)
                ? 'border-emerald-400 ring-1 ring-emerald-500/60'
                : 'border-white/45'
            } ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#2d0909] via-[#1c0505] to-[#120404]'
            } overflow-hidden shadow-lg p-0.5 cursor-pointer group hover:border-red-400 transition-colors`}
            title="Cementerio (DAR 4.3.7) - Clic para ver todas las cartas"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-red-200/35 text-center leading-tight">
                  💀 Cementerio
                </span>
              </div>
              <span className="absolute top-0.5 right-0.5 z-20 px-1 rounded bg-red-950/90 font-mono text-[8px] font-bold text-white pointer-events-none border border-red-500/40">
                {state.cementerio.length}
              </span>

              {state.cementerio.length > 0 && (
                <div className="relative z-10 w-full h-full flex items-center justify-center">
                  <div className="relative h-full aspect-[63/88] rounded-[4px] overflow-hidden shadow-md border border-red-500/70">
                    <img
                      src={state.cementerio[state.cementerio.length - 1].imageUrl || effectiveCardBackUrl}
                      alt="Tope de Cementerio"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isPlayer && activePlayer === 'player' && phase === 'VIGILIA' && state.cementerio.some(isPiquerosCard) && (
                      <span className="absolute bottom-0 inset-x-0 bg-emerald-700/95 text-[6.5px] text-white font-cinzel font-bold text-center truncate px-0.5">
                        ⚔️ Piqueros
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ZONE 3: DESTIERRO (BAJO EL CEMENTERIO) */}
          <div
            onClick={() => {
              if (state.destierro.length > 0) {
                onOpenBanish(`Zona de Destierro (${state.name})`, state.destierro);
              }
            }}
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#111827] via-[#090d16] to-[#030712]'
            } overflow-hidden shadow-lg p-0.5 cursor-pointer group hover:border-indigo-400 transition-colors`}
            title="Zona de Destierro (DAR 4.3.8) - Cartas retiradas del juego"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-indigo-200/35 text-center leading-tight">
                  ✝️ Destierro
                </span>
              </div>
              <span className="absolute top-0.5 right-0.5 z-20 px-1 rounded bg-indigo-950/90 font-mono text-[8px] font-bold text-white pointer-events-none border border-indigo-500/40">
                {state.destierro.length}
              </span>

              {state.destierro.length > 0 && (
                <div className="relative z-10 w-full h-full flex items-center justify-center">
                  <div className="relative h-full aspect-[63/88] rounded-[4px] overflow-hidden shadow-md border border-indigo-500/70">
                    <img
                      src={state.destierro[state.destierro.length - 1].imageUrl || effectiveCardBackUrl}
                      alt="Desterrada"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* INNER-LEFT COLUMN (BETWEEN CEMENTERIO & LINES): ORO PAGADO | MAZO CASTILLO | OROS RESERVA */}
        {/* =================================================================== */}
        <div className="col-span-3 lg:col-span-1 grid grid-rows-3 gap-1 min-h-0 h-full">
          {/* ZONE 4: ORO PAGADO (SOBRE EL MAZO) */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#2e1d09] via-[#1a1105] to-[#0f0a03]'
            } overflow-hidden shadow-lg p-0.5 group hover:border-amber-400 transition-colors`}
            title="Zona de Oro Pagado (DAR 4.3.3) - Se reactiva en Agrupación"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-amber-200/35 text-center leading-tight">
                  🪙 Oro Pagado
                </span>
              </div>
              <span className="absolute top-0.5 right-0.5 z-20 px-1 rounded bg-black/85 font-mono text-[8px] font-bold text-amber-400 pointer-events-none border border-amber-500/30">
                {state.oroPagado.length}
              </span>

              {state.oroPagado.length > 0 && (
                <div className="relative z-10 w-full h-full flex items-center justify-center">
                  <div className="relative h-full aspect-[63/88] rounded-[4px] overflow-hidden shadow-md border border-amber-600/70 bg-black">
                    <img
                      src={state.oroPagado[state.oroPagado.length - 1].imageUrl || '/cards/236.png'}
                      alt="Oro Pagado"
                      className="w-full h-full object-cover grayscale opacity-75"
                    />
                    <span className="absolute inset-0 flex items-center justify-center font-cinzel font-bold text-xs text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                      {state.oroPagado.length}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ZONE 5: MAZO CASTILLO (ENTRE ORO PAGADO Y RESERVA DE ORO) */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#3a2007] via-[#211204] to-[#120a02]'
            } overflow-hidden shadow-lg p-0.5 group hover:border-amber-400 transition-colors`}
            title="Mazo Castillo (DAR 4.3.1) - Representa tu vida en el juego"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-amber-200/35 text-center leading-tight">
                  🏰 Castillo
                </span>
              </div>

              {state.castillo.length > 0 ? (
                <div className="relative z-10 w-full h-full flex items-center justify-center">
                  <div className="relative h-full aspect-[63/88] rounded-[4px] overflow-hidden shadow-lg border border-amber-600/80">
                    <img
                      src={effectiveCardBackUrl}
                      alt="Mazo Castillo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0.5 inset-x-0.5 py-0.2 rounded bg-black/85 text-amber-300 font-mono text-[9px] font-bold text-center">
                      {state.castillo.length}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 h-full flex items-center justify-center">
                  <span className="text-[9px] text-red-500 font-bold animate-pulse text-center">
                    ¡VACÍO!
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ZONE 6: RESERVA DE ORO (BAJO EL MAZO) */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed ${
              isPlayer && activePlayer === 'player' && phase === 'VIGILIA' && !playerOroJugadoEsteTurno
                ? 'border-emerald-400/80'
                : 'border-white/45'
            } ${
              hasCustomPlaymat
                ? 'bg-neutral-950/60 backdrop-blur-[1px]'
                : 'bg-gradient-to-b from-[#2e1d09] via-[#1a1105] to-[#0f0a03]'
            } overflow-hidden shadow-lg p-0.5 group hover:border-amber-400 transition-colors`}
            title="Reserva de Oro (DAR 4.3.2) - Oro disponible para pagar costes"
          >
            <div className={`relative w-full h-full ${counterRotateClass}`}>
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center p-1 pointer-events-none select-none">
                <span className="text-[10px] font-cinzel font-bold uppercase tracking-wider text-amber-200/35 text-center leading-tight">
                  🪙 Reserva Oro
                </span>
              </div>
              <span className="absolute top-0.5 right-0.5 z-20 px-1 rounded bg-amber-950/90 font-mono text-[8.5px] font-bold text-amber-300 pointer-events-none border border-amber-500/40">
                {state.reservaOro} 🪙
              </span>

              {state.oroCards.length > 0 && (
                <div className="relative z-10 w-full h-full">
                  <div
                    className={`absolute inset-0 flex items-center justify-center ${
                      state.oroCards.length <= 3
                        ? 'gap-1'
                        : state.oroCards.length <= 6
                        ? '-space-x-5'
                        : '-space-x-7'
                    } ${state.oroCards.length > 7 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                  >
                    {state.oroCards.slice(0, 12).map((oro, i) => {
                      const isCodex = oro.name.toUpperCase().includes('CODEX');
                      const isCodexCombatPhase =
                        !goldAbilitiesDisabled &&
                        isPlayer &&
                        (phase === 'ASIGNACION_DANO' ||
                          phase === 'DECLARACION_ATAQUE' ||
                          phase === 'DECLARACION_BLOQUEO' ||
                          phase === 'GUERRA_TALISMANES') &&
                        isCodex;
                      const hasAbility =
                        !goldAbilitiesDisabled &&
                        (isCodexCombatPhase ||
                          (isPlayer &&
                            activePlayer === 'player' &&
                            phase === 'VIGILIA' &&
                            hasActivatedInPlayAbility(oro)));
                      const hasPrintedOroAbility = Boolean(oro.ability && oro.ability.trim().length > 0);
                      const currentUses = abilitiesUsedThisTurn[oro.id] || 0;
                      const maxUses = getMaxActivationsPerTurn(oro);
                      const isExhausted = currentUses >= maxUses;

                      return (
                        <div
                          key={`${oro.id}-${i}`}
                          onClick={() =>
                            onOpenCardDetail(
                              oro,
                              'Reserva de Oro',
                              false,
                              undefined,
                              undefined,
                              undefined,
                              hasAbility,
                              isCodexCombatPhase ? '🌌 Destierra (Daño 0)' : '⚡ Activar Oro',
                              isExhausted,
                              goldAbilitiesDisabled && hasPrintedOroAbility
                                ? 'Stonehage está en juego: todos los Oros se consideran sin habilidad.'
                                : undefined,
                              oro.id
                            )
                          }
                          className="relative group/gold h-full aspect-[63/88] shrink-0 rounded-[4px] shadow-md border border-amber-400/80 bg-black cursor-pointer hover:z-30 hover:scale-105 hover:-translate-y-0.5 transition-transform"
                          title={`${oro.name} - Clic para ver detalle`}
                        >
                          <img
                            src={oro.imageUrl || '/cards/236.png'}
                            alt={oro.name}
                            className="w-full h-full object-cover rounded-[4px]"
                          />

                          {goldAbilitiesDisabled && hasPrintedOroAbility && (
                            <span
                              className="absolute bottom-0 inset-x-0 bg-slate-900/95 text-slate-300 text-[6px] font-cinzel text-center truncate"
                              title="Stonehage en juego: este Oro se considera sin habilidad"
                            >
                              🪨
                            </span>
                          )}

                          {hasAbility && !isExhausted && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onActivateAbility(oro, oro.id);
                              }}
                              className="absolute bottom-0.5 inset-x-0.5 py-0.2 rounded bg-amber-500 hover:bg-amber-400 text-black text-[7px] font-cinzel font-black shadow border border-amber-200 cursor-pointer truncate"
                              title={isCodexCombatPhase ? 'Destierra Codex Artúricos (Daño 0)' : `Activar ${oro.name}`}
                            >
                              {isCodexCombatPhase ? '🌌0' : '⚡'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {state.oroCards.length > 12 && (
                      <span className="text-[8.5px] font-bold text-amber-300 bg-black/90 px-1 rounded z-20 ml-1 shrink-0">
                        +{state.oroCards.length - 12}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* MAIN BATTLE COLUMN: LINEA DE ATAQUE | LINEA DE DEFENSA | LINEA DE APOYO */}
        {/* =================================================================== */}
        <div className="col-span-6 lg:col-span-1 grid grid-rows-3 gap-1 min-h-0 h-full">
          {/* ZONE 7: LINEA DE ATAQUE */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 shadow-lg p-0.5 group hover:border-amber-400 transition-colors ${
              hasCustomPlaymat ? 'bg-black/45 backdrop-blur-[1px]' : 'bg-black/60'
            }`}
            title="Línea de Ataque (DAR 4.3.5) - Aliados atacantes en combate"
          >
            {!hasCustomPlaymat && (
              <div className="absolute inset-0 z-0 rounded-lg overflow-hidden">
                <img
                  src="/src/assets/images/zone_ataque_bg_1791114626382.jpg"
                  alt="Línea de Ataque"
                  className="w-full h-full object-cover opacity-35 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-black/80" />
              </div>
            )}

            <div className={`relative z-10 w-full h-full ${counterRotateClass}`}>
              {/* Background Watermark Label */}
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center px-2 pointer-events-none select-none">
                <span className="text-xs sm:text-sm font-cinzel font-black uppercase tracking-[0.2em] text-amber-200/30 text-center">
                  ⚔️ Línea de Ataque
                </span>
                {state.lineaAtaque.length === 0 && phase === 'DECLARACION_ATAQUE' && isPlayer && (
                  <span className="text-[10px] text-amber-300/90 italic mt-0.5 text-center">
                    Selecciona atacantes en Defensa y pulsa Confirmar
                  </span>
                )}
              </div>

              {/* Corner Status / Count */}
              <div className="absolute top-0.5 right-1 z-20 flex items-center gap-1 pointer-events-none">
                {phase === 'GUERRA_TALISMANES' && (
                  <span className="text-[8px] text-purple-200 bg-purple-950/90 px-1 rounded border border-purple-500/70 font-sans">
                    {talismansPriority === 'defender' ? 'Pri: Def' : 'Pri: Atk'}
                  </span>
                )}
                <span className="font-mono text-amber-300 text-[8.5px] font-bold bg-black/75 px-1 rounded">
                  {state.lineaAtaque.length}
                </span>
              </div>

              {state.lineaAtaque.length > 0 && (
                <div className="relative z-10 w-full h-full">
                  <div
                    className={`absolute inset-0 flex items-center ${getWideLineOverlapClass(
                      state.lineaAtaque.length
                    )} ${state.lineaAtaque.length > 9 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                  >
                    {state.lineaAtaque.map((atk) => {
                      const blockerId = blockAssignments[atk.instanceId];
                      const isWeaponTargetMode = Boolean(assigningWeaponCard);
                      const weaponCheck = assigningWeaponCard
                        ? checkWeaponBearerEligibility(assigningWeaponCard, atk, { owner: state })
                        : { allowed: false, bonusStrength: 0, traits: {} };
                      const isEligibleWeaponTarget = isWeaponTargetMode && weaponCheck.allowed;

                      const isGuerraHermanas =
                        isPlayer &&
                        phase === 'GUERRA_TALISMANES' &&
                        canActivateGuerraAbilities &&
                        !atk.abilityNegatedThisTurn &&
                        isLasTresHermanasCard(atk.card);
                      const isGuerraMerlin =
                        isPlayer &&
                        phase === 'GUERRA_TALISMANES' &&
                        canActivateGuerraAbilities &&
                        !atk.abilityNegatedThisTurn &&
                        isMagoMerlinCard(atk.card);

                      return (
                        <div
                          key={atk.instanceId}
                          onClick={() => {
                            if (isWeaponTargetMode) {
                              if (isEligibleWeaponTarget && onAssignWeaponTarget) {
                                onAssignWeaponTarget(atk.instanceId);
                              }
                              return;
                            }
                            onOpenCardDetail(
                              atk.card,
                              'Línea de Ataque',
                              false,
                              undefined,
                              atk.attachedWeapons,
                              atk.currentStrength
                            );
                          }}
                          className={`relative h-full aspect-[63/88] shrink-0 group/atkCard transition-transform duration-150 hover:z-30 hover:scale-105 hover:-translate-y-0.5 ${
                            isWeaponTargetMode
                              ? isEligibleWeaponTarget
                                ? 'ring-3 ring-emerald-400 rounded-md cursor-pointer animate-pulse'
                                : 'opacity-40 grayscale cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                          title={`${atk.card.name} (${atk.currentStrength} F)${
                            atk.attachedWeapons?.length
                              ? ` · Armas: ${atk.attachedWeapons.map((w) => w.name).join(', ')}`
                              : ''
                          }`}
                        >
                          <MythosCard card={atk.card} size="fill" interactive={false} />

                          {/* Strength Badge Top-Right */}
                          <div className="absolute top-0.5 right-0.5 z-10 px-1 py-0.2 rounded bg-black/90 text-[8.5px] font-cinzel font-bold text-red-400 border border-red-500/70 shadow leading-tight">
                            🛡️{atk.currentStrength}
                          </div>

                          {/* Inspect Eye Top-Left (hover) */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCardDetail(
                                atk.card,
                                'Línea de Ataque',
                                false,
                                undefined,
                                atk.attachedWeapons,
                                atk.currentStrength
                              );
                            }}
                            className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-black/90 hover:bg-amber-600 text-white text-[8px] flex items-center justify-center border border-amber-500/60 shadow z-20 opacity-0 group-hover/atkCard:opacity-100 transition-opacity cursor-pointer"
                            title="Inspeccionar carta"
                          >
                            👁️
                          </button>

                          {/* Weapon Targeting Overlay */}
                          {isWeaponTargetMode && (
                            <span
                              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-1 py-0.5 rounded text-[7px] font-cinzel font-bold whitespace-nowrap shadow ${
                                isEligibleWeaponTarget
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-950/90 text-rose-300'
                              }`}
                            >
                              {isEligibleWeaponTarget ? '✓ Equipar' : '✕'}
                            </span>
                          )}

                          {/* Bottom Compact Overlays */}
                          <div className="absolute bottom-0.5 inset-x-0.5 z-20 flex flex-col gap-0.5 pointer-events-auto">
                            {atk.attachedWeapons && atk.attachedWeapons.length > 0 && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenCardDetail(
                                    atk.attachedWeapons![0],
                                    `Arma Equipada a ${atk.card.name}`
                                  );
                                }}
                                className="w-full px-1 py-0.2 rounded bg-amber-950/95 hover:bg-amber-900 text-amber-200 border border-amber-500/70 text-[6.5px] font-mono truncate text-center cursor-pointer"
                                title={atk.attachedWeapons.map((w) => `${w.name} (+${w.strength})`).join(', ')}
                              >
                                🗡️{atk.attachedWeapons.length} (+{atk.attachedWeapons.reduce((s, w) => s + (w.strength || 0), 0)})
                              </button>
                            )}

                            {isGuerraHermanas && (() => {
                              const isEx = (abilitiesUsedThisTurn[atk.instanceId] || 0) >= getMaxActivationsPerTurn(atk.card);
                              return (
                                <button
                                  disabled={isEx}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isEx) onActivateAbility(atk.card, atk.instanceId);
                                  }}
                                  className={`w-full py-0.2 px-1 rounded text-[7px] font-cinzel font-bold truncate ${
                                    isEx
                                      ? 'bg-neutral-800 text-neutral-400'
                                      : 'bg-purple-600 hover:bg-purple-500 text-white animate-pulse cursor-pointer'
                                  }`}
                                >
                                  {isEx ? '✓ Usada' : '🧚‍♀️ 2🪙'}
                                </button>
                              );
                            })()}

                            {isGuerraMerlin && (() => {
                              const isEx = (abilitiesUsedThisTurn[atk.instanceId] || 0) >= getMaxActivationsPerTurn(atk.card);
                              const canPay =
                                getEligibleGoldCards(state.oroCards).length >= 3 &&
                                getMagoMerlinTargets(state).length > 0;
                              const disabled = isEx || !canPay;
                              return (
                                <button
                                  disabled={disabled}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!disabled) onActivateAbility(atk.card, atk.instanceId);
                                  }}
                                  className={`w-full py-0.2 px-1 rounded text-[7px] font-cinzel font-bold truncate ${
                                    disabled
                                      ? 'bg-neutral-800 text-neutral-400'
                                      : 'bg-sky-600 hover:bg-sky-500 text-white animate-pulse cursor-pointer'
                                  }`}
                                >
                                  🔮 3🪙
                                </button>
                              );
                            })()}

                            {!isWeaponTargetMode &&
                              !isGuerraHermanas &&
                              !isGuerraMerlin &&
                              (phase === 'DECLARACION_ATAQUE' ||
                                phase === 'DECLARACION_BLOQUEO' ||
                                phase === 'GUERRA_TALISMANES' ||
                                phase === 'ASIGNACION_DANO') && (
                                <span
                                  className={`w-full px-1 py-0.2 rounded text-[6.5px] font-cinzel font-bold text-center truncate border ${
                                    blockerId
                                      ? 'bg-indigo-950/95 text-indigo-200 border-indigo-500/70'
                                      : 'bg-emerald-950/95 text-emerald-200 border-emerald-500/70'
                                  }`}
                                >
                                  {blockerId ? '🛡️ Bloq' : '⚡ Directo'}
                                </span>
                              )}

                            {atk.isTransmutedTotem && (
                              <span className="w-full px-1 rounded bg-fuchsia-950/95 border border-fuchsia-400/70 text-fuchsia-200 text-[6px] font-cinzel font-bold text-center truncate">
                                ✨ Tótem→Aliado
                              </span>
                            )}

                            {atk.forcedAttackOriginalOwner && atk.forcedAttackOriginalOwner !== state.id && (
                              <span className="w-full px-1 rounded bg-cyan-950/95 border border-cyan-400/70 text-cyan-200 text-[6px] font-cinzel font-bold text-center truncate">
                                🗿 Runas Élficas
                              </span>
                            )}

                            {atk.abilityNegatedThisTurn && !atk.isTransmutedTotem && (
                              <span className="w-full px-1 rounded bg-slate-900/95 text-slate-200 text-[6px] text-center truncate">
                                ⚖️ Sin Hab
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ZONE 8: LINEA DE DEFENSA */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 shadow-lg p-0.5 group hover:border-amber-400 transition-colors ${
              hasCustomPlaymat ? 'bg-black/45 backdrop-blur-[1px]' : 'bg-black/60'
            }`}
            title="Línea de Defensa (DAR 4.3.4) - Aliados que protegen tu Mazo Castillo"
          >
            {!hasCustomPlaymat && (
              <div className="absolute inset-0 z-0 rounded-lg overflow-hidden">
                <img
                  src="/src/assets/images/zone_defensa_bg_1791114643725.jpg"
                  alt="Línea de Defensa"
                  className="w-full h-full object-cover opacity-35 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-black/80" />
              </div>
            )}

            <div className={`relative z-10 w-full h-full ${counterRotateClass}`}>
              {/* Background Watermark Label */}
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center px-2 pointer-events-none select-none">
                <span className="text-xs sm:text-sm font-cinzel font-black uppercase tracking-[0.2em] text-amber-200/30 text-center">
                  🛡️ Línea de Defensa
                </span>
                {state.lineaDefensa.length === 0 && isPlayer && (
                  <span className="text-[10px] text-neutral-400/75 italic mt-0.5 text-center">
                    Invoca Aliados aquí desde tu mano pagando su coste en Oro
                  </span>
                )}
              </div>

              <span className="absolute top-0.5 right-1 z-20 font-mono text-amber-300 text-[8.5px] font-bold bg-black/75 px-1 rounded pointer-events-none">
                {state.lineaDefensa.length}
              </span>

              {state.lineaDefensa.length > 0 && (
                <div className="relative z-10 w-full h-full">
                  <div
                    className={`absolute inset-0 flex items-center ${getWideLineOverlapClass(
                      state.lineaDefensa.length
                    )} ${state.lineaDefensa.length > 9 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                  >
                    {state.lineaDefensa.map((ally) => {
                      const isAttackingSelected = selectedAttackerIds.includes(ally.instanceId);
                      const isWeaponTargetMode = Boolean(assigningWeaponCard);
                      const weaponCheck = assigningWeaponCard
                        ? checkWeaponBearerEligibility(assigningWeaponCard, ally, { owner: state })
                        : { allowed: false, bonusStrength: 0, traits: {} };
                      const isEligibleWeaponTarget = isWeaponTargetMode && weaponCheck.allowed;
                      const cannotAtk = allyCannotAttack(ally.card, state, rivalState, ally);
                      const bansheeLocked = isAllyAttackLockedByBanshee(ally, rivalState);
                      const mandatoryAtk = isPlayer && isMandatoryAttacker(ally, state, rivalState);
                      const allyIsGuerraHermanas =
                        isPlayer &&
                        phase === 'GUERRA_TALISMANES' &&
                        canActivateGuerraAbilities &&
                        !ally.abilityNegatedThisTurn &&
                        isLasTresHermanasCard(ally.card);
                      const allyIsGuerraMerlin =
                        isPlayer &&
                        phase === 'GUERRA_TALISMANES' &&
                        canActivateGuerraAbilities &&
                        !ally.abilityNegatedThisTurn &&
                        isMagoMerlinCard(ally.card);
                      const allyHasAbility =
                        allyIsGuerraHermanas ||
                        allyIsGuerraMerlin ||
                        (isPlayer &&
                          activePlayer === 'player' &&
                          phase === 'VIGILIA' &&
                          !ally.abilityNegatedThisTurn &&
                          hasActivatedInPlayAbility(ally.card));
                      const allyUsed = abilitiesUsedThisTurn[ally.instanceId] || 0;
                      const allyMax = getMaxActivationsPerTurn(ally.card);
                      const allyExhausted = allyUsed >= allyMax;

                      const hasBuff =
                        (ally.permanentStrengthBonus || 0) > 0 || (ally.turnStrengthBonus || 0) > 0;
                      const weaponBonus = (ally.attachedWeapons || []).reduce(
                        (s, w) => s + (w.strength || 0),
                        0
                      );

                      const tooltipBadges: string[] = [];
                      if (ally.isTransmutedTotem) tooltipBadges.push('Tótem transformado en Aliado (Transmutación)');
                      if (ally.abilityNegatedThisTurn) tooltipBadges.push(ally.isTransmutedTotem ? 'Sin Habilidad (Transmutación)' : 'Sin Habilidad (El Juez)');
                      if (bansheeLocked) tooltipBadges.push('Bloqueado por Banshee');
                      if (mandatoryAtk) tooltipBadges.push('Ataque Obligatorio');
                      if (getAllyBlockLimit(ally) >= 2) tooltipBadges.push('Bloquea 2');
                      if (ally.canBlockUnblockableThisTurn) tooltipBadges.push('Bloquea Imbloqueables');
                      if (ally.poetaChosenCard) tooltipBadges.push(`Inmune: ${ally.poetaChosenCard}`);
                      if (isProtectedByElPoeta(ally.card.name, state)) tooltipBadges.push('Inmune a barajar');
                      const isUnpaidFergus =
                        isPlayer &&
                        phase === 'DECLARACION_ATAQUE' &&
                        isLordFergusCard(ally.card) &&
                        !ally.abilityNegatedThisTurn &&
                        !ally.fergusMillPaidThisTurn &&
                        !ally.canAttackOverride &&
                        !(ally.attachedWeapons || []).some((w) => w.name.toUpperCase().includes('ESPADA LARGA'));
                      if (isUnpaidFergus) {
                        tooltipBadges.push('Botar 3 cartas de Castillo para atacar');
                      } else if (isPlayer && isLordFergusCard(ally.card) && ally.fergusMillPaidThisTurn) {
                        tooltipBadges.push('Coste pagado (3 cartas botadas)');
                      }

                      return (
                        <div
                          key={ally.instanceId}
                          onClick={() => {
                            if (isWeaponTargetMode) {
                              if (isEligibleWeaponTarget && onAssignWeaponTarget) {
                                onAssignWeaponTarget(ally.instanceId);
                              }
                              return;
                            }

                            if (
                              phase === 'DECLARACION_ATAQUE' &&
                              isPlayer &&
                              ally.canAttack &&
                              !cannotAtk &&
                              onToggleAttacker
                            ) {
                              onToggleAttacker(ally.instanceId);
                              return;
                            }

                            onOpenCardDetail(
                              ally.card,
                              'Línea de Defensa',
                              false,
                              undefined,
                              ally.attachedWeapons,
                              ally.currentStrength,
                              allyHasAbility,
                              allyIsGuerraHermanas
                                ? '🧚‍♀️ Guerra (2🪙)'
                                : allyIsGuerraMerlin
                                ? '🔮 Guerra (3🪙)'
                                : '⚡ Activar Habilidad',
                              allyExhausted,
                              ally.abilityNegatedThisTurn
                                ? 'Efecto de El Juez: este Aliado perdió su habilidad hasta el final del turno.'
                                : undefined,
                              ally.instanceId
                            );
                          }}
                          className={`relative h-full aspect-[63/88] shrink-0 group/defAlly transition-transform duration-150 hover:z-30 hover:scale-105 hover:-translate-y-0.5 ${
                            isWeaponTargetMode
                              ? isEligibleWeaponTarget
                                ? 'ring-3 ring-emerald-400 rounded-md cursor-pointer animate-pulse'
                                : 'opacity-40 grayscale cursor-not-allowed'
                              : phase === 'DECLARACION_ATAQUE' && isPlayer
                              ? ally.canAttack && !cannotAtk
                                ? isAttackingSelected
                                  ? 'ring-3 ring-amber-400 rounded-md -translate-y-1 cursor-pointer'
                                  : 'hover:ring-2 hover:ring-amber-400/80 rounded-md cursor-pointer'
                                : 'opacity-55 cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                          title={`${ally.card.name} (${ally.currentStrength} F)${
                            ally.attachedWeapons?.length
                              ? ` · Armas: ${ally.attachedWeapons.map((w) => w.name).join(', ')}`
                              : ''
                          }${tooltipBadges.length ? ` · ${tooltipBadges.join(' · ')}` : ''}`}
                        >
                          <MythosCard card={ally.card} size="fill" interactive={false} />

                          {/* Strength Badge Top-Right */}
                          <div
                            className={`absolute top-0.5 right-0.5 z-10 px-1 py-0.2 rounded text-[8.5px] font-cinzel font-bold border shadow leading-tight ${
                              hasBuff
                                ? 'bg-amber-950/95 text-amber-200 border-amber-400'
                                : 'bg-black/90 text-red-400 border-red-500/70'
                            }`}
                          >
                            🛡️{ally.currentStrength}
                          </div>

                          {/* Inspect Eye Top-Left */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCardDetail(
                                ally.card,
                                'Línea de Defensa',
                                false,
                                undefined,
                                ally.attachedWeapons,
                                ally.currentStrength,
                                allyHasAbility,
                                allyIsGuerraHermanas
                                  ? '🧚‍♀️ Guerra (2🪙)'
                                  : allyIsGuerraMerlin
                                  ? '🔮 Guerra (3🪙)'
                                  : '⚡ Activar Habilidad',
                                allyExhausted,
                                ally.abilityNegatedThisTurn
                                  ? 'Efecto de El Juez: este Aliado perdió su habilidad hasta el final del turno.'
                                  : undefined,
                                ally.instanceId
                              );
                            }}
                            className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-black/90 hover:bg-amber-600 text-white text-[8px] flex items-center justify-center border border-amber-500/60 shadow z-20 opacity-0 group-hover/defAlly:opacity-100 transition-opacity cursor-pointer"
                            title="Inspeccionar carta en detalle 3D"
                          >
                            👁️
                          </button>

                          {/* Attack Select Badge during Attack Declaration */}
                          {phase === 'DECLARACION_ATAQUE' && isPlayer && ally.canAttack && !cannotAtk && (
                            <span
                              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-1.5 py-0.5 rounded text-[7.5px] font-cinzel font-bold whitespace-nowrap shadow ${
                                isAttackingSelected
                                  ? 'bg-amber-600 text-white'
                                  : isUnpaidFergus
                                  ? 'bg-sky-950/90 text-sky-200 border border-sky-400/70'
                                  : 'bg-black/85 text-amber-200 border border-amber-500/60'
                              }`}
                            >
                              {isAttackingSelected ? '✓ Ataca' : isUnpaidFergus ? '🏰 Botar 3' : '⚔️ Atacar'}
                            </span>
                          )}

                          {/* Weapon Targeting Overlay */}
                          {isWeaponTargetMode && (
                            <span
                              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-1 py-0.5 rounded text-[7px] font-cinzel font-bold whitespace-nowrap shadow ${
                                isEligibleWeaponTarget
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-950/90 text-rose-300'
                              }`}
                            >
                              {isEligibleWeaponTarget ? '✓ Equipar' : '✕'}
                            </span>
                          )}

                          {/* Bottom Compact Overlay Stack */}
                          <div className="absolute bottom-0.5 inset-x-0.5 z-20 flex flex-col gap-0.5">
                            {/* Attached Weapons Chip(s) */}
                            {ally.attachedWeapons && ally.attachedWeapons.length > 0 && (
                              <div className="flex items-center gap-0.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (ally.attachedWeapons!.length === 1) {
                                      onOpenCardDetail(
                                        ally.attachedWeapons![0],
                                        `Arma Equipada a ${ally.card.name}`
                                      );
                                    } else {
                                      onOpenCardDetail(
                                        ally.card,
                                        'Línea de Defensa',
                                        false,
                                        undefined,
                                        ally.attachedWeapons,
                                        ally.currentStrength,
                                        allyHasAbility,
                                        '⚡ Activar Habilidad',
                                        allyExhausted,
                                        undefined,
                                        ally.instanceId
                                      );
                                    }
                                  }}
                                  className="flex-1 px-1 py-0.2 rounded bg-amber-950/95 hover:bg-amber-900 text-amber-200 border border-amber-500/70 text-[6.5px] font-mono truncate text-center cursor-pointer"
                                  title={ally.attachedWeapons
                                    .map((w) => `${w.name} (+${w.strength} F)`)
                                    .join(', ')}
                                >
                                  🗡️{ally.attachedWeapons.length}
                                  {weaponBonus > 0 ? `+${weaponBonus}` : ''}
                                </button>
                                {isPlayer &&
                                  activePlayer === 'player' &&
                                  phase === 'VIGILIA' &&
                                  ally.attachedWeapons.map((w, wIdx) => {
                                    if (!hasActivatedInPlayAbility(w)) return null;
                                    const wpnKey = `${ally.instanceId}-wpn-${wIdx}`;
                                    const wpnUsed = abilitiesUsedThisTurn[wpnKey] || 0;
                                    const wpnEx = wpnUsed >= getMaxActivationsPerTurn(w);
                                    return (
                                      <button
                                        key={wIdx}
                                        disabled={wpnEx}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (!wpnEx) onActivateAbility(w, wpnKey, ally.instanceId);
                                        }}
                                        className={`px-1 py-0.2 rounded text-[6.5px] font-bold ${
                                          wpnEx
                                            ? 'bg-neutral-800 text-neutral-400'
                                            : 'bg-amber-500 text-black animate-pulse cursor-pointer'
                                        }`}
                                        title={`Activar ${w.name}`}
                                      >
                                        ⚡
                                      </button>
                                    );
                                  })}
                              </div>
                            )}

                            {/* In-Play Ability Activator */}
                            {allyIsGuerraHermanas && (
                              <button
                                disabled={allyExhausted}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!allyExhausted) onActivateAbility(ally.card, ally.instanceId);
                                }}
                                className={`w-full py-0.2 px-1 rounded text-[6.5px] font-cinzel font-bold truncate ${
                                  allyExhausted
                                    ? 'bg-neutral-800 text-neutral-400'
                                    : 'bg-purple-600 hover:bg-purple-500 text-white animate-pulse cursor-pointer'
                                }`}
                              >
                                {allyExhausted ? '✓ Usada' : '🧚‍♀️ 2🪙'}
                              </button>
                            )}

                            {allyIsGuerraMerlin && (() => {
                              const canPay =
                                getEligibleGoldCards(state.oroCards).length >= 3 &&
                                getMagoMerlinTargets(state).length > 0;
                              const disabled = allyExhausted || !canPay;
                              return (
                                <button
                                  disabled={disabled}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!disabled) onActivateAbility(ally.card, ally.instanceId);
                                  }}
                                  className={`w-full py-0.2 px-1 rounded text-[6.5px] font-cinzel font-bold truncate ${
                                    disabled
                                      ? 'bg-neutral-800 text-neutral-400'
                                      : 'bg-sky-600 hover:bg-sky-500 text-white animate-pulse cursor-pointer'
                                  }`}
                                >
                                  🔮 3🪙
                                </button>
                              );
                            })()}

                            {isPlayer &&
                              activePlayer === 'player' &&
                              phase === 'VIGILIA' &&
                              !ally.abilityNegatedThisTurn &&
                              hasActivatedInPlayAbility(ally.card) && (
                                <button
                                  disabled={allyExhausted}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!allyExhausted) onActivateAbility(ally.card, ally.instanceId);
                                  }}
                                  className={`w-full py-0.2 px-1 rounded text-[6.5px] font-cinzel font-bold truncate ${
                                    allyExhausted
                                      ? 'bg-neutral-800 text-neutral-400'
                                      : 'bg-amber-500 hover:bg-amber-400 text-black animate-pulse cursor-pointer'
                                  }`}
                                  title={ally.card.ability}
                                >
                                  {allyExhausted ? '✓ Usada' : '⚡ Activar'}
                                </button>
                              )}

                            {/* Compact Status Strip (only when no activator button is shown) */}
                            {!(
                              allyIsGuerraHermanas ||
                              allyIsGuerraMerlin ||
                              (isPlayer &&
                                activePlayer === 'player' &&
                                phase === 'VIGILIA' &&
                                !ally.abilityNegatedThisTurn &&
                                hasActivatedInPlayAbility(ally.card))
                            ) && (
                              <>
                                {ally.isTransmutedTotem && (
                                  <span className="w-full px-1 rounded bg-fuchsia-950/95 text-[6px] text-fuchsia-200 font-cinzel font-bold text-center truncate border border-fuchsia-400/70">
                                    ✨ Tótem→Aliado
                                  </span>
                                )}
                                {ally.cannotDefend ? (
                                  <span className="w-full px-1 rounded bg-purple-950/95 text-[6px] text-purple-200 font-cinzel font-bold text-center truncate border border-purple-500/70">
                                    🚫 No Bloq
                                  </span>
                                ) : cannotAtk ? (
                                  <span className="w-full px-1 rounded bg-rose-950/95 text-[6px] text-rose-200 font-cinzel font-bold text-center truncate border border-rose-600/60">
                                    {bansheeLocked
                                      ? '👻 Banshee'
                                      : isKnightBlockedByEspadaEnLaPiedra(ally.card, state, rivalState, ally)
                                      ? '🗡️ Bloq'
                                      : '🛡️ Def'}
                                  </span>
                                ) : !ally.canAttack && isPlayer ? (
                                  <span className="w-full px-1 rounded bg-black/90 text-[6px] text-neutral-300 text-center truncate border border-neutral-700">
                                    ⏳ Turno
                                  </span>
                                ) : ally.canAttack && isPlayer && phase !== 'DECLARACION_ATAQUE' ? (
                                  <span className="w-full px-1 rounded bg-emerald-950/90 text-[6px] text-emerald-300 font-cinzel font-bold text-center truncate border border-emerald-600/60">
                                    ⚡ Ataca
                                  </span>
                                ) : getAllyBlockLimit(ally) >= 2 ? (
                                  <span className="w-full px-1 rounded bg-indigo-950/95 text-[6px] text-indigo-200 font-cinzel font-bold text-center truncate border border-indigo-400/60">
                                    🛡️×2
                                  </span>
                                ) : ally.abilityNegatedThisTurn && !ally.isTransmutedTotem ? (
                                  <span className="w-full px-1 rounded bg-slate-900/95 text-[6px] text-slate-200 text-center truncate">
                                    ⚖️ Sin Hab
                                  </span>
                                ) : null}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ZONE 9: LINEA DE APOYO */}
          <div
            className={`relative min-h-0 h-full rounded-lg border border-dashed border-white/45 overflow-hidden shadow-lg p-0.5 group hover:border-amber-400 transition-colors ${
              hasCustomPlaymat ? 'bg-black/45 backdrop-blur-[1px]' : 'bg-black/60'
            }`}
            title="Línea de Apoyo (DAR 4.3.6) - Tótems y Armas de soporte permanente"
          >
            {!hasCustomPlaymat && (
              <div className="absolute inset-0 z-0">
                <img
                  src="/src/assets/images/zone_apoyo_bg_1791114658197.jpg"
                  alt="Línea de Apoyo"
                  className="w-full h-full object-cover opacity-35 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-black/80" />
              </div>
            )}

            <div className={`relative z-10 w-full h-full ${counterRotateClass}`}>
              {/* Background Watermark Label */}
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center px-2 pointer-events-none select-none">
                <span className="text-xs sm:text-sm font-cinzel font-black uppercase tracking-[0.2em] text-teal-200/30 text-center">
                  🗿 Línea de Apoyo
                </span>
                {state.lineaApoyo.length === 0 && isPlayer && (
                  <span className="text-[10px] text-neutral-400/75 italic mt-0.5 text-center">
                    Tótems y Armas de apoyo permanente
                  </span>
                )}
              </div>

              <span className="absolute top-0.5 right-1 z-20 font-mono text-teal-300 text-[8.5px] font-bold bg-black/75 px-1 rounded pointer-events-none">
                {state.lineaApoyo.length}
              </span>

              {state.lineaApoyo.length > 0 && (
                <div className="relative z-10 w-full h-full">
                  <div
                    className={`absolute inset-0 flex items-center ${getWideLineOverlapClass(
                      state.lineaApoyo.length
                    )} ${state.lineaApoyo.length > 9 ? 'overflow-x-auto' : 'overflow-visible'} px-1`}
                  >
                    {state.lineaApoyo.map((sup) => {
                      const isTotemMaldito =
                        sup.card.name.toUpperCase().includes('TOTEM MALDITO') ||
                        sup.card.name.toUpperCase().includes('TÓTEM MALDITO');
                      const canActivateTotemMaldito =
                        isTotemMaldito &&
                        isPlayer &&
                        activePlayer !== 'player' &&
                        phase === 'DECLARACION_BLOQUEO';
                      const hasAbility =
                        !sup.abilityNegatedThisTurn &&
                        (canActivateTotemMaldito ||
                          (isPlayer &&
                            activePlayer === 'player' &&
                            phase === 'VIGILIA' &&
                            hasActivatedInPlayAbility(sup.card)));
                      const supUsed = abilitiesUsedThisTurn[sup.instanceId] || 0;
                      const supMax = getMaxActivationsPerTurn(sup.card);
                      const supExhausted = supUsed >= supMax;

                      return (
                        <div
                          key={sup.instanceId}
                          onClick={() =>
                            onOpenCardDetail(
                              sup.card,
                              'Línea de Apoyo',
                              false,
                              undefined,
                              undefined,
                              undefined,
                              hasAbility,
                              '⚡ Activar Tótem',
                              supExhausted,
                              sup.abilityNegatedThisTurn
                                ? 'Efecto de Transmutación: este Tótem perdió su habilidad hasta el final del turno.'
                                : undefined,
                              sup.instanceId
                            )
                          }
                          className="relative h-full aspect-[63/88] shrink-0 group/supCard transition-transform duration-150 hover:z-30 hover:scale-105 hover:-translate-y-0.5 cursor-pointer"
                          title={sup.card.name}
                        >
                          <MythosCard card={sup.card} size="fill" interactive={false} />

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCardDetail(
                                sup.card,
                                'Línea de Apoyo',
                                false,
                                undefined,
                                undefined,
                                undefined,
                                hasAbility,
                                '⚡ Activar Tótem',
                                supExhausted,
                                sup.abilityNegatedThisTurn
                                  ? 'Efecto de Transmutación: este Tótem perdió su habilidad hasta el final del turno.'
                                  : undefined,
                                sup.instanceId
                              );
                            }}
                            className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-black/90 hover:bg-amber-600 text-white text-[8px] flex items-center justify-center border border-amber-500/60 shadow z-20 opacity-0 group-hover/supCard:opacity-100 transition-opacity cursor-pointer"
                            title="Ver detalle 3D"
                          >
                            👁️
                          </button>

                          <div className="absolute bottom-0.5 inset-x-0.5 z-20 flex flex-col gap-0.5">
                            {sup.abilityNegatedThisTurn && (
                              <span className="w-full px-1 rounded bg-slate-900/95 border border-slate-500/70 text-[6px] font-cinzel text-slate-200 text-center truncate">
                                ⚖️ Sin Hab
                              </span>
                            )}
                            {!sup.abilityNegatedThisTurn && isStonehageCard(sup.card) && (
                              <span className="w-full px-1 rounded bg-slate-900/95 border border-stone-400/70 text-[6px] font-cinzel text-stone-200 text-center truncate">
                                🪨 Sin Oros
                              </span>
                            )}
                            {!sup.abilityNegatedThisTurn && isElCirculoEternoCard(sup.card) && (
                              <span className="w-full px-1 rounded bg-indigo-950/95 border border-indigo-400/70 text-[6px] font-cinzel text-indigo-200 text-center truncate">
                                ⭕ Carta Única
                              </span>
                            )}
                            {!sup.abilityNegatedThisTurn && isTotemDeRunasElficasCard(sup.card) && (
                              <span className="w-full px-1 rounded bg-cyan-950/95 border border-cyan-400/70 text-[6px] font-cinzel text-cyan-200 text-center truncate">
                                ⚔️ Runas (1/t)
                              </span>
                            )}
                            {!sup.abilityNegatedThisTurn && isTotemCeltaCard(sup.card) && sup.declaredCardType && (
                              <span className="w-full px-1 rounded bg-teal-950/95 border border-teal-400/70 text-[6px] font-cinzel text-teal-200 text-center truncate">
                                🗿 {sup.declaredCardType}
                              </span>
                            )}
                            {!sup.abilityNegatedThisTurn && isTotemDeBossusCard(sup.card) && (
                              <span className="w-full px-1 rounded bg-purple-950/95 border border-purple-400/70 text-[6px] font-cinzel text-purple-200 text-center truncate">
                                🗿 Bossus
                              </span>
                            )}
                            {hasAbility && (
                              <button
                                disabled={supExhausted}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!supExhausted) {
                                    onActivateAbility(sup.card, sup.instanceId);
                                  }
                                }}
                                className={`w-full text-[6.5px] px-1 py-0.2 rounded font-cinzel font-bold truncate ${
                                  supExhausted
                                    ? 'bg-neutral-800 text-neutral-400'
                                    : 'bg-teal-600 hover:bg-teal-500 text-white animate-pulse cursor-pointer'
                                }`}
                              >
                                {supExhausted ? '✓ Usada' : '⚡ Activar'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
