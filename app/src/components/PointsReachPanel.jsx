import { Link } from 'react-router-dom'
import { describeReach, stayStatus, STAY_OPTIONS } from '../utils/exploreLogic.js'
import { REFERENCE_TIER } from '../utils/verdictLogic.js'
import './PointsReachPanel.css'

const plural = (n) => `${n} night${n === 1 ? '' : 's'}`

function holderLine(holder, stayNights) {
  const { level, shortfall } = stayStatus(holder, stayNights)
  if (level === 'now') return `covers ${plural(stayNights)}`
  if (level === 'save') {
    return `about ${(Math.ceil(shortfall / 1000) * 1000).toLocaleString()} more points to cover ${plural(stayNights)}`
  }
  if (level === 'far') return `a long way from ${plural(stayNights)}`
  return 'no per-night cost to compare'
}

/**
 * Sits above the destinations on Explore when the user has points. It states
 * what their balances amount to, lets them pick the stay length they're
 * measuring against, and filters/sorts the destination lists below by how
 * reachable each one is. Everything it says comes from exploreLogic, which in
 * turn reuses the Results page's math, so the two pages can't disagree.
 */
export default function PointsReachPanel({
  holders,
  hasMemberships,
  stayNights,
  onStay,
  view,
  onView,
  sort,
  onSort,
}) {
  if (holders.length === 0) {
    return (
      <p className="explore-page__hint">
        {hasMemberships ? 'Add a points balance' : 'Add your programs and points balances'} on the{' '}
        <Link to="/memberships">Memberships page</Link> and Explore will show which of these
        destinations your points can reach.
      </p>
    )
  }

  return (
    <section className="points-reach" aria-labelledby="points-reach-title">
      <h3 id="points-reach-title">Your points</h3>
      <ul className="points-reach__holders">
        {holders.map((h) => (
          <li key={h.membership.id}>
            <strong>{h.chain.name}</strong>
            <span>
              {describeReach(h.summary)}
              {h.summary.cashValue === null && ` at ${REFERENCE_TIER}`} · {holderLine(h, stayNights)}
              {h.transferPoints > 0 && ` (includes ${h.transferPoints.toLocaleString()} from your cards)`}
            </span>
          </li>
        ))}
      </ul>

      <div className="points-reach__controls">
        <label>
          Stay length
          <select value={stayNights} onChange={(e) => onStay(Number(e.target.value))}>
            {STAY_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {plural(n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Show
          <select value={view} onChange={(e) => onView(e.target.value)}>
            <option value="all">All destinations</option>
            <option value="now">Within reach now</option>
            <option value="save">Within reach with some saving</option>
          </select>
        </label>
        <label>
          Order by
          <select value={sort} onChange={(e) => onSort(e.target.value)}>
            <option value="distance">Nearest first</option>
            <option value="reach">Best for my points</option>
          </select>
        </label>
      </div>

      <p className="points-reach__note">
        <strong>Within reach now</strong> means a program you hold has hotels there and enough
        points for the stay. <strong>With some saving</strong> means you already hold at least half
        of what it takes; the card says how many more points to go. Measured at {REFERENCE_TIER}{' '}
        level, one room, using each program's dearest typical rate so "within reach" isn't
        optimistic. Point costs are the same wherever you go in this app, so what changes between
        destinations is whether your programs have hotels there, not the price. Card points count
        in full for each program they transfer to but can only be spent once.
      </p>
    </section>
  )
}
