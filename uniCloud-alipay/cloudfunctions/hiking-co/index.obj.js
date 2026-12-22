'use strict'

const {
  verifyToken,
  msgSecCheck,
  imgSecCheckBatch,
  isCloudFileId,
  resolveTempUrlMap,
  applyTempUrl,
  preserveCloudId,
} = require('wx-auth')

const db = uniCloud.database()
const cmd = db.command

const ACT_COL = 'hiking_activities'
const REG_COL = 'hiking_registrations'
const CAR_COL = 'hiking_cars'
const USER_COL = 'hiking_users'

const ACTIVE_REG_STATUSES = ['PENDING_APPROVAL', 'CONFIRMED', 'WAITLIST']

const SUMMARY_ACT_FIELDS = {
  creator_openid: true,
  creator_nickname: true,
  creator_avatar: true,
  title: true,
  start_time: true,
  deadline_time: true,
  meeting_point_name: true,
  meeting_address: true,
  meeting_lat: true,
  meeting_lng: true,
  max_participants: true,
  confirmed_count: true,
  need_approval: true,
  status: true,
  track_platform: true,
  track_ref: true,
  distance_km: true,
  elevation_m: true,
  duration_h: true,
  difficulty: true,
  cover_image: true,
  created_at: true,
  updated_at: true,
}

const SUMMARY_REG_FIELDS = {
  activity_id: true,
  user_openid: true,
  status: true,
  party_size: true,
  travel_mode: true,
  car_id: true,
  created_at: true,
}

const SUMMARY_CAR_FIELDS = {
  activity_id: true,
  registration_id: true,
  driver_nickname: true,
  total_passenger_seats: true,
  is_locked: true,
  status: true,
}

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const PLATFORM_SEARCH_LABELS = {
  '2BULU': '两步路',
  FOOOOOOT: '六只脚',
  OTHER: '其他',
}
const DIFFICULTY_SEARCH_LABELS = {
  EASY: '休闲',
  BEGINNER: '入门',
  INTERMEDIATE: '进阶',
  HARD: '硬核',
}

async function fetchAllDocs(buildQuery, batchSize = 500, maxDocs = 2000) {
  const out = []
  let offset = 0
  while (out.length < maxDocs) {
    const remaining = maxDocs - out.length
    const take = Math.min(batchSize, remaining)
    const res = await buildQuery().skip(offset).limit(take).get()
    const batch = (res && res.data) || []
    if (batch.length === 0) break
    out.push(...batch)
    if (batch.length < take) break
    offset += batch.length
  }
  return out
}

async function fetchAllByIn(
  colName,
  fieldName,
  ids,
  extraWhere = {},
  fieldProjection = null,
  chunkSize = 80,
) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))]
  if (uniqueIds.length === 0) return []
  const chunks = []
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    chunks.push(uniqueIds.slice(i, i + chunkSize))
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      fetchAllDocs(() => {
        let q = db
          .collection(colName)
          .where({ ...extraWhere, [fieldName]: cmd.in(chunk) })
          .orderBy('_id', 'asc')
        if (fieldProjection) q = q.field(fieldProjection)
        return q
      }),
    ),
  )
  return results.flat()
}

async function fetchUserJoinedActivityIds(openid) {
  const regs = await fetchAllDocs(
    () =>
      db
        .collection(REG_COL)
        .where({ user_openid: openid, status: cmd.in(ACTIVE_REG_STATUSES) })
        .field({ activity_id: true })
        .orderBy('updated_at', 'desc'),
    500,
    2000,
  )
  return [...new Set(regs.map((r) => r.activity_id).filter(Boolean))]
}

async function fetchJoinedActivitiesPage(joinedActIds, skip, limit) {
  if (!joinedActIds || joinedActIds.length === 0) {
    return { activities: [], hasMore: false, total: 0 }
  }
  if (joinedActIds.length <= 200) {
    const [pageRes, countRes] = await Promise.all([
      db
        .collection(ACT_COL)
        .where({ _id: cmd.in(joinedActIds) })
        .field(SUMMARY_ACT_FIELDS)
        .orderBy('start_time', 'desc')
        .skip(skip)
        .limit(limit + 1)
        .get(),
      db
        .collection(ACT_COL)
        .where({ _id: cmd.in(joinedActIds) })
        .count(),
    ])
    const raw = (pageRes && pageRes.data) || []
    const activities = raw.slice(0, limit)
    const total = Number(
      countRes && typeof countRes.total === 'number' ? countRes.total : raw.length,
    )
    return {
      activities,
      hasMore: raw.length > limit,
      total,
    }
  }
  const all = await fetchAllByIn(ACT_COL, '_id', joinedActIds, {}, SUMMARY_ACT_FIELDS)
  all.sort((a, b) => Number(b.start_time || 0) - Number(a.start_time || 0))
  return {
    activities: all.slice(skip, skip + limit),
    hasMore: skip + limit < all.length,
    total: all.length,
  }
}

function formatCstShortDateTime(ts) {
  const num = Number(ts)
  if (!Number.isFinite(num) || num <= 0) return ''
  const d = new Date(num + 8 * 3600 * 1000)
  const m = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  const w = WEEKDAY_LABELS[d.getUTCDay()]
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${m}月${day}日(${w}) ${hh}:${mm}`
}

function matchesSummarySearch(act, tokens) {
  if (!tokens || tokens.length === 0) return true
  const haystack = [
    act.title,
    act.meeting_point_name,
    act.meeting_address,
    act.creator_nickname,
    act.track_ref,
    PLATFORM_SEARCH_LABELS[act.track_platform] || '',
    DIFFICULTY_SEARCH_LABELS[act.difficulty] || '',
    formatCstShortDateTime(act.start_time),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return tokens.every((tok) => haystack.includes(tok))
}

function normalizePageSize(raw, fallback = 15, min = 5, max = 30) {
  const n = Math.floor(Number(raw) || fallback)
  return Math.min(max, Math.max(min, n))
}

function ok(data) {
  return { errCode: 0, data }
}

function fail(errCode, errMsg) {
  return { errCode, errMsg }
}

function unwrapDoc(res) {
  if (!res || !res.data) return null
  return Array.isArray(res.data) ? res.data[0] || null : res.data
}

async function safeDeleteCloudFiles(fileList) {
  const targets = [...new Set((fileList || []).filter(isCloudFileId))]
  if (targets.length === 0) return
  try {
    await uniCloud.deleteFile({ fileList: targets })
  } catch (err) {
    console.warn('[hiking-co] deleteFile ignored:', err && err.message)
  }
}

const DEFAULT_NICKNAME_RE = /^山友_[A-Z0-9]{4}$/

async function getUserSnapshot(openid) {
  const res = await db.collection(USER_COL).where({ openid }).limit(1).get()
  const doc = res.data && res.data[0]
  return {
    openid,
    nickname: (doc && doc.nickname) || '',
    avatar_url: (doc && doc.avatar_url) || '',
  }
}

function isUserProfileComplete(user) {
  if (!user) return false
  const avatar = String(user.avatar_url || '').trim()
  const nickname = String(user.nickname || '').trim()
  if (!avatar || !nickname) return false
  return !DEFAULT_NICKNAME_RE.test(nickname)
}

function calcDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function normalizePickupStops(rawStops, legacyFallback = {}) {
  const stops = []
  const seenIds = new Set()
  const list = Array.isArray(rawStops) ? rawStops : []

  if (list.length > 0) {
    if (list.length > 5) {
      throw new Error('最多只能设置 5 个上车点')
    }
    list.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return
      const name = String(raw.name || '').trim().slice(0, 50)
      const address = String(raw.address || '').trim().slice(0, 120)
      const lat = parseCoord(raw.lat)
      const lng = parseCoord(raw.lng)
      const pickupTime = String(raw.pickup_time || '').trim().slice(0, 20)
      if (!name) {
        throw new Error(`请填写第 ${idx + 1} 个上车点名称`)
      }
      if (!isValidCoord(lat, lng)) {
        throw new Error(`请在地图上选择第 ${idx + 1} 个上车点位置`)
      }
      let stopId = String(raw.stop_id || '').trim().slice(0, 60)
      if (!stopId || seenIds.has(stopId)) {
        stopId = `stop_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
      }
      seenIds.add(stopId)
      stops.push({
        stop_id: stopId,
        name,
        address,
        lat,
        lng,
        pickup_time: pickupTime,
      })
    })
  } else {
    const legacyName = String(legacyFallback.departure_area || '').trim().slice(0, 50)
    const legacyLat = parseCoord(legacyFallback.departure_lat)
    const legacyLng = parseCoord(legacyFallback.departure_lng)
    const legacyTime = String(legacyFallback.departure_time || '').trim().slice(0, 20)
    if (!legacyName) {
      throw new Error('请填写自驾出发区域/顺路上车点')
    }
    if (!isValidCoord(legacyLat, legacyLng)) {
      throw new Error('请在地图上选择自驾出发位置')
    }
    stops.push({
      stop_id: 'stop_primary',
      name: legacyName,
      address: '',
      lat: legacyLat,
      lng: legacyLng,
      pickup_time: legacyTime,
    })
  }

  if (stops.length === 0) {
    throw new Error('请至少设置 1 个上车点')
  }
  return stops
}

function getCarStops(carDoc) {
  if (carDoc && Array.isArray(carDoc.pickup_stops) && carDoc.pickup_stops.length > 0) {
    return carDoc.pickup_stops.map((s, idx) => ({
      stop_id: String(s.stop_id || `stop_${idx + 1}`),
      name: String(s.name || '').trim() || `上车点 ${idx + 1}`,
      address: String(s.address || '').trim(),
      lat: parseCoord(s.lat),
      lng: parseCoord(s.lng),
      pickup_time: String(s.pickup_time || '').trim(),
    }))
  }
  return [
    {
      stop_id: 'stop_primary',
      name: String((carDoc && carDoc.departure_area) || '出发点').trim() || '出发点',
      address: '',
      lat: parseCoord(carDoc && carDoc.departure_lat),
      lng: parseCoord(carDoc && carDoc.departure_lng),
      pickup_time: String((carDoc && carDoc.departure_time) || '').trim(),
    },
  ]
}

function findNearestStop(stops, lat, lng) {
  if (!stops || stops.length === 0) return null
  if (!isValidCoord(lat, lng)) return stops[0]
  let best = stops[0]
  let bestDist = Infinity
  for (const s of stops) {
    if (!isValidCoord(s.lat, s.lng)) continue
    const d = calcDistanceKm(lat, lng, s.lat, s.lng)
    if (d < bestDist) {
      bestDist = d
      best = s
    }
  }
  return best
}

function resolveCarStopChoice(carDoc, requestedStopId, passengerLat, passengerLng, allowAutoNearest) {
  const stops = getCarStops(carDoc)
  if (stops.length === 1) return stops[0]
  const cleanId = String(requestedStopId || '').trim()
  if (cleanId) {
    const hit = stops.find((s) => s.stop_id === cleanId)
    if (hit) return hit
  }
  if (allowAutoNearest) {
    return findNearestStop(stops, passengerLat, passengerLng)
  }
  throw new Error('请选择这辆车的具体上车点')
}

