function isValveReplayUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol)
      && /^replay\d+\.valve\.net$/i.test(url.hostname)
      && /^\/730\/[a-z0-9_.-]+\.dem\.bz2$/i.test(url.pathname)
      && !url.port && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function summarizeValveMatchHistory(rawMatches, processedIds = [], nowSeconds = Math.floor(Date.now() / 1000)) {
  const source = Array.isArray(rawMatches) ? rawMatches : [];
  const processed = new Set(Array.isArray(processedIds) ? processedIds.map(String) : []);
  const valid = source.map(match => {
    const matchId = String(match?.matchid ?? '');
    const matchTime = Number(match?.matchtime ?? 0);
    const rounds = Array.isArray(match?.roundstatsall) ? match.roundstatsall : [];
    const demoUrl = rounds.map(round => round?.map).find(isValveReplayUrl) ?? null;
    return { matchId, matchTime, demoUrl };
  }).filter(match => /^\d{1,20}$/.test(match.matchId)
    && Number.isSafeInteger(match.matchTime)
    && match.matchTime > 0
    && match.matchTime <= nowSeconds + 300);

  const recent = valid.filter(match => match.matchTime >= nowSeconds - 14 * 86400);
  const downloadable = recent.filter(match => match.demoUrl);
  const pending = downloadable.filter(match => !processed.has(match.matchId)).sort((a, b) => b.matchTime - a.matchTime);
  const processedMatches = downloadable.filter(match => processed.has(match.matchId)).length;
  const diagnostic = source.length === 0 ? 'no_history'
    : recent.length === 0 ? 'no_recent_matches'
      : downloadable.length === 0 ? 'no_replays'
        : pending.length === 0 ? 'already_synced' : null;

  return {
    availableMatches: source.length,
    recentMatches: recent.length,
    demoMatches: downloadable.length,
    processedMatches,
    diagnostic,
    pending,
  };
}

module.exports = { isValveReplayUrl, summarizeValveMatchHistory };
