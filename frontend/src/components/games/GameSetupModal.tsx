import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Play, HelpCircle, Clock } from 'lucide-react';
import { GameDefinition, QuestionCountChoice, GameTimeLimitChoice, UserGamePreference } from './gameTypes';

interface GameSetupModalProps {
  game: GameDefinition;
  initialPreference: UserGamePreference;
  isOpen: boolean;
  onClose: () => void;
  onStart: (count: QuestionCountChoice, optionId: string, showHints: boolean, timeLimit?: GameTimeLimitChoice) => void;
}

const COUNT_OPTIONS: { value: QuestionCountChoice; label: string; badge?: string }[] = [
  { value: 10, label: '10 câu', badge: 'Nhanh' },
  { value: 20, label: '20 câu', badge: 'Chuẩn' },
  { value: 50, label: '50 câu' },
  { value: 100, label: '100 câu' },
  { value: 'infinite', label: 'Vô hạn', badge: 'Không giới hạn' }
];

const TIME_LIMIT_OPTIONS: { value: GameTimeLimitChoice; label: string; badge?: string }[] = [
  { value: 'infinite', label: 'Không giới hạn', badge: 'Tự do' },
  { value: 60, label: '60 giây', badge: 'Nhanh' },
  { value: 90, label: '90 giây', badge: 'Tiêu chuẩn' },
  { value: 120, label: '120 giây', badge: 'Thử thách' }
];

export const GameSetupModal: React.FC<GameSetupModalProps> = ({
  game,
  initialPreference,
  isOpen,
  onClose,
  onStart
}) => {
  const [selectedCount, setSelectedCount] = useState<QuestionCountChoice>(initialPreference.questionCount || 10);
  const [selectedTimeLimit, setSelectedTimeLimit] = useState<GameTimeLimitChoice>(
    initialPreference.timeLimit || 'infinite'
  );
  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    initialPreference.selectedOptionId || (game.options[0]?.id ?? 'all')
  );
  const [showHints, setShowHints] = useState<boolean>(
    initialPreference.showHints !== undefined ? initialPreference.showHints : true
  );
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const trigger = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const Icon = game.icon;

  const handleStart = () => {
    onStart(selectedCount, selectedOptionId, showHints, selectedTimeLimit);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
          return;
        }
        if (event.key !== 'Tab') return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]'
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 sm:rounded-xl rounded-t-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-900 dark:text-slate-100 animate-in slide-in-from-bottom-6 duration-200">
        
        {/* Header */}
        <div className="relative p-6 sm:p-7 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-white dark:from-slate-900 via-blue-50 dark:via-slate-800/80 to-white dark:to-slate-900 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div
              className="w-13 h-13 rounded-xl flex items-center justify-center shadow-lg border border-white/10"
              style={{ backgroundColor: `${game.color}20`, color: game.color }}
            >
              <Icon className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
                  {game.categoryLabel}
                </span>
                <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">⏱️ {game.estimatedMinutes}</span>
              </div>
              <h2 id={titleId} className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">{game.title}</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">{game.subtitle}</p>
            </div>
          </div>
          <button
            ref={closeButton}
            onClick={onClose}
            aria-label="Đóng modal"
            className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 sm:p-7 space-y-6 overflow-y-auto">
          
          {/* Section 1: Question Count */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <span>1. Số lượng thử thách</span>
              </label>
              <span className="text-xs text-slate-600 dark:text-slate-400">Chọn mục tiêu cho phiên luyện tập</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {COUNT_OPTIONS.map((opt) => {
                const isSelected = selectedCount === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setSelectedCount(opt.value)}
                    className={`relative p-3 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center justify-center min-h-[66px] ${
                      isSelected
                        ? 'bg-[#1E3A8A]/10 dark:bg-[#1E3A8A]/30 border-[#1E3A8A] text-slate-900 dark:text-white shadow-sm ring-1 ring-[#1E3A8A]'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <span className="text-sm font-bold block">{opt.label}</span>
                    {opt.badge && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium mt-1 ${
                        isSelected ? 'bg-[#1E3A8A]/15 text-[#1E3A8A] dark:bg-indigo-500/30 dark:text-indigo-200' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                      }`}>
                        {opt.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Content Option */}
          {game.options && game.options.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  {game.setupType === 'topic' && '2. Chọn chủ đề từ vựng'}
                  {game.setupType === 'level' && '2. Chọn cấp độ thử thách'}
                  {game.setupType === 'part' && '2. Chọn phân loại bài thi'}
                </label>
                <span className="text-xs text-slate-600 dark:text-slate-400">Tập trung theo nhu cầu</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                {game.options.map((opt) => {
                  const isSelected = selectedOptionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedOptionId(opt.id)}
                      className={`p-3 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#1E3A8A]/10 dark:bg-[#1E3A8A]/30 border-[#1E3A8A] text-slate-900 dark:text-white shadow-sm ring-1 ring-[#1E3A8A]'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        {opt.icon && <span className="text-lg flex-shrink-0">{opt.icon}</span>}
                        <span className="text-xs sm:text-sm font-medium truncate">{opt.label}</span>
                      </div>
                      {opt.badge && (
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 ml-2 font-medium flex-shrink-0">
                          {opt.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 3: Time Limit Option (REM-GAME-02) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-500" />
                <span>3. Giới hạn thời gian (Time Attack)</span>
              </label>
              <span className="text-xs text-slate-600 dark:text-slate-400">Tạo áp lực thi đấu</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TIME_LIMIT_OPTIONS.map((opt) => {
                const isSelected = selectedTimeLimit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedTimeLimit(opt.value)}
                    className={`p-3 rounded-lg border text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-md ring-2 ring-[#1E3A8A]/30'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-bold">{opt.label}</div>
                    {opt.badge && (
                      <span className={`inline-block text-[10px] px-2 py-0.5 rounded-md mt-1 ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                      }`}>
                        {opt.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 4: Hints Toggle Checkbox */}
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center flex-shrink-0 border border-amber-500/30">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Bật trợ giúp & gợi ý thông minh</div>
                <div className="text-xs text-slate-600 dark:text-slate-400">Hiện nghĩa, từ loại hoặc chữ cái đầu khi gặp câu khó</div>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showHints}
                onChange={(e) => setShowHints(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1E3A8A]"></div>
            </label>
          </div>

        </div>

        {/* Footer CTA */}
        <div className="p-5 sm:p-6 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 sm:px-5 py-2.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-sm transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="px-7 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm shadow-md flex items-center gap-2 transition-all transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Bắt đầu chơi</span>
          </button>
        </div>

      </div>
    </div>, document.body
  );
};