function buildCarDraftFromPayload(payload = {}) {
  const totalSeats = normalizePositiveInt(payload.total_passenger_seats, 0)
  if (!totalSeats || totalSeats < 1) {
    throw new Error('可载乘客座位数至少为 1')
  }
  const pickupStops = normalizePickupStops(payload.pickup_stops, {
    departure_area: payload.departure_area,
    departure_lat: payload.departure_lat,
    departure_lng: payload.departure_lng,
    departure_time: payload.departure_time,
  })
  const first = pickupStops[0]
  return {
    total_passenger_seats: totalSeats,
    departure_area: first.name,
    departure_lat: first.lat,
    departure_lng: first.lng,
    departure_time: first.pickup_time || '',
    pickup_stops: pickupStops,
    car_note: String(payload.car_note || '').trim().slice(0, 120),
  }
}

function normalizePositiveInt(val, fallback = 1) {
  const n = Math.floor(Number(val))
  if (!Number.isFinite(n) || n < 1) return fallback
  return n
}

function normalizeNonNegativeNumber(val, fallback = 0) {
  const n = Number(val)
  if (!Number.isFinite(n) || n < 0) return fallback
  return n
}

function parseCoord(val) {
  const n = Number(val)
  return Number.isFinite(n) ? n : 0
}

function isValidCoord(lat, lng) {
  const la = Number(lat)
  const ln = Number(lng)
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false
  if (la < -90 || la > 90 || ln < -180 || ln > 180) return false
  return la !== 0 || ln !== 0
}

function buildDetailPayload(activity, registrations, cars, viewerOpenid) {
  const activeRegs = registrations.filter((r) => ACTIVE_REG_STATUSES.includes(r.status))
  const confirmedRegs = activeRegs.filter((r) => r.status === 'CONFIRMED')
  const pendingRegs = activeRegs.filter((r) => r.status === 'PENDING_APPROVAL')
  const waitlistRegs = activeRegs
    .filter((r) => r.status === 'WAITLIST')
    .sort((a, b) => a.created_at - b.created_at)

  const activeCars = cars
    .filter((c) => c.status === 'ACTIVE')
    .sort((a, b) => a.created_at - b.created_at)

  const enrichedCars = activeCars.map((car) => {
    const passengers = confirmedRegs
      .filter((r) => r.travel_mode === 'RIDE' && r.car_id === car._id)
      .sort((a, b) => a.created_at - b.created_at)
    const computedOccupied = passengers.reduce((sum, p) => sum + Number(p.party_size || 1), 0)
    const totalSeats = Number(car.total_passenger_seats || 0)
    return {
      ...car,
      pickup_stops: getCarStops(car),
      occupied_seats: computedOccupied,
      remaining_seats: Math.max(0, totalSeats - computedOccupied),
      passengers,
    }
  })

  const carpoolPool = confirmedRegs
    .filter((r) => r.travel_mode === 'RIDE' && !r.car_id)
    .sort((a, b) => a.created_at - b.created_at)

  const otherRegs = confirmedRegs
    .filter((r) => r.travel_mode === 'DRIVE_SOLO' || r.travel_mode === 'SELF')
    .sort((a, b) => a.created_at - b.created_at)

  const confirmedCount = confirmedRegs.reduce((sum, r) => sum + Number(r.party_size || 1), 0)
  const myRegistration = viewerOpenid
    ? activeRegs.find((r) => r.user_openid === viewerOpenid) || null
    : null
  const myCar =
    viewerOpenid && myRegistration && myRegistration.travel_mode === 'DRIVE_SHARE'
      ? enrichedCars.find((c) => c.registration_id === myRegistration._id) || null
      : null

  const waitlistPosition =
    myRegistration && myRegistration.status === 'WAITLIST'
      ? waitlistRegs.findIndex((r) => r._id === myRegistration._id) + 1
      : 0

  return {
    activity: {
      ...activity,
      confirmed_count: confirmedCount,
    },
    cars: enrichedCars,
    carpool_pool: carpoolPool,
    other_regs: otherRegs,
    confirmed_regs: confirmedRegs,
    pending_regs: pendingRegs,
    waitlist_regs: waitlistRegs,
    my_registration: myRegistration,
    my_car: myCar,
    waitlist_position: waitlistPosition,
    is_creator: Boolean(viewerOpenid && activity.creator_openid === viewerOpenid),
  }
}

async function assembleResolvedDetailBundle(activity, regs, cars, viewerOpenid) {
  const rawGroupQrcode = String(activity.group_qrcode || '').trim()
  const hasGroupQrcode = Boolean(rawGroupQrcode)
  const isCreator = Boolean(viewerOpenid && activity.creator_openid === viewerOpenid)
  const isConfirmedMember = Boolean(
    viewerOpenid && regs.some((r) => r.user_openid === viewerOpenid && r.status === 'CONFIRMED'),
  )
  const canViewGroupQrcode = hasGroupQrcode && (isCreator || isConfirmedMember)

  // 批量把 cloud:// fileID 转为微信小程序可直接渲染的 https:// URL（支付宝云 env- 直转无额外请求）
  const urlMap = await resolveTempUrlMap([
    activity.cover_image,
    canViewGroupQrcode ? rawGroupQrcode : '',
    activity.creator_avatar,
    ...(activity.track_images || []),
    ...regs.map((r) => r.user_avatar),
    ...cars.map((c) => c.driver_avatar),
  ])

  const resolvedActivity = {
    ...activity,
    cover_image: applyTempUrl(activity.cover_image, urlMap),
    group_qrcode: canViewGroupQrcode ? applyTempUrl(rawGroupQrcode, urlMap) : '',
    has_group_qrcode: hasGroupQrcode,
    creator_avatar: applyTempUrl(activity.creator_avatar, urlMap),
    track_images: (activity.track_images || []).map((img) => applyTempUrl(img, urlMap)),
  }
  const resolvedRegs = regs.map((r) => ({
    ...r,
    user_avatar: applyTempUrl(r.user_avatar, urlMap),
  }))
  const resolvedCars = cars.map((c) => ({
    ...c,
    driver_avatar: applyTempUrl(c.driver_avatar, urlMap),
  }))

  return buildDetailPayload(resolvedActivity, resolvedRegs, resolvedCars, viewerOpenid)
}

async function loadActivityBundle(activityId, viewerOpenid) {
  const actRes = await db.collection(ACT_COL).doc(activityId).get()
  const activity = actRes.data && actRes.data[0]
  if (!activity) return null

  const [regRes, carRes] = await Promise.all([
    db.collection(REG_COL).where({ activity_id: activityId }).limit(500).get(),
    db.collection(CAR_COL).where({ activity_id: activityId }).limit(500).get(),
  ])

  const regs = regRes.data || []
  const cars = carRes.data || []
  return assembleResolvedDetailBundle(activity, regs, cars, viewerOpenid)
}

/**
 * 校验并整理活动表单字段
 */
function sanitizeActivityPayload(payload = {}) {
  const title = String(payload.title || '').trim().slice(0, 30)
  if (!title) throw new Error('请填写行程标题')

  const startTime = Number(payload.start_time)
  const deadlineTime = Number(payload.deadline_time)
  if (!Number.isFinite(startTime) || !Number.isFinite(deadlineTime)) {
    throw new Error('请选择行程集合时间与报名截止时间')
  }
  if (deadlineTime > startTime) {
    throw new Error('报名截止时间不能晚于集合时间')
  }

  const meetingPointName = String(payload.meeting_point_name || '').trim().slice(0, 60)
  if (!meetingPointName) throw new Error('请填写或选择集合地点')

  const maxParticipantsRaw = Number(payload.max_participants || 0)
  const maxParticipants =
    Number.isFinite(maxParticipantsRaw) && maxParticipantsRaw > 0
      ? Math.floor(maxParticipantsRaw)
      : 0

  const trackPlatform = ['2BULU', 'FOOOOOOT', 'OTHER'].includes(payload.track_platform)
    ? payload.track_platform
    : '2BULU'
  const difficulty = ['EASY', 'BEGINNER', 'INTERMEDIATE', 'HARD'].includes(payload.difficulty)
    ? payload.difficulty
    : 'BEGINNER'

  const trackImages = Array.isArray(payload.track_images)
    ? payload.track_images.filter((s) => typeof s === 'string' && s.trim()).slice(0, 3)
    : []

  return {
    title,
    start_time: startTime,
    deadline_time: deadlineTime,
    meeting_point_name: meetingPointName,
    meeting_address: String(payload.meeting_address || '').trim().slice(0, 120),
    meeting_lat: Number.isFinite(Number(payload.meeting_lat)) ? Number(payload.meeting_lat) : 0,
    meeting_lng: Number.isFinite(Number(payload.meeting_lng)) ? Number(payload.meeting_lng) : 0,
    max_participants: maxParticipants,
    need_approval: Boolean(payload.need_approval),
    track_platform: trackPlatform,
    track_ref: String(payload.track_ref || '').trim().slice(0, 300),
    distance_km: normalizeNonNegativeNumber(payload.distance_km, 0),
    elevation_m: Math.floor(normalizeNonNegativeNumber(payload.elevation_m, 0)),
    duration_h: normalizeNonNegativeNumber(payload.duration_h, 0),
    difficulty,
    cover_image: String(payload.cover_image || '').trim().slice(0, 500),
    group_qrcode: String(payload.group_qrcode || '').trim().slice(0, 500),
    track_images: trackImages,
    description: String(payload.description || '').trim().slice(0, 1000),
    extra_disclaimer: String(payload.extra_disclaimer || '').trim().slice(0, 500),
  }
}

/**
 * 事务内：按提交时间顺序自动递补满足剩余名额的候补记录（单条 doc 读写）
 */
