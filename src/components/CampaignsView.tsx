import React, { useMemo, useState } from 'react';
import { PublicUserProfile } from '../server/userStore';
import {
  CAMPAIGNS,
  CampaignStage,
  buildCampaignRivalDeck,
  isCampaignStageUnlocked,
  evaluateAchievements,
} from '../utils/campaigns';
import { WIN_REWARD_POINTS, LOSS_REWARD_POINTS } from '../utils/progression';
import { claimAchievementApi, claimAllAchievementsApi } from '../services/userApi';
import { soundFx } from '../utils/soundFx';

interface CampaignsViewProps {
  authToken: string;
  user: PublicUserProfile;
  customImageMap: Record<number, string>;
  initialTab?: 'campaigns' | 'achievements';
  onStartCampaignStage: (stage: CampaignStage) => void;
  onUserUpdated: (user: PublicUserProfile) => void;
  onGoToShop: () => void;
  onNotify: (message: string) => void;
}

export const CampaignsView: React.FC<CampaignsViewProps> = ({
  authToken,
  user,
  customImageMap,
  initialTab = 'campaigns',
  onStartCampaignStage,
  onUserUpdated,
  onGoToShop,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'campaigns' | 'achievements'>(initialTab);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(CAMPAIGNS[0].id);
  const [achievementFilter, setAchievementFilter] = useState<
    'Todos' | 'Combate' | 'Campaña' | 'Colección' | 'Online'
  >('Todos');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const selectedCampaign = useMemo(
    () => CAMPAIGNS.find((c) => c.id === selectedCampaignId) || CAMPAIGNS[0],
    [selectedCampaignId]
  );

  const evaluatedAchievements = useMemo(
    () =>
      evaluateAchievements({
        wins: user.wins,
        losses: user.losses,
        onlineWins: user.onlineWins || 0,
        packsOpened: user.packsOpened,
        decksCount: user.decks.length,
        uniqueCardsOwned: Object.keys(user.collection).length,
        completedCampaignStages: user.completedCampaignStages || [],
        claimedAchievements: user.claimedAchievements || [],
      }),
    [user]
  );

  const filteredAchievements = useMemo(() => {
    const list =
      achievementFilter === 'Todos'
        ? evaluatedAchievements
        : evaluatedAchievements.filter((a) => a.definition.category === achievementFilter);
    return [...list].sort((a, b) => {
      const aScore = a.unlocked && !a.claimed ? 0 : !a.claimed ? 1 : 2;
      const bScore = b.unlocked && !b.claimed ? 0 : !b.claimed ? 1 : 2;
      return aScore - bScore;
    });
  }, [evaluatedAchievements, achievementFilter]);

  const claimableAchievements = evaluatedAchievements.filter((a) => a.unlocked && !a.claimed);
  const claimableCount = claimableAchievements.length;
  const claimablePointsTotal = claimableAchievements.reduce(
    (sum, a) => sum + a.definition.rewardPoints,
    0
  );
  const totalCampaignStages = CAMPAIGNS.reduce((sum, c) => sum + c.stages.length, 0);
  const completedStagesCount = (user.completedCampaignStages || []).length;

  const handleClaimAchievement = async (achievementId: string) => {
    if (claimingId || claimingAll) return;
    setClaimError(null);
    setClaimingId(achievementId);
    try {
      const res = await claimAchievementApi(authToken, achievementId);
      if (!res.success || !res.user) {
        setClaimError(res.error || 'No se pudo reclamar la recompensa del logro.');
        return;
      }
      soundFx.playVictory();
      onUserUpdated(res.user);
      onNotify(
        `Logro "${res.achievementTitle}" reclamado: +${res.pointsEarned} Puntos (Total: ${res.user.points} Pts)`
      );
    } catch {
      setClaimError('Error de conexión al reclamar el logro.');
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimAllAchievements = async () => {
    if (claimingAll || claimingId || claimableCount === 0) return;
    setClaimError(null);
    setClaimingAll(true);
    try {
      const res = await claimAllAchievementsApi(authToken);
      if (!res.success || !res.user) {
        setClaimError(res.error || 'No se pudieron reclamar los logros.');
        return;
      }
      soundFx.playVictory();
      onUserUpdated(res.user);
      onNotify(
        `${res.claimedCount} logro(s) reclamados: +${res.pointsEarned} Puntos (Total: ${res.user.points} Pts)`
      );
    } catch {
      setClaimError('Error de conexión al reclamar los logros.');
    } finally {
      setClaimingAll(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-800 pb-6">
        <div>
          <p className="text-xs font-cinzel font-bold uppercase tracking-widest text-amber-500">
            Progresión Individual · Campañas y Logros
          </p>
          <h1 className="text-3xl font-cinzel font-bold text-amber-100 mt-1">
            Campañas Progresivas y Logros
          </h1>
          <p className="text-xs text-neutral-400 mt-1.5 tabular-nums">
            Combates completados: {completedStagesCount} / {totalCampaignStages} · Logros reclamados:{' '}
            {(user.claimedAchievements || []).length} / {evaluatedAchievements.length} · Puntos disponibles:{' '}
            <span className="text-amber-300 font-semibold">{user.points} Pts</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Segmented Section Switch */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-900 border border-neutral-800">
            <button
              onClick={() => {
                soundFx.playCardFlick();
                setActiveTab('campaigns');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'campaigns'
                  ? 'bg-amber-600 text-white'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              Campañas ({completedStagesCount}/{totalCampaignStages})
            </button>
            <button
              onClick={() => {
                soundFx.playCardFlick();
                setActiveTab('achievements');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-cinzel font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'achievements'
                  ? 'bg-amber-600 text-white'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              Logros {claimableCount > 0 ? `(${claimableCount} listos)` : ''}
            </button>
          </div>

          <button
            onClick={onGoToShop}
            className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-xs font-cinzel font-semibold border border-amber-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ir a Sobres
          </button>
        </div>
      </div>

      {activeTab === 'campaigns' ? (
        <div className="space-y-8">
          {/* Campaign Route Selector */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CAMPAIGNS.map((camp) => {
              const cleared = camp.stages.filter((s) =>
                (user.completedCampaignStages || []).includes(s.id)
              ).length;
              const isSelected = camp.id === selectedCampaign.id;
              const pct = Math.round((cleared / camp.stages.length) * 100);
              return (
                <button
                  key={camp.id}
                  onClick={() => {
                    soundFx.playCardFlick();
                    setSelectedCampaignId(camp.id);
                  }}
                  className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer space-y-3 ${
                    isSelected
                      ? 'bg-neutral-900 border-amber-500'
                      : 'bg-neutral-900/70 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-amber-400 font-medium">
                        {camp.themeRace} · {camp.stages.length} combates
                      </div>
                      <h2 className="text-base font-cinzel font-bold text-amber-100 mt-0.5">
                        {camp.name}
                      </h2>
                    </div>
                    <span className="text-xs font-mono font-bold text-amber-300 tabular-nums shrink-0">
                      {cleared}/{camp.stages.length}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">{camp.description}</p>
                  <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Stages List for Selected Campaign */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-cinzel font-bold text-amber-100">
                  {selectedCampaign.name}
                </h2>
                <p className="text-xs text-neutral-400">
                  {selectedCampaign.subtitle} · Cada victoria desbloquea el siguiente rival con mazo superior y mayor inteligencia táctica.
                </p>
              </div>
              <span className="text-xs text-neutral-400 tabular-nums">
                Cada combate entrega +{WIN_REWARD_POINTS} Pts (Victoria) o +{LOSS_REWARD_POINTS} Pts (Derrota) más bono de primera victoria
              </span>
            </div>

            <div className="space-y-4">
              {selectedCampaign.stages.map((stage) => {
                const completed = (user.completedCampaignStages || []).includes(stage.id);
                const unlocked = isCampaignStageUnlocked(stage, user.completedCampaignStages || []);
                const rivalDeckInfo = buildCampaignRivalDeck(stage);
                const aceImg =
                  customImageMap[rivalDeckInfo.aceCard.number] ||
                  rivalDeckInfo.aceCard.imageUrl ||
                  '/cards/basic_oro.png';

                return (
                  <div
                    key={stage.id}
                    className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 transition-colors ${
                      !unlocked
                        ? 'bg-neutral-950/70 border-neutral-800/80 opacity-70'
                        : completed
                        ? 'bg-neutral-900 border-emerald-500/40'
                        : 'bg-neutral-900 border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <img
                        src={aceImg}
                        alt={rivalDeckInfo.aceCard.name}
                        className="w-16 h-22 object-cover rounded-xl border border-neutral-700 shrink-0 bg-neutral-950"
                      />

                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                          <span className="font-cinzel font-bold text-amber-400">
                            Combate {stage.stageNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-neutral-200">{stage.difficultyLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              completed
                                ? 'text-emerald-400 font-semibold'
                                : unlocked
                                ? 'text-amber-300 font-semibold'
                                : 'text-neutral-500'
                            }
                          >
                            {completed ? 'Completado' : unlocked ? 'Disponible' : 'Bloqueado'}
                          </span>
                        </div>

                        <h3 className="text-lg font-cinzel font-bold text-white">
                          {stage.title} — {stage.enemyName}
                        </h3>
                        <p className="text-xs text-neutral-300 leading-relaxed max-w-2xl">
                          {stage.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-400 pt-1 tabular-nums">
                          <span>Carta insignia: {rivalDeckInfo.aceCard.name}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Mazo rival: {rivalDeckInfo.rarityCounts.Vasallo} Vasallos /{' '}
                            {rivalDeckInfo.rarityCounts.Cortesano} Cortesanos /{' '}
                            {rivalDeckInfo.rarityCounts.Real} Reales /{' '}
                            {rivalDeckInfo.rarityCounts['Ultra Real']} Ultra Reales
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 border-neutral-800 pt-3 lg:pt-0">
                      <div className="text-left lg:text-right">
                        <div className="text-[11px] text-neutral-400">Bono 1ra Victoria</div>
                        <div className="text-base font-mono font-bold text-amber-300 tabular-nums">
                          {completed ? 'Obtenido' : `+${stage.firstClearBonusPoints} Pts`}
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          if (!unlocked) return;
                          soundFx.playSummon();
                          onStartCampaignStage(stage);
                        }}
                        disabled={!unlocked}
                        className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {!unlocked
                          ? `Requiere Combate ${stage.stageNumber - 1}`
                          : completed
                          ? 'Volver a Desafiar'
                          : 'Iniciar Combate'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['Todos', 'Combate', 'Campaña', 'Colección', 'Online'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    soundFx.playCardFlick();
                    setAchievementFilter(cat);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    achievementFilter === cat
                      ? 'bg-amber-600/25 border-amber-500 text-amber-200 font-semibold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {claimableCount > 0 && (
              <button
                onClick={handleClaimAllAchievements}
                disabled={claimingAll}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {claimingAll
                  ? 'Reclamando...'
                  : `Reclamar ${claimableCount === 1 ? 'Logro' : `Todos (${claimableCount})`} (+${claimablePointsTotal} Pts)`}
              </button>
            )}
          </div>

          {claimError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200">
              {claimError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAchievements.map(({ definition, current, target, unlocked, claimed, progressPct }) => (
              <div
                key={definition.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                  claimed
                    ? 'bg-neutral-900/60 border-neutral-800'
                    : unlocked
                    ? 'bg-amber-950/20 border-amber-500/60'
                    : 'bg-neutral-900 border-neutral-800'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                      <span>{definition.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          claimed
                            ? 'text-neutral-400'
                            : unlocked
                            ? 'text-emerald-400 font-semibold'
                            : 'text-neutral-500'
                        }
                      >
                        {claimed ? 'Reclamado' : unlocked ? 'Completado' : 'En progreso'}
                      </span>
                    </div>
                    <h3 className="text-base font-cinzel font-bold text-amber-100">
                      {definition.title}
                    </h3>
                    <p className="text-xs text-neutral-300 leading-relaxed">
                      {definition.description}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-neutral-400">Recompensa</div>
                    <div className="text-lg font-mono font-bold text-amber-300 tabular-nums">
                      +{definition.rewardPoints} Pts
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-neutral-400 tabular-nums">
                      <span>Progreso</span>
                      <span>
                        {current} / {target}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          claimed || unlocked ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    onClick={() => handleClaimAchievement(definition.id)}
                    disabled={!unlocked || claimed || claimingId === definition.id}
                    className={`w-full py-2.5 rounded-xl text-xs font-cinzel font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                      claimed
                        ? 'bg-neutral-800 text-neutral-400 cursor-default'
                        : unlocked
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                        : 'bg-neutral-950 text-neutral-500 border border-neutral-800 cursor-not-allowed'
                    }`}
                  >
                    {claimingId === definition.id
                      ? 'Reclamando...'
                      : claimed
                      ? 'Recompensa Reclamada'
                      : unlocked
                      ? `Reclamar +${definition.rewardPoints} Puntos`
                      : `Bloqueado (${current}/${target})`}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
