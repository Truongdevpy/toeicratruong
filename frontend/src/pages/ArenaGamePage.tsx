import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';
import { WordHint } from '../components/games/WordHint';

import { BlastGame } from '../components/games/BlastGame';

import photoBank from '../data/gamePhotoBank.json';

import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { preloadQuestionImage } from '../components/QuestionImage';

import { normalizePlaybackSpeed, MIN_PLAYBACK_SPEED } from '../utils/playbackSpeed';

// -*- coding: utf-8 -*-



import React, { useState, useEffect, useEffectEvent, useRef, useMemo, useCallback } from 'react';
import { backendAssetUrl } from '../services/backendUrl';

import { useSafeTimers } from '../hooks/useSafeTimers';

import { useSettings } from '../context/SettingsContext';

import { useAuth } from '../context/AuthContext';



import {



  ArrowLeft,

  Trophy,



  Zap,



  CheckCircle2,



  XCircle,



  HelpCircle,

  Lightbulb,

  LightbulbOff,





  RotateCcw,



  Sparkles,









  Check,



  Undo2



} from 'lucide-react';



import {



  GameId,



  GameDefinition,



  QuestionCountChoice,

  GameTimeLimitChoice,





} from '../components/games/gameTypes';



import {



  GAME_DEFINITIONS,



  GAME_CATEGORY_GROUPS,





} from '../components/games/gameConfig';



import { gameStorageService } from '../components/games/gameStorageService';



import { GameCard } from '../components/games/GameCard';





import { GameSetupModal } from '../components/games/GameSetupModal';

import { getVocabularyGamePool, GAME_VOCAB_FULL_POOL, prioritizeUnplayedItems } from '../components/games/gameDataService';



import rawGameData from '../data/arenaGamesData.json';

import { AuthRequiredGate } from '../components/AuthRequiredGate';



import { sfx } from '../lib/sfx';

import '../components/games/blastGame.css';







interface ArenaGamePageProps {



  onNavigate?: (path: string) => void;



  onFocusModeChange?: (active: boolean) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;



}







export const ArenaGamePage: React.FC<ArenaGamePageProps> = ({

  onNavigate,

  onFocusModeChange,

  onOpenAuth,

  onOpenRBAC

}) => {

  const { settings } = useSettings();

  const { user } = useAuth();

  const userId = user?.id;

  const isDark = settings?.theme === 'dark';



  useEffect(() => {

    if (!user && onFocusModeChange) {

      onFocusModeChange(false);

    }

  }, [user, onFocusModeChange]);



  // Navigation / Active View



  const [activeGame, setActiveGame] = useState<GameDefinition | null>(null);



  const [selectedGameForModal, setSelectedGameForModal] = useState<GameDefinition | null>(null);







  // Game Options & Preferences



  const [gameCount, setGameCount] = useState<QuestionCountChoice>(10);

  const [gameTimeLimit, setGameTimeLimit] = useState<GameTimeLimitChoice>('infinite');



  const [gameOptionId, setGameOptionId] = useState<string>('all');



  const [showHints, setShowHints] = useState<boolean>(true);







  // Gameplay common state



  const [_currentIndex, setCurrentIndex] = useState<number>(0);



  const [score, setScore] = useState<number>(0);



  const [_streak, setStreak] = useState<number>(0);



  const [_isGameOver, setIsGameOver] = useState<boolean>(false);



  const [_feedback, setFeedback] = useState<'idle' | 'correct' | 'wrong'>('idle');

  const [gameSessionNonce, setGameSessionNonce] = useState<number>(0);







  // Stats



  const [statsMap, setStatsMap] = useState<Record<string, { highScore: number; playCount: number }>>({});



  const lastPlayedGameId = useMemo(() => gameStorageService.getLastPlayedGameId(userId), [userId]);







  // Reload stats helper



  const refreshStats = () => {



    const nextMap: Record<string, { highScore: number; playCount: number }> = {};



    for (const g of GAME_DEFINITIONS) {



      nextMap[g.id] = gameStorageService.getStats(g.id, userId);



    }



    setStatsMap(nextMap);



  };







  useEffect(() => {



    refreshStats();



  }, [userId]);







  // Read Deeplink URL params on initial mount



  useEffect(() => {



    try {



      const params = new URLSearchParams(window.location.search);



      const gameParam = params.get('game') as GameId | null;



      const countParam = params.get('count');



      const optParam = params.get('opt');



      const hintParam = params.get('hint');







      if (gameParam) {



        const found = GAME_DEFINITIONS.find((g) => g.id === gameParam);



        if (found) {



          const pref = gameStorageService.getPreferences(found.id, 'all', userId);



          const parsedCount: QuestionCountChoice =



            countParam === 'infinite' ? 'infinite' : countParam ? (Number(countParam) as QuestionCountChoice) : pref.questionCount;



          const parsedOpt = optParam || pref.selectedOptionId;



          const parsedHints = hintParam !== null ? hintParam === '1' || hintParam === 'true' : pref.showHints !== undefined ? pref.showHints : true;







          setGameCount(parsedCount);



          setGameOptionId(parsedOpt);



          setShowHints(parsedHints);



          setActiveGame(found);



          if (onFocusModeChange) onFocusModeChange(true);



        }



      }



    } catch {}



  }, [userId]);







  // Notify focus mode & sync URL



  const updateUrlParam = (gameId: string | null) => {



    try {



      const url = new URL(window.location.href);



      if (gameId) {



        url.searchParams.set('game', gameId);



        if (gameCount) url.searchParams.set('count', String(gameCount));



        if (gameOptionId) url.searchParams.set('opt', gameOptionId);



        url.searchParams.set('hint', showHints ? '1' : '0');



      } else {



        url.searchParams.delete('game');



        url.searchParams.delete('count');



        url.searchParams.delete('opt');



        url.searchParams.delete('hint');



      }



      window.history.replaceState({}, '', url.toString());



    } catch {}



  };







  const handleOpenModal = (game: GameDefinition) => {



    setSelectedGameForModal(game);



  };







  const handleStartGame = (gameId: GameId, count: QuestionCountChoice, optionId: string, hintsEnabled: boolean, timeLimit: GameTimeLimitChoice = 'infinite') => {



    const game = GAME_DEFINITIONS.find((g) => g.id === gameId);



    if (!game) return;







    gameStorageService.savePreferences(gameId, {



      questionCount: count,



      timeLimit,



      selectedOptionId: optionId,



      showHints: hintsEnabled



    }, userId);







    setGameCount(count);

    setGameTimeLimit(timeLimit);



    setGameOptionId(optionId);



    setShowHints(hintsEnabled);



    setSelectedGameForModal(null);



    setActiveGame(game);

    setGameSessionNonce(Date.now());



    setCurrentIndex(0);



    setScore(0);



    setStreak(0);



    setIsGameOver(false);



    setFeedback('idle');







    if (onFocusModeChange) onFocusModeChange(true);







    try {



      const url = new URL(window.location.href);



      url.searchParams.set('game', gameId);



      url.searchParams.set('count', String(count));



      url.searchParams.set('opt', optionId);



      url.searchParams.set('hint', hintsEnabled ? '1' : '0');



      window.history.replaceState({}, '', url.toString());



    } catch {}



  };







    const handleToggleHints = () => {

    const next = !showHints;

    setShowHints(next);

    if (activeGame) {

      gameStorageService.savePreferences(activeGame.id, {

        questionCount: gameCount,

        selectedOptionId: gameOptionId,

        showHints: next

      }, userId);

      try {

        const url = new URL(window.location.href);

        url.searchParams.set('hint', next ? '1' : '0');

        window.history.replaceState({}, '', url.toString());

      } catch {}

    }

  };



  const handleExitGame = () => {



    if (activeGame && score > 0) {



      gameStorageService.recordGameResult(activeGame.id, score, userId);



      refreshStats();



    }



    setActiveGame(null);



    setIsGameOver(false);



    if (onFocusModeChange) onFocusModeChange(false);



    updateUrlParam(null);



  };







  // Featured game: last played or Word Blast by default



  const _featured = useMemo(() => {



    if (lastPlayedGameId) {



      const found = GAME_DEFINITIONS.find((g) => g.id === lastPlayedGameId);



      if (found) return found;



    }



    return GAME_DEFINITIONS[0];



  }, [lastPlayedGameId]);



  if (!user) {

    return (

      <AuthRequiredGate

        featureName="Đấu trường mini-game TOEIC (Arena Games)"

        featureDesc="Luyện phản xạ nhanh với 10 mini-game: Nghe chép Part 1-2, Bắn từ vựng, Cơn mưa từ và Nối từ. Vui lòng đăng nhập để tham gia đấu trường và lưu điểm số."

        onNavigate={onNavigate || (() => {})}

        onOpenAuth={onOpenAuth}

        onOpenRBAC={onOpenRBAC}

      />

    );

  }



  return (



    <div className={`min-h-screen flex flex-col transition-colors ${isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-800"}`}>



      {/* If playing a game, render edge-to-edge game arena */}



      {activeGame ? (



        <GameArenaPlayArea

          key={`${activeGame.id}-${gameOptionId}-${gameCount}-${gameSessionNonce}`}



          game={activeGame}

          userId={userId}



          questionCount={gameCount}

          timeLimit={gameTimeLimit}



          optionId={gameOptionId}



          showHints={showHints}

          onToggleHints={handleToggleHints}



          onExit={handleExitGame}



          onRecordScore={(pts) => {



            gameStorageService.recordGameResult(activeGame.id, pts, userId);



            refreshStats();



          }}



        />



      ) : (



        /* Game Hub Screen */



        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">



          {/* Header */}



          {onNavigate && (

            <div className="flex items-center justify-between border-b pb-4 border-slate-200/80 dark:border-slate-800/80">

              <button

                onClick={() => onNavigate('/practice')}

                className={`inline-flex items-center gap-2 text-sm font-semibold transition-colors cursor-pointer ${isDark ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-slate-900"}`}

              >

                <ArrowLeft className="w-4 h-4" /> Quay lại Luyện tập

              </button>

            </div>

          )}



          {/* Categorized Game Grid */}



          <div className="space-y-12">



            {GAME_CATEGORY_GROUPS.map((group) => {



              const gamesInGroup = GAME_DEFINITIONS.filter((g) => g.category === group.key);



              return (



                <div key={group.key} className="space-y-5">



                  <div className={`flex items-end justify-between border-b pb-3 ${isDark ? "border-slate-800/60" : "border-slate-200"}`}>

                    <div>



                      <h2 className={`text-2xl font-bold flex items-center gap-3 ${isDark ? "text-white" : "text-slate-900"}`}>

                        <span



                          className="w-2.5 h-6 rounded-md"



                          style={{ backgroundColor: group.accentColor }}



                        />



                        {group.title}



                      </h2>



                      <p className={`text-xs sm:text-sm mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}>{group.description}</p>



                    </div>



                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-md ${isDark ? "text-slate-400 bg-slate-900 border border-slate-800" : "text-slate-600 bg-slate-100 border border-slate-200"}`}>

                      {group.badge}



                    </span>



                  </div>







                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">



                    {gamesInGroup.map((game) => (



                      <GameCard



                        key={game.id}



                        game={game}



                        highScore={statsMap[game.id]?.highScore || 0}



                        playCount={statsMap[game.id]?.playCount || 0}



                        onSelect={handleOpenModal}



                      />



                    ))}



                  </div>



                </div>



              );



            })}



          </div>



        </div>



      )}







      {/* Setup Modal */}



      {selectedGameForModal && (



        <GameSetupModal



          game={selectedGameForModal}



          initialPreference={gameStorageService.getPreferences(selectedGameForModal.id, 'all', userId)}



          isOpen={Boolean(selectedGameForModal)}



          onClose={() => setSelectedGameForModal(null)}



          onStart={(count, optionId, hints, timeLimit) =>



            handleStartGame(selectedGameForModal.id, count, optionId, hints, timeLimit)



          }



        />



      )}



    </div>



  );



};







