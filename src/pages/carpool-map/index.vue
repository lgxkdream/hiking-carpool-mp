<template>
  <view class="map-page">
    <NavBar theme="light" :show-back="true" title="拼车地图" />

    <view class="map-stage">
      <map
        id="carpoolMap"
        class="native-map"
        :latitude="centerLat"
        :longitude="centerLng"
        :scale="mapScale"
        :markers="markers"
        :polyline="polylines"
        :include-points="includePoints"
        :show-compass="true"
        :enable-zoom="true"
        :enable-scroll="true"
        @markertap="onMarkerTap"
        @callouttap="onMarkerTap"
        @tap="onMapTap"
      />

      <!-- 顶部悬浮筛选条 -->
      <view class="top-overlay">
        <view class="filter-bar">
          <view
            v-if="pageMode !== 'pick_car'"
            class="filter-chip"
            :class="filterTab === 'all' ? 'active' : ''"
            @click="switchFilter('all')"
          >
            <text>全部</text>
          </view>
          <view
            class="filter-chip"
            :class="filterTab === 'cars' ? 'active' : ''"
            @click="switchFilter('cars')"
          >
            <text>可拼车辆</text>
            <text class="chip-count">{{ mappedCarCount }}</text>
          </view>
          <view
            v-if="pageMode !== 'pick_car'"
            class="filter-chip"
            :class="filterTab === 'passengers' ? 'active' : ''"
            @click="switchFilter('passengers')"
          >
            <text>待拼车</text>
            <text class="chip-count">{{ mappedPassengerCount }}</text>
          </view>
        </view>

        <!-- 无坐标历史数据提示条 -->
        <view v-if="missingCoordTip" class="missing-tip" @click="goBackToList">
          <text class="missing-txt">{{ missingCoordTip }}</text>
          <text class="missing-link">返回列表 ›</text>
        </view>
      </view>

      <!-- 右侧悬浮全景重置按钮 -->
      <view class="fab-fit" :class="hasBottomPanel ? 'fab-raised' : ''" @click="fitAllPoints">
        <text class="fab-icon">⌖</text>
        <text class="fab-txt">全景</text>
      </view>

      <!-- 底部图例（无弹出卡片时展示） -->
      <view v-if="!hasBottomPanel" class="legend-strip">
        <view class="legend-item">
          <view class="lg-dot dot-meeting" />
          <text>集合点</text>
        </view>
        <view class="legend-item">
          <view class="lg-dot dot-car" />
          <text>可拼车</text>
        </view>
        <view class="legend-item">
          <view class="lg-dot dot-pax" />
          <text>待拼车</text>
        </view>
        <text v-if="canDriverPick" class="legend-hint">点击待拼车队友可多选接人</text>
      </view>

      <!-- 选中车辆底部卡片 -->
      <view v-if="focusedCar" class="focus-card">
        <view class="focus-head">
          <view class="focus-driver">
            <image
              v-if="focusedCar.driver_avatar"
              class="f-avatar"
              :src="focusedCar.driver_avatar"
              mode="aspectFill"
            />
            <view v-else class="f-avatar f-placeholder">
              <text>{{ focusedCar.driver_nickname.slice(0, 1) }}</text>
            </view>
            <view class="f-meta">
              <view class="f-title-row">
                <text class="f-title">{{ focusedCarIndex + 1 }}号车 · {{ focusedCar.driver_nickname }}</text>
                <text v-if="isMyCar(focusedCar)" class="mini-tag me">我的车</text>
              </view>
              <text class="f-sub">
                {{ focusedCarSubtitle }}
              </text>
            </view>
          </view>
          <view class="seat-pill" :class="carSeatPillClass(focusedCar)">
            <text>{{ carSeatLabel(focusedCar) }}</text>
          </view>
        </view>

        <view v-if="focusedCarStops.length > 1" class="stop-chips-row">
          <view
            v-for="(s, sIdx) in focusedCarStops"
            :key="s.stop_id"
            class="stop-chip"
            :class="focusedStopId === s.stop_id ? 'active' : ''"
            @click="focusedStopId = s.stop_id"
          >
            <text>{{ sIdx + 1 }}.{{ s.name }}{{ s.pickup_time ? ` ${s.pickup_time}` : '' }}</text>
          </view>
        </view>

        <view class="dist-row">
          <text v-if="focusedCarDistToMe" class="dist-chip">距你上车点约 {{ focusedCarDistToMe }}</text>
          <text v-if="focusedCarDistToMeeting" class="dist-chip">距集合点约 {{ focusedCarDistToMeeting }}</text>
          <text v-if="focusedCar.car_note" class="car-note-inline">{{ focusedCar.car_note }}</text>
        </view>

        <view class="focus-actions">
          <view class="close-card-btn" @click="clearFocus">
            <text>收起</text>
          </view>
          <template v-if="pageMode === 'pick_car'">
            <button
              class="btn-primary action-main"
              :disabled="!isCarSelectableInPickMode(focusedCar)"
              @click="confirmPickCarMode(focusedCar)"
            >
              {{ pickCarModeBtnText(focusedCar) }}
            </button>
          </template>
          <template v-else-if="isMyCar(focusedCar)">
            <button
              class="btn-primary action-main"
              @click="openDriverRouteFromMap(focusedCar)"
            >
              {{
                getOccupiedCount(focusedCar) > 0
                  ? `接人路线与导航（${getOccupiedCount(focusedCar)}站）`
                  : '导航去徒步集合点'
              }}
            </button>
          </template>
          <template v-else-if="canActAsPassenger">
            <template v-if="detail?.my_registration?.car_id === focusedCar._id">
              <button
                class="btn-primary action-main"
                @click="onNavAgreedStopOnMap(focusedCar)"
              >
                导航去约定上车点
              </button>
            </template>
            <button
              v-else
              class="btn-primary action-main"
              :loading="submitting"
              :disabled="submitting || !isCarSelectableAsPassenger(focusedCar)"
              @click="onSelectCarDirect(focusedCar)"
            >
              {{ passengerCarBtnText(focusedCar) }}
            </button>
          </template>
          <template v-else-if="canRegisterWithCar">
            <button
              class="btn-primary action-main"
              :disabled="!isCarSelectableUnregistered(focusedCar)"
              @click="onRegisterWithCar(focusedCar)"
            >
              {{
                focusedCar.is_locked
                  ? '车主已锁车'
                  : focusedCar.remaining_seats < 1
                    ? '当前已满座'
                    : '选这辆车并报名'
              }}
            </button>
          </template>
        </view>
      </view>

      <!-- 选中待拼车山友底部卡片 -->
      <view v-if="focusedPassenger" class="focus-card" :class="canDriverPick && selectedPassengerIds.length > 0 ? 'above-batch' : ''">
        <view class="focus-head">
          <view class="focus-driver">
            <image
              v-if="focusedPassenger.user_avatar"
              class="f-avatar"
              :src="focusedPassenger.user_avatar"
              mode="aspectFill"
            />
            <view v-else class="f-avatar f-placeholder pax-bg">
              <text>{{ focusedPassenger.user_nickname.slice(0, 1) }}</text>
            </view>
            <view class="f-meta">
              <view class="f-title-row">
                <text class="f-title">{{ formatMemberName(focusedPassenger) }}</text>
                <text class="mini-tag pax">需 {{ focusedPassenger.party_size }} 座</text>
              </view>
              <text class="f-sub">期望上车 · {{ focusedPassenger.pickup_point || '待补充' }}</text>
            </view>
          </view>
          <view class="close-x" @click="clearFocus">
            <text>×</text>
          </view>
        </view>

        <view class="dist-row">
          <text v-if="focusedPaxDistToDriver" class="dist-chip amber">{{ focusedPaxDistLabel }}</text>
          <text v-if="focusedPaxDistToMeeting" class="dist-chip">距集合点约 {{ focusedPaxDistToMeeting }}</text>
          <text v-if="focusedPassenger.remark" class="car-note-inline">{{ focusedPassenger.remark }}</text>
        </view>

        <view v-if="canDriverPick" class="focus-actions">
          <button
            class="btn-outline action-sub"
            :class="isPassengerSelected(focusedPassenger._id) ? 'is-selected' : ''"
            @click="toggleSelectPassenger(focusedPassenger)"
          >
            {{
              isPassengerSelected(focusedPassenger._id)
                ? '✓ 已加入待接（取消）'
                : `+ 加入多选（占${focusedPassenger.party_size}座）`
            }}
          </button>
          <button
            v-if="selectedPassengerIds.length === 0"
            class="btn-amber action-main"
            :loading="submitting"
            :disabled="submitting || focusedPassenger.party_size > (myCar?.remaining_seats || 0)"
            @click="onQuickPickSingle(focusedPassenger)"
          >
            {{
              focusedPassenger.party_size > (myCar?.remaining_seats || 0)
                ? '余座不足'
                : '立即接TA'
            }}
          </button>
        </view>
        <view v-else class="focus-actions">
          <view class="info-pill-btn">
            <text>
              {{
                myCar && myCar.is_locked
                  ? '你的车辆已锁定，解锁后可捞人'
                  : '仅「自驾可拼车」且未锁车车主可捞人'
              }}
            </text>
          </view>
        </view>
      </view>

      <!-- 车主多选批量接人底栏 -->
      <view v-if="canDriverPick && selectedPassengerIds.length > 0" class="batch-bar">
        <view class="batch-info">
          <text class="batch-count">已选 {{ selectedPassengerIds.length }} 位队友</text>
          <text class="batch-seats">
            共占 {{ selectedSeatsSum }}/{{ myCar?.remaining_seats || 0 }} 座
          </text>
        </view>
        <view class="batch-btns">
          <text class="batch-clear" @click="clearSelectedPassengers">清空</text>
          <button
            class="btn-primary batch-submit"
            :loading="submitting"
            :disabled="submitting"
            @click="onBatchPickPassengers"
          >
            一键接 {{ selectedPassengerIds.length }} 位上车
          </button>
        </view>
      </view>
    </view>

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
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, ref } from 'vue'
import { onLoad, onReady, onShow } from '@dcloudio/uni-app'
import { api } from '@/api'
import NavBar from '@/components/NavBar.vue'
import ProfileModal from '@/components/ProfileModal.vue'
import StopPickerModal from '@/components/StopPickerModal.vue'
import { ActivityDetail, Car, CarPickupStop, Registration, UserProfile } from '@/types/hiking'
import {
  findNearestStopId,
  getCarPickupStops,
  getOccupiedCarStops,
  getPassengerCountByStop,
  openNativeNavigation,
  resolvePassengerAgreedStop,
} from '@/utils/carStops'
import { formatMemberName, isDeadlinePassed } from '@/utils/format'
import { calcDistanceKm, formatDistance, isValidCoord } from '@/utils/geo'
import { consumeSystemOverlayReturn } from '@/utils/systemOverlay'
import { isProfileComplete } from '@/utils/profile'

