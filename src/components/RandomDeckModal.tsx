import React, { useState } from 'react';
import { CardData } from '../types/card';
import {
  DeckArchetype,
  generateRandomDeck,
  generateThematicDeckName,
  GeneratedRandomDeckResult,
} from '../utils/randomDeckGenerator';
import { soundFx } from '../utils/soundFx';

interface RandomDeckModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyDeckToPlayer: (deckCards: CardData[], deckName: string, deckId: string) => void;
  onApplyDeckToCpu?: (deckCards: CardData[], deckName: string, deckId: string) => void;
  onStartDuelDirectly?: (deckCards: CardData[], deckName: string, deckId: string) => void;
  cardPool?: CardData[];
}

export const RandomDeckModal: React.FC<RandomDeckModalProps> = ({
  isOpen,
  onClose,
  onApplyDeckToPlayer,
  onApplyDeckToCpu,
  onStartDuelDirectly,
  cardPool,
}) => {
  const [selectedArchetype, setSelectedArchetype] = useState<'random' | DeckArchetype>('random');
  const [selectedGoldCount, setSelectedGoldCount] = useState<12 | 13 | 14 | 15 | 'auto'>('auto');
  const [customName, setCustomName] = useState<string>('');
  const [lastGenerated, setLastGenerated] = useState<GeneratedRandomDeckResult | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleGenerateName = () => {
    soundFx.playCardFlick();
    const arch: DeckArchetype =
      selectedArchetype === 'random'
        ? (['Caballero', 'Dragón', 'Faerie', 'Control', 'Equilibrado'][Math.floor(Math.random() * 5)] as DeckArchetype)
        : selectedArchetype;
    setCustomName(generateThematicDeckName(arch));
  };

  const handleExecuteGeneration = () => {
    setIsGenerating(true);
    soundFx.playSummon();

    setTimeout(() => {
      const result = generateRandomDeck({
        archetype: selectedArchetype,
        goldCount: selectedGoldCount,
        deckName: customName.trim() || undefined,
        cardPool,
        saveToVault: true,
      });

      setLastGenerated(result);
      setIsGenerating(false);
      soundFx.playCardFlick();
    }, 250);
  };

  const handleUseForPlayer = () => {
    if (!lastGenerated) return;
    soundFx.playSummon();
    onApplyDeckToPlayer(lastGenerated.deck.cards, lastGenerated.deck.name, lastGenerated.deck.id);
    onClose();
  };

  const handleUseForCpu = () => {
    if (!lastGenerated || !onApplyDeckToCpu) return;
    soundFx.playCardFlick();
    onApplyDeckToCpu(lastGenerated.deck.cards, lastGenerated.deck.name, lastGenerated.deck.id);
    onClose();
  };

  const handlePlayDirectly = () => {
    if (!lastGenerated || !onStartDuelDirectly) return;
    soundFx.playSummon();
    onStartDuelDirectly(lastGenerated.deck.cards, lastGenerated.deck.name, lastGenerated.deck.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-gradient-to-b from-neutral-900 via-neutral-900 to-neutral-950 border border-amber-500/50 shadow-2xl p-4 sm:p-6 flex flex-col gap-4 text-left my-auto max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div className="flex items-center gap-3">
            <span className="text-3xl p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              🎲
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-cinzel font-bold text-amber-500 uppercase tracking-wider">
                  Algoritmo Táctico D.A.R. 1.0
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px] font-mono font-bold border border-emerald-800">
                  50 Cartas Legales
                </span>
              </div>
              <h2 className="text-xl font-cinzel font-bold text-amber-100">
                Generador de Mazos Aleatorios
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Description */}
        <p className="text-xs text-neutral-300 leading-relaxed">
          Crea al instante un mazo completo de <strong className="text-amber-300">50 cartas</strong> balanceado con la estructura oficial del juego: <strong className="text-amber-300">12 a 15 Oros</strong>, curva de aliados óptima, talismanes de respuesta/anulación, armas equipables y tótems de apoyo.
        </p>

        {/* Configuration Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-neutral-950/60 p-3.5 rounded-xl border border-neutral-800/80">
          {/* 1. Archetype Picker */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-cinzel font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
              <span>🎭</span> Arquetipo / Temática:
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {[
                { id: 'random', label: '🎲 Aleatorio', desc: 'Sorpresa total' },
                { id: 'Caballero', label: '🛡️ Caballeros', desc: 'Armas y combate' },
                { id: 'Dragón', label: '🐉 Dragones', desc: 'Poder y daño alto' },
                { id: 'Faerie', label: '🧚 Faeries', desc: 'Magia y evasión' },
                { id: 'Control', label: '🗿 Control', desc: 'Tótems y aguante' },
                { id: 'Equilibrado', label: '⚖️ D.A.R.', desc: 'Multirracial' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    soundFx.playCardFlick();
                    setSelectedArchetype(opt.id as any);
                  }}
                  className={`p-2 rounded-lg text-left transition-all border cursor-pointer ${
                    selectedArchetype === opt.id
                      ? 'bg-amber-600/30 border-amber-500 text-amber-100 shadow-sm ring-1 ring-amber-500/40'
                      : 'bg-neutral-900 hover:bg-neutral-800/80 border-neutral-800 text-neutral-300'
                  }`}
                >
                  <div className="font-cinzel font-bold text-xs">{opt.label}</div>
                  <div className="text-[10px] text-neutral-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Gold Structure Picker */}
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-[11px] font-cinzel font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                <span>🪙</span> Reserva de Oros (12 a 15):
              </label>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {[
                  { val: 'auto', label: '🎲 Auto (13-14)', note: 'Recomendado' },
                  { val: 12, label: '12 Oros', note: 'Agresivo' },
                  { val: 13, label: '13 Oros', note: 'Equilibrado' },
                  { val: 14, label: '14 Oros', note: 'Consistente' },
                  { val: 15, label: '15 Oros', note: 'Control Alto' },
                ].map((g) => (
                  <button
                    key={String(g.val)}
                    onClick={() => {
                      soundFx.playCardFlick();
                      setSelectedGoldCount(g.val as any);
                    }}
                    className={`p-2 rounded-lg text-center transition-all border cursor-pointer ${
                      selectedGoldCount === g.val
                        ? 'bg-amber-600/30 border-amber-500 text-amber-100 ring-1 ring-amber-500/40 font-bold'
                        : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-300'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{g.label}</div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">{g.note}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom or suggested deck name */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-cinzel font-bold text-neutral-300 uppercase tracking-wider">
                  Nombre del Mazo:
                </label>
                <button
                  type="button"
                  onClick={handleGenerateName}
                  className="text-[10px] text-amber-400 hover:text-amber-200 underline cursor-pointer"
                >
                  🎲 Generar Nombre
                </button>
              </div>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Nombre temático aleatorio..."
                className="w-full px-3 py-2 rounded-lg bg-neutral-900 border border-neutral-700 text-amber-200 text-xs font-cinzel focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </div>

        {/* Projected Structure preview badge row */}
        <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-cinzel text-neutral-400 text-[11px] font-semibold">
            Estructura Reglamentaria Garantizada:
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-700 text-[11px] font-mono">
              🪙 {selectedGoldCount === 'auto' ? '13-14' : selectedGoldCount} Oros
            </span>
            <span className="px-2 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-700 text-[11px] font-mono">
              ⚔️ 22-26 Aliados
            </span>
            <span className="px-2 py-0.5 rounded bg-fuchsia-950/80 text-fuchsia-300 border border-fuchsia-700 text-[11px] font-mono">
              🔮 6-9 Talismanes
            </span>
            <span className="px-2 py-0.5 rounded bg-orange-950/80 text-orange-300 border border-orange-700 text-[11px] font-mono">
              🗡️ 2-4 Armas
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700 text-[11px] font-mono">
              🗿 2-4 Tótems
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 text-[11px] font-cinzel font-bold">
              ✓ 50 Cartas
            </span>
          </div>
        </div>

        {/* Generate Primary Button */}
        {!lastGenerated ? (
          <button
            onClick={handleExecuteGeneration}
            disabled={isGenerating}
            className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-400 active:scale-[0.99] text-white font-cinzel font-bold text-sm shadow-xl shadow-amber-950/50 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
          >
            <span>🎲</span>
            <span>{isGenerating ? 'Invocando mazo equilibrado...' : '¡Generar Mazo Aleatorio (50 Cartas)!'}</span>
          </button>
        ) : (
          /* Result Card Presentation */
          <div className="p-4 rounded-xl bg-gradient-to-br from-amber-950/40 via-neutral-900 to-neutral-900 border border-amber-500/60 shadow-xl flex flex-col gap-3 animate-in zoom-in-95">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-cinzel font-bold text-amber-500 uppercase tracking-wider">
                    ¡Mazo Generado con Éxito!
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 text-[10px] font-mono font-bold">
                    Guardado en "Mis Mazos"
                  </span>
                </div>
                <h3 className="text-lg font-cinzel font-bold text-amber-100 mt-0.5">
                  {lastGenerated.deck.name}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleExecuteGeneration}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-xs font-cinzel font-bold border border-amber-600/40 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Generar otra combinación aleatoria"
                >
                  <span>🔄</span> Probar Otro
                </button>
              </div>
            </div>

            {/* Detailed Stats Row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
              <div className="p-2 rounded-lg bg-neutral-950 border border-neutral-800">
                <div className="text-[10px] text-neutral-400 font-cinzel">Total Cartas</div>
                <div className="text-amber-300 font-mono font-bold text-sm">
                  {lastGenerated.stats.totalCards}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-neutral-950 border border-neutral-800">
                <div className="text-[10px] text-amber-400 font-cinzel">Oros</div>
                <div className="text-amber-200 font-mono font-bold text-sm">
                  {lastGenerated.stats.goldCount} 🪙
                </div>
              </div>
              <div className="p-2 rounded-lg bg-neutral-950 border border-neutral-800">
                <div className="text-[10px] text-indigo-400 font-cinzel">Aliados</div>
                <div className="text-indigo-200 font-mono font-bold text-sm">
                  {lastGenerated.stats.allyCount} ⚔️
                </div>
              </div>
              <div className="p-2 rounded-lg bg-neutral-950 border border-neutral-800">
                <div className="text-[10px] text-fuchsia-400 font-cinzel">Talismanes</div>
                <div className="text-fuchsia-200 font-mono font-bold text-sm">
                  {lastGenerated.stats.talismanCount} 🔮
                </div>
              </div>
              <div className="p-2 rounded-lg bg-neutral-950 border border-neutral-800 col-span-2 sm:col-span-1">
                <div className="text-[10px] text-orange-400 font-cinzel">Armas / Tótems</div>
                <div className="text-orange-200 font-mono font-bold text-sm">
                  {lastGenerated.stats.weaponCount} 🗡️ / {lastGenerated.stats.totemCount} 🗿
                </div>
              </div>
            </div>

            {/* Curve & Averages */}
            <div className="flex flex-wrap items-center justify-between text-xs text-neutral-300 px-2 py-1.5 rounded-lg bg-neutral-950/70 border border-neutral-800 gap-2">
              <div className="flex items-center gap-3">
                <span>Coste Prom: <strong className="text-amber-400 font-mono">{lastGenerated.stats.avgCost} 🪙</strong></span>
                <span>·</span>
                <span>Fuerza Prom: <strong className="text-red-400 font-mono">{lastGenerated.stats.avgStrength} 🛡️</strong></span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-400">
                <span>Curva:</span>
                <span className="px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-200">Coste 1: {lastGenerated.stats.curve.cost1}</span>
                <span className="px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-200">Coste 2: {lastGenerated.stats.curve.cost2}</span>
                <span className="px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-200">Coste 3: {lastGenerated.stats.curve.cost3}</span>
                <span className="px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-200">Coste 4+: {lastGenerated.stats.curve.cost4Plus}</span>
              </div>
            </div>

            {/* Actions for generated deck */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-neutral-800">
              <button
                onClick={handleUseForPlayer}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-cinzel font-bold text-xs shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>🛡️</span> Equipar en Constructor
              </button>

              {onStartDuelDirectly && (
                <button
                  onClick={handlePlayDirectly}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-cinzel font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>⚔️</span> ¡Iniciar Duelo Ya!
                </button>
              )}

              {onApplyDeckToCpu && (
                <button
                  onClick={handleUseForCpu}
                  className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-700/80 text-red-200 font-cinzel font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>🤖</span> Asignar a Rival (CPU)
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
