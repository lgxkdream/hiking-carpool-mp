import {
  Activity,
  ActivityDetail,
  ActivityOverviewResult,
  ActivityPageResult,
  ActivityPayload,
  ActivityStatus,
  ActivitySummary,
  Car,
  CarPickupStop,
  Registration,
  RegistrationPayload,
  RegistrationStatus,
  UserProfile,
} from '@/types/hiking'
import { findNearestStopId, getCarPickupStops } from '@/utils/carStops'
import { matchesActivityQuery } from '@/utils/search'

const STORAGE_KEY = 'hiking_carpool_mock_db_v4'
const ACTIVE_STATUSES: RegistrationStatus[] = ['PENDING_APPROVAL', 'CONFIRMED', 'WAITLIST']
const MOCK_ME_OPENID = 'mock_openid_me'

interface MockDB {
  users: UserProfile[]
  activities: Activity[]
  registrations: Registration[]
  cars: Array<Omit<Car, 'passengers' | 'remaining_seats'>>
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function buildSeedDB(): MockDB {
  const now = Date.now()
  const day = 24 * 60 * 60 * 1000
  // 将默认活动定在未来 3 天早上 07:30
  const start = new Date(now + 3 * day)
  start.setHours(7, 30, 0, 0)
  const startTime = start.getTime()
  const deadlineTime = startTime - 12 * 60 * 60 * 1000

  const me: UserProfile = {
    openid: MOCK_ME_OPENID,
    nickname: '山风（演示号）',
    avatar_url: '',
    created_at: now - day,
    updated_at: now - day,
  }

  const actId = 'mock_act_xiangshan'
  const car1Id = 'mock_car_1'
  const car2Id = 'mock_car_2'

  const act: Activity = {
    _id: actId,
    creator_openid: MOCK_ME_OPENID,
    creator_nickname: me.nickname,
    creator_avatar: '',
    title: '香山大环线 · 暮光拉练',
    start_time: startTime,
    deadline_time: deadlineTime,
    meeting_point_name: '香山公园东门停车场',
    meeting_address: '北京市海淀区买卖街40号',
    meeting_lat: 39.9923,
    meeting_lng: 116.1912,
    max_participants: 12,
    confirmed_count: 9,
    need_approval: false,
    status: 'OPEN',
    track_platform: '2BULU',
    track_ref: '两步路轨迹编号：7829410（复制去 App 搜索）',
    distance_km: 12.5,
    elevation_m: 820,
    duration_h: 5.5,
    difficulty: 'INTERMEDIATE',
    cover_image: '',
    track_images: [],
    description: '带足 2L 热水、路餐、头灯与防滑冰爪，全程稳步推进。油费与过路费线下车内 AA。',
    extra_disclaimer: '冬日天黑较早，请务必自备头灯和保暖羽绒。',
    created_at: now - 2 * day,
    updated_at: now - day,
  }

  const start2 = new Date(now + 7 * day)
  start2.setHours(8, 30, 0, 0)
  const act2: Activity = {
    _id: 'mock_act_pofengling',
    creator_openid: MOCK_ME_OPENID,
    creator_nickname: me.nickname,
    creator_avatar: '',
    title: '坡峰岭轻徒步 · 拾光漫步',
    start_time: start2.getTime(),
    deadline_time: start2.getTime() - 12 * 3600 * 1000,
    meeting_point_name: '坡峰岭景区南门广场',
    meeting_address: '北京市房山区周口店镇黄山店村',
    meeting_lat: 39.7267,
    meeting_lng: 115.8624,
    max_participants: 16,
    confirmed_count: 4,
    need_approval: false,
    status: 'OPEN',
    track_platform: 'FOOOOOOT',
    track_ref: '六只脚编号：4510829',
    distance_km: 7.2,
    elevation_m: 360,
    duration_h: 3.0,
    difficulty: 'EASY',
    cover_image: '',
    track_images: [],
    description: '休闲拍照局，路线平缓友好，欢迎新手队友同行，沿途可带保温杯和热咖啡。',
    extra_disclaimer: '',
    created_at: now - day,
    updated_at: now - 12 * 3600 * 1000,
  }

  const registrations: Registration[] = [
    {
      _id: 'mock_reg_driver1',
      activity_id: actId,
      user_openid: 'mock_user_wang',
      user_nickname: '老王',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'DRIVE_SHARE',
      pickup_point: '',
      remark: 'SUV 后备箱宽敞，准时出发',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 20 * 3600 * 1000,
      updated_at: now - 20 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_p1',
      activity_id: actId,
      user_openid: 'mock_user_li',
      user_nickname: '小李',
      user_avatar: '',
      party_size: 2,
      companions_note: '家属',
      travel_mode: 'RIDE',
      pickup_point: '大望路地铁口',
      pickup_lat: 39.9082,
      pickup_lng: 116.4768,
      remark: '会带热姜茶分享',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: car1Id,
      assigned_stop_id: 'stop_car1_1',
      driver_action_notice: null,
      created_at: now - 18 * 3600 * 1000,
      updated_at: now - 18 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_p2',
      activity_id: actId,
      user_openid: 'mock_user_hua',
      user_nickname: '阿花',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'RIDE',
      pickup_point: '惠新西街南口',
      pickup_lat: 39.9772,
      pickup_lng: 116.4176,
      remark: '',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: car1Id,
      assigned_stop_id: 'stop_car1_2',
      driver_action_notice: null,
      created_at: now - 17 * 3600 * 1000,
      updated_at: now - 17 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_driver2',
      activity_id: actId,
      user_openid: 'mock_user_zhuang',
      user_nickname: '大壮',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'DRIVE_SHARE',
      pickup_point: '',
      remark: '电车，舒适安静',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 15 * 3600 * 1000,
      updated_at: now - 15 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_p3',
      activity_id: actId,
      user_openid: 'mock_user_ming',
      user_nickname: '小明',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'RIDE',
      pickup_point: '北宫门地铁站',
      pickup_lat: 40.0021,
      pickup_lng: 116.2775,
      remark: '',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: car2Id,
      driver_action_notice: null,
      created_at: now - 12 * 3600 * 1000,
      updated_at: now - 12 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_waitcar',
      activity_id: actId,
      user_openid: 'mock_user_tang',
      user_nickname: '汤圆',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'RIDE',
      pickup_point: '西二旗地铁口',
      pickup_lat: 40.0531,
      pickup_lng: 116.3061,
      remark: '求顺路好心车主捞一下',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 10 * 3600 * 1000,
      updated_at: now - 10 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_waitcar2',
      activity_id: actId,
      user_openid: 'mock_user_azhe',
      user_nickname: '阿哲',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'RIDE',
      pickup_point: '五道口地铁站 B 口',
      pickup_lat: 39.9929,
      pickup_lng: 116.3379,
      remark: '装备轻量，准时到站',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 9 * 3600 * 1000,
      updated_at: now - 9 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_solo',
      activity_id: actId,
      user_openid: 'mock_user_zhao',
      user_nickname: '老赵',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'DRIVE_SOLO',
      pickup_point: '',
      remark: '早到先拍日出',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 8 * 3600 * 1000,
      updated_at: now - 8 * 3600 * 1000,
    },
    {
      _id: 'mock_reg_self',
      activity_id: actId,
      user_openid: 'mock_user_mei',
      user_nickname: '小美',
      user_avatar: '',
      party_size: 1,
      companions_note: '',
      travel_mode: 'SELF',
      pickup_point: '',
      remark: '西郊线直达东门',
      disclaimer_accepted_at: now - day,
      status: 'CONFIRMED',
      car_id: null,
      driver_action_notice: null,
      created_at: now - 6 * 3600 * 1000,
      updated_at: now - 6 * 3600 * 1000,
    },
  ]

  const cars: MockDB['cars'] = [
    {
      _id: car1Id,
      activity_id: actId,
      registration_id: 'mock_reg_driver1',
      driver_openid: 'mock_user_wang',
      driver_nickname: '老王',
      driver_avatar: '',
      total_passenger_seats: 3,
      occupied_seats: 3,
      departure_area: '望京 / 东四环沿线',
      departure_lat: 39.9968,
      departure_lng: 116.4701,
      departure_time: '06:40',
      pickup_stops: [
        {
          stop_id: 'stop_car1_1',
          name: '大望路地铁站 A 口',
          address: '北京市朝阳区大望路地铁站',
          lat: 39.9082,
          lng: 116.4768,
          pickup_time: '06:40',
        },
        {
          stop_id: 'stop_car1_2',
          name: '惠新西街南口地铁站',
          address: '北京市朝阳区惠新西街南口',
          lat: 39.9772,
          lng: 116.4176,
          pickup_time: '07:05',
        },
      ],
      car_note: '油费过路费车内 AA，不抽烟',
      is_locked: false,
      status: 'ACTIVE',
      created_at: now - 20 * 3600 * 1000,
      updated_at: now - 17 * 3600 * 1000,
    },
    {
      _id: car2Id,
      activity_id: actId,
      registration_id: 'mock_reg_driver2',
      driver_openid: 'mock_user_zhuang',
      driver_nickname: '大壮',
      driver_avatar: '',
      total_passenger_seats: 3,
      occupied_seats: 1,
      departure_area: '海淀黄庄 / 北四环',
      departure_lat: 39.9762,
      departure_lng: 116.3175,
      departure_time: '07:00',
      car_note: '余 2 座，电费象征性 AA',
      is_locked: false,
      status: 'ACTIVE',
      created_at: now - 15 * 3600 * 1000,
      updated_at: now - 12 * 3600 * 1000,
    },
  ]

  return {
    users: [me],
    activities: [act, act2],
    registrations: [
      ...registrations,
      {
        _id: 'mock_reg_pofeng_1',
        activity_id: act2._id,
        user_openid: 'mock_user_qing',
        user_nickname: '清风',
        user_avatar: '',
        party_size: 2,
        companions_note: '朋友',
        travel_mode: 'DRIVE_SHARE',
        pickup_point: '',
        remark: '从西直门出发',
        disclaimer_accepted_at: now - day,
        status: 'CONFIRMED',
        car_id: null,
        driver_action_notice: null,
        created_at: now - 8 * 3600 * 1000,
        updated_at: now - 8 * 3600 * 1000,
      },
      {
        _id: 'mock_reg_pofeng_2',
        activity_id: act2._id,
        user_openid: 'mock_user_lin',
        user_nickname: '林间',
        user_avatar: '',
        party_size: 2,
        companions_note: '家属',
        travel_mode: 'SELF',
        pickup_point: '',
        remark: '',
        disclaimer_accepted_at: now - day,
        status: 'CONFIRMED',
        car_id: null,
        driver_action_notice: null,
        created_at: now - 4 * 3600 * 1000,
        updated_at: now - 4 * 3600 * 1000,
      },
    ],
    cars: [
      ...cars,
      {
        _id: 'mock_car_pofeng_1',
        activity_id: act2._id,
        registration_id: 'mock_reg_pofeng_1',
        driver_openid: 'mock_user_qing',
        driver_nickname: '清风',
        driver_avatar: '',
        total_passenger_seats: 2,
        occupied_seats: 0,
        departure_area: '西直门 / 房山线沿线',
        departure_lat: 39.9403,
        departure_lng: 116.3554,
        departure_time: '07:20',
        car_note: 'SUV 舒适宽敞，油费线下 AA',
        is_locked: false,
        status: 'ACTIVE',
        created_at: now - 8 * 3600 * 1000,
        updated_at: now - 8 * 3600 * 1000,
      },
    ],
  }
}

function loadDB(): MockDB {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw && typeof raw === 'object' && Array.isArray(raw.activities)) {
      return raw as MockDB
    }
  } catch {
    // ignore
  }
  const seed = buildSeedDB()
  saveDB(seed)
  return seed
}

