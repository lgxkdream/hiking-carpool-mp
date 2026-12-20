<template>
  <view v-if="detail" class="page">
    <!-- 沉浸透明导航栏 -->
    <NavBar theme="transparent" :show-back="true" :placeholder="false" />

    <!-- 全宽山脊暮光封面 Hero（关闭左上角角标，避免与顶部状态栏时间重叠） -->
    <RouteCover
      :activity="activity"
      :height-rpx="430"
      :rounded="false"
      :show-badges="false"
      :bottom-offset-rpx="56"
    />

    <!-- 重叠式暖白主容器 -->
    <view class="sheet-main">
      <!-- 顶部动态提醒条 -->
      <view v-if="noticeText" class="notice-banner">
        <text class="notice-msg">{{ noticeText }}</text>
        <text class="notice-dismiss" @click="onDismissNotice">知道了</text>
      </view>

      <!-- 标题与核心信息 -->
      <view class="intro-block">
        <view class="detail-badges">
          <text
            class="tag"
            :style="{
              backgroundColor: detailStatusInfo.bg,
              color: detailStatusInfo.color,
            }"
          >
            {{ detailStatusInfo.label }}
          </text>
          <text
            class="tag"
            :style="{
              backgroundColor: DIFFICULTY_COLORS[activity.difficulty].bg,
              color: DIFFICULTY_COLORS[activity.difficulty].text,
            }"
          >
            {{ DIFFICULTY_LABELS[activity.difficulty] }}
          </text>
          <text v-if="activity.need_approval" class="tag neutral-tag">需审核</text>
        </view>
        <view class="title-header-row">
          <view class="title-col">
            <text class="act-title">{{ activity.title }}</text>
            <text class="act-host">由 {{ activity.creator_nickname }} 发起 · {{ countdownText }}</text>
          </view>
          <view v-if="detail.is_creator" class="creator-pill" @click="goManage">
            <text>管理</text>
            <text v-if="detail.pending_regs.length > 0" class="pending-dot">{{ detail.pending_regs.length }}</text>
          </view>
        </view>

        <view v-if="detail.my_registration" class="my-status-strip">
          <text class="ms-dot">●</text>
          <text class="ms-txt">{{ myStatusText }}</text>
        </view>

        <!-- 时间与一键导航 -->
        <view class="info-grid">
          <view class="info-card">
            <text class="info-k">集合时间</text>
            <text class="info-v">{{ formatShortDateTime(activity.start_time) }}</text>
          </view>
          <view class="info-card nav-card" @click="onOpenLocation">
            <view class="info-card-top">
              <text class="info-k">集合地点</text>
              <text class="nav-tag">导航 ›</text>
            </view>
            <text class="info-v truncate">{{ activity.meeting_point_name }}</text>
          </view>
        </view>

        <!-- 人数进度条 -->
        <view class="cap-row">
          <text class="cap-label">
            已确认 {{ activity.confirmed_count }}/{{
              activity.max_participants > 0 ? activity.max_participants : '不限'
            }} 人同行
          </text>
          <text class="cap-seat">{{ totalFreeSeats > 0 ? `空余 ${totalFreeSeats} 车位` : '暂无空车位' }}</text>
        </view>
        <view v-if="activity.max_participants > 0" class="cap-track">
          <view
            class="cap-fill"
            :style="{
              width: Math.min(100, Math.round((activity.confirmed_count / activity.max_participants) * 100)) + '%',
            }"
          />
        </view>
      </view>

      <!-- GPS 轨迹卡片 -->
      <view class="card section-card">
        <view class="track-head">
          <view class="track-brand">
            <text class="track-badge">{{ TRACK_PLATFORM_LABELS[activity.track_platform] }}</text>
            <text class="track-title">参考轨迹</text>
          </view>
          <button
            v-if="activity.track_ref"
            class="btn-ghost copy-track-btn"
            @click="onCopyTrack"
          >
            复制链接/编号
          </button>
        </view>

        <view class="metrics-bar">
          <view class="metric-item">
            <text class="metric-num">{{ activity.distance_km > 0 ? activity.distance_km : '--' }}</text>
            <text class="metric-unit">km 里程</text>
          </view>
          <view class="metric-divider" />
          <view class="metric-item">
            <text class="metric-num">{{ activity.elevation_m > 0 ? activity.elevation_m : '--' }}</text>
            <text class="metric-unit">m 爬升</text>
          </view>
          <view class="metric-divider" />
          <view class="metric-item">
            <text class="metric-num">{{ activity.duration_h > 0 ? activity.duration_h : '--' }}</text>
            <text class="metric-unit">h 预计</text>
          </view>
        </view>

        <view v-if="activity.track_ref" class="track-ref-box" @click="onCopyTrack">
          <text class="track-ref-text">{{ activity.track_ref }}</text>
        </view>

        <view v-if="activity.track_images.length > 0" class="track-imgs">
          <image
            v-for="(img, idx) in activity.track_images"
            :key="img + idx"
            class="track-img"
            :src="img"
            mode="aspectFill"
            @click="previewTrackImages(img)"
          />
        </view>
      </view>

      <!-- 装备与 AA 说明 -->
      <view v-if="activity.description" class="card section-card">
        <text class="section-label">装备与线下 AA 说明</text>
        <text class="desc-text">{{ activity.description }}</text>
        <text class="disclaimer-entry" @click="showDisclaimer = true">
          查看《户外 AA 活动免责声明》 ›
        </text>
      </view>

      <!-- 分段切换：同行拼车 / 全部名单 -->
      <view class="seg-tabs">
        <view
          class="seg-tab"
          :class="boardTab === 'carpool' ? 'active' : ''"
          @click="boardTab = 'carpool'"
        >
          <text>同行拼车</text>
          <text class="seg-sub">{{ detail.cars.length }}车 · 余{{ totalFreeSeats }}座</text>
        </view>
        <view
          class="seg-tab"
          :class="boardTab === 'roster' ? 'active' : ''"
          @click="boardTab = 'roster'"
        >
          <text>全部名单</text>
          <text class="seg-sub">{{ activity.confirmed_count }}人</text>
        </view>
      </view>

      <!-- Tab 1: 同行拼车 -->
      <view v-if="boardTab === 'carpool'" class="board-body">
        <!-- 拼车地图入口 -->
        <view class="map-entry-card" @click="openCarpoolMap">
          <view class="map-entry-left">
            <view class="map-entry-icon">🗺</view>
            <view class="map-entry-meta">
              <text class="map-entry-title">拼车地图 · 看位置选顺路</text>
              <text class="map-entry-sub">
                {{
                  detail.my_car
                    ? '在地图上查看待拼车山友，支持多选一键捞人'
                    : '查看各车出发点与顺路方向虚线，一键选车上车'
                }}
              </text>
            </view>
          </view>
          <text class="map-entry-arrow">›</text>
        </view>

        <view v-if="detail.cars.length === 0" class="card empty-carpool">
          <text class="empty-txt">暂时还没有可拼车车辆</text>
          <text class="empty-sub">如果你自驾且有空位，报名选「自驾可拼车」即可发车位</text>
        </view>

        <CarCard
          v-for="(car, idx) in detail.cars"
          :key="car._id"
          :car="car"
          :index="idx"
          :is-driver="Boolean(detail.my_car && detail.my_car._id === car._id)"
          :my-registration="detail.my_registration"
          :deadline-passed="deadlinePassed"
          :activity-open="activity.status === 'OPEN'"
          @select-car="onSelectCar"
          @leave-car="onLeaveCar"
          @remove-passenger="onDriverRemovePassenger"
          @toggle-lock="onDriverToggleLock"
        />

        <!-- 待拼车池 -->
        <view class="card pool-card">
          <view class="pool-head">
            <text class="pool-title">待拼车池（{{ poolHeadCount }}人）</text>
            <text class="pool-sub">车主可直接接顺路山友同行</text>
          </view>

          <view v-if="detail.carpool_pool.length === 0" class="empty-pool">
            <text>暂无等待拼车的山友</text>
          </view>

          <view v-for="p in detail.carpool_pool" :key="p._id" class="pool-row">
            <view class="pool-left">
              <image v-if="p.user_avatar" class="p-avatar" :src="p.user_avatar" mode="aspectFill" />
              <view v-else class="p-avatar p-placeholder">
                <text>{{ p.user_nickname.slice(0, 1) }}</text>
              </view>
              <view class="p-meta">
                <view class="p-top">
                  <text class="p-name">{{ formatMemberName(p) }}</text>
                  <text class="tag size-tag">需{{ p.party_size }}座</text>
                </view>
                <text class="p-pickup">期望上车 · {{ p.pickup_point || '待定' }}</text>
                <text v-if="p.remark" class="p-remark">{{ p.remark }}</text>
              </view>
            </view>

            <button
              v-if="canShowPickButton(p)"
              class="btn-amber pick-pool-btn"
              @click="onDriverPick(p)"
            >
              接TA同行
            </button>
            <text
              v-else-if="detail.my_car && !detail.my_car.is_locked && p.party_size > detail.my_car.remaining_seats"
              class="seat-short-tip"
            >
              余座不足
            </text>
          </view>
        </view>
      </view>

      <!-- Tab 2: 全部名单 -->
      <view v-else class="board-body">
        <view class="card">
          <text class="section-label">已确认成员（{{ activity.confirmed_count }}人）</text>
          <view v-if="detail.confirmed_regs.length === 0" class="empty-pool">
            <text>暂无人报名，快来开启第一席</text>
          </view>
          <view v-for="r in detail.confirmed_regs" :key="r._id" class="roster-row">
            <view class="roster-left">
              <text class="roster-name">{{ formatMemberName(r) }}</text>
              <text v-if="r.remark" class="roster-remark">{{ r.remark }}</text>
            </view>
            <text class="tag mode-tag">{{ TRAVEL_MODE_LABELS[r.travel_mode] }}</text>
          </view>
        </view>

        <view v-if="detail.pending_regs.length > 0" class="card section-card">
          <view class="pending-head">
            <text class="section-label no-mb">待审核（{{ detail.pending_regs.length }}单）</text>
            <text v-if="detail.is_creator" class="manage-link" @click="goManage">去审核 ›</text>
          </view>
          <view v-for="r in detail.pending_regs" :key="r._id" class="roster-row">
            <text class="roster-name">{{ formatMemberName(r) }}</text>
            <text class="tag neutral-tag">{{ TRAVEL_MODE_LABELS[r.travel_mode] }}</text>
          </view>
        </view>

        <view v-if="detail.waitlist_regs.length > 0" class="card section-card">
          <text class="section-label">候补队列（{{ detail.waitlist_regs.length }}单）</text>
          <view v-for="(w, idx) in detail.waitlist_regs" :key="w._id" class="roster-row">
            <text class="roster-name">{{ idx + 1 }}. {{ formatMemberName(w) }}</text>
            <text class="tag wait-tag">候补 {{ w.party_size }}人</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 底部固定毛玻璃操作栏（预留三键/小黑条安全区） -->
    <view class="bottom-bar">
      <button class="sub-action" open-type="share">
        <text class="action-icon">↗</text>
        <text class="action-label">转发</text>
      </button>
      <button class="sub-action" @click="onCopyRoster">
        <text class="action-icon">≡</text>
        <text class="action-label">接龙</text>
      </button>
      <button
        class="btn-primary main-cta"
        :disabled="primaryCtaDisabled"
        @click="onPrimaryCta"
      >
        {{ primaryCtaText }}
      </button>
    </view>

    <RegistrationSheet
      v-if="detail"
      :visible="showRegSheet"
      :activity="detail.activity"
      :cars="detail.cars"
      :existing-reg="detail.my_registration"
      :existing-car="detail.my_car"
      :submitting="submitting"
      :initial-car-id="presetCarId"
      @close="onCloseRegSheet"
      @open-disclaimer="showDisclaimer = true"
      @submit="onSubmitReg"
      @cancel-reg="onCancelReg"
    />

    <DisclaimerModal
      :visible="showDisclaimer"
      :extra-disclaimer="activity.extra_disclaimer"
      @close="showDisclaimer = false"
    />

    <ProfileModal
      :visible="showProfile"
      :user="currentUser"
      @close="showProfile = false"
      @saved="onProfileSaved"
    />
  </view>

  <view v-else class="loading-page">
    <NavBar title="荒野拾光同行" :show-back="true" />
    <view class="loading-inner">
      <text>{{ loadError || '正在加载行程详情...' }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onLoad, onPullDownRefresh, onShareAppMessage, onShow } from '@dcloudio/uni-app'
