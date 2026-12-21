<template>
  <view class="car-card">
    <view class="car-header">
      <view class="driver-info">
        <view class="car-no-pill">
          <text class="car-no-txt">{{ String(index + 1).padStart(2, '0') }}</text>
        </view>
        <view class="driver-meta">
          <view class="name-line">
            <text class="driver-name">{{ car.driver_nickname }}的车</text>
            <text class="tag driver-tag">车主</text>
          </view>
          <text class="dep-text">
            {{ headerDepText }}
          </text>
        </view>
      </view>
      <view class="seat-status" :class="badgeClass">
        <text>{{ seatBadgeText }}</text>
      </view>
    </view>

    <view v-if="car.car_note" class="car-note">
      <text>{{ car.car_note }}</text>
    </view>

    <!-- 上车点顺序条（多站点时醒目展示） -->
    <view v-if="stops.length > 1" class="stops-strip">
      <text class="stops-strip-label">上车点</text>
      <view class="stops-strip-list">
        <view
          v-for="(stop, sIdx) in stops"
          :key="stop.stop_id"
          class="stop-pill"
        >
          <text class="stop-pill-num">{{ sIdx + 1 }}</text>
          <text class="stop-pill-name">{{ stop.name }}</text>
          <text v-if="stop.pickup_time" class="stop-pill-time">{{ stop.pickup_time }}</text>
          <text v-if="stopPaxCount(stop.stop_id) > 0" class="stop-pill-pax">
            {{ stopPaxCount(stop.stop_id) }}人
          </text>
        </view>
      </view>
    </view>

    <!-- 车载座位舱可视化（支持点击空位直接上车） -->
    <view class="cabin-box">
      <view class="cabin-label-row">
        <text class="cabin-label">座位舱布局</text>
        <text class="cabin-count">已占 {{ car.occupied_seats }}/{{ car.total_passenger_seats }} 座</text>
      </view>
      <view class="cabin-grid">
        <!-- 驾驶位 -->
        <view class="cabin-seat seat-driver">
          <image v-if="car.driver_avatar" class="seat-avatar" :src="car.driver_avatar" mode="aspectFill" />
          <view v-else class="seat-avatar seat-avatar-driver">
            <text>{{ car.driver_nickname.slice(0, 1) }}</text>
          </view>
          <text class="seat-name">主驾</text>
        </view>

        <!-- 已占乘客座位 -->
        <view
          v-for="idx in occupiedSlotIndices"
          :key="'occ-' + idx"
          class="cabin-seat seat-occupied"
        >
          <text class="seat-occ-icon">✓</text>
          <text class="seat-name dark">已占</text>
        </view>

        <!-- 空闲可点选座位 -->
        <view
          v-for="idx in freeSlotIndices"
          :key="'free-' + idx"
          class="cabin-seat seat-empty"
          :class="canTapEmptySeat ? 'seat-tappable' : ''"
          @click="onTapEmptySeat"
        >
          <text class="seat-plus">{{ car.is_locked ? '—' : '+' }}</text>
          <text class="seat-name muted">{{ car.is_locked ? '锁定' : canTapEmptySeat ? '选座' : '空位' }}</text>
        </view>
      </view>
    </view>

    <!-- 已上车乘客明细 -->
    <view class="passenger-list">
      <view v-if="car.passengers.length === 0" class="empty-p">
        <text>暂无同行乘客，欢迎顺路队友选座</text>
      </view>
      <view v-for="p in car.passengers" :key="p._id" class="passenger-row">
        <view class="p-left">
          <image v-if="p.user_avatar" class="p-avatar" :src="p.user_avatar" mode="aspectFill" />
          <view v-else class="p-avatar p-placeholder">
            <text>{{ p.user_nickname.slice(0, 1) }}</text>
          </view>
          <view class="p-meta">
            <view class="p-name-row">
              <text class="p-name">{{ formatMemberName(p) }}</text>
              <text v-if="isMyReg(p)" class="tag me-tag">我</text>
            </view>
            <text class="p-pickup">{{ passengerStopText(p) }}</text>
          </view>
        </view>
        <view class="p-ops">
          <template v-if="isMyReg(p)">
            <button class="mini-btn nav" @click="onNavPassengerStop(p)">导航</button>
            <button
              v-if="stops.length > 1 && canActAsPassenger"
              class="mini-btn switch"
              @click="emit('switch-stop', car._id)"
            >
              换站
            </button>
          </template>
          <button
            v-if="isDriver"
            class="mini-btn danger"
            @click="emit('remove-passenger', car._id, p._id, p.user_nickname)"
          >
            移出
          </button>
        </view>
      </view>
    </view>

    <!-- 底部操作区 -->
    <view v-if="showFooter" class="car-footer">
      <template v-if="isDriver">
        <button
          class="footer-btn route-btn"
          @click="emit('open-driver-route', car._id)"
        >
          {{
            occupiedStopCount > 0
              ? `接人路线与导航（途经 ${occupiedStopCount} 站）`
              : '导航去徒步集合点'
          }}
        </button>
        <button
          class="footer-btn mt-12"
          :class="car.is_locked ? 'unlock-btn' : 'lock-btn'"
          @click="emit('toggle-lock', car._id, !car.is_locked)"
        >
          {{ car.is_locked ? '解锁继续接人' : '锁定发车（不再接人）' }}
        </button>
      </template>
      <template v-else-if="canActAsPassenger">
        <button
          v-if="isOnThisCar"
          class="footer-btn leave-btn"
          @click="emit('leave-car', car._id)"
        >
          下车回到待拼车池
        </button>
        <button v-else-if="car.is_locked" class="footer-btn disabled-btn" disabled>
          车主已锁车
        </button>
        <button v-else-if="!enoughSeats" class="footer-btn disabled-btn" disabled>
          余座不足（需 {{ myPartySize }} 座）
        </button>
        <button v-else class="footer-btn pick-btn" @click="emit('select-car', car._id)">
          {{ hasCurrentCar ? '换到这辆车' : '选这辆车同行' }}
        </button>
      </template>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Car, Registration } from '@/types/hiking'
