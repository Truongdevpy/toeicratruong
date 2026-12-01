import { useState, useEffect, useRef, useCallback } from 'react';
import {
  AnnotationData,
  DrawingPath,
  ShapeElement,
  StickyNote,
  annotationStorage,
  buildAnnotationKey,
} from '../services/annotationStorage';

export interface UseQuestionAnnotationOptions {
  userId?: string | number | null;
  contextId?: string;
  questionKey?: string;
  enabled?: boolean;
}

export function useQuestionAnnotation({
  userId,
  contextId,
  questionKey,
  enabled = true,
}: UseQuestionAnnotationOptions) {
  const currentKey = buildAnnotationKey(userId, contextId, questionKey);
  const currentKeyRef = useRef(currentKey);
  useEffect(() => {
    currentKeyRef.current = currentKey;
  }, [currentKey]);

  const [data, setData] = useState<AnnotationData>(() => {
    return (
      annotationStorage.getMemory(currentKey) || {
        paths: [],
        shapes: [],
        notes: [],
        updatedAt: Date.now(),
      }
    );
  });

  const [showSavedIndicator, setShowSavedIndicator] = useState(false);
  const savedIndicatorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track latest state for immediate flush on rapid unmount / question switch
  const latestDataRef = useRef<AnnotationData>(data);

  // Undo / Redo history
  const historyRef = useRef<AnnotationData[]>([data]);
  const historyIndexRef = useRef(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerAutoSaveIndicator = useCallback(() => {
    setShowSavedIndicator(true);
    if (savedIndicatorTimeoutRef.current) {
      clearTimeout(savedIndicatorTimeoutRef.current);
    }
    savedIndicatorTimeoutRef.current = setTimeout(() => {
      setShowSavedIndicator(false);
    }, 2500);
  }, []);

  // Flush pending save immediately
  const flushSave = useCallback((key: string, dataToSave: AnnotationData) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    annotationStorage.save(key, dataToSave);
  }, []);

  // Debounced save
  const scheduleSave = useCallback(
    (key: string, nextData: AnnotationData) => {
      latestDataRef.current = nextData;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        annotationStorage.save(key, nextData);
        triggerAutoSaveIndicator();
        saveTimerRef.current = null;
      }, 300);
    },
    [triggerAutoSaveIndicator]
  );

  // Load annotations when questionKey or contextId changes
  useEffect(() => {
    if (!enabled) return;

    let isMounted = true;
    const key = currentKey;

    const loadData = async () => {
      const loaded = await annotationStorage.load(key);
      if (isMounted) {
        setData(loaded);
        latestDataRef.current = loaded;
        historyRef.current = [loaded];
        historyIndexRef.current = 0;
        setCanUndo(false);
        setCanRedo(false);
        if (loaded.paths.length > 0 || loaded.shapes.length > 0 || loaded.notes.length > 0) {
          triggerAutoSaveIndicator();
        }
      }
    };

    loadData();

    return () => {
      isMounted = false;
      // Flush any pending unsaved data when unmounting or switching questions
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (latestDataRef.current) {
          annotationStorage.save(key, latestDataRef.current);
        }
      }
    };
  }, [currentKey, enabled, triggerAutoSaveIndicator]);

  // Window beforeunload listener: save any unsaved annotations if user closes tab
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (saveTimerRef.current && latestDataRef.current) {
        annotationStorage.save(currentKeyRef.current, latestDataRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (savedIndicatorTimeoutRef.current) {
        clearTimeout(savedIndicatorTimeoutRef.current);
        savedIndicatorTimeoutRef.current = null;
      }
    };
  }, []);

  // Push new state to history & save
  const commitChange = useCallback(
    (nextData: AnnotationData) => {
      setData(nextData);
      latestDataRef.current = nextData;

      // Truncate future history if we made a change after an undo
      const newHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
      newHistory.push(nextData);
      // Keep maximum 50 undo states to prevent memory bloat
      if (newHistory.length > 50) newHistory.shift();

      historyRef.current = newHistory;
      historyIndexRef.current = newHistory.length - 1;

      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(false);

      scheduleSave(currentKeyRef.current, nextData);
    },
    [scheduleSave]
  );

  // Add path
  const addPath = useCallback(
    (path: DrawingPath) => {
      const nextData: AnnotationData = {
        ...data,
        paths: [...data.paths, path],
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Add shape
  const addShape = useCallback(
    (shape: ShapeElement) => {
      const nextData: AnnotationData = {
        ...data,
        shapes: [...data.shapes, shape],
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Add note
  const addNote = useCallback(
    (note: StickyNote) => {
      const nextData: AnnotationData = {
        ...data,
        notes: [...data.notes, note],
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Update note
  const updateNote = useCallback(
    (updatedNote: StickyNote) => {
      const nextData: AnnotationData = {
        ...data,
        notes: data.notes.map((n) => (n.id === updatedNote.id ? updatedNote : n)),
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Delete note
  const deleteNote = useCallback(
    (id: string) => {
      const nextData: AnnotationData = {
        ...data,
        notes: data.notes.filter((n) => n.id !== id),
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Delete path
  const deletePath = useCallback(
    (id: string) => {
      const nextData: AnnotationData = {
        ...data,
        paths: data.paths.filter((p) => p.id !== id),
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Delete shape
  const deleteShape = useCallback(
    (id: string) => {
      const nextData: AnnotationData = {
        ...data,
        shapes: data.shapes.filter((s) => s.id !== id),
        updatedAt: Date.now(),
      };
      commitChange(nextData);
    },
    [data, commitChange]
  );

  // Clear all annotations for current question
  const clearAll = useCallback(() => {
    const emptyData: AnnotationData = {
      paths: [],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    };
    commitChange(emptyData);
    annotationStorage.clear(currentKeyRef.current);
  }, [commitChange]);

  // Undo
  const undo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      historyIndexRef.current -= 1;
      const prevData = historyRef.current[historyIndexRef.current];
      setData(prevData);
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
      scheduleSave(currentKeyRef.current, prevData);
    }
  }, [scheduleSave]);

  // Redo
  const redo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      historyIndexRef.current += 1;
      const nextData = historyRef.current[historyIndexRef.current];
      setData(nextData);
      setCanUndo(true);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
      scheduleSave(currentKeyRef.current, nextData);
    }
  }, [scheduleSave]);

  // Keyboard shortcuts (Ctrl+Z for Undo, Ctrl+Y or Ctrl+Shift+Z for Redo)
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          redo();
        } else {
          e.preventDefault();
          undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, undo, redo]);

  return {
    paths: data.paths,
    shapes: data.shapes,
    notes: data.notes,
    hasAnnotations: data.paths.length > 0 || data.shapes.length > 0 || data.notes.length > 0,
    showSavedIndicator,
    canUndo,
    canRedo,
    addPath,
    addShape,
    addNote,
    updateNote,
    deleteNote,
    deletePath,
    deleteShape,
    clearAll,
    undo,
    redo,
    flushSave,
  };
}
