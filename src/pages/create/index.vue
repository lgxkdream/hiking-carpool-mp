<template>
  <view class="page">
    <NavBar :title="mode === 'edit' ? '编辑行程' : mode === 'clone' ? '复用历史行程' : '发起同行行程'" :show-back="true" />
    <view class="form-wrap">
      <!-- 复用模板提示条 -->
      <view v-if="mode === 'clone' && clonedFromTitle" class="clone-banner">
        <text class="clone-banner-ico">↺</text>
        <text class="clone-banner-txt">
          已复用路线模板「{{ clonedFromTitle }}」，请核对行程标题并重选出发日期与群码
        </text>
      </view>

      <!-- 01 基本信息 -->
      <view class="card block">
        <view class="block-head">
          <text class="block-num">01</text>
          <text class="block-title">基本信息与封面</text>
        </view>

      <!-- 行程封面选择器（与两步路轨迹截图分离） -->
      <view class="field">
        <view class="cover-label-row">
          <text class="label no-mb">行程封面</text>
          <text class="cover-mode-tip">{{ coverModeTip }}</text>
        </view>

        <view class="cover-preview">
          <image class="cover-preview-img" :src="previewCoverSrc" mode="aspectFill" />
          <view class="cover-preview-scrim" />
          <view class="cover-preview-meta">
            <text class="preview-title">{{ form.title || '荒野拾光同行' }}</text>
            <text class="preview-sub">{{ DIFFICULTY_LABELS[form.difficulty] }} · 实时预览效果</text>
          </view>
        </view>

        <scroll-view scroll-x class="cover-strip">
          <view class="cover-strip-inner">
            <!-- 自动按难度匹配 -->
            <view
              class="cover-option"
              :class="!form.cover_image ? 'is-selected' : ''"
              @click="form.cover_image = ''"
            >
              <view class="cover-opt-auto">
                <text class="auto-icon">✦</text>
                <text class="auto-txt">自动</text>
              </view>
              <text class="cover-opt-label">按难度</text>
            </view>

            <!-- 4张预设风景图 -->
            <view
              v-for="preset in PRESET_COVERS"
              :key="preset.key"
              class="cover-option"
              :class="form.cover_image === preset.key ? 'is-selected' : ''"
              @click="form.cover_image = preset.key"
            >
              <view class="cover-opt-thumb-wrap">
                <image class="cover-opt-thumb" :src="preset.imagePath" mode="aspectFill" />
                <view v-if="form.cover_image === preset.key" class="selected-check">✓</view>
              </view>
              <text class="cover-opt-label">{{ preset.label }}</text>
            </view>

            <!-- 自定义上传 -->
            <view
              class="cover-option"
              :class="isCustomCover ? 'is-selected' : ''"
              @click="onChooseCustomCover"
            >
              <view class="cover-opt-thumb-wrap">
                <image
                  v-if="isCustomCover"
                  class="cover-opt-thumb"
                  :src="displayImage(form.cover_image || '')"
                  mode="aspectFill"
                />
                <view v-else class="cover-opt-upload">
                  <text class="upload-plus">+</text>
                </view>
                <view v-if="isCustomCover" class="selected-check">✓</view>
              </view>
              <text class="cover-opt-label">{{ isCustomCover ? '换一张' : '自定义' }}</text>
            </view>
          </view>
        </scroll-view>
      </view>

      <view class="field">
        <text class="label required">行程标题</text>
        <input
          v-model="form.title"
          class="input"
          maxlength="30"
          placeholder="例如：周六香山大环线拉练"
        />
      </view>

      <view class="field">
        <text class="label required">出发日期与集合时间</text>
        <view class="dt-row">
          <view
            class="picker-box date-trigger"
            :class="isStartWeekend ? 'is-weekend' : ''"
            @click="calendarTarget = 'start'"
          >
            <text>{{ formatDateWithWeekday(startDate) }}</text>
            <text class="cal-ico">📅</text>
          </view>
          <picker mode="time" :value="startTime" @change="onStartTimeChange">
            <view class="picker-box time">{{ startTime }}</view>
          </picker>
        </view>
      </view>

      <view class="field">
        <text class="label required">集合地点</text>
        <view class="loc-row">
          <input
            v-model="form.meeting_point_name"
            class="input loc-input"
            maxlength="60"
            placeholder="输入或点右侧地图选点"
          />
          <button class="map-btn" @click="onChooseLocation">地图选点</button>
        </view>
        <text v-if="form.meeting_address" class="hint">{{ form.meeting_address }}</text>
      </view>

      <view class="field">
        <view class="switch-row">
          <text class="label no-mb">人数上限</text>
          <view class="unlimited-toggle" @click="unlimited = !unlimited">
            <view class="mini-check" :class="unlimited ? 'checked' : ''">
              <text v-if="unlimited" class="check-txt">✓</text>
            </view>
            <text class="unlimited-txt">不限人数</text>
          </view>
        </view>
        <input
          v-if="!unlimited"
          v-model="maxParticipantsText"
          class="input mt-12"
          type="number"
          placeholder="如：12"
        />
      </view>

      <view class="field">
        <text class="label required">报名截止时间</text>
        <view class="dt-row">
          <view
            class="picker-box date-trigger"
            :class="isDeadlineWeekend ? 'is-weekend' : ''"
            @click="calendarTarget = 'deadline'"
          >
            <text>{{ formatDateWithWeekday(deadlineDate) }}</text>
            <text class="cal-ico">📅</text>
          </view>
          <picker mode="time" :value="deadlineTime" @change="onDeadlineTimeChange">
            <view class="picker-box time">{{ deadlineTime }}</view>
          </picker>
        </view>
        <text class="hint">截止前队友可自由取消或换车；默认设为出发前 12 小时。</text>
      </view>

      <view class="field no-mb">
        <text class="label">行程群二维码（选填）</text>
        <view v-if="form.group_qrcode" class="qr-preview-row">
          <view class="qr-thumb-wrap">
            <image
              class="qr-thumb"
              :src="displayImage(form.group_qrcode)"
              mode="aspectFill"
              @click="previewGroupQrcode"
            />
            <view class="del-badge" @click.stop="form.group_qrcode = ''">×</view>
          </view>
          <view class="qr-meta">
            <text class="qr-meta-title">已上传行程微信群二维码</text>
            <text class="qr-meta-sub">点击图片可预览放大，点右上角 × 移除</text>
            <button class="qr-replace-btn" @click="onChooseGroupQrcode">更换二维码</button>
          </view>
        </view>
        <view v-else class="qr-upload-box" @click="onChooseGroupQrcode">
          <text class="qr-upload-plus">+</text>
          <view class="qr-upload-texts">
            <text class="qr-upload-title">上传行程微信群二维码</text>
            <text class="qr-upload-sub">仅已确认报名队友与发起人可见，支持长按识别进群</text>
          </view>
        </view>
        <text class="hint">微信群码 7 天有效，过期后可在编辑页随时更换；复用历史行程时不带入旧群码。</text>
      </view>
    </view>

    <!-- 02 轨迹引用（两步路 / 六只脚轻引用） -->
    <view class="card block">
      <view class="block-head">
        <text class="block-num">02</text>
        <text class="block-title">轨迹引用（两步路 / 六只脚）</text>
      </view>

      <view class="field">
        <text class="label required">轨迹平台</text>
        <view class="pill-group">
          <view
            v-for="p in platforms"
            :key="p"
            class="pill-item"
            :class="form.track_platform === p ? 'pill-active' : ''"
            @click="form.track_platform = p"
          >
            {{ TRACK_PLATFORM_LABELS[p] }}
          </view>
        </view>
      </view>

      <view class="field">
        <text class="label">轨迹链接或编号（选填）</text>
        <input
          v-model="form.track_ref"
          class="input"
          maxlength="300"
          placeholder="粘贴两步路/六只脚分享链接或轨迹ID，详情页可一键复制"
        />
      </view>

      <view class="metric-grid">
        <view class="metric-field">
          <text class="sub-label">里程 (km)</text>
          <input v-model="distanceText" class="input" type="digit" placeholder="12.5" />
        </view>
        <view class="metric-field">
          <text class="sub-label">爬升 (m)</text>
          <input v-model="elevationText" class="input" type="number" placeholder="800" />
        </view>
        <view class="metric-field">
          <text class="sub-label">预计耗时 (h)</text>
          <input v-model="durationText" class="input" type="digit" placeholder="5.0" />
        </view>
      </view>

      <view class="field mt-20">
        <text class="label">难度评级</text>
        <view class="pill-group">
          <view
            v-for="d in difficulties"
            :key="d"
            class="pill-item"
            :class="form.difficulty === d ? 'pill-active' : ''"
            @click="form.difficulty = d"
          >
            {{ DIFFICULTY_LABELS[d] }}
          </view>
        </view>
      </view>

      <view class="field no-mb">
        <text class="label">路线截图（两步路/六只脚路线图，仅展示在详情页轨迹区，最多 3 张）</text>
        <view class="img-grid">
          <view v-for="(img, idx) in form.track_images" :key="img + idx" class="img-cell">
            <image class="thumb" :src="displayImage(img)" mode="aspectFill" @click="previewImage(img)" />
            <view class="del-badge" @click.stop="removeImage(idx)">×</view>
          </view>
          <view v-if="form.track_images.length < 3" class="img-add" @click="onAddImage">
            <text class="add-plus">+</text>
            <text class="add-txt">添加截图</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 03 规则与补充说明 -->
    <view class="card block">
      <view class="block-head">
        <text class="block-num">03</text>
        <text class="block-title">规则与说明</text>
      </view>

      <view class="switch-row mb-20">
        <view class="switch-meta">
          <text class="label no-mb">需要发起人审核</text>
          <text class="hint">高难度路线建议开启，审核通过后再占名额与选车位</text>
        </view>
        <switch
          :checked="form.need_approval"
          color="#141A17"
          @change="onApprovalChange"
        />
      </view>

      <view class="field">
        <text class="label">行程与装备说明（选填）</text>
        <textarea
          v-model="form.description"
          class="textarea"
          maxlength="800"
          placeholder="如：必备登山杖、头灯、2L饮水；油费过路费车内线下AA"
        />
      </view>

      <view class="field no-mb">
        <text class="label">补充免责说明（选填）</text>
        <textarea
          v-model="form.extra_disclaimer"
          class="textarea short"
          maxlength="400"
          placeholder="将附加在标准《户外 AA 活动免责声明》下方展示"
        />
      </view>
    </view>

    <!-- 04 发起人报名与出行（发布时可选是否同时报名） -->
    <view v-if="mode !== 'edit'" class="card block">
      <view class="block-head between">
        <view class="block-head-left">
          <text class="block-num">04</text>
          <text class="block-title">我的报名与出行</text>
        </view>
        <switch
          :checked="creatorJoinSelf"
          color="#141A17"
          @change="onCreatorJoinChange"
        />
      </view>
      <text class="hint no-mt" :class="creatorJoinSelf ? 'mb-20' : 'no-mb'">
        {{
          creatorJoinSelf
            ? '发布后自动为你报名并计入人数，后续可在详情页随时修改。'
            : '本次仅发布行程，暂不为自己报名（后续可在详情页随时报名）。'
        }}
      </text>

      <template v-if="creatorJoinSelf">
      <view class="field">
        <view class="switch-row">
          <text class="label no-mb">我的报名人数（本人 + 同伴）</text>
          <view class="stepper">
            <button
              class="step-btn"
              :disabled="creatorReg.party_size <= 1"
              @click="creatorReg.party_size = Math.max(1, creatorReg.party_size - 1)"
            >
              -
            </button>
            <text class="step-val">{{ creatorReg.party_size }} 人</text>
            <button
              class="step-btn"
              :disabled="creatorReg.party_size >= 10"
              @click="creatorReg.party_size = Math.min(10, creatorReg.party_size + 1)"
            >
              +
            </button>
          </view>
        </view>
        <input
          v-if="creatorReg.party_size > 1"
          v-model="creatorReg.companions_note"
          class="input mt-12"
          maxlength="40"
          placeholder="同伴简短备注（选填，如：家属、朋友小周）"
        />
        <text v-if="creatorReg.party_size > 1" class="hint">
          同伴将与你作为一个整体占用名额和同一辆车的连续座位。
        </text>
      </view>

      <view class="field">
        <text class="label required">我的出行方式</text>
        <view class="mode-grid">
          <view
            v-for="m in travelModes"
            :key="m"
            class="mode-card"
            :class="creatorReg.travel_mode === m ? 'mode-active' : ''"
            @click="creatorReg.travel_mode = m"
          >
            <view class="mode-top">
              <text class="mode-icon">{{ travelModeIcons[m] }}</text>
              <view v-if="creatorReg.travel_mode === m" class="mode-check">
                <text class="mode-check-txt">✓</text>
              </view>
            </view>
            <text class="mode-title">{{ TRAVEL_MODE_LABELS[m] }}</text>
            <text class="mode-desc">{{ TRAVEL_MODE_DESC[m] }}</text>
          </view>
        </view>
      </view>

      <!-- 自驾可拼车字段 -->
      <view v-if="creatorReg.travel_mode === 'DRIVE_SHARE'" class="dynamic-box mb-20">
        <view class="switch-row mb-16">
          <text class="sub-label no-mb">可载乘客座位数（不含你及同行同伴）</text>
          <view class="stepper">
            <button
              class="step-btn"
              :disabled="(creatorReg.total_passenger_seats || 3) <= 1"
              @click="creatorReg.total_passenger_seats = Math.max(1, (creatorReg.total_passenger_seats || 3) - 1)"
            >
              -
            </button>
            <text class="step-val">{{ creatorReg.total_passenger_seats || 3 }} 座</text>
            <button
              class="step-btn"
              :disabled="(creatorReg.total_passenger_seats || 3) >= 8"
              @click="creatorReg.total_passenger_seats = Math.min(8, (creatorReg.total_passenger_seats || 3) + 1)"
            >
              +
            </button>
          </view>
        </view>
        <PickupStopsEditor
          v-model="pickupStops"
          :reference-lat="form.meeting_lat || undefined"
          :reference-lng="form.meeting_lng || undefined"
        />
        <text class="sub-label mt-16">车辆备注（选填）</text>
        <input
          v-model="creatorReg.car_note"
          class="input"
          maxlength="100"
          placeholder="如：SUV后备箱大，油费过路费车内线下AA，不抽烟"
        />
      </view>

      <!-- 搭车字段 -->
      <view v-if="creatorReg.travel_mode === 'RIDE'" class="dynamic-box mb-20">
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
          v-model="creatorReg.pickup_point"
          class="input mb-8"
          maxlength="50"
          placeholder="选点后自动填入，可补充如：A 口"
        />
        <text class="privacy-hint">建议选附近地铁站或商圈，保护住址隐私</text>
      </view>

      <view class="field no-mb">
        <text class="label">报名备注（选填）</text>
        <input
          v-model="creatorReg.remark"
          class="input"
          maxlength="160"
          placeholder="如：体能/配速、装备情况、是否带狗等"
        />
      </view>

      <view class="publish-disclaimer">
        <text>发布即默认同意</text>
        <text class="disclaimer-link" @click="showDisclaimer = true">《户外 AA 活动免责声明》</text>
      </view>
      </template>
    </view>

    <!-- 发布后直接转发到群开关 -->
    <view v-if="mode !== 'edit'" class="card block compact-block">
      <view class="switch-row">
        <view class="switch-meta">
          <text class="label no-mb">发布后直接转发到微信群</text>
          <text class="hint">开启后发布成功将弹出转发卡片，一键发群并自动复制接龙</text>
        </view>
        <switch
          :checked="shareAfterPublish"
          color="#141A17"
          @change="onShareAfterPublishChange"
        />
      </view>
    </view>

    </view>

    <view class="submit-wrap">
      <button
        class="btn-primary submit-btn"
        :loading="submitting"
        :disabled="submitting"
        @click="onSubmit"
      >
        {{ mode === 'edit' ? '保存行程修改' : creatorJoinSelf ? '发布并自动报名' : '发布同行行程' }}
      </button>
    </view>

    <DisclaimerModal
      :visible="showDisclaimer"
      :extra-disclaimer="form.extra_disclaimer"
      @close="showDisclaimer = false"
    />

    <DateCalendarModal
      :visible="calendarTarget !== null"
      :value="calendarTarget === 'deadline' ? deadlineDate : startDate"
      :title="calendarTarget === 'deadline' ? '选择报名截止日期' : '选择出发日期'"
      @close="calendarTarget = null"
      @select="onCalendarSelect"
    />

    <ProfileModal
      :visible="showProfile"
      :user="currentUser"
      reason-tip="发起或编辑行程前请先同步微信头像与昵称，方便队友认出你。"
      @close="showProfile = false"
      @saved="onProfileSaved"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '@/api'
