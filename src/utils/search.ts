import {
  ActivitySummary,
  DIFFICULTY_LABELS,
  TRACK_PLATFORM_LABELS,
} from '@/types/hiking'
import { formatShortDateTime } from '@/utils/format'

export function matchesActivityQuery(item: ActivitySummary, rawQuery: string): boolean {
  const trimmed = String(rawQuery || '').trim().toLowerCase()
  if (!trimmed) return true

  const tokens = trimmed.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true

  const haystack = [
    item.title,
    item.meeting_point_name,
    item.meeting_address,
    item.creator_nickname,
    item.track_ref,
    TRACK_PLATFORM_LABELS[item.track_platform],
    DIFFICULTY_LABELS[item.difficulty],
    formatShortDateTime(item.start_time),
    item.my_badge,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return tokens.every((tok) => haystack.includes(tok))
}
