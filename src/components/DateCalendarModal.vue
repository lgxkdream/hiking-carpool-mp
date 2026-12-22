<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="sheet">
      <view class="handle-bar" />
      <view class="sheet-head">
        <text class="sheet-title">{{ title || '选择日期' }}</text>
        <view class="close-btn" @click="emit('close')">
          <text class="close-txt">×</text>
        </view>
      </view>

      <!-- 快捷跳转 -->
      <view class="quick-row">
        <view
          v-for="item in quickOptions"
          :key="item.key"
          class="quick-pill"
          :class="[
            value === item.date ? 'active' : '',
            item.disabled ? 'is-disabled' : '',
          ]"
          @click="onPickDate(item.date, item.disabled)"
        >
          <text>{{ item.label }}</text>
        </view>
      </view>

      <!-- 月份切换 -->
      <view class="month-bar">
        <view class="month-btn" @click="shiftMonth(-1)">
          <text class="month-arrow">‹</text>
        </view>
        <text class="month-title">{{ viewYear }}年{{ viewMonth + 1 }}月</text>
        <view class="month-btn" @click="shiftMonth(1)">
          <text class="month-arrow">›</text>
        </view>
      </view>

      <!-- 星期表头（周一 ~ 周日） -->
      <view class="week-row">
        <text
          v-for="(w, idx) in weekHeaders"
          :key="w"
          class="week-cell"
          :class="idx === 5 || idx === 6 ? 'is-weekend' : ''"
        >
          {{ w }}
        </text>
      </view>

      <!-- 7列日期网格 -->
      <view class="days-grid">
        <view
          v-for="cell in calendarCells"
          :key="cell.key"
          class="day-cell"
          :class="[
            cell.empty ? 'is-empty' : '',
            cell.isWeekend ? 'is-weekend' : '',
            cell.disabled ? 'is-disabled' : '',
            cell.isSelected ? 'is-selected' : '',
            cell.isToday && !cell.isSelected ? 'is-today' : '',
          ]"
          @click="onTapCell(cell)"
        >
          <template v-if="!cell.empty">
            <text class="day-num">{{ cell.day }}</text>
            <text v-if="cell.isToday" class="day-tag">今</text>
            <text v-else-if="cell.isSelected" class="day-tag">{{ cell.weekdayShort }}</text>
          </template>
        </view>
      </view>

      <view v-if="value" class="selected-preview">
        <text class="preview-label">当前已选</text>
        <text class="preview-val">{{ formattedCurrent }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatDateInput, formatDateWithWeekday } from '@/utils/format'

interface CalendarCell {
  key: string
  empty: boolean
  date: string
  day: number
  isWeekend: boolean
  isToday: boolean
  isSelected: boolean
  disabled: boolean
  weekdayShort: string
}

const props = defineProps<{
  visible: boolean
  value: string
  title?: string
  minDate?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', dateStr: string): void
}>()

const weekHeaders = ['一', '二', '三', '四', '五', '六', '日']
const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const todayStr = formatDateInput(Date.now())
const viewYear = ref(new Date().getFullYear())
const viewMonth = ref(new Date().getMonth())

const effectiveMinDate = computed(() => props.minDate || todayStr)

const formattedCurrent = computed(() => formatDateWithWeekday(props.value))

function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) }
}

watch(
  () => props.visible,
  (open) => {
    if (!open) return
    const parts = parseDateParts(props.value) || parseDateParts(todayStr)!
    viewYear.value = parts.y
    viewMonth.value = parts.m
  },
  { immediate: true },
)

const quickOptions = computed(() => {
  const now = new Date()
  now.setHours(12, 0, 0, 0)
  const dayMs = 24 * 3600 * 1000
  const todayOffsetFromMon = (now.getDay() + 6) % 7
  const mondayTs = now.getTime() - todayOffsetFromMon * dayMs

  const defs = [
    { key: 'this_wed', label: '本周三', offset: 2 },
    { key: 'this_sat', label: '本周六', offset: 5 },
    { key: 'this_sun', label: '本周日', offset: 6 },
    { key: 'next_wed', label: '下周三', offset: 9 },
    { key: 'next_sat', label: '下周六', offset: 12 },
    { key: 'next_sun', label: '下周日', offset: 13 },
  ]

  return defs.map((item) => {
    const dt = new Date(mondayTs + item.offset * dayMs)
    const date = formatDateInput(dt.getTime())
    return {
      key: item.key,
      label: item.label,
      date,
      disabled: date < effectiveMinDate.value,
    }
  })
})