/* -------------------------------------------------------------



 *  FULL EDGE-TO-EDGE GAME PLAY AREA (WORKSPACE)



 * ------------------------------------------------------------- */







interface GameArenaPlayAreaProps {



  game: GameDefinition;



  questionCount: QuestionCountChoice;

  timeLimit?: GameTimeLimitChoice;



  optionId: string;



  showHints: boolean;

  userId?: string | number;

  onToggleHints?: () => void;



  onExit: () => void;



  onRecordScore: (score: number) => void;



}







const QUESTION_SECONDS: Record<Exclude<GameId, 'word_blast'>, number> = {

  quiz: 15,

  word_rain: 8,

  match_words: 45,

  collocation: 20,

  grammar: 30,

  sentence_build: 40,

  dictation: 60,

  photo_match: 25,

};



export const GameArenaPlayArea: React.FC<GameArenaPlayAreaProps> = ({



  game,



  questionCount,

  timeLimit = 'infinite',



  optionId,



  showHints,

  userId,

  onToggleHints,



  onExit,



  onRecordScore



}) => {




  const [score, setScore] = useState<number>(0);



  const [streak, setStreak] = useState<number>(0);



  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const [sessionId, setSessionId] = useState<number>(() => (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test' ? 0 : Date.now()));



  const [isFinished, setIsFinished] = useState<boolean>(false);

  const [answeredCount, setAnsweredCount] = useState(0);

  const [correctCount, setCorrectCount] = useState(0);

  const [startedAt, setStartedAt] = useState(() => Date.now());

  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const roundVersion = useRef(0);

  const activeVersion = roundVersion.current;
  const [photoReadyVersion, setPhotoReadyVersion] = useState<number | null>(null);
  const roundReady = game.id !== 'photo_match' || photoReadyVersion === activeVersion;

  const roundSeconds = game.id === 'word_blast' ? null : QUESTION_SECONDS[game.id];

  const [remainingSeconds, setRemainingSeconds] = useState(roundSeconds);

  const [timedOut, setTimedOut] = useState(false);

  const claimedVersion = useRef<number | null>(null);

  const deadline = useRef(0);



  useEffect(() => {

    if (isFinished) return;

    const timer = window.setInterval(() => {

      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));

    }, 1000);

    return () => window.clearInterval(timer);

  }, [isFinished, startedAt]);



  const [gameTimeLeft, setGameTimeLeft] = useState<number | null>(

    typeof timeLimit === 'number' ? timeLimit : null

  );



  useEffect(() => {

    if (isFinished || gameTimeLeft === null) return;

    if (gameTimeLeft <= 0) {

      setIsFinished(true);

      return;

    }

    const timer = window.setInterval(() => {

      setGameTimeLeft((prev) => {

        if (prev === null) return null;

        if (prev <= 1) {

          return 0;

        }

        return prev - 1;

      });

    }, 1000);

    return () => window.clearInterval(timer);

  }, [isFinished, gameTimeLeft]);







  // Sound effects



  const playSfx = (type: 'correct' | 'incorrect' | 'click' | 'levelup') => {



    try {



      sfx.play(type);



    } catch {}



  };







  const totalQuestions = questionCount === 'infinite' ? 999 : questionCount;







  const handleCorrect = (points = 10) => {

    if (activeVersion !== roundVersion.current) return;

    roundVersion.current += 1;

    setAnsweredCount((count) => count + 1);

    setCorrectCount((count) => count + 1);

    setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));



    playSfx('correct');



    const newStreak = streak + 1;



    const bonus = Math.floor(newStreak / 3) * 5;



    const added = points + bonus;



    const nextScore = score + added;



    setScore(nextScore);



    setStreak(newStreak);







    if (questionCount !== 'infinite' && currentIndex + 1 >= totalQuestions) {



      playSfx('levelup');



      setIsFinished(true);



      onRecordScore(nextScore);



    } else {



      setCurrentIndex((prev) => prev + 1);



    }



  };







  const handleWrong = () => {

    if (activeVersion !== roundVersion.current) return;

    roundVersion.current += 1;

    setAnsweredCount((count) => count + 1);

    setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));



    playSfx('incorrect');



    setStreak(0);



    if (questionCount !== 'infinite' && currentIndex + 1 >= totalQuestions) {



      setIsFinished(true);



      onRecordScore(score);



    } else {



      setCurrentIndex((prev) => prev + 1);



    }



  };







  const expireQuestion = useEffectEvent((version: number) => {

    if (version !== roundVersion.current || claimedVersion.current === version) return;

    setTimedOut(true);

    handleWrong();

  });

  const skipPhoto = () => {
    if (activeVersion !== roundVersion.current || claimedVersion.current === activeVersion) return;
    roundVersion.current += 1;
    setTimedOut(false);
    setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    if (questionCount !== 'infinite' && currentIndex + 1 >= totalQuestions) {
      setIsFinished(true);
      onRecordScore(score);
    } else {
      setCurrentIndex((index) => index + 1);
    }
  };



  useEffect(() => {

    if (isFinished || roundSeconds === null || !roundReady) return;

    const version = roundVersion.current;

    deadline.current = Date.now() + roundSeconds * 1000;

    setRemainingSeconds(roundSeconds);

    const timer = window.setInterval(() => {

      if (version !== roundVersion.current || claimedVersion.current === version) return;

      setRemainingSeconds(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));

      if (Date.now() >= deadline.current) expireQuestion(version);

    }, 250);

    return () => window.clearInterval(timer);

  }, [currentIndex, isFinished, roundSeconds, roundReady]);



  const startFeedback = () => {

    const remainingMs = deadline.current - Date.now();

    if (!roundReady || activeVersion !== roundVersion.current || claimedVersion.current === activeVersion || remainingMs <= 0) return false;

    claimedVersion.current = activeVersion;

    setRemainingSeconds(Math.ceil(remainingMs / 1000));

    setTimedOut(false);

    return true;

  };



  return (



    <div data-testid="game-session" className="flex-1 w-full min-w-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col p-3 sm:p-6 lg:p-8">



      {/* Top Bar Navigation */}



      <div className="w-full max-w-none mx-auto flex flex-wrap items-center justify-between gap-3 py-2 border-b border-slate-200 dark:border-slate-800/80 mb-4">



        <button



          onClick={onExit}



          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-sm font-semibold cursor-pointer"



        >



            <ArrowLeft className="w-4 h-4" /> Thoát



        </button>







        <div className="flex items-center gap-3">



          <span



            className="w-3 h-3 rounded-full"



            style={{ backgroundColor: game.color }}



          />



          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{game.title}</h2>



          <span className="inline-block text-xs px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700">



            {questionCount === 'infinite' ? 'Chế độ Vô hạn' : `Câu ${currentIndex + 1} / ${totalQuestions}`}



          </span>



        </div>







        <div className="flex items-center gap-3 sm:gap-4">

          {onToggleHints && (

            <button

              type="button"

              aria-label={showHints ? "Tắt gợi ý" : "Bật gợi ý"}

              onClick={onToggleHints}

              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${

                showHints

                  ? 'bg-amber-500/10 dark:bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'

                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'

              }`}

              title={showHints ? "Đang bật gợi ý - Bấm để tắt cho tất cả màn chơi" : "Đang tắt gợi ý - Bấm để bật"}

            >

              {showHints ? (

                <>

                  <Lightbulb className="w-4 h-4 text-amber-500 fill-amber-500/30" />

                  <span className="hidden sm:inline">Gợi ý: Bật</span>

                </>

              ) : (

                <>

                  <LightbulbOff className="w-4 h-4 text-slate-400" />

                  <span className="hidden sm:inline">Gợi ý: Tắt</span>

                </>

              )}

            </button>

          )}

          {!isFinished && questionCount === 'infinite' && (

            <button type="button" onClick={() => {

              roundVersion.current += 1;

              setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));

              setIsFinished(true);

              onRecordScore(score);

            }} className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer">

              Dừng và xem kết quả

            </button>

          )}



          {streak >= 2 && (



            <div className="flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/30 animate-pulse">



              <Zap className="w-3.5 h-3.5 fill-amber-400" /> {streak} combo!



            </div>



          )}



          <div className="flex items-center gap-1.5 text-sm sm:text-base font-extrabold text-blue-700 dark:text-blue-400 bg-blue-500/10 px-3.5 py-1 rounded-xl border border-blue-500/30">



            <Trophy className="w-4 h-4" /> {score} <span className="text-xs font-medium">điểm</span>



          </div>



        </div>



        <div className="flex w-full flex-wrap items-center gap-2 text-sm font-semibold tabular-nums" data-testid="game-live-stats">

          {!isFinished && gameTimeLeft !== null && (

            <span role="timer" aria-label="Thời gian ván đấu còn lại" className={`rounded-xl px-3 py-1.5 font-bold ${gameTimeLeft <= 10

              ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200 animate-pulse'

              : 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200'}`}>

              Hết giờ sau {gameTimeLeft}s

            </span>

          )}

          {!isFinished && roundReady && remainingSeconds !== null && (

            <span role="timer" aria-label="Thời gian còn lại" className={`rounded-xl px-3 py-1.5 ${remainingSeconds <= 5

              ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'

              : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'}`}>

              Còn {remainingSeconds}s

            </span>

          )}

          <span className="rounded-xl bg-emerald-100 px-3 py-1.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Đúng {correctCount}</span>

          <span className="rounded-xl bg-rose-100 px-3 py-1.5 text-rose-800 dark:bg-rose-950 dark:text-rose-200">Sai {answeredCount - correctCount}</span>

          {timedOut && <span role="status" className="text-xs text-slate-600 dark:text-slate-300">Câu {isFinished ? currentIndex + 1 : currentIndex} đã hết giờ</span>}

        </div>



      </div>







      {/* Main Game Container - Wide edge-to-edge max-w-none/6xl */}



      <div data-testid="game-content" className="w-full max-w-none mx-auto flex-1 flex flex-col py-3 sm:py-5">



        {isFinished ? (



          <div className="text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-12 shadow-sm dark:shadow-2xl space-y-6">



            <div className="w-20 h-20 mx-auto rounded-lg bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-500/30 flex items-center justify-center">



              <Trophy className="w-10 h-10" />



            </div>



            <div>



              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Kết quả luyện tập</h3>



              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Bạn đã hoàn thành phiên luyện tập xuất sắc.</p>



            </div>



            <div className="inline-flex items-center gap-6 bg-slate-100 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 px-8 py-4 rounded-xl">



              <div>



                <div className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">Tổng điểm</div>



                <div className="text-3xl font-black text-amber-700 dark:text-amber-400">{score} ⭐</div>



              </div>



              <div className="w-px h-10 bg-slate-200 dark:bg-slate-700" />



              <div>



                <div className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">Số câu hoàn thành</div>



                <div className="text-3xl font-black text-blue-700 dark:text-blue-400">{answeredCount}</div>



              </div>



            </div>



            <p data-testid="game-result-accuracy" className="text-slate-800 dark:text-slate-200">

              Đúng {correctCount}/{answeredCount} · {answeredCount ? Math.round(correctCount / answeredCount * 100) : 0}% · {elapsedSeconds} giây

            </p>



            <div className="flex items-center justify-center gap-4 pt-4">



              <button



                onClick={() => {

                  setSessionId(Date.now());

                  setScore(0);

                  setStreak(0);

                  setCurrentIndex(0);
                  setPhotoReadyVersion(null);

                  setIsFinished(false);

                  setAnsweredCount(0);

                  setCorrectCount(0);

                  setStartedAt(Date.now());

                  setElapsedSeconds(0);

                }}



                className="px-6 py-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-semibold flex items-center gap-2 cursor-pointer transition-colors"



              >



                <RotateCcw className="w-4 h-4" /> Chơi lại



              </button>



              <button



                onClick={onExit}



                className="px-8 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold flex items-center gap-2 cursor-pointer shadow-xl shadow-blue-500/25 transition-transform hover:scale-105"



              >



                Tiếp tục trò khác



              </button>



            </div>



          </div>



        ) : (



          <GameSpecificEngine

            key={`${game.id}-${optionId}-${sessionId}`}

            gameId={game.id}

            currentIndex={currentIndex}

            optionId={optionId}

            sessionId={sessionId}

            userId={userId}

            showHints={showHints}

            onCorrect={handleCorrect}

            onWrong={handleWrong}

            onAnswerStart={roundSeconds === null ? undefined : startFeedback}
            onPhotoReady={() => {
              if (activeVersion === roundVersion.current) setPhotoReadyVersion(activeVersion);
            }}
            onSkipPhoto={skipPhoto}

            onForceEnd={() => {



              roundVersion.current += 1;

              setIsFinished(true);



              onRecordScore(score);



            }}



          />



        )}



      </div>







      {/* Footer info */}



      <div className="w-full max-w-none mx-auto pt-4 text-center text-xs text-slate-600 dark:text-slate-500 border-t border-slate-200 dark:border-slate-900 mt-4">



        Luyện mỗi ngày một chút để ghi nhớ lâu hơn.



      </div>



    </div>



  );



};







