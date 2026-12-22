<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="sheet">
      <view class="handle-bar" />
      <view class="sheet-head">
        <text class="sheet-title">{{ isEdit ? '修改报名与出行方式' : '填写报名信息' }}</text>
        <view class="close-btn" @click="emit('close')">
          <text class="close-txt">×</text>
        </view>
      </view>

      <scroll-view scroll-y class="sheet-body">
        <view class="sheet-body-inner">
        <!-- 审核 / 候补实时提示 -->
        <view v-if="!isEdit && activity.need_approval" class="notice-bar warn">
          <text>本行程开启了发起人审核，提交后需等待审核通过才会正式占名额或放出车位。</text>
        </view>
        <view v-else-if="!isEdit && willWaitlist" class="notice-bar warn">
          <text>
            当前剩余名额不足（需 {{ partySize }} 人），提交后将进入「候补队列」，有人取消时自动递补。
          </text>
        </view>

        <!-- 报名人数（含同伴） -->
        <view class="section">
          <view class="label-row">
            <text class="label">报名总人数（本人 + 同伴）</text>
            <view class="stepper">
              <button class="step-btn" :disabled="partySize <= 1" @click="changeParty(-1)">-</button>
              <text class="step-val">{{ partySize }} 人</text>
              <button class="step-btn" :disabled="partySize >= 10" @click="changeParty(1)">+</button>
            </view>
          </view>
          <input
            v-if="partySize > 1"
            v-model="companionsNote"
            class="input mt-12"
            maxlength="40"
            placeholder="同伴简短备注（选填，如：家属、朋友小周）"
          />
          <text v-if="partySize > 1" class="hint">
            同伴将与你作为一个整体占用名额和同一辆车的连续座位。
          </text>
        </view>

        <!-- 出行方式 4 选 1 -->
        <view class="section">
          <text class="label">出行方式</text>
          <view class="mode-grid">
            <view
              v-for="m in modes"
              :key="m"
              class="mode-card"
              :class="travelMode === m ? 'mode-active' : ''"
              @click="travelMode = m"
            >
              <view class="mode-top">
                <text class="mode-icon">{{ modeIcons[m] }}</text>
                <view v-if="travelMode === m" class="mode-check">
                  <text class="mode-check-txt">✓</text>
                </view>
              </view>
              <text class="mode-title">{{ TRAVEL_MODE_LABELS[m] }}</text>
              <text class="mode-desc">{{ TRAVEL_MODE_DESC[m] }}</text>
            </view>
          </view>
        </view>

        <!-- 自驾可搭车字段 -->
        <view v-if="travelMode === 'DRIVE_SHARE'" class="section dynamic-box">
          <text class="box-title">🚗 车辆搭车信息</text>
          <view class="label-row mb-16">
            <text class="sub-label no-mb">可载乘客座位数（不含你及同行同伴）</text>
            <view class="stepper">
              <button class="step-btn" :disabled="totalSeats <= 1" @click="totalSeats -= 1">-</button>
              <text class="step-val">{{ totalSeats }} 座</text>
              <button class="step-btn" :disabled="totalSeats >= 8" @click="totalSeats += 1">+</button>
            </view>
          </view>
          <PickupStopsEditor
            v-model="pickupStops"
            :reference-lat="activity.meeting_lat || undefined"
            :reference-lng="activity.meeting_lng || undefined"
            :passenger-count-by-stop="existingStopPaxCounts"
          />
          <text class="sub-label mt-16">车辆备注（选填）</text>
          <input
            v-model="carNote"
            class="input"
            maxlength="100"
            placeholder="如：SUV后备箱大，油费过路费车内线下AA，不抽烟"
          />
        </view>

        <!-- 搭车字段 -->
        <view v-if="travelMode === 'RIDE'" class="section dynamic-box">
          <text class="box-title">🙋 搭车信息</text>
          <template v-if="!selectedCarId || !canPickCarNow">
            <view class="loc-label-row">
              <text class="sub-label required no-mb">所在区域 / 期望上车点</text>
              <text v-if="hasPickupCoord" class="coord-badge ok">✓ 已标点</text>
              <text v-else class="coord-badge warn">待选点</text>
            </view>
            <view class="loc-picker-btn mb-12" @click="onChoosePickupLocation">
              <text class="loc-picker-icon">📍</text>
              <text class="loc-picker-text">
                {{ hasPickupCoord ? '重新在地图上调整上车位置' : '在地图上选择期望上车点（必选）' }}
              </text>
              <text class="loc-picker-arrow">›</text>
            </view>
            <input
              v-model="pickupPoint"
              class="input mb-8"
              maxlength="50"
              placeholder="选点后自动填入，可补充如：A 口"
            />
            <text class="privacy-hint mb-16">建议选附近地铁站或商圈，保护住址隐私</text>
          </template>
          <text v-else class="privacy-hint mb-14">已选定具体车辆，上车点将直接绑定该车站点（如需进待搭车池再自选位置）。</text>

          <template v-if="canPickCarNow">
            <view class="pick-header-row">
              <text class="sub-label no-mb pick-header-label">直接选一辆有空位的车（或先不选进池）</text>
              <text v-if="cars.length > 0" class="map-pick-pill" @click="openMapCarPicker">
                🗺 地图选车 ›
              </text>
            </view>
            <view class="car-pick-list">
              <view
                class="car-pick-item"
                :class="selectedCarId === null ? 'car-picked' : ''"
                @click="onPickPoolOption"
              >
                <text class="cp-title">暂不选车，先进入「待搭车池」</text>
                <text class="cp-sub">顺路车主看到后会直接捞你上车</text>
              </view>
              <view
                v-for="(car, idx) in cars"
                :key="car._id"
                class="car-pick-item"
                :class="[
                  selectedCarId === car._id ? 'car-picked' : '',
                  isCarSelectable(car) ? '' : 'car-disabled',
                ]"
                @click="onPickCarOption(car)"
              >
                <view class="cp-top">
                  <text class="cp-title">
                    {{ idx + 1 }}号车 · {{ car.driver_nickname }}
                  </text>
                  <text class="cp-badge">
                    {{
                      car.is_locked
                        ? '已锁车'
                        : isCarSelectable(car)
                          ? `余${getEffectiveRemaining(car)}座`
                          : '余座不足'
                    }}
                  </text>
                </view>
                <text class="cp-sub">
                  {{ formatCarStopsSummary(car) }}
                </text>

                <!-- 选中该车且有多个上车点时，展开站点选择 -->
                <view
                  v-if="selectedCarId === car._id && getCarStops(car).length > 1"
                  class="inline-stops"
                  @click.stop
                >
                  <text class="inline-stops-title">请选择这辆车的上车点（必选）：</text>
                  <view
                    v-for="(stop, sIdx) in getCarStops(car)"
                    :key="stop.stop_id"
                    class="inline-stop-item"
                    :class="selectedStopId === stop.stop_id ? 'active' : ''"
                    @click="selectedStopId = stop.stop_id"
                  >
                    <text class="inline-stop-name">
                      {{ sIdx + 1 }}. {{ stop.name }}{{ stop.pickup_time ? ` · ${stop.pickup_time}` : '' }}
                    </text>
                    <text v-if="selectedStopId === stop.stop_id" class="inline-stop-tick">✓</text>
                  </view>
                </view>
              </view>
            </view>
          </template>
          <text v-else class="hint">
            {{
              activity.need_approval && !isEdit
                ? '本行程需审核，审核通过后可在详情页选座或由车主捞人。'
                : '提交后将进入待搭车池，车主有空位时可直接捞你上车。'
            }}
          </text>
        </view>

        <!-- 通用备注 -->
        <view class="section">
          <text class="label">报名备注（选填）</text>
          <textarea
            v-model="remark"
            class="textarea"
            maxlength="160"
            placeholder="如：体能/配速、装备情况、是否带狗等"
          />
        </view>

        <!-- 免责声明 -->
        <view class="disclaimer-row" @click="disclaimerAccepted = !disclaimerAccepted">
          <view class="checkbox" :class="disclaimerAccepted ? 'checked' : ''">
            <text v-if="disclaimerAccepted" class="check-mark">✓</text>
          </view>
          <view class="disclaimer-text">
            <text>我已阅读并同意</text>
            <text class="disclaimer-link" @click.stop="emit('open-disclaimer')">
              《户外 AA 活动免责声明》
            </text>
          </view>
        </view>
        </view>
      </scroll-view>

      <view class="sheet-foot">
        <button
          v-if="isEdit"
          class="cancel-link"
          :disabled="submitting"
          @click="onCancelReg"
        >
          取消报名
        </button>
        <button
          class="btn-primary submit-btn"
          :loading="submitting"
          :disabled="submitting"
          @click="onSubmit"
        >
          {{ submitButtonText }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import PickupStopsEditor from '@/components/PickupStopsEditor.vue'
import {
  Activity,
  Car,
  CarPickupStop,
  Registration,
  RegistrationPayload,
  TravelMode,
  TRAVEL_MODE_DESC,
  TRAVEL_MODE_LABELS,
} from '@/types/hiking'
import {
  createPickupStopDraft,
  findNearestStopId,
  getCarPickupStops,
  getPassengerCountByStop,
} from '@/utils/carStops'
import { isValidCoord } from '@/utils/geo'

const props = defineProps<{
  visible: boolean
  activity: Activity
  cars: Car[]
  existingReg: Registration | null
  existingCar: Car | null
  submitting: boolean
  initialCarId?: string | null
  initialStopId?: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'open-disclaimer'): void
  (e: 'submit', payload: RegistrationPayload): void
  (e: 'cancel-reg'): void
}>()

