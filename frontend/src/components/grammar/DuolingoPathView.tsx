import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../../hooks/useSafeTimers';

import {

  Trophy,

  Star,

  CheckCircle2,

  Lock,

  Sparkles,

  BookOpen,

  ArrowDown,

  FastForward,

  X,

  Calendar,

  Share2,

  Check

} from 'lucide-react';

import { GrammarTopic } from '../../types';

import {

  GrammarLessonNode,

  GrammarUserProgress,

  grammarProgressService

} from '../../services/grammarProgressService';

import { copyTextToClipboard } from '../../utils/deeplink';



export interface DuolingoPathViewProps {

  topics: GrammarTopic[];

  allNodes: GrammarLessonNode[];

  progress: GrammarUserProgress;

  isVip: boolean;

  selectedTopicId?: string | null;

  onSelectTopic: (id: string) => void;

  onOpenNode: (node: GrammarLessonNode, topic: GrammarTopic) => void;

  onSkipTopic?: (topicId: string, topicNodes: GrammarLessonNode[]) => void;

  userId?: string | number;

  isDailyReviewCompletedToday?: boolean;

  onOpenReviewModal?: () => void;

  onOpenFastPassModal?: () => void;

  onSkipNode?: (node: GrammarLessonNode, topic: GrammarTopic) => void;

}



