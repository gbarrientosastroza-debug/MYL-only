import React from 'react';
import { CardData, AllyInPlay, SupportInPlay } from '../types/card';
import { MythosCard } from './MythosCard';

export type ResponseTriggerEvent =
  | 'POST_AGRUPACION'
  | 'POST_ORO_PRE_VIGILIA'
  | 'POST_DECLARAR_ATAQUE'
  | 'POST_DECLARAR_BLOQUEO'
  | 'INICIO_GUERRA_TALISMANES'
  | 'PRE_ASIGNACION_DANO'
  | 'PRE_ROBO_FASE_FINAL'
  | 'POST_ROBO_FINAL_TURNO'
  | 'CARTA_JUGADA_RESPUESTA'
  | 'ALIADO_DESTRUIDO_RESPUESTA'
  | 'ORO_DESTRUIDO_RESPUESTA'
  | 'CARTA_DESTRUIDA_RESPUESTA';

export interface ResponseActionOption {
  id: string;
  type: 'talisman' | 'ability';
  card: CardData;
  label: string;
  description: string;
  cost: number;
  canAfford: boolean;
  instanceId?: string;
  allyInstanceId?: string;
}

export interface ResponseWindowProps {
  isOpen: boolean;
  triggerEvent: ResponseTriggerEvent;
  title: string;
  description: string;
  sourceCard?: CardData;
  activeTurnPlayer: 'player' | 'cpu';
  availableActions: ResponseActionOption[];
  onExecuteAction: (action: ResponseActionOption) => void;
  onPassPriority: () => void;
  onInspectCard?: (card: CardData) => void;
}

const EVENT_CONFIG: Record<
  ResponseTriggerEvent,
  { badge: string; color: string; border: string; icon: string }
> = {
  POST_AGRUPACION: {
    badge: 'Fase de Agrupación',
    color: 'from-amber-900/90 to-neutral-900/95',
    border: 'border-amber-500/80',
    icon: '🔄',
  },
  POST_ORO_PRE_VIGILIA: {
    badge: 'Fase de Vigilia',
    color: 'from-emerald-950/90 to-neutral-900/95',
    border: 'border-emerald-500/80',
    icon: '☀️',
  },
  POST_DECLARAR_ATAQUE: {
    badge: 'Batalla Mitológica · Declaración de Ataque',
    color: 'from-red-950/90 to-neutral-900/95',
    border: 'border-red-500/80',
    icon: '⚔️',
  },
  POST_DECLARAR_BLOQUEO: {
    badge: 'Batalla Mitológica · Declaración de Bloqueo',
    color: 'from-indigo-950/90 to-neutral-900/95',
    border: 'border-indigo-500/80',
    icon: '🛡️',
  },
  INICIO_GUERRA_TALISMANES: {
    badge: 'Batalla Mitológica · Guerra de Talismanes',
    color: 'from-purple-950/90 to-neutral-900/95',
    border: 'border-purple-500/80',
    icon: '📜',
  },
  PRE_ASIGNACION_DANO: {
    badge: 'Batalla Mitológica · Asignación de Daño',
    color: 'from-amber-950/90 to-neutral-900/95',
    border: 'border-amber-400/90',
    icon: '💥',
  },
  PRE_ROBO_FASE_FINAL: {
    badge: 'Fase Final (Antes de Robar)',
    color: 'from-blue-950/90 to-neutral-900/95',
    border: 'border-blue-500/80',
    icon: '🏁',
  },
  POST_ROBO_FINAL_TURNO: {
    badge: 'Final del Turno (Después de Robar)',
    color: 'from-neutral-950/90 to-black/95',
    border: 'border-neutral-500/80',
    icon: '🌙',
  },
  CARTA_JUGADA_RESPUESTA: {
    badge: 'En Respuesta a Carta Jugada',
    color: 'from-fuchsia-950/90 to-neutral-900/95',
    border: 'border-fuchsia-500/80',
    icon: '⚡',
  },
  ALIADO_DESTRUIDO_RESPUESTA: {
    badge: 'En Respuesta a Destrucción de Aliado',
    color: 'from-rose-950/90 to-neutral-900/95',
    border: 'border-rose-500/80',
    icon: '🛡️',
  },
  ORO_DESTRUIDO_RESPUESTA: {
    badge: 'En Respuesta a Destrucción de Oro',
    color: 'from-amber-950/90 to-neutral-900/95',
    border: 'border-amber-500/80',
    icon: '🪙',
  },
  CARTA_DESTRUIDA_RESPUESTA: {
    badge: 'En Respuesta a Destrucción en Juego',
    color: 'from-rose-950/90 to-neutral-900/95',
    border: 'border-rose-500/80',
    icon: '🏆',
  },
};

