<template>
  <view class="route-page">
    <NavBar theme="light" :show-back="true" title="同行途经导航" />

    <view v-if="car && detail" class="route-content">
      <!-- 顶部串联地图预览 -->
      <view class="map-wrap">
        <map
          id="driverRouteMap"
          class="native-map"
          :latitude="centerLat"
          :longitude="centerLng"
          :scale="11"
          :markers="markers"
          :polyline="polylines"
          :include-points="includePoints"
          :show-compass="true"
          :enable-zoom="true"
          :enable-scroll="true"
        >
          <cover-view slot="callout">
            <cover-view
              v-for="item in calloutItems"
              :key="item.id"
              :marker-id="item.id"
              class="map-callout"
              :class="`cv-${item.variant}`"
            >
              <cover-view class="cv-left" :class="`cvl-${item.variant}`">{{ item.leftText }}</cover-view>
              <cover-view class="cv-right" :class="`cvr-${item.variant}`">{{ item.rightText }}</cover-view>
            </cover-view>
          </cover-view>
        </map>
        <view class="fab-fit" @click="fitAllPoints">
          <text class="fab-icon">⌖</text>
          <text class="fab-txt">全景</text>
        </view>
      </view>

      <!-- 下方逐站打卡与一键导航 -->
      <scroll-view scroll-y class="itinerary-scroll">
        <view class="itinerary-inner">
          <view class="summary-card">
            <view class="summary-top">
              <text class="summary-title">
                共途经 {{ occupiedStops.length }} 个有人的上车点 → 徒步集合点
              </text>
              <text
                v-if="checkedCount > 0"
                class="reset-link"
                @click="onResetChecked"
              >
                重置打卡
              </text>
            </view>
            <text class="summary-sub">
              已会合 {{ checkedCount }}/{{ occupiedStops.length }} 站
              <text v-if="skippedEmptyCount > 0">
                · 已自动跳过 {{ skippedEmptyCount }} 个无人上车点
              </text>
            </text>
          </view>

          <view
            v-for="(item, idx) in occupiedStops"
            :key="item.stop.stop_id"
            class="stop-step-card"
            :class="[
              isStopChecked(item.stop.stop_id) ? 'is-done' : '',
              nextUncheckedIndex === idx ? 'is-next' : '',
            ]"
          >
            <view class="step-head">
              <view class="step-left">
                <view class="step-badge" :class="isStopChecked(item.stop.stop_id) ? 'done' : ''">
                  <text>{{ isStopChecked(item.stop.stop_id) ? '✓' : idx + 1 }}</text>
                </view>
                <view class="step-meta">
                  <view class="step-name-row">
                    <text class="step-name">{{ item.stop.name }}</text>
                    <text v-if="nextUncheckedIndex === idx" class="next-tag">下一站</text>
                  </view>
                  <text class="step-sub">
                    {{ item.stop.pickup_time ? `预计 ${item.stop.pickup_time} · ` : '' }}共 {{ item.totalPeople }} 人会合
                  </text>
                </view>
              </view>
              <view
                class="check-toggle"
                :class="isStopChecked(item.stop.stop_id) ? 'checked' : ''"
                @click="toggleStopChecked(item.stop.stop_id)"
              >
                <text>{{ isStopChecked(item.stop.stop_id) ? '已会合' : '标记会合' }}</text>
              </view>
            </view>

            <view class="pax-chips">
              <view v-for="p in item.passengers" :key="p._id" class="pax-chip">
                <image v-if="p.user_avatar" class="pax-ava" :src="p.user_avatar" mode="aspectFill" />
                <view v-else class="pax-ava pax-ph">
                  <text>{{ p.user_nickname.slice(0, 1) }}</text>
                </view>
                <text class="pax-name">{{ formatMemberName(p) }}</text>
              </view>
            </view>

            <button
              class="nav-btn"
              :class="nextUncheckedIndex === idx ? 'primary' : ''"
              @click="onNavStop(item.stop)"
            >
              导航到此站（高德 / 百度 / 腾讯）
            </button>
          </view>

          <!-- 终点：徒步集合点 -->
          <view
            class="stop-step-card dest-card"
            :class="allStopsChecked ? 'is-next' : ''"
          >
            <view class="step-head">
              <view class="step-left">
                <view class="step-badge dest">
                  <text>终</text>
                </view>
                <view class="step-meta">
                  <view class="step-name-row">
                    <text class="step-name">{{ detail.activity.meeting_point_name }}</text>
                    <text v-if="allStopsChecked" class="next-tag">全部会合</text>
                  </view>
                  <text class="step-sub">
                    {{ detail.activity.meeting_address || '徒步集合终点' }}
                  </text>
                </view>
              </view>
            </view>
            <button
              class="nav-btn"
              :class="allStopsChecked ? 'primary' : ''"
              @click="onNavDestination"
            >
              {{ allStopsChecked ? '全部会合 · 导航去徒步集合点' : '导航去徒步集合点' }}
            </button>
          </view>

          <button class="copy-list-btn" @click="onCopyItinerary">
            复制完整途经点清单
          </button>
        </view>
      </scroll-view>
    </view>

    <view v-else class="empty-wrap">
      <text>{{ errorMsg || '正在加载同行路线...' }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, ref } from 'vue'