/* -------------------------------------------------------------



 *  GAME SPECIFIC ENGINE DISPATCHER & INDIVIDUAL GAMES



 * ------------------------------------------------------------- */







interface GameEngineProps {



  gameId: GameId;



  currentIndex: number;



  optionId: string;



  showHints: boolean;

  sessionId?: number | string;

  userId?: string | number;

  onCorrect: (points?: number) => void;



  onWrong: () => void;

  onAnswerStart?: () => boolean;
  onPhotoReady?: () => void;
  onSkipPhoto?: () => void;



  onForceEnd: () => void;



}







const GameSpecificEngine: React.FC<GameEngineProps> = (props) => {



  switch (props.gameId) {



    case 'sentence_build':



      return <SentenceBuildEngine {...props} />;



    case 'word_rain':



      return <WordRainEngine {...props} />;



    case 'match_words':



      return <MatchWordsEngine {...props} />;



    case 'grammar':



      return <GrammarGameEngine {...props} />;



    case 'dictation':



      return <DictationGameEngine {...props} />;



    case 'word_blast':



      return <WordBlastEngine {...props} />;



    case 'quiz':



      return <VocabQuizEngine {...props} />;



    case 'collocation':



      return <CollocationEngine {...props} />;



    case 'photo_match':



      return <PhotoMatchEngine {...props} />;



    default:



      return <VocabQuizEngine {...props} />;



  }



};







/* -------------------------------------------------------------



 *  1. SENTENCE BUILD GAME (GHÉP CÂU)



 * ------------------------------------------------------------- */



export const SentenceBuildEngine: React.FC<GameEngineProps> = ({



  currentIndex,

  optionId,

  showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();

  // Pool of grammar/listening sentences filtered by level / complexity

  const sentencePool = useMemo(() => {

    const list: { text: string; vi: string; level?: string }[] = [];

    if (rawGameData.listening) {

      for (const item of rawGameData.listening) {

        if (item.sentence && item.sentence.length > 10) {

          const text = item.sentence.replace(/[.,?!]/g, '').trim();

          const wordCount = text.split(/\s+/).length;

          const level = wordCount <= 6 ? 'level1' : wordCount <= 10 ? 'level2' : 'level3';

          list.push({ text, vi: item.translation_vi || 'Sắp xếp câu chuẩn TOEIC', level });

        }

      }

    }

    const filtered = (!optionId || optionId === 'all')

      ? list

      : list.filter((s) => s.level === optionId);

    const base = filtered.length > 0 ? filtered : (list.length > 0 ? list : [

      { text: 'The manager scheduled a meeting yesterday', vi: 'Quản lý đã xếp lịch một cuộc họp hôm qua.', level: 'level1' },

      { text: 'Please review the financial report carefully', vi: 'Vui lòng xem lại báo cáo tài chính cẩn thận.', level: 'level2' },

      { text: 'All visitors must register at the reception desk', vi: 'Tất cả khách viếng thăm phải đăng ký tại bàn lễ tân.', level: 'level3' }

    ]);

    if (!sessionId) return base;

    const played = gameStorageService.getPlayedWords('listening', userId);

    return prioritizeUnplayedItems(base, played, (item) => item.text || '', sessionId);

  }, [optionId, sessionId, userId]);







  const currentItem = sentencePool[currentIndex % sentencePool.length];



  useEffect(() => {

    if (sessionId && currentItem?.text) {

      gameStorageService.recordPlayedWord('listening', currentItem.text, userId);

    }

  }, [currentItem?.text, sessionId, userId]);



  const targetWords = useMemo(() => currentItem.text.split(/\s+/), [currentItem]);







  // Scrambled pool



  const [availableWords, setAvailableWords] = useState<{ id: string; word: string }[]>([]);



  const [selectedWords, setSelectedWords] = useState<{ id: string; word: string }[]>([]);



  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');



  const [attempts, setAttempts] = useState<number>(0);

  const sentenceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearSafeTimeout(sentenceTimer.current), [currentIndex]);







  // Initialize words for current question



  useEffect(() => {



    const tokens = targetWords.map((w, idx) => ({ id: `${w}-${idx}`, word: w }));



    // Shuffle



    const shuffled = [...tokens].sort(() => Math.random() - 0.5);



    setAvailableWords(shuffled);



    setSelectedWords([]);



    setStatus('idle');



    setAttempts(0);



  }, [currentIndex, targetWords]);







  const handlePickWord = (item: { id: string; word: string }) => {



    if (status !== 'idle') return;



    setAvailableWords((prev) => prev.filter((w) => w.id !== item.id));



    const nextSelected = [...selectedWords, item];



    setSelectedWords(nextSelected);







    // Auto-check if all words are picked



    if (nextSelected.length === targetWords.length) {



      checkAnswer(nextSelected);



    }



  };







  const handleRemoveWord = (item: { id: string; word: string }) => {



    if (status !== 'idle') return;



    setSelectedWords((prev) => prev.filter((w) => w.id !== item.id));



    setAvailableWords((prev) => [...prev, item]);



  };







  const checkAnswer = (selected: { id: string; word: string }[]) => {

    if (onAnswerStart?.() === false) return;



    const userSentence = selected.map((s) => s.word.toLowerCase()).join(' ');



    const targetSentence = targetWords.map((w) => w.toLowerCase()).join(' ');







    if (userSentence === targetSentence) {



      setStatus('correct');



      sentenceTimer.current = setSafeTimeout(() => {



        onCorrect(15);



      }, 1000);



    } else {



      setStatus('wrong');



      setAttempts(2);

      sentenceTimer.current = setSafeTimeout(() => onWrong(), 1500);



    }



  };







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">



      {/* Title & Prompt */}



      <div className="text-center space-y-2">



        <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">



          Ghép từ thành câu hoàn chỉnh



        </span>



        <h3 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white">



          {currentItem.vi ? currentItem.vi : 'Chạm các từ theo đúng trật tự ngữ pháp'}



        </h3>



        {showHints && (



          <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-center gap-1">



            <HelpCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" /> Ghép đủ {targetWords.length} từ để tự kiểm tra và chuyển câu



          </p>



        )}



      </div>







      {/* Answer Drop Area */}



      <div



        className={`min-h-[90px] sm:min-h-[110px] p-4 sm:p-6 rounded-xl border-2 border-dashed flex flex-wrap items-center justify-center gap-2.5 transition-all ${selectedWords.length > 0 ? "border-indigo-500 bg-indigo-500/10" : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40"}`}



      >



        {selectedWords.length === 0 ? (



          <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-500 select-none">



            Chạm vào các từ bên dưới để đưa vào câu...



          </span>



        ) : (



          selectedWords.map((item) => (



            <button



              key={item.id}



              onClick={() => handleRemoveWord(item)}



              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-rose-600 text-white font-bold text-sm sm:text-base shadow-md transition-all transform hover:scale-95 cursor-pointer flex items-center gap-1.5"



            >



              <span>{item.word}</span>



            </button>



          ))



        )}



      </div>







      {/* Feedback banner */}



      {showHints && <WordHint answer={currentItem.text} />}



      {status === 'correct' && (



        <div className="flex items-center justify-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-base animate-bounce">



          <CheckCircle2 className="w-5 h-5" /> Chính xác! Tuyệt vời!



        </div>



      )}



      {status === 'wrong' && (



        <div className="flex flex-col items-center justify-center gap-1 text-rose-700 dark:text-rose-400 font-semibold text-sm">



          <div className="flex items-center gap-1.5">



            <XCircle className="w-4 h-4" /> Chưa chính xác! {attempts < 2 ? 'Thử lại nhé!' : 'Đáp án chuẩn:'}



          </div>



          {attempts >= 2 && (



            <div className="text-slate-900 dark:text-white font-bold text-base mt-1 bg-slate-100 dark:bg-slate-800 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700">



              {currentItem.text}



            </div>



          )}



        </div>



      )}







      {/* Word Options Available */}



      <div className="space-y-3">



        <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider text-center">



          Các từ cần ghép:



        </div>



        <div className="flex flex-wrap items-center justify-center gap-2.5 min-h-[60px]">



          {availableWords.map((item) => (



            <button



              key={item.id}



              onClick={() => handlePickWord(item)}



              className="px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 border border-slate-300 dark:border-slate-700/80 hover:border-indigo-500 text-slate-800 dark:text-slate-200 hover:text-white font-semibold text-sm sm:text-base shadow-md transition-all transform hover:scale-105 active:scale-95 cursor-pointer"



            >



              {item.word}



            </button>



          ))}



        </div>



      </div>







      {/* Controls: Reset / Check button */}



      <div className="flex items-center justify-center gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">



        <button



          onClick={() => {



            const tokens = targetWords.map((w, idx) => ({ id: `${w}-${idx}`, word: w }));



            setAvailableWords(tokens.sort(() => Math.random() - 0.5));



            setSelectedWords([]);



            setStatus('idle');



          }}



          disabled={selectedWords.length === 0}



          className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"



        >



          <Undo2 className="w-4 h-4" /> Đặt lại



        </button>







        {selectedWords.length > 0 && selectedWords.length < targetWords.length && (



          <button



            onClick={() => checkAnswer(selectedWords)}



            className="px-4 sm:px-6 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-sm shadow-lg shadow-indigo-500/25 flex items-center gap-2 cursor-pointer transition-transform hover:scale-105"



          >



            <Check className="w-4 h-4" /> Kiểm tra ngay



          </button>



        )}



      </div>



    </div>



  );



};