export const ResponseWindowModal: React.FC<ResponseWindowProps> = ({
  isOpen,
  triggerEvent,
  title,
  description,
  sourceCard,
  activeTurnPlayer,
  availableActions,
  onExecuteAction,
  onPassPriority,
  onInspectCard,
}) => {
  if (!isOpen) return null;

  const cfg = EVENT_CONFIG[triggerEvent] || EVENT_CONFIG.POST_ORO_PRE_VIGILIA;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div
        className={`w-full max-w-3xl rounded-2xl bg-gradient-to-b ${cfg.color} border-2 ${cfg.border} shadow-[0_15px_50px_rgba(0,0,0,0.9)] p-4 sm:p-5 flex flex-col gap-3.5 text-left my-auto`}
      >
        {/* Header row */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-3xl shrink-0 p-2 rounded-xl bg-black/50 border border-white/10 shadow-inner">
              {cfg.icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className="text-[10px] font-cinzel font-black px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase tracking-wider shadow-sm">
                  {cfg.badge}
                </span>
                <span className="text-[11px] text-neutral-300 font-mono">
                  {activeTurnPlayer === 'player' ? '👑 Tu Turno' : '🤖 Turno Rival'}
                </span>
              </div>
              <h3 className="font-cinzel font-bold text-base sm:text-lg text-white tracking-wide truncate">
                {title}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onPassPriority}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-neutral-900 text-neutral-200 hover:text-white font-cinzel text-xs font-bold border border-neutral-600 transition-all shadow-md flex items-center gap-1.5 cursor-pointer hover:border-amber-400"
              title="No realizar ninguna acción en respuesta y continuar"
            >
              <span>✋</span>
              <span>Ceder / No responder</span>
            </button>
          </div>
        </div>

        {/* Source card alert banner if applicable */}
        {sourceCard && (
          <div className="rounded-xl bg-black/60 border border-amber-500/30 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-inner">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-14 rounded bg-amber-950/60 border border-amber-500/40 flex flex-col items-center justify-center shrink-0 text-center font-cinzel text-[10px] font-bold text-amber-300 p-1">
                <span className="text-xs">
                  {sourceCard.type === 'Aliado' ? '⚔️' : sourceCard.type === 'Talismán' ? '🔮' : sourceCard.type === 'Arma' ? '🗡️' : '🗿'}
                </span>
                <span className="text-[9px] text-amber-400 font-mono">{sourceCard.cost}🪙</span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-neutral-400 font-sans">Carta rival jugada:</span>
                  <span className="text-sm font-cinzel font-black text-amber-200 tracking-wide">
                    "{sourceCard.name}"
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                    {sourceCard.type}
                  </span>
                </div>
                <p className="text-xs text-neutral-300 line-clamp-2 mt-0.5 italic">
                  {sourceCard.ability || 'Sin habilidad adicional.'}
                </p>
              </div>
            </div>

            {onInspectCard && (
              <button
                onClick={() => onInspectCard(sourceCard)}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-xs font-cinzel font-semibold border border-neutral-700 hover:border-amber-400 cursor-pointer"
              >
                🔍 Ver Carta
              </button>
            )}
          </div>
        )}

        {/* Sub-bar with description */}
        <p className="text-xs text-neutral-300 leading-relaxed bg-black/30 p-2.5 rounded-lg border border-white/5">
          <span className="text-amber-300 font-semibold">Ventana de Respuesta: </span>
          {description}
        </p>

        {/* Action options */}
        {availableActions.length > 0 ? (
          <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
            <div className="flex items-center justify-between text-[11px] font-cinzel font-bold text-amber-400 uppercase tracking-wider">
              <span>Talismanes y Habilidades disponibles ({availableActions.length}):</span>
              <span className="text-[10px] text-neutral-400 font-normal lowercase">
                selecciona una opción para jugarla en respuesta
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {availableActions.map((action) => {
                const isAnnul =
                  action.label.includes('🚫') ||
                  action.label.includes('🌪️') ||
                  action.label.toLowerCase().includes('anular');

                return (
                  <div
                    key={action.id}
                    className={`p-3 rounded-xl border flex flex-col justify-between transition-all ${
                      isAnnul
                        ? action.canAfford
                          ? 'bg-gradient-to-r from-red-950/40 via-amber-950/40 to-neutral-900 border-amber-500/70 hover:border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                          : 'bg-black/40 border-neutral-700/50 opacity-60'
                        : action.canAfford
                        ? 'bg-black/60 border-neutral-700 hover:border-amber-500/60 hover:bg-black/80'
                        : 'bg-black/40 border-neutral-700/50 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5 mb-1.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm">
                              {action.type === 'talisman' ? '🔮' : '⚡'}
                            </span>
                            <h4 className="font-cinzel text-xs font-bold text-amber-200 truncate">
                              {action.label}
                            </h4>
                          </div>
                          <span className="text-[10px] text-neutral-400">
                            {action.type === 'talisman' ? 'Talismán en Mano' : 'Habilidad en Juego'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                          {action.cost} 🪙
                        </span>
                      </div>

                      <p className="text-[11px] text-neutral-300 line-clamp-3 leading-snug mb-3">
                        {action.description || action.card.ability}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                      {onInspectCard && (
                        <button
                          onClick={() => onInspectCard(action.card)}
                          className="text-[10px] px-2 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 cursor-pointer"
                          title="Inspeccionar carta"
                        >
                          🔍
                        </button>
                      )}
                      <button
                        disabled={!action.canAfford}
                        onClick={() => onExecuteAction(action)}
                        className={`flex-1 py-1.5 px-3 rounded-lg font-cinzel font-bold text-xs shadow-md flex items-center justify-center gap-1.5 transition-all ${
                          action.canAfford
                            ? isAnnul
                              ? 'bg-gradient-to-r from-red-600 via-amber-600 to-amber-500 hover:from-red-500 hover:to-amber-400 text-white cursor-pointer ring-1 ring-amber-300/40 shadow-amber-950/50'
                              : 'bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white cursor-pointer'
                            : 'bg-neutral-800 text-neutral-500 cursor-not-allowed border border-neutral-700'
                        }`}
                      >
                        <span>{isAnnul ? '🚫' : '⚡'}</span>
                        <span>
                          {action.canAfford
                            ? isAnnul
                              ? 'Jugar para Anular'
                              : 'Jugar en Respuesta'
                            : 'Sin Oro suficiente'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-between p-3 rounded-xl bg-black/40 border border-white/10 text-xs text-neutral-400 gap-2">
            <span>No tienes Talismanes con Oro disponible ni habilidades válidas para responder en esta ventana.</span>
            <button
              onClick={onPassPriority}
              className="text-amber-400 hover:text-amber-300 font-cinzel text-xs font-bold underline cursor-pointer shrink-0"
            >
              Continuar ➔
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
