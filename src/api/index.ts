import { DATA_MODE, shouldTryCloud } from '@/config/env'
import {
  Activity,
  ActivityDetail,
  ActivityOverviewResult,
  ActivityPageResult,
  ActivityPayload,
  ActivityStatus,
  ActivitySummary,
  Car,
  Registration,
  RegistrationPayload,
  UserProfile,
} from '@/types/hiking'
import { normalizeCloudImageUrl } from '@/utils/cloudUrl'
import { mockEngine } from './mockEngine'

function normalizeUser(user: UserProfile): UserProfile {
  return {
    ...user,
    avatar_url: normalizeCloudImageUrl(user.avatar_url),
  }
}

function normalizeActivity<T extends Activity>(act: T): T {
  const qr = act.group_qrcode ? normalizeCloudImageUrl(act.group_qrcode) : ''
  return {
    ...act,
    cover_image: act.cover_image ? normalizeCloudImageUrl(act.cover_image) : act.cover_image,
    group_qrcode: qr,
    has_group_qrcode: Boolean(act.has_group_qrcode || qr),
    creator_avatar: normalizeCloudImageUrl(act.creator_avatar),
    track_images: Array.isArray(act.track_images)
      ? act.track_images.map((img) => normalizeCloudImageUrl(img))
      : [],
  }
}

function normalizeRegistration(reg: Registration): Registration {
  return {
    ...reg,
    user_avatar: normalizeCloudImageUrl(reg.user_avatar),
  }
}

function normalizeCar(car: Car): Car {
  return {
    ...car,
    driver_avatar: normalizeCloudImageUrl(car.driver_avatar),
    passengers: Array.isArray(car.passengers) ? car.passengers.map(normalizeRegistration) : [],
  }
}

function normalizeDetail(detail: ActivityDetail): ActivityDetail {
  return {
    ...detail,
    activity: normalizeActivity(detail.activity),
    cars: Array.isArray(detail.cars) ? detail.cars.map(normalizeCar) : [],
    carpool_pool: Array.isArray(detail.carpool_pool)
      ? detail.carpool_pool.map(normalizeRegistration)
      : [],
    other_regs: Array.isArray(detail.other_regs)
      ? detail.other_regs.map(normalizeRegistration)
      : [],
    confirmed_regs: Array.isArray(detail.confirmed_regs)
      ? detail.confirmed_regs.map(normalizeRegistration)
      : [],
    pending_regs: Array.isArray(detail.pending_regs)
      ? detail.pending_regs.map(normalizeRegistration)
      : [],
    waitlist_regs: Array.isArray(detail.waitlist_regs)
      ? detail.waitlist_regs.map(normalizeRegistration)
      : [],
    my_registration: detail.my_registration ? normalizeRegistration(detail.my_registration) : null,
    my_car: detail.my_car ? normalizeCar(detail.my_car) : null,
  }
}

const TOKEN_KEY = 'hiking_session_token_v1'
const USER_KEY = 'hiking_session_user_v1'
const OVERVIEW_STORAGE_KEY = 'hiking_overview_cache_v1'
const DEFAULT_HOME_PAGE_SIZE = 15
const DETAIL_CACHE_TTL_MS = 20000
const OVERVIEW_CACHE_TTL_MS = 25000

let runtimeMode: 'cloud' | 'mock' = shouldTryCloud() ? 'cloud' : 'mock'
let pendingSessionPromise: Promise<UserProfile> | null = null
const detailCache = new Map<string, { data: ActivityDetail; fetchedAt: number }>()
let overviewCache: { data: ActivityOverviewResult; fetchedAt: number } | null = null
let overviewDirty = false

function normalizeOverview(raw: any): ActivityOverviewResult {
  const joined = Array.isArray(raw?.joined) ? raw.joined.map(normalizeActivity) : []
  const created = Array.isArray(raw?.created) ? raw.created.map(normalizeActivity) : []
  return {
    joined,
    created,
    joinedHasMore: Boolean(raw?.joinedHasMore),
    createdHasMore: Boolean(raw?.createdHasMore),
    joinedTotal:
      typeof raw?.joinedTotal === 'number' ? raw.joinedTotal : joined.length,
    createdTotal:
      typeof raw?.createdTotal === 'number' ? raw.createdTotal : created.length,
  }
}

