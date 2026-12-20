/**
 * 校验是否为有效的 WGS84/GCJ02 经纬度（排除空值、NaN、越界及默认 0,0）
 */
export function isValidCoord(lat?: number | null, lng?: number | null): boolean {
  const la = Number(lat)
  const ln = Number(lng)
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false
  if (la < -90 || la > 90 || ln < -180 || ln > 180) return false
  return la !== 0 || ln !== 0
}

/**
 * Haversine 公式计算两点间直线距离（单位：km）
 */
export function calcDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/**
 * 格式化距离展示文案
 */
export function formatDistance(km: number | null | undefined): string {
  if (km == null || !Number.isFinite(km) || km < 0) return ''
  if (km < 0.1) return '<100m'
  if (km < 1) return `${Math.round(km * 1000)}m`
  return `${km.toFixed(1)}km`
}
