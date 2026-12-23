import React, { useState, useEffect } from 'react';
import { CardData } from '../types/card';
import { PublicUserProfile } from '../server/userStore';
import {
  PACK_COST_POINTS,
  WIN_REWARD_POINTS,
  LOSS_REWARD_POINTS,
  CARDS_PER_PACK,
  PERIODIC_PACK_INTERVAL_MS,
  RARITY_DROP_INFO,
} from '../utils/progression';
import {
  buyBoosterPackApi,
  claimFreeStarterPackApi,
  claimPeriodicPackApi,
  buyCosmeticApi,
  equipCosmeticApi,
} from '../services/userApi';
import { MythosCard } from './MythosCard';
import { CANONICAL_CARDS } from '../data/canonicalCards';
import { BoosterPackOpeningModal, PackChoiceResult } from './BoosterPackOpeningModal';
import { soundFx } from '../utils/soundFx';
import {
  CosmeticKind,
  PLAYMAT_CATALOG,
  CARD_BACK_CATALOG,
  INITIAL_GOLD_CATALOG,
  getPlaymatById,
  getCardBackById,
  getInitialGoldById,
} from '../utils/cosmetics';
import { getPlaymatImageUrl, getCardBackImageUrl } from '../utils/cosmeticsAssets';

const BOOSTER_PACK_IMAGE_URL = '/assets/aistudio/SobredisenoEspadaSagrada_1_1024x1024_2x_70e64093.webp';

interface BoosterShopViewProps {
  authToken: string;
  user: PublicUserProfile;
  customImageMap: Record<number, string>;
  onUserUpdated: (user: PublicUserProfile) => void;
  onGoToDeckBuilder: () => void;
  onGoToDuel: () => void;
  onGoToCampaigns: () => void;
  onSelectCard: (card: CardData) => void;
}