import { onLoad, onReady, onShow } from '@dcloudio/uni-app'
import { api } from '@/api'
import NavBar from '@/components/NavBar.vue'
import { ActivityDetail, CarPickupStop } from '@/types/hiking'
import { getCarPickupStops, getOccupiedCarStops, openNativeNavigation } from '@/utils/carStops'
import { formatMemberName } from '@/utils/format'
import { isValidCoord } from '@/utils/geo'
import { consumeSystemOverlayReturn } from '@/utils/systemOverlay'

const instance = getCurrentInstance()
const activityId = ref('')
const carId = ref('')
const detail = ref<ActivityDetail | null>(null)
const errorMsg = ref('')
const checkedStopIds = ref<string[]>([])
let mapCtx: UniApp.MapContext | null = null

const storageKey = computed(() => `driver_pickup_checked_v1_${activityId.value}_${carId.value}`)

const car = computed(() => {
  if (!detail.value) return null
  return detail.value.cars.find((c) => c._id === carId.value) || detail.value.my_car || null
})

const totalCarStops = computed(() => (car.value ? getCarPickupStops(car.value).length : 0))
const occupiedStops = computed(() => (car.value ? getOccupiedCarStops(car.value) : []))
const skippedEmptyCount = computed(() => Math.max(0, totalCarStops.value - occupiedStops.value.length))

const checkedCount = computed(
  () => occupiedStops.value.filter((item) => checkedStopIds.value.includes(item.stop.stop_id)).length,
)

const nextUncheckedIndex = computed(() =>
  occupiedStops.value.findIndex((item) => !checkedStopIds.value.includes(item.stop.stop_id)),
)

const allStopsChecked = computed(
  () => occupiedStops.value.length === 0 || nextUncheckedIndex.value === -1,
)

const centerLat = computed(() => {
  const first = occupiedStops.value.find((s) => isValidCoord(s.stop.lat, s.stop.lng))
  if (first) return first.stop.lat
  return detail.value?.activity.meeting_lat || 39.9923
})

const centerLng = computed(() => {
  const first = occupiedStops.value.find((s) => isValidCoord(s.stop.lat, s.stop.lng))
  if (first) return first.stop.lng
  return detail.value?.activity.meeting_lng || 116.1912
})

type RouteCalloutVariant = 'next' | 'wait' | 'done' | 'meeting'

interface RouteCalloutItem {
  id: number
  leftText: string
  rightText: string
  variant: RouteCalloutVariant
}

interface RouteMarkerEntry {
  marker: Record<string, any>
  callout: RouteCalloutItem
}

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']

function toCircledNum(idx: number): string {
  return CIRCLED_NUMS[idx] || String(idx + 1)
}

