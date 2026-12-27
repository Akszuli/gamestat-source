export {};

declare global {
  interface Window {
    gameStatsDesktop?: {
      openWebsiteAuth: (mode: 'login' | 'signup') => Promise<void>;
      openSteamAuth?: (url: string) => Promise<void>;
      getLocalStatus: () => Promise<{
        steamId64: string | null;
        personaName: string | null;
        steamFound: boolean;
        gsiReady: boolean;
        configFile: string | null;
        replayCount: number;
        pendingCount: number;
        lastGsiAt: string | null;
        lastGsiSummary: { map: string | null; mode: string | null; phase: string | null; round: string | null } | null;
        replays: Array<{ name: string; modifiedAt: string; size: number; hash: string; processed: boolean }>;
      }>;
      parseLocalReplay: (request: { hash: string; steamId64: string; queue: 'premier' | 'competitive' | 'wingman' | 'unknown' }) => Promise<{ alreadyProcessed: boolean; hash?: string; payload?: { match: Record<string, unknown>; rounds: Array<Record<string, unknown>> } }>;
      markReplayProcessed: (hash: string) => Promise<boolean>;
      fetchRecentValveMatch: (steamId64: string, options?: { force?: boolean }) => Promise<{
        deferred?: 'cs2_running' | 'sync_running' | 'cooldown';
        retryInSeconds?: number;
        failure?: 'steam_not_running' | 'helper_missing' | 'history_timeout' | 'history_unavailable' | 'history_invalid' | 'download_failed';
        noNewMatches?: boolean;
        availableMatches?: number;
        recentMatches?: number;
        demoMatches?: number;
        processedMatches?: number;
        diagnostic?: 'no_history' | 'no_recent_matches' | 'no_replays' | 'already_synced' | null;
        matchId?: string;
        payload?: { match: Record<string, unknown>; rounds: Array<Record<string, unknown>> };
      }>;
      markValveMatchProcessed: (request: { steamId64: string; matchId: string }) => Promise<boolean>;
      onSteamAuthResult: (listener: (result: { status: 'connected' | 'error'; reason?: string }) => void) => () => void;
      onGsiStatus: (listener: (status: { lastGsiAt: string; lastGsiSummary: { map: string | null; mode: string | null; phase: string | null; round: string | null } | null }) => void) => () => void;
    };
  }
}