interface MarkerMeta {
  type: 'meeting' | 'car' | 'passenger' | 'me'
  id?: string
  stopId?: string
}

const instance = getCurrentInstance()

const activityId = ref('')
const pageMode = ref<'browse' | 'pick_car'>('browse')
const partySizeParam = ref(1)
const pickupLatParam = ref(0)
const pickupLngParam = ref(0)
const initialCarIdParam = ref('')

const detail = ref<ActivityDetail | null>(null)
const currentUser = ref<UserProfile | null>(null)
const showProfile = ref(false)
const profileReasonTip = ref('')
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

const filterTab = ref<'all' | 'cars' | 'passengers'>('all')
const initializedFilter = ref(false)
const submitting = ref(false)

const focusedType = ref<'car' | 'passenger' | null>(null)
const focusedId = ref('')
const focusedStopId = ref('')
const selectedPassengerIds = ref<string[]>([])

const centerLat = ref(39.9923)
const centerLng = ref(116.1912)
const mapScale = ref(11)

const markerMetaMap = new Map<number, MarkerMeta>()
let mapCtx: UniApp.MapContext | null = null

const myCar = computed(() => detail.value?.my_car || null)
const deadlinePassed = computed(() =>
  detail.value ? isDeadlinePassed(detail.value.activity) : false,
)
const activityOpen = computed(
  () => Boolean(detail.value && detail.value.activity.status === 'OPEN' && !deadlinePassed.value),
)

