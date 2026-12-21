import { normalizeCloudImageUrl } from '@/utils/cloudUrl'

export type TrackPlatform = '2BULU' | 'FOOOOOOT' | 'OTHER'
export type DifficultyLevel = 'EASY' | 'BEGINNER' | 'INTERMEDIATE' | 'HARD'
export type ActivityStatus = 'OPEN' | 'CLOSED' | 'CANCELLED'
export type TravelMode = 'DRIVE_SHARE' | 'DRIVE_SOLO' | 'RIDE' | 'SELF'
export type RegistrationStatus =
  | 'PENDING_APPROVAL'
  | 'CONFIRMED'
  | 'WAITLIST'
  | 'CANCELLED'
  | 'REJECTED'

export interface UserProfile {
  openid: string
  nickname: string
  avatar_url: string
  created_at?: number
  updated_at?: number
}

export interface Activity {
  _id: string
  creator_openid: string
  creator_nickname: string
  creator_avatar: string
  title: string
  start_time: number
  deadline_time: number
  meeting_point_name: string
  meeting_address: string
  meeting_lat: number
  meeting_lng: number
  max_participants: number
  confirmed_count: number
  need_approval: boolean
  status: ActivityStatus
  track_platform: TrackPlatform
  track_ref: string
  distance_km: number
  elevation_m: number
  duration_h: number
  difficulty: DifficultyLevel
  cover_image?: string
  group_qrcode?: string
  has_group_qrcode?: boolean
  track_images: string[]
  description: string
  extra_disclaimer: string
  created_at: number
  updated_at: number
}

export interface ActivitySummary extends Activity {
  pending_count: number
  waitlist_count: number
  available_seats: number
  my_badge: string
  my_status: RegistrationStatus | null
  is_creator: boolean
}

export interface ActivityOverviewResult {
  joined: ActivitySummary[]
  created: ActivitySummary[]
  joinedHasMore: boolean
  createdHasMore: boolean
  joinedTotal: number
  createdTotal: number
}

export interface ActivityPageResult {
  items: ActivitySummary[]
  hasMore: boolean
  total: number
  page: number
}

export interface CarPickupStop {
  stop_id: string
  name: string
  address?: string
  lat: number
  lng: number
  pickup_time?: string
}

export interface Registration {
  _id: string
  activity_id: string
  user_openid: string
  user_nickname: string
  user_avatar: string
  party_size: number
  companions_note: string
  travel_mode: TravelMode
  pickup_point: string
  pickup_lat?: number
  pickup_lng?: number
  assigned_stop_id?: string | null
  remark: string
  disclaimer_accepted_at: number
  status: RegistrationStatus
  car_id: string | null
  driver_action_notice: string | null
  _pending_car?: {
    total_passenger_seats: number
    departure_area: string
    departure_lat?: number
    departure_lng?: number
    departure_time: string
    pickup_stops?: CarPickupStop[]
    car_note: string
  } | null
  created_at: number
  updated_at: number
}

export interface Car {
  _id: string
  activity_id: string
  registration_id: string
  driver_openid: string
  driver_nickname: string
  driver_avatar: string
  total_passenger_seats: number
  occupied_seats: number
  remaining_seats: number
  departure_area: string
  departure_lat?: number
  departure_lng?: number
  departure_time: string
  pickup_stops?: CarPickupStop[]
  car_note: string
  is_locked: boolean
  status: 'ACTIVE' | 'INACTIVE'
  passengers: Registration[]
  created_at: number
  updated_at: number
}

export interface ActivityDetail {
  activity: Activity
  cars: Car[]
  carpool_pool: Registration[]
  other_regs: Registration[]
  confirmed_regs: Registration[]
  pending_regs: Registration[]
  waitlist_regs: Registration[]
  my_registration: Registration | null
  my_car: Car | null
  waitlist_position: number
  is_creator: boolean
}

export interface CreatorRegistrationPayload {
  party_size: number
  companions_note: string
  travel_mode: TravelMode
  pickup_point: string
  pickup_lat?: number
  pickup_lng?: number
  remark: string
  total_passenger_seats?: number
  departure_area?: string
  departure_lat?: number
  departure_lng?: number
  departure_time?: string
  pickup_stops?: CarPickupStop[]
  car_note?: string
}

