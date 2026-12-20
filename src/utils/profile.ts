import { UserProfile } from '@/types/hiking'

export const DEFAULT_NICKNAME_RE = /^山友_[A-Z0-9]{4}$/

export function isDefaultNickname(nickname?: string | null): boolean {
  const s = String(nickname || '').trim()
  if (!s) return true
  return DEFAULT_NICKNAME_RE.test(s)
}

export function isProfileComplete(
  user?: Pick<UserProfile, 'nickname' | 'avatar_url'> | null,
): boolean {
  if (!user) return false
  const avatar = String(user.avatar_url || '').trim()
  const nickname = String(user.nickname || '').trim()
  if (!avatar || !nickname) return false
  return !DEFAULT_NICKNAME_RE.test(nickname)
}