import {
  getCarPickupStops,
  getOccupiedCarStops,
  getPassengerCountByStop,
  openNativeNavigation,
  resolvePassengerAgreedStop,
} from '@/utils/carStops'
import { formatMemberName } from '@/utils/format'

const props = defineProps<{
  car: Car
  index: number
  isDriver: boolean
  myRegistration: Registration | null
  deadlinePassed: boolean
  activityOpen: boolean
}>()

const emit = defineEmits<{
  (e: 'select-car', carId: string): void
  (e: 'leave-car', carId: string): void
  (e: 'switch-stop', carId: string): void
  (e: 'open-driver-route', carId: string): void
  (e: 'remove-passenger', carId: string, passengerRegId: string, nickname: string): void
  (e: 'toggle-lock', carId: string, isLocked: boolean): void
}>()

const stops = computed(() => getCarPickupStops(props.car))
const paxCounts = computed(() => getPassengerCountByStop(props.car))
const occupiedStopCount = computed(() => getOccupiedCarStops(props.car).length)
const headerDepText = computed(() => {
  if (stops.value.length > 1) {
    return `${stops.value.length}个上车点 · 首站 ${stops.value[0].name}${stops.value[0].pickup_time ? ` ${stops.value[0].pickup_time}` : ''}`
  }
  const s = stops.value[0]
  return `${s.name}${s.pickup_time ? ` · ${s.pickup_time}出发` : ''}`
})

function stopPaxCount(stopId: string): number {
  return paxCounts.value[stopId] || 0
}

function passengerStopText(p: Registration): string {
  const stop = resolvePassengerAgreedStop(p, props.car)
  if (!stop) return '上车点待定'
  const idx = stops.value.findIndex((s) => s.stop_id === stop.stop_id)
  const prefix = stops.value.length > 1 && idx >= 0 ? `站${idx + 1} · ` : '上车 · '
  return `${prefix}${stop.name}${stop.pickup_time ? ` ${stop.pickup_time}` : ''}`
}

function onNavPassengerStop(p: Registration) {
  const stop = resolvePassengerAgreedStop(p, props.car)
  if (!stop) return
  openNativeNavigation(stop)
}

