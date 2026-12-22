import {
  Activity,
  ActivityDetail,
  DIFFICULTY_LABELS,
  Registration,
  TRACK_PLATFORM_LABELS,
} from '@/types/hiking'
import { getCarPickupStops, resolvePassengerAgreedStop } from '@/utils/carStops'

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function getWeekdayLabel(dateStrOrTs: string | number): string {
  if (typeof dateStrOrTs === 'number') {
    const d = new Date(dateStrOrTs)
    return Number.isNaN(d.getTime()) ? '' : WEEKDAYS[d.getDay()]
  }
  const clean = String(dateStrOrTs || '').trim()
  if (!clean) return ''
  const parsed = new Date(`${clean.replace(/-/g, '/')} 12:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : WEEKDAYS[parsed.getDay()]
}

export function formatDateWithWeekday(dateStr: string): string {
  const clean = String(dateStr || '').trim()
  if (!clean) return ''
  const w = getWeekdayLabel(clean)
  return w ? `${clean} ${w}` : clean
}

export function isWeekendDate(dateStr: string): boolean {
  const w = getWeekdayLabel(dateStr)
  return w === '周六' || w === '周日'
}

export function formatShortDateTime(ts: number): string {
  const d = new Date(ts)
  const m = d.getMonth() + 1
  const day = d.getDate()
  const w = WEEKDAYS[d.getDay()]
  return `${m}月${day}日(${w}) ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatDateInput(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatTimeInput(ts: number): string {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function parseDateTimeInputs(dateStr: string, timeStr: string): number {
  const normalized = `${dateStr}T${timeStr}:00`.replace(/-/g, '/')
  const parsed = new Date(normalized.replace('T', ' ')).getTime()
  return Number.isFinite(parsed) ? parsed : Date.now()
}

export function formatShareTime(ts: number): string {
  const d = new Date(ts)
  return `${WEEKDAYS[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatDeadlineCountdown(deadlineTs: number): string {
  const diff = deadlineTs - Date.now()
  if (diff <= 0) return '已截止报名'
  const hours = Math.floor(diff / (1000 * 60 * 60))
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
  if (hours >= 24) {
    const days = Math.floor(hours / 24)
    return `距截止 ${days}天${hours % 24}小时`
  }
  if (hours > 0) return `距截止 ${hours}小时${mins}分`
  return `距截止 ${Math.max(1, mins)}分钟`
}

export function isDeadlinePassed(activity: Pick<Activity, 'deadline_time'>): boolean {
  return Date.now() > Number(activity.deadline_time)
}

export function isActivityFull(activity: Pick<Activity, 'max_participants' | 'confirmed_count'>): boolean {
  return activity.max_participants > 0 && activity.confirmed_count >= activity.max_participants
}

export function getDisplayStatus(activity: Activity): {
  label: string
  bg: string
  color: string
} {
  if (activity.status === 'CANCELLED') {
    return { label: '已取消', bg: '#ECEFEF', color: '#6E7B76' }
  }
  if (activity.status === 'CLOSED' || isDeadlinePassed(activity)) {
    return { label: '已截止', bg: '#FEF5E7', color: '#C57B14' }
  }
  if (isActivityFull(activity)) {
    return { label: '已满员', bg: '#FCECEB', color: '#C9443D' }
  }
  return { label: '报名中', bg: '#E6F0EC', color: '#1C5C47' }
}

export function formatMemberName(reg: Pick<Registration, 'user_nickname' | 'party_size' | 'companions_note'>): string {
  const extra = Number(reg.party_size || 1) - 1
  if (extra <= 0) return reg.user_nickname
  const note = reg.companions_note ? `·${reg.companions_note}` : ''
  return `${reg.user_nickname}(+${extra}${note})`
}

export function formatRegGroupSummary(regs: Array<Pick<Registration, 'party_size'>>): string {
  if (!regs || regs.length === 0) return '0人'
  const totalPeople = regs.reduce((sum, r) => sum + Number(r.party_size || 1), 0)
  if (totalPeople === regs.length) return `${totalPeople}人`
  return `${regs.length}组 · 共${totalPeople}人`
}

export function buildShareTitle(detail: ActivityDetail): string {
  const { activity, cars } = detail
  const parts: string[] = [`【${formatShareTime(activity.start_time)}】${activity.title}`]
  const routeParts: string[] = []
  if (activity.distance_km > 0) routeParts.push(`${activity.distance_km}km`)
  if (activity.elevation_m > 0) routeParts.push(`爬升${activity.elevation_m}m`)
  if (routeParts.length) parts.push(routeParts.join('/'))

  const capText =
    activity.max_participants > 0
      ? `已报${activity.confirmed_count}/${activity.max_participants}人`
      : `已报${activity.confirmed_count}人`
  const freeSeats = cars
    .filter((c) => !c.is_locked)
    .reduce((sum, c) => sum + c.remaining_seats, 0)
  parts.push(freeSeats > 0 ? `${capText}(余${freeSeats}车位)` : capText)
  return parts.join(' · ')
}

export function buildGroupRosterText(detail: ActivityDetail): string {
  const { activity, cars, carpool_pool, other_regs, waitlist_regs } = detail
  const platform = TRACK_PLATFORM_LABELS[activity.track_platform] || '轨迹'
  const diffLabel = DIFFICULTY_LABELS[activity.difficulty] || ''
  const routeSpecs: string[] = []
  if (activity.distance_km > 0) routeSpecs.push(`${activity.distance_km}km`)
  if (activity.elevation_m > 0) routeSpecs.push(`爬升${activity.elevation_m}m`)
  if (activity.duration_h > 0) routeSpecs.push(`约${activity.duration_h}h`)

  const totalFreeSeats = cars
    .filter((c) => !c.is_locked)
    .reduce((sum, c) => sum + c.remaining_seats, 0)
  const waitingCount = carpool_pool.reduce((s, r) => s + Number(r.party_size || 1), 0)
  const cap =
    activity.max_participants > 0
      ? `${activity.confirmed_count}/${activity.max_participants}人`
      : `${activity.confirmed_count}人`

  const lines: string[] = [
    `⛰️【荒野拾光同行】${activity.title}`,
    `📅 时间：${formatShortDateTime(activity.start_time)}集合`,
    `📍 集合：${activity.meeting_point_name}`,
    `🗺️ 路线：${platform}${routeSpecs.length ? ' | ' + routeSpecs.join(' · ') : ''}${diffLabel ? `（${diffLabel}）` : ''}`,
  ]
  if (activity.track_ref) {
    lines.push(`🔗 轨迹：${activity.track_ref}`)
  }
  lines.push(`👥 进度：已报 ${cap}（🚗余${totalFreeSeats}座 · 🙋待搭车${waitingCount}人）`)

  if (cars.length > 0) {
    lines.push('', '【搭车编组】')
    cars.forEach((car, idx) => {
      const driverReg = detail.confirmed_regs.find((r) => r._id === car.registration_id)
      const driverLabel = driverReg ? formatMemberName(driverReg) : car.driver_nickname
      const seatLabel = car.is_locked
        ? `已锁车(${car.occupied_seats}/${car.total_passenger_seats})`
        : car.remaining_seats === 0
          ? `满座(${car.occupied_seats}/${car.total_passenger_seats})`
          : `余${car.remaining_seats}座(${car.occupied_seats}/${car.total_passenger_seats})`
      const stops = getCarPickupStops(car)
      const dep =
        stops.length > 1
          ? stops.map((s, i) => `${i + 1}.${s.name}${s.pickup_time ? `(${s.pickup_time})` : ''}`).join(' → ')
          : [car.departure_area, car.departure_time].filter(Boolean).join(' ')
      lines.push(`🚗 ${idx + 1}号车 · ${driverLabel}(车主) | ${dep} | ${seatLabel}`)
      if (car.passengers.length > 0) {
        const pText = car.passengers
          .map((p) => {
            const stop = resolvePassengerAgreedStop(p, car)
            const stopLabel = stop
              ? `${stop.name}${stop.pickup_time ? ` ${stop.pickup_time}` : ''}`
              : ''
            return `${formatMemberName(p)}${stopLabel ? `(${stopLabel})` : ''}`
          })
          .join('、')
        lines.push(`   └ ${pText}`)
      } else {
        lines.push('   └ 暂无乘客，欢迎上车')
      }
    })
  }

  if (carpool_pool.length > 0) {
    lines.push('', '【待搭车池】')
    carpool_pool.forEach((p) => {
      lines.push(
        `🙋 ${formatMemberName(p)}（${p.party_size}人 · 期望上车点：${p.pickup_point || '待定'}）`,
      )
    })
  }

  const soloDrivers = other_regs.filter((r) => r.travel_mode === 'DRIVE_SOLO')
  const selfGoers = other_regs.filter((r) => r.travel_mode === 'SELF')
  if (soloDrivers.length > 0 || selfGoers.length > 0) {
    lines.push('', '【其他出行】')
    if (soloDrivers.length > 0) {
      lines.push(`🚙 自驾不搭车：${soloDrivers.map(formatMemberName).join('、')}`)
    }
    if (selfGoers.length > 0) {
      lines.push(`🚇 自行前往：${selfGoers.map(formatMemberName).join('、')}`)
    }
  }

  if (waitlist_regs.length > 0) {
    lines.push('', '【候补队列】')
    waitlist_regs.forEach((w, idx) => {
      lines.push(`${idx + 1}. ${formatMemberName(w)}（${w.party_size}人）`)
    })
  }

  lines.push('', '👉 点击群内小程序卡片查看轨迹、选座搭车或报名')
  return lines.join('\n')
}