export const DuolingoPathView: React.FC<DuolingoPathViewProps> = ({

  topics,

  allNodes,

  progress,

  isVip,

  selectedTopicId: _selectedTopicId,

  onSelectTopic,

  onOpenNode,

  onSkipTopic,

  userId: _userId,

  isDailyReviewCompletedToday,

  onOpenReviewModal,

  onOpenFastPassModal: _onOpenFastPassModal,

  onSkipNode

}) => {

  const [activeTooltipNodeId, setActiveTooltipNodeId] = useState<string | null>(null);

  const [jumpModalTopic, setJumpModalTopic] = useState<any | null>(null);

  const [copiedNodeId, setCopiedNodeId] = useState<string | null>(null);
  const { setSafeTimeout } = useSafeTimers();

  const activeNodeRef = useRef<HTMLDivElement | null>(null);

  const currentNodeId = allNodes.find(node => progress.nodes[node.id]?.status !== 'completed')?.id;



  const handleCopyNodeLink = (node: GrammarLessonNode, topic: GrammarTopic) => {

    if (typeof window === 'undefined') return;

    const url = new URL(window.location.origin + '/practice/grammar');

    url.searchParams.set('topic', topic.id);

    url.searchParams.set('node', node.id);

    url.searchParams.set('lesson', String(node.nodeIndex + 1));

    copyTextToClipboard(url.toString());

    setCopiedNodeId(node.id);

    setSafeTimeout(() => setCopiedNodeId(null), 2500);

  };



  // Auto-scroll to active lesson node
  const scrollToActiveNode = () => {

    if (activeNodeRef.current) {

      activeNodeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });

    } else {

      window.scrollTo({ top: 300, behavior: 'smooth' });

    }

  };



  useEffect(() => {

    const timer = setTimeout(() => {

      scrollToActiveNode();

    }, 400);

    return () => clearTimeout(timer);

  }, [currentNodeId]);



  // Close active tooltip when clicking outside or pressing Escape

  useEffect(() => {

    if (!activeTooltipNodeId) return;



    const handleKeyDown = (e: KeyboardEvent) => {

      if (e.key === 'Escape') {

        setActiveTooltipNodeId(null);

      }

    };



    const handleClickOutside = (e: MouseEvent | TouchEvent) => {

      const target = e.target as HTMLElement | null;

      if (!target) return;

      if (!target.closest('[data-testid="grammar-lesson-preview"]') && !target.closest('[data-grammar-node]')) {

        setActiveTooltipNodeId(null);

      }

    };



    document.addEventListener('keydown', handleKeyDown);

    document.addEventListener('mousedown', handleClickOutside);

    document.addEventListener('touchstart', handleClickOutside);



    return () => {

      document.removeEventListener('keydown', handleKeyDown);

      document.removeEventListener('mousedown', handleClickOutside);

      document.removeEventListener('touchstart', handleClickOutside);

    };

  }, [activeTooltipNodeId]);



  const themeClasses: Record<string, { headerBg: string; border: string; accent: string }> = {

    green: {

      headerBg: 'bg-gradient-to-r from-[#0F766E] to-[#115E59] border-[#134E4A] text-white shadow-sm',
      border: 'border-[#0F766E]',
      accent: 'bg-[#0F766E]'

    },

    blue: {

      headerBg: 'bg-gradient-to-r from-[#1E3A8A] to-[#312E81] border-[#172554] text-white shadow-sm',
      border: 'border-[#1E3A8A]',
      accent: 'bg-[#1E3A8A]'

    },

    purple: {

      headerBg: 'bg-gradient-to-r from-[#334155] to-[#1E3A5F] border-[#1E293B] text-white shadow-sm',
      border: 'border-[#334155]',
      accent: 'bg-[#334155]'

    },

    pink: {

      headerBg: 'bg-gradient-to-r from-[#2F5D50] to-[#3F6212] border-[#1F3F36] text-white shadow-sm',
      border: 'border-[#2F5D50]',
      accent: 'bg-[#2F5D50]'

    }

  };



  // Helper to determine node icon

  const themeKeys = ['green', 'blue', 'purple', 'pink'];



  const getNodeIcon = (node: GrammarLessonNode, isCompleted: boolean, isLocked: boolean) => {

    if (isCompleted) return <CheckCircle2 className="w-8 h-8 text-white drop-shadow-xs" />;

    if (isLocked) return <Lock className="w-6 h-6 text-slate-400" />;

    if (node.type === 'theory') return <BookOpen className="w-7 h-7 text-white" />;

    

    if (node.type === 'checkpoint') return <Trophy className="w-7 h-7 text-white" />;

    return <Star className="w-7 h-7 text-white fill-white" />;

  };



  return (

    <div data-testid="duolingo-path" className="w-full max-w-xl md:max-w-3xl lg:max-w-4xl mx-auto py-4 px-3 sm:px-4 select-none relative pb-32">

      <div className="flex items-center justify-between gap-2 mb-4 pb-2 border-b border-stone-200/70 dark:border-slate-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
          Lộ trình ngữ pháp
        </span>
        <button
          type="button"
          data-testid="grammar-scroll-to-current"
          onClick={scrollToActiveNode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-[#F5F4F0] dark:hover:bg-slate-800 text-xs font-bold text-[#1E3A8A] dark:text-indigo-300 shadow-2xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          <span>Đi tới bài đang học</span>
        </button>
      </div>

      {/* Daily Review SRS Banner */}

      {onOpenReviewModal && (

        <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border-2 border-amber-300 rounded-xl p-4 sm:p-5 flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-4 shadow-xs mb-10">

          <div className="flex min-w-0 items-center gap-3 sm:gap-4">

            <div className="w-12 h-12 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-md shrink-0">

              <Calendar className="w-6 h-6" />

            </div>

            <div>

              <h4 className="font-black text-slate-800 text-sm">Ôn tập ngắt quãng (SRS) hàng ngày</h4>

              <p className="text-xs text-slate-600 mt-0.5">

                {isDailyReviewCompletedToday

                  ? 'Hôm nay bạn đã hoàn thành ôn tập. Xuất sắc!'

                  : 'Củng cố trí nhớ với 5-10 câu hỏi ôn tập ngữ pháp hôm nay.'}

              </p>

            </div>

          </div>

          <button

            type="button"

            onClick={onOpenReviewModal}

            className={`min-h-11 w-full justify-center px-4 py-2.5 rounded-lg font-black text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer sm:w-auto sm:shrink-0 ${

              isDailyReviewCompletedToday

                ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'

                : 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/25'

            }`}

          >

            <Sparkles className="w-4 h-4" />

            {isDailyReviewCompletedToday ? 'Ôn lại' : 'Bắt đầu ôn'}

          </button>

        </div>

      )}

      {topics.map((topic, uIdx) => {

        const theme = themeClasses[themeKeys[uIdx % themeKeys.length]] || themeClasses.green;

        const nodes = grammarProgressService.getLessonNodes(topic);

        const completedNodes = nodes.filter((n: GrammarLessonNode) => progress.nodes?.[n.id]?.status === 'completed').length;

        const isTopicComplete = completedNodes >= nodes.length;



        return (

          <div key={topic.id} className="mb-14 relative">

            {/* Duolingo Section Header (Photos 1, 2, 3, 5) */}

            <div

              className={`rounded-xl p-4 sm:p-5 border-b-4 shadow-md flex items-center justify-between mb-8 ${theme.headerBg}`}

            >

              <div>

                <div className="text-[11px] sm:text-xs font-black tracking-wider uppercase opacity-90">

                  PHẦN {uIdx + 1}, CỬA {uIdx * 3 + 1}

                </div>

                <h3 className="text-base sm:text-lg font-black tracking-tight mt-0.5 leading-snug">

                  {topic.title_vi || topic.title_en}

                </h3>

                <div className="text-xs font-medium opacity-90 mt-0.5">

                  {topic.description_vi || topic.title_en}

                </div>

              </div>



              <button

                type="button"

                disabled={!nodes[0] || !grammarProgressService.isNodeAccessible(nodes[0].id, allNodes, progress, isVip)}

                onClick={() => {

                  onSelectTopic(String(topic.id));

                  if (nodes[0]) onOpenNode(nodes[0], topic);

                }}

                className="w-10 h-10 rounded-lg bg-white/20 hover:bg-white/30 backdrop-blur-xs flex items-center justify-center cursor-pointer transition-colors shrink-0"

                title="Xem lý thuyết trọng tâm"

              >

                <BookOpen className="w-5 h-5 text-white" />

              </button>

            </div>



            {/* Winding Path Nodes */}

            <div className="flex flex-col items-center space-y-6 relative py-2">

              {nodes.map((node, nIdx) => {

                const nodeProg = progress.nodes[node.id];

                const isCompleted = nodeProg?.status === 'completed';

                const isAccessible = grammarProgressService.isNodeAccessible(node.id, allNodes, progress, isVip);

                const isLocked = !isAccessible;

                const isCurrent = node.id === currentNodeId;



                // S-Curve Offsets (Center -> Right -> Far Right -> Center -> Left -> Far Left)

                const curveOffsets = [

                  'translate-x-0',

                  'translate-x-12 sm:translate-x-16',

                  'translate-x-20 sm:translate-x-24',

                  'translate-x-10 sm:translate-x-12',

                  'translate-x-0',

                  '-translate-x-10 sm:-translate-x-12',

                  '-translate-x-20 sm:-translate-x-24',

                  '-translate-x-12 sm:-translate-x-16'

                ];

                const offsetClass = curveOffsets[(uIdx * 5 + nIdx) % curveOffsets.length];



                return (

                  <div

                    key={node.id}

                    ref={isCurrent ? activeNodeRef : undefined}

                    className="flex w-full flex-col items-center"

                    onKeyDown={(event) => {

                      if (event.key === 'Escape' && activeTooltipNodeId === node.id) {

                        setActiveTooltipNodeId(null);

                        event.currentTarget.querySelector('button')?.focus();

                      }

                    }}

                  >

                    {/* 3D Duolingo Node Button */}

                    <button

                      type="button"

                      data-grammar-node={node.id}

                      aria-current={isCurrent ? 'step' : undefined}

                      aria-label={node.title}

                      aria-expanded={activeTooltipNodeId === node.id}

                      onClick={(e) => {

                        e.stopPropagation();

                        setActiveTooltipNodeId((prev) => (prev === node.id ? null : node.id));

                      }}

                      className={`relative ${offsetClass} w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center font-black transition-all shadow-xl cursor-pointer ${

                        isCompleted

                          ? 'bg-[#FFC800] border-b-6 border-[#E5A500] hover:scale-105 active:translate-y-1'

                          : isCurrent

                          ? 'bg-emerald-600 border-b-6 border-emerald-800 hover:scale-105 active:translate-y-1 ring-8 ring-emerald-500/25 animate-bounce-subtle'

                          : !isLocked

                          ? 'bg-[#1E3A8A] border-b-6 border-[#172554] hover:scale-105'

                          : 'bg-[#E5E5E5] border-b-6 border-[#CECECE] cursor-pointer'

                      }`}

                    >

                      {getNodeIcon(node, isCompleted, isLocked)}



                      {/* Stars count under node */}

                      {isCompleted && (

                        <div className="absolute -bottom-2 flex items-center gap-0.5">

                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />

                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />

                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />

                        </div>

                      )}

                    </button>



                    <div className={`relative ${offsetClass} mt-3 w-44 max-w-[48vw] text-center`}>

                      <div className="text-xs font-bold leading-snug text-slate-800 dark:text-slate-100 break-words">

                        {node.title}

                      </div>

                      <div className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400 break-words">

                        {node.subtitle}

                      </div>

                    </div>



                    {/* Popover Tooltip Dialog on Node Click (Photos 2 & 9) */}

                    {activeTooltipNodeId === node.id && (
                      <>
                      <div
                        className="fixed inset-0 z-[65] bg-slate-950/40 backdrop-blur-xs sm:hidden"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveTooltipNodeId(null);
                        }}
                        aria-hidden="true"
                      />
                      <div
                        data-testid="grammar-lesson-preview"
                        onClick={(e) => e.stopPropagation()}
                        className={`fixed inset-x-0 bottom-0 z-[70] rounded-t-xl p-5 pb-8 sm:inset-auto sm:relative sm:z-50 sm:mt-4 sm:w-72 sm:max-w-full sm:rounded-xl sm:border-2 sm:px-4 sm:pt-4 sm:pb-4 text-center shadow-2xl sm:shadow-lg animate-in slide-in-from-bottom sm:fade-in duration-150 border-t-2 ${isLocked ? 'bg-slate-800 text-white border-slate-700' : 'bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 border-[#0F766E] dark:border-teal-500'}`}
                      >
                        <div className="mx-auto mb-3 h-1 w-10 rounded-md bg-slate-300/80 dark:bg-slate-600 sm:hidden" aria-hidden="true" />

                        <button

                          type="button"

                          aria-label="Đóng xem trước bài học"

                          onClick={(event) => {

                            event.stopPropagation();

                            setActiveTooltipNodeId(null);

                            event.currentTarget.parentElement?.parentElement?.querySelector('button')?.focus();

                          }}

                          className={`absolute top-1 right-1 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-2 ${isLocked ? 'text-white/90 hover:bg-white/15 focus-visible:outline-white' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white focus-visible:outline-[#1E3A8A]'}`}

                        >

                          <X className="h-5 w-5 pointer-events-none" aria-hidden="true" />

                        </button>

                        {!isLocked ? (

                          <div className="space-y-2">

                            <div className="px-8 text-xs font-black tracking-wide uppercase text-[#0F766E] dark:text-teal-400">

                              {isCompleted ? 'Ôn tập lại' : 'Điểm học tập'}

                            </div>

                            <h4 className="px-8 text-sm font-black text-slate-900 dark:text-white">{node.title}</h4>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{node.subtitle} ({node.questionCount} câu)</div>

                            <div className="pt-1 flex items-center justify-center">

                              <button

                                type="button"

                                onClick={(e) => {

                                  e.stopPropagation();

                                  handleCopyNodeLink(node, topic);

                                }}

                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E3A8A] dark:text-indigo-300 hover:underline cursor-pointer"

                              >

                                {copiedNodeId === node.id ? (

                                  <>

                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />

                                    <span className="text-emerald-600 dark:text-emerald-400">Đã chép link!</span>

                                  </>

                                ) : (

                                  <>

                                    <Share2 className="w-3.5 h-3.5" />

                                    <span>Sao chép link bài</span>

                                  </>

                                )}

                              </button>

                            </div>

                            <button

                              type="button"

                              onClick={() => {

                                setActiveTooltipNodeId(null);

                                onSelectTopic(String(topic.id));

                                onOpenNode(node, topic);

                              }}

                              className="w-full py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-black text-xs uppercase tracking-wider shadow-md transition-transform active:scale-95 cursor-pointer mt-1 tabular-nums"

                            >

                              BẮT ĐẦU +{node.xpReward} XP

                            </button>

                            {onSkipNode && !isCompleted && (

                              <button type="button" onClick={() => { setActiveTooltipNodeId(null); onSkipNode(node, topic); }} className="w-full py-2 rounded-lg border border-[#0F766E]/40 text-[#0F766E] dark:text-teal-300 text-[11px] font-black uppercase tracking-wide hover:bg-teal-50 dark:hover:bg-teal-950/40 cursor-pointer">

                                Học vượt ô này

                              </button>

                            )}

                          </div>

                        ) : (

                          <div className="space-y-2">

                            <h4 className="px-8 text-sm font-black">{node.title}</h4>

                            <p className="text-xs text-slate-300">

                              Hãy hoàn thành tất cả các cấp độ phía trên để mở khóa!

                            </p>

                            {onSkipNode && (

                              <button type="button" onClick={() => { setActiveTooltipNodeId(null); onSkipNode(node, topic); }} className="w-full py-2 rounded-lg border border-emerald-400/60 text-emerald-300 text-[11px] font-black uppercase tracking-wide hover:bg-white/10">

                                Học vượt ô này

                              </button>

                            )}

                            <button

                              disabled

                              className="w-full py-2 rounded-lg bg-slate-700 text-slate-400 font-bold text-xs uppercase cursor-not-allowed"

                            >

                              KHÓA

                            </button>

                          </div>

                        )}

                      </div>
                      </>
                    )}

                  </div>

                );

              })}

            </div>



            {/* Jump Ahead / Học vượt Banner */}

            {onSkipTopic && !isTopicComplete && (

              <div className="mt-8 pt-6 border-t-2 border-dashed border-slate-300/80 flex flex-col items-center justify-center space-y-2 text-center">

                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">

                  Kế tiếp: Phần {uIdx + 2}

                </div>

                <button

                  type="button"

                  onClick={() => setJumpModalTopic({ topic, nodes, topicIndex: uIdx + 1 })}

                  className="px-4 sm:px-6 py-2.5 rounded-lg border-2 border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-black text-xs uppercase tracking-wider shadow-xs transition-transform active:scale-95 cursor-pointer flex items-center gap-2"

                >

                  <FastForward className="w-4 h-4 text-emerald-600" />

                  <span>HỌC VƯỢT?</span>

                </button>

              </div>

            )}

          </div>

        );

      })}







      {/* Modal Học Vượt (Jump Test Modal) */}

      {jumpModalTopic && (

        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">

          <div className="bg-[#131F24] border border-slate-700 rounded-xl max-w-sm w-full p-6 text-center space-y-6 shadow-2xl text-white">

            <div className="flex justify-end">

              <button

                type="button"

                onClick={() => setJumpModalTopic(null)}

                className="p-1 text-slate-400 hover:text-white cursor-pointer"

              >

                <X className="w-5 h-5" />

              </button>

            </div>



            <div className="w-20 h-20 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto ring-8 ring-emerald-500/10">

              <Sparkles className="w-10 h-10 animate-bounce" />

            </div>



            <div className="space-y-2">

              <h3 className="text-xl font-black">

                Nhảy tới Phần {jumpModalTopic.topicIndex + 1} nhé!

              </h3>

              <p className="text-xs text-slate-300">

                Vượt cấp để mở khóa ngay lập tức toàn bộ các bài của chuyên đề {jumpModalTopic.topic.title_vi}.

              </p>

            </div>



            <div className="space-y-2 pt-2">

              <button

                type="button"

                onClick={() => {

                  onSkipTopic?.(String(jumpModalTopic.topic.id), jumpModalTopic.nodes);

                  setJumpModalTopic(null);

                }}

                className="w-full py-3.5 rounded-lg bg-[#1CB0F6] hover:bg-[#1899D6] text-white font-black text-xs uppercase tracking-wider shadow-lg transition-transform active:scale-95 cursor-pointer"

              >

                XÁC NHẬN HỌC VƯỢT

              </button>

              <button

                type="button"

                onClick={() => setJumpModalTopic(null)}

                className="w-full py-2.5 text-xs font-bold text-slate-400 hover:text-white uppercase tracking-wider cursor-pointer"

              >

                KHÔNG, CẢM ƠN

              </button>

            </div>

          </div>

        </div>

      )}

    </div>

  );

};