const calendarCells = computed<CalendarCell[]>(() => {
  const first = new Date(viewYear.value, viewMonth.value, 1)
  const firstOffset = (first.getDay() + 6) % 7
  const totalDays = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  const cells: CalendarCell[] = []

  for (let i = 0; i < firstOffset; i++) {
    cells.push({
      key: `empty-${i}`,
      empty: true,
      date: '',
      day: 0,
      isWeekend: i === 5 || i === 6,
      isToday: false,
      isSelected: false,
      disabled: true,
      weekdayShort: '',
    })
  }

  for (let d = 1; d <= totalDays; d++) {
    const dt = new Date(viewYear.value, viewMonth.value, d, 12, 0, 0)
    const dow = dt.getDay()
    const dateStr = formatDateInput(dt.getTime())
    const isSelected = dateStr === props.value
    const disabled = dateStr < effectiveMinDate.value && !isSelected
    cells.push({
      key: dateStr,
      empty: false,
      date: dateStr,
      day: d,
      isWeekend: dow === 0 || dow === 6,
      isToday: dateStr === todayStr,
      isSelected,
      disabled,
      weekdayShort: WEEKDAY_NAMES[dow],
    })
  }
  return cells
})

function shiftMonth(delta: number) {
  let m = viewMonth.value + delta
  let y = viewYear.value
  if (m < 0) {
    m = 11
    y -= 1
  } else if (m > 11) {
    m = 0
    y += 1
  }
  viewYear.value = y
  viewMonth.value = m
}

function onTapCell(cell: CalendarCell) {
  if (cell.empty || cell.disabled) return
  onPickDate(cell.date)
}

function onPickDate(dateStr: string, disabled = false) {
  if (disabled) return
  emit('select', dateStr)
  emit('close')
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 920;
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
  padding: 18rpx 28rpx calc(44rpx + constant(safe-area-inset-bottom));
  padding: 18rpx 28rpx calc(44rpx + env(safe-area-inset-bottom));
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
  margin-bottom: 18rpx;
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

.quick-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
  margin-bottom: 20rpx;
}

.quick-pill {
  padding: 10rpx 22rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  border: 1.5rpx solid $color-border;
  font-size: 23rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.quick-pill.active {
  background-color: $color-accent-light;
  border-color: $color-accent;
  color: $color-accent;
}

.quick-pill.is-disabled {
  opacity: 0.42;
}

.month-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8rpx 8rpx 18rpx;
}

.month-btn {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  background-color: $color-bg;
  display: flex;
  align-items: center;
  justify-content: center;
}

.month-arrow {
  font-size: 38rpx;
  color: $color-text;
  line-height: 1;
}

.month-title {
  font-size: 30rpx;
  font-weight: 800;
  color: $color-text;
}

.week-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  margin-bottom: 10rpx;
}

.week-cell {
  text-align: center;
  font-size: 23rpx;
  font-weight: 700;
  color: $color-text-muted;
  padding: 8rpx 0;
}

.week-cell.is-weekend {
  color: $color-accent;
}

.days-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  row-gap: 10rpx;
  column-gap: 6rpx;
}

.day-cell {
  height: 86rpx;
  border-radius: 18rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2rpx;
}

.day-cell.is-weekend:not(.is-disabled):not(.is-selected):not(.is-empty) {
  background-color: #fbf7f0;
}

.day-num {
  font-size: 28rpx;
  font-weight: 600;
  color: $color-text;
  line-height: 1.1;
}

.day-cell.is-weekend .day-num {
  color: #a8621e;
}

.day-cell.is-disabled .day-num {
  color: #c7cdc9;
}

.day-cell.is-today {
  border: 2rpx solid $color-accent;
}

.day-cell.is-today .day-tag {
  font-size: 18rpx;
  color: $color-accent;
  font-weight: 700;
}

.day-cell.is-selected {
  background-color: $color-primary;
}

.day-cell.is-selected .day-num {
  color: #ffffff;
  font-weight: 800;
}

.day-cell.is-selected .day-tag {
  font-size: 18rpx;
  color: #fff9f0;
  font-weight: 600;
}

.selected-preview {
  margin-top: 20rpx;
  padding: 16rpx 22rpx;
  border-radius: $radius-sm;
  background-color: $color-bg;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.preview-label {
  font-size: 24rpx;
  color: $color-text-muted;
}

.preview-val {
  font-size: 26rpx;
  font-weight: 700;
  color: $color-text;
}
</style>
