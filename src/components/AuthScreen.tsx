import React, { useState, useMemo, useEffect } from 'react';
import {
  StarterRace,
  STARTER_RACE_INFO,
  PACK_COST_POINTS,
  WIN_REWARD_POINTS,
  LOSS_REWARD_POINTS,
  buildStarterRaceDeck,
} from '../utils/progression';
import { loginAccount, registerAccount, checkHasAccountsApi } from '../services/userApi';
import { PublicUserProfile } from '../server/userStore';
import { soundFx } from '../utils/soundFx';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: PublicUserProfile) => void;
  customImageMap?: Record<number, string>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  customImageMap = {},
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [starterRace, setStarterRace] = useState<StarterRace>('Caballero');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    checkHasAccountsApi().then((res) => {
      if (active && res.success && res.hasAccounts) {
        setMode('login');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const starterPreview = useMemo(() => {
    const deck = buildStarterRaceDeck(starterRace);
    const allies = deck.filter((c) => c.type === 'Aliado').length;
    const golds = deck.filter((c) => c.type === 'Oro').length;
    const support = deck.length - allies - golds;
    const featured = Array.from(
      new Map(deck.filter((c) => c.type === 'Aliado').map((c) => [c.number, c])).values()
    ).slice(0, 4);
    return { total: deck.length, allies, golds, support, featured };
  }, [starterRace]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await registerAccount({ username, password, starterRace })
          : await loginAccount({ username, password });

      if (!res.success || !res.token || !res.user) {
        setError(res.error || 'No se pudo iniciar sesión.');
        return;
      }

      soundFx.playVictory();
      onAuthenticated(res.token, res.user);
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-center px-4 py-10">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Game Intro & Economy Briefing */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <p className="text-xs font-cinzel font-bold uppercase tracking-widest text-amber-500">
              Espada Sagrada · Primera Edición
            </p>
            <h1 className="text-3xl sm:text-4xl font-cinzel font-black text-amber-100 tracking-wide mt-2">
              Mitos y Leyendas
            </h1>
            <p className="text-sm text-neutral-300 mt-3 leading-relaxed">
              Crea tu sesión de duelista para comenzar con un Mazo Básico de 50 cartas de la raza que elijas.
              Desbloquea el resto de las 236 cartas comprando sobres con puntos de combate o apostando cartas en línea.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-4">
            <h2 className="text-xs font-cinzel font-bold uppercase tracking-wider text-amber-300">
              Sistema de Progresión y Sobres
            </h2>
            <div className="space-y-3 text-xs text-neutral-300">
              <div className="flex items-start justify-between gap-3 border-b border-neutral-800/80 pb-2.5">
                <span className="text-neutral-400">Regalo de Bienvenida</span>
                <span className="font-semibold text-emerald-400 text-right">
                  Mazo de 50 cartas + 2 Sobres Gratis
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-neutral-800/80 pb-2.5">
                <span className="text-neutral-400">Sobre Cada 2 Días</span>
                <span className="font-semibold text-amber-200 text-right">
                  1 Sobre gratis cada 48h (no acumulable)
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-neutral-800/80 pb-2.5">
                <span className="text-neutral-400">Campañas y Logros</span>
                <span className="font-semibold text-amber-300 text-right">
                  15 combates progresivos + puntos extra
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-neutral-800/80 pb-2.5">
                <span className="text-neutral-400">Sobre de 5 Cartas</span>
                <span className="font-semibold text-amber-300 text-right tabular-nums">
                  {PACK_COST_POINTS} Pts (+{WIN_REWARD_POINTS} Vict. / +{LOSS_REWARD_POINTS} Derr.)
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-neutral-400">Apuesta Online (PvP)</span>
                <span className="font-semibold text-sky-300 text-right">
                  Apuesta 1 carta · El ganador se lleva ambas
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Session Form + Starter Race Selection */}
        <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-950 border border-neutral-800 mb-6">
            <button
              type="button"
              onClick={() => {
                soundFx.playCardFlick();
                setMode('register');
                setError(null);
              }}
              className={`py-2.5 rounded-lg text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-amber-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Crear Nueva Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                soundFx.playCardFlick();
                setMode('login');
                setError(null);
              }}
              className={`py-2.5 rounded-lg text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-amber-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Iniciar Sesión
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-cinzel font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                  Nombre de Usuario
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej: SirArthur"
                  minLength={3}
                  maxLength={24}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-950 border border-neutral-700 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-cinzel font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                  Contraseña
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  minLength={4}
                  maxLength={64}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-950 border border-neutral-700 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div className="space-y-3 pt-2 border-t border-neutral-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-cinzel font-bold uppercase tracking-wider text-amber-300">
                    Elige tu Raza Inicial (Mazo Básico de 50 Cartas)
                  </label>
                  <span className="text-[11px] text-neutral-400 tabular-nums">
                    {starterPreview.allies} Aliados · {starterPreview.golds} Oros · {starterPreview.support} Apoyo
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {STARTER_RACE_INFO.map((item) => {
                    const selected = starterRace === item.race;
                    return (
                      <button
                        key={item.race}
                        type="button"
                        onClick={() => {
                          soundFx.playCardFlick();
                          setStarterRace(item.race);
                        }}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          selected
                            ? 'bg-amber-950/40 border-amber-500 ring-1 ring-amber-500/40'
                            : 'bg-neutral-950 border-neutral-800 hover:border-neutral-600'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xl">{item.emblem}</span>
                          <span
                            className={`text-[10px] font-cinzel font-bold uppercase ${
                              selected ? 'text-amber-300' : 'text-neutral-500'
                            }`}
                          >
                            {selected ? 'Seleccionada' : 'Elegir'}
                          </span>
                        </div>
                        <div className="text-sm font-cinzel font-bold text-white">
                          {item.race}
                        </div>
                        <p className="text-[11px] text-neutral-400 mt-1 leading-snug">
                          {item.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Featured cards included in selected starter race */}
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <div className="text-[11px] font-cinzel font-bold text-neutral-300 mb-2">
                    Aliados iniciales incluidos en el Mazo Básico {starterRace}:
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {starterPreview.featured.map((c) => (
                      <div
                        key={c.number}
                        className="flex items-center gap-2 p-1.5 rounded-lg bg-neutral-900 border border-neutral-800"
                      >
                        <img
                          src={customImageMap[c.number] || c.imageUrl || '/cards/basic_oro.png'}
                          alt={c.name}
                          className="w-8 h-10 object-cover rounded shrink-0 border border-neutral-700"
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-amber-100 truncate">
                            {c.name}
                          </div>
                          <div className="text-[10px] text-neutral-400 tabular-nums">
                            {c.cost} Oro · {c.strength} F
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200">
                ⚠️ {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-cinzel font-bold text-sm uppercase tracking-wider transition-colors shadow-lg cursor-pointer"
            >
              {loading
                ? 'Conectando...'
                : mode === 'register'
                ? `Comenzar con Mazo Básico ${starterRace}`
                : 'Entrar a mi Sesión'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