const modes: TravelMode[] = ['DRIVE_SHARE', 'DRIVE_SOLO', 'RIDE', 'SELF']
const modeIcons: Record<TravelMode, string> = {
  DRIVE_SHARE: '🚗',
  DRIVE_SOLO: '🚙',
  RIDE: '🙋',
  SELF: '🚇',
}

const partySize = ref(1)
const companionsNote = ref('')
const travelMode = ref<TravelMode>('RIDE')
const pickupPoint = ref('')
const pickupLat = ref(0)
const pickupLng = ref(0)
const remark = ref('')
const selectedCarId = ref<string | null>(null)
const selectedStopId = ref<string | null>(null)
const totalSeats = ref(3)
const pickupStops = ref<CarPickupStop[]>([createPickupStopDraft()])
const carNote = ref('')
const disclaimerAccepted = ref(false)

const isEdit = computed(() => Boolean(props.existingReg))
const hasPickupCoord = computed(() => isValidCoord(pickupLat.value, pickupLng.value))
const existingStopPaxCounts = computed(() => getPassengerCountByStop(props.existingCar))

function getCarStops(car: Car): CarPickupStop[] {
  return getCarPickupStops(car)
}

function formatCarStopsSummary(car: Car): string {
  const stops = getCarPickupStops(car)
  if (stops.length <= 1) {
    return `${stops[0].name}${stops[0].pickup_time ? ` · ${stops[0].pickup_time}` : ''}`
  }
  return `${stops.length}站 · ${stops.map((s) => s.name).join(' → ')}`
}

