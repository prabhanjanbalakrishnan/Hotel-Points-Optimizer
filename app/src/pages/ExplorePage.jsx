import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useOptimizer } from '../context/OptimizerContext.jsx'
import destinationsUS from '../data/destinations.json'
import destinationsIndia from '../data/destinationsIndia.json'
import destinationsInternational from '../data/destinationsInternational.json'
import { US_CITIES } from '../data/usCitiesMajor.js'
import { INDIA_CITIES } from '../data/indiaCities.js'
import { INTERNATIONAL_CITIES } from '../data/internationalCities.js'
import chainsData from '../data/chains.json'
import creditCards from '../data/creditCards.json'
import {
  classifyDestinations,
  findCity,
  preparePlaces,
  haversineMiles,
  haversineKm,
  LOCAL_RADIUS_MILES,
  LOCAL_RADIUS_KM,
} from '../utils/distance.js'
import { resolveDestination, presenceFor } from '../utils/pointsLogic.js'
import {
  pointsHolders,
  makeReach,
  sortByReach,
  matchesView,
  DEFAULT_STAY,
} from '../utils/exploreLogic.js'
import CityPicker from '../components/CityPicker.jsx'
import ExploreDestinationCard from '../components/ExploreDestinationCard.jsx'
import PointsReachPanel from '../components/PointsReachPanel.jsx'
import './ExplorePage.css'

// Each home market ranks against up to three destination lists: its own
// "domestic" list (with a local/flight split, since a same-country trip can
// genuinely be a quick drive), plus flat, distance-sorted sections for the
// other two lists (always effectively "a flight" regardless of the exact
// number, so no local/flight split there). International hometowns have no
// domestic list of their own -- see CLAUDE.md "Explore destinations".
const MARKETS = {
  US: {
    home: { distanceFn: haversineMiles, unit: 'mi', places: preparePlaces(US_CITIES) },
    domestic: {
      label: 'Domestic Destinations',
      list: destinationsUS.destinations,
      radius: LOCAL_RADIUS_MILES,
      radiusLabel: `${LOCAL_RADIUS_MILES} miles, about a 4-hour drive`,
    },
    sections: [
      { label: 'Indian Destinations', list: destinationsIndia.destinations },
      { label: 'International Destinations', list: destinationsInternational.destinations },
    ],
  },
  India: {
    home: { distanceFn: haversineKm, unit: 'km', places: preparePlaces(INDIA_CITIES) },
    domestic: {
      label: 'Domestic Destinations',
      list: destinationsIndia.destinations,
      radius: LOCAL_RADIUS_KM,
      radiusLabel: `${LOCAL_RADIUS_KM} km -- actual drive time varies a lot with traffic and road conditions`,
    },
    sections: [
      { label: 'US Destinations', list: destinationsUS.destinations },
      { label: 'International Destinations', list: destinationsInternational.destinations },
    ],
  },
  International: {
    home: { distanceFn: haversineKm, unit: 'km', places: preparePlaces(INTERNATIONAL_CITIES) },
    domestic: null,
    sections: [
      { label: 'US Destinations', list: destinationsUS.destinations },
      { label: 'Indian Destinations', list: destinationsIndia.destinations },
      { label: 'International Destinations', list: destinationsInternational.destinations },
    ],
  },
}

/**
 * Distance-sorted, non-local-split view of a destination list -- reuses
 * classifyDestinations' distance math and its "don't recommend the user's
 * own city back to them" filter, radius: 0 just means nothing can land in
 * `local` (the >2 self-match filter already guarantees the smallest
 * surviving distance is 3), so `flight` ends up holding everything, sorted
 * nearest-first.
 */
function sortedByDistance(home, list, distanceFn) {
  return classifyDestinations(home, list, { radius: 0, distanceFn }).flight
}