function persistOverview(data: ActivityOverviewResult, openid: string): void {
  try {
    uni.setStorageSync(OVERVIEW_STORAGE_KEY, {
      openid,
      data,
      savedAt: Date.now(),
    })
  } catch {
    // ignore storage quota errors
  }
}

function cacheDetail(detail: ActivityDetail): ActivityDetail {
  const normalized = normalizeDetail(detail)
  const id = normalized?.activity?._id
  if (id) {
    detailCache.set(id, { data: normalized, fetchedAt: Date.now() })
  }
  return normalized
}

function markOverviewDirty(): void {
  overviewDirty = true
}

function isUnauthorizedError(err: any): boolean {
  const errMsg = String(err?.message || err?.errMsg || '')
  return (
    err?.errCode === 'UNAUTHORIZED' ||
    errMsg.includes('UNAUTHORIZED') ||
    errMsg.includes('过期') ||
    errMsg.includes('用户函数代码语法或逻辑异常')
  )
}

function toFriendlySessionError(err: any): Error {
  const msg = String(err?.message || err?.errMsg || '').trim()
  if (msg && /[\u4e00-\u9fa5]/.test(msg) && !/(error|exception|timeout|fail|code)/i.test(msg)) {
    return new Error(msg)
  }
  return new Error('网络开小差，请下拉刷新重试')
}

function unwrapCloudResult<T>(res: any): T {
  if (!res || typeof res !== 'object') {
    throw new Error('云端响应异常')
  }
  if (res.errCode && res.errCode !== 0) {
    const err: any = new Error(res.errMsg || '操作失败')
    err.errCode = res.errCode
    throw err
  }
  return res.data as T
}

function getUserCo() {
  return uniCloud!.importObject('user-co', { customUI: true })
}

function getHikingCo() {
  return uniCloud!.importObject('hiking-co', { customUI: true })
}

function isLocalTempFile(path: string): boolean {
  const s = String(path || '').trim()
  if (!s) return false
  if (s.startsWith('preset:') || s.startsWith('/static/') || s.startsWith('cloud://')) return false
  if (/^(wxfile|file|blob):/i.test(s)) return true
  if (/^https?:\/\/tmp\//i.test(s)) return true
  return !/^https?:\/\//i.test(s)
}

function maybeCompressImage(filePath: string): Promise<string> {
  return new Promise((resolve) => {
    const fsManager =
      typeof uni.getFileSystemManager === 'function' ? uni.getFileSystemManager() : null
    if (!fsManager || typeof fsManager.getFileInfo !== 'function') {
      resolve(filePath)
      return
    }
    fsManager.getFileInfo({
      filePath,
      success: (info: any) => {
        const size = Number(info?.size || 0)
        // 超过 900KB 时做一次轻度压缩，确保图片可走通微信 1MB 同步安全检测
        if (size <= 900 * 1024 || typeof uni.compressImage !== 'function') {
          resolve(filePath)
          return
        }
        uni.compressImage({
          src: filePath,
          quality: 75,
          success: (compRes) => {
            resolve(compRes?.tempFilePath || filePath)
          },
          fail: () => resolve(filePath),
        })
      },
      fail: () => resolve(filePath),
    })
  })
}

function wxLoginCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    uni.login({
      provider: 'weixin',
      success: (res) => {
        if (res.code) resolve(res.code)
        else reject(new Error('未获取到微信登录凭证'))
      },
      fail: (err) => reject(new Error(err.errMsg || '微信登录失败')),
    })
  })
}