const canActAsPassenger = computed(() => {
  const mr = detail.value?.my_registration
  if (!mr || !activityOpen.value) return false
  return mr.status === 'CONFIRMED' && mr.travel_mode === 'RIDE'
})

const canRegisterWithCar = computed(
  () => Boolean(detail.value && !detail.value.my_registration && activityOpen.value),
)

const canDriverPick = computed(() =>
  Boolean(myCar.value && !myCar.value.is_locked && activityOpen.value),
)

const hasMyPickupCoord = computed(() => {
  if (isValidCoord(pickupLatParam.value, pickupLngParam.value)) return true
  const mr = detail.value?.my_registration
  return Boolean(mr && mr.travel_mode === 'RIDE' && isValidCoord(mr.pickup_lat, mr.pickup_lng))
})

const myPickupLat = computed(() =>
  isValidCoord(pickupLatParam.value, pickupLngParam.value)
    ? pickupLatParam.value
    : detail.value?.my_registration?.pickup_lat || 0,
)

const myPickupLng = computed(() =>
  isValidCoord(pickupLatParam.value, pickupLngParam.value)
    ? pickupLngParam.value
    : detail.value?.my_registration?.pickup_lng || 0,
)

const mappedCars = computed(() =>
  (detail.value?.cars || []).filter((c) => isValidCoord(c.departure_lat, c.departure_lng)),
)

const mappedPassengers = computed(() =>
  (detail.value?.carpool_pool || []).filter((p) => isValidCoord(p.pickup_lat, p.pickup_lng)),
)

const mappedCarCount = computed(() => mappedCars.value.length)
const mappedPassengerCount = computed(() => mappedPassengers.value.length)

const unmappedCarCount = computed(
  () => (detail.value?.cars || []).length - mappedCars.value.length,
)
const unmappedPassengerCount = computed(
  () => (detail.value?.carpool_pool || []).length - mappedPassengers.value.length,
)

const missingCoordTip = computed(() => {
  if (!detail.value) return ''
  const parts: string[] = []
  if (filterTab.value !== 'passengers' && unmappedCarCount.value > 0) {
    parts.push(`${unmappedCarCount.value} 辆车`)
  }
  if (pageMode.value !== 'pick_car' && filterTab.value !== 'cars' && unmappedPassengerCount.value > 0) {
    parts.push(`${unmappedPassengerCount.value} 位队友`)
  }
  if (parts.length === 0) return ''
  return `另有 ${parts.join('、')}未在地图标点`
})

const focusedCar = computed<Car | null>(() => {
  if (focusedType.value !== 'car' || !focusedId.value) return null
  return detail.value?.cars.find((c) => c._id === focusedId.value) || null
})

const focusedCarIndex = computed(() => {
  if (!focusedCar.value || !detail.value) return -1
  return detail.value.cars.findIndex((c) => c._id === focusedCar.value!._id)
})

const focusedCarStops = computed<CarPickupStop[]>(() => {
  if (!focusedCar.value) return []
  return getCarPickupStops(focusedCar.value)
})

const focusedCarSubtitle = computed(() => {
  const stops = focusedCarStops.value
  if (stops.length === 0) return ''
  if (stops.length > 1) {
    return `${stops.length}个上车点 · 首站 ${stops[0].name}${stops[0].pickup_time ? ` ${stops[0].pickup_time}` : ''}`
  }
  const s = stops[0]
  return `${s.name}${s.pickup_time ? ` · ${s.pickup_time}出发` : ''}`
})

function getOccupiedCount(car: Car): number {
  return getOccupiedCarStops(car).length
}

function openDriverRouteFromMap(car: Car) {
  if (!detail.value) return
  if (getOccupiedCount(car) === 0) {
    openNativeNavigation({
      lat: detail.value.activity.meeting_lat,
      lng: detail.value.activity.meeting_lng,
      name: detail.value.activity.meeting_point_name,
      address: detail.value.activity.meeting_address,
    })
    return
  }
  uni.navigateTo({
    url: `/pages/driver-route/index?activityId=${encodeURIComponent(detail.value.activity._id)}&carId=${encodeURIComponent(car._id)}`,
  })
}

function onNavAgreedStopOnMap(car: Car) {
  const mr = detail.value?.my_registration
  if (!mr) return
  const stop = resolvePassengerAgreedStop(mr, car)
  if (stop) openNativeNavigation(stop)
}

const focusedPassenger = computed<Registration | null>(() => {
  if (focusedType.value !== 'passenger' || !focusedId.value) return null
  return detail.value?.carpool_pool.find((p) => p._id === focusedId.value) || null
})

const selectedPassengers = computed(() =>
  (detail.value?.carpool_pool || []).filter((p) => selectedPassengerIds.value.includes(p._id)),
)

const selectedSeatsSum = computed(() =>
  selectedPassengers.value.reduce((sum, p) => sum + Number(p.party_size || 1), 0),
)

const hasBottomPanel = computed(() =>
  Boolean(
    focusedCar.value ||
      focusedPassenger.value ||
      (canDriverPick.value && selectedPassengerIds.value.length > 0),
  ),
)

const focusedCarDistToMe = computed(() => {
  const c = focusedCar.value
  if (!c || !hasMyPickupCoord.value || !isValidCoord(c.departure_lat, c.departure_lng)) return ''
  return formatDistance(
    calcDistanceKm(myPickupLat.value, myPickupLng.value, c.departure_lat!, c.departure_lng!),
  )
})