import DateCalendarModal from '@/components/DateCalendarModal.vue'
import DisclaimerModal from '@/components/DisclaimerModal.vue'
import NavBar from '@/components/NavBar.vue'
import PickupStopsEditor from '@/components/PickupStopsEditor.vue'
import ProfileModal from '@/components/ProfileModal.vue'
import {
  ActivityPayload,
  CarPickupStop,
  CreatorRegistrationPayload,
  DifficultyLevel,
  DIFFICULTY_LABELS,
  PRESET_COVERS,
  resolveCoverImage,
  TrackPlatform,
  TRACK_PLATFORM_LABELS,
  TravelMode,
  TRAVEL_MODE_DESC,
  TRAVEL_MODE_LABELS,
  UserProfile,
} from '@/types/hiking'
import { createPickupStopDraft } from '@/utils/carStops'
import { normalizeCloudImageUrl } from '@/utils/cloudUrl'
import {
  formatDateInput,
  formatDateWithWeekday,
  formatTimeInput,
  isWeekendDate,
  parseDateTimeInputs,
} from '@/utils/format'
import { isValidCoord } from '@/utils/geo'
import { isProfileComplete } from '@/utils/profile'

const platforms: TrackPlatform[] = ['2BULU', 'FOOOOOOT', 'OTHER']
const difficulties: DifficultyLevel[] = ['EASY', 'BEGINNER', 'INTERMEDIATE', 'HARD']
const travelModes: TravelMode[] = ['DRIVE_SHARE', 'DRIVE_SOLO', 'RIDE', 'SELF']
const travelModeIcons: Record<TravelMode, string> = {
  DRIVE_SHARE: '🚗',
  DRIVE_SOLO: '🚙',
  RIDE: '🙋',
  SELF: '🚇',
}