async function promoteWaitlistInTx(transaction, activityId, activityDoc, candidateWaitlist, now) {
  let confirmedCount = Number(activityDoc.confirmed_count || 0)
  const maxParticipants = Number(activityDoc.max_participants || 0)
  const sorted = [...candidateWaitlist].sort((a, b) => a.created_at - b.created_at)
  const promoted = []

  for (const item of sorted) {
    const regSnap = await transaction.collection(REG_COL).doc(item._id).get()
    const regDoc = unwrapDoc(regSnap)
    if (!regDoc || regDoc.status !== 'WAITLIST') continue

    const size = Number(regDoc.party_size || 1)
    if (maxParticipants > 0 && confirmedCount + size > maxParticipants) {
      continue
    }

    if (activityDoc.need_approval) {
      await transaction.collection(REG_COL).doc(regDoc._id).update({
        status: 'PENDING_APPROVAL',
        driver_action_notice: '行程有空位释放，你的候补申请已转入「待发起人审核」',
        updated_at: now,
      })
      promoted.push({ id: regDoc._id, toStatus: 'PENDING_APPROVAL' })
      continue
    }

    confirmedCount += size
    await transaction.collection(REG_COL).doc(regDoc._id).update({
      status: 'CONFIRMED',
      car_id: null,
      assigned_stop_id: null,
      driver_action_notice:
        regDoc.travel_mode === 'RIDE'
          ? '已从候补队列自动转正！请尽快选择顺路车辆或等待车主捞人'
          : '已从候补队列自动转正！',
      updated_at: now,
    })

    if (regDoc.travel_mode === 'DRIVE_SHARE') {
      const carNote = regDoc._pending_car || {}
      const pendingStops = getCarStops(carNote)
      await transaction.collection(CAR_COL).add({
        activity_id: activityId,
        registration_id: regDoc._id,
        driver_openid: regDoc.user_openid,
        driver_nickname: regDoc.user_nickname,
        driver_avatar: regDoc.user_avatar || '',
        total_passenger_seats: normalizePositiveInt(carNote.total_passenger_seats, 3),
        occupied_seats: 0,
        departure_area: pendingStops[0].name,
        departure_lat: pendingStops[0].lat,
        departure_lng: pendingStops[0].lng,
        departure_time: pendingStops[0].pickup_time || '',
        pickup_stops: pendingStops,
        car_note: String(carNote.car_note || ''),
        is_locked: false,
        status: 'ACTIVE',
        created_at: now,
        updated_at: now,
      })
    }

    promoted.push({ id: regDoc._id, toStatus: 'CONFIRMED' })
  }

  return { confirmedCount, promoted }
}

async function buildActivitySummaries(activities, allRegs, allCars, openid) {
  if (!activities || activities.length === 0) return []

  const regsByActId = new Map()
  for (let i = 0; i < (allRegs || []).length; i += 1) {
    const r = allRegs[i]
    if (!r || !r.activity_id) continue
    let list = regsByActId.get(r.activity_id)
    if (!list) {
      list = []
      regsByActId.set(r.activity_id, list)
    }
    list.push(r)
  }

  const carsByActId = new Map()
  for (let i = 0; i < (allCars || []).length; i += 1) {
    const c = allCars[i]
    if (!c || !c.activity_id) continue
    let list = carsByActId.get(c.activity_id)
    if (!list) {
      list = []
      carsByActId.set(c.activity_id, list)
    }
    list.push(c)
  }

  const items = activities.map((act) => {
    const actRegs = regsByActId.get(act._id) || []
    const actCars = carsByActId.get(act._id) || []
    const confirmedRegs = []
    const waitlistRegs = []
    const occupiedByCarId = new Map()
    let confirmedCount = 0
    let pendingCount = 0
    let myReg = null

    for (let i = 0; i < actRegs.length; i += 1) {
      const r = actRegs[i]
      if (r.status === 'CONFIRMED') {
        confirmedRegs.push(r)
        const size = Number(r.party_size || 1)
        confirmedCount += size
        if (r.travel_mode === 'RIDE' && r.car_id) {
          occupiedByCarId.set(r.car_id, (occupiedByCarId.get(r.car_id) || 0) + size)
        }
      } else if (r.status === 'PENDING_APPROVAL') {
        pendingCount += 1
      } else if (r.status === 'WAITLIST') {
        waitlistRegs.push(r)
      }
      if (!myReg && r.user_openid === openid && ACTIVE_REG_STATUSES.includes(r.status)) {
        myReg = r
      }
    }

    const carById = new Map()
    const carByRegId = new Map()
    let availableSeats = 0
    for (let i = 0; i < actCars.length; i += 1) {
      const c = actCars[i]
      carById.set(c._id, c)
      if (c.registration_id) carByRegId.set(c.registration_id, c)
      if (!c.is_locked) {
        const occ = occupiedByCarId.get(c._id) || 0
        availableSeats += Math.max(0, Number(c.total_passenger_seats || 0) - occ)
      }
    }

    let myBadge = ''
    if (myReg) {
      if (myReg.status === 'PENDING_APPROVAL') {
        myBadge = '待审核'
      } else if (myReg.status === 'WAITLIST') {
        waitlistRegs.sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0))
        const pos = waitlistRegs.findIndex((r) => r._id === myReg._id) + 1
        myBadge = `候补第${pos}位`
      } else if (myReg.travel_mode === 'DRIVE_SHARE') {
        const myCar = carByRegId.get(myReg._id)
        if (myCar) {
          const occupied = occupiedByCarId.get(myCar._id) || 0
          const rem = Math.max(0, Number(myCar.total_passenger_seats || 0) - occupied)
          myBadge = myCar.is_locked ? '车主·已锁车' : `车主·余${rem}座`
        } else {
          myBadge = '自驾可搭车'
        }
      } else if (myReg.travel_mode === 'DRIVE_SOLO') {
        myBadge = '自驾不搭车'
      } else if (myReg.travel_mode === 'SELF') {
        myBadge = '自行前往'
      } else if (myReg.travel_mode === 'RIDE') {
        if (myReg.car_id) {
          const car = carById.get(myReg.car_id)
          myBadge = car ? `已上[${car.driver_nickname}]的车` : '已上车'
        } else {
          myBadge = '待搭车'
        }
      }
    }

    return {
      ...act,
      confirmed_count: confirmedCount,
      pending_count: pendingCount,
      waitlist_count: waitlistRegs.length,
      available_seats: availableSeats,
      my_badge: myBadge,
      my_status: myReg ? myReg.status : null,
      is_creator: act.creator_openid === openid,
    }
  })

  const listUrlMap = await resolveTempUrlMap(
    items.flatMap((a) => [a.cover_image, a.creator_avatar]),
  )
  return items.map((a) => ({
    ...a,
    description: '',
    extra_disclaimer: '',
    cover_image: applyTempUrl(a.cover_image, listUrlMap),
    group_qrcode: '',
    has_group_qrcode: false,
    creator_avatar: applyTempUrl(a.creator_avatar, listUrlMap),
    track_images: [],
  }))
}

