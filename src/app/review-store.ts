import {
  createEmptyReviewSession,
  REVIEW_GENERATOR_REVISION,
  type ReviewRound,
  type ReviewSession,
} from '../flags/preferences/review.ts';

export const DEFAULT_REVIEW_DB_NAME = 'flag-generator-review';
const REVIEW_DB_VERSION = 1;
const SESSION_STORE_NAME = 'sessions';
const SESSION_RECORD_KEY = 'current';

export type ReviewStoreOptions = Readonly<{
  indexedDB?: IDBFactory;
  dbName?: string;
}>;

export type ReviewStore = Readonly<{
  loadReviewSession: () => Promise<ReviewSession>;
  saveReviewRound: (round: ReviewRound) => Promise<ReviewSession>;
  exportReview: (session: ReviewSession) => Blob;
}>;

function cloneRound(round: ReviewRound): ReviewRound {
  return {
    id: round.id,
    status: round.status,
    selected: [...round.selected],
    cards: round.cards.map((card) => ({
      seed: { ...card.seed },
      ...(card.structure ? { structure: card.structure } : {}),
      svgHash: card.svgHash,
      compositionId: card.compositionId,
      motifIds: [...card.motifIds],
      features: { ...card.features },
    })),
  };
}

function revisionMajorRank(revision: string): number {
  const match = /^v(\d+)/.exec(revision);
  return match ? Number(match[1]) : 0;
}

/**
 * Advances `generatorRevision` monotonically to the highest seed edition present in
 * `incoming` without downgrading existing sessions or breaking legacy draft restore.
 */
function resolveNextGeneratorRevision(currentRevision: string, incoming: ReviewRound): string {
  let bestRevision = currentRevision;
  let bestRank = revisionMajorRank(currentRevision);

  const promote = (rank: number, revision: string) => {
    if (rank > bestRank) {
      bestRank = rank;
      bestRevision = revision;
    }
  };

  for (const card of incoming.cards) {
    if (card.seed.version === 'v8') {
      promote(8, revisionMajorRank(REVIEW_GENERATOR_REVISION) >= 8 ? REVIEW_GENERATOR_REVISION : 'v8-1');
    } else if (card.seed.version === 'v7') {
      promote(7, 'v7-1');
    } else if (card.seed.version === 'v6') {
      promote(6, 'v6-1');
    } else if (card.seed.version === 'v5') {
      promote(5, 'v5-1');
    }
  }

  return bestRevision;
}

function normalizeStoredSession(raw: unknown): ReviewSession {
  if (!raw || typeof raw !== 'object') {
    return createEmptyReviewSession();
  }
  const candidate = raw as Partial<ReviewSession>;
  if (
    candidate.schema !== 1 ||
    candidate.featureVersion !== 1 ||
    candidate.target !== 100 ||
    typeof candidate.generatorRevision !== 'string' ||
    !Array.isArray(candidate.rounds)
  ) {
    return createEmptyReviewSession();
  }
  return {
    schema: 1,
    generatorRevision: candidate.generatorRevision,
    featureVersion: 1,
    target: 100,
    rounds: candidate.rounds.map(cloneRound),
  };
}

function resolveIdbFactory(custom?: IDBFactory): IDBFactory {
  const factory = custom ?? globalThis.indexedDB;
  if (!factory) {
    throw new Error('IndexedDB is not available in this environment.');
  }
  return factory;
}

function openReviewDatabase(factory: IDBFactory, dbName: string): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(dbName, REVIEW_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSION_STORE_NAME)) {
        db.createObjectStore(SESSION_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      reject(request.error ?? new Error(`Failed to open IndexedDB database "${dbName}".`));
    };
    request.onblocked = () => {
      reject(new Error(`IndexedDB database "${dbName}" upgrade was blocked by another tab.`));
    };
  });
}

/**
 * Serializes a versioned `ReviewSession` into a formatted `application/json` Blob
 * suitable for download and offline preference analysis.
 */