const focusedCarDistToMeeting = computed(() => {
  const c = focusedCar.value
  const act = detail.value?.activity
  if (!c || !act || !isValidCoord(act.meeting_lat, act.meeting_lng) || !isValidCoord(c.departure_lat, c.departure_lng)) {
    return ''
  }
  return formatDistance(
    calcDistanceKm(c.departure_lat!, c.departure_lng!, act.meeting_lat, act.meeting_lng),
  )
})

const focusedPaxDistToDriver = computed(() => {
  const p = focusedPassenger.value
  const mc = myCar.value
  if (!p || !mc || !isValidCoord(p.pickup_lat, p.pickup_lng)) {
    return ''
  }
  const validStops = getCarPickupStops(mc).filter((s) => isValidCoord(s.lat, s.lng))
  if (validStops.length === 0) return ''
  let best = Infinity
  for (const s of validStops) {
    const d = calcDistanceKm(s.lat, s.lng, p.pickup_lat!, p.pickup_lng!)
    if (d < best) best = d
  }
  return Number.isFinite(best) ? formatDistance(best) : ''
})

const focusedPaxDistLabel = computed(() => {
  if (!focusedPaxDistToDriver.value) return ''
  const stopCount = myCar.value ? getCarPickupStops(myCar.value).length : 1
  return stopCount > 1
    ? `距最近上车点约 ${focusedPaxDistToDriver.value}`
    : `距你上车点约 ${focusedPaxDistToDriver.value}`
})

const focusedPaxDistToMeeting = computed(() => {
  const p = focusedPassenger.value
  const act = detail.value?.activity
  if (!p || !act || !isValidCoord(act.meeting_lat, act.meeting_lng) || !isValidCoord(p.pickup_lat, p.pickup_lng)) {
    return ''
  }
  return formatDistance(
    calcDistanceKm(p.pickup_lat!, p.pickup_lng!, act.meeting_lat, act.meeting_lng),
  )
})

function isMyCar(car: Car): boolean {
  return Boolean(myCar.value && myCar.value._id === car._id)
}

function isPassengerSelected(id: string): boolean {
  return selectedPassengerIds.value.includes(id)
}

const markers = computed<any[]>(() => {
  const d = detail.value
  if (!d) return []
  markerMetaMap.clear()
  const list: any[] = []
  let nextId = 1

  const act = d.activity
  if (isValidCoord(act.meeting_lat, act.meeting_lng)) {
    const mid = nextId++
    markerMetaMap.set(mid, { type: 'meeting' })
    const shortName =
      act.meeting_point_name.length > 10
        ? act.meeting_point_name.slice(0, 10) + '…'
        : act.meeting_point_name
    list.push({
      id: mid,
      latitude: act.meeting_lat,
      longitude: act.meeting_lng,
      iconPath: '/static/map/pin_meeting.png',
      width: 34,
      height: 34,
      anchor: { x: 0.5, y: 0.5 },
      zIndex: 12,
      callout: {
        content: `🏁 ${shortName}`,
        color: '#FFFFFF',
        fontSize: 12,
        borderRadius: 14,
        bgColor: '#141A17',
        padding: 6,
        display: 'ALWAYS',
        textAlign: 'center',
      },
    })
  }

  // 在 pick_car 或搭车模式标出用户自己的上车点
  if (hasMyPickupCoord.value && (pageMode.value === 'pick_car' || filterTab.value !== 'passengers')) {
    const id = nextId++
    markerMetaMap.set(id, { type: 'me' })
    list.push({
      id,
      latitude: myPickupLat.value,
      longitude: myPickupLng.value,
      iconPath: '/static/map/pin_me.png',
      width: 30,
      height: 30,
      anchor: { x: 0.5, y: 0.5 },
      zIndex: 11,
      callout: {
        content: '📍 我的上车点',
        color: '#FFFFFF',
        fontSize: 11,
        borderRadius: 12,
        bgColor: '#2563EB',
        padding: 5,
        display: 'ALWAYS',
        textAlign: 'center',
      },
    })
  }

  // 车辆标记（司机在待拼车视图下也保留展示自己的出发点）
  const carsToShow =
    filterTab.value === 'passengers'
      ? d.cars.filter((c) => isMyCar(c))
      : d.cars

  carsToShow.forEach((car) => {
    const idx = d.cars.findIndex((x) => x._id === car._id)
    const carStops = getCarPickupStops(car)
    const isFocused = focusedType.value === 'car' && focusedId.value === car._id
    const mine = isMyCar(car)
    const unavailable = car.is_locked || car.remaining_seats < 1
    const seatTxt = car.is_locked
      ? '已锁'
      : car.remaining_seats > 0
        ? `余${car.remaining_seats}座`
        : '已满'

    carStops.forEach((stop, sIdx) => {
      if (!isValidCoord(stop.lat, stop.lng)) return
      const id = nextId++
      markerMetaMap.set(id, { type: 'car', id: car._id, stopId: stop.stop_id })
      const stopFocused = isFocused && (!focusedStopId.value || focusedStopId.value === stop.stop_id)
      const iconPath = stopFocused
        ? '/static/map/pin_selected.png'
        : unavailable && !mine
          ? '/static/map/pin_car_muted.png'
          : '/static/map/pin_car.png'
      const label =
        carStops.length > 1
          ? `${idx + 1}号车·站${sIdx + 1}${mine ? '(我)' : ''} ${seatTxt}`
          : `${idx + 1}号车${mine ? '(我)' : ''} · ${seatTxt}`
      list.push({
        id,
        latitude: stop.lat,
        longitude: stop.lng,
        iconPath,
        width: stopFocused ? 38 : 32,
        height: stopFocused ? 38 : 32,
        anchor: { x: 0.5, y: 0.5 },
        zIndex: stopFocused ? 20 : mine ? 15 : 8,
        callout: {
          content: label,
          color: stopFocused ? '#141A17' : '#FFFFFF',
          fontSize: 11,
          borderRadius: 14,
          bgColor: stopFocused ? '#F2A94B' : unavailable && !mine ? '#6E7A75' : '#1C5C47',
          padding: 5,
          display: 'ALWAYS',
          textAlign: 'center',
        },
      })
    })
  })

  // 待拼车山友标记
  if (pageMode.value !== 'pick_car' && filterTab.value !== 'cars') {
    d.carpool_pool.forEach((p) => {
      if (!isValidCoord(p.pickup_lat, p.pickup_lng)) return
      const id = nextId++
      markerMetaMap.set(id, { type: 'passenger', id: p._id })
      const isFocused = focusedType.value === 'passenger' && focusedId.value === p._id
      const isPicked = isPassengerSelected(p._id)
      const shortName =
        p.user_nickname.length > 5 ? p.user_nickname.slice(0, 5) + '…' : p.user_nickname
      list.push({
        id,
        latitude: p.pickup_lat,
        longitude: p.pickup_lng,
        iconPath: isFocused || isPicked ? '/static/map/pin_selected.png' : '/static/map/pin_passenger.png',
        width: isFocused || isPicked ? 36 : 30,
        height: isFocused || isPicked ? 36 : 30,
        anchor: { x: 0.5, y: 0.5 },
        zIndex: isFocused ? 20 : isPicked ? 18 : 7,
        callout: {
          content: `${isPicked ? '✓ ' : ''}${shortName} · 需${p.party_size}座`,
          color: isPicked || isFocused ? '#141A17' : '#FFFFFF',
          fontSize: 12,
          borderRadius: 14,
          bgColor: isPicked || isFocused ? '#F2A94B' : '#C97A2B',
          padding: 6,
          display: 'ALWAYS',
          textAlign: 'center',
        },
      })
    })
  }

  return list
})