import { api } from '@/api'
import CarCard from '@/components/CarCard.vue'
import DisclaimerModal from '@/components/DisclaimerModal.vue'
import NavBar from '@/components/NavBar.vue'
import ProfileModal from '@/components/ProfileModal.vue'
import RegistrationSheet from '@/components/RegistrationSheet.vue'
import RouteCover from '@/components/RouteCover.vue'
import {
  ActivityDetail,
  DIFFICULTY_COLORS,
  DIFFICULTY_LABELS,
  Registration,
  RegistrationPayload,
  TRACK_PLATFORM_LABELS,
  TRAVEL_MODE_LABELS,
  UserProfile,
} from '@/types/hiking'
import {
  buildGroupRosterText,
  buildShareTitle,
  formatDeadlineCountdown,
  formatMemberName,
  formatShortDateTime,
  getDisplayStatus,
  isActivityFull,
  isDeadlinePassed,
} from '@/utils/format'

const activityId = ref('')
const detail = ref<ActivityDetail | null>(null)
const loadError = ref('')
const boardTab = ref<'carpool' | 'roster'>('carpool')
const showRegSheet = ref(false)
const presetCarId = ref<string | null>(null)
const showDisclaimer = ref(false)
const showProfile = ref(false)
const submitting = ref(false)
const currentUser = ref<UserProfile | null>(null)

