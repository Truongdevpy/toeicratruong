import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import rawGameData from '../../data/arenaGamesData.json';
import { useSafeTimers } from '../../hooks/useSafeTimers';
import { useIsTouchDevice } from '../../hooks/useIsTouchDevice';
import { getVocabularyGamePool, GAME_VOCAB_FULL_POOL, prioritizeUnplayedItems } from './gameDataService';
import { gameStorageService } from './gameStorageService';
import { WordHint } from './WordHint';
import './blastGame.css';

interface Props {
  currentIndex: number;
  optionId: string;
  showHints: boolean;
  sessionId?: number | string;
  userId?: string | number;
  onCorrect: (points?: number) => void;
  onWrong: () => void;
}

export function BlastGame({ currentIndex, optionId, showHints, sessionId, userId, onCorrect, onWrong }: Props) {
  const targets = useMemo(() => {
    const source = sessionId ? GAME_VOCAB_FULL_POOL : rawGameData.vocab;
    const raw = getVocabularyGamePool(source, optionId);
    let pool = raw;
    if (sessionId) {
      const played = gameStorageService.getPlayedWords('vocab', userId);
      pool = prioritizeUnplayedItems(raw, played, (item) => item.word || item.id || '', sessionId);
    }
    const unique = [...new Map(pool.filter(item => item.word).map(item => [item.word!.toLowerCase(), item])).values()];
    return Array.from({ length: Math.min(3, unique.length) }, (_, i) => unique[(currentIndex * 3 + i) % unique.length]);
  }, [currentIndex, optionId, sessionId, userId]);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const answerIndex = targets.length ? currentIndex % targets.length : 0;

  useEffect(() => {
    if (!sessionId || !targets.length) return;
    const targetWord = targets[answerIndex]?.word;
    if (targetWord) {
      gameStorageService.recordPlayedWord('vocab', targetWord, userId);
    }
  }, [targets, answerIndex, sessionId, userId]);
  const [time, setTime] = useState(12);
  const [hit, setHit] = useState<string | null>(null);
  const [_hitIndex, setHitIndex] = useState<number | null>(null);
  const [missedIndex, setMissedIndex] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [ended, setEnded] = useState(false);
  const [isShooting, setIsShooting] = useState(false);
  const [shakeField, setShakeField] = useState(false);

  const finished = useRef(false);
  const deadline = useRef(0);
  const transition = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();
  const isTouchDevice = useIsTouchDevice();
  const callbacks = useRef({ onCorrect, onWrong });
  useEffect(() => { callbacks.current = { onCorrect, onWrong }; }, [onCorrect, onWrong]);

  const finish = useCallback((isCorrect: boolean, targetIdx?: number) => {
    if (finished.current) return;
    finished.current = true;
    setTime(Math.max(0, (deadline.current - Date.now()) / 1000));
    setEnded(true);

    const correctWord = targets[answerIndex]?.word || '';
    const correctMeaning = targets[answerIndex]?.meaning || '';

    if (isCorrect) {
      setHit(correctWord);
      setHitIndex(answerIndex);
      setMissedIndex(null);
      setMessage(`Bắn trúng “${correctWord}”! (+20 điểm)`);
      transition.current = setSafeTimeout(() => {
        callbacks.current.onCorrect(20);
      }, 450);
    } else {
      setHit(null);
      setHitIndex(answerIndex);
      if (typeof targetIdx === 'number' && targetIdx !== answerIndex) {
        setMissedIndex(targetIdx);
        const wrongWord = targets[targetIdx]?.word || '';
        setMessage(`Bắn trượt! Bắn sai “${wrongWord}”. Đáp án đúng: “${correctWord}” (${correctMeaning})`);
      } else {
        setMissedIndex(null);
        setMessage(`Hết lượt! Hết giờ. Đáp án đúng: “${correctWord}” (${correctMeaning})`);
      }
      transition.current = setSafeTimeout(() => {
        callbacks.current.onWrong();
      }, 850);
    }
  }, [answerIndex, targets]);

  useEffect(() => {
    if (!targets.length) return;
    deadline.current = Date.now() + 12000;
    const interval = setInterval(() => {
      if (finished.current) return;
      const remaining = Math.max(0, (deadline.current - Date.now()) / 1000);
      setTime(remaining);
      if (remaining === 0) finish(false);
    }, 100);
    return () => { clearInterval(interval); clearSafeTimeout(transition.current); };
  }, [finish, targets.length]);

  const handleShoot = useCallback((targetIdx?: number) => {
    const activeIdx = targetIdx !== undefined ? targetIdx : selectedIndex;
    if (finished.current || activeIdx === null) return;
    if (deadline.current <= Date.now()) {
      finish(false);
      return;
    }

    // Kích hoạt animation bắn laser từ pháo đài
    setIsShooting(true);
    setSafeTimeout(() => setIsShooting(false), 350);

    if (activeIdx === answerIndex) {
      finish(true, activeIdx);
    } else {
      setShakeField(true);
      setSafeTimeout(() => setShakeField(false), 450);
      finish(false, activeIdx);
    }
    setSelectedIndex(null);
  }, [selectedIndex, answerIndex, finish, setSafeTimeout]);

  useEffect(() => {
    if (!targets.length) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (finished.current || event.repeat) return;
      if (event.code === 'Space' && selectedIndex !== null) {
        event.preventDefault();
        handleShoot();
      } else if (event.key >= '1' && event.key <= '3') {
        const index = Number(event.key) - 1;
        if (index < targets.length) setSelectedIndex(index);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, targets.length, handleShoot]);

  if (!targets.length) return <div role="status" className="p-8 text-center text-slate-500">Chủ đề này chưa có từ để chơi.</div>;

  const progressPct = Math.max(0, Math.min(100, (time / 12) * 100));

  return (
    <div
      className="w-full bg-[#131C31] text-white rounded-xl p-4 sm:p-6 border border-[#1E3A8A]/40 shadow-xl space-y-4 select-none"
      data-testid="blast-game"
    >
      {/* HUD Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/70">
        <div className="flex items-center gap-2.5">
          <div>
            <h3 className="font-extrabold text-base sm:text-lg tracking-wide text-white">Word Blast</h3>
            <p className="text-sm text-slate-300 mt-1">Chọn từ có nghĩa <strong className="text-white">{targets[answerIndex].meaning}</strong>, rồi bắn mục tiêu.</p>
          </div>
        </div>

        {/* Status Badges */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/90 border border-slate-700 text-xs font-mono">
            <span className="text-slate-400">Mục tiêu:</span>
            <span className="text-indigo-300 font-bold tabular-nums">1 phát bắn / câu</span>
          </div>
          <div className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border font-mono font-bold text-sm ${time <= 4 ? 'bg-rose-500/20 border-rose-500/60 text-rose-300 animate-pulse' : 'bg-[#1E3A8A]/40 border-indigo-400/40 text-indigo-200 tabular-nums'}`}>
            <span role="timer" aria-label="Thời gian còn lại">Còn {Math.ceil(time)}s</span>
          </div>
        </div>
      </div>

      {/* Countdown bar */}
      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-100 ease-linear ${time <= 4 ? 'bg-gradient-to-r from-amber-500 to-rose-500' : 'bg-gradient-to-r from-[#6384FF] to-[#0F766E]'}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Space Battle Field */}
      <div
        className={`blast-field relative h-[330px] sm:h-[390px] overflow-hidden rounded-xl border border-slate-700/80 bg-radial-[at_top] from-[#1E293B] via-[#131C31] to-[#0B1120] ${shakeField ? 'blast-shake' : ''}`}
      >
        {/* Radar grid & star effects */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b15_1px,transparent_1px),linear-gradient(to_bottom,#1e293b15_1px,transparent_1px)] bg-[size:40px_40px] pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(99,132,255,0.14),transparent_70%)] pointer-events-none" />

        {/* Laser beam fired from cannon */}
        {isShooting && (
          <div
            className="blast-laser-beam absolute bottom-14 w-1 bg-gradient-to-t from-indigo-400 via-indigo-200 to-white shadow-[0_0_16px_#6384FF] -translate-x-1/2 rounded-full pointer-events-none"
            style={{ height: '300px', left: `${selectedIndex === null ? 50 : 18 + selectedIndex * 32.5}%` }}
          />
        )}

        {/* Meteor Targets */}
        {targets.map((target, index) => {
          const isTargetHit = hit === target.word;
          const isTargetWrong = missedIndex === index;
          const isTargetCorrectAnswer = ended && index === answerIndex;
          const leftPercent = 3 + index * 32.5;

          let targetBorderClass = 'border-amber-500/70 bg-slate-800 text-amber-100 hover:border-amber-400';
          if (isTargetHit) {
            targetBorderClass = 'blast-hit border-emerald-400 bg-emerald-950/80 text-emerald-200 shadow-emerald-500/50';
          } else if (isTargetWrong) {
            targetBorderClass = 'blast-wrong border-rose-500 bg-rose-950/80 text-rose-200 shadow-rose-500/50 ring-2 ring-rose-500';
          } else if (isTargetCorrectAnswer) {
            targetBorderClass = 'border-emerald-400 bg-emerald-950/80 text-emerald-200 shadow-emerald-500/50 ring-2 ring-emerald-400';
          } else if (selectedIndex === index) {
            targetBorderClass = 'border-indigo-400 bg-[#1E3A8A]/80 text-white ring-2 ring-indigo-400 scale-[1.03]';
          }

          return (
            <button
              key={target.word}
              type="button"
              disabled={ended}
              aria-pressed={selectedIndex === index}
              onClick={() => {
                if (isTouchDevice || selectedIndex === index) {
                  handleShoot(index);
                } else {
                  setSelectedIndex(index);
                }
              }}
              data-testid="blast-target"
              className={`blast-target blast-meteor-${index} absolute top-6 w-[31%] rounded-lg border-2 p-3 sm:p-4 text-center break-words font-bold shadow-xl transition-all cursor-pointer focus-visible:ring-4 focus-visible:ring-indigo-400 ${targetBorderClass}`}
              style={{
                left: `${leftPercent}%`,
                animationPlayState: ended ? 'paused' : 'running',
              }}
            >
              {/* Target lock crosshair indicator */}
              <div className="flex items-center justify-between text-[11px] font-mono text-indigo-300/80 pb-1 mb-1 border-b border-slate-700/60">
                <span>#{index + 1}</span>
                <span className={`text-[10px] uppercase tracking-wider ${isTargetWrong ? 'text-rose-400' : isTargetCorrectAnswer ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {isTargetWrong ? 'BẮN SAI' : isTargetCorrectAnswer ? 'ĐÁP ÁN ĐÚNG' : 'THIÊN THẠCH'}
                </span>
              </div>

              {/* Meteor icon / visual */}
              <div className="my-1 sm:my-2 flex justify-center relative">
                {isTargetHit ? (
                  <span className="text-xs sm:text-sm font-black tracking-widest text-emerald-300 animate-ping">💥 TRÚNG</span>
                ) : isTargetCorrectAnswer ? (
                  <span className="text-xs sm:text-sm font-black tracking-widest text-emerald-300">✓ ĐÁP ÁN</span>
                ) : isTargetWrong ? (
                  <span className="text-xs sm:text-sm font-black tracking-widest text-rose-300 animate-bounce">❌ SAI</span>
                ) : (
                  <div aria-hidden="true" className="h-7 w-7 rotate-45 rounded-md border border-amber-300/80 bg-gradient-to-br from-indigo-300 via-[#5B7CFA] to-[#1E3A8A] shadow-[0_0_18px_rgba(91,124,250,0.45)]" />
                )}
              </div>

              {/* Meaning label */}
              <div className="text-xs sm:text-sm font-extrabold text-white tracking-wide leading-snug">
                {target.word}
              </div>

              {/* Target lock bar at bottom */}
              <div className="mt-2 pt-1 border-t border-slate-700/50 flex items-center justify-center gap-1 text-[10px] text-slate-400 font-mono">
                {isTargetWrong ? (
                  <span className="text-rose-400 font-bold">Bắn sai mục tiêu</span>
                ) : isTargetCorrectAnswer ? (
                  <span className="text-emerald-300 font-bold">Đáp án chính xác</span>
                ) : selectedIndex === index ? (
                  <span className="text-indigo-300 font-bold animate-pulse">⚡ Chạm lại để BẮN!</span>
                ) : (
                  <>
                    <span>{isTouchDevice ? 'Chạm để bắn' : 'Chạm để khóa'}</span>
                    <span className="text-slate-500">({(target.word || '').length} ký tự)</span>
                  </>
                )}
              </div>
            </button>
          );
        })}

        {/* Space Cannon / Blaster at the bottom */}
        <div className="absolute bottom-2 flex -translate-x-1/2 flex-col items-center pointer-events-none transition-all duration-200" style={{ left: `${selectedIndex === null ? 50 : 18 + selectedIndex * 32.5}%` }}>
          <div className={`w-3.5 h-7 rounded-t-md bg-gradient-to-t from-[#1E3A8A] to-indigo-400 shadow-[0_0_12px_#6384FF] transition-all duration-150 ${isShooting ? 'scale-y-125 -translate-y-1' : ''}`} />
          <div className="w-14 h-6 rounded-t-xl bg-gradient-to-r from-slate-700 via-slate-600 to-slate-700 border-t-2 border-indigo-400/80 flex items-center justify-center shadow-lg">
            <div className="w-2.5 h-2.5 rounded-full bg-indigo-400 animate-pulse shadow-[0_0_6px_#6384FF]" />
          </div>
          <div className="w-20 h-3 rounded-t-lg bg-slate-800 border-t border-slate-600" />
        </div>
      </div>

      {/* Cockpit / Weapon Control Console */}
      <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          {isTouchDevice ? (
            'Chạm trực tiếp vào thiên thạch để bắn mục tiêu'
          ) : (
            <>
              <span className="md:hidden">Chạm trực tiếp vào thiên thạch để bắn mục tiêu</span>
              <span className="hidden md:inline">Chọn thiên thạch · phím 1-3 chọn · Space bắn</span>
            </>
          )}
        </p>
        <button
          disabled={ended || selectedIndex === null}
          type="button"
          data-testid="blast-shoot"
          onClick={() => handleShoot()}
          className="w-full sm:w-auto px-7 py-3.5 min-h-[48px] rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-extrabold tracking-wider uppercase text-sm shadow-lg shadow-[#1E3A8A]/30 flex items-center justify-center gap-2 transition-all transform active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Bắn mục tiêu</span>
          {!isTouchDevice && <kbd className="hidden md:inline rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Space</kbd>}
        </button>
      </div>

      {/* Tactical Status Message */}
      <p
        role="status"
        className={`min-h-6 text-center text-sm font-bold tracking-wide transition-all ${
          message.includes('Bắn trúng')
            ? 'text-emerald-400 animate-bounce'
            : message.includes('trượt') || message.includes('Hết lượt') || message.includes('Bắn sai') || message.includes('Hết giờ')
            ? 'text-rose-400'
            : 'text-slate-400'
        }`}
      >
        {message}
      </p>

      {/* Optional Hint (only if showHints is ON) */}
      {showHints && (
        <div className="p-3 rounded-lg bg-slate-800/70 border border-amber-500/30 text-amber-200 space-y-1.5">
          <p className="text-center text-xs font-semibold text-amber-300">
            Gợi ý từ cần tìm
          </p>
          <WordHint answer={targets[answerIndex]?.word || ''} />
        </div>
      )}
    </div>
  );
}