function truncateText(text: string | undefined | null, maxLen: number): string {
  const s = (text || '').trim()
  if (!s) return ''
  return s.length > maxLen ? s.slice(0, maxLen) + '…' : s
}

const markerEntries = computed<RouteMarkerEntry[]>(() => {
  const list: RouteMarkerEntry[] = []
  let nextId = 1

  occupiedStops.value.forEach((item, idx) => {
    if (!isValidCoord(item.stop.lat, item.stop.lng)) return
    const isNext = nextUncheckedIndex.value === idx
    const done = isStopChecked(item.stop.stop_id)
    const id = nextId++
    const shortStop = truncateText(item.stop.name, 5) || `站${idx + 1}`
    const circled = toCircledNum(idx)
    const variant: RouteCalloutVariant = isNext ? 'next' : done ? 'done' : 'wait'
    const leftText = isNext
      ? `下一站${circled} ${shortStop}`
      : done
        ? `✓ 站${circled} ${shortStop}`
        : `站${circled} ${shortStop}`
    const rightText = done ? '已会合' : `会合${item.totalPeople}人`

    list.push({
      marker: {
        id,
        latitude: item.stop.lat,
        longitude: item.stop.lng,
        iconPath: isNext
          ? '/static/map/pin_car_selected.png'
          : done
            ? '/static/map/pin_route_done.png'
            : '/static/map/pin_car.png',
        width: isNext ? 36 : done ? 30 : 32,
        height: isNext ? 45 : done ? 37 : 40,
        anchor: { x: 0.5, y: 1 },
        zIndex: isNext ? 22 : done ? 8 : 12,
        customCallout: {
          anchorY: -4,
          anchorX: 0,
          display: 'ALWAYS',
        },
      },
      callout: {
        id,
        leftText,
        rightText,
        variant,
      },
    })
  })

  const act = detail.value?.activity
  if (act && isValidCoord(act.meeting_lat, act.meeting_lng)) {
    const id = nextId++
    list.push({
      marker: {
        id,
        latitude: act.meeting_lat,
        longitude: act.meeting_lng,
        iconPath: '/static/map/pin_meeting.png',
        width: 34,
        height: 42,
        anchor: { x: 0.5, y: 1 },
        zIndex: 18,
        customCallout: {
          anchorY: -4,
          anchorX: 0,
          display: 'ALWAYS',
        },
      },
      callout: {
        id,
        leftText: '🏁 集合点',
        rightText: truncateText(act.meeting_point_name, 7) || '徒步集合点',
        variant: 'meeting',
      },
    })
  }
  return list
})

const markers = computed<any[]>(() => markerEntries.value.map((e) => e.marker))
const calloutItems = computed<RouteCalloutItem[]>(() => markerEntries.value.map((e) => e.callout))

const polylines = computed<any[]>(() => {
  const pts: Array<{ latitude: number; longitude: number }> = []
  occupiedStops.value.forEach((item) => {
    if (isValidCoord(item.stop.lat, item.stop.lng)) {
      pts.push({ latitude: item.stop.lat, longitude: item.stop.lng })
    }
  })
  const act = detail.value?.activity
  if (act && isValidCoord(act.meeting_lat, act.meeting_lng)) {
    pts.push({ latitude: act.meeting_lat, longitude: act.meeting_lng })
  }
  if (pts.length < 2) return []
  return [
    {
      points: pts,
      color: '#1E6B52DD',
      width: 5,
      dottedLine: false,
      arrowLine: true,
    },
  ]
})

const includePoints = computed(() =>
  markers.value.map((m) => ({ latitude: m.latitude, longitude: m.longitude })),
)

function fitAllPoints() {
  if (!mapCtx || includePoints.value.length < 2) return
  mapCtx.includePoints({
    points: includePoints.value,
    padding: [70, 52, 60, 52],
  })
}

function loadCheckedFromStorage() {
  try {
    const saved = uni.getStorageSync(storageKey.value)
    checkedStopIds.value = Array.isArray(saved) ? saved : []
  } catch {
    checkedStopIds.value = []
  }
}