function sortByDistFromOrigin<T extends { lat: number; lng: number }>(
  originLat: number,
  originLng: number,
  pts: T[],
): T[] {
  return [...pts].sort(
    (a, b) =>
      calcDistanceKm(originLat, originLng, a.lat, a.lng) -
      calcDistanceKm(originLat, originLng, b.lat, b.lng),
  )
}

const polylines = computed<any[]>(() => {
  const d = detail.value
  if (!d) return []
  const act = d.activity
  if (!isValidCoord(act.meeting_lat, act.meeting_lng)) return []

  const lines: any[] = []

  // 1) 选中车辆时的顺路方向虚线：车辆全部有序上车点 → 集合点
  if (focusedCar.value) {
    const validStops = getCarPickupStops(focusedCar.value).filter((s) =>
      isValidCoord(s.lat, s.lng),
    )
    if (validStops.length > 0) {
      lines.push({
        points: [
          ...validStops.map((pt) => ({ latitude: pt.lat, longitude: pt.lng })),
          { latitude: act.meeting_lat, longitude: act.meeting_lng },
        ],
        color: '#1C5C47CC',
        width: 5,
        dottedLine: true,
        arrowLine: true,
      })
    }
  }

  // 2) 车主多选待拼车山友 / 单点预览山友时，画出琥珀色拟接人顺路虚线
  const mc = myCar.value
  if (mc && isValidCoord(mc.departure_lat, mc.departure_lng)) {
    let previewStops: Array<{ lat: number; lng: number }> = []
    if (selectedPassengers.value.length > 0) {
      previewStops = selectedPassengers.value
        .filter((p) => isValidCoord(p.pickup_lat, p.pickup_lng))
        .map((p) => ({ lat: p.pickup_lat!, lng: p.pickup_lng! }))
    } else if (
      focusedPassenger.value &&
      isValidCoord(focusedPassenger.value.pickup_lat, focusedPassenger.value.pickup_lng)
    ) {
      previewStops = [
        { lat: focusedPassenger.value.pickup_lat!, lng: focusedPassenger.value.pickup_lng! },
      ]
    }
    if (previewStops.length > 0) {
      const sorted = sortByDistFromOrigin(mc.departure_lat!, mc.departure_lng!, previewStops)
      lines.push({
        points: [
          { latitude: mc.departure_lat!, longitude: mc.departure_lng! },
          ...sorted.map((pt) => ({ latitude: pt.lat, longitude: pt.lng })),
          { latitude: act.meeting_lat, longitude: act.meeting_lng },
        ],
        color: '#C97A2BCC',
        width: 4,
        dottedLine: true,
        arrowLine: true,
      })
    }
  }

  return lines
})

const includePoints = computed<Array<{ latitude: number; longitude: number }>>(() => {
  return markers.value.map((m) => ({
    latitude: m.latitude,
    longitude: m.longitude,
  }))
})

function fitAllPoints() {
  if (!mapCtx || includePoints.value.length < 2) return
  mapCtx.includePoints({
    points: includePoints.value,
    padding: [110, 56, 220, 56],
  })
}

async function loadData(force = false) {
  if (!activityId.value) return
  try {
    currentUser.value = await api.ensureSession()
    detail.value = await api.getActivityDetail(activityId.value, { force })
    const act = detail.value.activity
    if (isValidCoord(act.meeting_lat, act.meeting_lng)) {
      centerLat.value = act.meeting_lat
      centerLng.value = act.meeting_lng
    }
    if (!initializedFilter.value) {
      initializedFilter.value = true
      if (pageMode.value === 'pick_car') {
        filterTab.value = 'cars'
        if (initialCarIdParam.value) {
          const hit = detail.value.cars.find((c) => c._id === initialCarIdParam.value)
          if (hit) {
            focusedType.value = 'car'
            focusedId.value = hit._id
          }
        }
      } else if (detail.value.my_car) {
        filterTab.value = 'passengers'
      } else if (
        detail.value.my_registration?.travel_mode === 'RIDE' ||
        !detail.value.my_registration
      ) {
        filterTab.value = 'cars'
      } else {
        filterTab.value = 'all'
      }
    }
    // 过滤掉已被其他人接走的多选项
    const poolIds = new Set(detail.value.carpool_pool.map((p) => p._id))
    selectedPassengerIds.value = selectedPassengerIds.value.filter((id) => poolIds.has(id))
    setTimeout(() => {
      fitAllPoints()
    }, 260)
  } catch (err: any) {
    uni.showToast({ title: err.message || '加载地图数据失败', icon: 'none' })
  }
}

