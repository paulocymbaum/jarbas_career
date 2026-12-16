/** Per-profile relevance scoring: how well a posting fits each CV profile. */

export function scoreForProfile(job, keywords) {
  const hay = `${job.title} ${job.tags.join(" ")} ${job.locationTags}`.toLowerCase();
  let hits = 0;
  for (const k of keywords) if (hay.includes(k)) hits++;
  if (hits === 0) return 0;
  return Math.min(60, 25 + hits * 12);
}

export function setProfileKeywords() {
  /* placeholder for future per-profile weighting */
}