export default function ExplorePage() {
  const { state, dispatch } = useOptimizer()
  const navigate = useNavigate()

  // Local to this page, never saved: they're how the user is looking at the list.
  const [stayNights, setStayNights] = useState(DEFAULT_STAY)
  const [view, setView] = useState('all')
  const [sort, setSort] = useState('distance')

  const market = MARKETS[state.homeMarket]
  const home = useMemo(() => (market ? findCity(state.homeCity, market.home.places) : null), [
    market,
    state.homeCity,
  ])

  const domesticSplit = useMemo(() => {
    if (!market?.domestic || !home) return null
    return classifyDestinations(home, market.domestic.list, {
      radius: market.domestic.radius,
      distanceFn: market.home.distanceFn,
    })
  }, [market, home])

  const otherSections = useMemo(() => {
    if (!market || !home) return []
    return market.sections.map((s) => ({
      label: s.label,
      items: sortedByDistance(home, s.list, market.home.distanceFn),
    }))
  }, [market, home])

  const holders = useMemo(
    () =>
      pointsHolders({
        memberships: state.memberships,
        chains: chainsData.chains,
        bankPoints: state.bankPoints,
        cards: creditCards.cards,
      }),
    [state.memberships, state.bankPoints],
  )
  const reachFor = useMemo(() => makeReach(holders, stayNights), [holders, stayNights])
  const hasPoints = holders.length > 0

  // Filter and order a section's destinations by how reachable they are. With
  // no funded programs this is the identity, so Explore is unchanged for
  // someone who hasn't entered points.
  const prepare = (items) => {
    if (!hasPoints) return items
    const ordered = sort === 'reach' ? sortByReach(items, reachFor) : items
    return ordered.filter((d) => matchesView(view, reachFor(d.name).level))
  }

  // Same lookup the Results page ranks by (presenceFor in pointsLogic.js), so
  // a destination's hints here always agree with its results there.
  const chainHintsFor = (destinationName) => {
    const resolved = resolveDestination(destinationName)
    return state.memberships
      .map((m) => chainsData.chains.find((c) => c.id === m.chainId))
      .filter(Boolean)
      .map((c) => ({ name: c.name, presence: presenceFor(c, resolved)?.level }))
      .filter((h) => h.presence)
  }

  const handleChoose = (destinationName) => {
    dispatch({ type: 'SET_DESTINATION', destination: destinationName })
    navigate('/destination')
  }

  const renderGrid = (rawItems) => {
    const items = prepare(rawItems)
    if (rawItems.length > 0 && items.length === 0) {
      return (
        <p className="explore-page__empty">
          None of these match that view yet. Try a shorter stay or "All destinations".
        </p>
      )
    }
    return (
      <div className="explore-page__grid">
        {items.map((d) => (
          <ExploreDestinationCard
            key={d.name}
            destination={d}
            chainHints={chainHintsFor(d.name)}
            reach={hasPoints ? reachFor(d.name) : null}
            stayNights={stayNights}
            onChoose={handleChoose}
            unit={market.home.unit}
          />
        ))}
      </div>
    )
  }

  return (
    <section className="explore-page">
      <h2>Explore destinations</h2>
      <p className="explore-page__subtitle">
        Tell us your hometown and we'll sort popular destinations into a quick local getaway vs.
        farther-flung trips, split by region.
      </p>

      <label className="explore-page__home-select">
        Hometown
        <CityPicker
          value={state.homeCity}
          placeholder="e.g. Chicago, Mumbai, Paris…"
          onSelect={({ label, group }) =>
            dispatch({ type: 'CHOOSE_HOME_CITY', homeMarket: group, homeCity: label })
          }
        />
      </label>

      {!state.homeCity && (
        <p className="explore-page__hint">
          Pick your hometown from the dropdown to see nearby vs. far-flung destinations.
        </p>
      )}

      {market && home && (
        <>
          <p className="explore-page__disclaimer">
            Distances are straight-line estimates from {home.name}, {home.state}, not real driving
            directions — a rough guide, not turn-by-turn.
            {market.domestic && (
              <> "Local" means roughly within {market.domestic.radiusLabel}.</>
            )}
          </p>

          <PointsReachPanel
            holders={holders}
            hasMemberships={state.memberships.length > 0}
            stayNights={stayNights}
            onStay={setStayNights}
            view={view}
            onView={setView}
            sort={sort}
            onSort={setSort}
          />

          {market.domestic && domesticSplit && (
            <div className="explore-page__section">
              <h3>{market.domestic.label}</h3>
              <div className="explore-page__subsection">
                <h4>🚗 Local — worth a drive</h4>
                {domesticSplit.local.length === 0 && (
                  <p className="explore-page__empty">
                    Nothing nearby on our list — try one worth flying to.
                  </p>
                )}
                {domesticSplit.local.length > 0 && renderGrid(domesticSplit.local)}
              </div>
              <div className="explore-page__subsection">
                <h4>✈️ Worth flying to</h4>
                {renderGrid(domesticSplit.flight)}
              </div>
            </div>
          )}

          {otherSections.map((s) => (
            <div className="explore-page__section" key={s.label}>
              <h3>{s.label}</h3>
              {s.items.length === 0 ? (
                <p className="explore-page__empty">Nothing on our list yet.</p>
              ) : (
                renderGrid(s.items)
              )}
            </div>
          ))}
        </>
      )}

      <button type="button" className="explore-page__back" onClick={() => navigate('/destination')}>
        Back
      </button>
    </section>
  )
}