function onMapPickedCar(data: { carId?: string; stopId?: string }) {
  if (!data?.carId) return
  const target = props.cars.find((c) => c._id === data.carId)
  if (target && isCarSelectable(target)) {
    selectedCarId.value = target._id
    const stops = getCarPickupStops(target)
    if (stops.length === 1) {
      selectedStopId.value = stops[0].stop_id
    } else if (data.stopId && stops.some((s) => s.stop_id === data.stopId)) {
      selectedStopId.value = data.stopId
    } else {
      selectedStopId.value = findNearestStopId(stops, pickupLat.value, pickupLng.value)
    }
    travelMode.value = 'RIDE'
  }
}

onMounted(() => {
  uni.$on('carpool-map:pick-car', onMapPickedCar)
})

onUnmounted(() => {
  uni.$off('carpool-map:pick-car', onMapPickedCar)
})

function onChoosePickupLocation() {
  uni.chooseLocation({
    latitude: hasPickupCoord.value ? pickupLat.value : undefined,
    longitude: hasPickupCoord.value ? pickupLng.value : undefined,
    success: (res) => {
      pickupPoint.value = (res.name || res.address || '').slice(0, 50)
      pickupLat.value = res.latitude || 0
      pickupLng.value = res.longitude || 0
    },
    fail: (err) => {
      if (!String(err?.errMsg || '').includes('cancel')) {
        uni.showToast({ title: '未能打开地图选点，请检查定位权限', icon: 'none' })
      }
    },
  })
}

function openMapCarPicker() {
  const qs = [
    `activityId=${encodeURIComponent(props.activity._id)}`,
    'mode=pick_car',
    `partySize=${partySize.value}`,
    `pickupLat=${hasPickupCoord.value ? pickupLat.value : 0}`,
    `pickupLng=${hasPickupCoord.value ? pickupLng.value : 0}`,
    `pickupPoint=${encodeURIComponent(pickupPoint.value.trim())}`,
    `selectedCarId=${encodeURIComponent(selectedCarId.value || '')}`,
  ].join('&')
  uni.navigateTo({ url: `/pages/carpool-map/index?${qs}` })
}

