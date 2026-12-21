import { Car, CarPickupStop, Registration } from '@/types/hiking'
import { calcDistanceKm, isValidCoord } from '@/utils/geo'
import { openLocationWithGuard } from '@/utils/systemOverlay'

export interface OccupiedCarStop {
  stop: CarPickupStop
  stopIndex: number
  passengers: Registration[]
  totalPeople: number
}

export function createPickupStopDraft(partial?: Partial<CarPickupStop>): CarPickupStop {
  const rand = Math.random().toString(36).slice(2, 6)
  return {
    stop_id: partial?.stop_id || `stop_${Date.now()}_${rand}`,
    name: partial?.name || '',
    address: partial?.address || '',
    lat: Number(partial?.lat || 0) || 0,
    lng: Number(partial?.lng || 0) || 0,
    pickup_time: partial?.pickup_time || '',
  }
}

export function getCarPickupStops(
  car: Pick<
    Car,
    'pickup_stops' | 'departure_area' | 'departure_lat' | 'departure_lng' | 'departure_time'
  >,
): CarPickupStop[] {
  if (Array.isArray(car.pickup_stops) && car.pickup_stops.length > 0) {
    return car.pickup_stops.map((s, idx) => ({
      stop_id: String(s.stop_id || `stop_${idx + 1}`),
      name: String(s.name || '').trim() || `上车点 ${idx + 1}`,
      address: String(s.address || '').trim(),
      lat: Number(s.lat || 0) || 0,
      lng: Number(s.lng || 0) || 0,
      pickup_time: String(s.pickup_time || '').trim(),
    }))
  }
  return [
    {
      stop_id: 'stop_primary',
      name: String(car.departure_area || '出发点').trim() || '出发点',
      address: '',
      lat: Number(car.departure_lat || 0) || 0,
      lng: Number(car.departure_lng || 0) || 0,
      pickup_time: String(car.departure_time || '').trim(),
    },
  ]
}

export function findNearestStopId(
  stops: CarPickupStop[],
  lat?: number,
  lng?: number,
): string {
  if (!stops || stops.length === 0) return ''
  if (!isValidCoord(lat, lng)) return stops[0].stop_id
  let bestId = stops[0].stop_id
  let bestDist = Infinity
  for (const s of stops) {
    if (!isValidCoord(s.lat, s.lng)) continue
    const d = calcDistanceKm(lat!, lng!, s.lat, s.lng)
    if (d < bestDist) {
      bestDist = d
      bestId = s.stop_id
    }
  }
  return bestId
}

export function resolvePassengerAgreedStop(
  reg: Registration,
  car?: Car | null,
): CarPickupStop | null {
  if (car) {
    const stops = getCarPickupStops(car)
    if (reg.assigned_stop_id) {
      const matched = stops.find((s) => s.stop_id === reg.assigned_stop_id)
      if (matched) return matched
    }
    if (stops.length > 0) return stops[0]
  }
  if (reg.pickup_point || isValidCoord(reg.pickup_lat, reg.pickup_lng)) {
    return {
      stop_id: reg.assigned_stop_id || 'stop_custom',
      name: reg.pickup_point || '约定上车点',
      address: '',
      lat: Number(reg.pickup_lat || 0) || 0,
      lng: Number(reg.pickup_lng || 0) || 0,
      pickup_time: '',
    }
  }
  return null
}

export function getPassengerCountByStop(car?: Car | null): Record<string, number> {
  const counts: Record<string, number> = {}
  if (!car) return counts
  const stops = getCarPickupStops(car)
  const validIds = new Set(stops.map((s) => s.stop_id))
  const fallbackId = stops[0]?.stop_id || ''
  for (const p of car.passengers || []) {
    const sid = p.assigned_stop_id && validIds.has(p.assigned_stop_id) ? p.assigned_stop_id : fallbackId
    if (!sid) continue
    counts[sid] = (counts[sid] || 0) + Number(p.party_size || 1)
  }
  return counts
}

export function getOccupiedCarStops(car: Car): OccupiedCarStop[] {
  const stops = getCarPickupStops(car)
  const stopIds = new Set(stops.map((s) => s.stop_id))
  const fallbackId = stops[0]?.stop_id || ''
  const bucket = new Map<string, Registration[]>()
  for (const p of car.passengers || []) {
    const targetId =
      p.assigned_stop_id && stopIds.has(p.assigned_stop_id) ? p.assigned_stop_id : fallbackId
    if (!targetId) continue
    if (!bucket.has(targetId)) bucket.set(targetId, [])
    bucket.get(targetId)!.push(p)
  }

  const result: OccupiedCarStop[] = []
  stops.forEach((stop, stopIndex) => {
    const passengers = bucket.get(stop.stop_id) || []
    if (passengers.length === 0) return
    const totalPeople = passengers.reduce((sum, p) => sum + Number(p.party_size || 1), 0)
    result.push({ stop, stopIndex, passengers, totalPeople })
  })
  return result
}

export function openNativeNavigation(target: {
  lat?: number
  lng?: number
  name: string
  address?: string
}): void {
  if (!isValidCoord(target.lat, target.lng)) {
    uni.showToast({ title: '该地点暂无地图坐标，请联系车主确认', icon: 'none' })
    return
  }
  openLocationWithGuard({
    latitude: Number(target.lat),
    longitude: Number(target.lng),
    name: target.name || '约定地点',
    address: target.address || target.name || '',
    scale: 16,
  })
}