/* -------------------------------------------------------------



 *  2. WORD RAIN GAME (MƯA TỪ HIỆN ĐẠI CÓ CANVAS & BẮN CHẶN)



 * ------------------------------------------------------------- */



export const WordRainEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();

  const vocabList = useMemo(() => {

    const source = sessionId ? GAME_VOCAB_FULL_POOL : (rawGameData.vocab || []);

    const pool = getVocabularyGamePool(source, optionId);

    if (!sessionId) return pool;

    const played = gameStorageService.getPlayedWords('vocab', userId);

    return prioritizeUnplayedItems(pool, played, (item) => item.word || item.id || '', sessionId);

  }, [optionId, sessionId, userId]);



  const currentWordObj = vocabList[currentIndex % vocabList.length] || {

    word: 'contract',

    meaning: 'hợp đồng',

    ipa: '/ˈkɑːn.trækt/',

    pos: 'n'

  };



  useEffect(() => {

    if (sessionId && currentWordObj?.word) {

      gameStorageService.recordPlayedWord('vocab', currentWordObj.word, userId);

    }

  }, [currentWordObj?.word, sessionId, userId]);







  const [inputVal, setInputVal] = useState<string>('');

  const [dropY, setDropY] = useState<number>(10); // percentage from top 10% to 85%

  const [isBlasted, setIsBlasted] = useState<boolean>(false);

  const [isShooting, setIsShooting] = useState<boolean>(false);

  const [isWrongShot, setIsWrongShot] = useState<boolean>(false);

  const [feedbackMsg, setFeedbackMsg] = useState<string>('');

  const answeredRef = useRef(false);

  const shootTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);



  const inputRef = useRef<HTMLInputElement>(null);



  // Auto focus input whenever question changes or component mounts

  useEffect(() => {

    const focusInput = () => {

      if (inputRef.current) {

        inputRef.current.focus({ preventScroll: true });

      }

    };



    focusInput();

    const rafId = requestAnimationFrame(focusInput);

    const timer = setSafeTimeout(focusInput, 60);



    return () => {

      cancelAnimationFrame(rafId);

      clearSafeTimeout(timer);

    };

  }, [currentIndex]);



  // Global keydown listener: typing anywhere automatically directs input to the text box

  useEffect(() => {

    const handleGlobalKeyDown = (e: KeyboardEvent) => {

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Tab' || e.key === 'Escape') return;



      if (document.activeElement !== inputRef.current && inputRef.current) {

        if (e.key.length === 1 || e.key === 'Backspace') {

          inputRef.current.focus({ preventScroll: true });

        }

      }

    };



    window.addEventListener('keydown', handleGlobalKeyDown);

    return () => window.removeEventListener('keydown', handleGlobalKeyDown);

  }, []);



  // Rain falling animation loop

  useEffect(() => {

    setDropY(10);

    setInputVal('');

    setIsBlasted(false);

    setIsShooting(false);

    setIsWrongShot(false);

    setFeedbackMsg('');

    answeredRef.current = false;



    let currentDrop = 10;

    const interval = setInterval(() => {

      if (currentDrop >= 82) {

        clearInterval(interval);

        setDropY(85);

        if (!onAnswerStart && !answeredRef.current) onWrong();

        return;

      }

      // Cover the 72% falling distance in about eight seconds (70 ms ticks).

      currentDrop += (72 * 70) / 8000;

      setDropY(currentDrop);

    }, 70);



    return () => {

      clearInterval(interval);

      if (shootTimerRef.current) clearSafeTimeout(shootTimerRef.current);

      if (wrongTimerRef.current) clearSafeTimeout(wrongTimerRef.current);

    };

  }, [currentIndex]);



  const handleSubmit = (e?: React.FormEvent) => {

    if (e) e.preventDefault();

    if (isBlasted || answeredRef.current) return;



    const trimmed = inputVal.trim();

    if (!trimmed) {

      setIsWrongShot(true);

      setFeedbackMsg('⚠️ Hãy gõ từ tiếng Anh trước khi bắn!');

      try { sfx.play('incorrect'); } catch {}

      inputRef.current?.focus();

      if (wrongTimerRef.current) clearSafeTimeout(wrongTimerRef.current);

      wrongTimerRef.current = setSafeTimeout(() => {

        setIsWrongShot(false);

      }, 500);

      return;

    }



    // Trigger visual laser shot & sound

    setIsShooting(true);

    try { sfx.play('click'); } catch {}

    if (shootTimerRef.current) clearSafeTimeout(shootTimerRef.current);

    shootTimerRef.current = setSafeTimeout(() => {

      setIsShooting(false);

    }, 350);



    const normalize = (s?: string) => (s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

    const cleanInput = normalize(trimmed);

    const cleanTarget = normalize(currentWordObj.word);



    const isMatch =

      cleanInput === cleanTarget ||

      (cleanTarget === 'license' && cleanInput === 'licence') ||

      (cleanTarget === 'licence' && cleanInput === 'license') ||

      (cleanTarget === 'finalize' && cleanInput === 'finalise') ||

      (cleanTarget === 'finalise' && cleanInput === 'finalize') ||

      (cleanTarget === 'organize' && cleanInput === 'organise') ||

      (cleanTarget === 'organise' && cleanInput === 'organize');



    if (isMatch) {

      if (onAnswerStart?.() === false) return;

      answeredRef.current = true;

      setIsBlasted(true);

      setIsWrongShot(false);

      setFeedbackMsg(`💥 BẮN HẠ THÀNH CÔNG: "${(currentWordObj.word || '').toUpperCase()}"! (+20 điểm)`);

      try { sfx.play('correct'); } catch {}



      setSafeTimeout(() => {

        onCorrect(20);

      }, 500);

    } else {

      // Wrong shot: Laser missed

      setIsWrongShot(true);

      setFeedbackMsg(`⚡ Bắn trượt! "${trimmed}" chưa đúng, hãy thử lại!`);

      try { sfx.play('incorrect'); } catch {}



      inputRef.current?.select();

      if (wrongTimerRef.current) clearSafeTimeout(wrongTimerRef.current);

      wrongTimerRef.current = setSafeTimeout(() => {

        setIsWrongShot(false);

      }, 600);

    }

  };



  return (

    <div

      onClick={() => inputRef.current?.focus()}

      className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl flex flex-col items-center space-y-6 cursor-default"

    >

      {/* Top Banner */}

      <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-3">

        <span className="font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400 flex items-center gap-1.5">

          🌧️ Cơn mưa từ TOEIC · Bắn hạ trước khi chạm đất!

        </span>

        {showHints && <WordHint answer={currentWordObj.word || ''} />}

      </div>



      {/* Sky Canvas Drop Area */}

      <div

        onClick={() => inputRef.current?.focus()}

        className="relative w-full h-[320px] sm:h-[360px] bg-gradient-to-b from-sky-50 dark:from-slate-950 via-white dark:via-slate-900 to-blue-100/50 dark:to-indigo-950/40 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-inner flex flex-col justify-between cursor-text"

      >

        {/* Sky Stars */}

        <div className="absolute inset-0 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:24px_24px] opacity-20 pointer-events-none" />



        {/* Laser Beam Shooting Animation */}

        {isShooting && (

          <div

            data-testid="word-rain-laser"

            className={`absolute left-1/2 -translate-x-1/2 w-1.5 sm:w-2 rounded-full z-20 pointer-events-none transition-all ${

              isWrongShot

                ? 'bg-gradient-to-t from-rose-500 via-amber-400 to-white shadow-[0_0_18px_rgba(244,63,94,0.9)] blast-shake'

                : 'bg-gradient-to-t from-cyan-400 via-sky-300 to-white shadow-[0_0_20px_rgba(56,189,248,1)]'

            }`}

            style={{

              bottom: '0px',

              height: `${Math.max(20, 100 - dropY)}%`,

            }}

          />

        )}



        {/* Falling Target Cloud/Drop */}

        <div

          data-testid="falling-target-cloud"

          className={`absolute left-1/2 -translate-x-1/2 w-max max-w-[90%] transition-all duration-75 flex flex-col items-center text-center ${

            isBlasted ? 'scale-125 opacity-0 transition-all duration-500 pointer-events-none' : ''

          }`}

          style={{ top: `${dropY}%` }}

        >

          <div

            className={`px-6 py-3 rounded-xl text-white font-extrabold text-base sm:text-xl shadow-xl flex items-center gap-2 transition-all ${

              isBlasted

                ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-green-600 shadow-emerald-500/50 scale-110'

                : isWrongShot

                  ? 'bg-gradient-to-r from-rose-600 to-red-600 shadow-rose-500/40 animate-shake-wrong'

                  : 'bg-[#1E3A8A] shadow-[#1E3A8A]/25 border border-indigo-400/40 animate-pulse'

            }`}

          >

            <span>{isBlasted ? '💥' : isWrongShot ? '🛡️' : '🎯'}</span>

            <span>{isBlasted ? `BẮN TRÚNG: ${(currentWordObj.word || '').toUpperCase()}!` : currentWordObj.meaning}</span>

          </div>

          {currentWordObj.ipa && !isBlasted && (

            <span className="text-xs text-cyan-700 dark:text-cyan-300/80 font-mono mt-1">{currentWordObj.ipa}</span>

          )}

        </div>



        {/* Laser Defense Line (Warning threshold) */}

        <div className="absolute bottom-10 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-rose-500 to-transparent shadow-[0_0_12px_rgba(244,63,94,0.8)]" />

        <div className="absolute bottom-3 left-4 text-[10px] font-bold uppercase tracking-widest text-rose-700 dark:text-rose-400/80">

          VẠCH CẢNH BÁO VA CHẠM

        </div>

      </div>



      {/* Shooter Input Box */}

      <form

        onSubmit={handleSubmit}

        className="w-full max-w-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3"

      >

        <div className="relative flex-1 min-w-0">

          <input

            ref={inputRef}

            type="text"

            autoFocus

            readOnly={isBlasted}

            value={inputVal}

            onChange={(e) => {

              if (isBlasted) return;

              setInputVal(e.target.value);

              if (isWrongShot) setIsWrongShot(false);

            }}

            onKeyDown={(e) => {

              if (e.key === 'Enter') {

                e.preventDefault();

                handleSubmit();

              }

            }}

            placeholder="Gõ từ tiếng Anh tương ứng..."

            className={`w-full px-5 py-4 rounded-lg bg-slate-50 dark:bg-slate-950 border-2 font-bold text-lg outline-none transition-all placeholder:text-slate-500 dark:placeholder:text-slate-600 ${

              isWrongShot

                ? 'border-rose-500 ring-4 ring-rose-500/20 text-rose-600 dark:text-rose-400 animate-shake-wrong'

                : 'border-slate-300 dark:border-slate-700 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/20 text-slate-900 dark:text-white'

            }`}

          />

          <div className="flex flex-wrap items-center justify-between gap-2 mt-2">

            {showHints ? (

              <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md">

                Gõ đáp án rồi nhấn Enter

              </span>

            ) : <span />}



            {feedbackMsg && (

              <span

                data-testid="word-rain-feedback"

                className={`text-xs font-bold transition-all ${

                  isWrongShot

                    ? 'text-rose-600 dark:text-rose-400'

                    : 'text-emerald-600 dark:text-emerald-400'

                }`}

              >

                {feedbackMsg}

              </span>

            )}

          </div>

        </div>



        <button

          type="submit"

          onClick={(e) => {

            e.preventDefault();

            handleSubmit();

            setSafeTimeout(() => inputRef.current?.focus(), 10);

          }}

          disabled={isBlasted}

          className="w-full sm:w-auto px-6 sm:px-8 py-4 min-h-[50px] rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white font-black text-base shadow-lg shadow-[#1E3A8A]/25 flex items-center justify-center gap-2 transition-transform hover:scale-105 active:scale-95 cursor-pointer flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"

        >

          <Zap className="w-5 h-5 fill-current" /> Bắn!

        </button>

      </form>

    </div>

  );

};