function saveCheckedToStorage() {
  try {
    uni.setStorageSync(storageKey.value, checkedStopIds.value)
  } catch {
    // ignore
  }
}

function isStopChecked(stopId: string): boolean {
  return checkedStopIds.value.includes(stopId)
}

function toggleStopChecked(stopId: string) {
  if (isStopChecked(stopId)) {
    checkedStopIds.value = checkedStopIds.value.filter((id) => id !== stopId)
  } else {
    checkedStopIds.value = [...checkedStopIds.value, stopId]
  }
  saveCheckedToStorage()
}

function onResetChecked() {
  checkedStopIds.value = []
  saveCheckedToStorage()
}

function onNavStop(stop: CarPickupStop) {
  openNativeNavigation(stop)
}

function onNavDestination() {
  const act = detail.value?.activity
  if (!act) return
  openNativeNavigation({
    lat: act.meeting_lat,
    lng: act.meeting_lng,
    name: act.meeting_point_name,
    address: act.meeting_address,
  })
}

function onCopyItinerary() {
  if (!detail.value || !car.value) return
  const lines: string[] = [
    `🚗 同行途经清单｜${detail.value.activity.title}`,
  ]
  occupiedStops.value.forEach((item, idx) => {
    const time = item.stop.pickup_time ? ` (${item.stop.pickup_time})` : ''
    const pax = item.passengers.map(formatMemberName).join('、')
    lines.push(`${idx + 1}. ${item.stop.name}${time}：${pax}`)
  })
  lines.push(`🏁 终点：${detail.value.activity.meeting_point_name}`)
  uni.setClipboardData({
    data: lines.join('\n'),
    success: () => {
      uni.showToast({ title: '途经点清单已复制', icon: 'success' })
    },
  })
}

async function loadData(force = false) {
  if (!activityId.value) return
  try {
    detail.value = await api.getActivityDetail(activityId.value, { force })
    errorMsg.value = ''
    setTimeout(() => fitAllPoints(), 260)
  } catch (err: any) {
    errorMsg.value = err.message || '加载同行路线失败'
  }
}

onLoad((options) => {
  activityId.value = options?.activityId ? decodeURIComponent(options.activityId) : ''
  carId.value = options?.carId ? decodeURIComponent(options.carId) : ''
  loadCheckedFromStorage()
  if (activityId.value) {
    const cached = api.getCachedActivityDetail(activityId.value)
    if (cached) detail.value = cached
  }
})

onReady(() => {
  mapCtx = uni.createMapContext('driverRouteMap', instance?.proxy)
})

onShow(() => {
  if (detail.value && consumeSystemOverlayReturn()) return
  loadData(false)
})
</script>

<style lang="scss" scoped>
.route-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: $color-bg;
}

.route-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.map-wrap {
  position: relative;
  height: 40vh;
  width: 100%;
  flex-shrink: 0;
}

.native-map {
  width: 100%;
  height: 100%;
}

.map-callout {
  display: flex;
  flex-direction: row;
  align-items: center;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.92);
  background-color: #ffffff;
}

.cv-next {
  border: 2px solid #f2a94b;
  border-radius: 17px;
  background-color: #fffbf2;
}

.cv-wait {
  border-color: rgba(30, 107, 82, 0.3);
}

.cv-done {
  border-color: rgba(122, 134, 129, 0.32);
}

.cv-meeting {
  border-color: rgba(179, 71, 56, 0.35);
}

.cv-left {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  line-height: 15px;
  color: #ffffff;
  white-space: nowrap;
}

.cv-right {
  padding: 4px 8px 4px 7px;
  font-size: 11px;
  font-weight: 700;
  line-height: 15px;
  background-color: #ffffff;
  white-space: nowrap;
}

.cvl-next {
  background-color: #5a3921;
}

.cvr-next {
  background-color: #fffbf2;
  color: #5a3921;
}

.cvl-wait {
  background-color: #1e6b52;
}

.cvr-wait {
  color: #17523e;
}

.cvl-done {
  background-color: #7a8681;
}

.cvr-done {
  color: #7a8681;
}

