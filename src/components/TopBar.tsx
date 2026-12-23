import React from 'react';
import { soundFx } from '../utils/soundFx';
import { PublicUserProfile } from '../server/userStore';

import { PERIODIC_PACK_INTERVAL_MS } from '../utils/progression';

export type AppView = 'catalog' | 'generator' | 'deck' | 'shop' | 'campaigns' | 'duel' | 'abilities' | 'multiplayer';

interface TopBarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  cardsCount: number;
  onOpenRules?: () => void;
  user?: PublicUserProfile | null;
  onLogout?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  overlayMode?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentView,
  onNavigate,
  onOpenRules,
  user,
  onLogout,
  isCollapsed = false,
  onToggleCollapse,
  overlayMode = false,
}) => {
  const [soundEnabled, setSoundEnabled] = React.useState(soundFx.enabled);
  const freeWelcomeCount = user?.freePacksAvailable || 0;
  const periodicReady = Boolean(
    user &&
      Date.now() - (user.lastPeriodicPackClaimAt || user.createdAt) >= PERIODIC_PACK_INTERVAL_MS
  );
  const totalFreePacksReady = freeWelcomeCount + (periodicReady ? 1 : 0);

  const toggleSound = () => {
    soundFx.enabled = !soundFx.enabled;
    setSoundEnabled(soundFx.enabled);
    if (soundFx.enabled) {
      soundFx.playGoldClink();
    }
  };

  if (isCollapsed && onToggleCollapse) {
    return (
      <button
        type="button"
        onClick={() => {
          soundFx.playCardFlick();
          onToggleCollapse();
        }}
        className="fixed top-1 left-2 z-50 h-7 px-2.5 rounded-lg bg-neutral-900/95 hover:bg-neutral-800 border border-amber-500/45 text-amber-300 hover:text-amber-200 text-[11px] font-cinzel font-bold shadow-xl backdrop-blur-md flex items-center gap-1.5 transition-colors cursor-pointer"
        title="Desplegar menú principal de navegación"
      >
        <span>☰</span>
        <span>Menú</span>
        <span className="text-[9px] text-amber-400/90">▾</span>
      </button>
    );
  }

  return (
    <>
      {overlayMode && onToggleCollapse && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px]"
          onClick={onToggleCollapse}
        />
      )}

      <header
        className={`${
          overlayMode ? 'fixed top-0 inset-x-0 z-50 shadow-2xl' : 'sticky top-0 z-40'
        } w-full bg-neutral-950/95 border-b border-neutral-800 backdrop-blur-md`}
      >
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Single text element wordmark */}
          <button
            onClick={() => {
              soundFx.playCardFlick();
              onNavigate('catalog');
            }}
            className="text-base md:text-lg font-cinzel font-black tracking-wider text-amber-200 hover:text-amber-100 transition-colors uppercase whitespace-nowrap shrink-0 cursor-pointer"
          >
            Mitos & Leyendas
          </button>

          {/* Zone 2: Clean navigation links */}
          <nav className="flex items-center gap-4 lg:gap-5 text-xs lg:text-sm font-medium text-neutral-300 overflow-x-auto no-scrollbar">
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onNavigate('catalog');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'catalog'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'hover:text-white'
              }`}
            >
              Catálogo
            </button>
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onNavigate('deck');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'deck'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'hover:text-white'
              }`}
            >
              Mazo Castillo
            </button>
            <button
              onClick={() => {
                soundFx.playGoldClink();
                onNavigate('shop');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'shop'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'text-amber-200 hover:text-white'
              }`}
              title="Tienda de Sobres, Tapetes y Micas"
            >
              Tienda{totalFreePacksReady > 0 ? ` (${totalFreePacksReady} Gratis)` : ''}
            </button>
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onNavigate('campaigns');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'campaigns'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'hover:text-white'
              }`}
            >
              Campañas
            </button>
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onNavigate('duel');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'duel'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'hover:text-white'
              }`}
            >
              Duelo Solo (IA)
            </button>
            <button
              onClick={() => {
                soundFx.playSummon();
                onNavigate('multiplayer');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'multiplayer'
                  ? 'text-emerald-400 font-semibold underline underline-offset-8 decoration-emerald-500'
                  : 'text-emerald-300 hover:text-emerald-200 font-semibold'
              }`}
            >
              Online (PvP)
            </button>
            <button
              onClick={() => {
                soundFx.playCardFlick();
                onNavigate('abilities');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'abilities'
                  ? 'text-amber-400 font-semibold underline underline-offset-8 decoration-amber-500'
                  : 'hover:text-white'
              }`}
              title="Motor de Análisis de Habilidades de las 236 cartas D.A.R. 1.0"
            >
              Habilidades
            </button>
          </nav>

          {/* Zone 3: Session & utility controls */}
          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                onClick={() => {
                  soundFx.playGoldClink();
                  onNavigate('shop');
                }}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-amber-500/40 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Ir a Tienda de Sobres"
              >
                <span className="text-neutral-300 font-semibold">{user.username}</span>
                <span className="text-neutral-600">·</span>
                <span className="text-amber-300 font-mono font-bold tabular-nums">{user.points} Pts</span>
              </button>
            )}

            {onOpenRules && (
              <button
                onClick={() => {
                  soundFx.playCardFlick();
                  onOpenRules();
                }}
                className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-amber-300 hover:text-amber-200 text-xs font-cinzel font-semibold border border-amber-600/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Ver Documento Actualizado de Reglas (D.A.R. 1.0)"
              >
                Reglas D.A.R.
              </button>
            )}

            <button
              onClick={toggleSound}
              className="p-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs transition-colors shrink-0 cursor-pointer"
              title={soundEnabled ? 'Sonido activado' : 'Sonido silenciado'}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>

            {user && onLogout && (
              <button
                onClick={onLogout}
                className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cerrar Sesión
              </button>
            )}

            {onToggleCollapse && (
              <button
                type="button"
                onClick={() => {
                  soundFx.playCardFlick();
                  onToggleCollapse();
                }}
                className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-amber-300 border border-neutral-700 text-xs font-cinzel font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Ocultar menú superior para ganar espacio"
              >
                ▲
              </button>
            )}
          </div>
        </div>
      </header>
    </>
  );
};