const myPartySize = computed(() => props.myRegistration?.party_size || 1)
const isOnThisCar = computed(() => props.myRegistration?.car_id === props.car._id)
const hasCurrentCar = computed(() => Boolean(props.myRegistration?.car_id))
const enoughSeats = computed(() => props.car.remaining_seats >= myPartySize.value)

const occupiedSlotIndices = computed(() =>
  Array.from({ length: Math.min(props.car.occupied_seats, props.car.total_passenger_seats) }, (_, i) => i + 1),
)
const freeSlotIndices = computed(() =>
  Array.from({ length: Math.max(0, props.car.remaining_seats) }, (_, i) => i + 1),
)

const canActAsPassenger = computed(() => {
  const mr = props.myRegistration
  if (!mr || !props.activityOpen || props.deadlinePassed) return false
  return mr.status === 'CONFIRMED' && mr.travel_mode === 'RIDE'
})

const canTapEmptySeat = computed(
  () =>
    canActAsPassenger.value &&
    !props.isDriver &&
    !isOnThisCar.value &&
    !props.car.is_locked &&
    enoughSeats.value,
)

const showFooter = computed(() => props.isDriver || canActAsPassenger.value)

const seatBadgeText = computed(() => {
  if (props.car.is_locked) return '已锁车'
  if (props.car.remaining_seats <= 0) return '已满座'
  return `余 ${props.car.remaining_seats} 座`
})

const badgeClass = computed(() => {
  if (props.car.is_locked) return 'badge-locked'
  if (props.car.remaining_seats <= 0) return 'badge-full'
  return 'badge-open'
})

function isMyReg(p: Registration): boolean {
  return Boolean(props.myRegistration && p._id === props.myRegistration._id)
}

function onTapEmptySeat() {
  if (!canTapEmptySeat.value) return
  emit('select-car', props.car._id)
}
</script>

<style lang="scss" scoped>
.car-card {
  background-color: #ffffff;
  border-radius: $radius-md;
  padding: 26rpx;
  margin-bottom: 22rpx;
  border: 1rpx solid $color-border;
  box-shadow: 0 10rpx 28rpx rgba(20, 26, 23, 0.04);
}

.car-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14rpx;
}

.driver-info {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex: 1;
  min-width: 0;
}