const activity = computed(() => detail.value!.activity)
const detailStatusInfo = computed(() => getDisplayStatus(activity.value))
const deadlinePassed = computed(() => isDeadlinePassed(activity.value))
const countdownText = computed(() => formatDeadlineCountdown(activity.value.deadline_time))

const totalFreeSeats = computed(() =>
  (detail.value?.cars || [])
    .filter((c) => !c.is_locked)
    .reduce((sum, c) => sum + c.remaining_seats, 0),
)

const poolHeadCount = computed(() =>
  (detail.value?.carpool_pool || []).reduce((sum, r) => sum + r.party_size, 0),
)

const noticeText = computed(() => detail.value?.my_registration?.driver_action_notice || '')

const myStatusText = computed(() => {
  const d = detail.value
  const mr = d?.my_registration
  if (!d || !mr) return ''
  if (mr.status === 'PENDING_APPROVAL') return '待发起人审核'
  if (mr.status === 'WAITLIST') return `候补队列第 ${d.waitlist_position} 位（${mr.party_size}人）`
  const modeText = TRAVEL_MODE_LABELS[mr.travel_mode]
  if (mr.travel_mode === 'RIDE') {
    const car = d.cars.find((c) => c._id === mr.car_id)
    return car ? `已报名 · 已上 [${car.driver_nickname}] 的车` : '已报名 · 待拼车池等待选座'
  }
  if (mr.travel_mode === 'DRIVE_SHARE' && d.my_car) {
    return d.my_car.is_locked
      ? '已报名 · 车主（已锁车）'
      : `已报名 · 车主（余 ${d.my_car.remaining_seats} 座）`
  }
  return `已报名 · ${modeText}（${mr.party_size}人）`
})

