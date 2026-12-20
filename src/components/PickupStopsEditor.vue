<template>
  <view class="stops-editor">
    <view class="editor-head">
      <text class="sub-label required no-mb">上车点设置（按接人顺序，1~5 站）</text>
      <text class="stop-count">{{ modelValue.length }}/5</text>
    </view>

    <view
      v-for="(stop, idx) in modelValue"
      :key="stop.stop_id"
      class="stop-card"
    >
      <view class="stop-card-top">
        <view class="stop-title-group">
          <view class="stop-num-pill">
            <text>{{ String(idx + 1).padStart(2, '0') }}</text>
          </view>
          <text class="stop-card-title">第 {{ idx + 1 }} 站</text>
          <text v-if="hasStopCoord(stop)" class="coord-badge ok">✓ 已标点</text>
          <text v-else class="coord-badge warn">待选点</text>
          <text v-if="getStopPaxCount(stop.stop_id) > 0" class="pax-badge">
            已有{{ getStopPaxCount(stop.stop_id) }}人
          </text>
        </view>
        <view class="stop-ops">
          <text
            v-if="idx > 0"
            class="op-btn"
            @click="moveStop(idx, -1)"
          >
            ↑
          </text>
          <text
            v-if="idx < modelValue.length - 1"
            class="op-btn"
            @click="moveStop(idx, 1)"
          >
            ↓
          </text>
          <text
            v-if="modelValue.length > 1"
            class="op-btn danger"
            @click="removeStop(idx)"
          >
            删
          </text>
        </view>
      </view>

      <view class="loc-picker-btn" @click="chooseStopLocation(idx)">
        <text class="loc-picker-icon">📍</text>
        <text class="loc-picker-text">
          {{ hasStopCoord(stop) ? '重新在地图上调整此站位置' : '在地图上选择此站位置（必选）' }}
        </text>
        <text class="loc-picker-arrow">›</text>
      </view>

      <view class="stop-inputs">
        <input
          class="stop-input name-input"
          :value="stop.name"
          maxlength="50"
          placeholder="站点名称（选点自动填入，如：西直门A口）"
          @input="onFieldInput(idx, 'name', $event)"
        />
        <input
          class="stop-input time-input"
          :value="stop.pickup_time || ''"
          maxlength="20"
          placeholder="时间如06:45"
          @input="onFieldInput(idx, 'pickup_time', $event)"
        />
      </view>
    </view>

    <view v-if="modelValue.length < 5" class="add-stop-btn" @click="addStop">
      <text class="add-plus">+</text>
      <text class="add-txt">添加顺路上车点（当前 {{ modelValue.length }}/5）</text>
    </view>
    <text class="privacy-hint">建议选附近地铁站或商圈，保护住址隐私；无人选择的站点导航时自动跳过。</text>
  </view>
</template>

<script setup lang="ts">
import { CarPickupStop } from '@/types/hiking'
import { createPickupStopDraft } from '@/utils/carStops'
import { isValidCoord } from '@/utils/geo'

const props = defineProps<{
  modelValue: CarPickupStop[]
  referenceLat?: number
  referenceLng?: number
  passengerCountByStop?: Record<string, number>
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', stops: CarPickupStop[]): void
}>()

function hasStopCoord(stop: CarPickupStop): boolean {
  return isValidCoord(stop.lat, stop.lng)
}

function getStopPaxCount(stopId: string): number {
  return props.passengerCountByStop?.[stopId] || 0
}

function cloneStops(): CarPickupStop[] {
  return props.modelValue.map((s) => ({ ...s }))
}

function onFieldInput(idx: number, field: 'name' | 'pickup_time', e: any) {
  const next = cloneStops()
  next[idx][field] = String(e?.detail?.value ?? '')
  emit('update:modelValue', next)
}

function chooseStopLocation(idx: number) {
  const cur = props.modelValue[idx]
  uni.chooseLocation({
    latitude: hasStopCoord(cur) ? cur.lat : props.referenceLat || undefined,
    longitude: hasStopCoord(cur) ? cur.lng : props.referenceLng || undefined,
    success: (res) => {
      const next = cloneStops()
      next[idx] = {
        ...next[idx],
        name: (res.name || res.address || next[idx].name || '').slice(0, 50),
        address: (res.address || res.name || '').slice(0, 120),
        lat: res.latitude || 0,
        lng: res.longitude || 0,
      }
      emit('update:modelValue', next)
    },
    fail: (err) => {
      if (!String(err?.errMsg || '').includes('cancel')) {
        uni.showToast({ title: '未能打开地图选点，请检查定位权限', icon: 'none' })
      }
    },
  })
}