const showDisclaimer = ref(false)
const showProfile = ref(false)
const currentUser = ref<UserProfile | null>(null)
const calendarTarget = ref<'start' | 'deadline' | null>(null)
let submitAfterProfile = false

const pickupStops = ref<CarPickupStop[]>([createPickupStopDraft()])

const creatorReg = reactive<CreatorRegistrationPayload>({
  party_size: 1,
  companions_note: '',
  travel_mode: 'DRIVE_SHARE',
  pickup_point: '',
  pickup_lat: 0,
  pickup_lng: 0,
  remark: '',
  total_passenger_seats: 3,
  departure_area: '',
  departure_lat: 0,
  departure_lng: 0,
  departure_time: '',
  car_note: '',
})

const hasPickupCoord = computed(() =>
  isValidCoord(creatorReg.pickup_lat, creatorReg.pickup_lng),
)
const isStartWeekend = computed(() => isWeekendDate(startDate.value))
const isDeadlineWeekend = computed(() => isWeekendDate(deadlineDate.value))

function onProfileSaved(updated: UserProfile) {
  currentUser.value = updated
  showProfile.value = false
  if (submitAfterProfile) {
    submitAfterProfile = false
    onSubmit()
  }
}

function onChoosePickupLocation() {
  uni.chooseLocation({
    latitude: hasPickupCoord.value ? creatorReg.pickup_lat : undefined,
    longitude: hasPickupCoord.value ? creatorReg.pickup_lng : undefined,
    success: (res) => {
      creatorReg.pickup_point = (res.name || res.address || '').slice(0, 50)
      creatorReg.pickup_lat = res.latitude || 0
      creatorReg.pickup_lng = res.longitude || 0
    },
    fail: (err) => {
      if (!String(err?.errMsg || '').includes('cancel')) {
        uni.showToast({ title: '未能打开地图选点，请检查定位权限', icon: 'none' })
      }
    },
  })
}

