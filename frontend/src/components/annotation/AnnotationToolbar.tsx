import React, { useState, useRef, useEffect } from 'react';
import {
  MousePointer,
  PenTool,
  Highlighter,
  Eraser,
  Square,
  Circle,
  Minus,
  ArrowRight,
  StickyNote,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  Trash2,
  ChevronDown,
} from 'lucide-react';
import { AnnotationTool, ShapeType } from '../../services/annotationStorage';

export interface AnnotationToolbarProps {
  currentTool: AnnotationTool;
  onSelectTool: (tool: AnnotationTool) => void;
  currentColor: string;
  onSelectColor: (color: string) => void;
  currentWidth: number;
  onChangeWidth: (width: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isVisible: boolean;
  onToggleVisibility: () => void;
  onClearAll: () => void;
  selectedShapeType?: ShapeType;
  onSelectShapeType?: (shape: ShapeType) => void;
}

const PRESET_COLORS = [
  { name: 'Vàng', hex: '#facc15', bgClass: 'bg-amber-400' },
  { name: 'Xanh lá', hex: '#22c55e', bgClass: 'bg-emerald-500' },
  { name: 'Xanh dương', hex: '#3b82f6', bgClass: 'bg-blue-500' },
  { name: 'Hồng', hex: '#ec4899', bgClass: 'bg-pink-500' },
  { name: 'Cam', hex: '#f97316', bgClass: 'bg-orange-500' },
  { name: 'Đỏ', hex: '#ef4444', bgClass: 'bg-rose-500' },
  { name: 'Tím', hex: '#a855f7', bgClass: 'bg-purple-500' },
];

export const AnnotationToolbar: React.FC<AnnotationToolbarProps> = ({
  currentTool,
  onSelectTool,
  currentColor,
  onSelectColor,
  currentWidth,
  onChangeWidth,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isVisible,
  onToggleVisibility,
  onClearAll,
  selectedShapeType = 'rect',
  onSelectShapeType,
}) => {
  const [isShapeMenuOpen, setIsShapeMenuOpen] = useState(false);
  const shapeMenuRef = useRef<HTMLDivElement | null>(null);

  // Close shape dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (shapeMenuRef.current && !shapeMenuRef.current.contains(e.target as Node)) {
        setIsShapeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isShapeToolActive = ['rect', 'circle', 'line', 'arrow'].includes(currentTool);

  const getShapeIcon = () => {
    switch (selectedShapeType) {
      case 'circle':
        return <Circle className="w-3.5 h-3.5" />;
      case 'line':
        return <Minus className="w-3.5 h-3.5" />;
      case 'arrow':
        return <ArrowRight className="w-3.5 h-3.5" />;
      case 'rect':
      default:
        return <Square className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Thanh công cụ chú thích"
      className="bg-amber-50/95 border-b border-amber-200/90 px-3 sm:px-4 py-2 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 text-xs select-none shadow-xs z-30 shrink-0 transition-all"
    >
      {/* Top / Left: Tool Selector buttons */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="font-bold text-amber-950 flex items-center gap-1.5 mr-1 py-1">
          <span className="text-base">🎨</span>
          <span className="font-extrabold tracking-tight">Công cụ chú thích:</span>
        </span>

        {/* 1. Chuột (Mouse Mode) */}
        <button
          type="button"
          onClick={() => onSelectTool('cursor')}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
            currentTool === 'cursor'
              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs ring-2 ring-indigo-300'
              : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
          }`}
          title="Chế độ chuột bình thường (Chọn đáp án A, B, C, D, bôi đen văn bản, cuộn trang)"
        >
          <MousePointer className="w-3.5 h-3.5" />
          <span>Chuột</span>
        </button>

        {/* 2. Bút vẽ (Freehand Pen) */}
        <button
          type="button"
          onClick={() => onSelectTool('pen')}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
            currentTool === 'pen'
              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs ring-2 ring-amber-300'
              : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
          }`}
          title="Bút vẽ tự do bằng chuột hoặc cảm ứng (khoanh tròn đáp án, vẽ tự do)"
        >
          <PenTool className="w-3.5 h-3.5" />
          <span>Bút vẽ</span>
        </button>

        {/* 3. Highlight */}
        <button
          type="button"
          onClick={() => onSelectTool('highlighter')}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
            currentTool === 'highlighter'
              ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs ring-2 ring-amber-300'
              : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
          }`}
          title="Bút dạ quang highlight câu hỏi, đoạn văn và từ khóa quan trọng"
        >
          <Highlighter className="w-3.5 h-3.5" />
          <span>Highlight</span>
        </button>

        {/* 4. Tẩy (Eraser) */}
        <button
          type="button"
          onClick={() => onSelectTool('eraser')}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
            currentTool === 'eraser'
              ? 'bg-rose-500 text-white border-rose-500 shadow-xs ring-2 ring-rose-300'
              : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
          }`}
          title="Tẩy từng nét vẽ hoặc vùng highlight khi bấm vào"
        >
          <Eraser className="w-3.5 h-3.5" />
          <span>Tẩy</span>
        </button>