/* -------------------------------------------------------------



 *  3. MATCH WORDS GAME (VOCAB MATCH STYLE)



 * ------------------------------------------------------------- */



interface MatchCard {



  id: string;



  keyId: string; // pairs share the same keyId



  text: string;



  type: 'en' | 'vi';



}







export const MatchWordsEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints: _showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect

}) => {

  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();

  const vocabList = useMemo(() => {

    const source = sessionId ? GAME_VOCAB_FULL_POOL : (rawGameData.vocab || []);

    const pool = getVocabularyGamePool(source, optionId);

    if (!sessionId) return pool;

    const played = gameStorageService.getPlayedWords('vocab', userId);

    return prioritizeUnplayedItems(pool, played, (item) => item.word || item.id || '', sessionId);

  }, [optionId, sessionId, userId]);



  const [isMobile, setIsMobile] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth < 640);

  useEffect(() => {

    const handleResize = () => setIsMobile(window.innerWidth < 640);

    window.addEventListener('resize', handleResize);

    return () => window.removeEventListener('resize', handleResize);

  }, []);



  const pairsPerRound = Math.min(isMobile ? 4 : 6, vocabList.length);

  const matchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);



  const [cards, setCards] = useState<MatchCard[]>([]);



  const [selectedCard, setSelectedCard] = useState<MatchCard | null>(null);



  const [matchedKeyIds, setMatchedKeyIds] = useState<string[]>([]);

  const [justMatchedIds, setJustMatchedIds] = useState<string[]>([]);



  const [wrongPair, setWrongPair] = useState<string[]>([]);



  const [matchFeedback, setMatchFeedback] = useState('');







  // Setup round



  useEffect(() => {



    const roundWords = Array.from({ length: pairsPerRound }, (_, index) =>

      vocabList[(currentIndex * pairsPerRound + index) % vocabList.length],

    );



    if (sessionId && roundWords.length) {

      roundWords.forEach((w) => {

        if (w?.word) gameStorageService.recordPlayedWord('vocab', w.word, userId);

      });

    }



    const generatedCards: MatchCard[] = [];



    roundWords.forEach((w) => {



      generatedCards.push({



        id: `en-${w.id || w.word || ''}`,



        keyId: String(w.id || w.word || ''),



        text: w.word || '',



        type: 'en'



      });



      generatedCards.push({



        id: `vi-${w.id || w.word || ''}`,



        keyId: String(w.id || w.word || ''),



        text: w.meaning || '',



        type: 'vi'



      });



    });







    // Shuffle cards



    setCards([...generatedCards].sort(() => Math.random() - 0.5));



    setSelectedCard(null);



    setMatchedKeyIds([]);

    setJustMatchedIds([]);



    setWrongPair([]);



    setMatchFeedback('');



    return () => clearSafeTimeout(matchTimer.current);

  }, [currentIndex, pairsPerRound, vocabList]);







  const handleCardClick = (card: MatchCard) => {



    if (matchedKeyIds.includes(card.keyId)) return;



    if (wrongPair.length > 0) return; // in animation







    // If first pick



    if (!selectedCard) {



      setSelectedCard(card);



      setMatchFeedback('');



      return;



    }







    // If click same card, deselect



    if (selectedCard.id === card.id) {



      setSelectedCard(null);



      return;



    }







    // If click card of same language type, switch selection



    if (selectedCard.type === card.type) {



      setSelectedCard(card);



      setMatchFeedback('');



      return;



    }







    // Check Match



    if (selectedCard.keyId === card.keyId) {



      // Correct match!



      const nextMatched = [...matchedKeyIds, card.keyId];

      const isTest = Boolean(import.meta.env?.MODE === 'test' || (typeof (globalThis as any).process !== 'undefined' && (globalThis as any).process?.env?.NODE_ENV === 'test'));



      setJustMatchedIds((prev) => [...prev, card.keyId]);

      setSelectedCard(null);



      setMatchFeedback(nextMatched.length === pairsPerRound

        ? 'Ghép đúng tất cả các cặp. Đang chuyển lượt.'

        : 'Ghép đúng!');



      if (isTest) {

        setMatchedKeyIds(nextMatched);



        if (nextMatched.length === pairsPerRound) {

          if (onAnswerStart?.() === false) return;



          matchTimer.current = setSafeTimeout(() => {

            onCorrect(25);

          }, 600);

        }

      } else {

        setSafeTimeout(() => {

          setMatchedKeyIds(nextMatched);



          if (nextMatched.length === pairsPerRound) {

            if (onAnswerStart?.() === false) return;



            matchTimer.current = setSafeTimeout(() => {

              onCorrect(25);

            }, 600);

          }

        }, 350);

      }



    } else {



      // Wrong match: flash red & shake



      setWrongPair([selectedCard.id, card.id]);



      setMatchFeedback('Chưa đúng cặp. Hãy thử lại.');



      matchTimer.current = setSafeTimeout(() => {



        setWrongPair([]);



        setSelectedCard(null);



      }, 700);



    }



  };







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">



      {/* Header */}



      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">



        <div>



          <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-[#EEF2FF] text-[#1E3A8A] dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">



            Ghép cặp từ vựng & nghĩa



          </span>



          <h3 className="text-xl font-bold text-slate-900 dark:text-white mt-1">Chạm 1 thẻ tiếng Anh và 1 thẻ tiếng Việt tương ứng</h3>



        </div>



        <div className="text-right">



          <span className="text-xs text-slate-600 dark:text-slate-400">Tiến độ màn</span>



          <div className="text-lg font-black text-[#1E3A8A] dark:text-indigo-300">{matchedKeyIds.length} / {pairsPerRound} cặp</div>



        </div>



      </div>







      <div className="mx-auto grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">



        {cards.map((card) => {

          const isMatched = matchedKeyIds.includes(card.keyId);

          const isSelected = selectedCard?.id === card.id;

          const isWrong = wrongPair.includes(card.id);

          const isJustMatched = justMatchedIds.includes(card.keyId);



          if (isMatched) {

            return (

              <div

                key={card.id}

                aria-hidden="true"

                className="min-h-24 sm:min-h-32 p-3 sm:p-4 rounded-lg invisible pointer-events-none select-none"

              />

            );

          }



          return (

            <button

              key={card.id}

              onClick={() => handleCardClick(card)}

              style={{ transition: 'all 0.35s ease-out' }}

              className={`min-h-24 sm:min-h-32 p-3 sm:p-4 rounded-lg border-2 flex flex-col items-center justify-center text-center transform cursor-pointer relative overflow-hidden select-none ${isJustMatched ? "opacity-0 scale-85 pointer-events-none" : isWrong ? "border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200 animate-pulse" : isSelected ? "border-[#1E3A8A] bg-[#EEF2FF] dark:border-indigo-400 dark:bg-indigo-500/20 shadow-lg shadow-[#1E3A8A]/15 scale-105 ring-2 ring-[#1E3A8A]/40 dark:ring-indigo-400" : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-400 dark:hover:border-slate-700 hover:scale-[1.02] active:scale-95"}`}

            >

              <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">

                {card.text}

              </span>

            </button>

          );

        })}



      </div>



      <p role="status" aria-live="polite" className="min-h-5 text-center text-sm font-semibold text-slate-700 dark:text-slate-300">

        {matchFeedback}

      </p>







      {/* Helper Footer */}



      <div className="text-center text-xs text-slate-600 dark:text-slate-500">



        {pairsPerRound ? 'Ghép hết các cặp để sang lượt tiếp theo.' : 'Chủ đề này chưa có từ để ghép.'}



      </div>



    </div>



  );



};