onLoad((options) => {
  activityId.value = options?.activityId ? decodeURIComponent(options.activityId) : ''
  pageMode.value = options?.mode === 'pick_car' ? 'pick_car' : 'browse'
  partySizeParam.value = Math.max(1, Number(options?.partySize || 1) || 1)
  pickupLatParam.value = Number(options?.pickupLat || 0) || 0
  pickupLngParam.value = Number(options?.pickupLng || 0) || 0
  initialCarIdParam.value = options?.selectedCarId ? decodeURIComponent(options.selectedCarId) : ''
  if (activityId.value) {
    const cached = api.getCachedActivityDetail(activityId.value)
    if (cached) detail.value = cached
  }
})

onReady(() => {
  mapCtx = uni.createMapContext('carpoolMap', instance?.proxy)
})

onShow(() => {
  if (detail.value && consumeSystemOverlayReturn()) return
  loadData(false)
})

function switchFilter(tab: 'all' | 'cars' | 'passengers') {
  filterTab.value = tab
  clearFocus()
  setTimeout(() => fitAllPoints(), 120)
}

function clearFocus() {
  focusedType.value = null
  focusedId.value = ''
  focusedStopId.value = ''
}

function onMapTap() {
  clearFocus()
}

function onMarkerTap(e: any) {
  const markerId = Number(e?.detail?.markerId ?? e?.markerId)
  const meta = markerMetaMap.get(markerId)
  if (!meta) return
  if (meta.type === 'car' && meta.id) {
    focusedType.value = 'car'
    focusedId.value = meta.id
    focusedStopId.value = meta.stopId || ''
  } else if (meta.type === 'passenger' && meta.id) {
    focusedType.value = 'passenger'
    focusedId.value = meta.id
    focusedStopId.value = ''
  } else {
    clearFocus()
  }
}

function goBackToList() {
  uni.navigateBack()
}

function carSeatPillClass(car: Car): string {
  if (car.is_locked) return 'locked'
  if (car.remaining_seats < 1) return 'full'
  return 'open'
}

function carSeatLabel(car: Car): string {
  if (car.is_locked) return '已锁车'
  if (car.remaining_seats < 1) return '已满座'
  return `余 ${car.remaining_seats} 座`
}

function getEffectiveRemainingForMe(car: Car): number {
  const mr = detail.value?.my_registration
  const isSame = Boolean(mr && mr.travel_mode === 'RIDE' && mr.car_id === car._id)
  const needDeduct =
    pageMode.value === 'pick_car' ? partySizeParam.value : mr?.party_size || 1
  const occ = isSame ? Math.max(0, car.occupied_seats - needDeduct) : car.occupied_seats
  return Math.max(0, car.total_passenger_seats - occ)
}

function isCarSelectableInPickMode(car: Car): boolean {
  const mr = detail.value?.my_registration
  const isSame = Boolean(mr && mr.travel_mode === 'RIDE' && mr.car_id === car._id)
  if (!isSame && car.is_locked) return false
  return getEffectiveRemainingForMe(car) >= partySizeParam.value
}

function pickCarModeBtnText(car: Car): string {
  const mr = detail.value?.my_registration
  const isSame = Boolean(mr && mr.travel_mode === 'RIDE' && mr.car_id === car._id)
  if (!isSame && car.is_locked) return '车主已锁车'
  if (getEffectiveRemainingForMe(car) < partySizeParam.value) {
    return `余座不足（需 ${partySizeParam.value} 座）`
  }
  return '选这辆车'
}

function isCarSelectableAsPassenger(car: Car): boolean {
  const mr = detail.value?.my_registration
  if (!mr) return false
  if (mr.car_id === car._id) return false
  if (car.is_locked) return false
  return car.remaining_seats >= mr.party_size
}

function passengerCarBtnText(car: Car): string {
  const mr = detail.value?.my_registration
  if (!mr) return '选这辆车'
  if (car.is_locked) return '车主已锁车'
  if (car.remaining_seats < mr.party_size) return `余座不足（需 ${mr.party_size} 座）`
  return mr.car_id ? '换到这辆车' : '选这辆车同行'
}