const mode = ref<'create' | 'edit' | 'clone'>('create')
const targetId = ref('')
const clonedFromTitle = ref('')
const creatorJoinSelf = ref(true)
const shareAfterPublish = ref(true)
const submitting = ref(false)
const unlimited = ref(false)

function onCreatorJoinChange(e: any) {
  creatorJoinSelf.value = Boolean(e?.detail?.value)
}

function onShareAfterPublishChange(e: any) {
  shareAfterPublish.value = Boolean(e?.detail?.value)
}

const defaultStart = new Date(Date.now() + 2 * 24 * 3600 * 1000)
defaultStart.setHours(7, 30, 0, 0)
const defaultDeadline = new Date(defaultStart.getTime() - 12 * 3600 * 1000)

const startDate = ref(formatDateInput(defaultStart.getTime()))
const startTime = ref(formatTimeInput(defaultStart.getTime()))
const deadlineDate = ref(formatDateInput(defaultDeadline.getTime()))
const deadlineTime = ref(formatTimeInput(defaultDeadline.getTime()))

const maxParticipantsText = ref('12')
const distanceText = ref('')
const elevationText = ref('')
const durationText = ref('')

const form = reactive<ActivityPayload>({
  title: '',
  start_time: defaultStart.getTime(),
  deadline_time: defaultDeadline.getTime(),
  meeting_point_name: '',
  meeting_address: '',
  meeting_lat: 0,
  meeting_lng: 0,
  max_participants: 12,
  need_approval: false,
  track_platform: '2BULU',
  track_ref: '',
  distance_km: 0,
  elevation_m: 0,
  duration_h: 0,
  difficulty: 'BEGINNER',
  cover_image: '',
  group_qrcode: '',
  track_images: [],
  description: '',
  extra_disclaimer: '',
})