const primaryCtaDisabled = computed(() => {
  const d = detail.value
  if (!d) return true
  if (d.activity.status === 'CANCELLED') return true
  if (d.activity.status === 'CLOSED' || deadlinePassed.value) return true
  return false
})

const primaryCtaText = computed(() => {
  const d = detail.value
  if (!d) return '加载中'
  if (d.activity.status === 'CANCELLED') return '行程已取消'
  if (d.activity.status === 'CLOSED' || deadlinePassed.value) return '报名已截止'
  if (d.my_registration) return '修改出行 / 换车'
  if (d.activity.need_approval) return '申请同行（需审核）'
  if (isActivityFull(d.activity)) return '名额已满 · 加入候补'
  return '立即报名同行'
})

async function loadDetail(force = false) {
  if (!activityId.value) return
  try {
    currentUser.value = await api.ensureSession()
    detail.value = await api.getActivityDetail(activityId.value, { force })
    loadError.value = ''
  } catch (err: any) {
    loadError.value = err.message || '行程加载失败'
  }
}

function onRegisterWithCarFromMap(data: { carId?: string }) {
  if (!data?.carId) return
  presetCarId.value = data.carId
  onPrimaryCta()
}

function onCloseRegSheet() {
  showRegSheet.value = false
  presetCarId.value = null
}

