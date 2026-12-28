import type { ReviewMove } from './chess-review';
import { regradeMoves } from './chess-regrade';

export type ChessGame = {
  id: string;
  pgn: string;
  timeControl: string;
  date: number;
  white: { name: string; rating: number; title?: string; avatar?: string };
  black: { name: string; rating: number; title?: string; avatar?: string };
  result: string;
};

export type SavedReview = {
  id: string;
  game: ChessGame;
  viewer: string;
  moves: ReviewMove[];
  initialFen: string;
  savedAt: number;
  version: number;
};

export const REVIEW_VERSION = 8;
const VERSION = REVIEW_VERSION;
const memory = new Map<string,SavedReview>();
let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (!database) database = new Promise((resolve,reject) => {
    const request = indexedDB.open('gamestat-chess-reviews',1);
    request.onupgradeneeded = () => request.result.createObjectStore('reviews',{keyPath:'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export async function savedReviews(): Promise<SavedReview[]> {
  try {
    const db = await openDatabase();
    const rows = await new Promise<SavedReview[]>((resolve,reject) => {
      const request = db.transaction('reviews','readonly').objectStore('reviews').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const upgraded: SavedReview[] = [];
    for (const row of rows) if (row.version >= 2) {
      const current = row.version < VERSION && row.version >= 2 ? {...row,version:VERSION,moves:regradeMoves(row.moves,row.initialFen)} : row;
      if (current !== row) upgraded.push(current);
      memory.set(current.id,current);
    }
    if (upgraded.length) {
      try {
        await new Promise<void>((resolve,reject) => {
          const transaction = db.transaction('reviews','readwrite');
          for (const row of upgraded) transaction.objectStore('reviews').put(row);
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
      } catch { /* Upgraded reviews remain usable in memory. */ }
    }
  } catch { /* The in-memory copy remains available for this session. */ }
  return [...memory.values()].filter(row => row.version >= 2).sort((a,b) => b.savedAt-a.savedAt);
}

export async function getReview(id: string): Promise<SavedReview | undefined> {
  if (memory.has(id)) return memory.get(id);
  return (await savedReviews()).find(row => row.id === id);
}

export async function saveReview(review: Omit<SavedReview,'version'|'savedAt'>): Promise<boolean> {
  const row: SavedReview = {...review, version: VERSION, savedAt: Date.now()};
  memory.set(row.id,row);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve,reject) => {
      const transaction = db.transaction('reviews','readwrite');
      transaction.objectStore('reviews').put(row);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } catch { return false; }
}