export function exportReview(session: ReviewSession): Blob {
  const formatted = `${JSON.stringify(session, null, 2)}\n`;
  return new Blob([formatted], { type: 'application/json' });
}

/**
 * Creates an IndexedDB-backed review store. Exposed so unit tests can inject an
 * isolated `IDBFactory` or database name without touching global browser storage.
 */
export function createReviewStore(options?: ReviewStoreOptions): ReviewStore {
  const dbName = options?.dbName ?? DEFAULT_REVIEW_DB_NAME;
  let dbPromise: Promise<IDBDatabase> | null = null;

  async function getDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
      const factory = resolveIdbFactory(options?.indexedDB);
      dbPromise = openReviewDatabase(factory, dbName).then(
        (db) => {
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          db.onclose = () => {
            dbPromise = null;
          };
          return db;
        },
        (error) => {
          dbPromise = null;
          throw error;
        },
      );
    }
    return dbPromise;
  }

  async function loadReviewSession(): Promise<ReviewSession> {
    const db = await getDb();
    return new Promise<ReviewSession>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const store = tx.objectStore(SESSION_STORE_NAME);
      const getReq = store.get(SESSION_RECORD_KEY);

      let result: ReviewSession = createEmptyReviewSession();
      getReq.onsuccess = () => {
        result = normalizeStoredSession(getReq.result);
      };
      getReq.onerror = () => {
        reject(getReq.error ?? new Error('Failed to read review session from IndexedDB.'));
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => {
        reject(tx.error ?? new Error('IndexedDB read transaction aborted.'));
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('IndexedDB read transaction failed.'));
      };
    });
  }

  /**
   * Atomically persists a draft or confirmed round inside a single `readwrite` transaction.
   * Idempotent by `round.id`: once a round is `'confirmed'` in IndexedDB, neither a stale
   * `'draft'` write nor a duplicate/conflicting `'confirmed'` write can overwrite it.
   */
  async function saveReviewRound(round: ReviewRound): Promise<ReviewSession> {
    const incoming = cloneRound(round);
    const db = await getDb();

    return new Promise<ReviewSession>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SESSION_STORE_NAME);
      const getReq = store.get(SESSION_RECORD_KEY);

      let committedSession: ReviewSession = createEmptyReviewSession();

      getReq.onsuccess = () => {
        const current = normalizeStoredSession(getReq.result);
        const existingIdx = current.rounds.findIndex((item) => item.id === incoming.id);

        if (existingIdx !== -1 && current.rounds[existingIdx].status === 'confirmed') {
          // Confirmed rounds are immutable; preserve already-confirmed votes on double-click,
          // stale draft flushes, or concurrent tab races.
          committedSession = current;
          return;
        }

        const nextRounds = [...current.rounds];
        if (existingIdx !== -1) {
          nextRounds[existingIdx] = incoming;
        } else {
          nextRounds.push(incoming);
        }

        const nextSession: ReviewSession = {
          ...current,
          generatorRevision: resolveNextGeneratorRevision(current.generatorRevision, incoming),
          rounds: nextRounds,
        };
        committedSession = nextSession;
        const putReq = store.put(nextSession, SESSION_RECORD_KEY);
        putReq.onerror = () => {
          reject(putReq.error ?? new Error('Failed to write review session to IndexedDB.'));
        };
      };

      getReq.onerror = () => {
        reject(getReq.error ?? new Error('Failed to read review session before saving.'));
      };

      tx.oncomplete = () => resolve(committedSession);
      tx.onabort = () => {
        reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('IndexedDB write transaction failed.'));
      };
    });
  }

  return {
    loadReviewSession,
    saveReviewRound,
    exportReview,
  };
}

const defaultReviewStore = createReviewStore();

export async function loadReviewSession(): Promise<ReviewSession> {
  return defaultReviewStore.loadReviewSession();
}

export async function saveReviewRound(round: ReviewRound): Promise<ReviewSession> {
  return defaultReviewStore.saveReviewRound(round);
}