function openCarpoolMap() {
  if (!detail.value) return
  uni.navigateTo({
    url: `/pages/carpool-map/index?activityId=${encodeURIComponent(detail.value.activity._id)}`,
  })
}

onMounted(() => {
  uni.$on('carpool-map:register-with-car', onRegisterWithCarFromMap)
})

onUnmounted(() => {
  uni.$off('carpool-map:register-with-car', onRegisterWithCarFromMap)
})

onLoad((options) => {
  activityId.value = options?.id ? decodeURIComponent(options.id) : ''
  if (activityId.value) {
    const cached = api.getCachedActivityDetail(activityId.value)
    if (cached) detail.value = cached
  }
})

onShow(() => {
  loadDetail(false)
})

onPullDownRefresh(async () => {
  await loadDetail(true)
  uni.stopPullDownRefresh()
})

onShareAppMessage(() => {
  if (!detail.value) {
    return {
      title: '荒野拾光同行 · 一起去山野吧',
      path: '/pages/index/index',
    }
  }
  return {
    title: buildShareTitle(detail.value),
    path: `/pages/detail/index?id=${encodeURIComponent(detail.value.activity._id)}`,
  }
}
)

function canShowPickButton(p: Registration): boolean {
  const myCar = detail.value?.my_car
  if (!myCar || myCar.is_locked) return false
  return myCar.remaining_seats >= p.party_size
}

function onOpenLocation() {
  const a = activity.value
  if (a.meeting_lat && a.meeting_lng) {
    uni.openLocation({
      latitude: a.meeting_lat,
      longitude: a.meeting_lng,
      name: a.meeting_point_name,
      address: a.meeting_address || a.meeting_point_name,
    })
  } else {
    uni.setClipboardData({
      data: a.meeting_point_name,
      success: () => uni.showToast({ title: '已复制集合地点', icon: 'none' }),
    })
  }
}

function onCopyTrack() {
  if (!activity.value.track_ref) return
  uni.setClipboardData({
    data: activity.value.track_ref,
    success: () => {
      uni.showToast({ title: '已复制，去原 App 打开', icon: 'none' })
    },
  })
}

function onCopyRoster() {
  if (!detail.value) return
  uni.setClipboardData({
    data: buildGroupRosterText(detail.value),
    success: () => {
      uni.showToast({ title: '接龙清单已复制', icon: 'success' })
    },
  })
}

function previewTrackImages(current: string) {
  uni.previewImage({
    current,
    urls: activity.value.track_images,
  })
}

function goManage() {
  uni.navigateTo({
    url: `/pages/manage/index?id=${encodeURIComponent(activity.value._id)}`,
  })
}

function onPrimaryCta() {
  if (primaryCtaDisabled.value) return
  const name = currentUser.value?.nickname || ''
  if (!detail.value?.my_registration && /^山友_[A-Z0-9]{4}$/.test(name)) {
    showProfile.value = true
    return
  }
  showRegSheet.value = true
}

function onProfileSaved(user: UserProfile) {
  currentUser.value = user
  showProfile.value = false
  showRegSheet.value = true
}

