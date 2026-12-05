export function toMillis(createdAt) {
  if (createdAt == null) return null;
  if (typeof createdAt.toMillis === "function") return createdAt.toMillis();
  if (typeof createdAt.seconds === "number") return createdAt.seconds * 1000;
  if (createdAt instanceof Date) return createdAt.getTime();
  if (typeof createdAt === "number" && Number.isFinite(createdAt)) return createdAt;
  return null;
}

export function getAgeMinutes(createdAt, now = Date.now()) {
  const ms = toMillis(createdAt);
  if (ms === null) return 0;
  return Math.max(0, (now - ms) / 60000);
}

export function getFreshness(ageMinutes) {
  return Math.max(0, 1 - ageMinutes / 120);
}

export function getTrustScore(report, now = Date.now()) {
  const confirms = Math.max(0, Number(report?.confirms) || 0);
  const disputes = Math.max(0, Number(report?.disputes) || 0);
  const age = getAgeMinutes(report?.createdAt, now);
  const fresh = getFreshness(age);
  return ((confirms + 1) / (confirms + disputes + 2)) * fresh;
}

export function getConfidenceLabel(score, confirms = 0) {
  const count = Math.max(0, Number(confirms) || 0);
  if (score > 0.6 && count >= 3) return "High";
  if (score >= 0.3) return "Medium";
  return "Low";
}

export function sortReportsByNewest(reports, now = Date.now()) {
  return [...reports].sort((a, b) => {
    const msA = toMillis(a?.createdAt) ?? now;
    const msB = toMillis(b?.createdAt) ?? now;
    return msB - msA;
  });
}

export function rankBestOptions(reports, now = Date.now()) {
  const sorted = sortReportsByNewest(reports, now);
  const groups = new Map();

  for (const report of sorted) {
    const mode = report?.parsed?.mode || "other";
    if (!groups.has(mode)) {
      groups.set(mode, []);
    }
    groups.get(mode).push(report);
  }

  const ranked = [];

  for (const [mode, items] of groups.entries()) {
    let bestReport = items[0];
    let bestScore = getTrustScore(items[0], now);

    for (let i = 1; i < items.length; i += 1) {
      const score = getTrustScore(items[i], now);
      if (score > bestScore) {
        bestScore = score;
        bestReport = items[i];
      }
    }

    let latestWaitMinutes = null;
    for (const item of items) {
      const wait = item?.parsed?.waitMinutes;
      if (typeof wait === "number" && Number.isFinite(wait)) {
        latestWaitMinutes = wait;
        break;
      }
    }

    const confirms = Math.max(0, Number(bestReport?.confirms) || 0);
    const confidence = getConfidenceLabel(bestScore, confirms);
    const riderWord = confirms === 1 ? "rider" : "riders";
    const waitPart =
      latestWaitMinutes !== null ? ` wait ~${latestWaitMinutes} min` : "";
    const summary = `${confirms} ${riderWord} confirmed ${mode}${waitPart} (${confidence} confidence)`;

    ranked.push({
      mode,
      score: bestScore,
      confidence,
      confirms,
      waitMinutes: latestWaitMinutes,
      summary,
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, 3);
}

export function formatAge(createdAt, now = Date.now()) {
  const mins = Math.round(getAgeMinutes(createdAt, now));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
}