function isCarSelectableUnregistered(car: Car): boolean {
  return !car.is_locked && car.remaining_seats >= 1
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

function onProfileSaved(updated: UserProfile) {
  currentUser.value = updated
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

function confirmPickCarMode(car: Car) {
  if (!isCarSelectableInPickMode(car)) return
  const stops = getCarPickupStops(car)
  const chosenStopId =
    focusedStopId.value && stops.some((s) => s.stop_id === focusedStopId.value)
      ? focusedStopId.value
      : findNearestStopId(stops, myPickupLat.value, myPickupLng.value)
  uni.$emit('carpool-map:pick-car', { carId: car._id, stopId: chosenStopId })
  uni.navigateBack()
}

function onRegisterWithCar(car: Car) {
  if (!isCarSelectableUnregistered(car)) return
  const doEmit = () => {
    const stops = getCarPickupStops(car)
    const chosenStopId =
      focusedStopId.value && stops.some((s) => s.stop_id === focusedStopId.value)
        ? focusedStopId.value
        : stops[0]?.stop_id
    uni.$emit('carpool-map:register-with-car', { carId: car._id, stopId: chosenStopId })
    uni.navigateBack()
  }
  if (!requireProfile('报名前请先同步微信头像与昵称，方便队友和车主认出你。', doEmit)) return
  doEmit()
}

async function doSelectCarDirect(car: Car, stopId?: string | null) {
  const mr = detail.value?.my_registration
  if (!mr) return
  submitting.value = true
  try {
    detail.value = await api.selectCar(mr._id, car._id, stopId)
    uni.showToast({ title: '已选好上车点', icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '选座失败', icon: 'none' })
    await loadData(true)
  } finally {
    submitting.value = false
  }
}

async function onSelectCarDirect(car: Car) {
  const mr = detail.value?.my_registration
  if (!mr || !isCarSelectableAsPassenger(car)) return
  const run = () => {
    const stops = getCarPickupStops(car)
    if (stops.length <= 1) {
      doSelectCarDirect(car, stops[0]?.stop_id || null)
      return
    }
    const presetStop =
      focusedStopId.value && stops.some((s) => s.stop_id === focusedStopId.value)
        ? focusedStopId.value
        : findNearestStopId(stops, mr.pickup_lat, mr.pickup_lng)
    openStopPickerModal({
      title: '选择你的上车点',
      subtitle: `${car.driver_nickname} 的车有 ${stops.length} 个上车点`,
      stops,
      selectedStopId: presetStop,
      refLat: mr.pickup_lat,
      refLng: mr.pickup_lng,
      paxCounts: getPassengerCountByStop(car),
      confirmText: '选这站并上车',
      onConfirm: (stopId) => {
        doSelectCarDirect(car, stopId)
      },
    })
  }
  if (!requireProfile('选车前请先同步微信头像与昵称，方便车主认出你。', run)) return
  run()
}

function toggleSelectPassenger(p: Registration) {
  if (!canDriverPick.value || !myCar.value) return
  const idx = selectedPassengerIds.value.indexOf(p._id)
  if (idx >= 0) {
    selectedPassengerIds.value.splice(idx, 1)
    return
  }
  if (selectedSeatsSum.value + p.party_size > myCar.value.remaining_seats) {
    uni.showToast({
      title: `余座不足（剩余 ${myCar.value.remaining_seats} 座，已选占 ${selectedSeatsSum.value} 座）`,
      icon: 'none',
    })
    return
  }
  selectedPassengerIds.value.push(p._id)
}

function clearSelectedPassengers() {
  selectedPassengerIds.value = []
}

async function doQuickPickSingle(p: Registration, assignedStopId?: string | null) {
  if (!myCar.value) return
  submitting.value = true
  try {
    const assignments = assignedStopId ? { [p._id]: assignedStopId } : undefined
    detail.value = await api.driverPickPassengers(myCar.value._id, [p._id], assignments)
    clearFocus()
    uni.showToast({ title: `已接 ${p.user_nickname} 上车`, icon: 'success' })
  } catch (err: any) {
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
    await loadData(true)
  } finally {
    submitting.value = false
  }
}

async function onQuickPickSingle(p: Registration) {
  if (!myCar.value) return
  const stops = getCarPickupStops(myCar.value)
  if (stops.length <= 1) {
    await doQuickPickSingle(p, stops[0]?.stop_id || null)
    return
  }
  const nearestId = findNearestStopId(stops, p.pickup_lat, p.pickup_lng)
  openStopPickerModal({
    title: `安排 ${p.user_nickname} 的上车点`,
    subtitle: `已自动推荐离 TA 期望点（${p.pickup_point || '未知'}）最近的站点`,
    stops,
    selectedStopId: nearestId,
    refLat: p.pickup_lat,
    refLng: p.pickup_lng,
    paxCounts: getPassengerCountByStop(myCar.value),
    confirmText: '确认并接 TA 上车',
    onConfirm: (stopId) => {
      doQuickPickSingle(p, stopId)
    },
  })
}

async function onBatchPickPassengers() {
  if (!myCar.value || selectedPassengerIds.value.length === 0) return
  const stops = getCarPickupStops(myCar.value)
  const assignments: Record<string, string> = {}
  const summaryLines: string[] = []
  for (const p of selectedPassengers.value) {
    const sid = findNearestStopId(stops, p.pickup_lat, p.pickup_lng)
    assignments[p._id] = sid
    const st = stops.find((s) => s.stop_id === sid) || stops[0]
    summaryLines.push(`${p.user_nickname} → ${st.name}`)
  }

  const doBatch = async () => {
    if (!myCar.value) return
    const count = selectedPassengerIds.value.length
    submitting.value = true
    try {
      detail.value = await api.driverPickPassengers(
        myCar.value._id,
        selectedPassengerIds.value,
        assignments,
      )
      selectedPassengerIds.value = []
      clearFocus()
      uni.showToast({ title: `已接 ${count} 位队友上车`, icon: 'success' })
    } catch (err: any) {
      uni.showToast({ title: err.message || '批量接人失败', icon: 'none' })
      await loadData(true)
    } finally {
      submitting.value = false
    }
  }

  if (stops.length > 1) {
    uni.showModal({
      title: '确认批量接人分配',
      content: `已按最近距离自动分配上车点：\n${summaryLines.join('\n')}`,
      confirmText: '一键接上车',
      success: (res) => {
        if (res.confirm) doBatch()
      },
    })
    return
  }
  await doBatch()
}
</script>

<style lang="scss" scoped>
.map-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: $color-bg;
}

.map-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.native-map {
  width: 100%;
  height: 100%;
}

.top-overlay {
  position: absolute;
  top: 20rpx;
  left: 24rpx;
  right: 24rpx;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.filter-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 8rpx;
  border-radius: $radius-pill;
  background-color: rgba(255, 255, 255, 0.94);
  box-shadow: 0 8rpx 28rpx rgba(20, 26, 23, 0.12);
}

.filter-chip {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  height: 64rpx;
  border-radius: $radius-pill;
  font-size: 25rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.filter-chip.active {
  background-color: $color-primary;
  color: #f9f7f2;
}

.chip-count {
  font-size: 22rpx;
  opacity: 0.85;
}

.missing-tip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 22rpx;
  border-radius: $radius-pill;
  background-color: rgba(250, 239, 226, 0.95);
  border: 1rpx solid #ecd0aa;
}

.stop-chips-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 12rpx;
}

.stop-chip {
  padding: 6rpx 14rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  border: 1rpx solid $color-border;
  font-size: 21rpx;
  color: $color-text-secondary;
  font-weight: 600;
}

.stop-chip.active {
  background-color: $color-moss-light;
  border-color: $color-moss;
  color: $color-moss;
}

.missing-txt {
  font-size: 22rpx;
  color: #8f5316;
  font-weight: 600;
}

.missing-link {
  font-size: 22rpx;
  color: #1c5c47;
  font-weight: 700;
}