watch(
  () => props.visible,
  (open) => {
    if (!open) return
    const r = props.existingReg
    if (r) {
      partySize.value = r.party_size || 1
      companionsNote.value = r.companions_note || ''
      travelMode.value = r.travel_mode
      pickupPoint.value = r.pickup_point || ''
      pickupLat.value = r.pickup_lat || 0
      pickupLng.value = r.pickup_lng || 0
      remark.value = r.remark || ''
      selectedCarId.value = r.car_id || null
      selectedStopId.value = r.assigned_stop_id || null
      disclaimerAccepted.value = true
      if (props.existingCar) {
        totalSeats.value = props.existingCar.total_passenger_seats || 3
        pickupStops.value = getCarPickupStops(props.existingCar).map((s) => ({ ...s }))
        carNote.value = props.existingCar.car_note || ''
      } else if (r._pending_car) {
        totalSeats.value = r._pending_car.total_passenger_seats || 3
        pickupStops.value = getCarPickupStops(r._pending_car).map((s) => ({ ...s }))
        carNote.value = r._pending_car.car_note || ''
      } else {
        pickupStops.value = [createPickupStopDraft()]
      }
    } else {
      partySize.value = 1
      companionsNote.value = ''
      travelMode.value = 'RIDE'
      pickupPoint.value = ''
      pickupLat.value = 0
      pickupLng.value = 0
      remark.value = ''
      selectedCarId.value = props.initialCarId || null
      if (props.initialCarId) {
        const target = props.cars.find((c) => c._id === props.initialCarId)
        if (target) {
          const stops = getCarPickupStops(target)
          selectedStopId.value =
            (props.initialStopId && stops.some((s) => s.stop_id === props.initialStopId)
              ? props.initialStopId
              : stops[0]?.stop_id) || null
        } else {
          selectedStopId.value = null
        }
      } else {
        selectedStopId.value = null
      }
      totalSeats.value = 3
      pickupStops.value = [createPickupStopDraft()]
      carNote.value = ''
      disclaimerAccepted.value = false
    }
  },
  { immediate: true },
)

const willWaitlist = computed(() => {
  if (props.activity.max_participants <= 0) return false
  return props.activity.confirmed_count + partySize.value > props.activity.max_participants
})

const canPickCarNow = computed(() => {
  if (isEdit.value) {
    return props.existingReg?.status === 'CONFIRMED'
  }
  return !props.activity.need_approval && !willWaitlist.value
})

const submitButtonText = computed(() => {
  if (isEdit.value) return '保存修改'
  if (props.activity.need_approval) return '提交审核'
  if (willWaitlist.value) return '加入候补队列'
  return '确认报名'
})

function getEffectiveRemaining(car: Car): number {
  const isSameCar =
    isEdit.value &&
    props.existingReg?.travel_mode === 'RIDE' &&
    props.existingReg?.car_id === car._id
  const occ = isSameCar
    ? Math.max(0, car.occupied_seats - (props.existingReg?.party_size || 0))
    : car.occupied_seats
  return Math.max(0, car.total_passenger_seats - occ)
}

function isCarSelectable(car: Car): boolean {
  const isSameCar =
    isEdit.value &&
    props.existingReg?.travel_mode === 'RIDE' &&
    props.existingReg?.car_id === car._id
  if (!isSameCar && car.is_locked) return false
  return getEffectiveRemaining(car) >= partySize.value
}

function changeParty(delta: number) {
  const next = partySize.value + delta
  if (next < 1 || next > 10) return
  partySize.value = next
  if (selectedCarId.value) {
    const car = props.cars.find((c) => c._id === selectedCarId.value)
    if (car && !isCarSelectable(car)) {
      selectedCarId.value = null
      uni.showToast({ title: '所选车辆余座不足，已切回待搭车池', icon: 'none' })
    }
  }
}

function onPickPoolOption() {
  selectedCarId.value = null
  selectedStopId.value = null
}

