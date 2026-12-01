/**
 * Annotation Storage Service
 * Multi-layer persistent storage (Memory Cache -> LocalStorage -> IndexedDB)
 * Scoped by: userId + contextId (exam/lesson) + questionKey
 */

export type AnnotationTool =
  | 'cursor'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'note';

export type ShapeType = 'rect' | 'circle' | 'line' | 'arrow';

export interface StrokePoint {
  x: number; // 0..100 percentage
  y: number; // 0..100 percentage
}

export interface DrawingPath {
  id: string;
  type: 'pen' | 'highlighter';
  color: string;
  width: number;
  points: StrokePoint[];
  pane?: 'left' | 'right';
}

export interface ShapeElement {
  id: string;
  type: ShapeType;
  color: string;
  width: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pane?: 'left' | 'right';
}

export interface StickyNote {
  id: string;
  text: string;
  x: number;
  y: number;
  color: 'yellow' | 'pink' | 'purple' | 'green' | 'blue';
  isCollapsed?: boolean;
  pane?: 'left' | 'right';
}

export interface AnnotationData {
  paths: DrawingPath[];
  shapes: ShapeElement[];
  notes: StickyNote[];
  updatedAt: number;
}

const DB_NAME = 'toeic_annotations_v1';
const STORE_NAME = 'question_annotations';
const DB_VERSION = 1;

// In-memory cache for synchronous, zero-lag access
const memoryCache = new Map<string, AnnotationData>();

let idbPromise: Promise<IDBDatabase | null> | null = null;

function getIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

export function buildAnnotationKey(
  userId?: string | number | null,
  contextId?: string,
  questionKey?: string
): string {
  const u = userId ? String(userId) : 'guest';
  const c = (contextId || 'practice').trim().replace(/[:/]/g, '_');
  const q = (questionKey || 'q1').trim().replace(/[:/]/g, '_');
  return `toeic_anno::${u}::${c}::${q}`;
}

export const annotationStorage = {
  getMemory(key: string): AnnotationData | null {
    return memoryCache.get(key) || null;
  },

  async load(key: string): Promise<AnnotationData> {
    const defaultData: AnnotationData = {
      paths: [],
      shapes: [],
      notes: [],
      updatedAt: Date.now(),
    };

    // 1. Check memory cache first
    const cached = memoryCache.get(key);
    if (cached) return cached;

    // 2. Check localStorage (fast synchronous fallback)
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.paths)) {
          memoryCache.set(key, parsed);
          return parsed;
        }
      }
    } catch {}

    // 3. Check IndexedDB
    try {
      const db = await getIndexedDB();
      if (db) {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        const result = await new Promise<any>((resolve) => {
          req.onsuccess = () => resolve(req.result?.data || null);
          req.onerror = () => resolve(null);
        });
        if (result && Array.isArray(result.paths)) {
          memoryCache.set(key, result);
          try {
            localStorage.setItem(key, JSON.stringify(result));
          } catch {}
          return result;
        }
      }
    } catch {}

    return defaultData;
  },

  async save(key: string, data: AnnotationData): Promise<void> {
    // 1. Update memory cache immediately
    memoryCache.set(key, data);

    // 2. Update localStorage (for synchronous F5 / reload fallback)
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {}

    // 3. Asynchronously persist in IndexedDB
    try {
      const db = await getIndexedDB();
      if (db) {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ key, data, updatedAt: Date.now() });
      }
    } catch {}
  },

  async clear(key: string): Promise<void> {
    memoryCache.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {}
    try {
      const db = await getIndexedDB();
      if (db) {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(key);
      }
    } catch {}
  },

  clearMemoryCache(): void {
    memoryCache.clear();
  },
};
