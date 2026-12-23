import React, { useState, useEffect } from 'react';
import { CardData } from '../types/card';
import { MythosCard } from './MythosCard';
import { ArrowUp, ArrowDown, ChevronsUp, Check, Layers } from 'lucide-react';

interface CastilloReorderModalProps {
  isOpen: boolean;
  allyName: string;
  cards: CardData[];
  mode?: 'caballo' | 'baldwin';
  onConfirm: (orderedCards: CardData[]) => void;
}

export const CastilloReorderModal: React.FC<CastilloReorderModalProps> = ({
  isOpen,
  allyName,
  cards,
  mode = 'caballo',
  onConfirm,
}) => {
  const [ordered, setOrdered] = useState<CardData[]>(cards);

  useEffect(() => {
    if (isOpen) {
      setOrdered(cards);
    }
  }, [isOpen, cards]);

  if (!isOpen || ordered.length === 0) return null;

  const isBaldwin = mode === 'baldwin';

  const moveCard = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= ordered.length) return;
    const next = [...ordered];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setOrdered(next);
  };

  const moveToTop = (index: number) => {
    if (index <= 0 || index >= ordered.length) return;
    const next = [...ordered];
    const [moved] = next.splice(index, 1);
    next.unshift(moved);
    setOrdered(next);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-4xl rounded-2xl border border-amber-500/40 bg-slate-950/95 shadow-[0_0_50px_rgba(245,158,11,0.2)] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-amber-500/20 bg-gradient-to-r from-amber-950/50 via-slate-900 to-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-amber-200 tracking-wide uppercase">
                {isBaldwin
                  ? 'Sir Baldwin — Ordenar Mazo Castillo'
                  : 'Caballo de Batalla — Ordenar Mazo Castillo'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300">
                <span className="font-semibold text-amber-300">{allyName}</span>{' '}
                {isBaldwin
                  ? 'fue destruido.'
                  : 'no fue declarado atacante este turno.'}{' '}
                Observa las {ordered.length} carta(s) superiores de tu Mazo Castillo y devuélvelas en el orden que desees
                (#1 será la próxima en robar).
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              ordered.length <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
            } gap-4`}
          >
            {ordered.map((card, idx) => (
              <div
                key={`${card.id}-${idx}`}
                className={`rounded-xl border p-3 flex flex-col items-center gap-3 transition-colors ${
                  idx === 0
                    ? 'border-amber-400/70 bg-amber-950/25 shadow-[0_0_20px_rgba(245,158,11,0.15)]'
                    : 'border-slate-700/70 bg-slate-900/70'
                }`}
              >
                <div className="w-full flex items-center justify-between text-xs font-bold">
                  <span
                    className={`px-2 py-0.5 rounded-md ${
                      idx === 0
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {idx === 0 ? '#1 Próxima en robar' : `#${idx + 1} desde arriba`}
                  </span>
                  <span className="text-slate-400 text-[11px]">{card.type}</span>
                </div>

                <div className="pointer-events-none select-none">
                  <MythosCard card={card} size="sm" interactive={false} />
                </div>

                <div className="text-center w-full">
                  <div className="text-xs font-semibold text-white truncate">{card.name}</div>
                  <div className="text-[11px] text-slate-400">
                    Coste {card.cost} {card.strength > 0 ? `• Fuerza ${card.strength}` : ''}
                  </div>
                </div>

                <div className="w-full flex flex-col gap-1.5 mt-auto">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveCard(idx, -1)}
                      disabled={idx === 0}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-slate-100 border border-slate-700 transition-colors"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      Subir
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCard(idx, 1)}
                      disabled={idx === ordered.length - 1}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-slate-100 border border-slate-700 transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      Bajar
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => moveToTop(idx)}
                    disabled={idx === 0}
                    className="w-full flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 disabled:cursor-not-allowed text-amber-300 border border-amber-500/30 transition-colors"
                  >
                    <ChevronsUp className="w-3.5 h-3.5" />
                    Al tope (#1)
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onConfirm(cards)}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            Mantener Orden Actual
          </button>
          <button
            type="button"
            onClick={() => onConfirm(ordered)}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 shadow-lg shadow-amber-500/20 transition-all"
          >
            <Check className="w-4 h-4" />
            Confirmar Orden
          </button>
        </div>
      </div>
    </div>
  );
};
