<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="sheet">
      <view class="handle-bar" />
      <view class="sheet-head">
        <text class="sheet-title">{{ title }}</text>
        <view class="close-btn" @click="emit('close')">
          <text class="close-txt">×</text>
        </view>
      </view>
      <text v-if="subtitle" class="sheet-sub">{{ subtitle }}</text>

      <scroll-view scroll-y class="stops-scroll">
        <view
          v-for="(stop, idx) in stops"
          :key="stop.stop_id"
          class="stop-option"
          :class="activeStopId === stop.stop_id ? 'is-selected' : ''"
          @click="activeStopId = stop.stop_id"
        >
          <view class="opt-left">
            <view class="opt-num">
              <text>{{ String(idx + 1).padStart(2, '0') }}</text>
            </view>
            <view class="opt-meta">
              <view class="opt-name-row">
                <text class="opt-name">{{ stop.name }}</text>
                <text v-if="stop.pickup_time" class="opt-time">{{ stop.pickup_time }}</text>
              </view>
              <view class="opt-tags">
                <text v-if="getDistanceLabel(stop)" class="opt-chip">
                  距期望点 {{ getDistanceLabel(stop) }}
                </text>
                <text class="opt-chip muted">
                  已选 {{ getPaxCount(stop.stop_id) }} 人
                </text>
              </view>
            </view>
          </view>
          <view class="opt-radio" :class="activeStopId === stop.stop_id ? 'checked' : ''">
            <text v-if="activeStopId === stop.stop_id" class="radio-tick">✓</text>
          </view>
        </view>
      </scroll-view>

      <button
        class="btn-primary confirm-btn"
        :disabled="!activeStopId"
        @click="onConfirm"
      >
        {{ confirmText || '确认选择该上车点' }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { CarPickupStop } from '@/types/hiking'
import { calcDistanceKm, formatDistance, isValidCoord } from '@/utils/geo'

const props = defineProps<{
  visible: boolean
  title: string
  subtitle?: string
  stops: CarPickupStop[]
  selectedStopId?: string | null
  refLat?: number
  refLng?: number
  passengerCountByStop?: Record<string, number>
  confirmText?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm', stopId: string): void
}>()

const activeStopId = ref('')

watch(
  () => props.visible,
  (open) => {
    if (!open) return
    if (props.selectedStopId && props.stops.some((s) => s.stop_id === props.selectedStopId)) {
      activeStopId.value = props.selectedStopId
    } else {
      activeStopId.value = props.stops[0]?.stop_id || ''
    }
  },
  { immediate: true },
)

function getDistanceLabel(stop: CarPickupStop): string {
  if (!isValidCoord(props.refLat, props.refLng) || !isValidCoord(stop.lat, stop.lng)) return ''
  return formatDistance(calcDistanceKm(props.refLat!, props.refLng!, stop.lat, stop.lng))
}

function getPaxCount(stopId: string): number {
  return props.passengerCountByStop?.[stopId] || 0
}

function onConfirm() {
  if (!activeStopId.value) return
  emit('confirm', activeStopId.value)
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 910;
  display: flex;
  align-items: flex-end;
}

.mask-backdrop {
  position: absolute;
  inset: 0;
  background-color: rgba(12, 28, 22, 0.52);
}

.sheet {
  position: relative;
  z-index: 1;
  width: 100%;
  background-color: #ffffff;
  border-radius: 36rpx 36rpx 0 0;
  padding: 18rpx 32rpx calc(48rpx + constant(safe-area-inset-bottom));
  padding: 18rpx 32rpx calc(48rpx + env(safe-area-inset-bottom));
  box-shadow: 0 -12rpx 40rpx rgba(12, 34, 26, 0.14);
}

.handle-bar {
  width: 72rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background-color: #dce4e0;
  margin: 0 auto 20rpx;
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.sheet-title {
  font-size: 34rpx;
  font-weight: 700;
  color: $color-text;
}

.close-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  background-color: $color-bg;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-txt {
  font-size: 34rpx;
  color: $color-text-secondary;
  line-height: 1;
}

.sheet-sub {
  display: block;
  font-size: 24rpx;
  color: $color-text-secondary;
  line-height: 1.5;
  margin-bottom: 20rpx;
}

.stops-scroll {
  max-height: 50vh;
  margin-bottom: 24rpx;
}

.stop-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background-color: $color-bg;
  border: 2rpx solid transparent;
  margin-bottom: 14rpx;
}

.stop-option.is-selected {
  background-color: #ffffff;
  border-color: $color-primary;
  box-shadow: 0 6rpx 18rpx rgba(20, 26, 23, 0.06);
}

.opt-left {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex: 1;
  min-width: 0;
}

.opt-num {
  width: 48rpx;
  height: 48rpx;
  border-radius: 14rpx;
  background-color: $color-primary;
  color: #fff9f0;
  font-size: 22rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.opt-meta {
  flex: 1;
  min-width: 0;
}

.opt-name-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-wrap: wrap;
}

.opt-name {
  font-size: 28rpx;
  font-weight: 700;
  color: $color-text;
}

.opt-time {
  font-size: 22rpx;
  font-weight: 600;
  color: $color-accent;
  background-color: $color-accent-light;
  padding: 2rpx 12rpx;
  border-radius: $radius-pill;
}

.opt-tags {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-top: 6rpx;
  flex-wrap: wrap;
}

.opt-chip {
  font-size: 21rpx;
  color: $color-moss;
  font-weight: 600;
}

.opt-chip.muted {
  color: $color-text-muted;
  font-weight: 500;
}

.opt-radio {
  width: 42rpx;
  height: 42rpx;
  border-radius: 50%;
  border: 2rpx solid #c8d2ce;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.opt-radio.checked {
  background-color: $color-primary;
  border-color: $color-primary;
}

.radio-tick {
  font-size: 24rpx;
  color: #fff9f0;
  font-weight: 800;
}

.confirm-btn {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  font-size: 29rpx;
}
</style>