async function onSubmitReg(payload: RegistrationPayload) {
  if (!detail.value) return
  submitting.value = true
  try {
    if (detail.value.my_registration) {
      detail.value = await api.updateRegistration(detail.value.my_registration._id, payload)
      uni.showToast({ title: '已更新出行信息', icon: 'success' })
    } else {
      detail.value = await api.submitRegistration(detail.value.activity._id, payload)
      const st = detail.value.my_registration?.status
      uni.showToast({
        title:
          st === 'PENDING_APPROVAL'
            ? '已提交，等待审核'
            : st === 'WAITLIST'
              ? '已进入候补队列'
              : '报名成功',
        icon: 'success',
      })
    }
    showRegSheet.value = false
    presetCarId.value = null
  } catch (err: any) {
    uni.showToast({ title: err.message || '提交失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}

async function onCancelReg() {
  if (!detail.value?.my_registration) return
  submitting.value = true
  try {
    detail.value = await api.cancelRegistration(detail.value.my_registration._id)
    showRegSheet.value = false
    uni.showToast({ title: '已取消报名', icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '取消失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}

async function onSelectCar(carId: string) {
  if (!detail.value?.my_registration) return
  uni.showLoading({ title: '正在占座...' })
  try {
    detail.value = await api.selectCar(detail.value.my_registration._id, carId)
    uni.showToast({ title: '上车成功！', icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '选座失败', icon: 'none' })
    await loadDetail(true)
  } finally {
    uni.hideLoading()
  }
}

async function onLeaveCar() {
  if (!detail.value?.my_registration) return
  uni.showModal({
    title: '确认下车？',
    content: '下车后你将回到待拼车池，释放的座位可供其他山友选择。',
    success: async (res) => {
      if (!res.confirm || !detail.value?.my_registration) return
      try {
        detail.value = await api.selectCar(detail.value.my_registration._id, null)
        uni.showToast({ title: '已回到待拼车池', icon: 'none' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '操作失败', icon: 'none' })
      }
    },
  })
}

async function onDriverPick(p: Registration) {
  const myCar = detail.value?.my_car
  if (!myCar) return
  try {
    detail.value = await api.driverPickPassenger(myCar._id, p._id)
    uni.showToast({ title: `已接 ${p.user_nickname} 上车`, icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
    await loadDetail(true)
  }
}

async function onDriverRemovePassenger(carId: string, passengerRegId: string, nickname: string) {
  uni.showModal({
    title: '移出乘客',
    content: `确认将「${nickname}」移回待拼车池吗？`,
    confirmColor: '#B84238',
    success: async (res) => {
      if (!res.confirm) return
      try {
        detail.value = await api.driverRemovePassenger(carId, passengerRegId)
        uni.showToast({ title: '已移回待拼车池', icon: 'none' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '移出失败', icon: 'none' })
      }
    },
  })
}

async function onDriverToggleLock(carId: string, isLocked: boolean) {
  try {
    detail.value = await api.driverToggleLock(carId, isLocked)
    uni.showToast({ title: isLocked ? '已锁定发车' : '已解锁继续接人', icon: 'none' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
  }
}

async function onDismissNotice() {
  if (!detail.value?.my_registration) return
  await api.dismissNotice(detail.value.my_registration._id)
  detail.value.my_registration.driver_action_notice = null
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background-color: $color-bg;
  padding-bottom: calc(200rpx + constant(safe-area-inset-bottom));
  padding-bottom: calc(200rpx + env(safe-area-inset-bottom));
}

.loading-page {
  min-height: 100vh;
  background-color: $color-bg;
}

.loading-inner {
  padding: 160rpx 40rpx;
  text-align: center;
  color: $color-text-muted;
}

.detail-badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-bottom: 14rpx;
}

.title-header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.title-col {
  flex: 1;
  min-width: 0;
}

.creator-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  background-color: $color-primary;
  color: #f4d19f;
  font-size: 23rpx;
  font-weight: 700;
  height: 58rpx;
  line-height: 58rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  margin-top: 4rpx;
  flex-shrink: 0;
  box-shadow: 0 6rpx 16rpx rgba(20, 26, 23, 0.14);
}

.pending-dot {
  min-width: 32rpx;
  height: 32rpx;
  line-height: 32rpx;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background-color: $color-danger;
  color: #ffffff;
  font-size: 19rpx;
  font-weight: 700;
  text-align: center;
}

.sheet-main {
  position: relative;
  z-index: 2;
  margin-top: -36rpx;
  border-radius: 36rpx 36rpx 0 0;
  background-color: $color-bg;
  padding: 32rpx 28rpx 0;
}

.notice-banner {
  background-color: $color-accent-light;
  border: 1rpx solid #efd2b0;
  border-radius: $radius-sm;
  padding: 16rpx 22rpx;
  margin-bottom: 24rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.notice-msg {
  flex: 1;
  font-size: 24rpx;
  color: #9e5a16;
  line-height: 1.5;
}

.notice-dismiss {
  font-size: 23rpx;
  font-weight: 700;
  color: $color-accent;
  flex-shrink: 0;
}

.intro-block {
  margin-bottom: 26rpx;
}

.act-title {
  display: block;
  font-size: 42rpx;
  font-weight: 800;
  color: $color-text;
  line-height: 1.25;
}

.act-host {
  display: block;
  font-size: 24rpx;
  color: $color-text-secondary;
  margin-top: 10rpx;
}

.my-status-strip {
  margin-top: 16rpx;
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  background-color: $color-moss-light;
  border-radius: 999rpx;
  padding: 8rpx 20rpx;
}

.ms-dot {
  font-size: 16rpx;
  color: $color-moss;
}

.ms-txt {
  font-size: 23rpx;
  font-weight: 700;
  color: $color-moss;
}

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 24rpx;
}

.info-card {
  min-width: 0;
  background-color: #ffffff;
  border: 1rpx solid $color-border;
  border-radius: $radius-md;
  padding: 20rpx 22rpx;
}

.info-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.info-k {
  display: block;
  font-size: 21rpx;
  font-weight: 600;
  color: $color-text-muted;
  margin-bottom: 6rpx;
}

.nav-tag {
  font-size: 21rpx;
  font-weight: 700;
  color: $color-accent;
  margin-bottom: 6rpx;
}

.info-v {
  display: block;
  font-size: 25rpx;
  font-weight: 700;
  color: $color-text;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cap-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 24rpx;
}

.cap-label {
  font-size: 24rpx;
  font-weight: 700;
  color: $color-text;
}

.cap-seat {
  font-size: 23rpx;
  font-weight: 700;
  color: $color-accent;
}

.cap-track {
  margin-top: 10rpx;
  height: 10rpx;
  border-radius: 999rpx;
  background-color: #e8e2d7;
  overflow: hidden;
}

.cap-fill {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #1c5c47 0%, #c97a2b 100%);
}

.section-card {
  margin-bottom: 24rpx;
}

.track-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 20rpx;
}

.track-brand {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.track-badge {
  background-color: $color-primary;
  color: #f4d19f;
  font-size: 21rpx;
  font-weight: 700;
  padding: 5rpx 14rpx;
  border-radius: 10rpx;
}

.track-title {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-text;
}

.copy-track-btn {
  margin: 0;
}

.metrics-bar {
  display: flex;
  align-items: center;
  justify-content: space-around;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 20rpx 0;
}

.metric-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
}

.metric-num {
  font-size: 38rpx;
  font-weight: 800;
  color: $color-text;
}

.metric-unit {
  font-size: 21rpx;
  color: $color-text-muted;
  margin-top: 2rpx;
}

.metric-divider {
  width: 1rpx;
  height: 44rpx;
  background-color: $color-border;
}

.track-ref-box {
  margin-top: 16rpx;
  padding: 14rpx 18rpx;
  background-color: #faf9f6;
  border: 1rpx solid $color-border;
  border-radius: $radius-sm;
}

.track-ref-text {
  font-size: 23rpx;
  color: $color-text-secondary;
  word-break: break-all;
}

.track-imgs {
  display: flex;
  gap: 14rpx;
  margin-top: 16rpx;
}

.track-img {
  width: 180rpx;
  height: 136rpx;
  border-radius: $radius-sm;
  background-color: $color-surface-soft;
}

.section-label {
  display: block;
  font-size: 26rpx;
  font-weight: 700;
  color: $color-text;
  margin-bottom: 12rpx;
}

.no-mb {
  margin-bottom: 0;
}

.desc-text {
  display: block;
  font-size: 26rpx;
  color: $color-text-secondary;
  line-height: 1.7;
}

.disclaimer-entry {
  display: block;
  font-size: 23rpx;
  color: $color-accent;
  margin-top: 14rpx;
  font-weight: 600;
}

.seg-tabs {
  display: flex;
  background-color: $color-surface-soft;
  border-radius: $radius-pill;
  padding: 6rpx;
  margin-bottom: 22rpx;
}

.seg-tab {
  flex: 1;
  border-radius: $radius-pill;
  padding: 14rpx 16rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: 27rpx;
  font-weight: 500;
  color: $color-text-secondary;
}

.seg-tab.active {
  background-color: #ffffff;
  color: $color-text;
  font-weight: 800;
  box-shadow: 0 4rpx 14rpx rgba(20, 26, 23, 0.08);
}

.seg-sub {
  font-size: 20rpx;
  color: $color-text-muted;
  margin-top: 2rpx;
  font-weight: 500;
}

.empty-carpool {
  text-align: center;
  padding: 40rpx 24rpx;
  margin-bottom: 20rpx;
}

.empty-txt {
  display: block;
  font-size: 27rpx;
  color: $color-text-secondary;
  font-weight: 600;
}

.empty-sub {
  display: block;
  font-size: 23rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
}

.pool-card {
  margin-top: 6rpx;
}

.pool-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.pool-title {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-text;
}

.pool-sub {
  font-size: 21rpx;
  color: $color-text-muted;
}

.empty-pool {
  font-size: 24rpx;
  color: $color-text-muted;
  padding: 18rpx 0;
  text-align: center;
}

.pool-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid #f1ede5;
}

.pool-left {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex: 1;
  min-width: 0;
}

.p-avatar {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.p-placeholder {
  background-color: $color-accent-light;
  color: $color-accent;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 700;
}

.p-meta {
  min-width: 0;
  flex: 1;
}

.p-top {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.p-name {
  font-size: 27rpx;
  font-weight: 700;
  color: $color-text;
}

.size-tag {
  background-color: $color-accent-light;
  color: $color-accent;
  font-size: 20rpx;
}

.p-pickup {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
}

.p-remark {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 2rpx;
}

.pick-pool-btn {
  margin: 0;
  height: 60rpx;
  line-height: 60rpx;
  padding: 0 24rpx;
  flex-shrink: 0;
}

.seat-short-tip {
  font-size: 22rpx;
  color: $color-text-muted;
  flex-shrink: 0;
}

.roster-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 0;
  border-top: 1rpx solid #f1ede5;
  gap: 12rpx;
}

.roster-left {
  flex: 1;
  min-width: 0;
}

.roster-name {
  display: block;
  font-size: 27rpx;
  font-weight: 600;
  color: $color-text;
}

.roster-remark {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
}

.mode-tag {
  background-color: $color-moss-light;
  color: $color-moss;
  flex-shrink: 0;
}

.neutral-tag {
  background-color: $color-surface-soft;
  color: $color-text-secondary;
  flex-shrink: 0;
}

.wait-tag {
  background-color: $color-warning-light;
  color: $color-warning;
  flex-shrink: 0;
}

.pending-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.manage-link {
  font-size: 24rpx;
  font-weight: 700;
  color: $color-accent;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 600;
  background-color: rgba(255, 255, 255, 0.96);
  border-top: 1rpx solid $color-border;
  box-shadow: 0 -10rpx 30rpx rgba(20, 26, 23, 0.08);
  padding: 18rpx 28rpx calc(52rpx + constant(safe-area-inset-bottom));
  padding: 18rpx 28rpx calc(52rpx + env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.sub-action {
  background-color: $color-bg;
  border: 1rpx solid $color-border;
  border-radius: 22rpx;
  width: 96rpx;
  height: 90rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin: 0;
  line-height: 1.2;
  flex-shrink: 0;
}

.action-icon {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-text;
}

.action-label {
  font-size: 19rpx;
  font-weight: 600;
  color: $color-text-secondary;
  margin-top: 4rpx;
}

.main-cta {
  flex: 1;
  margin: 0;
}

.map-entry-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 20rpx;
  border-radius: $radius-md;
  background: linear-gradient(135deg, #edf4f0 0%, #f9f6ef 100%);
  border: 1.5rpx solid #cfe0d7;
}

.map-entry-left {
  display: flex;
  align-items: center;
  gap: 16rpx;
  flex: 1;
  min-width: 0;
}

.map-entry-icon {
  width: 68rpx;
  height: 68rpx;
  border-radius: 20rpx;
  background-color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32rpx;
  box-shadow: 0 4rpx 14rpx rgba(28, 92, 71, 0.1);
  flex-shrink: 0;
}

.map-entry-meta {
  flex: 1;
  min-width: 0;
}

.map-entry-title {
  display: block;
  font-size: 27rpx;
  font-weight: 800;
  color: #1c5c47;
}

.map-entry-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
}

.map-entry-arrow {
  font-size: 34rpx;
  color: #1c5c47;
  font-weight: 700;
  flex-shrink: 0;
}
</style>
