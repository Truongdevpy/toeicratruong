import React, { useState, useRef, useCallback } from 'react';
import {
  AnnotationTool,
  ShapeType,
  DrawingPath,
  ShapeElement,
  StickyNote,
  StrokePoint,
} from '../../services/annotationStorage';
import { StickyNoteCard } from './StickyNoteCard';

export interface AnnotationCanvasOverlayProps {
  pane?: 'left' | 'right';
  currentTool: AnnotationTool;
  currentColor: string;
  currentWidth: number;
  isVisible: boolean;
  paths: DrawingPath[];
  shapes: ShapeElement[];
  notes: StickyNote[];
  onAddPath: (path: DrawingPath) => void;
  onAddShape: (shape: ShapeElement) => void;
  onAddNote: (note: StickyNote) => void;
  onUpdateNote: (note: StickyNote) => void;
  onDeleteNote: (id: string) => void;
  onDeletePath: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onSelectTool?: (tool: AnnotationTool) => void;
}

export const AnnotationCanvasOverlay: React.FC<AnnotationCanvasOverlayProps> = ({
  pane = 'left',
  currentTool,
  currentColor,
  currentWidth,
  isVisible,
  paths,
  shapes,
  notes,
  onAddPath,
  onAddShape,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onDeletePath,
  onDeleteShape,
  onSelectTool,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeDrawingPoints, setActiveDrawingPoints] = useState<StrokePoint[] | null>(null);
  const [activeShapePreview, setActiveShapePreview] = useState<{
    type: ShapeType;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  // Filter items for current pane
  const panePaths = paths.filter((p) => !p.pane || p.pane === pane);
  const paneShapes = shapes.filter((s) => !s.pane || s.pane === pane);
  const paneNotes = notes.filter((n) => !n.pane || n.pane === pane);

  // Convert client coordinates to percentage coordinates relative to container
  const getRelativePoint = useCallback((clientX: number, clientY: number): StrokePoint | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  }, []);

  // Mouse / Touch Start
  const handlePointerDown = (clientX: number, clientY: number) => {
    if (!isVisible || currentTool === 'cursor') return;

    const pt = getRelativePoint(clientX, clientY);
    if (!pt) return;

    // Sticky Note Creation
    if (currentTool === 'note') {
      const newNote: StickyNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        text: '',
        x: Math.min(pt.x, 70),
        y: Math.min(pt.y, 80),
        color: 'yellow',
        pane,
      };
      onAddNote(newNote);
      // Switch back to cursor so user can type immediately
      onSelectTool?.('cursor');
      return;
    }

    // Freehand Drawing (Pen / Highlighter)
    if (currentTool === 'pen' || currentTool === 'highlighter') {
      setActiveDrawingPoints([pt]);
      return;
    }

    // Geometric Shapes (rect, circle, line, arrow)
    if (['rect', 'circle', 'line', 'arrow'].includes(currentTool)) {
      setActiveShapePreview({
        type: currentTool as ShapeType,
        startX: pt.x,
        startY: pt.y,
        endX: pt.x,
        endY: pt.y,
      });
    }
  };

  // Mouse / Touch Move
  const handlePointerMove = (clientX: number, clientY: number) => {
    if (!isVisible) return;

    // Freehand drawing in progress
    if (activeDrawingPoints) {
      const pt = getRelativePoint(clientX, clientY);
      if (pt) {
        setActiveDrawingPoints((prev) => (prev ? [...prev, pt] : [pt]));
      }
      return;
    }

    // Shape drawing in progress
    if (activeShapePreview) {
      const pt = getRelativePoint(clientX, clientY);
      if (pt) {
        setActiveShapePreview((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
      }
    }
  };

  // Mouse / Touch End
  const handlePointerUp = () => {
    // Commit freehand stroke
    if (activeDrawingPoints && activeDrawingPoints.length > 0) {
      if (activeDrawingPoints.length >= 2 || currentTool === 'pen') {
        const newPath: DrawingPath = {
          id: `path_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: currentTool === 'highlighter' ? 'highlighter' : 'pen',
          color: currentColor,
          width: currentTool === 'highlighter' ? Math.max(currentWidth, 12) : currentWidth,
          points: activeDrawingPoints,
          pane,
        };
        onAddPath(newPath);
      }
      setActiveDrawingPoints(null);
    }

    // Commit geometric shape
    if (activeShapePreview) {
      const { type, startX, startY, endX, endY } = activeShapePreview;
      const dist = Math.hypot(endX - startX, endY - startY);
      if (dist > 1) {
        const newShape: ShapeElement = {
          id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type,
          color: currentColor,
          width: currentWidth,
          startX,
          startY,
          endX,
          endY,
          pane,
        };
        onAddShape(newShape);
      }
      setActiveShapePreview(null);
    }
  };

  if (!isVisible) {
    return null;
  }

  // Convert points array to SVG path 'd' attribute
  const pointsToSvgPath = (points: StrokePoint[]) => {
    if (points.length === 0) return '';
    if (points.length === 1) {
      return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`;
    }
    return points.reduce((acc, pt, idx) => {
      return idx === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`;
    }, '');
  };

  const isMouseMode = currentTool === 'cursor';
  const isEraserMode = currentTool === 'eraser';

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 w-full h-full z-15 ${
        isMouseMode ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
      style={{
        cursor: isMouseMode ? 'default' : isEraserMode ? 'cell' : currentTool === 'note' ? 'crosshair' : 'crosshair',
      }}
      onMouseDown={(e) => {
        if (e.button === 0 && !isMouseMode) {
          handlePointerDown(e.clientX, e.clientY);
        }
      }}
      onMouseMove={(e) => {
        if (!isMouseMode) {
          handlePointerMove(e.clientX, e.clientY);
        }
      }}
      onMouseUp={handlePointerUp}
      onTouchStart={(e) => {
        if (!isMouseMode && e.touches.length > 0) {
          handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
        }
      }}
      onTouchMove={(e) => {
        if (!isMouseMode && e.touches.length > 0) {
          handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      }}
      onTouchEnd={handlePointerUp}
    >
      {/* SVG Layer for Drawing Paths and Shapes */}
      <svg
        className="absolute inset-0 w-full h-full overflow-visible"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <defs>
          <marker
            id="annotation-arrowhead"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
          </marker>
        </defs>

        {/* Existing Paths */}
        {panePaths.map((p) => {
          const isHighlighter = p.type === 'highlighter';
          return (
            <path
              key={p.id}
              d={pointsToSvgPath(p.points)}
              fill="none"
              stroke={p.color}
              strokeWidth={p.width}
              strokeLinecap={isHighlighter ? 'square' : 'round'}
              strokeLinejoin={isHighlighter ? 'miter' : 'round'}
              strokeOpacity={isHighlighter ? 0.35 : 0.95}
              style={{
                mixBlendMode: isHighlighter ? 'multiply' : 'normal',
                pointerEvents: isEraserMode ? 'stroke' : 'none',
                cursor: isEraserMode ? 'pointer' : 'default',
              }}
              vectorEffect="non-scaling-stroke"
              onClick={(e) => {
                if (isEraserMode) {
                  e.stopPropagation();
                  onDeletePath(p.id);
                }
              }}
            />
          );
        })}

        {/* Existing Shapes */}
        {paneShapes.map((s) => {
          const minX = Math.min(s.startX, s.endX);
          const minY = Math.min(s.startY, s.endY);
          const width = Math.abs(s.endX - s.startX);
          const height = Math.abs(s.endY - s.startY);

          const midX = (s.startX + s.endX) / 2;
          const midY = (s.startY + s.endY) / 2;
          const rx = width / 2;
          const ry = height / 2;

          const shapeProps = {
            stroke: s.color,
            strokeWidth: s.width,
            fill: 'none',
            vectorEffect: 'non-scaling-stroke' as const,
            style: {
              pointerEvents: isEraserMode ? ('stroke' as const) : ('none' as const),
              cursor: isEraserMode ? 'pointer' : 'default',
            },
            onClick: (e: React.MouseEvent) => {
              if (isEraserMode) {
                e.stopPropagation();
                onDeleteShape(s.id);
              }
            },
          };

          if (s.type === 'rect') {
            return <rect key={s.id} x={minX} y={minY} width={width} height={height} rx={0.5} {...shapeProps} />;
          }

          if (s.type === 'circle') {
            return <ellipse key={s.id} cx={midX} cy={midY} rx={rx} ry={ry} {...shapeProps} />;
          }

          if (s.type === 'line') {
            return <line key={s.id} x1={s.startX} y1={s.startY} x2={s.endX} y2={s.endY} strokeLinecap="round" {...shapeProps} />;
          }

          if (s.type === 'arrow') {
            // Compute arrow head
            const angle = Math.atan2(s.endY - s.startY, s.endX - s.startX);
            const headLength = 2.5;
            const x1 = s.endX - headLength * Math.cos(angle - Math.PI / 6);
            const y1 = s.endY - headLength * Math.sin(angle - Math.PI / 6);
            const x2 = s.endX - headLength * Math.cos(angle + Math.PI / 6);
            const y2 = s.endY - headLength * Math.sin(angle + Math.PI / 6);

            return (
              <g
                key={s.id}
                style={{
                  pointerEvents: isEraserMode ? 'stroke' : 'none',
                  cursor: isEraserMode ? 'pointer' : 'default',
                }}
                onClick={(e) => {
                  if (isEraserMode) {
                    e.stopPropagation();
                    onDeleteShape(s.id);
                  }
                }}
              >
                <line x1={s.startX} y1={s.startY} x2={s.endX} y2={s.endY} stroke={s.color} strokeWidth={s.width} vectorEffect="non-scaling-stroke" />
                <path d={`M ${x1} ${y1} L ${s.endX} ${s.endY} L ${x2} ${y2}`} stroke={s.color} strokeWidth={s.width} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          }

          return null;
        })}

        {/* Active Freehand Drawing Preview */}
        {activeDrawingPoints && activeDrawingPoints.length > 0 && (
          <path
            d={pointsToSvgPath(activeDrawingPoints)}
            fill="none"
            stroke={currentColor}
            strokeWidth={currentTool === 'highlighter' ? Math.max(currentWidth, 12) : currentWidth}
            strokeLinecap={currentTool === 'highlighter' ? 'square' : 'round'}
            strokeOpacity={currentTool === 'highlighter' ? 0.35 : 0.95}
            style={{ mixBlendMode: currentTool === 'highlighter' ? 'multiply' : 'normal' }}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Active Shape Drawing Preview */}
        {activeShapePreview && (() => {
          const { type, startX, startY, endX, endY } = activeShapePreview;
          const minX = Math.min(startX, endX);
          const minY = Math.min(startY, endY);
          const width = Math.abs(endX - startX);
          const height = Math.abs(endY - startY);
          const midX = (startX + endX) / 2;
          const midY = (startY + endY) / 2;

          const previewProps = {
            stroke: currentColor,
            strokeWidth: currentWidth,
            fill: 'none',
            strokeDasharray: '3 2',
            vectorEffect: 'non-scaling-stroke' as const,
          };

          if (type === 'rect') {
            return <rect x={minX} y={minY} width={width} height={height} rx={0.5} {...previewProps} />;
          }
          if (type === 'circle') {
            return <ellipse cx={midX} cy={midY} rx={width / 2} ry={height / 2} {...previewProps} />;
          }
          if (type === 'line' || type === 'arrow') {
            return <line x1={startX} y1={startY} x2={endX} y2={endY} strokeLinecap="round" {...previewProps} />;
          }
          return null;
        })()}
      </svg>

      {/* Sticky Notes HTML Layer */}
      {paneNotes.map((note) => (
        <StickyNoteCard
          key={note.id}
          note={note}
          onUpdate={onUpdateNote}
          onDelete={onDeleteNote}
          containerRef={containerRef}
          isReadOnly={isEraserMode}
        />
      ))}
    </div>
  );
};