function onPickCarOption(car: Car) {
  if (!isCarSelectable(car)) {
    uni.showToast({
      title: car.is_locked ? '该车已锁定座位' : `余座不足（需 ${partySize.value} 座）`,
      icon: 'none',
    })
    return
  }
  selectedCarId.value = car._id
  const stops = getCarPickupStops(car)
  if (stops.length === 1) {
    selectedStopId.value = stops[0].stop_id
  } else if (
    isEdit.value &&
    props.existingReg?.car_id === car._id &&
    props.existingReg.assigned_stop_id &&
    stops.some((s) => s.stop_id === props.existingReg!.assigned_stop_id)
  ) {
    selectedStopId.value = props.existingReg.assigned_stop_id
  } else {
    selectedStopId.value = findNearestStopId(stops, pickupLat.value, pickupLng.value)
  }
}

function onSubmit() {
  if (!disclaimerAccepted.value) {
    uni.showToast({ title: '请先勾选《户外 AA 活动免责声明》', icon: 'none' })
    return
  }
  if (travelMode.value === 'DRIVE_SHARE') {
    for (let i = 0; i < pickupStops.value.length; i += 1) {
      const s = pickupStops.value[i]
      if (!s.name.trim()) {
        uni.showToast({ title: `请填写第 ${i + 1} 个上车点名称`, icon: 'none' })
        return
      }
      if (!isValidCoord(s.lat, s.lng)) {
        uni.showToast({ title: `请在地图上选择第 ${i + 1} 个上车点位置`, icon: 'none' })
        return
      }
    }
  }
  if (travelMode.value === 'RIDE') {
    const usingDirectCar = Boolean(selectedCarId.value && canPickCarNow.value)
    if (!usingDirectCar) {
      if (!pickupPoint.value.trim()) {
        uni.showToast({ title: '请填写期望上车点', icon: 'none' })
        return
      }
      if (!hasPickupCoord.value) {
        uni.showToast({ title: '请在地图上选择期望上车位置', icon: 'none' })
        return
      }
    } else {
      const target = props.cars.find((c) => c._id === selectedCarId.value)
      if (target) {
        const stops = getCarPickupStops(target)
        if (!selectedStopId.value || !stops.some((s) => s.stop_id === selectedStopId.value)) {
          uni.showToast({ title: '请选择这辆车的具体上车点', icon: 'none' })
          return
        }
      }
    }
  }

  const switchingAwayFromDriverWithPassengers =
    isEdit.value &&
    props.existingReg?.travel_mode === 'DRIVE_SHARE' &&
    travelMode.value !== 'DRIVE_SHARE' &&
    (props.existingCar?.passengers?.length || 0) > 0

  const doEmit = () => {
    const cleanStops =
      travelMode.value === 'DRIVE_SHARE'
        ? pickupStops.value.map((s) => ({
            stop_id: s.stop_id,
            name: s.name.trim(),
            address: (s.address || '').trim(),
            lat: s.lat,
            lng: s.lng,
            pickup_time: (s.pickup_time || '').trim(),
          }))
        : undefined
    const firstStop = cleanStops?.[0]
    const usingDirectCar = Boolean(selectedCarId.value && canPickCarNow.value)
    emit('submit', {
      party_size: partySize.value,
      companions_note: partySize.value > 1 ? companionsNote.value.trim() : '',
      travel_mode: travelMode.value,
      pickup_point: travelMode.value === 'RIDE' && !usingDirectCar ? pickupPoint.value.trim() : '',
      pickup_lat: travelMode.value === 'RIDE' && !usingDirectCar ? pickupLat.value : 0,
      pickup_lng: travelMode.value === 'RIDE' && !usingDirectCar ? pickupLng.value : 0,
      remark: remark.value.trim(),
      disclaimer_accepted: disclaimerAccepted.value,
      selected_car_id: travelMode.value === 'RIDE' && canPickCarNow.value ? selectedCarId.value : null,
      selected_stop_id: travelMode.value === 'RIDE' && usingDirectCar ? selectedStopId.value : null,
      total_passenger_seats: travelMode.value === 'DRIVE_SHARE' ? totalSeats.value : undefined,
      departure_area: firstStop?.name,
      departure_lat: firstStop?.lat,
      departure_lng: firstStop?.lng,
      departure_time: firstStop?.pickup_time,
      pickup_stops: cleanStops,
      car_note: travelMode.value === 'DRIVE_SHARE' ? carNote.value.trim() : undefined,
    })
  }

  if (switchingAwayFromDriverWithPassengers) {
    const count = props.existingCar!.occupied_seats
    uni.showModal({
      title: '变更出行方式提示',
      content: `你车上已有 ${count} 位搭车队友，变更后他们将自动回到待搭车池，是否继续？`,
      confirmText: '确认变更',
      success: (res) => {
        if (res.confirm) doEmit()
      },
    })
    return
  }

  doEmit()
}