.fab-fit {
  position: absolute;
  right: 24rpx;
  bottom: calc(120rpx + constant(safe-area-inset-bottom));
  bottom: calc(120rpx + env(safe-area-inset-bottom));
  z-index: 20;
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  background-color: rgba(255, 255, 255, 0.95);
  box-shadow: 0 6rpx 22rpx rgba(20, 26, 23, 0.14);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.fab-raised {
  bottom: calc(350rpx + constant(safe-area-inset-bottom));
  bottom: calc(350rpx + env(safe-area-inset-bottom));
}

.fab-icon {
  font-size: 28rpx;
  color: $color-primary;
  line-height: 1;
}

.fab-txt {
  font-size: 18rpx;
  font-weight: 700;
  color: $color-text-secondary;
  margin-top: 2rpx;
}

.legend-strip {
  position: absolute;
  left: 24rpx;
  right: 24rpx;
  bottom: calc(36rpx + constant(safe-area-inset-bottom));
  bottom: calc(36rpx + env(safe-area-inset-bottom));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 16rpx 24rpx;
  border-radius: $radius-pill;
  background-color: rgba(255, 255, 255, 0.94);
  box-shadow: 0 8rpx 26rpx rgba(20, 26, 23, 0.12);
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: $color-text;
}

.lg-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
}

.dot-meeting {
  background-color: #141a17;
}

.dot-car {
  background-color: #1c5c47;
}

.dot-pax {
  background-color: #c97a2b;
}

.legend-hint {
  margin-left: auto;
  font-size: 20rpx;
  color: $color-text-muted;
}

.focus-card {
  position: absolute;
  left: 20rpx;
  right: 20rpx;
  bottom: calc(28rpx + constant(safe-area-inset-bottom));
  bottom: calc(28rpx + env(safe-area-inset-bottom));
  z-index: 25;
  background-color: #ffffff;
  border-radius: 28rpx;
  padding: 24rpx 24rpx 22rpx;
  box-shadow: 0 12rpx 36rpx rgba(20, 26, 23, 0.16);
}

.focus-card.above-batch {
  bottom: calc(156rpx + constant(safe-area-inset-bottom));
  bottom: calc(156rpx + env(safe-area-inset-bottom));
}

.focus-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.focus-driver {
  display: flex;
  align-items: center;
  gap: 16rpx;
  flex: 1;
  min-width: 0;
}

.f-avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.f-placeholder {
  background-color: #e6f2ec;
  color: #1c5c47;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 800;
}

.f-placeholder.pax-bg {
  background-color: #faefe2;
  color: #a8621e;
}

.f-meta {
  flex: 1;
  min-width: 0;
}

.f-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.f-title {
  font-size: 29rpx;
  font-weight: 800;
  color: $color-text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-tag {
  font-size: 20rpx;
  font-weight: 700;
  padding: 3rpx 12rpx;
  border-radius: $radius-pill;
  flex-shrink: 0;
}

.mini-tag.me {
  background-color: #e6f2ec;
  color: #1c5c47;
}

.mini-tag.pax {
  background-color: #faefe2;
  color: #a8621e;
}

.f-sub {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seat-pill {
  padding: 8rpx 18rpx;
  border-radius: $radius-pill;
  font-size: 22rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.seat-pill.open {
  background-color: #e6f2ec;
  color: #1c5c47;
}

.seat-pill.full,
.seat-pill.locked {
  background-color: #eef1ef;
  color: #6b7872;
}

.close-x {
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  background-color: $color-bg;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32rpx;
  color: $color-text-secondary;
  flex-shrink: 0;
}

.dist-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx;
  margin-top: 16rpx;
}

.dist-chip {
  font-size: 21rpx;
  font-weight: 600;
  color: #1c5c47;
  background-color: #eef5f2;
  padding: 5rpx 14rpx;
  border-radius: $radius-pill;
}

.dist-chip.amber {
  color: #9e5b16;
  background-color: #faefe2;
}

.car-note-inline {
  font-size: 22rpx;
  color: $color-text-secondary;
}

.focus-actions {
  display: flex;
  align-items: center;
  gap: 14rpx;
  margin-top: 20rpx;
}

.close-card-btn {
  height: 82rpx;
  line-height: 82rpx;
  padding: 0 28rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  color: $color-text-secondary;
  font-size: 25rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.action-main {
  flex: 1;
  height: 82rpx;
  line-height: 82rpx;
  font-size: 27rpx;
  margin: 0;
}

.action-main.is-onboard {
  background-color: #1c5c47;
  opacity: 0.88;
}

.action-sub {
  flex: 1;
  height: 82rpx;
  line-height: 80rpx;
  font-size: 25rpx;
  margin: 0;
  padding: 0 18rpx;
}

.action-sub.is-selected {
  background-color: #faefe2;
  color: #9e5b16;
  border-color: #e4b57c;
}

.info-pill-btn {
  flex: 1;
  height: 76rpx;
  line-height: 76rpx;
  text-align: center;
  border-radius: $radius-pill;
  background-color: #f4f2ec;
  font-size: 24rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.batch-bar {
  position: absolute;
  left: 20rpx;
  right: 20rpx;
  bottom: calc(28rpx + constant(safe-area-inset-bottom));
  bottom: calc(28rpx + env(safe-area-inset-bottom));
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 18rpx 22rpx;
  border-radius: $radius-pill;
  background-color: #141a17;
  box-shadow: 0 12rpx 34rpx rgba(20, 26, 23, 0.28);
}

.batch-info {
  display: flex;
  flex-direction: column;
  padding-left: 8rpx;
}

.batch-count {
  font-size: 26rpx;
  font-weight: 800;
  color: #ffffff;
}

.batch-seats {
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.72);
}

.batch-btns {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.batch-clear {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.72);
  font-weight: 600;
}

.batch-submit {
  background-color: #c97a2b;
  color: #ffffff;
  height: 74rpx;
  line-height: 74rpx;
  padding: 0 28rpx;
  font-size: 25rpx;
  font-weight: 700;
  margin: 0;
}
</style>