/* -------------------------------------------------------------



 *  4. GRAMMAR GAME ENGINE (PART 5 PHÂN THEO 3 CẤP ĐỘ)



 * ------------------------------------------------------------- */



const GrammarGameEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints: _showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout } = useSafeTimers();

  const grammarList = useMemo(() => {

    const all = rawGameData.grammar || [];

    const pool = !optionId || optionId === 'all'

      ? all

      : all.filter((item: any) => item.level === optionId);

    const base = pool.length > 0 ? pool : all;

    if (!sessionId) return base;

    const played = gameStorageService.getPlayedWords('grammar', userId);

    return prioritizeUnplayedItems(base, played, (item: any) => item.question || '', sessionId);

  }, [optionId, sessionId, userId]);







  const currentQ = grammarList[currentIndex % grammarList.length] || {



    question: 'Please review the attached contract ------- signing it.',



    options: ['before', 'whereas', 'instead', 'afterward'],



    answer: 'A',



    explanation: 'Chọn liên từ chỉ thời gian trước khi làm gì đó: before + V-ing.'



  };



  useEffect(() => {

    if (sessionId && currentQ?.question) {

      gameStorageService.recordPlayedWord('grammar', currentQ.question, userId);

    }

  }, [currentQ?.question, sessionId, userId]);







  const [selectedOpt, setSelectedOpt] = useState<string | null>(null);



  const [showExplanation, setShowExplanation] = useState<boolean>(false);







  useEffect(() => {



    setSelectedOpt(null);



    setShowExplanation(false);



  }, [currentIndex]);







  const handleSelect = (choice: string) => {



    if (selectedOpt) return; // already answered

    if (onAnswerStart?.() === false) return;



    setSelectedOpt(choice);



    setShowExplanation(true);







    const isRight = choice === currentQ.answer;



    setSafeTimeout(() => {



      if (isRight) {



        onCorrect(15);



      } else {



        onWrong();



      }



    }, 1200);



  };







  const optionLetters = ['A', 'B', 'C', 'D'];







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">



      {/* Question Header */}



      <div className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-5">



        <div className="flex items-center justify-between">



          <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">



            Part 5: Hoàn thành câu ngữ pháp



          </span>



          <span className="text-xs text-slate-600 dark:text-slate-400">



            {optionId === 'level1' && '🌱 Cấp độ Cơ bản (< 450)'}



            {optionId === 'level2' && '🌿 Cấp độ Trung cấp (450–650)'}



            {optionId === 'level3' && '🌲 Cấp độ Nâng cao (650+)'}



            {(!optionId || optionId === 'all') && '🌟 Tổng hợp cấp độ'}



          </span>



        </div>



        <h3 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white leading-relaxed">



          {currentQ.question}



        </h3>



      </div>







      {/* 4 Choices */}



      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">



        {currentQ.options.map((optText: string, idx: number) => {



          const letter = optionLetters[idx];



          const isSelected = selectedOpt === letter;



          const isRight = letter === currentQ.answer;







          let btnClass = 'bg-slate-50 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-500 text-slate-800 dark:text-slate-200';



          if (selectedOpt) {



            if (isRight) {



              btnClass = 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500';



            } else if (isSelected) {



              btnClass = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-300 ring-2 ring-rose-500';



            } else {



              btnClass = 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-500 opacity-50';



            }



          }







          return (



            <button



              key={letter}



              onClick={() => handleSelect(letter)}



              disabled={Boolean(selectedOpt)}



              className={`p-4 sm:p-5 min-h-[56px] rounded-xl border-2 text-left flex items-center gap-3.5 transition-all transform active:scale-[0.98] cursor-pointer ${btnClass}`}



            >



              <span className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-sm bg-slate-100 dark:bg-slate-800">



                {letter}



              </span>



              <span className="text-base sm:text-lg font-medium">{optText}</span>



            </button>



          );



        })}



      </div>







      {/* Explanation Box */}



      {showExplanation && (



        <div className="p-4 rounded-lg bg-slate-100 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-1 animate-in fade-in">



          <div className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">



            <Sparkles className="w-4 h-4" /> Giải thích chi tiết:



          </div>



          <p className="leading-relaxed whitespace-pre-line">{currentQ.explanation}</p>



        </div>



      )}



    </div>



  );



};







/* -------------------------------------------------------------



 *  5. DICTATION GAME ENGINE (CÂU NGẮN L&R + ĐIỀU CHỈNH TỐC ĐỘ)



 * ------------------------------------------------------------- */



const DictationGameEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout } = useSafeTimers();

  const listeningPool = useMemo(() => {

    const base = rawGameData.listening || [];

    if (!sessionId) return base;

    const played = gameStorageService.getPlayedWords('listening', userId);

    return prioritizeUnplayedItems(base, played, (item) => item.sentence || '', sessionId);

  }, [sessionId, userId]);



  const currentItem = listeningPool[currentIndex % listeningPool.length] || {

    sentence: 'Please take a seat over there.',

    audio_url: '',

    translation_vi: 'Vui lòng ngồi ở đằng kia.'

  };



  useEffect(() => {

    if (sessionId && currentItem?.sentence) {

      gameStorageService.recordPlayedWord('listening', currentItem.sentence, userId);

    }

  }, [currentItem?.sentence, sessionId, userId]);



  const [inputVal, setInputVal] = useState<string>('');



  const { settings: audioSettings, setPlaybackSpeed: setGlobalPlaybackSpeed } = useSettings();

  const initialSpeed = useMemo(() => {

    if (optionId === 'slow') return 0.8;

    if (optionId === 'fast') return 1.2;

    if (optionId === 'normal') return 1.0;

    return normalizePlaybackSpeed(audioSettings?.playbackSpeed || 1, MIN_PLAYBACK_SPEED);

  }, [optionId, audioSettings?.playbackSpeed]);



  const [playbackRate, setPlaybackRate] = useState<number>(initialSpeed);

  useEffect(() => {

    setPlaybackRate(initialSpeed);

  }, [initialSpeed]);



  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [audioError, setAudioError] = useState<boolean>(false);
  const [audioTime, setAudioTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');



  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasInteracted = useRef<boolean>(false);



  useEffect(() => {

    if (audioRef.current) audioRef.current.playbackRate = playbackRate;

  }, [playbackRate]);



  // Web Speech API fallback for reliable pronunciation

  const fallbackSpeak = useCallback((text: string, rate: number) => {

    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {

      setIsPlaying(false);

      return;

    }

    try {

      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);

      utterance.lang = 'en-US';

      utterance.rate = Math.max(0.5, Math.min(2.0, rate));



      const voices = window.speechSynthesis.getVoices?.() || [];

      const voice = voices.find((v) => v.lang === 'en-US' || v.lang === 'en_US') ||

                    voices.find((v) => v.lang.startsWith('en'));

      if (voice) utterance.voice = voice;



      utterance.onstart = () => setIsPlaying(true);

      utterance.onend = () => setIsPlaying(false);

      utterance.onerror = () => setIsPlaying(false);



      notifyStudyAudioPlay('arena-game-tts');
      window.speechSynthesis.speak(utterance);

    } catch {

      setIsPlaying(false);

    }

  }, []);



  const audioSourceUrl = useMemo(() => {

    if (currentItem.audio_url && !currentItem.audio_url.includes('supabase.co')) {

      return backendAssetUrl(currentItem.audio_url);

    }

    if (currentItem.sentence) {

      return backendAssetUrl(`/api/dictation/tts?text=${encodeURIComponent(currentItem.sentence.trim().slice(0, 950))}`);

    }

    return '';

  }, [currentItem.audio_url, currentItem.sentence]);



  const handlePlayAudio = useCallback((rate = playbackRate) => {

    hasInteracted.current = true;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {

      window.speechSynthesis.cancel();

    }



    const isTestEnv = typeof window !== 'undefined' && Boolean((window as any).__VITEST__ || (import.meta as any).env?.MODE === 'test');



    if (!isTestEnv && !audioError && audioRef.current && audioSourceUrl) {

      audioRef.current.playbackRate = rate;

      audioRef.current.currentTime = 0;

      setIsPlaying(true);

      audioRef.current.play().catch(() => {

        fallbackSpeak(currentItem.sentence, rate);

      });

    } else {

      fallbackSpeak(currentItem.sentence, rate);

    }

  }, [audioSourceUrl, currentItem.sentence, audioError, playbackRate, fallbackSpeak]);



  // Stop previous audio and load next

  useEffect(() => {

    setInputVal('');

    setStatus('idle');

    setAudioError(false);



    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {

      window.speechSynthesis.cancel();

    }

    setIsPlaying(false);



    if (audioRef.current && audioSourceUrl) {

      audioRef.current.playbackRate = playbackRate;

      audioRef.current.currentTime = 0;

      audioRef.current.play().then(() => {

        setIsPlaying(true);

      }).catch(() => {

        // Autoplay may be blocked by browser before user interaction

      });

    } else if (hasInteracted.current) {

      fallbackSpeak(currentItem.sentence, playbackRate);

    }

  }, [currentIndex, audioSourceUrl, currentItem.sentence, playbackRate, fallbackSpeak]);



  // Clean up audio & speech on unmount

  useEffect(() => {

    const audioEl = audioRef.current;

    return () => {

      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {

        window.speechSynthesis.cancel();

      }

      if (audioEl) {

        audioEl.pause();

      }

    };

  }, []);



  // Keyboard shortcut: F2 or Ctrl+Space to replay audio

  useEffect(() => {

    const handleKeyDown = (e: KeyboardEvent) => {

      if ((e.ctrlKey && e.code === 'Space') || e.key === 'F2') {

        e.preventDefault();

        handlePlayAudio(playbackRate);

      }

    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);

  }, [handlePlayAudio, playbackRate]);



  const cleanText = (str: string) => str.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/\s+/g, ' ');



  const handleCheck = (e?: React.FormEvent) => {

    if (e) e.preventDefault();

    if (status !== 'idle') return;

    if (onAnswerStart?.() === false) return;



    const userClean = cleanText(inputVal);

    const targetClean = cleanText(currentItem.sentence);



    if (userClean === targetClean) {

      setStatus('correct');

      setSafeTimeout(() => {

        onCorrect(20);

      }, 1000);

    } else {

      setStatus('wrong');

      setSafeTimeout(() => {

        onWrong();

      }, 1400);

    }

  };



  return (

    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">

      {/* Hidden audio element */}

      {audioSourceUrl && (

        <audio

          ref={audioRef}

          src={audioSourceUrl}

          loop={isLooping}
          muted={isMuted}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setAudioDuration(d);
          }}
          onTimeUpdate={(e) => {
            const curr = e.currentTarget.currentTime;
            const d = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : audioDuration;
            setAudioTime(curr);
            if (d > 0 && d !== audioDuration) setAudioDuration(d);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            if (!isLooping) setIsPlaying(false);
          }}
          onError={() => {
            setAudioError(true);
            setIsPlaying(false);
          }}

        />

      )}



      {/* Header */}

      <div className="text-center space-y-2">

        <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">

          Nghe chép câu ngắn Part 1 & Part 2

        </span>

        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">

          Nghe audio và gõ chính xác câu thoại bạn nghe được

        </h3>

        {showHints && (

          <p className="text-xs text-slate-600 dark:text-slate-400">

            Dịch nghĩa: <span className="text-slate-700 dark:text-slate-300 font-medium">{currentItem.translation_vi}</span>

          </p>

        )}

      </div>



      {/* Audio Play Center & CustomAudioPlayer Controls */}
      <div className="w-full max-w-2xl mx-auto">
        <CustomAudioPlayer
          compact={false}
          title="Nghe câu thoại (Phím tắt: F2 hoặc Ctrl+Space)"
          enableKeyboardShortcuts={false}
          isPlaying={isPlaying}
          currentTime={audioTime}
          duration={audioDuration}
          playbackSpeed={playbackRate}
          isLooping={isLooping}
          isMuted={isMuted}
          playAriaLabel={isPlaying ? 'Đang phát âm thanh' : 'Nghe câu thoại'}
          playTitle={isPlaying ? 'Tạm dừng / Đang phát' : 'Nghe câu thoại (F2 hoặc Ctrl+Space)'}
          onTogglePlay={() => {
            if (isPlaying && audioRef.current && !audioRef.current.paused) {
              audioRef.current.pause();
              setIsPlaying(false);
            } else {
              handlePlayAudio(playbackRate);
            }
          }}
          onSeek={(ratio, isRatio) => {
            const el = audioRef.current;
            if (!el) return;
            const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : audioDuration || 10;
            const next = isRatio ? ratio * dur : ratio;
            el.currentTime = Math.max(0, Math.min(dur, next));
            setAudioTime(el.currentTime);
          }}
          onRewind={(sec) => {
            const el = audioRef.current;
            if (!el) return;
            el.currentTime = Math.max(0, el.currentTime - sec);
            setAudioTime(el.currentTime);
          }}
          onForward={(sec) => {
            const el = audioRef.current;
            if (!el) return;
            const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : audioDuration || 10;
            el.currentTime = Math.min(dur, el.currentTime + sec);
            setAudioTime(el.currentTime);
          }}
          onSpeedChange={(newSpeed) => {
            setPlaybackRate(newSpeed);
            setGlobalPlaybackSpeed(newSpeed);
            if (audioRef.current) {
              audioRef.current.playbackRate = newSpeed;
            }
          }}
          onToggleLoop={() => setIsLooping((prev) => !prev)}
          onToggleMute={() => setIsMuted((prev) => !prev)}
        />
      </div>







      {/* Input & Form */}



      {showHints && <WordHint answer={currentItem.sentence} />}



      <form onSubmit={handleCheck} className="space-y-4">



        <div className="relative">



          <input



            type="text"



            value={inputVal}



            onChange={(e) => setInputVal(e.target.value)}



            placeholder="Gõ lại nguyên câu tiếng Anh bạn nghe được..."



            className={`w-full px-5 py-4 rounded-lg bg-slate-50 dark:bg-slate-950 border-2 font-bold text-base sm:text-lg text-slate-900 dark:text-white outline-none transition-all placeholder:text-slate-500 dark:placeholder:text-slate-600 ${status === "correct" ? "border-emerald-500 bg-emerald-500/10" : status === "wrong" ? "border-rose-500 bg-rose-500/10" : "border-slate-200 dark:border-slate-800 focus:border-cyan-500"}`}



          />



        </div>







        {status === 'correct' && (



          <div className="flex items-center justify-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm animate-bounce">



            <CheckCircle2 className="w-4 h-4" /> Xuất sắc! Chép hoàn toàn chính xác!



          </div>



        )}







        {status === 'wrong' && (



          <div className="text-center space-y-1 text-xs text-rose-700 dark:text-rose-400 font-semibold">



            <p>Chưa hoàn toàn chuẩn xác. Câu đúng là:</p>



            <p className="text-slate-900 dark:text-white font-bold text-sm sm:text-base bg-slate-100 dark:bg-slate-800 p-2 rounded-xl">



              {currentItem.sentence}



            </p>



          </div>



        )}







        <div className="flex justify-center">



          <button



            type="submit"



            className="px-8 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm shadow-xl shadow-amber-500/20 flex items-center gap-2 transition-transform hover:scale-105 active:scale-95 cursor-pointer"



          >



            <Check className="w-4 h-4" /> Kiểm tra câu



          </button>



        </div>



      </form>



    </div>



  );



};







/* -------------------------------------------------------------



 *  6. VOCAB QUIZ ENGINE (TRẮC NGHIỆM 4 ĐÁP ÁN)



 * ------------------------------------------------------------- */



const VocabQuizEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints: _showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout } = useSafeTimers();

  const vocabList = useMemo(() => {

    const source = sessionId ? GAME_VOCAB_FULL_POOL : (rawGameData.vocab || []);

    const pool = getVocabularyGamePool(source, optionId);

    if (!sessionId) return pool;

    const played = gameStorageService.getPlayedWords('vocab', userId);

    return prioritizeUnplayedItems(pool, played, (item) => item.word || item.id || '', sessionId);

  }, [optionId, sessionId, userId]);



  const currentWord = useMemo(

    () => vocabList[currentIndex % vocabList.length] || { word: 'inspire', meaning: 'truyền cảm hứng', ipa: '/ɪnˈspaɪər/' },

    [vocabList, currentIndex]

  );



  useEffect(() => {

    if (sessionId && currentWord?.word) {

      gameStorageService.recordPlayedWord('vocab', currentWord.word, userId);

    }

  }, [currentWord?.word, sessionId, userId]);







  // Generate 4 choices



  const [choices, setChoices] = useState<string[]>([]);



  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);







  useEffect(() => {



    setSelectedChoice(null);



    const rightMeaning = currentWord.meaning || '';



    const otherMeanings: string[] = vocabList



      .filter((w) => w.id !== currentWord.id)



      .map((w) => w.meaning || '')

      .filter(Boolean);



    const shuffledOthers = [...otherMeanings].sort(() => Math.random() - 0.5).slice(0, 3);



    const pool = [rightMeaning, ...shuffledOthers].sort(() => Math.random() - 0.5);



    setChoices(pool);



  }, [currentIndex, currentWord, vocabList]);







  const handlePick = (choice: string) => {



    if (selectedChoice) return;

    if (onAnswerStart?.() === false) return;



    setSelectedChoice(choice);







    const isRight = choice === currentWord.meaning;



    setSafeTimeout(() => {



      if (isRight) {



        onCorrect(10);



      } else {



        onWrong();



      }



    }, 900);



  };







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">



      {/* Word Box */}



      <div className="text-center space-y-2 border-b border-slate-200 dark:border-slate-800 pb-6">



        <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-[#EEF2FF] text-[#1E3A8A] dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">



          Trắc nghiệm nghĩa từ vựng



        </span>



        <h3 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">



          {currentWord.word}



        </h3>



        {currentWord.ipa && <p className="text-sm text-cyan-700 dark:text-cyan-300/80 font-mono">{currentWord.ipa}</p>}



      </div>







      {/* 4 Choices */}



      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">



        {choices.map((choice, idx) => {



          const isSelected = selectedChoice === choice;



          const isRight = choice === currentWord.meaning;







          let btnClass = 'bg-slate-50 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-500 text-slate-800 dark:text-slate-200';



          if (selectedChoice) {



            if (isRight) {



              btnClass = 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500';



            } else if (isSelected) {



              btnClass = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-300 ring-2 ring-rose-500';



            } else {



              btnClass = 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-500 opacity-50';



            }



          }







          return (



            <button



              key={choice + idx}



              onClick={() => handlePick(choice)}



              disabled={Boolean(selectedChoice)}



              className={`p-4 sm:p-5 rounded-xl border-2 text-left flex items-center gap-3 transition-all transform cursor-pointer ${btnClass}`}



            >



              <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-300 flex-shrink-0">



                {idx + 1}



              </span>



              <span className="text-base sm:text-lg font-semibold">{choice}</span>



            </button>



          );



        })}



      </div>



    </div>



  );



};







/* -------------------------------------------------------------



 *  7. WORD BLAST ENGINE (BẮN TỪ THEO THỜI GIAN)



 * ------------------------------------------------------------- */



const WordBlastEngine: React.FC<GameEngineProps> = (props) => {

  return <BlastGame key={`${props.optionId}-${props.currentIndex}-${props.sessionId || ''}`} {...props} />;

};