function onCancelReg() {
  const passengerCount =
    props.existingReg?.travel_mode === 'DRIVE_SHARE' ? props.existingCar?.occupied_seats || 0 : 0
  uni.showModal({
    title: '确认取消报名？',
    content:
      passengerCount > 0
        ? `你车上已有 ${passengerCount} 位搭车队友，取消后他们将自动回到待搭车池。`
        : '取消后释放的名额将自动递补给候补队友。',
    confirmText: '确认取消',
    confirmColor: '#C9443D',
    success: (res) => {
      if (res.confirm) emit('cancel-reg')
    },
  })
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 850;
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
  max-height: 88vh;
  background-color: #ffffff;
  border-radius: 36rpx 36rpx 0 0;
  display: flex;
  flex-direction: column;
  padding-top: 16rpx;
  box-shadow: 0 -12rpx 40rpx rgba(12, 34, 26, 0.14);
}

.handle-bar {
  width: 72rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background-color: #dce4e0;
  margin: 0 auto 14rpx;
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 32rpx 20rpx;
  border-bottom: 1rpx solid $color-border;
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

.sheet-body {
  width: 100%;
  max-height: 62vh;
}

.sheet-body-inner {
  width: 100%;
  padding: 24rpx 32rpx;
  box-sizing: border-box;
}

.notice-bar {
  padding: 16rpx 20rpx;
  border-radius: $radius-sm;
  font-size: 24rpx;
  margin-bottom: 24rpx;
  line-height: 1.5;
}

.notice-bar.warn {
  background-color: $color-warning-light;
  color: #a9670c;
  border: 1rpx solid #f6dfb8;
}

.section {
  margin-bottom: 28rpx;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.label {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: $color-text;
  margin-bottom: 14rpx;
}

.label-row .label {
  margin-bottom: 0;
}

.sub-label {
  display: block;
  font-size: 24rpx;
  color: $color-text-secondary;
  margin-bottom: 10rpx;
}

.no-mb {
  margin-bottom: 0;
}

.sub-label.required::after {
  content: ' *';
  color: $color-danger;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 14rpx;
  background-color: $color-bg;
  padding: 6rpx;
  border-radius: $radius-pill;
}

.step-btn {
  width: 52rpx;
  height: 52rpx;
  line-height: 50rpx;
  padding: 0;
  margin: 0;
  border-radius: 50%;
  background-color: #ffffff;
  color: $color-primary;
  font-size: 32rpx;
  font-weight: 700;
  box-shadow: 0 2rpx 8rpx rgba(18, 52, 40, 0.08);
}

.step-btn[disabled] {
  background-color: #e8eeeb;
  color: $color-text-muted;
  box-shadow: none;
}

.step-val {
  min-width: 72rpx;
  text-align: center;
  font-size: 27rpx;
  font-weight: 700;
  color: $color-text;
}

.input {
  width: 100%;
  height: 82rpx;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 0 22rpx;
  font-size: 27rpx;
  color: $color-text;
}

.textarea {
  width: 100%;
  height: 144rpx;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 18rpx 22rpx;
  font-size: 26rpx;
  color: $color-text;
}

.mt-12 {
  margin-top: 12rpx;
}

.mb-16 {
  margin-bottom: 16rpx;
}

.hint {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
}

.mode-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14rpx;
}

.mode-card {
  min-width: 0;
  border: 2rpx solid $color-border;
  border-radius: $radius-md;
  padding: 20rpx 18rpx;
  background-color: #ffffff;
}

.mode-active {
  border-color: $color-primary;
  background-color: $color-surface-soft;
  box-shadow: 0 6rpx 18rpx rgba(20, 26, 23, 0.08);
}

.mode-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.mode-icon {
  font-size: 34rpx;
}

.mode-check {
  width: 34rpx;
  height: 34rpx;
  border-radius: 50%;
  background-color: $color-primary;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mode-check-txt {
  color: #ffffff;
  font-size: 20rpx;
  font-weight: 700;
}

.mode-title {
  display: block;
  font-size: 27rpx;
  font-weight: 700;
  color: $color-text;
}

.mode-desc {
  display: block;
  font-size: 21rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
  line-height: 1.4;
}

.dynamic-box {
  background-color: #faf9f6;
  border: 1.5rpx solid $color-border;
  border-radius: $radius-md;
  padding: 22rpx;
}

.dynamic-box .input {
  background-color: #ffffff;
  border: 1rpx solid $color-border;
}

.box-title {
  display: block;
  font-size: 26rpx;
  font-weight: 700;
  color: $color-primary;
  margin-bottom: 16rpx;
}

.loc-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.coord-badge {
  font-size: 20rpx;
  font-weight: 700;
  padding: 4rpx 14rpx;
  border-radius: $radius-pill;
}

.coord-badge.ok {
  background-color: #e6f2ec;
  color: #1c5c47;
}

.coord-badge.warn {
  background-color: #faefe2;
  color: #a8621e;
}

.loc-picker-btn {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 18rpx 20rpx;
  border-radius: $radius-sm;
  background-color: #ffffff;
  border: 1.5rpx dashed #b9c9c1;
}

.loc-picker-icon {
  font-size: 28rpx;
  line-height: 1;
}

.loc-picker-text {
  flex: 1;
  font-size: 25rpx;
  font-weight: 600;
  color: #1c5c47;
}

.loc-picker-arrow {
  font-size: 30rpx;
  color: $color-text-muted;
  line-height: 1;
}

.mb-8 {
  margin-bottom: 8rpx;
}

.mb-12 {
  margin-bottom: 12rpx;
}

.privacy-hint {
  display: block;
  font-size: 21rpx;
  color: $color-text-muted;
  line-height: 1.4;
}

.pick-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 14rpx;
}

.pick-header-label {
  flex: 1;
  min-width: 0;
}

.map-pick-pill {
  font-size: 22rpx;
  font-weight: 700;
  color: #1c5c47;
  background-color: #e6f2ec;
  padding: 8rpx 18rpx;
  border-radius: $radius-pill;
  flex-shrink: 0;
}

.car-pick-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.car-pick-item {
  border: 2rpx solid $color-border;
  background-color: #ffffff;
  border-radius: $radius-sm;
  padding: 16rpx 18rpx;
}

.car-picked {
  border-color: $color-primary;
  background-color: $color-surface-soft;
}

.car-disabled {
  opacity: 0.55;
}

.cp-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.cp-title {
  font-size: 25rpx;
  font-weight: 600;
  color: $color-text;
}

.cp-badge {
  font-size: 22rpx;
  color: $color-primary;
  font-weight: 600;
}

.cp-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
}