.car-no-pill {
  width: 52rpx;
  height: 52rpx;
  border-radius: 16rpx;
  background-color: $color-primary;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.car-no-txt {
  font-size: 23rpx;
  font-weight: 800;
  color: #f4d19f;
}

.driver-meta {
  min-width: 0;
  flex: 1;
}

.name-line {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-wrap: wrap;
}

.driver-name {
  font-size: 29rpx;
  font-weight: 700;
  color: $color-text;
}

.driver-tag {
  background-color: $color-surface-soft;
  color: $color-text-secondary;
  font-size: 19rpx;
  padding: 2rpx 12rpx;
}

.dep-text {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
}

.seat-status {
  padding: 6rpx 18rpx;
  border-radius: $radius-pill;
  font-size: 21rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.badge-open {
  background-color: $color-moss-light;
  color: $color-moss;
}

.badge-full {
  background-color: $color-surface-soft;
  color: $color-text-muted;
}

.badge-locked {
  background-color: $color-warning-light;
  color: $color-warning;
}

.car-note {
  margin-top: 16rpx;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 12rpx 18rpx;
  font-size: 23rpx;
  color: $color-text-secondary;
}

.cabin-box {
  margin-top: 18rpx;
  padding: 18rpx;
  border-radius: $radius-sm;
  background-color: #faf9f6;
  border: 1rpx solid $color-border;
}

.cabin-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14rpx;
}

.cabin-label {
  font-size: 21rpx;
  font-weight: 700;
  letter-spacing: 1rpx;
  color: $color-text-muted;
}

.cabin-count {
  font-size: 21rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.cabin-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.cabin-seat {
  width: 96rpx;
  height: 100rpx;
  border-radius: 16rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
}

.seat-driver {
  background-color: $color-primary;
  color: #f9f7f2;
}

.seat-avatar {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
}

.seat-avatar-driver {
  background-color: rgba(255, 255, 255, 0.2);
  color: #f4d19f;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 700;
}

.seat-occupied {
  background-color: $color-moss-light;
  border: 1.5rpx solid #c4dfd4;
}

.seat-occ-icon {
  font-size: 26rpx;
  font-weight: 800;
  color: $color-moss;
}

.seat-empty {
  background-color: #ffffff;
  border: 1.5rpx dashed #cdc5b6;
}

.seat-tappable {
  border-color: $color-accent;
  background-color: $color-accent-light;
}

.seat-plus {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-accent;
  line-height: 1;
}

.seat-name {
  font-size: 19rpx;
  font-weight: 600;
  color: #f4d19f;
}

.seat-name.dark {
  color: $color-moss;
}

.seat-name.muted {
  color: $color-text-muted;
}

.passenger-list {
  margin-top: 14rpx;
}

.empty-p {
  font-size: 23rpx;
  color: $color-text-muted;
  padding: 12rpx 0 4rpx;
  text-align: center;
}

.passenger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 0;
  gap: 12rpx;
  border-top: 1rpx solid #f1ede5;
}

.passenger-row:first-child {
  border-top: none;
}

.p-left {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-width: 0;
  flex: 1;
}

.p-avatar {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.p-placeholder {
  background-color: $color-accent-light;
  color: $color-accent;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  font-weight: 700;
}

.p-meta {
  min-width: 0;
  flex: 1;
}

.p-name-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.p-name {
  font-size: 26rpx;
  font-weight: 600;
  color: $color-text;
}

.me-tag {
  background-color: $color-accent-light;
  color: $color-accent;
  font-size: 19rpx;
  padding: 2rpx 10rpx;
}

.p-pickup {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 2rpx;
}

.mini-btn {
  height: 52rpx;
  line-height: 52rpx;
  padding: 0 22rpx;
  border-radius: $radius-pill;
  font-size: 22rpx;
  font-weight: 600;
  margin: 0;
  flex-shrink: 0;
}

.mini-btn.danger {
  background-color: $color-danger-light;
  color: $color-danger;
}

.mini-btn.nav {
  background-color: $color-moss-light;
  color: $color-moss;
}

.mini-btn.switch {
  background-color: $color-accent-light;
  color: $color-accent;
}

.p-ops {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.stops-strip {
  margin-top: 14rpx;
  padding: 12rpx 16rpx;
  border-radius: $radius-sm;
  background-color: #faf9f6;
  border: 1rpx solid $color-border;
}

.stops-strip-label {
  display: block;
  font-size: 20rpx;
  font-weight: 700;
  color: $color-text-muted;
  margin-bottom: 8rpx;
}

.stops-strip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.stop-pill {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx 12rpx;
  border-radius: $radius-pill;
  background-color: #ffffff;
  border: 1rpx solid $color-border;
  font-size: 21rpx;
  color: $color-text-secondary;
}

.stop-pill-num {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  background-color: $color-primary;
  color: #f4d19f;
  font-size: 18rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stop-pill-name {
  font-weight: 600;
  color: $color-text;
}

.stop-pill-time {
  color: $color-accent;
  font-weight: 600;
}

.stop-pill-pax {
  color: $color-moss;
  font-weight: 700;
}

.route-btn {
  background-color: $color-primary;
  color: #f9f7f2;
}

.mt-12 {
  margin-top: 12rpx !important;
}

.car-footer {
  margin-top: 16rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid $color-border;
}

.footer-btn {
  width: 100%;
  height: 78rpx;
  line-height: 78rpx;
  border-radius: $radius-pill;
  font-size: 26rpx;
  font-weight: 600;
  margin: 0;
}

.pick-btn {
  background-color: $color-primary;
  color: #f9f7f2;
}

.leave-btn {
  background-color: $color-warning-light;
  color: $color-warning;
}

.lock-btn {
  background-color: $color-surface-soft;
  color: $color-text-secondary;
}

.unlock-btn {
  background-color: $color-moss-light;
  color: $color-moss;
}

.disabled-btn {
  background-color: $color-surface-soft;
  color: $color-text-muted;
}
</style>