function saveDB(db: MockDB): void {
  try {
    uni.setStorageSync(STORAGE_KEY, db)
  } catch {
    // ignore
  }
}

function getMe(db: MockDB): UserProfile {
  let u = db.users.find((x) => x.openid === MOCK_ME_OPENID)
  if (!u) {
    u = { openid: MOCK_ME_OPENID, nickname: '山风（演示号）', avatar_url: '' }
    db.users.push(u)
  }
  return u
}

function assembleDetail(db: MockDB, activityId: string): ActivityDetail {
  const activity = db.activities.find((a) => a._id === activityId)
  if (!activity) throw new Error('行程不存在或已删除')

  const actRegs = db.registrations.filter(
    (r) => r.activity_id === activityId && ACTIVE_STATUSES.includes(r.status),
  )
  const confirmedRegs = actRegs.filter((r) => r.status === 'CONFIRMED')
  const pendingRegs = actRegs.filter((r) => r.status === 'PENDING_APPROVAL')
  const waitlistRegs = actRegs
    .filter((r) => r.status === 'WAITLIST')
    .sort((a, b) => a.created_at - b.created_at)

  const cars: Car[] = db.cars
    .filter((c) => c.activity_id === activityId && c.status === 'ACTIVE')
    .sort((a, b) => a.created_at - b.created_at)
    .map((c) => {
      const passengers = confirmedRegs
        .filter((r) => r.travel_mode === 'RIDE' && r.car_id === c._id)
        .sort((a, b) => a.created_at - b.created_at)
      const occupied = passengers.reduce((s, p) => s + p.party_size, 0)
      return {
        ...c,
        pickup_stops: getCarPickupStops(c),
        occupied_seats: occupied,
        remaining_seats: Math.max(0, c.total_passenger_seats - occupied),
        passengers,
      }
    })

  const carpoolPool = confirmedRegs
    .filter((r) => r.travel_mode === 'RIDE' && !r.car_id)
    .sort((a, b) => a.created_at - b.created_at)
  const otherRegs = confirmedRegs
    .filter((r) => r.travel_mode === 'DRIVE_SOLO' || r.travel_mode === 'SELF')
    .sort((a, b) => a.created_at - b.created_at)
  const confirmedCount = confirmedRegs.reduce((s, r) => s + r.party_size, 0)
  const myReg = actRegs.find((r) => r.user_openid === MOCK_ME_OPENID) || null
  const myCar =
    myReg && myReg.travel_mode === 'DRIVE_SHARE'
      ? cars.find((c) => c.registration_id === myReg._id) || null
      : null
  const waitlistPosition =
    myReg && myReg.status === 'WAITLIST'
      ? waitlistRegs.findIndex((r) => r._id === myReg._id) + 1
      : 0

  const isCreator = activity.creator_openid === MOCK_ME_OPENID
  const rawQr = String(activity.group_qrcode || '').trim()
  const hasQr = Boolean(rawQr)
  const canViewQr = hasQr && (isCreator || myReg?.status === 'CONFIRMED')

  return {
    activity: {
      ...activity,
      confirmed_count: confirmedCount,
      has_group_qrcode: hasQr,
      group_qrcode: canViewQr ? rawQr : '',
    },
    cars,
    carpool_pool: carpoolPool,
    other_regs: otherRegs,
    confirmed_regs: confirmedRegs,
    pending_regs: pendingRegs,
    waitlist_regs: waitlistRegs,
    my_registration: myReg,
    my_car: myCar,
    waitlist_position: waitlistPosition,
    is_creator: isCreator,
  }
}

