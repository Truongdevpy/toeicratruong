import React, { useState, useRef, useEffect } from 'react';
import { X, Pin, Minimize2, Maximize2 } from 'lucide-react';
import { StickyNote } from '../../services/annotationStorage';

export interface StickyNoteCardProps {
  note: StickyNote;
  onUpdate: (updated: StickyNote) => void;
  onDelete: (id: string) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isReadOnly?: boolean;
}

const COLOR_MAP: Record<string, { bg: string; border: string; header: string; text: string }> = {
  yellow: {
    bg: 'bg-amber-100/95',
    border: 'border-amber-300',
    header: 'bg-amber-200/90 text-amber-900',
    text: 'text-amber-950 placeholder-amber-700/50',
  },
  pink: {
    bg: 'bg-pink-100/95',
    border: 'border-pink-300',
    header: 'bg-pink-200/90 text-pink-900',
    text: 'text-pink-950 placeholder-pink-700/50',
  },
  purple: {
    bg: 'bg-purple-100/95',
    border: 'border-purple-300',
    header: 'bg-purple-200/90 text-purple-900',
    text: 'text-purple-950 placeholder-purple-700/50',
  },
  green: {
    bg: 'bg-emerald-100/95',
    border: 'border-emerald-300',
    header: 'bg-emerald-200/90 text-emerald-900',
    text: 'text-emerald-950 placeholder-emerald-700/50',
  },
  blue: {
    bg: 'bg-sky-100/95',
    border: 'border-sky-300',
    header: 'bg-sky-200/90 text-sky-900',
    text: 'text-sky-950 placeholder-sky-700/50',
  },
};

export const StickyNoteCard: React.FC<StickyNoteCardProps> = ({
  note,
  onUpdate,
  onDelete,
  containerRef,
  isReadOnly = false,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(Boolean(note.isCollapsed));
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: note.x,
    startY: note.y,
  });

  const colorScheme = COLOR_MAP[note.color] || COLOR_MAP.yellow;

  // Handle Dragging
  const handleMouseDown = (e: React.MouseEvent) => {
    if (isReadOnly) return;
    e.stopPropagation();
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: note.x,
      startY: note.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const deltaX = ((e.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
      const deltaY = ((e.clientY - dragStartRef.current.mouseY) / rect.height) * 100;

      const newX = Math.max(0, Math.min(85, dragStartRef.current.startX + deltaX));
      const newY = Math.max(0, Math.min(85, dragStartRef.current.startY + deltaY));

      onUpdate({ ...note, x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, note, onUpdate, containerRef]);

  return (
    <div
      style={{
        left: `${note.x}%`,
        top: `${note.y}%`,
      }}
      className={`absolute z-20 w-52 sm:w-60 rounded-xl shadow-md border ${colorScheme.border} ${colorScheme.bg} transition-shadow duration-150 backdrop-blur-xs select-none ${
        isDragging ? 'shadow-xl scale-102 ring-2 ring-amber-400 cursor-grabbing' : 'hover:shadow-lg'
      }`}
    >
      {/* Note Header / Drag Handle */}
      <div
        onMouseDown={handleMouseDown}
        className={`px-2.5 py-1.5 rounded-t-xl flex items-center justify-between cursor-grab text-[11px] font-bold ${colorScheme.header}`}
        title="Kéo để di chuyển ghi chú"
      >
        <div className="flex items-center gap-1">
          <Pin className="w-3.5 h-3.5 fill-current text-rose-500 transform -rotate-45 shrink-0" />
          <span className="truncate">Ghi chú</span>
        </div>

        <div className="flex items-center gap-1">
          {/* Collapse/Expand */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const next = !isCollapsed;
              setIsCollapsed(next);
              onUpdate({ ...note, isCollapsed: next });
            }}
            className="p-0.5 hover:bg-black/10 rounded cursor-pointer transition-colors"
            title={isCollapsed ? 'Mở rộng ghi chú' : 'Thu nhỏ ghi chú'}
          >
            {isCollapsed ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
          </button>

          {/* Delete */}
          {!isReadOnly && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(note.id);
              }}
              className="p-0.5 hover:bg-rose-500 hover:text-white rounded cursor-pointer transition-colors"
              title="Xóa ghi chú này"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Note Content */}
      {!isCollapsed && (
        <div className="p-2">
          <textarea
            value={note.text}
            disabled={isReadOnly}
            onChange={(e) => onUpdate({ ...note, text: e.target.value })}
            placeholder="Nhập ghi chú quan trọng ở đây..."
            rows={3}
            className={`w-full bg-transparent resize-none outline-none font-medium text-xs leading-relaxed ${colorScheme.text}`}
          />
        </div>
      )}
    </div>
  );
};
