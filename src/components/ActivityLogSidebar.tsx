import React, { useState } from 'react';

export interface ActivityChatMessage {
  id: string;
  senderRole: 'host' | 'guest' | 'system';
  senderName: string;
  message: string;
}

interface ActivityLogSidebarProps {
  logs: string[];
  title?: string;
  chatMessages?: ActivityChatMessage[];
  myRole?: 'host' | 'guest';
  chatInput?: string;
  onChatInputChange?: (value: string) => void;
  onSendChat?: (e: React.FormEvent) => void;
}

export const ActivityLogSidebar: React.FC<ActivityLogSidebarProps> = ({
  logs,
  title = 'Resumen de Actividades',
  chatMessages,
  myRole,
  chatInput = '',
  onChatInputChange,
  onSendChat,
}) => {
  const hasChat = Boolean(chatMessages && onSendChat);
  const [activeTab, setActiveTab] = useState<'logs' | 'chat'>('logs');

  return (
    <aside className="hidden lg:flex w-56 xl:w-64 shrink-0 h-full min-h-0 flex-col bg-neutral-900/95 border border-neutral-800 rounded-xl overflow-hidden shadow-xl">
      {/* Sidebar Header */}
      <div className="shrink-0 px-3 py-2 bg-neutral-950/90 border-b border-neutral-800 flex items-center justify-between gap-2">
        {hasChat ? (
          <div className="flex items-center gap-1 p-0.5 bg-neutral-900 rounded-lg border border-neutral-800 w-full">
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`flex-1 py-1 px-2 rounded-md text-[11px] font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'logs'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Actividades ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`flex-1 py-1 px-2 rounded-md text-[11px] font-cinzel font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Chat ({chatMessages?.length || 0})
            </button>
          </div>
        ) : (
          <>
            <h3 className="font-cinzel font-bold text-xs text-amber-200 truncate">
              {title}
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
              {logs.length} eventos
            </span>
          </>
        )}
      </div>

      {/* Activity Feed */}
      {(!hasChat || activeTab === 'logs') && (
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5 text-[11px] leading-snug">
          {logs.length === 0 ? (
            <div className="text-center text-neutral-500 italic py-8 px-2">
              Aún no se han ejecutado acciones en este duelo.
            </div>
          ) : (
            logs.map((entry, idx) => (
              <div
                key={idx}
                className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
                  idx === 0
                    ? 'bg-amber-950/40 border-amber-500/40 text-amber-100 font-medium'
                    : 'bg-neutral-950/80 border-neutral-800/80 text-neutral-300'
                }`}
              >
                <div className="flex items-start gap-1.5">
                  <span className="text-[9px] font-mono tabular-nums text-neutral-500 mt-0.5 shrink-0">
                    #{logs.length - idx}
                  </span>
                  <span className="break-words">{entry}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Online Chat Tab */}
      {hasChat && activeTab === 'chat' && (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2 text-xs">
            {(chatMessages || []).map((msg) => (
              <div key={msg.id} className="leading-relaxed">
                <span
                  className={`font-semibold mr-1.5 ${
                    msg.senderRole === 'system'
                      ? 'text-amber-500'
                      : msg.senderRole === myRole
                      ? 'text-amber-300'
                      : 'text-sky-300'
                  }`}
                >
                  [{msg.senderName}]:
                </span>
                <span
                  className={
                    msg.senderRole === 'system'
                      ? 'text-neutral-400 italic'
                      : 'text-neutral-200'
                  }
                >
                  {msg.message}
                </span>
              </div>
            ))}
          </div>
          <form
            onSubmit={onSendChat}
            className="shrink-0 flex gap-1.5 p-2 border-t border-neutral-800 bg-neutral-950/70"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => onChatInputChange?.(e.target.value)}
              placeholder="Mensaje..."
              maxLength={120}
              className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-neutral-950 font-bold text-xs rounded-lg font-cinzel shrink-0 cursor-pointer"
            >
              Enviar
            </button>
          </form>
        </>
      )}
    </aside>
  );
};