.inline-stops {
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx dashed $color-border;
}

.inline-stops-title {
  display: block;
  font-size: 21rpx;
  font-weight: 600;
  color: $color-text-secondary;
  margin-bottom: 8rpx;
}

.inline-stop-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
  padding: 10rpx 14rpx;
  border-radius: 12rpx;
  background-color: $color-bg;
  margin-bottom: 8rpx;
  font-size: 22rpx;
  color: $color-text-secondary;
}

.inline-stop-item.active {
  background-color: $color-moss-light;
  color: $color-moss;
  font-weight: 700;
}

.inline-stop-name {
  flex: 1;
  min-width: 0;
}

.inline-stop-tick {
  font-weight: 800;
  flex-shrink: 0;
}

.disclaimer-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 10rpx 0 24rpx;
}

.checkbox {
  width: 38rpx;
  height: 38rpx;
  border-radius: 10rpx;
  border: 2rpx solid #c4d0ca;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.checkbox.checked {
  background-color: $color-primary;
  border-color: $color-primary;
}

.check-mark {
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 700;
}

.disclaimer-text {
  font-size: 24rpx;
  color: $color-text-secondary;
}

.disclaimer-link {
  color: $color-primary;
  font-weight: 600;
}

.sheet-foot {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 20rpx 32rpx calc(52rpx + constant(safe-area-inset-bottom));
  padding: 20rpx 32rpx calc(52rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid $color-border;
}

.cancel-link {
  background-color: $color-danger-light;
  color: $color-danger;
  border-radius: $radius-pill;
  height: 88rpx;
  line-height: 88rpx;
  font-size: 26rpx;
  font-weight: 600;
  padding: 0 32rpx;
  margin: 0;
  flex-shrink: 0;
}

.submit-btn {
  flex: 1;
  margin: 0;
}
</style>