export const api = {
  isMockMode(): boolean {
    return runtimeMode === 'mock'
  },

  getCachedUser(): UserProfile | null {
    try {
      const u = uni.getStorageSync(USER_KEY)
      return u && u.openid ? normalizeUser(u as UserProfile) : null
    } catch {
      return null
    }
  },

  getToken(): string {
    try {
      return String(uni.getStorageSync(TOKEN_KEY) || '')
    } catch {
      return ''
    }
  },

  saveSession(token: string, user: UserProfile): void {
    try {
      uni.setStorageSync(TOKEN_KEY, token)
      uni.setStorageSync(USER_KEY, user)
    } catch {
      // ignore
    }
  },

  clearSession(): void {
    try {
      uni.removeStorageSync(TOKEN_KEY)
      uni.removeStorageSync(USER_KEY)
      uni.removeStorageSync(OVERVIEW_STORAGE_KEY)
    } catch {
      // ignore
    }
    detailCache.clear()
    overviewCache = null
    overviewDirty = false
  },

  getPersistedOverview(): ActivityOverviewResult | null {
    try {
      const currentUser = this.getCachedUser()
      if (!currentUser?.openid) return null
      const saved = uni.getStorageSync(OVERVIEW_STORAGE_KEY)
      if (!saved || saved.openid !== currentUser.openid || !saved.data) return null
      return normalizeOverview(saved.data)
    } catch {
      return null
    }
  },

  isOverviewStale(): boolean {
    if (overviewDirty || !overviewCache) return true
    return Date.now() - overviewCache.fetchedAt >= OVERVIEW_CACHE_TTL_MS
  },

  async ensureSession(forceRefresh = false): Promise<UserProfile> {
    if (runtimeMode === 'cloud' && !forceRefresh) {
      const cachedToken = this.getToken()
      const cachedUser = this.getCachedUser()
      if (cachedToken && cachedToken !== 'mock_token' && cachedToken.includes('.') && cachedUser) {
        return cachedUser
      }
    }

    if (!forceRefresh && pendingSessionPromise) return pendingSessionPromise

    const run = async (): Promise<UserProfile> => {
      if (runtimeMode === 'cloud') {
        try {
          if (forceRefresh) {
            this.clearSession()
          }
          const cachedToken = this.getToken()
          if (cachedToken) {
            if (cachedToken === 'mock_token' || !cachedToken.includes('.')) {
              this.clearSession()
            } else {
              try {
                const user = normalizeUser(
                  unwrapCloudResult<UserProfile>(await getUserCo().getProfile({ token: cachedToken })),
                )
                this.saveSession(cachedToken, user)
                return user
              } catch (profileErr: any) {
                if (isUnauthorizedError(profileErr)) {
                  this.clearSession()
                } else {
                  throw profileErr
                }
              }
            }
          }
          const code = await wxLoginCode()
          const data = unwrapCloudResult<{ token: string; user: UserProfile }>(
            await getUserCo().wxLogin({ code }),
          )
          const normalizedUser = normalizeUser(data.user)
          this.saveSession(data.token, normalizedUser)
          return normalizedUser
        } catch (err) {
          if (DATA_MODE === 'cloud') {
            console.warn('[api] 云端会话初始化失败:', err)
            throw toFriendlySessionError(err)
          }
          console.warn('[api] uniCloud 不可用，自动切换本地演示模式:', err)
          runtimeMode = 'mock'
        }
      }

      const session = await mockEngine.ensureSession()
      const normalizedUser = normalizeUser(session.user)
      this.saveSession(session.token, normalizedUser)
      return normalizedUser
    }

    pendingSessionPromise = run().finally(() => {
      pendingSessionPromise = null
    })
    return pendingSessionPromise
  },

  async callUserWithAuth<T>(executor: (token: string) => Promise<any>): Promise<T> {
    await this.ensureSession()
    try {
      return unwrapCloudResult<T>(await executor(this.getToken()))
    } catch (err: any) {
      if (!isUnauthorizedError(err)) throw err
      this.clearSession()
      await this.ensureSession(true)
      return unwrapCloudResult<T>(await executor(this.getToken()))
    }
  },

  async callHikingWithAuth<T>(executor: (token: string) => Promise<any>): Promise<T> {
    await this.ensureSession()
    try {
      return unwrapCloudResult<T>(await executor(this.getToken()))
    } catch (err: any) {
      if (!isUnauthorizedError(err)) throw err
      this.clearSession()
      await this.ensureSession(true)
      return unwrapCloudResult<T>(await executor(this.getToken()))
    }
  },

  getCachedActivityDetail(activityId: string): ActivityDetail | null {
    return detailCache.get(activityId)?.data || null
  },

  async updateProfile(nickname: string, avatarUrl: string): Promise<UserProfile> {
    if (runtimeMode === 'mock') {
      const user = normalizeUser(await mockEngine.updateProfile(nickname, avatarUrl))
      this.saveSession(this.getToken(), user)
      detailCache.clear()
      markOverviewDirty()
      return user
    }
    let finalAvatar = avatarUrl
    if (avatarUrl && isLocalTempFile(avatarUrl)) {
      const uploaded = await this.uploadImage(avatarUrl, 'avatars')
      finalAvatar = uploaded.fileID
    }
    const user = normalizeUser(
      await this.callUserWithAuth<UserProfile>((token) =>
        getUserCo().updateProfile({ token, nickname, avatar_url: finalAvatar }),
      ),
    )
    this.saveSession(this.getToken(), user)
    detailCache.clear()
    markOverviewDirty()
    return user
  },

  async getValidToken(): Promise<string> {
    let token = this.getToken()
    if (!token || token === 'mock_token') {
      await this.ensureSession()
      token = this.getToken()
    }
    return token
  },

  async uploadImage(
    filePath: string,
    folder: 'tracks' | 'avatars' | 'qrcodes' = 'tracks',
  ): Promise<{ fileID: string; url: string }> {
    if (runtimeMode === 'mock') return { fileID: filePath, url: filePath }
    const uploadPath = await maybeCompressImage(filePath)
    const extMatch = uploadPath.match(/\.([a-zA-Z0-9]+)(\?|$)/)
    const ext = extMatch ? extMatch[1] : 'jpg'
    const cloudPath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
    let res: { fileID: string }
    try {
      res = await uniCloud!.uploadFile({
        filePath: uploadPath,
        cloudPath,
      })
    } catch (err: any) {
      const msg = String(err?.message || err?.errMsg || '')
      if (msg.includes('domain list')) {
        throw new Error('请先在微信公众平台配置 uploadFile 合法域名（支付宝云存储域名）')
      }
      throw err
    }

    const fileID = res.fileID
    // 非头像图片在上传后立即触发微信图片安全校验（头像在随后的 updateProfile 中以 scene=1 校验，避免重复调用）
    if (folder !== 'avatars') {
      await this.callUserWithAuth<{ passed: boolean; traceId?: string }>((token) =>
        getUserCo().checkImage({ token, fileId: fileID, scene: 2 }),
      )
    }

    const directUrl = normalizeCloudImageUrl(fileID)
    let url = fileID
    if (directUrl !== fileID) {
      url = directUrl
    } else if (fileID.startsWith('cloud://') && typeof uniCloud?.getTempFileURL === 'function') {
      try {
        const tmpRes = await uniCloud.getTempFileURL({ fileList: [fileID] })
        const item = tmpRes?.fileList?.[0]
        url = item?.tempFileURL || item?.download_url || filePath
      } catch {
        url = filePath
      }
    } else if (fileID.startsWith('cloud://')) {
      url = filePath
    }
    return { fileID, url }
  },

  async listMyActivitiesOverview(options?: {
    force?: boolean
    pageSize?: number
  }): Promise<ActivityOverviewResult> {
    const force = Boolean(options?.force)
    const pageSize = options?.pageSize || DEFAULT_HOME_PAGE_SIZE
    if (
      !force &&
      overviewCache &&
      !overviewDirty &&
      Date.now() - overviewCache.fetchedAt < OVERVIEW_CACHE_TTL_MS
    ) {
      return overviewCache.data
    }
    if (runtimeMode === 'mock') {
      const user = await this.ensureSession()
      const raw = await mockEngine.listMyActivitiesOverview(pageSize)
      const data = normalizeOverview(raw)
      overviewCache = { data, fetchedAt: Date.now() }
      overviewDirty = false
      persistOverview(data, user.openid)
      return data
    }
    const raw = await this.callHikingWithAuth<ActivityOverviewResult>((token) =>
      getHikingCo().listMyActivitiesOverview({ token, pageSize }),
    )
    const data = normalizeOverview(raw)
    overviewCache = { data, fetchedAt: Date.now() }
    overviewDirty = false
    const currentOpenid = this.getCachedUser()?.openid || ''
    if (currentOpenid) persistOverview(data, currentOpenid)
    return data
  },

  async listMyActivitiesPage(
    tab: 'joined' | 'created',
    page: number,
    pageSize = DEFAULT_HOME_PAGE_SIZE,
  ): Promise<ActivityPageResult> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const raw = await mockEngine.listMyActivitiesPage(tab, page, pageSize)
      return {
        items: raw.items.map(normalizeActivity),
        hasMore: Boolean(raw.hasMore),
        total: raw.total,
        page: raw.page,
      }
    }
    const raw = await this.callHikingWithAuth<ActivityPageResult>((token) =>
      getHikingCo().listMyActivitiesPage({ token, tab, page, pageSize }),
    )
    const items = Array.isArray(raw?.items) ? raw.items.map(normalizeActivity) : []
    return {
      items,
      hasMore: Boolean(raw?.hasMore),
      total: typeof raw?.total === 'number' ? raw.total : items.length,
      page: typeof raw?.page === 'number' ? raw.page : page,
    }
  },

  async searchMyActivities(
    keyword: string,
    tab: 'all' | 'joined' | 'created' = 'all',
  ): Promise<{ joined: ActivitySummary[]; created: ActivitySummary[] }> {
    const q = String(keyword || '').trim()
    if (!q) return { joined: [], created: [] }
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const raw = await mockEngine.searchMyActivities(q, tab)
      return {
        joined: raw.joined.map(normalizeActivity),
        created: raw.created.map(normalizeActivity),
      }
    }
    const raw = await this.callHikingWithAuth<{
      joined: ActivitySummary[]
      created: ActivitySummary[]
    }>((token) => getHikingCo().searchMyActivities({ token, keyword: q, tab, limit: 30 }))
    return {
      joined: Array.isArray(raw?.joined) ? raw.joined.map(normalizeActivity) : [],
      created: Array.isArray(raw?.created) ? raw.created.map(normalizeActivity) : [],
    }
  },

  async listMyActivities(tab: 'joined' | 'created'): Promise<ActivitySummary[]> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      return (await mockEngine.listMyActivities(tab)).map(normalizeActivity)
    }
    const list = await this.callHikingWithAuth<ActivitySummary[]>((token) =>
      getHikingCo().listMyActivities({ token, tab }),
    )
    return Array.isArray(list) ? list.map(normalizeActivity) : []
  },

  async getActivityDetail(
    activityId: string,
    options?: { force?: boolean },
  ): Promise<ActivityDetail> {
    const force = Boolean(options?.force)
    if (!force) {
      const cached = detailCache.get(activityId)
      if (cached && Date.now() - cached.fetchedAt < DETAIL_CACHE_TTL_MS) {
        return cached.data
      }
    }
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      return cacheDetail(await mockEngine.getActivityDetail(activityId))
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().getActivityDetail({ token, activityId }),
    )
    return cacheDetail(detail)
  },

  async createActivity(
    payload: ActivityPayload,
  ): Promise<{ _id: string; detail?: ActivityDetail }> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const res = await mockEngine.createActivity(payload)
      const detail = cacheDetail(res)
      markOverviewDirty()
      return { _id: res._id, detail }
    }
    const res = await this.callHikingWithAuth<Partial<ActivityDetail> & { _id?: string }>(
      (token) => getHikingCo().createActivity({ token, payload }),
    )
    const detail =
      res && res.activity && res.activity._id
        ? cacheDetail(res as ActivityDetail)
        : undefined
    markOverviewDirty()
    return {
      _id: String(res?._id || detail?.activity._id || ''),
      detail,
    }
  },

  async updateActivity(activityId: string, payload: ActivityPayload): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.updateActivity(activityId, payload))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().updateActivity({ token, activityId, payload }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async updateActivityStatus(
    activityId: string,
    status: ActivityStatus,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.updateActivityStatus(activityId, status))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().updateActivityStatus({ token, activityId, status }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async deleteActivity(activityId: string): Promise<{ deleted: boolean }> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const res = await mockEngine.deleteActivity(activityId)
      detailCache.delete(activityId)
      markOverviewDirty()
      return res
    }
    const res = await this.callHikingWithAuth<{ deleted: boolean }>((token) =>
      getHikingCo().deleteActivity({ token, activityId }),
    )
    detailCache.delete(activityId)
    markOverviewDirty()
    return res
  },

  async submitRegistration(
    activityId: string,
    payload: RegistrationPayload,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.submitRegistration(activityId, payload))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().submitRegistration({ token, activityId, payload }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async updateRegistration(
    registrationId: string,
    payload: RegistrationPayload,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.updateRegistration(registrationId, payload))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().updateRegistration({ token, registrationId, payload }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async cancelRegistration(registrationId: string): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.cancelRegistration(registrationId))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().cancelRegistration({ token, registrationId }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async reviewRegistration(
    registrationId: string,
    decision: 'approve' | 'reject',
    allowOverflow = false,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(
        await mockEngine.reviewRegistration(registrationId, decision, allowOverflow),
      )
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().reviewRegistration({ token, registrationId, decision, allowOverflow }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async selectCar(
    registrationId: string,
    targetCarId: string | null,
    targetStopId?: string | null,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(
        await mockEngine.selectCar(registrationId, targetCarId, targetStopId),
      )
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().selectCar({ token, registrationId, targetCarId, targetStopId }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async driverPickPassenger(
    carId: string,
    passengerRegId: string,
    assignedStopId?: string | null,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(
        await mockEngine.driverPickPassenger(carId, passengerRegId, assignedStopId),
      )
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().driverPickPassenger({ token, carId, passengerRegId, assignedStopId }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async driverPickPassengers(
    carId: string,
    passengerRegIds: string[],
    stopAssignments?: Record<string, string>,
  ): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(
        await mockEngine.driverPickPassengers(carId, passengerRegIds, stopAssignments),
      )
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().driverPickPassengers({ token, carId, passengerRegIds, stopAssignments }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async driverRemovePassenger(carId: string, passengerRegId: string): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.driverRemovePassenger(carId, passengerRegId))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().driverRemovePassenger({ token, carId, passengerRegId }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async driverToggleLock(carId: string, isLocked: boolean): Promise<ActivityDetail> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      const detail = cacheDetail(await mockEngine.driverToggleLock(carId, isLocked))
      markOverviewDirty()
      return detail
    }
    const detail = await this.callHikingWithAuth<ActivityDetail>((token) =>
      getHikingCo().driverToggleLock({ token, carId, isLocked }),
    )
    markOverviewDirty()
    return cacheDetail(detail)
  },

  async dismissNotice(registrationId: string): Promise<void> {
    if (runtimeMode === 'mock') {
      await this.ensureSession()
      await mockEngine.dismissNotice(registrationId)
    } else {
      await this.callHikingWithAuth<void>((token) =>
        getHikingCo().dismissNotice({ token, registrationId }),
      )
    }
    detailCache.forEach((entry) => {
      if (entry.data.my_registration?._id === registrationId) {
        entry.data.my_registration.driver_action_notice = null
      }
    })
  },
}