function addStop() {
  if (props.modelValue.length >= 5) return
  emit('update:modelValue', [...cloneStops(), createPickupStopDraft()])
}

function moveStop(idx: number, delta: number) {
  const target = idx + delta
  if (target < 0 || target >= props.modelValue.length) return
  const next = cloneStops()
  const [item] = next.splice(idx, 1)
  next.splice(target, 0, item)
  emit('update:modelValue', next)
}

function removeStop(idx: number) {
  if (props.modelValue.length <= 1) return
  const stop = props.modelValue[idx]
  const paxCount = getStopPaxCount(stop.stop_id)
  const doDelete = () => {
    const next = cloneStops()
    next.splice(idx, 1)
    emit('update:modelValue', next)
  }
  if (paxCount > 0) {
    uni.showModal({
      title: '确认删除该上车点？',
      content: `该站已有 ${paxCount} 位乘客，保存后将自动调整至第 1 站并发送站内提醒。`,
      confirmColor: '#B84238',
      success: (res) => {
        if (res.confirm) doDelete()
      },
    })
    return
  }
  doDelete()
}
</script>

<style lang="scss" scoped>
.stops-editor {
  width: 100%;
  box-sizing: border-box;
}

.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.sub-label {
  font-size: 24rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.sub-label.required::after {
  content: ' *';
  color: $color-danger;
}

.stop-count {
  font-size: 22rpx;
  font-weight: 700;
  color: $color-text-muted;
}

.stop-card {
  background-color: #ffffff;
  border: 1.5rpx solid $color-border;
  border-radius: 18rpx;
  padding: 16rpx 18rpx;
  margin-bottom: 14rpx;
  box-sizing: border-box;
}

.stop-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8rpx;
  margin-bottom: 12rpx;
}

.stop-title-group {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-wrap: wrap;
  min-width: 0;
  flex: 1;
}

.stop-num-pill {
  min-width: 40rpx;
  height: 36rpx;
  padding: 0 8rpx;
  border-radius: 10rpx;
  background-color: $color-primary;
  color: #f4d19f;
  font-size: 20rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stop-card-title {
  font-size: 25rpx;
  font-weight: 700;
  color: $color-text;
}

.coord-badge {
  font-size: 20rpx;
  font-weight: 600;
  padding: 2rpx 10rpx;
  border-radius: $radius-pill;
}

.coord-badge.ok {
  background-color: $color-moss-light;
  color: $color-moss;
}

.coord-badge.warn {
  background-color: $color-warning-light;
  color: $color-warning;
}

.pax-badge {
  font-size: 20rpx;
  font-weight: 600;
  padding: 2rpx 10rpx;
  border-radius: $radius-pill;
  background-color: $color-accent-light;
  color: $color-accent;
}

.stop-ops {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.op-btn {
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  background-color: $color-bg;
  color: $color-text-secondary;
  font-size: 22rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.op-btn.danger {
  background-color: $color-danger-light;
  color: $color-danger;
}

.loc-picker-btn {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 0 18rpx;
  height: 68rpx;
  border-radius: 14rpx;
  background-color: $color-bg;
  border: 1.5rpx dashed #cdc5b6;
  margin-bottom: 12rpx;
  box-sizing: border-box;
}

.loc-picker-icon {
  font-size: 26rpx;
}

.loc-picker-text {
  flex: 1;
  min-width: 0;
  font-size: 23rpx;
  font-weight: 600;
  color: $color-text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.loc-picker-arrow {
  font-size: 28rpx;
  color: $color-text-muted;
}

.stop-inputs {
  display: flex;
  gap: 10rpx;
  width: 100%;
  box-sizing: border-box;
}

.stop-input {
  height: 70rpx;
  background-color: $color-bg;
  border-radius: 12rpx;
  padding: 0 16rpx;
  font-size: 24rpx;
  color: $color-text;
  box-sizing: border-box;
}

.name-input {
  flex: 1;
  min-width: 0;
}

.time-input {
  width: 176rpx;
  flex-shrink: 0;
}

.add-stop-btn {
  height: 72rpx;
  border-radius: 16rpx;
  border: 1.5rpx dashed $color-accent;
  background-color: $color-accent-light;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  margin-bottom: 10rpx;
}

.add-plus {
  font-size: 30rpx;
  font-weight: 700;
  color: $color-accent;
  line-height: 1;
}

.add-txt {
  font-size: 24rpx;
  font-weight: 700;
  color: $color-accent;
}

.privacy-hint {
  display: block;
  font-size: 21rpx;
  color: $color-text-muted;
  line-height: 1.45;
}
</style>