module.exports = {
  async listMyActivitiesOverview(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')

    const pageSize = normalizePageSize(params.pageSize, 15, 5, 30)

    const [createdRes, createdCountRes, joinedActIds] = await Promise.all([
      db
        .collection(ACT_COL)
        .where({ creator_openid: openid })
        .field(SUMMARY_ACT_FIELDS)
        .orderBy('created_at', 'desc')
        .limit(pageSize + 1)
        .get(),
      db.collection(ACT_COL).where({ creator_openid: openid }).count(),
      fetchUserJoinedActivityIds(openid),
    ])

    const rawCreated = (createdRes && createdRes.data) || []
    const createdHasMore = rawCreated.length > pageSize
    const createdActivities = rawCreated.slice(0, pageSize)
    const createdTotal = Number(
      createdCountRes && typeof createdCountRes.total === 'number'
        ? createdCountRes.total
        : createdActivities.length,
    )

    const joinedPage = await fetchJoinedActivitiesPage(joinedActIds, 0, pageSize)
    const joinedActivities = joinedPage.activities

    const unionMap = new Map()
    createdActivities.forEach((a) => unionMap.set(a._id, a))
    joinedActivities.forEach((a) => {
      if (!unionMap.has(a._id)) unionMap.set(a._id, a)
    })
    const unionActivities = [...unionMap.values()]
    const unionIds = unionActivities.map((a) => a._id)

    let allRegs = []
    let allCars = []
    if (unionIds.length > 0) {
      ;[allRegs, allCars] = await Promise.all([
        fetchAllByIn(REG_COL, 'activity_id', unionIds, {}, SUMMARY_REG_FIELDS),
        fetchAllByIn(CAR_COL, 'activity_id', unionIds, { status: 'ACTIVE' }, SUMMARY_CAR_FIELDS),
      ])
    }

    const resolvedSummaries = await buildActivitySummaries(unionActivities, allRegs, allCars, openid)
    const summaryMap = new Map(resolvedSummaries.map((item) => [item._id, item]))

    const created = createdActivities.map((a) => summaryMap.get(a._id)).filter(Boolean)
    const joined = joinedActivities.map((a) => summaryMap.get(a._id)).filter(Boolean)

    return ok({
      joined,
      created,
      joinedHasMore: joinedPage.hasMore,
      createdHasMore,
      joinedTotal: joinedPage.total,
      createdTotal,
    })
  },

  async listMyActivitiesPage(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')

    const tab = params.tab === 'created' ? 'created' : 'joined'
    const page = Math.max(1, Math.floor(Number(params.page) || 1))
    const pageSize = normalizePageSize(params.pageSize, 15, 5, 30)
    const skip = (page - 1) * pageSize

    let activities = []
    let hasMore = false
    let total = 0

    if (tab === 'created') {
      const [pageRes, countRes] = await Promise.all([
        db
          .collection(ACT_COL)
          .where({ creator_openid: openid })
          .field(SUMMARY_ACT_FIELDS)
          .orderBy('created_at', 'desc')
          .skip(skip)
          .limit(pageSize + 1)
          .get(),
        db.collection(ACT_COL).where({ creator_openid: openid }).count(),
      ])
      const raw = (pageRes && pageRes.data) || []
      activities = raw.slice(0, pageSize)
      hasMore = raw.length > pageSize
      total = Number(
        countRes && typeof countRes.total === 'number' ? countRes.total : raw.length,
      )
    } else {
      const joinedActIds = await fetchUserJoinedActivityIds(openid)
      const joinedPage = await fetchJoinedActivitiesPage(joinedActIds, skip, pageSize)
      activities = joinedPage.activities
      hasMore = joinedPage.hasMore
      total = joinedPage.total
    }

    const summaryIds = activities.map((a) => a._id)
    let allRegs = []
    let allCars = []
    if (summaryIds.length > 0) {
      ;[allRegs, allCars] = await Promise.all([
        fetchAllByIn(REG_COL, 'activity_id', summaryIds, {}, SUMMARY_REG_FIELDS),
        fetchAllByIn(CAR_COL, 'activity_id', summaryIds, { status: 'ACTIVE' }, SUMMARY_CAR_FIELDS),
      ])
    }

    const items = await buildActivitySummaries(activities, allRegs, allCars, openid)
    return ok({ items, hasMore, total, page })
  },

  async searchMyActivities(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')

    const keyword = String(params.keyword || '').trim().toLowerCase()
    if (!keyword) return ok({ joined: [], created: [] })

    const tab =
      params.tab === 'joined' || params.tab === 'created' ? params.tab : 'all'
    const limit = normalizePageSize(params.limit, 30, 10, 50)
    const tokens = keyword.split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return ok({ joined: [], created: [] })

    let matchedCreated = []
    let matchedJoined = []

    const tasks = []
    if (tab === 'all' || tab === 'created') {
      tasks.push(
        fetchAllDocs(
          () =>
            db
              .collection(ACT_COL)
              .where({ creator_openid: openid })
              .field(SUMMARY_ACT_FIELDS)
              .orderBy('created_at', 'desc'),
          500,
          2000,
        ).then((allCreated) => {
          matchedCreated = allCreated
            .filter((act) => matchesSummarySearch(act, tokens))
            .slice(0, limit)
        }),
      )
    }

    if (tab === 'all' || tab === 'joined') {
      tasks.push(
        (async () => {
          const joinedActIds = await fetchUserJoinedActivityIds(openid)
          if (joinedActIds.length === 0) return
          const allJoined = await fetchAllByIn(
            ACT_COL,
            '_id',
            joinedActIds,
            {},
            SUMMARY_ACT_FIELDS,
          )
          allJoined.sort((a, b) => Number(b.start_time || 0) - Number(a.start_time || 0))
          matchedJoined = allJoined
            .filter((act) => matchesSummarySearch(act, tokens))
            .slice(0, limit)
        })(),
      )
    }

    await Promise.all(tasks)

    const unionMap = new Map()
    matchedCreated.forEach((a) => unionMap.set(a._id, a))
    matchedJoined.forEach((a) => {
      if (!unionMap.has(a._id)) unionMap.set(a._id, a)
    })
    const unionActivities = [...unionMap.values()]
    const unionIds = unionActivities.map((a) => a._id)

    let allRegs = []
    let allCars = []
    if (unionIds.length > 0) {
      ;[allRegs, allCars] = await Promise.all([
        fetchAllByIn(REG_COL, 'activity_id', unionIds, {}, SUMMARY_REG_FIELDS),
        fetchAllByIn(CAR_COL, 'activity_id', unionIds, { status: 'ACTIVE' }, SUMMARY_CAR_FIELDS),
      ])
    }

    const resolvedSummaries = await buildActivitySummaries(unionActivities, allRegs, allCars, openid)
    const summaryMap = new Map(resolvedSummaries.map((item) => [item._id, item]))

    return ok({
      joined: matchedJoined.map((a) => summaryMap.get(a._id)).filter(Boolean),
      created: matchedCreated.map((a) => summaryMap.get(a._id)).filter(Boolean),
    })
  },

  async listMyActivities(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const tab = params.tab === 'created' ? 'created' : 'joined'

    let activities = []
    if (tab === 'created') {
      activities = await fetchAllDocs(
        () =>
          db
            .collection(ACT_COL)
            .where({ creator_openid: openid })
            .field(SUMMARY_ACT_FIELDS)
            .orderBy('created_at', 'desc'),
        500,
        2000,
      )
    } else {
      const actIds = await fetchUserJoinedActivityIds(openid)
      if (actIds.length > 0) {
        activities = await fetchAllByIn(ACT_COL, '_id', actIds, {}, SUMMARY_ACT_FIELDS)
        activities.sort((a, b) => Number(b.start_time || 0) - Number(a.start_time || 0))
      }
    }

    const summaryIds = activities.map((a) => a._id)
    let allRegs = []
    let allCars = []
    if (summaryIds.length > 0) {
      ;[allRegs, allCars] = await Promise.all([
        fetchAllByIn(REG_COL, 'activity_id', summaryIds, {}, SUMMARY_REG_FIELDS),
        fetchAllByIn(CAR_COL, 'activity_id', summaryIds, { status: 'ACTIVE' }, SUMMARY_CAR_FIELDS),
      ])
    }

    const resolvedItems = await buildActivitySummaries(activities, allRegs, allCars, openid)
    return ok(resolvedItems)
  },

  async getActivityDetail(params = {}) {
    const activityId = String(params.activityId || '').trim()
    if (!activityId) return fail('INVALID_PARAM', '缺少行程 ID')
    const viewerOpenid = verifyToken(params.token) || ''
    const detail = await loadActivityBundle(activityId, viewerOpenid)
    if (!detail) return fail('NOT_FOUND', '行程不存在或已删除')
    return ok(detail)
  },

  async createActivity(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const user = await getUserSnapshot(openid)
    if (!isUserProfileComplete(user)) {
      return fail('PROFILE_INCOMPLETE', '请先同步微信头像和昵称后再发起行程')
    }
    let clean
    try {
      clean = sanitizeActivityPayload(params.payload)
    } catch (err) {
      return fail('INVALID_PARAM', err.message)
    }

    // 解析并校验可选的发起人自动报名信息
    let creatorReg = null
    const rawReg = params.payload && params.payload.creator_registration
    if (rawReg && typeof rawReg === 'object') {
      const travelMode = ['DRIVE_SHARE', 'DRIVE_SOLO', 'RIDE', 'SELF'].includes(rawReg.travel_mode)
        ? rawReg.travel_mode
        : ''
      if (!travelMode) return fail('INVALID_PARAM', '请选择你的出行方式')
      const partySize = normalizePositiveInt(rawReg.party_size, 1)
      if (partySize > 20) return fail('INVALID_PARAM', '单次报名人数最多 20 人')
      if (clean.max_participants > 0 && partySize > clean.max_participants) {
        return fail('INVALID_PARAM', `报名人数（${partySize}人）不能超过行程人数上限（${clean.max_participants}人）`)
      }
      const pickupPoint = String(rawReg.pickup_point || '').trim().slice(0, 60)
      const pickupLat = parseCoord(rawReg.pickup_lat)
      const pickupLng = parseCoord(rawReg.pickup_lng)
      if (travelMode === 'RIDE') {
        if (!pickupPoint) {
          return fail('INVALID_PARAM', '选择搭车请填写你的期望上车点')
        }
        if (!isValidCoord(pickupLat, pickupLng)) {
          return fail('INVALID_PARAM', '请在地图上选择期望上车位置')
        }
      }
      let carDraft = null
      if (travelMode === 'DRIVE_SHARE') {
        try {
          carDraft = buildCarDraftFromPayload(rawReg)
        } catch (err) {
          return fail('INVALID_PARAM', err.message)
        }
      }
      creatorReg = {
        party_size: partySize,
        companions_note: String(rawReg.companions_note || '').trim().slice(0, 60),
        travel_mode: travelMode,
        pickup_point: travelMode === 'RIDE' ? pickupPoint : '',
        pickup_lat: travelMode === 'RIDE' ? pickupLat : 0,
        pickup_lng: travelMode === 'RIDE' ? pickupLng : 0,
        remark: String(rawReg.remark || '').trim().slice(0, 200),
        carDraft,
      }
    }

    const secTexts = [clean.title, clean.description, clean.extra_disclaimer]
    if (creatorReg) {
      secTexts.push(
        creatorReg.companions_note,
        creatorReg.pickup_point,
        creatorReg.remark,
        creatorReg.carDraft ? creatorReg.carDraft.car_note : '',
        ...(creatorReg.carDraft ? creatorReg.carDraft.pickup_stops.map((s) => s.name) : []),
      )
    }
    try {
      await msgSecCheck(openid, secTexts.join('\n'))
    } catch (err) {
      return fail(
        (err && err.errCode) || 'CONTENT_RISKY',
        (err && err.message) || '输入内容可能包含违规信息，请调整后再提交',
      )
    }

    const createImages = [clean.cover_image, clean.group_qrcode, ...(clean.track_images || [])]
    try {
      await imgSecCheckBatch(openid, createImages, { scene: 2 })
    } catch (err) {
      if (err && err.errCode === 'CONTENT_RISKY' && err.fileId && String(err.fileId).startsWith('cloud://')) {
        await safeDeleteCloudFiles([err.fileId])
      }
      return fail(
        (err && err.errCode) || 'CONTENT_RISKY',
        (err && err.message) || '图片可能包含违规内容，请更换后再试',
      )
    }
    const now = Date.now()

    const transaction = await db.startTransaction()
    const actDocBase = {
      creator_openid: openid,
      creator_nickname: user.nickname,
      creator_avatar: user.avatar_url,
      ...clean,
      confirmed_count: creatorReg ? creatorReg.party_size : 0,
      status: 'OPEN',
      created_at: now,
      updated_at: now,
    }
    const createdRegs = []
    const createdCars = []
    let createdActId = ''

    try {
      const actAddRes = await transaction.collection(ACT_COL).add(actDocBase)
      createdActId = actAddRes.id

      if (creatorReg) {
        const regDocBase = {
          activity_id: createdActId,
          user_openid: openid,
          user_nickname: user.nickname,
          user_avatar: user.avatar_url,
          party_size: creatorReg.party_size,
          companions_note: creatorReg.companions_note,
          travel_mode: creatorReg.travel_mode,
          pickup_point: creatorReg.pickup_point,
          pickup_lat: creatorReg.pickup_lat,
          pickup_lng: creatorReg.pickup_lng,
          assigned_stop_id: null,
          remark: creatorReg.remark,
          disclaimer_accepted_at: now,
          status: 'CONFIRMED',
          car_id: null,
          driver_action_notice: null,
          _pending_car: creatorReg.carDraft || null,
          created_at: now,
          updated_at: now,
        }
        const regAddRes = await transaction.collection(REG_COL).add(regDocBase)
        createdRegs.push({ _id: regAddRes.id, ...regDocBase })

        if (creatorReg.travel_mode === 'DRIVE_SHARE' && creatorReg.carDraft) {
          const carDocBase = {
            activity_id: createdActId,
            registration_id: regAddRes.id,
            driver_openid: openid,
            driver_nickname: user.nickname,
            driver_avatar: user.avatar_url,
            total_passenger_seats: creatorReg.carDraft.total_passenger_seats,
            occupied_seats: 0,
            departure_area: creatorReg.carDraft.departure_area,
            departure_lat: creatorReg.carDraft.departure_lat,
            departure_lng: creatorReg.carDraft.departure_lng,
            departure_time: creatorReg.carDraft.departure_time,
            pickup_stops: creatorReg.carDraft.pickup_stops,
            car_note: creatorReg.carDraft.car_note,
            is_locked: false,
            status: 'ACTIVE',
            created_at: now,
            updated_at: now,
          }
          const carAddRes = await transaction.collection(CAR_COL).add(carDocBase)
          createdCars.push({ _id: carAddRes.id, ...carDocBase })
        }
      }

      await transaction.commit()
    } catch (err) {
      await transaction.rollback()
      return fail('CREATE_FAIL', err.message || '发布失败，请重试')
    }

    try {
      const detail = await assembleResolvedDetailBundle(
        { _id: createdActId, ...actDocBase },
        createdRegs,
        createdCars,
        openid,
      )
      return ok({ _id: createdActId, ...detail })
    } catch (bundleErr) {
      console.warn('[hiking-co] createActivity bundle fallback:', bundleErr && bundleErr.message)
      return ok({ _id: createdActId })
    }
  },

  async updateActivity(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const activityId = String(params.activityId || '').trim()
    if (!activityId) return fail('INVALID_PARAM', '缺少行程 ID')

    const actRes = await db.collection(ACT_COL).doc(activityId).get()
    const act = actRes.data && actRes.data[0]
    if (!act) return fail('NOT_FOUND', '行程不存在')
    if (act.creator_openid !== openid) return fail('FORBIDDEN', '仅发起人可编辑行程')

    let clean
    try {
      clean = sanitizeActivityPayload(params.payload)
    } catch (err) {
      return fail('INVALID_PARAM', err.message)
    }

    // 校验人数上限不能小于当前已确认人数
    const confirmedRes = await db
      .collection(REG_COL)
      .where({ activity_id: activityId, status: 'CONFIRMED' })
      .get()
    const currentConfirmed = (confirmedRes.data || []).reduce(
      (sum, r) => sum + Number(r.party_size || 1),
      0,
    )
    if (clean.max_participants > 0 && clean.max_participants < currentConfirmed) {
      return fail(
        'CAPACITY_TOO_SMALL',
        `人数上限不能小于当前已报名人数（${currentConfirmed}人）`,
      )
    }

    try {
      await msgSecCheck(openid, [clean.title, clean.description, clean.extra_disclaimer].join('\n'))
    } catch (err) {
      return fail(
        (err && err.errCode) || 'CONTENT_RISKY',
        (err && err.message) || '输入内容可能包含违规信息，请调整后再提交',
      )
    }

    const existingCloudFiles = [act.cover_image, act.group_qrcode, ...(act.track_images || [])]
    const existingFileSet = new Set(existingCloudFiles.filter(Boolean))
    clean.cover_image = preserveCloudId(clean.cover_image, existingCloudFiles)
    clean.group_qrcode = preserveCloudId(clean.group_qrcode, existingCloudFiles)
    clean.track_images = (clean.track_images || []).map((img) =>
      preserveCloudId(img, existingCloudFiles),
    )

    const newImages = [clean.cover_image, clean.group_qrcode, ...(clean.track_images || [])].filter(
      (img) => img && !existingFileSet.has(img),
    )
    if (newImages.length > 0) {
      try {
        await imgSecCheckBatch(openid, newImages, { scene: 2 })
      } catch (err) {
        if (
          err &&
          err.errCode === 'CONTENT_RISKY' &&
          err.fileId &&
          String(err.fileId).startsWith('cloud://') &&
          !existingFileSet.has(err.fileId)
        ) {
          await safeDeleteCloudFiles([err.fileId])
        }
        return fail(
          (err && err.errCode) || 'CONTENT_RISKY',
          (err && err.message) || '图片可能包含违规内容，请更换后再试',
        )
      }
    }

    await db.collection(ACT_COL).doc(activityId).update({
      ...clean,
      confirmed_count: currentConfirmed,
      updated_at: Date.now(),
    })

    // 物理清理编辑后被移除的云存储旧封面/旧群二维码/旧路线截图
    const nextFileSet = new Set(
      [clean.cover_image, clean.group_qrcode, ...(clean.track_images || [])].filter(isCloudFileId),
    )
    const oldFiles = [act.cover_image, act.group_qrcode, ...(act.track_images || [])].filter(
      isCloudFileId,
    )
    const removedFiles = oldFiles.filter((f) => !nextFileSet.has(f))
    if (removedFiles.length > 0) {
      await safeDeleteCloudFiles(removedFiles)
    }

    return ok(await loadActivityBundle(activityId, openid))
  },

  async deleteActivity(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const activityId = String(params.activityId || '').trim()
    if (!activityId) return fail('INVALID_PARAM', '缺少行程 ID')

    const actRes = await db.collection(ACT_COL).doc(activityId).get()
    const act = actRes.data && actRes.data[0]
    if (!act) return fail('NOT_FOUND', '行程不存在或已删除')
    if (act.creator_openid !== openid) return fail('FORBIDDEN', '仅发起人可删除行程')

    const cloudFiles = [
      act.cover_image,
      act.group_qrcode,
      ...(Array.isArray(act.track_images) ? act.track_images : []),
    ]

    // 先物理删除子表（车辆、报名），再物理删除活动主表，避免失败时产生孤立数据
    await db.collection(CAR_COL).where({ activity_id: activityId }).remove()
    await db.collection(REG_COL).where({ activity_id: activityId }).remove()
    await db.collection(ACT_COL).doc(activityId).remove()

    await safeDeleteCloudFiles(cloudFiles)
    return ok({ deleted: true, activityId })
  },

  async updateActivityStatus(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const activityId = String(params.activityId || '').trim()
    const status = String(params.status || '').trim()
    if (!['OPEN', 'CLOSED', 'CANCELLED'].includes(status)) {
      return fail('INVALID_PARAM', '非法行程状态')
    }

    const actRes = await db.collection(ACT_COL).doc(activityId).get()
    const act = actRes.data && actRes.data[0]
    if (!act) return fail('NOT_FOUND', '行程不存在')
    if (act.creator_openid !== openid) return fail('FORBIDDEN', '仅发起人可操作')

    await db.collection(ACT_COL).doc(activityId).update({
      status,
      updated_at: Date.now(),
    })

    return ok(await loadActivityBundle(activityId, openid))
  },

  async submitRegistration(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const user = await getUserSnapshot(openid)
    if (!isUserProfileComplete(user)) {
      return fail('PROFILE_INCOMPLETE', '请先同步微信头像和昵称后再报名')
    }
    const activityId = String(params.activityId || '').trim()
    const payload = params.payload || {}

    if (!activityId) return fail('INVALID_PARAM', '缺少行程 ID')
    if (!payload.disclaimer_accepted) {
      return fail('DISCLAIMER_REQUIRED', '请先阅读并勾选户外 AA 活动免责声明')
    }

    const travelMode = ['DRIVE_SHARE', 'DRIVE_SOLO', 'RIDE', 'SELF'].includes(payload.travel_mode)
      ? payload.travel_mode
      : ''
    if (!travelMode) return fail('INVALID_PARAM', '请选择出行方式')

    const partySize = normalizePositiveInt(payload.party_size, 1)
    if (partySize > 20) return fail('INVALID_PARAM', '单次报名人数最多 20 人')

    const companionsNote = String(payload.companions_note || '').trim().slice(0, 60)
    const remark = String(payload.remark || '').trim().slice(0, 200)
    const selectedCarId = payload.selected_car_id ? String(payload.selected_car_id).trim() : null
    const selectedStopId = payload.selected_stop_id ? String(payload.selected_stop_id).trim() : null

    let pickupPoint = String(payload.pickup_point || '').trim().slice(0, 60)
    let pickupLat = parseCoord(payload.pickup_lat)
    let pickupLng = parseCoord(payload.pickup_lng)

    if (travelMode === 'RIDE' && !selectedCarId) {
      if (!pickupPoint) {
        return fail('INVALID_PARAM', '搭车请填写期望上车点或所在区域')
      }
      if (!isValidCoord(pickupLat, pickupLng)) {
        return fail('INVALID_PARAM', '请在地图上选择期望上车位置')
      }
    }

    let carDraft = null
    if (travelMode === 'DRIVE_SHARE') {
      try {
        carDraft = buildCarDraftFromPayload(payload)
      } catch (err) {
        return fail('INVALID_PARAM', err.message)
      }
    }

    try {
      await msgSecCheck(
        openid,
        [
          pickupPoint,
          remark,
          companionsNote,
          carDraft ? carDraft.car_note : '',
          ...(carDraft ? carDraft.pickup_stops.map((s) => s.name) : []),
        ].join('\n'),
      )
    } catch (err) {
      return fail(
        (err && err.errCode) || 'CONTENT_RISKY',
        (err && err.message) || '输入内容可能包含违规信息，请调整后再提交',
      )
    }

    // 预先查询是否已有活跃报名（事务外预查，避免事务内 where 操作限制）
    const existingRes = await db
      .collection(REG_COL)
      .where({
        activity_id: activityId,
        user_openid: openid,
        status: cmd.in(ACTIVE_REG_STATUSES),
      })
      .limit(1)
      .get()
    if (existingRes.data && existingRes.data.length > 0) {
      return fail('ALREADY_REGISTERED', '你已经报名过该行程，请直接修改出行信息')
    }

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const actSnap = await transaction.collection(ACT_COL).doc(activityId).get()
      const act = unwrapDoc(actSnap)
      if (!act) throw new Error('行程不存在')
      if (act.status !== 'OPEN') throw new Error('行程当前未开放报名')
      if (Date.now() > Number(act.deadline_time)) throw new Error('已过报名截止时间')

      const maxParticipants = Number(act.max_participants || 0)
      const confirmedCount = Number(act.confirmed_count || 0)

      let targetStatus = 'CONFIRMED'
      let assignedCarId = null
      let assignedStopId = null

      if (act.need_approval) {
        targetStatus = 'PENDING_APPROVAL'
        if (travelMode === 'RIDE' && (!pickupPoint || !isValidCoord(pickupLat, pickupLng))) {
          throw new Error('需审核行程请先在地图上选择期望上车点')
        }
      } else if (maxParticipants > 0 && confirmedCount + partySize > maxParticipants) {
        targetStatus = 'WAITLIST'
        if (travelMode === 'RIDE' && (!pickupPoint || !isValidCoord(pickupLat, pickupLng))) {
          throw new Error('候补报名请先在地图上选择期望上车点')
        }
      } else if (travelMode === 'RIDE' && selectedCarId) {
        const carSnap = await transaction.collection(CAR_COL).doc(selectedCarId).get()
        const car = unwrapDoc(carSnap)
        if (!car || car.activity_id !== activityId || car.status !== 'ACTIVE') {
          throw new Error('所选车辆已不可用，请重新选择或进入待搭车池')
        }
        if (car.is_locked) {
          throw new Error('该车辆已锁定座位，暂不开放选座')
        }
        const occupied = Number(car.occupied_seats || 0)
        const total = Number(car.total_passenger_seats || 0)
        if (occupied + partySize > total) {
          throw new Error(`该车余座不足（需 ${partySize} 座，仅剩 ${Math.max(0, total - occupied)} 座）`)
        }
        const chosenStop = resolveCarStopChoice(car, selectedStopId, pickupLat, pickupLng, false)
        await transaction.collection(CAR_COL).doc(selectedCarId).update({
          occupied_seats: occupied + partySize,
          updated_at: now,
        })
        assignedCarId = selectedCarId
        assignedStopId = chosenStop.stop_id
        pickupPoint = chosenStop.name
        pickupLat = chosenStop.lat
        pickupLng = chosenStop.lng
      }

      const regDoc = {
        activity_id: activityId,
        user_openid: openid,
        user_nickname: user.nickname,
        user_avatar: user.avatar_url,
        party_size: partySize,
        companions_note: companionsNote,
        travel_mode: travelMode,
        pickup_point: travelMode === 'RIDE' ? pickupPoint : '',
        pickup_lat: travelMode === 'RIDE' ? pickupLat : 0,
        pickup_lng: travelMode === 'RIDE' ? pickupLng : 0,
        assigned_stop_id: assignedStopId,
        remark,
        disclaimer_accepted_at: now,
        status: targetStatus,
        car_id: assignedCarId,
        driver_action_notice: null,
        _pending_car: carDraft || null,
        created_at: now,
        updated_at: now,
      }

      const regAddRes = await transaction.collection(REG_COL).add(regDoc)

      if (targetStatus === 'CONFIRMED') {
        await transaction.collection(ACT_COL).doc(activityId).update({
          confirmed_count: confirmedCount + partySize,
          updated_at: now,
        })
        if (travelMode === 'DRIVE_SHARE') {
          await transaction.collection(CAR_COL).add({
            activity_id: activityId,
            registration_id: regAddRes.id,
            driver_openid: openid,
            driver_nickname: user.nickname,
            driver_avatar: user.avatar_url,
            total_passenger_seats: carDraft.total_passenger_seats,
            occupied_seats: 0,
            departure_area: carDraft.departure_area,
            departure_lat: carDraft.departure_lat,
            departure_lng: carDraft.departure_lng,
            departure_time: carDraft.departure_time,
            pickup_stops: carDraft.pickup_stops,
            car_note: carDraft.car_note,
            is_locked: false,
            status: 'ACTIVE',
            created_at: now,
            updated_at: now,
          })
        }
      }

      await transaction.commit()
      return ok(await loadActivityBundle(activityId, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('REGISTER_FAIL', err.message || '报名失败，请重试')
    }
  },

  async updateRegistration(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const user = await getUserSnapshot(openid)
    if (!isUserProfileComplete(user)) {
      return fail('PROFILE_INCOMPLETE', '请先同步微信头像和昵称后再修改报名')
    }
    const registrationId = String(params.registrationId || '').trim()
    const payload = params.payload || {}
    if (!registrationId) return fail('INVALID_PARAM', '缺少报名记录 ID')

    const preRegRes = await db.collection(REG_COL).doc(registrationId).get()
    const preReg = preRegRes.data && preRegRes.data[0]
    if (!preReg) return fail('NOT_FOUND', '报名记录不存在')
    if (preReg.user_openid !== openid) return fail('FORBIDDEN', '只能修改自己的报名信息')
    if (!ACTIVE_REG_STATUSES.includes(preReg.status)) {
      return fail('INVALID_STATUS', '当前报名已失效，请重新报名')
    }

    const newMode = ['DRIVE_SHARE', 'DRIVE_SOLO', 'RIDE', 'SELF'].includes(payload.travel_mode)
      ? payload.travel_mode
      : preReg.travel_mode
    const newPartySize = normalizePositiveInt(payload.party_size, preReg.party_size || 1)
    let pickupPoint = String(payload.pickup_point || '').trim().slice(0, 60)
    let pickupLat = parseCoord(payload.pickup_lat)
    let pickupLng = parseCoord(payload.pickup_lng)
    const selectedStopId = payload.selected_stop_id ? String(payload.selected_stop_id).trim() : null

    const requestedCarId =
      newMode === 'RIDE' && payload.selected_car_id !== undefined
        ? payload.selected_car_id
          ? String(payload.selected_car_id).trim()
          : null
        : preReg.car_id

    if (newMode === 'RIDE' && (!requestedCarId || preReg.status !== 'CONFIRMED')) {
      if (!pickupPoint) {
        return fail('INVALID_PARAM', '搭车请填写期望上车点或所在区域')
      }
      if (!isValidCoord(pickupLat, pickupLng)) {
        return fail('INVALID_PARAM', '请在地图上选择期望上车位置')
      }
    }

    let carDraft = null
    if (newMode === 'DRIVE_SHARE') {
      try {
        carDraft = buildCarDraftFromPayload(payload)
      } catch (err) {
        return fail('INVALID_PARAM', err.message)
      }
    }

    try {
      await msgSecCheck(
        openid,
        [
          pickupPoint,
          payload.remark || '',
          payload.companions_note || '',
          carDraft ? carDraft.car_note : '',
          ...(carDraft ? carDraft.pickup_stops.map((s) => s.name) : []),
        ].join('\n'),
      )
    } catch (err) {
      return fail(
        (err && err.errCode) || 'CONTENT_RISKY',
        (err && err.message) || '输入内容可能包含违规信息，请调整后再提交',
      )
    }

    // 预查原车辆及同车乘客、候补队列（供事务内单条 doc 更新）
    const [existingCarsRes, waitlistRes] = await Promise.all([
      db.collection(CAR_COL).where({ registration_id: registrationId, status: 'ACTIVE' }).get(),
      db.collection(REG_COL).where({ activity_id: preReg.activity_id, status: 'WAITLIST' }).get(),
    ])
    const existingCar = existingCarsRes.data && existingCarsRes.data[0]
    let existingPassengers = []
    if (existingCar) {
      const pRes = await db
        .collection(REG_COL)
        .where({ car_id: existingCar._id, status: 'CONFIRMED' })
        .get()
      existingPassengers = pRes.data || []
    }

    const now = Date.now()
    const transaction = await db.startTransaction()

    try {
      const actSnap = await transaction.collection(ACT_COL).doc(preReg.activity_id).get()
      const act = unwrapDoc(actSnap)
      if (!act) throw new Error('行程不存在')
      if (Date.now() > Number(act.deadline_time)) {
        throw new Error('已过报名截止时间，如需变动请联系发起人')
      }

      const regSnap = await transaction.collection(REG_COL).doc(registrationId).get()
      const reg = unwrapDoc(regSnap)
      if (!reg || !ACTIVE_REG_STATUSES.includes(reg.status)) {
        throw new Error('报名状态已变化，请刷新重试')
      }

      const oldPartySize = Number(reg.party_size || 1)
      let confirmedCount = Number(act.confirmed_count || 0)
      const maxParticipants = Number(act.max_participants || 0)

      if (reg.status === 'CONFIRMED') {
        const diff = newPartySize - oldPartySize
        if (diff > 0 && maxParticipants > 0 && confirmedCount + diff > maxParticipants) {
          throw new Error(`剩余名额不足，最多可增加 ${Math.max(0, maxParticipants - confirmedCount)} 人`)
        }
        confirmedCount = Math.max(0, confirmedCount + diff)
      }

      let nextCarId = null
      let nextStopId = null

      if (reg.status === 'CONFIRMED') {
        // 1) 若原来是车主
        if (reg.travel_mode === 'DRIVE_SHARE' && existingCar) {
          const carSnap = await transaction.collection(CAR_COL).doc(existingCar._id).get()
          const carDoc = unwrapDoc(carSnap)
          if (carDoc && carDoc.status === 'ACTIVE') {
            if (newMode === 'DRIVE_SHARE') {
              const occ = existingPassengers.reduce((s, p) => s + Number(p.party_size || 1), 0)
              if (carDraft.total_passenger_seats < occ) {
                throw new Error(`车上已坐 ${occ} 人，新座位数不能小于已占座人数，请先移出乘客后再修改`)
              }
              await transaction.collection(CAR_COL).doc(carDoc._id).update({
                total_passenger_seats: carDraft.total_passenger_seats,
                departure_area: carDraft.departure_area,
                departure_lat: carDraft.departure_lat,
                departure_lng: carDraft.departure_lng,
                departure_time: carDraft.departure_time,
                pickup_stops: cmd.set(carDraft.pickup_stops),
                car_note: carDraft.car_note,
                updated_at: now,
              })
              // 同步/迁移已上车乘客的约定上车点
              const newStopMap = new Map(carDraft.pickup_stops.map((s) => [s.stop_id, s]))
              const firstStop = carDraft.pickup_stops[0]
              for (const p of existingPassengers) {
                const matched = p.assigned_stop_id ? newStopMap.get(p.assigned_stop_id) : null
                if (matched) {
                  await transaction.collection(REG_COL).doc(p._id).update({
                    pickup_point: matched.name,
                    pickup_lat: matched.lat,
                    pickup_lng: matched.lng,
                    updated_at: now,
                  })
                } else {
                  await transaction.collection(REG_COL).doc(p._id).update({
                    assigned_stop_id: firstStop.stop_id,
                    pickup_point: firstStop.name,
                    pickup_lat: firstStop.lat,
                    pickup_lng: firstStop.lng,
                    driver_action_notice: `车主 [${user.nickname}] 调整了上车点，你的上车点已更新为「${firstStop.name}」，可随时换站`,
                    updated_at: now,
                  })
                }
              }
            } else {
              // 退出车主身份：物理删除车辆记录，并逐条将搭车队友移回待搭车池
              await transaction.collection(CAR_COL).doc(carDoc._id).remove()
              for (const p of existingPassengers) {
                await transaction.collection(REG_COL).doc(p._id).update({
                  car_id: null,
                  assigned_stop_id: null,
                  driver_action_notice: `车主 [${user.nickname}] 已调整出行方式，你已自动回到待搭车池，请重新选座`,
                  updated_at: now,
                })
              }
            }
          }
        }

        // 2) 若新方式是车主且原来没有活跃车辆
        if (newMode === 'DRIVE_SHARE' && (!existingCar || reg.travel_mode !== 'DRIVE_SHARE')) {
          await transaction.collection(CAR_COL).add({
            activity_id: reg.activity_id,
            registration_id: registrationId,
            driver_openid: openid,
            driver_nickname: user.nickname,
            driver_avatar: user.avatar_url,
            total_passenger_seats: carDraft.total_passenger_seats,
            occupied_seats: 0,
            departure_area: carDraft.departure_area,
            departure_lat: carDraft.departure_lat,
            departure_lng: carDraft.departure_lng,
            departure_time: carDraft.departure_time,
            pickup_stops: carDraft.pickup_stops,
            car_note: carDraft.car_note,
            is_locked: false,
            status: 'ACTIVE',
            created_at: now,
            updated_at: now,
          })
        }

        // 3) 处理搭车座位变化
        if (reg.travel_mode === 'RIDE' && reg.car_id) {
          const oldCarId = reg.car_id
          if (newMode !== 'RIDE' || requestedCarId !== oldCarId) {
            const oldCarSnap = await transaction.collection(CAR_COL).doc(oldCarId).get()
            const oldCar = unwrapDoc(oldCarSnap)
            if (oldCar) {
              await transaction.collection(CAR_COL).doc(oldCarId).update({
                occupied_seats: Math.max(0, Number(oldCar.occupied_seats || 0) - oldPartySize),
                updated_at: now,
              })
            }
          }
        }

        if (newMode === 'RIDE' && requestedCarId) {
          const carSnap = await transaction.collection(CAR_COL).doc(requestedCarId).get()
          const targetCar = unwrapDoc(carSnap)
          if (!targetCar || targetCar.activity_id !== reg.activity_id || targetCar.status !== 'ACTIVE') {
            throw new Error('所选车辆已不可用')
          }
          const sameCar = reg.travel_mode === 'RIDE' && reg.car_id === requestedCarId
          if (!sameCar && targetCar.is_locked) {
            throw new Error('该车辆已锁定座位，暂不开放选座')
          }
          const effectiveOccupied = sameCar
            ? Math.max(0, Number(targetCar.occupied_seats || 0) - oldPartySize)
            : Number(targetCar.occupied_seats || 0)
          if (effectiveOccupied + newPartySize > Number(targetCar.total_passenger_seats || 0)) {
            throw new Error('该车余座不足，请更换车辆或回待搭车池')
          }
          const chosenStop = resolveCarStopChoice(
            targetCar,
            selectedStopId || (sameCar ? reg.assigned_stop_id : null),
            pickupLat,
            pickupLng,
            false,
          )
          await transaction.collection(CAR_COL).doc(requestedCarId).update({
            occupied_seats: effectiveOccupied + newPartySize,
            updated_at: now,
          })
          nextCarId = requestedCarId
          nextStopId = chosenStop.stop_id
          pickupPoint = chosenStop.name
          pickupLat = chosenStop.lat
          pickupLng = chosenStop.lng
        }
      }

      await transaction.collection(REG_COL).doc(registrationId).update({
        party_size: newPartySize,
        companions_note: String(payload.companions_note || '').trim().slice(0, 60),
        travel_mode: newMode,
        pickup_point: newMode === 'RIDE' ? pickupPoint : '',
        pickup_lat: newMode === 'RIDE' ? pickupLat : 0,
        pickup_lng: newMode === 'RIDE' ? pickupLng : 0,
        assigned_stop_id: newMode === 'RIDE' ? nextStopId : null,
        remark: String(payload.remark || '').trim().slice(0, 200),
        car_id: nextCarId,
        _pending_car: carDraft ? cmd.set(carDraft) : null,
        updated_at: now,
      })

      // 如果减少了人数，尝试自动递补候补
      if (reg.status === 'CONFIRMED' && newPartySize < oldPartySize) {
        const promo = await promoteWaitlistInTx(
          transaction,
          reg.activity_id,
          { ...act, confirmed_count: confirmedCount },
          waitlistRes.data || [],
          now,
        )
        confirmedCount = promo.confirmedCount
      }

      if (reg.status === 'CONFIRMED') {
        await transaction.collection(ACT_COL).doc(reg.activity_id).update({
          confirmed_count: confirmedCount,
          updated_at: now,
        })
      }

      await transaction.commit()
      return ok(await loadActivityBundle(reg.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('UPDATE_FAIL', err.message || '修改失败，请重试')
    }
  },

  async cancelRegistration(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const registrationId = String(params.registrationId || '').trim()
    if (!registrationId) return fail('INVALID_PARAM', '缺少报名记录 ID')

    const preRegRes = await db.collection(REG_COL).doc(registrationId).get()
    const preReg = preRegRes.data && preRegRes.data[0]
    if (!preReg) return fail('NOT_FOUND', '报名记录不存在')

    const actRes = await db.collection(ACT_COL).doc(preReg.activity_id).get()
    const preAct = actRes.data && actRes.data[0]
    if (!preAct) return fail('NOT_FOUND', '行程不存在')

    const isCreator = preAct.creator_openid === openid
    const isSelf = preReg.user_openid === openid
    if (!isCreator && !isSelf) return fail('FORBIDDEN', '无权取消该报名')
    if (!isCreator && Date.now() > Number(preAct.deadline_time)) {
      return fail('DEADLINE_PASSED', '已过报名截止时间，请联系发起人移出')
    }

    const [carRes, waitlistRes] = await Promise.all([
      db.collection(CAR_COL).where({ registration_id: registrationId, status: 'ACTIVE' }).get(),
      db.collection(REG_COL).where({ activity_id: preReg.activity_id, status: 'WAITLIST' }).get(),
    ])
    const driverCar = carRes.data && carRes.data[0]
    let driverPassengers = []
    if (driverCar) {
      const pRes = await db
        .collection(REG_COL)
        .where({ car_id: driverCar._id, status: 'CONFIRMED' })
        .get()
      driverPassengers = pRes.data || []
    }

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const actSnap = await transaction.collection(ACT_COL).doc(preReg.activity_id).get()
      const act = unwrapDoc(actSnap)
      const regSnap = await transaction.collection(REG_COL).doc(registrationId).get()
      const reg = unwrapDoc(regSnap)
      if (!reg || !ACTIVE_REG_STATUSES.includes(reg.status)) {
        throw new Error('该报名已取消')
      }

      let confirmedCount = Number(act.confirmed_count || 0)

      // 物理删除报名记录以节省数据库存储
      await transaction.collection(REG_COL).doc(registrationId).remove()

      if (reg.status === 'CONFIRMED') {
        confirmedCount = Math.max(0, confirmedCount - Number(reg.party_size || 1))

        if (reg.travel_mode === 'DRIVE_SHARE' && driverCar) {
          await transaction.collection(CAR_COL).doc(driverCar._id).remove()
          for (const p of driverPassengers) {
            await transaction.collection(REG_COL).doc(p._id).update({
              car_id: null,
              assigned_stop_id: null,
              driver_action_notice: `车主 [${reg.user_nickname}] 已取消报名，你已自动回到待搭车池，请重新选座`,
              updated_at: now,
            })
          }
        }

        if (reg.travel_mode === 'RIDE' && reg.car_id) {
          const cSnap = await transaction.collection(CAR_COL).doc(reg.car_id).get()
          const cDoc = unwrapDoc(cSnap)
          if (cDoc) {
            await transaction.collection(CAR_COL).doc(reg.car_id).update({
              occupied_seats: Math.max(
                0,
                Number(cDoc.occupied_seats || 0) - Number(reg.party_size || 1),
              ),
              updated_at: now,
            })
          }
        }

        // 自动递补候补队列
        const promo = await promoteWaitlistInTx(
          transaction,
          reg.activity_id,
          { ...act, confirmed_count: confirmedCount },
          (waitlistRes.data || []).filter((w) => w._id !== registrationId),
          now,
        )
        confirmedCount = promo.confirmedCount

        await transaction.collection(ACT_COL).doc(reg.activity_id).update({
          confirmed_count: confirmedCount,
          updated_at: now,
        })
      }

      await transaction.commit()
      return ok(await loadActivityBundle(reg.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('CANCEL_FAIL', err.message || '取消失败')
    }
  },

  async reviewRegistration(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const registrationId = String(params.registrationId || '').trim()
    const decision = params.decision === 'approve' ? 'approve' : 'reject'
    const allowOverflow = Boolean(params.allowOverflow)

    const preRegRes = await db.collection(REG_COL).doc(registrationId).get()
    const preReg = preRegRes.data && preRegRes.data[0]
    if (!preReg) return fail('NOT_FOUND', '报名记录不存在')

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const actSnap = await transaction.collection(ACT_COL).doc(preReg.activity_id).get()
      const act = unwrapDoc(actSnap)
      if (!act) throw new Error('行程不存在')
      if (act.creator_openid !== openid) throw new Error('仅发起人可审核')

      const regSnap = await transaction.collection(REG_COL).doc(registrationId).get()
      const reg = unwrapDoc(regSnap)
      if (!reg || reg.status !== 'PENDING_APPROVAL') {
        throw new Error('该记录不在待审核状态')
      }

      if (decision === 'reject') {
        // 婉拒后直接物理删除该待审核记录，节省数据库存储
        await transaction.collection(REG_COL).doc(registrationId).remove()
      } else {
        const size = Number(reg.party_size || 1)
        const confirmedCount = Number(act.confirmed_count || 0)
        const maxParticipants = Number(act.max_participants || 0)
        let nextMax = maxParticipants

        if (maxParticipants > 0 && confirmedCount + size > maxParticipants) {
          if (!allowOverflow) {
            await transaction.rollback()
            return fail('CAPACITY_FULL', '当前名额已满，是否临时扩容并通过？')
          }
          nextMax = confirmedCount + size
        }

        await transaction.collection(ACT_COL).doc(act._id).update({
          confirmed_count: confirmedCount + size,
          max_participants: nextMax,
          updated_at: now,
        })

        await transaction.collection(REG_COL).doc(registrationId).update({
          status: 'CONFIRMED',
          car_id: null,
          driver_action_notice:
            reg.travel_mode === 'RIDE'
              ? '审核已通过！请挑选顺路车辆或等待车主捞你上车'
              : '审核已通过，欢迎一起出发！',
          updated_at: now,
        })

        if (reg.travel_mode === 'DRIVE_SHARE') {
          const carDraft = reg._pending_car || {}
          const pendingStops = getCarStops(carDraft)
          await transaction.collection(CAR_COL).add({
            activity_id: act._id,
            registration_id: reg._id,
            driver_openid: reg.user_openid,
            driver_nickname: reg.user_nickname,
            driver_avatar: reg.user_avatar || '',
            total_passenger_seats: normalizePositiveInt(carDraft.total_passenger_seats, 3),
            occupied_seats: 0,
            departure_area: pendingStops[0].name,
            departure_lat: pendingStops[0].lat,
            departure_lng: pendingStops[0].lng,
            departure_time: pendingStops[0].pickup_time || '',
            pickup_stops: pendingStops,
            car_note: String(carDraft.car_note || ''),
            is_locked: false,
            status: 'ACTIVE',
            created_at: now,
            updated_at: now,
          })
        }
      }

      await transaction.commit()
      return ok(await loadActivityBundle(preReg.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('REVIEW_FAIL', err.message || '审核操作失败')
    }
  },

  async selectCar(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const user = await getUserSnapshot(openid)
    if (!isUserProfileComplete(user)) {
      return fail('PROFILE_INCOMPLETE', '请先同步微信头像和昵称后再选车')
    }
    const registrationId = String(params.registrationId || '').trim()
    const targetCarId = params.targetCarId ? String(params.targetCarId).trim() : null
    const targetStopId = params.targetStopId ? String(params.targetStopId).trim() : null

    const preRegRes = await db.collection(REG_COL).doc(registrationId).get()
    const preReg = preRegRes.data && preRegRes.data[0]
    if (!preReg) return fail('NOT_FOUND', '报名记录不存在')

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const actSnap = await transaction.collection(ACT_COL).doc(preReg.activity_id).get()
      const act = unwrapDoc(actSnap)
      if (!act) throw new Error('行程不存在')
      if (Date.now() > Number(act.deadline_time)) {
        throw new Error('已过报名截止时间，不能自助换车')
      }

      const regSnap = await transaction.collection(REG_COL).doc(registrationId).get()
      const reg = unwrapDoc(regSnap)
      if (!reg || reg.user_openid !== openid) throw new Error('无权操作')
      if (reg.status !== 'CONFIRMED' || reg.travel_mode !== 'RIDE') {
        throw new Error('仅已确认的搭车成员可选座')
      }

      const size = Number(reg.party_size || 1)
      const oldCarId = reg.car_id || null

      // 同车仅切换上车点
      if (oldCarId === targetCarId && targetCarId) {
        const carSnap = await transaction.collection(CAR_COL).doc(targetCarId).get()
        const carDoc = unwrapDoc(carSnap)
        if (!carDoc || carDoc.activity_id !== reg.activity_id || carDoc.status !== 'ACTIVE') {
          throw new Error('该车辆已不可用')
        }
        const chosenStop = resolveCarStopChoice(
          carDoc,
          targetStopId,
          reg.pickup_lat,
          reg.pickup_lng,
          false,
        )
        await transaction.collection(REG_COL).doc(registrationId).update({
          assigned_stop_id: chosenStop.stop_id,
          pickup_point: chosenStop.name,
          pickup_lat: chosenStop.lat,
          pickup_lng: chosenStop.lng,
          updated_at: now,
        })
        await transaction.commit()
        return ok(await loadActivityBundle(reg.activity_id, openid))
      }

      if (oldCarId === targetCarId) {
        await transaction.commit()
        return ok(await loadActivityBundle(reg.activity_id, openid))
      }

      if (oldCarId) {
        const oldCarSnap = await transaction.collection(CAR_COL).doc(oldCarId).get()
        const oldCar = unwrapDoc(oldCarSnap)
        if (oldCar) {
          await transaction.collection(CAR_COL).doc(oldCarId).update({
            occupied_seats: Math.max(0, Number(oldCar.occupied_seats || 0) - size),
            updated_at: now,
          })
        }
      }

      let notice = null
      let assignedStopId = null
      let nextPickupPoint = reg.pickup_point
      let nextPickupLat = reg.pickup_lat
      let nextPickupLng = reg.pickup_lng

      if (targetCarId) {
        const newCarSnap = await transaction.collection(CAR_COL).doc(targetCarId).get()
        const newCar = unwrapDoc(newCarSnap)
        if (!newCar || newCar.activity_id !== reg.activity_id || newCar.status !== 'ACTIVE') {
          throw new Error('该车辆已不可用')
        }
        if (newCar.is_locked) {
          throw new Error('该车辆已锁定座位，暂不开放选座')
        }
        const occ = Number(newCar.occupied_seats || 0)
        const total = Number(newCar.total_passenger_seats || 0)
        if (occ + size > total) {
          throw new Error(`余座不足（需 ${size} 座，仅剩 ${Math.max(0, total - occ)} 座）`)
        }
        const chosenStop = resolveCarStopChoice(
          newCar,
          targetStopId,
          reg.pickup_lat,
          reg.pickup_lng,
          false,
        )
        await transaction.collection(CAR_COL).doc(targetCarId).update({
          occupied_seats: occ + size,
          updated_at: now,
        })
        assignedStopId = chosenStop.stop_id
        nextPickupPoint = chosenStop.name
        nextPickupLat = chosenStop.lat
        nextPickupLng = chosenStop.lng
      }

      await transaction.collection(REG_COL).doc(registrationId).update({
        car_id: targetCarId,
        assigned_stop_id: assignedStopId,
        pickup_point: nextPickupPoint,
        pickup_lat: nextPickupLat,
        pickup_lng: nextPickupLng,
        driver_action_notice: notice,
        updated_at: now,
      })

      await transaction.commit()
      return ok(await loadActivityBundle(reg.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('SELECT_CAR_FAIL', err.message || '选座失败，请重试')
    }
  },

  async driverPickPassenger(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const carId = String(params.carId || '').trim()
    const passengerRegId = String(params.passengerRegId || '').trim()
    const assignedStopIdParam = params.assignedStopId ? String(params.assignedStopId).trim() : null

    const preCarRes = await db.collection(CAR_COL).doc(carId).get()
    const preCar = preCarRes.data && preCarRes.data[0]
    if (!preCar) return fail('NOT_FOUND', '车辆不存在')

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const carSnap = await transaction.collection(CAR_COL).doc(carId).get()
      const car = unwrapDoc(carSnap)
      if (!car || car.status !== 'ACTIVE') throw new Error('车辆当前不可用')
      if (car.driver_openid !== openid) throw new Error('仅车主本人可捞人上车')
      if (car.is_locked) throw new Error('车辆已锁定，请先解锁再捞人')

      const pSnap = await transaction.collection(REG_COL).doc(passengerRegId).get()
      const passenger = unwrapDoc(pSnap)
      if (!passenger || passenger.activity_id !== car.activity_id) {
        throw new Error('搭车人不存在')
      }
      if (passenger.status !== 'CONFIRMED' || passenger.travel_mode !== 'RIDE') {
        throw new Error('该用户当前不在待搭车状态')
      }
      if (passenger.car_id) {
        throw new Error('晚了一步，TA 已加入其他同行车辆')
      }

      const size = Number(passenger.party_size || 1)
      const occ = Number(car.occupied_seats || 0)
      const total = Number(car.total_passenger_seats || 0)
      if (occ + size > total) {
        throw new Error(`余座不足（TA 需 ${size} 座，你车仅剩 ${Math.max(0, total - occ)} 座）`)
      }

      const chosenStop = resolveCarStopChoice(
        car,
        assignedStopIdParam,
        passenger.pickup_lat,
        passenger.pickup_lng,
        true,
      )
      const stopTime = chosenStop.pickup_time ? `（预计 ${chosenStop.pickup_time}）` : ''

      await transaction.collection(CAR_COL).doc(carId).update({
        occupied_seats: occ + size,
        updated_at: now,
      })
      await transaction.collection(REG_COL).doc(passengerRegId).update({
        car_id: carId,
        assigned_stop_id: chosenStop.stop_id,
        pickup_point: chosenStop.name,
        pickup_lat: chosenStop.lat,
        pickup_lng: chosenStop.lng,
        driver_action_notice: `车主 [${car.driver_nickname}] 已邀请你搭车，约定上车点：${chosenStop.name}${stopTime}，不合适可随时换站`,
        updated_at: now,
      })

      await transaction.commit()
      return ok(await loadActivityBundle(car.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('PICK_FAIL', err.message || '操作失败，请重试')
    }
  },

  async driverPickPassengers(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const carId = String(params.carId || '').trim()
    const rawIds = Array.isArray(params.passengerRegIds) ? params.passengerRegIds : []
    const stopAssignments =
      params.stopAssignments && typeof params.stopAssignments === 'object'
        ? params.stopAssignments
        : {}
    const passengerRegIds = [
      ...new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean)),
    ]
    if (!carId) return fail('INVALID_PARAM', '缺少车辆 ID')
    if (passengerRegIds.length === 0) return fail('INVALID_PARAM', '请至少选择一位待搭车队友')
    if (passengerRegIds.length > 10) return fail('INVALID_PARAM', '单次最多选择 10 位队友')

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const carSnap = await transaction.collection(CAR_COL).doc(carId).get()
      const car = unwrapDoc(carSnap)
      if (!car || car.status !== 'ACTIVE') throw new Error('车辆当前不可用')
      if (car.driver_openid !== openid) throw new Error('仅车主本人可捞人上车')
      if (car.is_locked) throw new Error('车辆已锁定，请先解锁再捞人')

      const passengers = []
      for (const pid of passengerRegIds) {
        const pSnap = await transaction.collection(REG_COL).doc(pid).get()
        const p = unwrapDoc(pSnap)
        if (!p || p.activity_id !== car.activity_id) {
          throw new Error('部分所选搭车人已不存在，请刷新后重试')
        }
        if (p.status !== 'CONFIRMED' || p.travel_mode !== 'RIDE') {
          throw new Error(`「${p.user_nickname || '队友'}」当前不在待搭车状态`)
        }
        if (p.car_id) {
          throw new Error(`晚了一步，「${p.user_nickname || '队友'}」已加入其他同行车辆`)
        }
        passengers.push(p)
      }

      const totalNeed = passengers.reduce((sum, p) => sum + Number(p.party_size || 1), 0)
      const occ = Number(car.occupied_seats || 0)
      const total = Number(car.total_passenger_seats || 0)
      if (occ + totalNeed > total) {
        throw new Error(`余座不足（共需 ${totalNeed} 座，你车仅剩 ${Math.max(0, total - occ)} 座）`)
      }

      await transaction.collection(CAR_COL).doc(carId).update({
        occupied_seats: occ + totalNeed,
        updated_at: now,
      })

      for (const p of passengers) {
        const chosenStop = resolveCarStopChoice(
          car,
          stopAssignments[p._id] || null,
          p.pickup_lat,
          p.pickup_lng,
          true,
        )
        const stopTime = chosenStop.pickup_time ? `（预计 ${chosenStop.pickup_time}）` : ''
        await transaction.collection(REG_COL).doc(p._id).update({
          car_id: carId,
          assigned_stop_id: chosenStop.stop_id,
          pickup_point: chosenStop.name,
          pickup_lat: chosenStop.lat,
          pickup_lng: chosenStop.lng,
          driver_action_notice: `车主 [${car.driver_nickname}] 已邀请你搭车，约定上车点：${chosenStop.name}${stopTime}，不合适可随时换站`,
          updated_at: now,
        })
      }

      await transaction.commit()
      return ok(await loadActivityBundle(car.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('PICK_FAIL', err.message || '批量捞人失败，请重试')
    }
  },

  async driverRemovePassenger(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const carId = String(params.carId || '').trim()
    const passengerRegId = String(params.passengerRegId || '').trim()

    const now = Date.now()
    const transaction = await db.startTransaction()
    try {
      const carSnap = await transaction.collection(CAR_COL).doc(carId).get()
      const car = unwrapDoc(carSnap)
      if (!car) throw new Error('车辆不存在')
      if (car.driver_openid !== openid) throw new Error('仅车主本人可移出乘客')

      const pSnap = await transaction.collection(REG_COL).doc(passengerRegId).get()
      const passenger = unwrapDoc(pSnap)
      if (!passenger || passenger.car_id !== carId) {
        throw new Error('该乘客已不在你车上')
      }

      const size = Number(passenger.party_size || 1)
      await transaction.collection(CAR_COL).doc(carId).update({
        occupied_seats: Math.max(0, Number(car.occupied_seats || 0) - size),
        updated_at: now,
      })
      await transaction.collection(REG_COL).doc(passengerRegId).update({
        car_id: null,
        assigned_stop_id: null,
        driver_action_notice: `你已被移出 [${car.driver_nickname}] 的车，已回到待搭车池，请重新选座`,
        updated_at: now,
      })

      await transaction.commit()
      return ok(await loadActivityBundle(car.activity_id, openid))
    } catch (err) {
      await transaction.rollback()
      return fail('REMOVE_FAIL', err.message || '移出失败')
    }
  },

  async driverToggleLock(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const carId = String(params.carId || '').trim()
    const isLocked = Boolean(params.isLocked)

    const carRes = await db.collection(CAR_COL).doc(carId).get()
    const car = carRes.data && carRes.data[0]
    if (!car) return fail('NOT_FOUND', '车辆不存在')
    if (car.driver_openid !== openid) return fail('FORBIDDEN', '仅车主可操作锁车')

    await db.collection(CAR_COL).doc(carId).update({
      is_locked: isLocked,
      updated_at: Date.now(),
    })

    return ok(await loadActivityBundle(car.activity_id, openid))
  },

  async dismissNotice(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) return fail('UNAUTHORIZED', '登录状态已过期，请重试')
    const registrationId = String(params.registrationId || '').trim()
    const regRes = await db.collection(REG_COL).doc(registrationId).get()
    const reg = regRes.data && regRes.data[0]
    if (!reg || reg.user_openid !== openid) return fail('FORBIDDEN', '无权操作')

    await db.collection(REG_COL).doc(registrationId).update({
      driver_action_notice: null,
    })
    return ok({ dismissed: true })
  },
}
