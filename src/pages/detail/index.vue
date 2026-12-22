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
        <text class="notice-dismiss" @click="onDismissNotice">我知道了</text>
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
          <view class="ms-left">
            <text class="ms-dot">●</text>
            <text class="ms-txt">{{ myStatusText }}</text>
          </view>
          <text
            v-if="myAgreedStop"
            class="ms-nav-pill"
            @click="onNavMyAgreedStop"
          >
            导航去上车点 ›
          </text>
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

      <!-- 行程与装备说明 -->
      <view v-if="activity.description" class="card section-card">
        <text class="section-label">行程与装备说明</text>
        <text class="desc-text">{{ activity.description }}</text>
        <text class="disclaimer-entry" @click="showDisclaimer = true">
          查看《户外 AA 活动免责声明》 ›
        </text>
      </view>

      <!-- 行程微信群二维码（未报名/待审/候补锁态，已确认/发起人直接解锁长按识别） -->
      <view v-if="activity.has_group_qrcode || activity.group_qrcode" class="card section-card qr-card">
        <view class="qr-card-head">
          <text class="section-label no-mb">行程微信群</text>
          <text v-if="activity.group_qrcode" class="qr-badge unlocked">已解锁</text>
          <text v-else class="qr-badge locked">报名确认后解锁</text>
        </view>

        <view v-if="activity.group_qrcode" class="qr-unlocked-body">
          <view class="qr-img-box" @click="previewGroupQrcode">
            <image
              class="qr-img"
              :src="activity.group_qrcode"
              mode="aspectFit"
              show-menu-by-longpress
            />
          </view>
          <view class="qr-unlocked-meta">
            <text class="qr-unlocked-title">长按二维码识别加入行程群</text>
            <text class="qr-unlocked-sub">点击图片可全屏放大；若群码已过期，请联系发起人更新</text>
          </view>
        </view>

        <view v-else class="qr-locked-body">
          <view class="qr-lock-icon">🔒</view>
          <view class="qr-locked-meta">
            <text class="qr-locked-title">{{ groupQrLockedTitle }}</text>
            <text class="qr-locked-sub">为防广告打扰，仅已确认报名队友与发起人可见</text>
          </view>
          <text
            v-if="!detail.my_registration && !primaryCtaDisabled"
            class="qr-join-link"
            @click="onPrimaryCta"
          >
            去报名 ›
          </text>
        </view>
      </view>

      <!-- 分段切换：同行搭车 / 全部名单 -->
      <view class="seg-tabs">
        <view
          class="seg-tab"
          :class="boardTab === 'carpool' ? 'active' : ''"
          @click="boardTab = 'carpool'"
        >
          <text>同行搭车</text>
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

      <!-- Tab 1: 同行搭车 -->
      <view v-if="boardTab === 'carpool'" class="board-body">
        <!-- 搭车地图入口 -->
        <view class="map-entry-card" @click="openCarpoolMap">
          <view class="map-entry-left">
            <view class="map-entry-icon">🗺</view>
            <view class="map-entry-meta">
              <text class="map-entry-title">搭车地图 · 看位置选顺路</text>
              <text class="map-entry-sub">
                {{
                  detail.my_car
                    ? '在地图上查看待搭车队友，支持多选一键捞人'
                    : '查看各车出发点与顺路方向虚线，一键选车上车'
                }}
              </text>
            </view>
          </view>
          <text class="map-entry-arrow">›</text>
        </view>

        <view v-if="detail.cars.length === 0" class="card empty-carpool">
          <text class="empty-txt">暂时还没有可搭车车辆</text>
          <text class="empty-sub">如果你自驾且有空位，报名选「自驾可搭车」即可发车位</text>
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
          @switch-stop="onSwitchStop"
          @open-driver-route="openDriverRoute"
          @remove-passenger="onDriverRemovePassenger"
          @toggle-lock="onDriverToggleLock"
        />

        <!-- 待搭车池 -->
        <view class="card pool-card">
          <view class="pool-head">
            <text class="pool-title">待搭车池（{{ poolHeadCount }}人）</text>
            <text class="pool-sub">车主可直接邀请顺路队友搭车</text>
          </view>

          <view v-if="detail.carpool_pool.length === 0" class="empty-pool">
            <text>暂无等待搭车的队友</text>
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
              邀TA搭车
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
            <text class="tag roster-badge" :class="`roster-tone-${getRosterBadge(r).tone}`">
              {{ getRosterBadge(r).text }}
            </text>
          </view>
        </view>

        <view v-if="detail.pending_regs.length > 0" class="card section-card">
          <view class="pending-head">
            <text class="section-label no-mb">待审核（{{ formatRegGroupSummary(detail.pending_regs) }}）</text>
            <text v-if="detail.is_creator" class="manage-link" @click="goManage">去审核 ›</text>
          </view>
          <view v-for="r in detail.pending_regs" :key="r._id" class="roster-row">
            <text class="roster-name">{{ formatMemberName(r) }}</text>
            <text class="tag neutral-tag">{{ TRAVEL_MODE_LABELS[r.travel_mode] }}</text>
          </view>
        </view>

        <view v-if="detail.waitlist_regs.length > 0" class="card section-card">
          <text class="section-label">候补队列（{{ formatRegGroupSummary(detail.waitlist_regs) }}）</text>
          <view v-for="(w, idx) in detail.waitlist_regs" :key="w._id" class="roster-row">
            <text class="roster-name">{{ idx + 1 }}. {{ formatMemberName(w) }}</text>
            <text class="tag wait-tag">候补 {{ w.party_size }}人</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 底部固定毛玻璃操作栏（预留三键/小黑条安全区） -->
    <view class="bottom-bar">
      <button class="sub-action" open-type="share" @click="onShareWithRoster">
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
      :initial-stop-id="presetStopId"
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
      :reason-tip="profileReasonTip"
      @close="onCloseProfile"
      @saved="onProfileSaved"
    />

    <StopPickerModal
      :visible="stopPickerVisible"
      :title="stopPickerTitle"
      :subtitle="stopPickerSubtitle"
      :stops="stopPickerStops"
      :selected-stop-id="stopPickerSelectedId"
      :ref-lat="stopPickerRefLat"
      :ref-lng="stopPickerRefLng"
      :passenger-count-by-stop="stopPickerPaxCounts"
      :confirm-text="stopPickerConfirmText"
      @close="stopPickerVisible = false"
      @confirm="onConfirmStopPicker"
    />

    <!-- 报名确认后自动弹出群二维码引导 -->
    <view v-if="showGroupQrModal && activity.group_qrcode" class="qr-modal-mask">
      <view class="qr-modal-backdrop" @click="showGroupQrModal = false" />
      <view class="qr-modal-card">
        <text class="qr-modal-badge">报名已确认</text>
        <text class="qr-modal-title">扫码进入行程微信群</text>
        <text class="qr-modal-sub">长按下方二维码识别进群，方便接收出发与搭车通知</text>
        <view class="qr-modal-img-wrap" @click="previewGroupQrcode">
          <image
            class="qr-modal-img"
            :src="activity.group_qrcode"
            mode="aspectFit"
            show-menu-by-longpress
          />
        </view>
        <text class="qr-modal-hint">也可点击放大，或稍后在行程详情页随时查看</text>
        <button class="btn-primary qr-modal-btn" @click="showGroupQrModal = false">
          我知道了
        </button>
      </view>
    </view>

    <!-- 发布活动后一键转发微信群引导弹窗 -->
    <view v-if="showJustCreatedShareModal && detail" class="qr-modal-mask">
      <view class="qr-modal-backdrop" @click="showJustCreatedShareModal = false" />
      <view class="qr-modal-card">
        <text class="qr-modal-badge">行程已发布</text>
        <text class="qr-modal-title">转发到徒步微信群</text>
        <view class="share-preview-box">
          <text class="share-preview-title">{{ shareCardTitle }}</text>
          <text class="share-preview-sub">
            {{ formatShortDateTime(activity.start_time) }} · {{ activity.meeting_point_name }}
          </text>
        </view>
        <text class="qr-modal-hint">点击转发时会自动复制接龙文案，发完卡片可直接粘贴到群里</text>
        <button
          class="btn-primary qr-modal-btn"
          open-type="share"
          @click="onShareWithRoster"
        >
          立即转发到群（同时复制接龙）
        </button>
        <text class="share-later-btn" @click="showJustCreatedShareModal = false">
          稍后再发
        </text>
      </view>
    </view>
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
import {
  consumeSystemOverlayReturn,
  openLocationWithGuard,
  previewImageWithGuard,
} from '@/utils/systemOverlay'
import CarCard from '@/components/CarCard.vue'
import DisclaimerModal from '@/components/DisclaimerModal.vue'
import NavBar from '@/components/NavBar.vue'
import ProfileModal from '@/components/ProfileModal.vue'
import RegistrationSheet from '@/components/RegistrationSheet.vue'
import RouteCover from '@/components/RouteCover.vue'
import StopPickerModal from '@/components/StopPickerModal.vue'
import {
  ActivityDetail,
  CarPickupStop,
  DIFFICULTY_COLORS,
  DIFFICULTY_LABELS,
  Registration,
  RegistrationPayload,
  TRACK_PLATFORM_LABELS,
  TRAVEL_MODE_LABELS,
  UserProfile,
} from '@/types/hiking'
import {
  findNearestStopId,
  getCarPickupStops,
  getOccupiedCarStops,
  getPassengerCountByStop,
  openNativeNavigation,
  resolvePassengerAgreedStop,
} from '@/utils/carStops'
import { isProfileComplete } from '@/utils/profile'
import {
  buildGroupRosterText,
  buildShareTitle,
  formatDeadlineCountdown,
  formatMemberName,
  formatRegGroupSummary,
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
const presetStopId = ref<string | null>(null)
const showDisclaimer = ref(false)
const showGroupQrModal = ref(false)
const pendingJustCreatedShare = ref(false)
const showJustCreatedShareModal = ref(false)
const showProfile = ref(false)
const profileReasonTip = ref('')
const submitting = ref(false)
const currentUser = ref<UserProfile | null>(null)
let pendingAfterProfile: (() => void) | null = null

const stopPickerVisible = ref(false)
const stopPickerTitle = ref('')
const stopPickerSubtitle = ref('')
const stopPickerStops = ref<CarPickupStop[]>([])
const stopPickerSelectedId = ref<string | null>(null)
const stopPickerRefLat = ref(0)
const stopPickerRefLng = ref(0)
const stopPickerPaxCounts = ref<Record<string, number>>({})
const stopPickerConfirmText = ref('确认')
let stopPickerCallback: ((stopId: string) => void) | null = null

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

const shareCardTitle = computed(() => (detail.value ? buildShareTitle(detail.value) : ''))

function getRosterBadge(r: Registration): { text: string; tone: 'moss' | 'amber' | 'neutral' } {
  const d = detail.value
  if (r.travel_mode === 'DRIVE_SHARE') {
    const car = d?.cars.find((c) => c.registration_id === r._id)
    if (!car) return { text: '自驾可搭车', tone: 'neutral' }
    if (car.is_locked) return { text: '车主·已锁车', tone: 'amber' }
    if (car.remaining_seats > 0) return { text: `车主·余${car.remaining_seats}座`, tone: 'moss' }
    return { text: '车主·已满座', tone: 'neutral' }
  }
  if (r.travel_mode === 'RIDE') {
    if (r.car_id) {
      const car = d?.cars.find((c) => c._id === r.car_id)
      const nick = car?.driver_nickname || ''
      const shortNick = nick.length > 6 ? `${nick.slice(0, 6)}…` : nick
      return { text: car ? `已上[${shortNick}]的车` : '已上车', tone: 'moss' }
    }
    return { text: '待搭车', tone: 'amber' }
  }
  if (r.travel_mode === 'DRIVE_SOLO') return { text: '自驾不搭车', tone: 'neutral' }
  return { text: '自行前往', tone: 'neutral' }
}

function onShareWithRoster() {
  showJustCreatedShareModal.value = false
  if (!detail.value) return
  const text = buildGroupRosterText(detail.value)
  uni.setClipboardData({
    data: text,
    success: () => {
      uni.showToast({
        title: '已顺带复制接龙，发完卡片可粘贴到群里',
        icon: 'none',
        duration: 2400,
      })
    },
    fail: () => {
      // ignore
    },
  })
}

const groupQrLockedTitle = computed(() => {
  const st = detail.value?.my_registration?.status
  if (st === 'PENDING_APPROVAL') return '已提交申请 · 审核通过后解锁'
  if (st === 'WAITLIST') return '候补排队中 · 转正后自动解锁'
  return '已配置行程微信群 · 报名确认后解锁'
})

function previewGroupQrcode() {
  const src = detail.value?.activity.group_qrcode
  if (!src) return
  previewImageWithGuard({
    current: src,
    urls: [src],
  })
}

const myAgreedStop = computed(() => {
  const d = detail.value
  const mr = d?.my_registration
  if (!d || !mr || mr.status !== 'CONFIRMED' || mr.travel_mode !== 'RIDE' || !mr.car_id) {
    return null
  }
  const car = d.cars.find((c) => c._id === mr.car_id)
  if (!car) return null
  return resolvePassengerAgreedStop(mr, car)
})

const myStatusText = computed(() => {
  const d = detail.value
  const mr = d?.my_registration
  if (!d || !mr) return ''
  if (mr.status === 'PENDING_APPROVAL') return '待发起人审核'
  if (mr.status === 'WAITLIST') return `候补队列第 ${d.waitlist_position} 位（${mr.party_size}人）`
  const modeText = TRAVEL_MODE_LABELS[mr.travel_mode]
  if (mr.travel_mode === 'RIDE') {
    const car = d.cars.find((c) => c._id === mr.car_id)
    if (!car) return '已报名 · 待搭车池等待选座'
    const stop = myAgreedStop.value
    const stopLabel = stop ? ` · ${stop.name}${stop.pickup_time ? ` ${stop.pickup_time}` : ''}` : ''
    return `已上 [${car.driver_nickname}] 的车${stopLabel}`
  }
  if (mr.travel_mode === 'DRIVE_SHARE' && d.my_car) {
    return d.my_car.is_locked
      ? '已报名 · 车主（已锁车）'
      : `已报名 · 车主（余 ${d.my_car.remaining_seats} 座）`
  }
  return `已报名 · ${modeText}（${mr.party_size}人）`
})

function onNavMyAgreedStop() {
  if (!myAgreedStop.value) return
  openNativeNavigation(myAgreedStop.value)
}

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
    if (pendingJustCreatedShare.value && detail.value) {
      pendingJustCreatedShare.value = false
      showJustCreatedShareModal.value = true
    }
  } catch (err: any) {
    loadError.value = err.message || '行程加载失败'
  }
}