onLoad(async (options) => {
  api
    .ensureSession()
    .then((u) => {
      currentUser.value = u
    })
    .catch(() => {})
  const incomingMode = options?.mode
  const id = options?.id ? decodeURIComponent(options.id) : ''
  if ((incomingMode === 'edit' || incomingMode === 'clone') && id) {
    mode.value = incomingMode
    targetId.value = id
    uni.setNavigationBarTitle({
      title: incomingMode === 'edit' ? '编辑行程' : '复用历史行程',
    })
    try {
      const detail = await api.getActivityDetail(id)
      const a = detail.activity
      if (incomingMode === 'clone') {
        clonedFromTitle.value = a.title
        form.title = a.title
        form.group_qrcode = ''
      } else {
        clonedFromTitle.value = ''
        form.title = a.title
        form.group_qrcode = a.group_qrcode || ''
      }
      form.meeting_point_name = a.meeting_point_name
      form.meeting_address = a.meeting_address
      form.meeting_lat = a.meeting_lat
      form.meeting_lng = a.meeting_lng
      form.need_approval = a.need_approval
      form.track_platform = a.track_platform
      form.track_ref = a.track_ref
      form.difficulty = a.difficulty
      form.cover_image = a.cover_image || ''
      form.track_images = [...(a.track_images || [])]
      form.description = a.description
      form.extra_disclaimer = a.extra_disclaimer
      unlimited.value = a.max_participants === 0
      maxParticipantsText.value = a.max_participants > 0 ? String(a.max_participants) : '12'
      distanceText.value = a.distance_km > 0 ? String(a.distance_km) : ''
      elevationText.value = a.elevation_m > 0 ? String(a.elevation_m) : ''
      durationText.value = a.duration_h > 0 ? String(a.duration_h) : ''
      if (incomingMode === 'edit') {
        startDate.value = formatDateInput(a.start_time)
        startTime.value = formatTimeInput(a.start_time)
        deadlineDate.value = formatDateInput(a.deadline_time)
        deadlineTime.value = formatTimeInput(a.deadline_time)
      }
    } catch (err: any) {
      uni.showToast({ title: err.message || '读取行程失败', icon: 'none' })
    }
  }
})

function syncDefaultDeadline() {
  const startTs = parseDateTimeInputs(startDate.value, startTime.value)
  const dlTs = startTs - 12 * 3600 * 1000
  deadlineDate.value = formatDateInput(dlTs)
  deadlineTime.value = formatTimeInput(dlTs)
}

function onCalendarSelect(dateStr: string) {
  if (calendarTarget.value === 'start') {
    startDate.value = dateStr
    const startTs = parseDateTimeInputs(startDate.value, startTime.value)
    const dlTs = parseDateTimeInputs(deadlineDate.value, deadlineTime.value)
    if (mode.value !== 'edit' || dlTs > startTs) syncDefaultDeadline()
  } else if (calendarTarget.value === 'deadline') {
    deadlineDate.value = dateStr
  }
  calendarTarget.value = null
}

function onStartTimeChange(e: any) {
  startTime.value = e.detail.value
  if (mode.value !== 'edit') syncDefaultDeadline()
}

function onDeadlineTimeChange(e: any) {
  deadlineTime.value = e.detail.value
}

function onApprovalChange(e: any) {
  form.need_approval = Boolean(e.detail.value)
}

function onChooseLocation() {
  uni.chooseLocation({
    success: (res) => {
      form.meeting_point_name = res.name || res.address || ''
      form.meeting_address = res.address || ''
      form.meeting_lat = res.latitude || 0
      form.meeting_lng = res.longitude || 0
    },
    fail: () => {
      uni.showToast({ title: '你也可以直接手动输入集合地点', icon: 'none' })
    },
  })
}

const previewUrlMap = reactive<Record<string, string>>({})

function displayImage(idOrUrl: string): string {
  return normalizeCloudImageUrl(previewUrlMap[idOrUrl] || idOrUrl)
}

const previewCoverSrc = computed(() =>
  displayImage(
    resolveCoverImage({ cover_image: form.cover_image, difficulty: form.difficulty }),
  ),
)

const isCustomCover = computed(
  () => Boolean(form.cover_image) && !String(form.cover_image).startsWith('preset:'),
)

const coverModeTip = computed(() => {
  if (!form.cover_image) return '随难度自动切换'
  const preset = PRESET_COVERS.find((p) => p.key === form.cover_image)
  if (preset) return `预设：${preset.label}`
  return '自定义实拍封面'
})

function onChooseGroupQrcode() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: async (res) => {
      const path = res.tempFilePaths?.[0]
      if (!path) return
      uni.showLoading({ title: '上传群码中...' })
      try {
        const uploaded = await api.uploadImage(path, 'qrcodes')
        previewUrlMap[uploaded.fileID] = uploaded.url
        form.group_qrcode = uploaded.fileID
      } catch (err: any) {
        uni.showToast({ title: err.message || '群二维码上传失败', icon: 'none' })
      } finally {
        uni.hideLoading()
      }
    },
  })
}

function previewGroupQrcode() {
  if (!form.group_qrcode) return
  const src = displayImage(form.group_qrcode)
  uni.previewImage({
    current: src,
    urls: [src],
  })
}

function onChooseCustomCover() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: async (res) => {
      const path = res.tempFilePaths?.[0]
      if (!path) return
      uni.showLoading({ title: '上传封面中...' })
      try {
        const uploaded = await api.uploadImage(path, 'tracks')
        previewUrlMap[uploaded.fileID] = uploaded.url
        form.cover_image = uploaded.fileID
      } catch (err: any) {
        uni.showToast({ title: err.message || '封面上传失败', icon: 'none' })
      } finally {
        uni.hideLoading()
      }
    },
  })
}