function formatCountdown(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

export const BoosterShopView: React.FC<BoosterShopViewProps> = ({
  authToken,
  user,
  customImageMap,
  onUserUpdated,
  onGoToDeckBuilder,
  onGoToDuel,
  onGoToCampaigns,
  onSelectCard,
}) => {
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pulledCards, setPulledCards] = useState<CardData[] | null>(() => {
    if (!user.lastPackPull?.cardNumbers?.length) return null;
    const restored = user.lastPackPull.cardNumbers
      .map((num): CardData | null => {
        const card = CANONICAL_CARDS.find((c) => c.number === num);
        if (!card) return null;
        return {
          ...card,
          imageUrl: customImageMap[card.number] || card.imageUrl,
        };
      })
      .filter((c): c is CardData => c !== null);
    return restored.length > 0 ? restored : null;
  });
  const [newCardNumbers, setNewCardNumbers] = useState<number[]>(
    () => user.lastPackPull?.newCardNumbers || []
  );
  const [lastPackSourceLabel, setLastPackSourceLabel] = useState<string>(
    () => user.lastPackPull?.sourceLabel || ''
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeOpeningMode, setActiveOpeningMode] = useState<'points' | 'free' | 'periodic' | null>(
    null
  );
  const [shopTab, setShopTab] = useState<'packs' | 'playmats' | 'cardBacks' | 'initialGolds'>('packs');
  const [cosmeticBusyId, setCosmeticBusyId] = useState<string | null>(null);
  const [cosmeticFeedback, setCosmeticFeedback] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const progressPct = Math.min(100, Math.round((user.points / PACK_COST_POINTS) * 100));
  const pointsMissing = Math.max(0, PACK_COST_POINTS - user.points);
  const winsNeeded = Math.ceil(pointsMissing / WIN_REWARD_POINTS);
  const lossesNeeded = Math.ceil(pointsMissing / LOSS_REWARD_POINTS);
  const totalUniqueOwned = Object.keys(user.collection).length;
  const totalCopiesOwned = Object.values(user.collection).reduce((acc, n) => acc + n, 0);

  const lastClaim = user.lastPeriodicPackClaimAt || user.createdAt;
  const elapsedSincePeriodic = Math.max(0, nowMs - lastClaim);
  const periodicRemainingMs = Math.max(0, PERIODIC_PACK_INTERVAL_MS - elapsedSincePeriodic);
  const periodicPackReady = periodicRemainingMs === 0;
  const periodicProgressPct = Math.min(
    100,
    Math.round((elapsedSincePeriodic / PERIODIC_PACK_INTERVAL_MS) * 100)
  );

  const handleOpenPack = (mode: 'points' | 'free' | 'periodic') => {
    if (buying) return;
    if (mode === 'points' && user.points < PACK_COST_POINTS) return;
    if (mode === 'free' && user.freePacksAvailable < 1) return;
    if (mode === 'periodic' && !periodicPackReady) return;

    soundFx.playCardFlick();
    setError(null);
    setActiveOpeningMode(mode);
  };

  const executePickPack = async (): Promise<PackChoiceResult> => {
    const mode = activeOpeningMode;
    if (!mode || buying) {
      return { ok: false, error: 'No hay un sobre activo seleccionado.' };
    }

    setBuying(true);
    setError(null);
    try {
      const res =
        mode === 'free'
          ? await claimFreeStarterPackApi(authToken)
          : mode === 'periodic'
          ? await claimPeriodicPackApi(authToken)
          : await buyBoosterPackApi(authToken);

      if (!res.success || !res.user || !res.pulledCards) {
        const msg = res.error || 'No se pudo abrir el sobre.';
        setError(msg);
        return { ok: false, error: msg };
      }

      const hydrated = res.pulledCards.map((c) => ({
        ...c,
        imageUrl: customImageMap[c.number] || c.imageUrl,
      }));
      setPulledCards(hydrated);
      setNewCardNumbers(res.newCardNumbers || []);
      setLastPackSourceLabel(
        mode === 'free'
          ? 'Sobre Gratis de Bienvenida'
          : mode === 'periodic'
          ? 'Sobre Gratis Cada 2 Días'
          : `Sobre Comprado (${PACK_COST_POINTS} Puntos)`
      );
      onUserUpdated(res.user);
      return {
        ok: true,
        cards: hydrated,
        newCardNumbers: res.newCardNumbers || [],
      };
    } catch {
      const msg = 'Error de conexión al abrir el sobre.';
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setBuying(false);
    }
  };

  const getRarityFrameClass = (rarity: string) => {
    if (rarity === 'Ultra Real') return 'border-amber-400 bg-amber-950/30';
    if (rarity === 'Real') return 'border-yellow-500/70 bg-yellow-950/20';
    if (rarity === 'Cortesano') return 'border-red-500/60 bg-red-950/20';
    return 'border-neutral-700 bg-neutral-950/70';
  };

  const handleBuyCosmetic = async (kind: CosmeticKind, itemId: string) => {
    if (cosmeticBusyId) return;
    setCosmeticBusyId(`${kind}:${itemId}`);
    setError(null);
    setCosmeticFeedback(null);
    try {
      const res = await buyCosmeticApi(authToken, kind, itemId);
      if (!res.success || !res.user) {
        setError(res.error || 'No se pudo completar la compra.');
        return;
      }
      soundFx.playGoldClink();
      onUserUpdated(res.user);
      setCosmeticFeedback(`Adquiriste y equipaste "${res.itemName}".`);
    } catch {
      setError('Error de conexión al comprar el artículo.');
    } finally {
      setCosmeticBusyId(null);
    }
  };

  const handleEquipCosmetic = async (kind: CosmeticKind, itemId: string) => {
    if (cosmeticBusyId) return;
    setCosmeticBusyId(`${kind}:${itemId}`);
    setError(null);
    setCosmeticFeedback(null);
    try {
      const res = await equipCosmeticApi(authToken, kind, itemId);
      if (!res.success || !res.user) {
        setError(res.error || 'No se pudo equipar el artículo.');
        return;
      }
      soundFx.playCardFlick();
      onUserUpdated(res.user);
      setCosmeticFeedback(`Equipaste "${res.itemName}" para tus próximos duelos.`);
    } catch {
      setError('Error de conexión al equipar el artículo.');
    } finally {
      setCosmeticBusyId(null);
    }
  };

  const equippedPlaymat = getPlaymatById(user.equippedPlaymatId);
  const equippedCardBack = getCardBackById(user.equippedCardBackId);
  const ownedInitialGolds = user.ownedInitialGolds || ['oro_inicial'];
  const equippedInitialGold = getInitialGoldById(user.equippedInitialGoldId);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-800 pb-6">
        <div>
          <p className="text-xs font-cinzel font-bold uppercase tracking-widest text-amber-500">
            Tienda Oficial · Espada Sagrada
          </p>
          <h1 className="text-3xl font-cinzel font-bold text-amber-100 mt-1">
            Sobres, Tapetes, Micas y Oros
          </h1>
          <p className="text-xs text-neutral-400 mt-1.5 tabular-nums">
            {user.username} · {user.points} Pts disponibles · {totalUniqueOwned} / 236 cartas · Tapete: {equippedPlaymat.name} · Mica: {equippedCardBack.name} · Oro Inicial: {equippedInitialGold.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onGoToCampaigns}
            className="px-4 py-2 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 text-xs font-cinzel font-semibold border border-amber-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Campañas y Logros
          </button>
          <button
            onClick={onGoToDuel}
            className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-cinzel font-semibold border border-neutral-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Duelo Solo (IA)
          </button>
          <button
            onClick={onGoToDeckBuilder}
            className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-xs font-cinzel font-semibold border border-amber-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Armar Mazo
          </button>
        </div>
      </div>

      {/* Category Switcher + Points */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-neutral-900 border border-neutral-800 gap-1">
          <button
            type="button"
            onClick={() => {
              soundFx.playCardFlick();
              setShopTab('packs');
              setError(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer ${
              shopTab === 'packs'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Sobres de Cartas
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playCardFlick();
              setShopTab('initialGolds');
              setError(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              shopTab === 'initialGolds'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Oros Iniciales ({ownedInitialGolds.length}/{INITIAL_GOLD_CATALOG.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playCardFlick();
              setShopTab('playmats');
              setError(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              shopTab === 'playmats'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Tapetes ({user.ownedPlaymats.length}/{PLAYMAT_CATALOG.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playCardFlick();
              setShopTab('cardBacks');
              setError(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              shopTab === 'cardBacks'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Micas y Reversos ({user.ownedCardBacks.length}/{CARD_BACK_CATALOG.length})
          </button>
        </div>

        <div className="text-sm font-cinzel font-bold text-amber-300 tabular-nums">
          Saldo actual: {user.points} Pts
        </div>
      </div>

      {cosmeticFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span>{cosmeticFeedback}</span>
          <button
            type="button"
            onClick={() => setCosmeticFeedback(null)}
            className="text-emerald-300 hover:text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {error && shopTab !== 'packs' && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200">
          {error}
        </div>
      )}

      {shopTab === 'packs' && (
        <>

      {/* Free Packs Section: Welcome Packs (2) + Non-Stackable 48h Pack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Welcome Free Packs */}
        <div
          className={`rounded-2xl border p-6 flex flex-col justify-between space-y-4 ${
            user.freePacksAvailable > 0
              ? 'bg-emerald-950/20 border-emerald-500/60'
              : 'bg-neutral-900 border-neutral-800'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={BOOSTER_PACK_IMAGE_URL}
                alt="Sobre Espada Sagrada"
                className="h-24 w-auto object-contain shrink-0 drop-shadow-[0_8px_18px_rgba(37,99,235,0.4)] select-none"
                draggable={false}
              />
              <div>
                <h2 className="text-lg font-cinzel font-bold text-amber-100">
                  Sobres de Bienvenida
                </h2>
                <p className="text-xs text-neutral-400 mt-1">
                  Al crear tu cuenta por primera vez recibes 2 sobres completos de 5 cartas variadas sin costo.
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] uppercase font-cinzel text-neutral-400">Disponibles</div>
              <div
                className={`text-2xl font-cinzel font-black tabular-nums ${
                  user.freePacksAvailable > 0 ? 'text-emerald-400' : 'text-neutral-500'
                }`}
              >
                {user.freePacksAvailable} / 2
              </div>
            </div>
          </div>

          <button
            onClick={() => handleOpenPack('free')}
            disabled={user.freePacksAvailable < 1 || buying}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            {buying
              ? 'Abriendo Sobre...'
              : user.freePacksAvailable > 0
              ? `Abrir Sobre de Bienvenida Gratis (${user.freePacksAvailable} restante${user.freePacksAvailable > 1 ? 's' : ''})`
              : 'Sobres de Bienvenida Reclamados'}
          </button>
        </div>

        {/* Non-stackable 48h Periodic Free Pack */}
        <div
          className={`rounded-2xl border p-6 flex flex-col justify-between space-y-4 ${
            periodicPackReady
              ? 'bg-amber-950/25 border-amber-500/60'
              : 'bg-neutral-900 border-neutral-800'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={BOOSTER_PACK_IMAGE_URL}
                alt="Sobre Espada Sagrada"
                className="h-24 w-auto object-contain shrink-0 drop-shadow-[0_8px_18px_rgba(37,99,235,0.4)] select-none"
                draggable={false}
              />
              <div>
                <h2 className="text-lg font-cinzel font-bold text-amber-100">
                  Entrega Cada 2 Días
                </h2>
                <p className="text-xs text-neutral-400 mt-1">
                  1 sobre gratis cada 48 horas. No acumulable (máximo 1 entrega pendiente a la vez).
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] uppercase font-cinzel text-neutral-400">Estado</div>
              <div
                className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${
                  periodicPackReady ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {periodicPackReady ? 'Disponible (1/1)' : formatCountdown(periodicRemainingMs)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  periodicPackReady ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${periodicProgressPct}%` }}
              />
            </div>
          </div>

          <button
            onClick={() => handleOpenPack('periodic')}
            disabled={!periodicPackReady || buying}
            className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            {buying
              ? 'Abriendo Sobre...'
              : periodicPackReady
              ? 'Reclamar Sobre Gratis (Cada 2 Días)'
              : `Disponible en ${formatCountdown(periodicRemainingMs)}`}
          </button>
        </div>
      </div>

      {/* Purchase Stage & Drop Rates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Pack Card & Points Progress */}
        <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-6 flex flex-col justify-between space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="shrink-0 flex items-center justify-center">
              <img
                src={BOOSTER_PACK_IMAGE_URL}
                alt="Sobre Oficial Espada Sagrada"
                className="h-44 sm:h-48 w-auto object-contain drop-shadow-[0_14px_28px_rgba(37,99,235,0.45)] hover:scale-[1.03] transition-transform select-none"
                draggable={false}
              />
            </div>

            <div className="flex-1 w-full space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-cinzel font-bold text-amber-200">
                    Sobre de {CARDS_PER_PACK} Cartas Variadas
                  </h2>
                  <p className="text-xs text-neutral-400 mt-1">
                    Incluye 5 cartas distintas con mezcla de tipos (Aliados, Talismanes, Armas, Tótems y Oros).
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[11px] uppercase font-cinzel text-neutral-400">Tus Puntos</div>
                  <div className="text-3xl font-cinzel font-black text-amber-300 tabular-nums">
                    {user.points} Pts
                  </div>
                </div>
              </div>

              {/* Progress toward 100 pts */}
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-300 font-medium">
                    Progreso para comprar un sobre ({PACK_COST_POINTS} Puntos)
                  </span>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">
                    {Math.min(user.points, PACK_COST_POINTS)} / {PACK_COST_POINTS}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400 pt-1">
                  <span>
                    Victoria: <strong className="text-emerald-400">+{WIN_REWARD_POINTS} Pts</strong> · Derrota: <strong className="text-neutral-200">+{LOSS_REWARD_POINTS} Pts</strong> · Campañas y Logros otorgan puntos extra
                  </span>
                  {pointsMissing > 0 ? (
                    <span className="text-amber-300 tabular-nums">
                      Faltan {pointsMissing} Pts ({winsNeeded} vict. o {lossesNeeded} derr.)
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-semibold tabular-nums">
                      Puedes comprar {Math.floor(user.points / PACK_COST_POINTS)} sobre(s)
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            onClick={() => handleOpenPack('points')}
            disabled={user.points < PACK_COST_POINTS || buying}
            className="w-full py-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-black text-sm uppercase tracking-wider transition-colors shadow-lg cursor-pointer disabled:cursor-not-allowed"
          >
            {buying
              ? 'Abriendo Sobre...'
              : user.points >= PACK_COST_POINTS
              ? `Comprar y Abrir Sobre (${PACK_COST_POINTS} Puntos)`
              : `Necesitas ${PACK_COST_POINTS} Puntos para Comprar`}
          </button>
        </div>

        {/* Right: Drop Rates Breakdown */}
        <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-cinzel font-bold uppercase tracking-wider text-amber-200">
              Ratio de Aparición (5ta Carta Oficial)
            </h3>
            <p className="text-xs text-neutral-400 mt-1">
              Cartas 1–3: solo Vasallo o Cortesano · Carta 4: 8% Real (sin Ultra Real) · Carta 5: porcentajes oficiales.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            {RARITY_DROP_INFO.map((tier) => {
              const barPct = parseFloat(tier.avgRateText);
              const barColor =
                tier.rarity === 'Ultra Real'
                  ? 'bg-amber-400'
                  : tier.rarity === 'Real'
                  ? 'bg-yellow-500'
                  : tier.rarity === 'Cortesano'
                  ? 'bg-red-500'
                  : 'bg-sky-500';
              return (
                <div key={tier.rarity} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-neutral-200">{tier.label}</span>
                    <span className="font-mono font-bold text-amber-300 tabular-nums">
                      {tier.avgRateText}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                    <div className={`h-full ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                  <p className="text-[11px] text-neutral-500">{tier.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Opened Pack Reveal Section */}
      {pulledCards && (
        <div className="bg-neutral-900 border border-amber-500/50 rounded-2xl p-6 space-y-5 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800 pb-4">
            <div>
              <h3 className="text-xl font-cinzel font-bold text-amber-200">
                Cartas Obtenidas · {lastPackSourceLabel}
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Las 5 cartas se añadieron automáticamente a tu colección y ya están disponibles en tu Mazo Castillo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {user.freePacksAvailable > 0 && (
                <button
                  onClick={() => handleOpenPack('free')}
                  disabled={buying}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-cinzel font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Abrir Otro Gratis ({user.freePacksAvailable})
                </button>
              )}
              {user.points >= PACK_COST_POINTS && (
                <button
                  onClick={() => handleOpenPack('points')}
                  disabled={buying}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-cinzel font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Comprar Otro ({PACK_COST_POINTS} Pts)
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-5 justify-items-center">
            {pulledCards.map((card, idx) => {
              const isNew = newCardNumbers.includes(card.number);
              const totalOwned = user.collection[card.number] || 1;
              return (
                <div
                  key={`${card.number}-${idx}`}
                  className={`w-full p-3 rounded-xl border flex flex-col items-center gap-2.5 ${getRarityFrameClass(card.rarity)}`}
                >
                  <div className="w-full flex items-center justify-between text-[11px]">
                    <span className="font-cinzel font-bold text-amber-300">
                      {card.rarity}
                    </span>
                    <span className={isNew ? 'text-emerald-400 font-bold' : 'text-neutral-400 tabular-nums'}>
                      {isNew ? 'NUEVA' : `Total x${totalOwned}`}
                    </span>
                  </div>

                  <MythosCard
                    card={card}
                    size="sm"
                    interactive={true}
                    onClick={() => {
                      soundFx.playCardFlick();
                      onSelectCard(card);
                    }}
                  />

                  <div className="text-center">
                    <div className="text-xs font-cinzel font-bold text-white truncate max-w-[170px]">
                      {card.name}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {card.type} · Coste {card.cost}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      {shopTab === 'playmats' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-cinzel font-bold text-amber-200">
                Tapetes para Área de Juego
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                Personaliza el tablero en duelos contra la IA y partidas online PvP. El tapete equipado se aplica automáticamente.
              </p>
            </div>
            <div className="text-xs text-neutral-300">
              Equipado ahora: <strong className={equippedPlaymat.accentTextClass}>{equippedPlaymat.name}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {PLAYMAT_CATALOG.map((item) => {
              const isOwned = user.ownedPlaymats.includes(item.id);
              const isEquipped = user.equippedPlaymatId === item.id;
              const canAfford = user.points >= item.pricePoints;
              const isBusy = cosmeticBusyId === `playmat:${item.id}`;
              const previewUrl = getPlaymatImageUrl(item.id);

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border bg-neutral-900 overflow-hidden flex flex-col justify-between transition-colors ${
                    isEquipped
                      ? 'border-emerald-500/70 shadow-[0_0_24px_rgba(16,185,129,0.16)]'
                      : 'border-neutral-800'
                  }`}
                >
                  <div className={`relative aspect-video w-full overflow-hidden bg-gradient-to-b ${item.swatchGradient} border-b border-neutral-800`}>
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#1f1606] via-[#0e0a02] to-black">
                        <div className="w-full max-w-xs h-24 rounded-xl border-2 border-dashed border-amber-500/40 grid grid-cols-3 gap-2 p-2">
                          <div className="rounded border border-amber-500/30 bg-black/40" />
                          <div className="rounded border border-amber-500/30 bg-black/40" />
                          <div className="rounded border border-amber-500/30 bg-black/40" />
                        </div>
                        <span className="text-[11px] font-cinzel uppercase tracking-widest text-amber-300/80 mt-3">
                          Superficie Clásica Tradicional
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-neutral-950/90 to-transparent pointer-events-none" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-cinzel uppercase tracking-wider text-neutral-300">
                        {item.subtitle}
                      </span>
                      <span className="text-xs font-cinzel font-bold text-amber-300 tabular-nums">
                        {item.pricePoints === 0 ? 'Incluido' : `${item.pricePoints} Pts`}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 flex flex-col justify-between flex-1 space-y-4">
                    <div>
                      <h3 className="text-lg font-cinzel font-bold text-amber-100">
                        {item.name}
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    {isEquipped ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-3 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 font-cinzel font-bold text-xs uppercase tracking-wider whitespace-nowrap"
                      >
                        Equipado en Área de Juego
                      </button>
                    ) : isOwned ? (
                      <button
                        type="button"
                        disabled={Boolean(cosmeticBusyId)}
                        onClick={() => handleEquipCosmetic('playmat', item.id)}
                        className="w-full py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-amber-500/40 text-amber-200 font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? 'Equipando...' : 'Equipar Tapete'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford || Boolean(cosmeticBusyId)}
                        onClick={() => handleBuyCosmetic('playmat', item.id)}
                        className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap tabular-nums"
                      >
                        {isBusy
                          ? 'Comprando...'
                          : canAfford
                          ? `Comprar y Equipar (${item.pricePoints} Pts)`
                          : `Faltan ${item.pricePoints - user.points} Pts (${item.pricePoints} Pts)`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {shopTab === 'cardBacks' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-cinzel font-bold text-amber-200">
                Micas y Reversos de Cartas
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                Cambia la imagen del reverso de tu Mazo Castillo, mano oculta y cartas boca abajo durante las partidas.
              </p>
            </div>
            <div className="text-xs text-neutral-300">
              Equipada ahora: <strong className={equippedCardBack.accentTextClass}>{equippedCardBack.name}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {CARD_BACK_CATALOG.map((item) => {
              const isOwned = user.ownedCardBacks.includes(item.id);
              const isEquipped = user.equippedCardBackId === item.id;
              const canAfford = user.points >= item.pricePoints;
              const isBusy = cosmeticBusyId === `cardBack:${item.id}`;
              const sleeveUrl = getCardBackImageUrl(item.id);

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border bg-neutral-900 p-5 flex flex-col justify-between space-y-4 transition-colors ${
                    isEquipped
                      ? 'border-emerald-500/70 shadow-[0_0_24px_rgba(16,185,129,0.16)]'
                      : 'border-neutral-800'
                  }`}
                >
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-[164px] aspect-[3/4] rounded-xl p-1.5 bg-[#fbf9f4] border ${item.borderClass} shadow-2xl overflow-hidden`}
                    >
                      <div className={`w-full h-full rounded-[7px] overflow-hidden bg-gradient-to-b ${item.swatchGradient}`}>
                        <img
                          src={sleeveUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-cinzel text-neutral-400 truncate">
                        {item.subtitle}
                      </span>
                      <span className="font-cinzel font-bold text-amber-300 tabular-nums shrink-0">
                        {item.pricePoints === 0 ? 'Incluida' : `${item.pricePoints} Pts`}
                      </span>
                    </div>
                    <h3 className="text-base font-cinzel font-bold text-amber-100 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-xs text-neutral-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  {isEquipped ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 font-cinzel font-bold text-xs uppercase tracking-wider whitespace-nowrap"
                    >
                      Equipada
                    </button>
                  ) : isOwned ? (
                    <button
                      type="button"
                      disabled={Boolean(cosmeticBusyId)}
                      onClick={() => handleEquipCosmetic('cardBack', item.id)}
                      className="w-full py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-amber-500/40 text-amber-200 font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {isBusy ? 'Equipando...' : 'Equipar Mica'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford || Boolean(cosmeticBusyId)}
                      onClick={() => handleBuyCosmetic('cardBack', item.id)}
                      className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap tabular-nums"
                    >
                      {isBusy
                        ? 'Comprando...'
                        : canAfford
                        ? `Comprar (${item.pricePoints} Pts)`
                        : `Faltan ${item.pricePoints - user.points} Pts`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {shopTab === 'initialGolds' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-cinzel font-bold text-amber-200">
                Oros Iniciales para Duelos
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                Elige el arte de tu Oro Inicial en tu Reserva de Oro al comenzar cada partida contra la IA u online. Todos los jugadores reciben Oro Inicial Clásico por defecto.
              </p>
            </div>
            <div className="text-xs text-neutral-300">
              Equipado ahora: <strong className={equippedInitialGold.accentTextClass}>{equippedInitialGold.name}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {INITIAL_GOLD_CATALOG.map((item) => {
              const isOwned = ownedInitialGolds.includes(item.id);
              const isEquipped = (user.equippedInitialGoldId || 'oro_inicial') === item.id;
              const canAfford = user.points >= item.pricePoints;
              const isBusy = cosmeticBusyId === `initialGold:${item.id}`;

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border bg-neutral-900 p-5 flex flex-col justify-between space-y-4 transition-colors ${
                    isEquipped
                      ? 'border-emerald-500/70 shadow-[0_0_24px_rgba(16,185,129,0.16)]'
                      : 'border-neutral-800'
                  }`}
                >
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-[178px] aspect-[63/88] rounded-xl p-1 bg-black border ${item.borderClass} shadow-2xl overflow-hidden`}
                    >
                      <div className={`w-full h-full rounded-[8px] overflow-hidden bg-gradient-to-b ${item.swatchGradient}`}>
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-cinzel text-neutral-400 truncate">
                        {item.subtitle}
                      </span>
                      <span className="font-cinzel font-bold text-amber-300 tabular-nums shrink-0">
                        {item.pricePoints === 0 ? 'Incluido' : `${item.pricePoints} Pts`}
                      </span>
                    </div>
                    <h3 className="text-base font-cinzel font-bold text-amber-100 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-xs text-neutral-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  {isEquipped ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 font-cinzel font-bold text-xs uppercase tracking-wider whitespace-nowrap"
                    >
                      Equipado en Duelos
                    </button>
                  ) : isOwned ? (
                    <button
                      type="button"
                      disabled={Boolean(cosmeticBusyId)}
                      onClick={() => handleEquipCosmetic('initialGold', item.id)}
                      className="w-full py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-amber-500/40 text-amber-200 font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {isBusy ? 'Equipando...' : 'Usar en Duelos'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford || Boolean(cosmeticBusyId)}
                      onClick={() => handleBuyCosmetic('initialGold', item.id)}
                      className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-cinzel font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap tabular-nums"
                    >
                      {isBusy
                        ? 'Comprando...'
                        : canAfford
                        ? `Comprar y Equipar (${item.pricePoints} Pts)`
                        : `Faltan ${item.pricePoints - user.points} Pts`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <BoosterPackOpeningModal
        isOpen={activeOpeningMode !== null}
        modeLabel={
          activeOpeningMode === 'free'
            ? 'Sobre Gratis de Bienvenida'
            : activeOpeningMode === 'periodic'
            ? 'Entrega Gratis Cada 2 Días'
            : `Sobre de Colección · ${PACK_COST_POINTS} Puntos`
        }
        canOpenAnother={
          activeOpeningMode === 'free'
            ? user.freePacksAvailable > 0
            : activeOpeningMode === 'points'
            ? user.points >= PACK_COST_POINTS
            : false
        }
        openAnotherLabel={
          activeOpeningMode === 'free'
            ? `Abrir Otro Gratis (${user.freePacksAvailable})`
            : `Abrir Otro Sobre (${PACK_COST_POINTS} Pts)`
        }
        userCollection={user.collection}
        cardBackUrl={getCardBackImageUrl(user.equippedCardBackId)}
        onPickPack={executePickPack}
        onSelectCard={onSelectCard}
        onClose={() => setActiveOpeningMode(null)}
      />
    </div>
  );
};