function onRegisterWithCarFromMap(data: { carId?: string; stopId?: string }) {
  if (!data?.carId) return
  presetCarId.value = data.carId
  presetStopId.value = data.stopId || null
  onPrimaryCta()
}

function onCloseRegSheet() {
  showRegSheet.value = false
  presetCarId.value = null
  presetStopId.value = null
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
  if (options?.justCreated === '1') {
    pendingJustCreatedShare.value = true
  }
  if (activityId.value) {
    const cached = api.getCachedActivityDetail(activityId.value)
    if (cached) detail.value = cached
  }
})

onShow(() => {
  if (detail.value && consumeSystemOverlayReturn()) return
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
    openLocationWithGuard({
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
  previewImageWithGuard({
    current,
    urls: activity.value.track_images,
  })
}

function goManage() {
  uni.navigateTo({
    url: `/pages/manage/index?id=${encodeURIComponent(activity.value._id)}`,
  })
}

function requireProfile(tip: string, action: () => void): boolean {
  if (isProfileComplete(currentUser.value)) return true
  profileReasonTip.value = tip
  pendingAfterProfile = action
  showProfile.value = true
  return false
}

function onCloseProfile() {
  showProfile.value = false
  profileReasonTip.value = ''
  pendingAfterProfile = null
}

function onPrimaryCta() {
  if (primaryCtaDisabled.value) return
  if (!requireProfile('报名前请先同步微信头像与昵称，方便队友和车主认出你。', () => {
    showRegSheet.value = true
  })) return
  showRegSheet.value = true
}

function onProfileSaved(user: UserProfile) {
  currentUser.value = user
  showProfile.value = false
  profileReasonTip.value = ''
  const next = pendingAfterProfile
  pendingAfterProfile = null
  if (next) next()
}

function openStopPickerModal(opts: {
  title: string
  subtitle?: string
  stops: CarPickupStop[]
  selectedStopId?: string | null
  refLat?: number
  refLng?: number
  paxCounts?: Record<string, number>
  confirmText?: string
  onConfirm: (stopId: string) => void
}) {
  stopPickerTitle.value = opts.title
  stopPickerSubtitle.value = opts.subtitle || ''
  stopPickerStops.value = opts.stops
  stopPickerSelectedId.value = opts.selectedStopId || opts.stops[0]?.stop_id || null
  stopPickerRefLat.value = opts.refLat || 0
  stopPickerRefLng.value = opts.refLng || 0
  stopPickerPaxCounts.value = opts.paxCounts || {}
  stopPickerConfirmText.value = opts.confirmText || '确认'
  stopPickerCallback = opts.onConfirm
  stopPickerVisible.value = true
}

function onConfirmStopPicker(stopId: string) {
  stopPickerVisible.value = false
  const cb = stopPickerCallback
  stopPickerCallback = null
  if (cb) cb(stopId)
}

function openDriverRoute(carId: string) {
  if (!detail.value) return
  const car = detail.value.cars.find((c) => c._id === carId)
  if (!car) return
  const occupied = getOccupiedCarStops(car)
  if (occupied.length === 0) {
    openNativeNavigation({
      lat: detail.value.activity.meeting_lat,
      lng: detail.value.activity.meeting_lng,
      name: detail.value.activity.meeting_point_name,
      address: detail.value.activity.meeting_address,
    })
    return
  }
  uni.navigateTo({
    url: `/pages/driver-route/index?activityId=${encodeURIComponent(detail.value.activity._id)}&carId=${encodeURIComponent(carId)}`,
  })
}

async function onSubmitReg(payload: RegistrationPayload) {
  if (!detail.value) return
  const wasRegistered = Boolean(detail.value.my_registration)
  submitting.value = true
  try {
    if (wasRegistered && detail.value.my_registration) {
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
      if (st === 'CONFIRMED' && detail.value.activity.group_qrcode) {
        showGroupQrModal.value = true
      }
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

async function doSelectCarWithStop(carId: string, stopId?: string | null) {
  if (!detail.value?.my_registration) return
  uni.showLoading({ title: '正在占座...' })
  try {
    detail.value = await api.selectCar(detail.value.my_registration._id, carId, stopId)
    uni.showToast({ title: '已选好上车点', icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '选座失败', icon: 'none' })
    await loadDetail(true)
  } finally {
    uni.hideLoading()
  }
}

async function onSelectCar(carId: string) {
  if (!detail.value?.my_registration) return
  const run = async () => {
    const car = detail.value?.cars.find((c) => c._id === carId)
    if (!car || !detail.value?.my_registration) return
    const stops = getCarPickupStops(car)
    if (stops.length <= 1) {
      await doSelectCarWithStop(carId, stops[0]?.stop_id || null)
      return
    }
    const mr = detail.value.my_registration
    openStopPickerModal({
      title: '选择你的上车点',
      subtitle: `${car.driver_nickname} 的车共有 ${stops.length} 个顺路上车点，请选 1 站`,
      stops,
      selectedStopId: findNearestStopId(stops, mr.pickup_lat, mr.pickup_lng),
      refLat: mr.pickup_lat,
      refLng: mr.pickup_lng,
      paxCounts: getPassengerCountByStop(car),
      confirmText: '选这站并上车',
      onConfirm: (stopId) => {
        doSelectCarWithStop(carId, stopId)
      },
    })
  }
  if (!requireProfile('选车前请先同步微信头像与昵称，方便车主认出你。', run)) return
  await run()
}

function onSwitchStop(carId: string) {
  if (!detail.value?.my_registration) return
  const car = detail.value.cars.find((c) => c._id === carId)
  if (!car) return
  const stops = getCarPickupStops(car)
  const mr = detail.value.my_registration
  openStopPickerModal({
    title: '切换约定上车点',
    subtitle: '换站不会影响你的座位，车主导航将自动同步更新',
    stops,
    selectedStopId: mr.assigned_stop_id || stops[0]?.stop_id,
    paxCounts: getPassengerCountByStop(car),
    confirmText: '确认换到此站',
    onConfirm: (stopId) => {
      doSelectCarWithStop(carId, stopId)
    },
  })
}

async function onLeaveCar() {
  if (!detail.value?.my_registration) return
  uni.showModal({
    title: '确认下车？',
    content: '下车后你将回到待搭车池，释放的座位可供其他队友选择。',
    success: async (res) => {
      if (!res.confirm || !detail.value?.my_registration) return
      try {
        detail.value = await api.selectCar(detail.value.my_registration._id, null)
        uni.showToast({ title: '已回到待搭车池', icon: 'none' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '操作失败', icon: 'none' })
      }
    },
  })
}

async function doDriverPick(p: Registration, assignedStopId?: string | null) {
  const myCar = detail.value?.my_car
  if (!myCar) return
  try {
    detail.value = await api.driverPickPassenger(myCar._id, p._id, assignedStopId)
    uni.showToast({ title: `已邀请 ${p.user_nickname} 搭车`, icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
    await loadDetail(true)
  }
}

async function onDriverPick(p: Registration) {
  const myCar = detail.value?.my_car
  if (!myCar) return
  const stops = getCarPickupStops(myCar)
  if (stops.length <= 1) {
    await doDriverPick(p, stops[0]?.stop_id || null)
    return
  }
  const nearestId = findNearestStopId(stops, p.pickup_lat, p.pickup_lng)
  openStopPickerModal({
    title: `安排 ${p.user_nickname} 的上车点`,
    subtitle: `已按距离自动推荐离 TA 期望点（${p.pickup_point || '未知'}）最近的站点`,
    stops,
    selectedStopId: nearestId,
    refLat: p.pickup_lat,
    refLng: p.pickup_lng,
    paxCounts: getPassengerCountByStop(myCar),
    confirmText: '确认并邀请 TA 搭车',
    onConfirm: (stopId) => {
      doDriverPick(p, stopId)
    },
  })
}

async function onDriverRemovePassenger(carId: string, passengerRegId: string, nickname: string) {
  uni.showModal({
    title: '移出搭车队友',
    content: `确认将「${nickname}」移回待搭车池吗？`,
    confirmColor: '#B84238',
    success: async (res) => {
      if (!res.confirm) return
      try {
        detail.value = await api.driverRemovePassenger(carId, passengerRegId)
        uni.showToast({ title: '已移回待搭车池', icon: 'none' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '移出失败', icon: 'none' })
      }
    },
  })
}

async function onDriverToggleLock(carId: string, isLocked: boolean) {
  try {
    detail.value = await api.driverToggleLock(carId, isLocked)
    uni.showToast({ title: isLocked ? '已锁定座位' : '已解锁开放选座', icon: 'none' })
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
  color: #fff9f0;
  font-size: 23rpx;
  font-weight: 700;
  height: 58rpx;
  line-height: 58rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  margin-top: 4rpx;
  flex-shrink: 0;
  box-shadow: 0 6rpx 16rpx rgba(90, 57, 33, 0.18);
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  background-color: $color-moss-light;
  border-radius: 20rpx;
  padding: 12rpx 20rpx;
}

.ms-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
  flex: 1;
}

.ms-nav-pill {
  font-size: 22rpx;
  font-weight: 700;
  color: $color-moss;
  background-color: #ffffff;
  padding: 6rpx 16rpx;
  border-radius: $radius-pill;
  flex-shrink: 0;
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
  color: #fff9f0;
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

.qr-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 18rpx;
}

.qr-badge {
  font-size: 20rpx;
  font-weight: 700;
  padding: 4rpx 14rpx;
  border-radius: $radius-pill;
}

.qr-badge.unlocked {
  background-color: $color-moss-light;
  color: $color-moss;
}

.qr-badge.locked {
  background-color: $color-surface-soft;
  color: $color-text-muted;
}

.qr-unlocked-body {
  display: flex;
  align-items: center;
  gap: 22rpx;
}

.qr-img-box {
  width: 180rpx;
  height: 180rpx;
  border-radius: 16rpx;
  border: 1rpx solid $color-border;
  background-color: #ffffff;
  overflow: hidden;
  flex-shrink: 0;
  padding: 8rpx;
  box-sizing: border-box;
}

.qr-img {
  width: 100%;
  height: 100%;
}

.qr-unlocked-meta {
  flex: 1;
  min-width: 0;
}

.qr-unlocked-title {
  display: block;
  font-size: 27rpx;
  font-weight: 700;
  color: $color-text;
}

.qr-unlocked-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
  line-height: 1.5;
}

.qr-locked-body {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background-color: $color-bg;
  border: 1rpx dashed $color-border;
}

.qr-lock-icon {
  font-size: 32rpx;
  flex-shrink: 0;
}

.qr-locked-meta {
  flex: 1;
  min-width: 0;
}

.qr-locked-title {
  display: block;
  font-size: 25rpx;
  font-weight: 700;
  color: $color-text;
}

.qr-locked-sub {
  display: block;
  font-size: 21rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
}

.qr-join-link {
  font-size: 23rpx;
  font-weight: 700;
  color: $color-accent;
  flex-shrink: 0;
}

.qr-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 960;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
}

.qr-modal-backdrop {
  position: absolute;
  inset: 0;
  background-color: rgba(12, 28, 22, 0.56);
}

.qr-modal-card {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 600rpx;
  background-color: #ffffff;
  border-radius: 32rpx;
  padding: 36rpx 32rpx 32rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  box-shadow: 0 20rpx 60rpx rgba(12, 34, 26, 0.22);
}

.qr-modal-badge {
  font-size: 21rpx;
  font-weight: 700;
  color: $color-moss;
  background-color: $color-moss-light;
  padding: 6rpx 18rpx;
  border-radius: $radius-pill;
  margin-bottom: 14rpx;
}

.qr-modal-title {
  font-size: 34rpx;
  font-weight: 800;
  color: $color-text;
}

.qr-modal-sub {
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-top: 8rpx;
  line-height: 1.5;
}

.qr-modal-img-wrap {
  width: 400rpx;
  height: 400rpx;
  margin: 24rpx 0 16rpx;
  padding: 16rpx;
  border-radius: 22rpx;
  border: 1.5rpx solid $color-border;
  background-color: #ffffff;
  box-sizing: border-box;
}

.qr-modal-img {
  width: 100%;
  height: 100%;
}

.qr-modal-hint {
  font-size: 21rpx;
  color: $color-text-muted;
  margin-bottom: 24rpx;
}

.qr-modal-btn {
  width: 100%;
  height: 84rpx;
  line-height: 84rpx;
  font-size: 28rpx;
}

.share-preview-box {
  width: 100%;
  margin: 22rpx 0 18rpx;
  padding: 20rpx 22rpx;
  border-radius: 18rpx;
  background-color: $color-bg;
  border: 1rpx solid $color-border;
  text-align: left;
  box-sizing: border-box;
}

.share-preview-title {
  display: block;
  font-size: 26rpx;
  font-weight: 700;
  color: $color-text;
  line-height: 1.45;
}

.share-preview-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
}

.share-later-btn {
  display: inline-block;
  margin-top: 22rpx;
  font-size: 25rpx;
  color: $color-text-muted;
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

.roster-badge {
  flex-shrink: 0;
  max-width: 260rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.roster-tone-moss {
  background-color: $color-moss-light;
  color: $color-moss;
}

.roster-tone-amber {
  background-color: $color-warning-light;
  color: $color-warning;
}

.roster-tone-neutral {
  background-color: $color-surface-soft;
  color: $color-text-secondary;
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