function promoteWaitlist(db: MockDB, activity: Activity): void {
  const actRegs = db.registrations.filter((r) => r.activity_id === activity._id)
  let confirmedCount = actRegs
    .filter((r) => r.status === 'CONFIRMED')
    .reduce((s, r) => s + r.party_size, 0)
  const waitlist = actRegs
    .filter((r) => r.status === 'WAITLIST')
    .sort((a, b) => a.created_at - b.created_at)

  for (const w of waitlist) {
    if (activity.max_participants > 0 && confirmedCount + w.party_size > activity.max_participants) {
      continue
    }
    if (activity.need_approval) {
      w.status = 'PENDING_APPROVAL'
      w.driver_action_notice = '行程有空位释放，你的候补申请已转入「待发起人审核」'
      w.updated_at = Date.now()
      continue
    }
    w.status = 'CONFIRMED'
    w.car_id = null
    w.driver_action_notice =
      w.travel_mode === 'RIDE'
        ? '已从候补队列自动转正！请尽快选择顺路车辆或等待车主捞人'
        : '已从候补队列自动转正！'
    w.updated_at = Date.now()
    confirmedCount += w.party_size
    if (w.travel_mode === 'DRIVE_SHARE') {
      const pc = w._pending_car
      db.cars.push({
        _id: genId('mock_car'),
        activity_id: activity._id,
        registration_id: w._id,
        driver_openid: w.user_openid,
        driver_nickname: w.user_nickname,
        driver_avatar: w.user_avatar,
        total_passenger_seats: pc?.total_passenger_seats || 3,
        occupied_seats: 0,
        departure_area: pc?.departure_area || '待补充',
        departure_lat: pc?.departure_lat || 0,
        departure_lng: pc?.departure_lng || 0,
        departure_time: pc?.departure_time || '',
        car_note: pc?.car_note || '',
        is_locked: false,
        status: 'ACTIVE',
        created_at: Date.now(),
        updated_at: Date.now(),
      })
    }
  }
  activity.confirmed_count = confirmedCount
}