        {/* 5. Hình dạng (Shapes Dropdown) */}
        <div className="relative" ref={shapeMenuRef}>
          <button
            type="button"
            onClick={() => {
              if (!isShapeToolActive) {
                onSelectTool(selectedShapeType);
              }
              setIsShapeMenuOpen(!isShapeMenuOpen);
            }}
            className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-all border ${
              isShapeToolActive
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs ring-2 ring-amber-300'
                : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
            }`}
            title="Vẽ hình học (Hình chữ nhật, hình tròn, đường thẳng, mũi tên)"
          >
            {getShapeIcon()}
            <span>Hình dạng</span>
            <ChevronDown className="w-3 h-3 ml-0.5 opacity-80" />
          </button>

          {isShapeMenuOpen && (
            <div className="absolute top-full left-0 mt-1 w-44 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50 animate-in fade-in-50 zoom-in-95 duration-100">
              <button
                type="button"
                onClick={() => {
                  onSelectShapeType?.('rect');
                  onSelectTool('rect');
                  setIsShapeMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-amber-50 font-semibold cursor-pointer ${
                  currentTool === 'rect' ? 'text-amber-800 bg-amber-50/70 font-bold' : 'text-slate-700'
                }`}
              >
                <Square className="w-4 h-4 text-slate-600" />
                <span>Hình chữ nhật</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectShapeType?.('circle');
                  onSelectTool('circle');
                  setIsShapeMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-amber-50 font-semibold cursor-pointer ${
                  currentTool === 'circle' ? 'text-amber-800 bg-amber-50/70 font-bold' : 'text-slate-700'
                }`}
              >
                <Circle className="w-4 h-4 text-slate-600" />
                <span>Hình tròn / Elip</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectShapeType?.('line');
                  onSelectTool('line');
                  setIsShapeMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-amber-50 font-semibold cursor-pointer ${
                  currentTool === 'line' ? 'text-amber-800 bg-amber-50/70 font-bold' : 'text-slate-700'
                }`}
              >
                <Minus className="w-4 h-4 text-slate-600" />
                <span>Đường thẳng</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectShapeType?.('arrow');
                  onSelectTool('arrow');
                  setIsShapeMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-amber-50 font-semibold cursor-pointer ${
                  currentTool === 'arrow' ? 'text-amber-800 bg-amber-50/70 font-bold' : 'text-slate-700'
                }`}
              >
                <ArrowRight className="w-4 h-4 text-slate-600" />
                <span>Mũi tên chỉ dẫn</span>
              </button>
            </div>
          )}
        </div>

        {/* 6. Ghi chú (Sticky Note) */}
        <button
          type="button"
          onClick={() => onSelectTool('note')}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
            currentTool === 'note'
              ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs ring-2 ring-amber-300'
              : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/70'
          }`}
          title="Thêm thẻ ghi chú dán (Sticky Note) lên vị trí bất kỳ"
        >
          <StickyNote className="w-3.5 h-3.5" />
          <span>Ghi chú</span>
        </button>

        <div className="h-4 w-[1px] bg-amber-300/80 mx-1 hidden sm:block" />

        {/* 7. Hoàn tác (Undo) */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="p-1.5 px-2.5 rounded-lg border border-amber-200 bg-white hover:bg-amber-100/70 text-slate-700 font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          title="Hoàn tác thao tác vừa thực hiện [Ctrl+Z]"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Hoàn tác</span>
        </button>

        {/* 8. Làm lại (Redo) */}
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          className="p-1.5 px-2.5 rounded-lg border border-amber-200 bg-white hover:bg-amber-100/70 text-slate-700 font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          title="Làm lại thao tác vừa hoàn tác [Ctrl+Y]"
        >
          <Redo2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Làm lại</span>
        </button>

        {/* 9. Ẩn/Hiện */}
        <button
          type="button"
          onClick={onToggleVisibility}
          className={`p-1.5 px-2.5 rounded-lg border border-amber-200 bg-white hover:bg-amber-100/70 text-slate-700 font-bold flex items-center gap-1 cursor-pointer transition-colors ${
            !isVisible ? 'bg-amber-200 text-amber-950 ring-2 ring-amber-300' : ''
          }`}
          title={isVisible ? 'Ẩn tất cả chú thích trên câu này' : 'Hiện lại toàn bộ chú thích'}
        >
          {isVisible ? <Eye className="w-3.5 h-3.5 text-slate-600" /> : <EyeOff className="w-3.5 h-3.5 text-amber-700" />}
          <span>{isVisible ? 'Ẩn' : 'Hiện'}</span>
        </button>

        {/* 10. Xóa tất cả */}
        <button
          type="button"
          onClick={onClearAll}
          className="p-1.5 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold flex items-center gap-1 cursor-pointer transition-colors ml-auto lg:ml-0"
          title="Xóa tất cả chú thích của câu hỏi hiện tại"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Xóa tất cả</span>
        </button>
      </div>

      {/* Right / Bottom: Colors & Thickness slider */}
      <div className="flex items-center gap-3 flex-wrap lg:justify-end">
        {/* Color Palette */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-slate-600 text-[11px]">Màu:</span>
          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-amber-200">
            {PRESET_COLORS.map((c) => {
              const isSelected = currentColor.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => onSelectColor(c.hex)}
                  className={`w-5 h-5 rounded-lg ${c.bgClass} transition-transform cursor-pointer flex items-center justify-center ${
                    isSelected ? 'ring-2 ring-slate-900 ring-offset-1 scale-110 shadow-xs' : 'hover:scale-105'
                  }`}
                  title={`Chọn màu ${c.name}`}
                  style={{ backgroundColor: c.hex }}
                >
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white shadow-2xs" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stroke thickness slider */}
        <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-xl border border-amber-200">
          <span className="font-bold text-slate-600 text-[11px] whitespace-nowrap">Độ dày nét:</span>
          <input
            type="range"
            min="1"
            max="16"
            step="1"
            value={currentWidth}
            onChange={(e) => onChangeWidth(Number(e.target.value))}
            className="w-20 sm:w-24 accent-amber-500 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
            title={`Độ dày: ${currentWidth}px`}
          />
          <span className="font-bold text-slate-800 text-[11px] w-7 text-right">{currentWidth} px</span>
        </div>
      </div>
    </div>
  );
};