async function onAddImage() {
  const remain = 3 - form.track_images.length
  if (remain <= 0) return
  uni.chooseImage({
    count: remain,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: async (res) => {
      uni.showLoading({ title: '上传截图中...' })
      try {
        for (const path of res.tempFilePaths) {
          const uploaded = await api.uploadImage(path, 'tracks')
          previewUrlMap[uploaded.fileID] = uploaded.url
          form.track_images.push(uploaded.fileID)
        }
      } catch (err: any) {
        uni.showToast({ title: err.message || '图片上传失败', icon: 'none' })
      } finally {
        uni.hideLoading()
      }
    },
  })
}

function removeImage(idx: number) {
  form.track_images.splice(idx, 1)
}

function previewImage(current: string) {
  uni.previewImage({
    current: displayImage(current),
    urls: form.track_images.map(displayImage),
  })
}

async function onSubmit() {
  if (!currentUser.value) {
    try {
      currentUser.value = await api.ensureSession()
    } catch {
      // ignore
    }
  }
  if (!isProfileComplete(currentUser.value)) {
    submitAfterProfile = true
    showProfile.value = true
    return
  }

  if (!form.title.trim()) {
    uni.showToast({ title: '请填写行程标题', icon: 'none' })
    return
  }
  if (!form.meeting_point_name.trim()) {
    uni.showToast({ title: '请填写或选择集合地点', icon: 'none' })
    return
  }

  const startTs = parseDateTimeInputs(startDate.value, startTime.value)
  const deadlineTs = parseDateTimeInputs(deadlineDate.value, deadlineTime.value)
  if (deadlineTs > startTs) {
    uni.showToast({ title: '报名截止时间不能晚于集合时间', icon: 'none' })
    return
  }

  const maxCap = unlimited.value ? 0 : Math.floor(Number(maxParticipantsText.value || 0))
  if (!unlimited.value && (!Number.isFinite(maxCap) || maxCap < 1)) {
    uni.showToast({ title: '请填写有效的人数上限', icon: 'none' })
    return
  }

  let creatorRegPayload: CreatorRegistrationPayload | undefined
  if (mode.value !== 'edit' && creatorJoinSelf.value) {
    if (maxCap > 0 && creatorReg.party_size > maxCap) {
      uni.showToast({
        title: `我的报名人数（${creatorReg.party_size}人）不能超过人数上限`,
        icon: 'none',
      })
      return
    }
    if (creatorReg.travel_mode === 'DRIVE_SHARE') {
      for (let i = 0; i < pickupStops.value.length; i += 1) {
        const stop = pickupStops.value[i]
        if (!stop.name.trim()) {
          uni.showToast({ title: `请填写第 ${i + 1} 个上车点名称`, icon: 'none' })
          return
        }
        if (!isValidCoord(stop.lat, stop.lng)) {
          uni.showToast({ title: `请在地图上选择第 ${i + 1} 个上车点位置`, icon: 'none' })
          return
        }
      }
    }
    if (creatorReg.travel_mode === 'RIDE') {
      if (!(creatorReg.pickup_point || '').trim()) {
        uni.showToast({ title: '请填写你的期望上车点', icon: 'none' })
        return
      }
      if (!hasPickupCoord.value) {
        uni.showToast({ title: '请在地图上选择期望上车位置', icon: 'none' })
        return
      }
    }
    const cleanStops =
      creatorReg.travel_mode === 'DRIVE_SHARE'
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
    creatorRegPayload = {
      party_size: creatorReg.party_size,
      companions_note: creatorReg.party_size > 1 ? (creatorReg.companions_note || '').trim() : '',
      travel_mode: creatorReg.travel_mode,
      pickup_point: creatorReg.travel_mode === 'RIDE' ? (creatorReg.pickup_point || '').trim() : '',
      pickup_lat: creatorReg.travel_mode === 'RIDE' ? creatorReg.pickup_lat || 0 : 0,
      pickup_lng: creatorReg.travel_mode === 'RIDE' ? creatorReg.pickup_lng || 0 : 0,
      remark: (creatorReg.remark || '').trim(),
      total_passenger_seats:
        creatorReg.travel_mode === 'DRIVE_SHARE' ? creatorReg.total_passenger_seats || 3 : undefined,
      departure_area: firstStop?.name,
      departure_lat: firstStop?.lat,
      departure_lng: firstStop?.lng,
      departure_time: firstStop?.pickup_time,
      pickup_stops: cleanStops,
      car_note:
        creatorReg.travel_mode === 'DRIVE_SHARE' ? (creatorReg.car_note || '').trim() : undefined,
    }
  }

  const payload: ActivityPayload = {
    ...form,
    title: form.title.trim(),
    meeting_point_name: form.meeting_point_name.trim(),
    start_time: startTs,
    deadline_time: deadlineTs,
    max_participants: maxCap,
    distance_km: Number(distanceText.value || 0) || 0,
    elevation_m: Math.floor(Number(elevationText.value || 0) || 0),
    duration_h: Number(durationText.value || 0) || 0,
    track_ref: form.track_ref.trim(),
    group_qrcode: (form.group_qrcode || '').trim(),
    description: form.description.trim(),
    extra_disclaimer: form.extra_disclaimer.trim(),
    creator_registration: creatorRegPayload,
  }

  submitting.value = true
  try {
    if (mode.value === 'edit' && targetId.value) {
      await api.updateActivity(targetId.value, payload)
      uni.showToast({ title: '已保存修改', icon: 'success' })
      setTimeout(() => {
        uni.navigateBack()
      }, 400)
    } else {
      const res = await api.createActivity(payload)
      uni.showToast({ title: '行程已发布', icon: 'success' })
      const shareQuery = shareAfterPublish.value ? '&justCreated=1' : ''
      setTimeout(() => {
        uni.redirectTo({
          url: `/pages/detail/index?id=${encodeURIComponent(res._id)}${shareQuery}`,
        })
      }, 400)
    }
  } catch (err: any) {
    uni.showToast({ title: err.message || '提交失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background-color: $color-bg;
}

.form-wrap {
  padding: 24rpx 28rpx calc(210rpx + constant(safe-area-inset-bottom));
  padding: 24rpx 28rpx calc(210rpx + env(safe-area-inset-bottom));
}

.block {
  margin-bottom: 24rpx;
  border-radius: 28rpx;
}

.block-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 24rpx;
}

.block-head.between {
  justify-content: space-between;
}

.block-head-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.clone-banner {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 16rpx 22rpx;
  margin-bottom: 20rpx;
  border-radius: 18rpx;
  background-color: $color-accent-light;
  border: 1rpx solid #efd2b0;
}

.clone-banner-ico {
  font-size: 28rpx;
  font-weight: 800;
  color: $color-accent;
  flex-shrink: 0;
}

.clone-banner-txt {
  flex: 1;
  min-width: 0;
  font-size: 23rpx;
  color: #9e5a16;
  line-height: 1.45;
  font-weight: 600;
}

.compact-block {
  padding-top: 26rpx;
  padding-bottom: 26rpx;
}

.block-num {
  font-size: 21rpx;
  font-weight: 800;
  color: $color-accent;
  background-color: $color-accent-light;
  padding: 4rpx 12rpx;
  border-radius: 10rpx;
  letter-spacing: 1rpx;
}

.block-title {
  font-size: 30rpx;
  font-weight: 800;
  color: $color-text;
  line-height: 1.25;
}

.field {
  margin-bottom: 26rpx;
}

.no-mb {
  margin-bottom: 0;
}

.mb-20 {
  margin-bottom: 20rpx;
}

.mt-12 {
  margin-top: 12rpx;
}

.mt-20 {
  margin-top: 20rpx;
}

.label {
  display: block;
  font-size: 26rpx;
  font-weight: 500;
  color: $color-text;
  margin-bottom: 12rpx;
}

.label.required::after {
  content: ' *';
  color: $color-danger;
}

.sub-label {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-bottom: 8rpx;
}

.input {
  width: 100%;
  height: 80rpx;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 0 22rpx;
  font-size: 27rpx;
  color: $color-text;
}

.textarea {
  width: 100%;
  height: 160rpx;
  background-color: $color-bg;
  border-radius: $radius-sm;
  padding: 18rpx 22rpx;
  font-size: 26rpx;
  color: $color-text;
}

.textarea.short {
  height: 120rpx;
}

.dt-row {
  display: flex;
  gap: 16rpx;
}

.picker-box {
  background-color: $color-bg;
  border-radius: $radius-sm;
  height: 80rpx;
  line-height: 80rpx;
  padding: 0 26rpx;
  font-size: 27rpx;
  color: $color-text;
  min-width: 240rpx;
}

.picker-box.time {
  min-width: 150rpx;
  text-align: center;
}

.date-trigger {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.date-trigger.is-weekend {
  color: $color-accent;
  font-weight: 700;
}

.cal-ico {
  font-size: 28rpx;
  line-height: 1;
}

.qr-upload-box {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 22rpx 24rpx;
  border-radius: 18rpx;
  border: 2rpx dashed #cdc5b6;
  background-color: $color-bg;
}

.qr-upload-plus {
  width: 68rpx;
  height: 68rpx;
  border-radius: 16rpx;
  background-color: #ffffff;
  border: 1.5rpx solid $color-border;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 38rpx;
  font-weight: 600;
  color: $color-accent;
  flex-shrink: 0;
}

.qr-upload-texts {
  flex: 1;
  min-width: 0;
}

.qr-upload-title {
  display: block;
  font-size: 26rpx;
  font-weight: 700;
  color: $color-text;
}

.qr-upload-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
  line-height: 1.4;
}

.qr-preview-row {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 18rpx;
  border-radius: 18rpx;
  background-color: $color-bg;
  border: 1rpx solid $color-border;
}

.qr-thumb-wrap {
  position: relative;
  width: 148rpx;
  height: 148rpx;
  border-radius: 14rpx;
  overflow: visible;
  flex-shrink: 0;
}

.qr-thumb {
  width: 148rpx;
  height: 148rpx;
  border-radius: 14rpx;
  background-color: #ffffff;
}

.qr-meta {
  flex: 1;
  min-width: 0;
}

.qr-meta-title {
  display: block;
  font-size: 26rpx;
  font-weight: 700;
  color: $color-text;
}

.qr-meta-sub {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 6rpx;
  line-height: 1.4;
}

.qr-replace-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 56rpx;
  line-height: 56rpx;
  padding: 0 24rpx;
  margin-top: 12rpx;
  border-radius: $radius-pill;
  background-color: #ffffff;
  border: 1.5rpx solid $color-border;
  font-size: 23rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.loc-row {
  display: flex;
  gap: 14rpx;
  align-items: center;
}

.loc-input {
  flex: 1;
}

.map-btn {
  height: 80rpx;
  line-height: 80rpx;
  background-color: $color-surface-soft;
  color: $color-text;
  font-size: 24rpx;
  font-weight: 600;
  border-radius: $radius-sm;
  padding: 0 24rpx;
  flex-shrink: 0;
  margin: 0;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.switch-meta {
  flex: 1;
}

.unlimited-toggle {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.mini-check {
  width: 34rpx;
  height: 34rpx;
  border: 2rpx solid $color-border;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mini-check.checked {
  background-color: $color-primary;
  border-color: $color-primary;
}

.check-txt {
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 700;
}

.unlimited-txt {
  font-size: 25rpx;
  color: $color-text-secondary;
}

.hint {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
}

.pill-group {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
}

.pill-item {
  padding: 12rpx 28rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  color: $color-text-secondary;
  font-size: 25rpx;
  font-weight: 500;
}

.pill-active {
  background-color: $color-primary;
  color: #f9f7f2;
  box-shadow: 0 4rpx 14rpx rgba(20, 26, 23, 0.16);
}

.metric-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 14rpx;
}

.metric-field {
  min-width: 0;
}

.img-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
}

.img-cell {
  width: 180rpx;
  height: 180rpx;
  position: relative;
  border-radius: $radius-sm;
  overflow: hidden;
}

.thumb {
  width: 100%;
  height: 100%;
}

.del-badge {
  position: absolute;
  top: 6rpx;
  right: 6rpx;
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.58);
  color: #ffffff;
  text-align: center;
  line-height: 36rpx;
  font-size: 28rpx;
}

.img-add {
  width: 180rpx;
  height: 180rpx;
  border-radius: $radius-sm;
  border: 2rpx dashed $color-border;
  background-color: $color-bg;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.add-plus {
  font-size: 44rpx;
  color: $color-text-muted;
  line-height: 1;
}

.add-txt {
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 8rpx;
}

.cover-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.cover-mode-tip {
  font-size: 22rpx;
  font-weight: 600;
  color: $color-accent;
}

.cover-preview {
  position: relative;
  width: 100%;
  height: 220rpx;
  border-radius: $radius-md;
  overflow: hidden;
  background-color: #1c2823;
  margin-bottom: 16rpx;
}

.cover-preview-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.cover-preview-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(12, 18, 15, 0.08) 0%, rgba(12, 18, 15, 0.68) 100%);
}

.cover-preview-meta {
  position: absolute;
  left: 22rpx;
  right: 22rpx;
  bottom: 18rpx;
}

.preview-title {
  display: block;
  font-size: 30rpx;
  font-weight: 800;
  color: #ffffff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-sub {
  display: block;
  font-size: 20rpx;
  color: rgba(255, 248, 236, 0.85);
  margin-top: 4rpx;
}

.cover-strip {
  width: 100%;
  white-space: nowrap;
}

.cover-strip-inner {
  display: inline-flex;
  gap: 14rpx;
  padding: 4rpx 2rpx;
}

.cover-option {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  width: 118rpx;
  flex-shrink: 0;
}

.cover-opt-auto,
.cover-opt-thumb-wrap,
.cover-opt-upload {
  position: relative;
  width: 118rpx;
  height: 78rpx;
  border-radius: 14rpx;
  overflow: hidden;
  border: 3rpx solid transparent;
}

.cover-option.is-selected .cover-opt-auto,
.cover-option.is-selected .cover-opt-thumb-wrap {
  border-color: $color-accent;
  box-shadow: 0 4rpx 14rpx rgba(201, 122, 43, 0.28);
}

.cover-opt-auto {
  background-color: $color-primary;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #f4d19f;
}

.auto-icon {
  font-size: 22rpx;
  line-height: 1;
}

.auto-txt {
  font-size: 20rpx;
  font-weight: 700;
  margin-top: 2rpx;
}

.cover-opt-thumb {
  width: 100%;
  height: 100%;
}

.cover-opt-upload {
  background-color: $color-bg;
  border: 2rpx dashed #cfc7b8;
  display: flex;
  align-items: center;
  justify-content: center;
}

.upload-plus {
  font-size: 36rpx;
  color: $color-text-muted;
  line-height: 1;
}

.selected-check {
  position: absolute;
  right: 6rpx;
  bottom: 6rpx;
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  background-color: $color-accent;
  color: #ffffff;
  font-size: 18rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cover-opt-label {
  font-size: 20rpx;
  font-weight: 600;
  color: $color-text-secondary;
  margin-top: 6rpx;
}

.cover-option.is-selected .cover-opt-label {
  color: $color-accent;
}

.no-mt {
  margin-top: 0;
}

.mb-16 {
  margin-bottom: 16rpx;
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
  box-shadow: 0 2rpx 8rpx rgba(20, 26, 23, 0.08);
}

.step-btn[disabled] {
  background-color: $color-surface-soft;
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
  color: #f4d19f;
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

.sub-label.required::after {
  content: ' *';
  color: $color-danger;
}

.sub-label.required::after {
  content: ' *';
  color: $color-danger;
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

.publish-disclaimer {
  margin-top: 20rpx;
  font-size: 22rpx;
  color: $color-text-muted;
}

.disclaimer-link {
  color: $color-accent;
  font-weight: 600;
}

.submit-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 600;
  background-color: rgba(255, 255, 255, 0.96);
  border-top: 1rpx solid $color-border;
  box-shadow: 0 -10rpx 30rpx rgba(20, 26, 23, 0.08);
  padding: 20rpx 28rpx calc(52rpx + constant(safe-area-inset-bottom));
  padding: 20rpx 28rpx calc(52rpx + env(safe-area-inset-bottom));
}

.submit-btn {
  width: 100%;
  margin: 0;
}
</style>