/* -------------------------------------------------------------

 *  8. COLLOCATION ENGINE (ĐIỀN TỪ GHÉP CỤM)

 * ------------------------------------------------------------- */

const CollocationEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints,

  sessionId,

  userId,

  onAnswerStart,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout } = useSafeTimers();

  const vocabList = useMemo(

    () => {

      const source = sessionId ? GAME_VOCAB_FULL_POOL : (rawGameData.vocab || []);

      const pool = getVocabularyGamePool(source, optionId, true);

      if (!sessionId) return pool;

      const played = gameStorageService.getPlayedWords('vocab', userId);

      return prioritizeUnplayedItems(pool, played, (item) => item.word || item.id || '', sessionId);

    },

    [optionId, sessionId, userId],

  );



  const currentItem = vocabList[currentIndex % vocabList.length] || {



    word: 'decision',



    meaning: 'quyết định',



    collocations: ['make a decision', 'reach a decision']



  };



  useEffect(() => {

    if (sessionId && currentItem?.word) {

      gameStorageService.recordPlayedWord('vocab', currentItem.word, userId);

    }

  }, [currentItem?.word, sessionId, userId]);







  const currentWordStr = currentItem.word || 'decision';



  const currentPair = String(currentItem.collocations?.[0] || 'make a decision');



  const wordOffset = currentPair.toLowerCase().indexOf(currentWordStr.toLowerCase());



  const promptText = wordOffset >= 0 ? `${currentPair.slice(0, wordOffset)}_______${currentPair.slice(wordOffset + currentWordStr.length)}` : '_______';







  const [inputVal, setInputVal] = useState<string>('');



  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');







  useEffect(() => {



    setInputVal('');



    setStatus('idle');



  }, [currentIndex]);







  const handleSubmit = (e: React.FormEvent) => {



    e.preventDefault();



    if (status !== 'idle') return;

    if (onAnswerStart?.() === false) return;







    if (inputVal.trim().toLowerCase() === currentWordStr.toLowerCase()) {



      setStatus('correct');



      setSafeTimeout(() => onCorrect(15), 900);



    } else {



      setStatus('wrong');



      setSafeTimeout(() => onWrong(), 1300);



    }



  };







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-8 animate-in fade-in duration-300">



      <div className="text-center space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">



        <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-[#EEF2FF] text-[#1E3A8A] dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">



          TOEIC Collocation · Cụm từ hay gặp



        </span>



        <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2 font-mono">



          {promptText}



        </h3>



        <p className="text-sm text-slate-600 dark:text-slate-400">Nghĩa cụm: {currentItem.meaning}</p>



        {showHints && (



          <WordHint answer={currentWordStr} />



        )}



      </div>







      <form onSubmit={handleSubmit} className="max-w-md mx-auto space-y-4">



        <input



          type="text"



          value={inputVal}



          onChange={(e) => setInputVal(e.target.value)}



          placeholder={`Nhập từ còn thiếu (${currentWordStr.length} chữ cái)...`}



          className="w-full px-5 py-4 rounded-lg bg-slate-50 dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-700 focus:border-cyan-500 text-slate-900 dark:text-white font-bold text-center text-xl outline-none"



        />



        {status === 'correct' && (



          <div className="text-emerald-700 dark:text-emerald-400 text-center font-bold text-sm animate-bounce">



            Chính xác! Cụm từ: {currentPair}



          </div>



        )}



        {status === 'wrong' && (



          <div className="text-rose-700 dark:text-rose-400 text-center text-xs font-bold">



            Chưa đúng! Đáp án: {currentWordStr} ({currentPair})



          </div>



        )}



        <div className="flex justify-center">



          <button



            type="submit"



            className="px-8 py-3.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-extrabold text-sm shadow-lg shadow-[#1E3A8A]/20 cursor-pointer"



          >



            Kiểm tra



          </button>



        </div>



      </form>



    </div>



  );



};







/* -------------------------------------------------------------



 *  9. PHOTO MATCH ENGINE (PART 1 TRANH ẢNH)



 * ------------------------------------------------------------- */



export const PhotoMatchEngine: React.FC<GameEngineProps> = ({

  currentIndex,

  optionId,

  showHints: _showHints,

  sessionId,

  userId,

  onAnswerStart,
  onPhotoReady,
  onSkipPhoto,

  onCorrect,

  onWrong

}) => {

  const { setSafeTimeout } = useSafeTimers();

  const imagesPool = useMemo(() => {

    let base = photoBank;

    if (optionId && optionId !== 'all') {

      const filtered = photoBank.filter((item) => {

        const s = (item.sentence || '').toLowerCase();

        if (optionId === 'people_single') {

          return /\b(he's|she's|a man|a woman|a person|a worker|a chef|a doctor|a passenger)\b/i.test(s);

        }

        if (optionId === 'people_group') {

          return /\b(they're|people|diners|passengers|workers|men|women|group|team|colleagues)\b/i.test(s);

        }

        if (optionId === 'objects') {

          return !/\b(he's|she's|they're|a man|a woman|people|diners|passengers)\b/i.test(s);

        }

        return true;

      });

      if (filtered.length > 0) base = filtered;

    }

    if (!sessionId) return base;

    const played = gameStorageService.getPlayedWords('photo', userId);

    return prioritizeUnplayedItems(base, played, (item) => String(item.id || item.image_url || ''), sessionId);

  }, [optionId, sessionId, userId]);



  const currentItem = imagesPool[currentIndex % imagesPool.length];



  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [imageRetryKey, setImageRetryKey] = useState(0);
  const photoKey = `${currentIndex}:${currentItem.image_url}:${imageRetryKey}`;
  const [loadedPhoto, setLoadedPhoto] = useState<string | null>(null);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const imageError = failedPhoto === photoKey;
  const imageLoaded = loadedPhoto === photoKey && !imageError;



  useEffect(() => {

    if (sessionId && currentItem) {

      const key = String(currentItem.id || currentItem.image_url || '');

      if (key) gameStorageService.recordPlayedWord('photo', key, userId);

    }

  }, [currentItem, sessionId, userId]);







  useEffect(() => {
    setSelectedOpt(null);
    const nextItem = imagesPool[(currentIndex + 1) % imagesPool.length];
    if (nextItem?.image_url) {
      preloadQuestionImage(nextItem.image_url);
    }
  }, [currentIndex, imagesPool]);







  const handleSelect = (idx: number) => {



    if (selectedOpt !== null || !imageLoaded) return;

    if (onAnswerStart?.() === false) return;



    setSelectedOpt(idx);







    const isRight = 'ABCD'[idx] === currentItem.correct_answer;



    setSafeTimeout(() => {



      if (isRight) onCorrect(15);



      else onWrong();



    }, 1100);



  };







  const letters = ['A', 'B', 'C', 'D'];







  return (



    <div className="w-full max-w-none mx-auto bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 rounded-xl px-4 pt-6 pb-4 sm:p-8 shadow-sm dark:shadow-2xl space-y-6 animate-in fade-in duration-300">
      <div className="text-center pt-1 sm:pt-0 space-y-1.5">
        <span className="inline-block text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/60 text-[#1E3A8A] dark:text-indigo-300 border border-[#1E3A8A]/20 dark:border-indigo-700/50">
          Part 1: Miêu tả tranh ảnh
        </span>
        <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
          Chọn câu miêu tả chính xác nhất hành động trong ảnh
        </h3>
      </div>

      {/* Image and answers are kept together from the same source question. */}
      <div className="relative w-full max-w-md mx-auto h-56 sm:h-64 rounded-xl overflow-hidden border border-[#E7E5E4] dark:border-slate-700 bg-slate-100 dark:bg-slate-950 flex items-center justify-center shadow-md">
        {!imageLoaded && !imageError && (
          <div
            data-testid="photo-match-skeleton"
            className="absolute inset-0 bg-slate-200 dark:bg-slate-800 animate-pulse flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-500 text-xs font-medium"
          >
            <div className="w-16 h-12 rounded-lg bg-slate-300/70 dark:bg-slate-700/70" />
            <div className="h-3 w-36 rounded bg-slate-300/70 dark:bg-slate-700/70" />
          </div>
        )}
        {imageError ? (
          <div role="alert" className="p-5 text-center space-y-3 text-slate-600 dark:text-slate-300">
            <p className="text-sm font-medium">Không tải được ảnh gốc của câu hỏi.</p>
            <button
              type="button"
              onClick={() => setImageRetryKey((k) => k + 1)}
              className="rounded-lg bg-[#1E3A8A] hover:bg-[#172554] px-4 py-2 text-xs text-white font-bold cursor-pointer transition-colors"
            >
              Thử tải lại ảnh
            </button>
            {onSkipPhoto && (
              <button type="button" onClick={onSkipPhoto} className="ml-2 rounded-lg border border-current px-4 py-2 text-xs font-bold">
                Bỏ qua câu này
              </button>
            )}
          </div>
        ) : (
          <img
            key={photoKey}
            src={(() => {
              const raw = String(currentItem.image_url || '').trim().split('\\').join('/');
              if (raw.startsWith('http://') || raw.startsWith('https://')) {
                return backendAssetUrl(`/api/media/proxy?url=${encodeURIComponent(raw)}`);
              }
              return backendAssetUrl(raw.startsWith('/') ? raw : `/${raw}`);
            })()}
            alt="Part 1 Toeic Photo"
            className={`w-full h-full object-contain transition-opacity duration-200 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
            onLoad={() => {
              setLoadedPhoto(photoKey);
              onPhotoReady?.();
            }}
            onError={() => setFailedPhoto(photoKey)}
          />
        )}
      </div>







      {/* 4 Choices */}



      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">



        {currentItem.options.map((optText: string, idx: number) => {



          const isSelected = selectedOpt === idx;



          const isRight = 'ABCD'[idx] === currentItem.correct_answer;







          let btnClass = 'bg-slate-50 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-500 text-slate-800 dark:text-slate-200';



          if (selectedOpt !== null) {



            if (isRight) btnClass = 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500';



            else if (isSelected) btnClass = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-300 ring-2 ring-rose-500';



            else btnClass = 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-500 opacity-50';



          }







          return (



            <button



              key={idx}



              onClick={() => handleSelect(idx)}



              disabled={selectedOpt !== null || !imageLoaded}



              className={`p-4 rounded-xl border-2 text-left flex items-center gap-3 transition-all cursor-pointer ${btnClass}`}



            >



              <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-300 flex-shrink-0">



                {letters[idx]}



              </span>



              <span className="text-sm sm:text-base font-medium">{optText}</span>



            </button>



          );



        })}



      </div>



    </div>



  );



};



