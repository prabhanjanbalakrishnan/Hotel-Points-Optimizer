import { describeReach } from '../utils/exploreLogic.js'
import './ExploreDestinationCard.css'

const MAX_REACH = 3

const LEVEL_LABELS = { now: 'Within reach now', save: 'Within reach with some saving' }

const plural = (n) => `${n} night${n === 1 ? '' : 's'}`

/** One program's line, e.g. "about 12,000 more points for 3 nights". */
function programLine(p, stayNights) {
  if (p.level === 'now') return `covers ${plural(stayNights)}`
  if (p.level === 'save') {
    // Round up to the nearest 1,000: a precise-looking figure would overstate
    // how exact the points ranges are.
    const more = Math.ceil(p.shortfall / 1000) * 1000
    return `about ${more.toLocaleString()} more points for ${plural(stayNights)}`
  }
  return describeReach(p.summary)
}

/**
 * `reach` is null when the user has no funded programs (nothing to say), else
 * `{ programs, level }` from exploreLogic.makeReach: the programs whose points
 * work at this destination, best first, and the destination's best level.
 */
export default function ExploreDestinationCard({
  destination,
  chainHints,
  reach = null,
  stayNights,
  onChoose,
  unit = 'mi',
}) {
  const shown = reach ? reach.programs.filter((p) => p.level !== 'far').slice(0, MAX_REACH) : []
  return (
    <div className="explore-destination-card">
      <div className="explore-destination-card__main">
        <span className="explore-destination-card__name">{destination.name}</span>
        <span className="explore-destination-card__distance">
          ~{destination.distanceValue.toLocaleString()} {unit}
        </span>
      </div>
      {chainHints.length > 0 && (
        <p className="explore-destination-card__chains">
          {chainHints.map((h) => `${h.name} (${h.presence})`).join(' · ')}
        </p>
      )}
      {reach && shown.length > 0 && (
        <div className={`explore-destination-card__reach explore-destination-card__reach--${reach.level}`}>
          {LEVEL_LABELS[reach.level] && (
            <span className="explore-destination-card__badge">{LEVEL_LABELS[reach.level]}</span>
          )}
          <ul aria-label="Your points that work here">
            {shown.map((p) => (
              <li key={p.name}>
                <strong>{p.name}</strong> · {programLine(p, stayNights)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {reach && shown.length === 0 && (
        <p className="explore-destination-card__no-reach">
          {reach.programs.length > 0
            ? `Your points work here but are a long way from ${plural(stayNights)}.`
            : 'Your points have little reach here.'}
        </p>
      )}
      <button
        type="button"
        className="explore-destination-card__choose"
        onClick={() => onChoose(destination.name)}
      >
        Choose this destination →
      </button>
    </div>
  )
}