export interface ActivityPayload {
  title: string
  start_time: number
  deadline_time: number
  meeting_point_name: string
  meeting_address: string
  meeting_lat: number
  meeting_lng: number
  max_participants: number
  need_approval: boolean
  track_platform: TrackPlatform
  track_ref: string
  distance_km: number
  elevation_m: number
  duration_h: number
  difficulty: DifficultyLevel
  cover_image?: string
  group_qrcode?: string
  track_images: string[]
  description: string
  extra_disclaimer: string
  creator_registration?: CreatorRegistrationPayload
}

export interface RegistrationPayload {
  party_size: number
  companions_note: string
  travel_mode: TravelMode
  pickup_point: string
  pickup_lat?: number
  pickup_lng?: number
  remark: string
  disclaimer_accepted: boolean
  selected_car_id?: string | null
  selected_stop_id?: string | null
  total_passenger_seats?: number
  departure_area?: string
  departure_lat?: number
  departure_lng?: number
  departure_time?: string
  pickup_stops?: CarPickupStop[]
  car_note?: string
}

export const TRACK_PLATFORM_LABELS: Record<TrackPlatform, string> = {
  '2BULU': '两步路',
  FOOOOOOT: '六只脚',
  OTHER: '其他',
}

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  EASY: '休闲',
  BEGINNER: '入门',
  INTERMEDIATE: '进阶',
  HARD: '硬核',
}

export const DIFFICULTY_COLORS: Record<DifficultyLevel, { bg: string; text: string }> = {
  EASY: { bg: '#E6F0EC', text: '#1C5C47' },
  BEGINNER: { bg: '#E9EEF2', text: '#2D4E63' },
  INTERMEDIATE: { bg: '#FAEFE2', text: '#A8621E' },
  HARD: { bg: '#F2E7E6', text: '#8C312B' },
}

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  DRIVE_SHARE: '自驾可拼车',
  DRIVE_SOLO: '自驾不拼车',
  RIDE: '搭车',
  SELF: '自行前往',
}

export const TRAVEL_MODE_DESC: Record<TravelMode, string> = {
  DRIVE_SHARE: '我有空位，欢迎顺路伙伴选座',
  DRIVE_SOLO: '自己开车，暂不载人拼车',
  RIDE: '希望搭顺风车，先选座或进池',
  SELF: '地铁/公交/打车自行到集合点',
}

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  OPEN: '报名中',
  CLOSED: '已截止',
  CANCELLED: '已取消',
}

export const REG_STATUS_LABELS: Record<RegistrationStatus, string> = {
  PENDING_APPROVAL: '待审核',
  CONFIRMED: '已报名',
  WAITLIST: '候补中',
  CANCELLED: '已取消',
  REJECTED: '未通过',
}

export interface PresetCover {
  key: string
  difficulty: DifficultyLevel
  label: string
  subtitle: string
  imagePath: string
}

export const PRESET_COVERS: PresetCover[] = [
  {
    key: 'preset:easy',
    difficulty: 'EASY',
    label: '晨雾青谷',
    subtitle: 'MORNING VALLEY',
    imagePath: '/static/covers/cover_easy.jpg',
  },
  {
    key: 'preset:beginner',
    difficulty: 'BEGINNER',
    label: '杉林微光',
    subtitle: 'PINE LIGHT',
    imagePath: '/static/covers/cover_beginner.jpg',
  },
  {
    key: 'preset:intermediate',
    difficulty: 'INTERMEDIATE',
    label: '暮光金脊',
    subtitle: 'GOLDEN RIDGE',
    imagePath: '/static/covers/cover_intermediate.jpg',
  },
  {
    key: 'preset:hard',
    difficulty: 'HARD',
    label: '暗夜雪峰',
    subtitle: 'ALPINE LINE',
    imagePath: '/static/covers/cover_hard.jpg',
  },
]

export function resolveCoverImage(
  activity: Pick<Activity, 'cover_image' | 'difficulty'>,
): string {
  const raw = (activity.cover_image || '').trim()
  if (raw) {
    const preset = PRESET_COVERS.find((p) => p.key === raw)
    if (preset) return preset.imagePath
    return normalizeCloudImageUrl(raw)
  }
  const byDiff = PRESET_COVERS.find((p) => p.difficulty === activity.difficulty)
  return byDiff ? byDiff.imagePath : PRESET_COVERS[1].imagePath
}
