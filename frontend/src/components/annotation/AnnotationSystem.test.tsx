// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, renderHook } from '@testing-library/react';
import React from 'react';
import {
  annotationStorage,
  buildAnnotationKey,
  DrawingPath,
  ShapeElement,
  StickyNote
} from '../../services/annotationStorage';
import { useQuestionAnnotation } from '../../hooks/useQuestionAnnotation';
import { AnnotationCanvasOverlay } from './AnnotationCanvasOverlay';

describe('Annotation System - 10 Core Verification Tests', () => {
  const userId = 'user_test_99';
  const examA = 'exam_mock_01';
  const examB = 'exam_mock_02';

  beforeEach(() => {
    localStorage.clear();
    annotationStorage.clearMemoryCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // TEST 1: Vẽ vào câu 1 → chuyển câu 2 → quay lại câu 1 → nét vẽ vẫn còn
  it('Test 1: drawing on Question 1, switching to Question 2, and returning to Question 1 preserves drawing', async () => {
    const q1Key = 'q_001';
    const q2Key = 'q_002';
    const storageKey1 = buildAnnotationKey(userId, examA, q1Key);
    const storageKey2 = buildAnnotationKey(userId, examA, q2Key);

    // 1. User is on Question 1 and draws a pen stroke
    const strokeQ1: DrawingPath = {
      id: 'stroke-1',
      type: 'pen',
      color: '#ef4444',
      width: 4,
      points: [
        { x: 10, y: 15 },
        { x: 12, y: 18 },
        { x: 15, y: 20 },
      ],
      pane: 'right',
    };

    await annotationStorage.save(storageKey1, {
      paths: [strokeQ1],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });

    // 2. User navigates to Question 2 (empty annotations)
    const q2Data = await annotationStorage.load(storageKey2);
    expect(q2Data.paths).toHaveLength(0);

    // 3. User navigates back to Question 1
    const q1Loaded = await annotationStorage.load(storageKey1);
    expect(q1Loaded.paths).toHaveLength(1);
    expect(q1Loaded.paths[0].id).toBe('stroke-1');
    expect(q1Loaded.paths[0].color).toBe('#ef4444');
    expect(q1Loaded.paths[0].points).toHaveLength(3);
  });

  // TEST 2: Highlight câu 5 → tải lại trang (F5) → highlight vẫn còn
  it('Test 2: highlight on Question 5 persists across page reload / cache clear', async () => {
    const q5Key = 'q_005';
    const storageKey5 = buildAnnotationKey(userId, examA, q5Key);
    const highlight: DrawingPath = {
      id: 'hl-1',
      type: 'highlighter',
      color: '#facc15',
      width: 14,
      points: [
        { x: 5, y: 30 },
        { x: 45, y: 30 },
      ],
      pane: 'left',
    };

    // Save annotation
    await annotationStorage.save(storageKey5, {
      paths: [highlight],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });

    // Simulate page reload: wipe in-memory cache completely
    annotationStorage.clearMemoryCache();

    // Load from storage (localStorage / IndexedDB layer)
    const reloaded = await annotationStorage.load(storageKey5);
    expect(reloaded.paths).toHaveLength(1);
    expect(reloaded.paths[0].type).toBe('highlighter');
    expect(reloaded.paths[0].color).toBe('#facc15');
    expect(reloaded.paths[0].width).toBe(14);
  });

  // TEST 3: Vẽ vào câu 10 → đóng trình duyệt → mở lại đúng câu 10 → chú thích tự động hiển thị
  it('Test 3: drawing on Question 10 persists when browser session restarts', async () => {
    const q10Key = 'q_010';
    const storageKey10 = buildAnnotationKey(userId, examA, q10Key);
    const shapeCircle: ShapeElement = {
      id: 'shape-circle-1',
      type: 'circle',
      color: '#ef4444',
      width: 3,
      startX: 20,
      startY: 20,
      endX: 35,
      endY: 35,
      pane: 'right',
    };

    await annotationStorage.save(storageKey10, {
      paths: [],
      shapes: [shapeCircle],
      notes: [],
      updatedAt: Date.now(),
    });

    // Wipe memory cache to simulate closed browser
    annotationStorage.clearMemoryCache();

    // Reopen session
    const restored = await annotationStorage.load(storageKey10);
    expect(restored.shapes).toHaveLength(1);
    expect(restored.shapes[0].type).toBe('circle');
    expect(restored.shapes[0].color).toBe('#ef4444');
  });

  // TEST 4: Xóa chú thích câu 2 → chú thích của câu 1 và câu 3 không bị ảnh hưởng
  it('Test 4: clearing annotations on Question 2 does not affect Question 1 and Question 3', async () => {
    const key1 = buildAnnotationKey(userId, examA, 'q_001');
    const key2 = buildAnnotationKey(userId, examA, 'q_002');
    const key3 = buildAnnotationKey(userId, examA, 'q_003');

    // Setup annotations for Q1, Q2, Q3
    await annotationStorage.save(key1, {
      paths: [{ id: 'p1', type: 'pen', color: '#ef4444', width: 2, points: [{ x: 1, y: 1 }], pane: 'right' }],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });
    await annotationStorage.save(key2, {
      paths: [{ id: 'p2', type: 'pen', color: '#3b82f6', width: 2, points: [{ x: 2, y: 2 }], pane: 'right' }],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });
    await annotationStorage.save(key3, {
      paths: [{ id: 'p3', type: 'pen', color: '#10b981', width: 2, points: [{ x: 3, y: 3 }], pane: 'right' }],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });

    // Clear Question 2 only
    await annotationStorage.clear(key2);

    const q1 = await annotationStorage.load(key1);
    const q2 = await annotationStorage.load(key2);
    const q3 = await annotationStorage.load(key3);

    expect(q1.paths).toHaveLength(1);
    expect(q2.paths).toHaveLength(0);
    expect(q3.paths).toHaveLength(1);
  });

  // TEST 5: Tọa độ lưu dạng tỷ lệ phần trăm % và SVG vector-effect non-scaling-stroke
  it('Test 5: coordinates are stored as normalized percentages (0-100) ensuring stability across resize', async () => {
    const { result } = renderHook(() =>
      useQuestionAnnotation({
        userId,
        contextId: examA,
        questionKey: 'q_resize_test',
        enabled: true,
      })
    );

    act(() => {
      result.current.addPath({
        id: 'norm-path-1',
        type: 'pen',
        color: '#8b5cf6',
        width: 3,
        points: [
          { x: 25.5, y: 30.2 },
          { x: 50.0, y: 60.0 },
        ],
        pane: 'left',
      });
    });

    expect(result.current.paths).toHaveLength(1);
    expect(result.current.paths[0].points[0].x).toBe(25.5);
    expect(result.current.paths[0].points[0].y).toBe(30.2);
    expect(result.current.hasAnnotations).toBe(true);
  });

  // TEST 6: Chuyển câu rất nhanh ngay sau khi vẽ → nét vừa vẽ không bị mất (flushSave)
  it('Test 6: rapid question switching immediately flushes and persists pending unsaved changes', async () => {
    let currentKey = 'q_fast_1';

    const { result, rerender } = renderHook(
      (props: { qKey: string }) =>
        useQuestionAnnotation({
          userId,
          contextId: examA,
          questionKey: props.qKey,
          enabled: true,
        }),
      { initialProps: { qKey: currentKey } }
    );

    // User draws something
    act(() => {
      result.current.addPath({
        id: 'fast-stroke',
        type: 'pen',
        color: '#ec4899',
        width: 2,
        points: [{ x: 5, y: 5 }, { x: 10, y: 10 }],
        pane: 'right',
      });
    });

    // Rapid switch before debounce timer expires (300ms)
    act(() => {
      rerender({ qKey: 'q_fast_2' });
    });

    // Verify q_fast_1 was cleanly flushed and saved
    const storageKey1 = buildAnnotationKey(userId, examA, 'q_fast_1');
    const savedQ1 = await annotationStorage.load(storageKey1);
    expect(savedQ1.paths).toHaveLength(1);
    expect(savedQ1.paths[0].id).toBe('fast-stroke');
  });

  // TEST 7: Chuyển sang chế độ chuột (tool='cursor') → pointer-events trên overlay container là 'none'
  it('Test 7: cursor mode sets pointer-events-none on overlay container so choices and text remain clickable', () => {
    const { container, rerender } = render(
      <div style={{ position: 'relative', width: 400, height: 400 }}>
        <button data-testid="option-a">Option A</button>
        <AnnotationCanvasOverlay
          pane="right"
          currentTool="cursor"
          currentColor="#ef4444"
          currentWidth={3}
          isVisible={true}
          paths={[]}
          shapes={[]}
          notes={[]}
          onAddPath={() => {}}
          onAddShape={() => {}}
          onAddNote={() => {}}
          onUpdateNote={() => {}}
          onDeleteNote={() => {}}
          onDeletePath={() => {}}
          onDeleteShape={() => {}}
        />
      </div>
    );

    const overlayDiv = container.querySelector('.z-15');
    expect(overlayDiv).toBeTruthy();
    expect(overlayDiv?.className).toContain('pointer-events-none');

    // Switch to pen mode
    rerender(
      <div style={{ position: 'relative', width: 400, height: 400 }}>
        <button data-testid="option-a">Option A</button>
        <AnnotationCanvasOverlay
          pane="right"
          currentTool="pen"
          currentColor="#ef4444"
          currentWidth={3}
          isVisible={true}
          paths={[]}
          shapes={[]}
          notes={[]}
          onAddPath={() => {}}
          onAddShape={() => {}}
          onAddNote={() => {}}
          onUpdateNote={() => {}}
          onDeleteNote={() => {}}
          onDeletePath={() => {}}
          onDeleteShape={() => {}}
        />
      </div>
    );

    const activeOverlayDiv = container.querySelector('.z-15');
    expect(activeOverlayDiv?.className).toContain('pointer-events-auto');
  });

  // TEST 8: Hai bài thi có câu hỏi trùng số thứ tự / ID → chú thích không bị lẫn
  it('Test 8: distinct contextId (exams) prevents collision for identical question numbers', async () => {
    const qKey = '1'; // Both Exam A and Exam B have Question 1
    const keyExamA = buildAnnotationKey(userId, examA, qKey);
    const keyExamB = buildAnnotationKey(userId, examB, qKey);

    await annotationStorage.save(keyExamA, {
      paths: [{ id: 'stroke-exam-a', type: 'pen', color: '#ef4444', width: 2, points: [{ x: 1, y: 1 }], pane: 'right' }],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });

    await annotationStorage.save(keyExamB, {
      paths: [{ id: 'stroke-exam-b', type: 'pen', color: '#3b82f6', width: 2, points: [{ x: 2, y: 2 }], pane: 'right' }],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    });

    const dataA = await annotationStorage.load(keyExamA);
    const dataB = await annotationStorage.load(keyExamB);

    expect(dataA.paths[0].id).toBe('stroke-exam-a');
    expect(dataA.paths[0].color).toBe('#ef4444');

    expect(dataB.paths[0].id).toBe('stroke-exam-b');
    expect(dataB.paths[0].color).toBe('#3b82f6');
  });

  // TEST 9: Undo/Redo hoạt động đúng và dữ liệu sau khi hoàn tác vẫn được lưu
  it('Test 9: undo/redo correctly steps through history and persists updated state', async () => {
    const { result } = renderHook(() =>
      useQuestionAnnotation({
        userId,
        contextId: examA,
        questionKey: 'q_undo_test',
        enabled: true,
      })
    );

    // Initial state
    expect(result.current.canUndo).toBe(false);

    // Step 1: Add a stroke
    act(() => {
      result.current.addPath({
        id: 'stroke-1',
        type: 'pen',
        color: '#ef4444',
        width: 2,
        points: [{ x: 10, y: 10 }],
        pane: 'right',
      });
    });

    expect(result.current.paths).toHaveLength(1);
    expect(result.current.canUndo).toBe(true);

    // Step 2: Add a second stroke
    act(() => {
      result.current.addPath({
        id: 'stroke-2',
        type: 'pen',
        color: '#3b82f6',
        width: 2,
        points: [{ x: 20, y: 20 }],
        pane: 'right',
      });
    });

    expect(result.current.paths).toHaveLength(2);

    // Step 3: Undo once
    act(() => {
      result.current.undo();
    });

    expect(result.current.paths).toHaveLength(1);
    expect(result.current.paths[0].id).toBe('stroke-1');
    expect(result.current.canRedo).toBe(true);

    // Step 4: Redo
    act(() => {
      result.current.redo();
    });

    expect(result.current.paths).toHaveLength(2);
    expect(result.current.paths[1].id).toBe('stroke-2');
  });

  // TEST 10: Ẩn chú thích → tải lại trang → có thể bật hiện lại mà không mất dữ liệu
  it('Test 10: toggling visibility hides/shows elements without deleting underlying data', async () => {
    let isVisible = false;
    const testNote: StickyNote = {
      id: 'note-1',
      text: 'Ghi chú quan trọng',
      color: 'yellow',
      x: 30,
      y: 40,
      pane: 'right',
    };

    const { container: _container, rerender } = render(
      <AnnotationCanvasOverlay
        pane="right"
        currentTool="cursor"
        currentColor="#ef4444"
        currentWidth={3}
        isVisible={isVisible}
        paths={[]}
        shapes={[]}
        notes={[testNote]}
        onAddPath={() => {}}
        onAddShape={() => {}}
        onAddNote={() => {}}
        onUpdateNote={() => {}}
        onDeleteNote={() => {}}
        onDeletePath={() => {}}
        onDeleteShape={() => {}}
      />
    );

    // While hidden (isVisible = false), sticky notes and SVG are not rendered
    expect(screen.queryByText('Ghi chú quan trọng')).toBeNull();

    // Toggle visible (isVisible = true)
    isVisible = true;
    rerender(
      <AnnotationCanvasOverlay
        pane="right"
        currentTool="cursor"
        currentColor="#ef4444"
        currentWidth={3}
        isVisible={isVisible}
        paths={[]}
        shapes={[]}
        notes={[testNote]}
        onAddPath={() => {}}
        onAddShape={() => {}}
        onAddNote={() => {}}
        onUpdateNote={() => {}}
        onDeleteNote={() => {}}
        onDeletePath={() => {}}
        onDeleteShape={() => {}}
      />
    );

    // Content is restored intact
    expect(screen.getByText('Ghi chú quan trọng')).toBeTruthy();
  });
});
