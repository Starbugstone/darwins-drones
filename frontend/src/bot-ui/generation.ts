/** Matches the two equal quotas in evolution.rs. The first generation of a new bot has no parents. */
export function generationMix(population: number, hasParents: boolean) {
  const kept = hasParents ? Math.max(1, Math.floor((population + 10) / 20)) : 0
  const fresh = hasParents ? kept : population
  return { kept, variants: population - kept - fresh, fresh }
}