export const mockEngine = {
  async ensureSession(): Promise<{ token: string; user: UserProfile }> {
    const db = loadDB()
    return { token: 'mock_token', user: getMe(db) }
  },

  async updateProfile(nickname: string, avatarUrl: string): Promise<UserProfile> {
    const db = loadDB()
    const me = getMe(db)
    me.nickname = nickname
    me.avatar_url = avatarUrl
    me.updated_at = Date.now()
    db.activities.forEach((a) => {
      if (a.creator_openid === me.openid) {
        a.creator_nickname = nickname
        a.creator_avatar = avatarUrl
      }
    })
    db.registrations.forEach((r) => {
      if (r.user_openid === me.openid) {
        r.user_nickname = nickname
        r.user_avatar = avatarUrl
      }
    })
    db.cars.forEach((c) => {
      if (c.driver_openid === me.openid) {
        c.driver_nickname = nickname
        c.driver_avatar = avatarUrl
      }
    })
    saveDB(db)
    return { ...me }
  },

  async listMyActivitiesOverview(pageSize = 15): Promise<ActivityOverviewResult> {
    const size = Math.min(30, Math.max(5, Math.floor(Number(pageSize) || 15)))
    const [allJoined, allCreated] = await Promise.all([
      this.listMyActivities('joined'),
      this.listMyActivities('created'),
    ])
    const joined = allJoined.slice(0, size)
    const created = allCreated.slice(0, size)
    return {
      joined,
      created,
      joinedHasMore: allJoined.length > size,
      createdHasMore: allCreated.length > size,
      joinedTotal: allJoined.length,
      createdTotal: allCreated.length,
    }
  },

  async listMyActivitiesPage(
    tab: 'joined' | 'created',
    page = 1,
    pageSize = 15,
  ): Promise<ActivityPageResult> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1))
    const size = Math.min(30, Math.max(5, Math.floor(Number(pageSize) || 15)))
    const all = await this.listMyActivities(tab)
    const start = (safePage - 1) * size
    const items = all.slice(start, start + size)
    return {
      items,
      hasMore: start + size < all.length,
      total: all.length,
      page: safePage,
    }
  },

  async searchMyActivities(
    keyword: string,
    tab: 'all' | 'joined' | 'created' = 'all',
    limit = 30,
  ): Promise<{ joined: ActivitySummary[]; created: ActivitySummary[] }> {
    const q = String(keyword || '').trim()
    if (!q) return { joined: [], created: [] }
    const size = Math.min(50, Math.max(10, Math.floor(Number(limit) || 30)))
    const [joined, created] = await Promise.all([
      tab === 'all' || tab === 'joined'
        ? this.listMyActivities('joined').then((list) =>
            list.filter((item) => matchesActivityQuery(item, q)).slice(0, size),
          )
        : Promise.resolve([]),
      tab === 'all' || tab === 'created'
        ? this.listMyActivities('created').then((list) =>
            list.filter((item) => matchesActivityQuery(item, q)).slice(0, size),
          )
        : Promise.resolve([]),
    ])
    return { joined, created }
  },

  async listMyActivities(tab: 'joined' | 'created'): Promise<ActivitySummary[]> {
    const db = loadDB()
    const activities =
      tab === 'created'
        ? db.activities
            .filter((a) => a.creator_openid === MOCK_ME_OPENID)
            .sort((a, b) => b.created_at - a.created_at)
        : db.activities
            .filter((a) =>
              db.registrations.some(
                (r) =>
                  r.activity_id === a._id &&
                  r.user_openid === MOCK_ME_OPENID &&
                  ACTIVE_STATUSES.includes(r.status),
              ),
            )
            .sort((a, b) => b.start_time - a.start_time)

    return activities.map((act) => {
      const detail = assembleDetail(db, act._id)
      let myBadge = ''
      const mr = detail.my_registration
      if (mr) {
        if (mr.status === 'PENDING_APPROVAL') myBadge = '待审核'
        else if (mr.status === 'WAITLIST') myBadge = `候补第${detail.waitlist_position}位`
        else if (mr.travel_mode === 'DRIVE_SHARE') {
          myBadge = detail.my_car
            ? detail.my_car.is_locked
              ? '车主·已锁车'
              : `车主·余${detail.my_car.remaining_seats}座`
            : '自驾可搭车'
        } else if (mr.travel_mode === 'DRIVE_SOLO') myBadge = '自驾不搭车'
        else if (mr.travel_mode === 'SELF') myBadge = '自行前往'
        else if (mr.travel_mode === 'RIDE') {
          const car = detail.cars.find((c) => c._id === mr.car_id)
          myBadge = car ? `已上[${car.driver_nickname}]的车` : '待搭车'
        }
      }
      const availableSeats = detail.cars
        .filter((c) => !c.is_locked)
        .reduce((s, c) => s + c.remaining_seats, 0)
      return {
        ...detail.activity,
        pending_count: detail.pending_regs.length,
        waitlist_count: detail.waitlist_regs.length,
        available_seats: availableSeats,
        my_badge: myBadge,
        my_status: mr ? mr.status : null,
        is_creator: detail.is_creator,
      }
    })
  },

  async getActivityDetail(activityId: string): Promise<ActivityDetail> {
    return assembleDetail(loadDB(), activityId)
  },

  async createActivity(payload: ActivityPayload): Promise<ActivityDetail & { _id: string }> {
    const db = loadDB()
    const me = getMe(db)
    const now = Date.now()
    const _id = genId('mock_act')
    const { creator_registration: cr, ...actFields } = payload

    if (cr && actFields.max_participants > 0 && cr.party_size > actFields.max_participants) {
      throw new Error(`报名人数（${cr.party_size}人）不能超过行程人数上限（${actFields.max_participants}人）`)
    }

    db.activities.unshift({
      _id,
      creator_openid: me.openid,
      creator_nickname: me.nickname,
      creator_avatar: me.avatar_url,
      ...actFields,
      confirmed_count: cr ? cr.party_size : 0,
      status: 'OPEN',
      created_at: now,
      updated_at: now,
    })

    if (cr) {
      const regId = genId('mock_reg')
      db.registrations.push({
        _id: regId,
        activity_id: _id,
        user_openid: me.openid,
        user_nickname: me.nickname,
        user_avatar: me.avatar_url,
        party_size: cr.party_size,
        companions_note: cr.companions_note,
        travel_mode: cr.travel_mode,
        pickup_point: cr.travel_mode === 'RIDE' ? cr.pickup_point : '',
        pickup_lat: cr.travel_mode === 'RIDE' ? cr.pickup_lat || 0 : 0,
        pickup_lng: cr.travel_mode === 'RIDE' ? cr.pickup_lng || 0 : 0,
        remark: cr.remark,
        disclaimer_accepted_at: now,
        status: 'CONFIRMED',
        car_id: null,
        driver_action_notice: null,
        _pending_car:
          cr.travel_mode === 'DRIVE_SHARE'
            ? {
                total_passenger_seats: cr.total_passenger_seats || 3,
                departure_area: cr.departure_area || '',
                departure_lat: cr.departure_lat || 0,
                departure_lng: cr.departure_lng || 0,
                departure_time: cr.departure_time || '',
                car_note: cr.car_note || '',
              }
            : null,
        created_at: now,
        updated_at: now,
      })

      if (cr.travel_mode === 'DRIVE_SHARE') {
        const stops: CarPickupStop[] =
          Array.isArray(cr.pickup_stops) && cr.pickup_stops.length > 0
            ? cr.pickup_stops
            : [
                {
                  stop_id: 'stop_primary',
                  name: cr.departure_area || '出发点',
                  lat: cr.departure_lat || 0,
                  lng: cr.departure_lng || 0,
                  pickup_time: cr.departure_time || '',
                },
              ]
        db.cars.push({
          _id: genId('mock_car'),
          activity_id: _id,
          registration_id: regId,
          driver_openid: me.openid,
          driver_nickname: me.nickname,
          driver_avatar: me.avatar_url,
          total_passenger_seats: cr.total_passenger_seats || 3,
          occupied_seats: 0,
          departure_area: stops[0].name,
          departure_lat: stops[0].lat,
          departure_lng: stops[0].lng,
          departure_time: stops[0].pickup_time || '',
          pickup_stops: stops,
          car_note: cr.car_note || '',
          is_locked: false,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now,
        })
      }
    }

    saveDB(db)
    return { _id, ...assembleDetail(db, _id) }
  },

  async updateActivity(activityId: string, payload: ActivityPayload): Promise<ActivityDetail> {
    const db = loadDB()
    const act = db.activities.find((a) => a._id === activityId)
    if (!act) throw new Error('行程不存在')
    const confirmedCount = db.registrations
      .filter((r) => r.activity_id === activityId && r.status === 'CONFIRMED')
      .reduce((s, r) => s + r.party_size, 0)
    if (payload.max_participants > 0 && payload.max_participants < confirmedCount) {
      throw new Error(`人数上限不能小于当前已报名人数（${confirmedCount}人）`)
    }
    Object.assign(act, payload, { confirmed_count: confirmedCount, updated_at: Date.now() })
    saveDB(db)
    return assembleDetail(db, activityId)
  },

  async updateActivityStatus(activityId: string, status: ActivityStatus): Promise<ActivityDetail> {
    const db = loadDB()
    const act = db.activities.find((a) => a._id === activityId)
    if (!act) throw new Error('行程不存在')
    act.status = status
    act.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, activityId)
  },

  async deleteActivity(activityId: string): Promise<{ deleted: boolean }> {
    const db = loadDB()
    db.cars = db.cars.filter((c) => c.activity_id !== activityId)
    db.registrations = db.registrations.filter((r) => r.activity_id !== activityId)
    db.activities = db.activities.filter((a) => a._id !== activityId)
    saveDB(db)
    return { deleted: true }
  },

  async submitRegistration(activityId: string, payload: RegistrationPayload): Promise<ActivityDetail> {
    const db = loadDB()
    const me = getMe(db)
    const act = db.activities.find((a) => a._id === activityId)
    if (!act) throw new Error('行程不存在')
    if (act.status !== 'OPEN') throw new Error('行程当前未开放报名')
    if (Date.now() > act.deadline_time) throw new Error('已过报名截止时间')
    if (!payload.disclaimer_accepted) throw new Error('请先阅读并勾选户外 AA 活动免责声明')

    const dup = db.registrations.find(
      (r) =>
        r.activity_id === activityId &&
        r.user_openid === me.openid &&
        ACTIVE_STATUSES.includes(r.status),
    )
    if (dup) throw new Error('你已经报名过该行程，请直接修改出行信息')

    const confirmedCount = db.registrations
      .filter((r) => r.activity_id === activityId && r.status === 'CONFIRMED')
      .reduce((s, r) => s + r.party_size, 0)

    let status: RegistrationStatus = 'CONFIRMED'
    let carId: string | null = null
    let assignedStopId: string | null = null
    let pickupPoint = payload.travel_mode === 'RIDE' ? payload.pickup_point : ''
    let pickupLat = payload.travel_mode === 'RIDE' ? payload.pickup_lat || 0 : 0
    let pickupLng = payload.travel_mode === 'RIDE' ? payload.pickup_lng || 0 : 0

    if (act.need_approval) {
      status = 'PENDING_APPROVAL'
    } else if (act.max_participants > 0 && confirmedCount + payload.party_size > act.max_participants) {
      status = 'WAITLIST'
    } else if (payload.travel_mode === 'RIDE' && payload.selected_car_id) {
      const detail = assembleDetail(db, activityId)
      const car = detail.cars.find((c) => c._id === payload.selected_car_id)
      if (!car) throw new Error('所选车辆不可用')
      if (car.is_locked) throw new Error('该车辆已锁定座位')
      if (car.remaining_seats < payload.party_size) throw new Error('该车余座不足')
      const stops = getCarPickupStops(car)
      const chosenStop =
        stops.find((s) => s.stop_id === payload.selected_stop_id) ||
        stops[0]
      carId = car._id
      assignedStopId = chosenStop.stop_id
      pickupPoint = chosenStop.name
      pickupLat = chosenStop.lat
      pickupLng = chosenStop.lng
    }

    const now = Date.now()
    const regId = genId('mock_reg')
    const stopsForCar: CarPickupStop[] | undefined =
      payload.travel_mode === 'DRIVE_SHARE'
        ? Array.isArray(payload.pickup_stops) && payload.pickup_stops.length > 0
          ? payload.pickup_stops
          : [
              {
                stop_id: 'stop_primary',
                name: payload.departure_area || '出发点',
                lat: payload.departure_lat || 0,
                lng: payload.departure_lng || 0,
                pickup_time: payload.departure_time || '',
              },
            ]
        : undefined
    db.registrations.push({
      _id: regId,
      activity_id: activityId,
      user_openid: me.openid,
      user_nickname: me.nickname,
      user_avatar: me.avatar_url,
      party_size: payload.party_size,
      companions_note: payload.companions_note,
      travel_mode: payload.travel_mode,
      pickup_point: pickupPoint,
      pickup_lat: pickupLat,
      pickup_lng: pickupLng,
      assigned_stop_id: assignedStopId,
      remark: payload.remark,
      disclaimer_accepted_at: now,
      status,
      car_id: carId,
      driver_action_notice: null,
      _pending_car:
        payload.travel_mode === 'DRIVE_SHARE' && stopsForCar
          ? {
              total_passenger_seats: payload.total_passenger_seats || 3,
              departure_area: stopsForCar[0].name,
              departure_lat: stopsForCar[0].lat,
              departure_lng: stopsForCar[0].lng,
              departure_time: stopsForCar[0].pickup_time || '',
              pickup_stops: stopsForCar,
              car_note: payload.car_note || '',
            }
          : null,
      created_at: now,
      updated_at: now,
    })

    if (status === 'CONFIRMED' && payload.travel_mode === 'DRIVE_SHARE' && stopsForCar) {
      db.cars.push({
        _id: genId('mock_car'),
        activity_id: activityId,
        registration_id: regId,
        driver_openid: me.openid,
        driver_nickname: me.nickname,
        driver_avatar: me.avatar_url,
        total_passenger_seats: payload.total_passenger_seats || 3,
        occupied_seats: 0,
        departure_area: stopsForCar[0].name,
        departure_lat: stopsForCar[0].lat,
        departure_lng: stopsForCar[0].lng,
        departure_time: stopsForCar[0].pickup_time || '',
        pickup_stops: stopsForCar,
        car_note: payload.car_note || '',
        is_locked: false,
        status: 'ACTIVE',
        created_at: now,
        updated_at: now,
      })
    }

    saveDB(db)
    return assembleDetail(db, activityId)
  },

  async updateRegistration(
    registrationId: string,
    payload: RegistrationPayload,
  ): Promise<ActivityDetail> {
    const db = loadDB()
    const reg = db.registrations.find((r) => r._id === registrationId)
    if (!reg) throw new Error('报名记录不存在')
    const act = db.activities.find((a) => a._id === reg.activity_id)
    if (!act) throw new Error('行程不存在')
    if (Date.now() > act.deadline_time) throw new Error('已过报名截止时间')

    const detail = assembleDetail(db, reg.activity_id)
    const oldSize = reg.party_size
    if (reg.status === 'CONFIRMED') {
      const diff = payload.party_size - oldSize
      if (diff > 0 && act.max_participants > 0 && detail.activity.confirmed_count + diff > act.max_participants) {
        throw new Error('剩余行程名额不足以增加同伴')
      }
    }

    const existingCar = db.cars.find((c) => c.registration_id === reg._id && c.status === 'ACTIVE')
    if (reg.status === 'CONFIRMED') {
      if (reg.travel_mode === 'DRIVE_SHARE' && existingCar) {
        const occ = db.registrations
          .filter((r) => r.car_id === existingCar._id && r.status === 'CONFIRMED')
          .reduce((s, r) => s + r.party_size, 0)
        if (payload.travel_mode === 'DRIVE_SHARE') {
          if ((payload.total_passenger_seats || 1) < occ) {
            throw new Error(`车上已坐 ${occ} 人，新座位数不能小于已占座人数`)
          }
          const nextStops: CarPickupStop[] =
            Array.isArray(payload.pickup_stops) && payload.pickup_stops.length > 0
              ? payload.pickup_stops
              : getCarPickupStops({
                  pickup_stops: undefined,
                  departure_area: payload.departure_area || existingCar.departure_area,
                  departure_lat: payload.departure_lat || existingCar.departure_lat,
                  departure_lng: payload.departure_lng || existingCar.departure_lng,
                  departure_time: payload.departure_time || existingCar.departure_time,
                })
          existingCar.total_passenger_seats = payload.total_passenger_seats || 1
          existingCar.departure_area = nextStops[0].name
          existingCar.departure_lat = nextStops[0].lat
          existingCar.departure_lng = nextStops[0].lng
          existingCar.departure_time = nextStops[0].pickup_time || ''
          existingCar.pickup_stops = nextStops
          existingCar.car_note = payload.car_note || ''
          existingCar.updated_at = Date.now()
          const stopMap = new Map(nextStops.map((s) => [s.stop_id, s]))
          db.registrations.forEach((p) => {
            if (p.car_id === existingCar._id && p.status === 'CONFIRMED') {
              const hit = p.assigned_stop_id ? stopMap.get(p.assigned_stop_id) : undefined
              if (hit) {
                p.pickup_point = hit.name
                p.pickup_lat = hit.lat
                p.pickup_lng = hit.lng
              } else {
                p.assigned_stop_id = nextStops[0].stop_id
                p.pickup_point = nextStops[0].name
                p.pickup_lat = nextStops[0].lat
                p.pickup_lng = nextStops[0].lng
                p.driver_action_notice = `车主 [${reg.user_nickname}] 调整了上车点，你的上车点已更新为「${nextStops[0].name}」`
              }
            }
          })
        } else {
          db.cars = db.cars.filter((c) => c._id !== existingCar._id)
          db.registrations.forEach((p) => {
            if (p.car_id === existingCar._id && p.status === 'CONFIRMED') {
              p.car_id = null
              p.assigned_stop_id = null
              p.driver_action_notice = `车主 [${reg.user_nickname}] 已调整出行方式，你已自动回到待搭车池`
            }
          })
        }
      }

      if (payload.travel_mode === 'DRIVE_SHARE' && !existingCar) {
        db.cars.push({
          _id: genId('mock_car'),
          activity_id: reg.activity_id,
          registration_id: reg._id,
          driver_openid: reg.user_openid,
          driver_nickname: reg.user_nickname,
          driver_avatar: reg.user_avatar,
          total_passenger_seats: payload.total_passenger_seats || 3,
          occupied_seats: 0,
          departure_area: payload.departure_area || '',
          departure_lat: payload.departure_lat || 0,
          departure_lng: payload.departure_lng || 0,
          departure_time: payload.departure_time || '',
          car_note: payload.car_note || '',
          is_locked: false,
          status: 'ACTIVE',
          created_at: Date.now(),
          updated_at: Date.now(),
        })
      }

      if (payload.travel_mode === 'RIDE') {
        const targetId = payload.selected_car_id === undefined ? reg.car_id : payload.selected_car_id
        if (targetId) {
          const targetCar = detail.cars.find((c) => c._id === targetId)
          if (!targetCar) throw new Error('所选车辆不可用')
          const sameCar = reg.travel_mode === 'RIDE' && reg.car_id === targetId
          if (!sameCar && targetCar.is_locked) throw new Error('该车辆已锁车')
          const effectiveOcc = sameCar ? targetCar.occupied_seats - oldSize : targetCar.occupied_seats
          if (effectiveOcc + payload.party_size > targetCar.total_passenger_seats) {
            throw new Error('该车余座不足')
          }
          reg.car_id = targetId
        } else {
          reg.car_id = null
        }
      } else {
        reg.car_id = null
      }
    }

    reg.party_size = payload.party_size
    reg.companions_note = payload.companions_note
    reg.travel_mode = payload.travel_mode
    reg.pickup_point = payload.travel_mode === 'RIDE' ? payload.pickup_point : ''
    reg.pickup_lat = payload.travel_mode === 'RIDE' ? payload.pickup_lat || 0 : 0
    reg.pickup_lng = payload.travel_mode === 'RIDE' ? payload.pickup_lng || 0 : 0
    reg.remark = payload.remark
    reg._pending_car =
      payload.travel_mode === 'DRIVE_SHARE'
        ? {
            total_passenger_seats: payload.total_passenger_seats || 3,
            departure_area: payload.departure_area || '',
            departure_lat: payload.departure_lat || 0,
            departure_lng: payload.departure_lng || 0,
            departure_time: payload.departure_time || '',
            car_note: payload.car_note || '',
          }
        : null
    reg.updated_at = Date.now()

    if (reg.status === 'CONFIRMED' && payload.party_size < oldSize) {
      promoteWaitlist(db, act)
    }

    saveDB(db)
    return assembleDetail(db, reg.activity_id)
  },

  async cancelRegistration(registrationId: string): Promise<ActivityDetail> {
    const db = loadDB()
    const reg = db.registrations.find((r) => r._id === registrationId)
    if (!reg) throw new Error('报名记录不存在')
    const act = db.activities.find((a) => a._id === reg.activity_id)
    if (!act) throw new Error('行程不存在')

    const driverCar = db.cars.find((c) => c.registration_id === reg._id && c.status === 'ACTIVE')
    if (driverCar) {
      db.cars = db.cars.filter((c) => c._id !== driverCar._id)
      db.registrations.forEach((p) => {
        if (p.car_id === driverCar._id && p.status === 'CONFIRMED') {
          p.car_id = null
          p.driver_action_notice = `车主 [${reg.user_nickname}] 已取消报名，你已自动回到待搭车池`
        }
      })
    }

    db.registrations = db.registrations.filter((r) => r._id !== registrationId)
    promoteWaitlist(db, act)
    saveDB(db)
    return assembleDetail(db, reg.activity_id)
  },

  async reviewRegistration(
    registrationId: string,
    decision: 'approve' | 'reject',
    allowOverflow: boolean,
  ): Promise<ActivityDetail> {
    const db = loadDB()
    const reg = db.registrations.find((r) => r._id === registrationId)
    if (!reg) throw new Error('报名记录不存在')
    const act = db.activities.find((a) => a._id === reg.activity_id)
    if (!act) throw new Error('行程不存在')

    if (decision === 'reject') {
      db.registrations = db.registrations.filter((r) => r._id !== registrationId)
    } else {
      const detail = assembleDetail(db, act._id)
      if (
        act.max_participants > 0 &&
        detail.activity.confirmed_count + reg.party_size > act.max_participants
      ) {
        if (!allowOverflow) {
          const err: any = new Error('当前名额已满，是否临时扩容并通过？')
          err.errCode = 'CAPACITY_FULL'
          throw err
        }
        act.max_participants = detail.activity.confirmed_count + reg.party_size
      }
      reg.status = 'CONFIRMED'
      reg.driver_action_notice =
        reg.travel_mode === 'RIDE' ? '审核已通过！请选座或等待车主捞人' : '审核已通过！'
      if (reg.travel_mode === 'DRIVE_SHARE') {
        const pc = reg._pending_car
        db.cars.push({
          _id: genId('mock_car'),
          activity_id: act._id,
          registration_id: reg._id,
          driver_openid: reg.user_openid,
          driver_nickname: reg.user_nickname,
          driver_avatar: reg.user_avatar,
          total_passenger_seats: pc?.total_passenger_seats || 3,
          occupied_seats: 0,
          departure_area: pc?.departure_area || '待补充',
          departure_lat: pc?.departure_lat || 0,
          departure_lng: pc?.departure_lng || 0,
          departure_time: pc?.departure_time || '',
          car_note: pc?.car_note || '',
          is_locked: false,
          status: 'ACTIVE',
          created_at: Date.now(),
          updated_at: Date.now(),
        })
      }
    }
    reg.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, act._id)
  },

  async selectCar(
    registrationId: string,
    targetCarId: string | null,
    targetStopId?: string | null,
  ): Promise<ActivityDetail> {
    const db = loadDB()
    const reg = db.registrations.find((r) => r._id === registrationId)
    if (!reg) throw new Error('报名记录不存在')
    const detail = assembleDetail(db, reg.activity_id)
    if (Date.now() > detail.activity.deadline_time) throw new Error('已过报名截止时间')
    if (targetCarId) {
      const car = detail.cars.find((c) => c._id === targetCarId)
      if (!car) throw new Error('车辆不可用')
      const sameCar = reg.car_id === targetCarId
      if (!sameCar && car.is_locked) throw new Error('该车辆已锁定座位')
      if (!sameCar && car.remaining_seats < reg.party_size) {
        throw new Error(`余座不足（需 ${reg.party_size} 座，仅剩 ${car.remaining_seats} 座）`)
      }
      const stops = getCarPickupStops(car)
      const chosen = stops.find((s) => s.stop_id === targetStopId) || stops[0]
      reg.car_id = targetCarId
      reg.assigned_stop_id = chosen.stop_id
      reg.pickup_point = chosen.name
      reg.pickup_lat = chosen.lat
      reg.pickup_lng = chosen.lng
    } else {
      reg.car_id = null
      reg.assigned_stop_id = null
    }
    reg.driver_action_notice = null
    reg.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, reg.activity_id)
  },

  async driverPickPassenger(
    carId: string,
    passengerRegId: string,
    assignedStopId?: string | null,
  ): Promise<ActivityDetail> {
    const db = loadDB()
    const carRaw = db.cars.find((c) => c._id === carId)
    if (!carRaw) throw new Error('车辆不存在')
    const detail = assembleDetail(db, carRaw.activity_id)
    const car = detail.cars.find((c) => c._id === carId)
    if (!car) throw new Error('车辆不可用')
    if (car.is_locked) throw new Error('请先解锁车辆再捞人')
    const p = db.registrations.find((r) => r._id === passengerRegId)
    if (!p || p.car_id) throw new Error('TA 已经加入其他同行车辆了')
    if (p.party_size > car.remaining_seats) {
      throw new Error(`余座不足（TA 需 ${p.party_size} 座，仅剩 ${car.remaining_seats} 座）`)
    }
    const stops = getCarPickupStops(car)
    const stopId =
      (assignedStopId && stops.some((s) => s.stop_id === assignedStopId) && assignedStopId) ||
      findNearestStopId(stops, p.pickup_lat, p.pickup_lng)
    const chosen = stops.find((s) => s.stop_id === stopId) || stops[0]
    p.car_id = carId
    p.assigned_stop_id = chosen.stop_id
    p.pickup_point = chosen.name
    p.pickup_lat = chosen.lat
    p.pickup_lng = chosen.lng
    p.driver_action_notice = `车主 [${car.driver_nickname}] 已邀请你搭车，约定上车点：${chosen.name}`
    p.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, car.activity_id)
  },

  async driverPickPassengers(
    carId: string,
    passengerRegIds: string[],
    stopAssignments?: Record<string, string>,
  ): Promise<ActivityDetail> {
    const db = loadDB()
    const carRaw = db.cars.find((c) => c._id === carId)
    if (!carRaw) throw new Error('车辆不存在')
    const detail = assembleDetail(db, carRaw.activity_id)
    const car = detail.cars.find((c) => c._id === carId)
    if (!car) throw new Error('车辆不可用')
    if (car.is_locked) throw new Error('请先解锁车辆再捞人')

    const uniqueIds = [...new Set(passengerRegIds.filter(Boolean))]
    if (uniqueIds.length === 0) throw new Error('请至少选择一位待搭车队友')

    const passengers = uniqueIds.map((pid) => {
      const p = db.registrations.find((r) => r._id === pid)
      if (!p || p.activity_id !== car.activity_id) throw new Error('部分所选搭车人已不存在')
      if (p.status !== 'CONFIRMED' || p.travel_mode !== 'RIDE') {
        throw new Error(`「${p.user_nickname}」当前不在待搭车状态`)
      }
      if (p.car_id) throw new Error(`晚了一步，「${p.user_nickname}」已加入其他同行车辆`)
      return p
    })

    const totalNeed = passengers.reduce((s, p) => s + p.party_size, 0)
    if (totalNeed > car.remaining_seats) {
      throw new Error(`余座不足（共需 ${totalNeed} 座，仅剩 ${car.remaining_seats} 座）`)
    }

    const stops = getCarPickupStops(car)
    const now = Date.now()
    passengers.forEach((p) => {
      const reqStopId = stopAssignments?.[p._id]
      const stopId =
        (reqStopId && stops.some((s) => s.stop_id === reqStopId) && reqStopId) ||
        findNearestStopId(stops, p.pickup_lat, p.pickup_lng)
      const chosen = stops.find((s) => s.stop_id === stopId) || stops[0]
      p.car_id = carId
      p.assigned_stop_id = chosen.stop_id
      p.pickup_point = chosen.name
      p.pickup_lat = chosen.lat
      p.pickup_lng = chosen.lng
      p.driver_action_notice = `车主 [${car.driver_nickname}] 已邀请你搭车，约定上车点：${chosen.name}`
      p.updated_at = now
    })
    saveDB(db)
    return assembleDetail(db, car.activity_id)
  },

  async driverRemovePassenger(carId: string, passengerRegId: string): Promise<ActivityDetail> {
    const db = loadDB()
    const car = db.cars.find((c) => c._id === carId)
    const p = db.registrations.find((r) => r._id === passengerRegId)
    if (!car || !p) throw new Error('数据不存在')
    p.car_id = null
    p.assigned_stop_id = null
    p.driver_action_notice = `你已被移出 [${car.driver_nickname}] 的车，请重新选座`
    p.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, car.activity_id)
  },

  async driverToggleLock(carId: string, isLocked: boolean): Promise<ActivityDetail> {
    const db = loadDB()
    const car = db.cars.find((c) => c._id === carId)
    if (!car) throw new Error('车辆不存在')
    car.is_locked = isLocked
    car.updated_at = Date.now()
    saveDB(db)
    return assembleDetail(db, car.activity_id)
  },

  async dismissNotice(registrationId: string): Promise<void> {
    const db = loadDB()
    const reg = db.registrations.find((r) => r._id === registrationId)
    if (reg) {
      reg.driver_action_notice = null
      saveDB(db)
    }
  },
}