.cvl-meeting {
  background-color: #b34738;
}

.cvr-meeting {
  color: #8c2f22;
}

.fab-fit {
  position: absolute;
  right: 24rpx;
  bottom: 24rpx;
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  background-color: rgba(255, 255, 255, 0.96);
  box-shadow: 0 8rpx 24rpx rgba(20, 26, 23, 0.14);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.fab-icon {
  font-size: 28rpx;
  color: $color-text;
  line-height: 1;
}

.fab-txt {
  font-size: 18rpx;
  font-weight: 700;
  color: $color-text-secondary;
  margin-top: 2rpx;
}

.itinerary-scroll {
  flex: 1;
  min-height: 0;
}

.itinerary-inner {
  padding: 20rpx 24rpx calc(56rpx + constant(safe-area-inset-bottom));
  padding: 20rpx 24rpx calc(56rpx + env(safe-area-inset-bottom));
}

.summary-card {
  padding: 20rpx 24rpx;
  border-radius: 22rpx;
  background-color: #ffffff;
  border: 1rpx solid $color-border;
  margin-bottom: 18rpx;
}

.summary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.summary-title {
  font-size: 27rpx;
  font-weight: 800;
  color: $color-text;
}

.reset-link {
  font-size: 22rpx;
  color: $color-accent;
  font-weight: 600;
  flex-shrink: 0;
}

.summary-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 6rpx;
}

.stop-step-card {
  background-color: #ffffff;
  border-radius: 24rpx;
  padding: 22rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid $color-border;
}

.stop-step-card.is-next {
  border-color: $color-accent;
  box-shadow: 0 10rpx 26rpx rgba(201, 122, 43, 0.12);
}

.stop-step-card.is-done {
  opacity: 0.72;
}

.step-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.step-left {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-width: 0;
  flex: 1;
}

.step-badge {
  width: 52rpx;
  height: 52rpx;
  border-radius: 16rpx;
  background-color: $color-primary;
  color: #fff9f0;
  font-size: 24rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.step-badge.done {
  background-color: $color-moss-light;
  color: $color-moss;
}

.step-badge.dest {
  background-color: #b34738;
  color: #ffffff;
}

.step-meta {
  min-width: 0;
  flex: 1;
}

.step-name-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-wrap: wrap;
}

.step-name {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-text;
}

.next-tag {
  font-size: 19rpx;
  font-weight: 700;
  padding: 2rpx 10rpx;
  border-radius: $radius-pill;
  background-color: $color-accent-light;
  color: $color-accent;
}

.step-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
}

.check-toggle {
  padding: 10rpx 20rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  border: 1.5rpx solid $color-border;
  font-size: 22rpx;
  font-weight: 700;
  color: $color-text-secondary;
  flex-shrink: 0;
}

.check-toggle.checked {
  background-color: $color-moss-light;
  border-color: $color-moss;
  color: $color-moss;
}

.pax-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 16rpx;
}

.pax-chip {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 6rpx 14rpx 6rpx 6rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
}

.pax-ava {
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
}

.pax-ph {
  background-color: $color-accent-light;
  color: $color-accent;
  font-size: 20rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pax-name {
  font-size: 23rpx;
  font-weight: 600;
  color: $color-text;
}

.nav-btn {
  width: 100%;
  height: 76rpx;
  line-height: 76rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  color: $color-text;
  font-size: 25rpx;
  font-weight: 700;
  margin-top: 18rpx;
}

.nav-btn.primary {
  background-color: $color-primary;
  color: #f9f7f2;
}

.copy-list-btn {
  width: 100%;
  height: 82rpx;
  line-height: 82rpx;
  border-radius: $radius-pill;
  background-color: #ffffff;
  border: 1.5rpx solid $color-border;
  color: $color-text-secondary;
  font-size: 26rpx;
  font-weight: 600;
  margin-top: 8rpx;
}

.empty-wrap {
  padding: 120rpx 40rpx;
  text-align: center;
  font-size: 26rpx;
  color: $color-text-muted;
}
</style>
