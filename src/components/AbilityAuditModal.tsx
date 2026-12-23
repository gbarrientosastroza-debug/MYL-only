import React, { useState, useMemo } from 'react';
import { CardData, CardType } from '../types/card';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import { auditAllCanonicalCards, CardAuditItem } from '../services/cardAbilityAuditor';
import { MythosCard } from './MythosCard';

interface AbilityAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInspectCard?: (card: any) => void;
}

export const AbilityAuditModal: React.FC<AbilityAuditModalProps> = ({
  isOpen,
  onClose,
  onInspectCard,
}) => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'NOT_EXECUTED' | 'EXECUTED' | 'VANILLA'>('NOT_EXECUTED');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const { records, summary } = useMemo(() => auditAllCanonicalCards(), []);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      // Status filter
      if (filterStatus === 'NOT_EXECUTED' && r.status !== 'PENDIENTE_NO_EJECUTADA') return false;
      if (filterStatus === 'EXECUTED' && (r.status === 'PENDIENTE_NO_EJECUTADA' || r.isVanilla)) return false;
      if (filterStatus === 'VANILLA' && !r.isVanilla) return false;

      // Type filter
      if (filterType !== 'ALL' && r.type !== filterType) return false;

      // Search filter
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = r.name.toLowerCase().includes(query);
        const matchesAbility = (r.ability || '').toLowerCase().includes(query);
        const matchesNumber = r.number.toString().includes(query);
        if (!matchesName && !matchesAbility && !matchesNumber) return false;
      }

      return true;
    });
  }, [records, filterStatus, filterType, searchTerm]);

  if (!isOpen) return null;

  const handleCopySummary = () => {
    const notExecutedList = records
      .filter((r) => r.status === 'PENDIENTE_NO_EJECUTADA')
      .map((r) => `• [#${r.number}] ${r.name} (${r.type}): "${r.ability}"`)
      .join('\n');

    const text = `=== AUDITORÍA OFICIAL DE HABILIDADES MITOS Y LEYENDAS (D.A.R. 1.0) ===\nTotal Cartas Canónicas: ${summary.totalCards}\nCartas con Habilidad: ${summary.withAbilityCards}\nImplementadas y Ejecutadas: ${summary.executedCount + summary.passiveContinuousCount} (${summary.executedPercentage}%)\nPendientes / No Ejecutadas: ${summary.notExecutedCount}\nCartas Básicas Vanilla: ${summary.vanillaCards}\n\n--- LISTA DE CARTAS NO EJECUTADAS (${summary.notExecutedCount}) ---\n${notExecutedList}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl bg-neutral-900 border-2 border-amber-600/70 rounded-2xl shadow-[0_0_50px_rgba(217,119,6,0.3)] flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-neutral-800 bg-neutral-950/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-600 to-amber-700 flex items-center justify-center text-xl shadow-lg shadow-amber-950">
              🔍
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-cinzel font-bold text-amber-500 tracking-widest">
                  Control de Calidad D.A.R. 1.0
                </span>
                <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 font-mono text-[10px] font-bold border border-amber-600/40">
                  {summary.totalCards} Cartas
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-cinzel font-black text-amber-100 flex items-center gap-2">
                Auditoría de Ejecución de Habilidades
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopySummary}
              className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-600/40 text-xs font-cinzel font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
              title="Copiar reporte completo al portapapeles"
            >
              <span>📋</span>
              <span>{copied ? '¡Copiado!' : 'Copiar Reporte'}</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Cerrar modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Metric Badges Banner */}
        <div className="p-3 bg-neutral-950/60 border-b border-neutral-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-mono">
          <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col">
            <span className="text-[10px] text-neutral-400 font-sans">Totalmente Ejecutadas</span>
            <span className="text-emerald-400 font-bold text-base">
              {summary.executedCount} <span className="text-[11px] text-neutral-500 font-normal">cartas</span>
            </span>
          </div>

          <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col">
            <span className="text-[10px] text-neutral-400 font-sans">Auras / Pasivas Continuas</span>
            <span className="text-amber-400 font-bold text-base">
              {summary.passiveContinuousCount} <span className="text-[11px] text-neutral-500 font-normal">cartas</span>
            </span>
          </div>

          <div className="p-2 rounded-xl bg-neutral-900 border border-rose-900/50 flex flex-col bg-rose-950/20">
            <span className="text-[10px] text-rose-300 font-sans font-bold">No Ejecutadas (Pendientes)</span>
            <span className="text-rose-400 font-bold text-base">
              {summary.notExecutedCount} <span className="text-[11px] text-neutral-500 font-normal">cartas</span>
            </span>
          </div>

          <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col">
            <span className="text-[10px] text-neutral-400 font-sans">Cobertura del Motor</span>
            <span className="text-amber-300 font-bold text-base">
              {summary.executedPercentage}% <span className="text-[10px] text-emerald-400">({summary.executedCount + summary.passiveContinuousCount}/{summary.totalCards})</span>
            </span>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="p-3 bg-neutral-900 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2.5">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setFilterStatus('NOT_EXECUTED')}
              className={`px-3 py-1 rounded-lg text-xs font-cinzel font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'NOT_EXECUTED'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-950'
                  : 'bg-neutral-800 hover:bg-neutral-700 text-rose-300'
              }`}
            >
              <span>❌</span>
              <span>No Ejecutadas ({summary.notExecutedCount})</span>
            </button>

            <button
              onClick={() => setFilterStatus('EXECUTED')}
              className={`px-3 py-1 rounded-lg text-xs font-cinzel font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'EXECUTED'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
                  : 'bg-neutral-800 hover:bg-neutral-700 text-emerald-300'
              }`}
            >
              <span>✅</span>
              <span>Ejecutadas ({summary.executedCount + summary.passiveContinuousCount})</span>
            </button>

            <button
              onClick={() => setFilterStatus('VANILLA')}
              className={`px-3 py-1 rounded-lg text-xs font-cinzel font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'VANILLA'
                  ? 'bg-amber-600 text-white shadow-md shadow-amber-950'
                  : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
              }`}
            >
              <span>⚪</span>
              <span>Básicas Vanilla ({summary.vanillaCards})</span>
            </button>

            <button
              onClick={() => setFilterStatus('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-cinzel font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'ALL'
                  ? 'bg-amber-700 text-white shadow-md shadow-amber-950'
                  : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-400'
              }`}
            >
              <span>Todas ({summary.totalCards})</span>
            </button>
          </div>

          {/* Type Select & Search Box */}
          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1 text-xs text-neutral-200 focus:outline-none focus:border-amber-500 font-cinzel cursor-pointer"
            >
              <option value="ALL">Todos los Tipos</option>
              <option value="Aliado">Aliados</option>
              <option value="Talismán">Talismanes</option>
              <option value="Tótem">Tótems</option>
              <option value="Arma">Armas</option>
              <option value="Oro">Oros</option>
            </select>

            <div className="relative">
              <input
                type="text"
                placeholder="Buscar carta o habilidad..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-48 sm:w-60 bg-neutral-950 border border-neutral-700 rounded-lg pl-7 pr-2.5 py-1 text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-amber-500"
              />
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-500 text-xs">
                🔍
              </span>
            </div>
          </div>
        </div>

        {/* Cards List Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-neutral-950/50">
          {filteredRecords.length === 0 ? (
            <div className="text-center py-12 text-neutral-500 text-sm italic">
              No se encontraron cartas que coincidan con los filtros seleccionados.
            </div>
          ) : (
            filteredRecords.map((item) => {
              const isPending = item.status === 'PENDIENTE_NO_EJECUTADA';
              const isPassive = item.status === 'CONTINUA_PASIVA';

              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                    isPending
                      ? 'bg-rose-950/20 border-rose-800/40 hover:border-rose-600/80'
                      : isPassive
                      ? 'bg-amber-950/20 border-amber-700/40 hover:border-amber-500/80'
                      : 'bg-neutral-900 border-neutral-800 hover:border-emerald-600/60'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {/* Number Badge */}
                    <div className="w-9 h-9 rounded-lg bg-black/80 border border-neutral-700 flex flex-col items-center justify-center shrink-0">
                      <span className="text-[8.5px] font-mono text-neutral-400">#</span>
                      <span className="text-xs font-mono font-bold text-amber-300 leading-none">
                        {item.number}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-cinzel font-bold text-amber-100 text-sm">
                          {item.name}
                        </h4>

                        <span className="px-1.5 py-0.2 rounded bg-neutral-800 text-[10px] font-cinzel text-neutral-300 border border-neutral-700">
                          {item.type} {item.race && item.race !== 'Sin Raza' ? `· ${item.race}` : ''}
                        </span>

                        <span className="px-1.5 py-0.2 rounded bg-black text-[10px] font-mono text-amber-400 border border-amber-600/40">
                          {item.cost} 🪙
                        </span>

                        {typeof item.strength === 'number' && item.strength > 0 && (
                          <span className="px-1.5 py-0.2 rounded bg-black text-[10px] font-mono text-red-400 border border-red-600/40 font-bold">
                            ⚔️ {item.strength} F
                          </span>
                        )}

                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-cinzel font-bold border ${
                            isPending
                              ? 'bg-rose-950/80 text-rose-300 border-rose-600'
                              : isPassive
                              ? 'bg-amber-950/80 text-amber-300 border-amber-600'
                              : 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                      </div>

                      {/* Ability Text */}
                      <p className="text-xs text-neutral-300 mt-1 italic font-sans leading-relaxed">
                        "{item.ability}"
                      </p>

                      {/* Technical Detail */}
                      <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[11px]">
                        <span className="text-amber-500 font-semibold font-cinzel flex items-center gap-1">
                          <span>⚙️</span> {item.subsystem}
                        </span>
                        <span className="text-neutral-500">·</span>
                        <span className="text-neutral-400 font-sans">
                          {item.executionDetail}
                        </span>
                        <span className="text-neutral-500">·</span>
                        <span className="text-neutral-500 font-mono text-[10px]">
                          {item.darRuleReference}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions on card */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {onInspectCard && (
                      <button
                        onClick={() => {
                          const canonical = CANONICAL_CARDS.find((c: CardData) => c.number === item.number);
                          if (canonical) onInspectCard(canonical);
                        }}
                        className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-[11px] font-cinzel font-medium border border-neutral-700 transition-colors cursor-pointer"
                        title="Ver carta en 3D"
                      >
                        🔍 Ver Carta
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-neutral-800 bg-neutral-950 flex items-center justify-between text-xs text-neutral-400">
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span>Mostrando <strong>{filteredRecords.length}</strong> de {summary.totalCards} cartas</span>
            <span>·</span>
            <span className="text-rose-400 font-bold">{summary.notExecutedCount} sin programar</span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-white font-cinzel font-bold transition-colors cursor-pointer"
          >
            Cerrar Auditoría
          </button>
        </div>
      </div>
    </div>
  );
};
