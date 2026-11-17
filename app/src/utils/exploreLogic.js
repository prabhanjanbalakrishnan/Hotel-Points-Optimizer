import { summarizeMembership, formatNights, REFERENCE_TIER } from './verdictLogic.js'
import { resolveDestination, PRESENCE_RANK, formatCurrency } from './pointsLogic.js'
import { transferIn } from './cardLogic.js'

// A program only counts as "working" at a destination when it has real hotels
// there. Limited presence and "no rating" don't qualify, even with a big
// balance -- same reasoning as the Results verdict, where presence decides first.
const WORKS = new Set(['Strong', 'Growing'])

/**
 * "A little more saving" means the balance is already at least this share of
 * what the stay costs. Below it the trip is a long way off, and listing it as
 * "within reach" would be wishful.
 */
export const SAVE_UP_FLOOR = 0.5

/** Stay lengths Explore lets the user measure against. */
export const STAY_OPTIONS = [2, 3, 4, 5, 7]
export const DEFAULT_STAY = 3

// Best level first. 'other' = the program works there but we can't say how far
// it goes (cashback currencies have no per-night cost); 'far' = too short to
// call it saving up; 'none' = no program of theirs works there.
const LEVEL_RANK = { now: 0, save: 1, other: 2, far: 3, none: 4 }

const coverage = (summary) =>
  summary.nightsCovered ? (summary.nightsCovered.min + summary.nightsCovered.max) / 2 : -1

/** "about 2–4 nights" for points chains, "worth ₹1,200" for cashback chains. */
export function describeReach(summary) {
  if (summary.cashValue !== null) return `worth ${formatCurrency(summary.cashValue, summary.currency)}`
  return formatNights(summary.nightsCovered)
}

/**
 * The programs the user holds something in, for Explore: own balance plus any
 * card points that transfer in (the same "if you move everything here" figure
 * the Results page uses). Programs with nothing to spend, and Oberoi (no points
 * at all), are left out. Nights are per room; Explore has no trip dates.
 */
export function pointsHolders({ memberships, chains, bankPoints, cards }) {
  const chainsById = Object.fromEntries(chains.map((c) => [c.id, c]))
  const holders = []
  for (const membership of memberships) {
    const chain = chainsById[membership.chainId]
    if (!chain) continue
    const { sources, total } = transferIn(chain.id, bankPoints, cards)
    const summary = summarizeMembership({
      chain,
      membership,
      resolved: null,
      nights: null,
      rooms: 1,
      transferPoints: total,
    })
    if (!summary.nightsCovered && summary.cashValue === null) continue
    const own = membership.balance > 0 ? membership.balance : 0
    holders.push({
      chain,
      membership,
      balance: own + total,
      transferPoints: total,
      transferSources: sources,
      summary,
    })
  }
  return holders
}

/**
 * Where one program's balance stands against a stay of `stayNights` nights at
 * REFERENCE_TIER, for one room: `{ level, need, shortfall }`.
 *
 * `need` is the points to *surely* cover the stay (the dearest end of the
 * chain's range, times nights), so "within reach now" never over-promises.
 *   now   -- balance >= need
 *   save  -- balance is at least SAVE_UP_FLOOR of need; `shortfall` is the gap
 *   far   -- further off than that
 *   other -- a cashback program: has value, but no per-night cost to compare
 */
export function stayStatus(holder, stayNights) {
  if (holder.chain.programType !== 'redemption-chart') {
    return { level: 'other', need: null, shortfall: 0 }
  }
  const range = holder.chain.redemptionGuidance.pointsPerNightByTier[REFERENCE_TIER]
  const need = range.max * stayNights
  if (holder.balance >= need) return { level: 'now', need, shortfall: 0 }
  const shortfall = need - holder.balance
  return { level: holder.balance >= need * SAVE_UP_FLOOR ? 'save' : 'far', need, shortfall }
}

/**
 * Builds `reachFor(destinationName)`: the user's funded programs that work
 * there, best first, each `{ name, presence, summary, level, shortfall }`,
 * plus the destination's overall `level` (its best program's).
 *
 * Only presence varies by destination -- points-per-night ranges are per chain
 * in this app, so how far a balance goes is identical everywhere. That is why
 * this answers "where do my points work and how close am I", not "what do
 * hotels there cost".
 *
 * Cached by destination name: Explore renders ~400 cards.
 */
export function makeReach(holders, stayNights) {
  const statuses = new Map(holders.map((h) => [h, stayStatus(h, stayNights)]))
  const cache = new Map()
  return (destinationName) => {
    if (cache.has(destinationName)) return cache.get(destinationName)
    const resolved = resolveDestination(destinationName)
    const programs = []
    for (const h of holders) {
      const summary = summarizeMembership({
        chain: h.chain,
        membership: h.membership,
        resolved,
        nights: null,
        rooms: 1,
        transferPoints: h.transferPoints,
      })
      if (!WORKS.has(summary.presence)) continue
      const { level, shortfall } = statuses.get(h)
      programs.push({ name: h.chain.name, presence: summary.presence, summary, level, shortfall })
    }
    // A program that gets you there now beats a stronger-presence one that
    // doesn't; then presence; then how far the balance goes.
    programs.sort(
      (a, b) =>
        LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
        PRESENCE_RANK[a.presence] - PRESENCE_RANK[b.presence] ||
        coverage(b.summary) - coverage(a.summary),
    )
    const result = { programs, level: programs[0]?.level ?? 'none' }
    cache.set(destinationName, result)
    return result
  }
}

/**
 * Orders destinations by how reachable they are: level first, then the best
 * program's presence, then its coverage. The sort is stable, so ties keep the
 * incoming order -- nearest first.
 */
export function sortByReach(items, reachFor) {
  const key = (d) => {
    const { programs, level } = reachFor(d.name)
    const best = programs[0]
    return best
      ? [LEVEL_RANK[level], PRESENCE_RANK[best.presence], -coverage(best.summary)]
      : [LEVEL_RANK.none, 0, 0]
  }
  return items
    .map((d) => ({ d, k: key(d) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map((x) => x.d)
}

/** Which destinations a view keeps: everything, only "now", or only "save". */
export function matchesView(view, level) {
  if (view === 'now') return level === 'now'
  if (view === 'save') return level === 'save'
  return true
}
