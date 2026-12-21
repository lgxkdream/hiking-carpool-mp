<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="sheet">
      <view class="handle-bar" />
      <view class="sheet-head">
        <text class="sheet-title">选择要复用的历史行程</text>
        <view class="head-actions">
          <view
            v-if="activities.length > 0"
            class="icon-btn"
            :class="searchOpen || query.trim() ? 'active' : ''"
            @click="toggleSearch"
          >
            <view class="mag-icon">
              <view class="mag-lens" />
              <view class="mag-handle" />
            </view>
          </view>
          <view class="close-btn" @click="emit('close')">
            <text class="close-txt">×</text>
          </view>
        </view>
      </view>
      <text class="sheet-sub">
        将自动复用标题、路线、集合点、轨迹与说明；出发日期与群码需重新填写。
      </text>

      <view v-if="searchOpen" class="modal-search-row">
        <view class="modal-search-wrap">
          <input
            v-model="query"
            class="modal-search-input"
            :focus="searchFocus"
            confirm-type="search"
            placeholder="搜索标题、集合点、轨迹..."
            placeholder-style="color: #9AA9A3"
            @focus="searchFocus = true"
            @blur="searchFocus = false"
          />
          <view v-if="query" class="modal-clear-btn" @click="clearQuery">
            <text class="modal-clear-txt">×</text>
          </view>
        </view>
      </view>

      <scroll-view scroll-y class="history-scroll">
        <view v-if="filteredActivities.length === 0" class="empty-box">
          <text>
            {{ query.trim() ? `未找到包含「${query.trim()}」的历史行程` : '暂无可复用的历史行程' }}
          </text>
        </view>

        <view
          v-for="item in filteredActivities"
          :key="item._id"
          class="history-card"
          @click="onSelect(item._id)"
        >
          <image
            class="h-cover"
            :src="resolveCoverImage(item)"
            mode="aspectFill"
          />
          <view class="h-meta">
            <view class="h-title-row">
              <text class="h-title">{{ item.title }}</text>
              <text
                class="h-diff"
                :style="{
                  backgroundColor: DIFFICULTY_COLORS[item.difficulty].bg,
                  color: DIFFICULTY_COLORS[item.difficulty].text,
                }"
              >
                {{ DIFFICULTY_LABELS[item.difficulty] }}
              </text>
            </view>

            <view class="h-specs">
              <text class="h-spec-item">{{ TRACK_PLATFORM_LABELS[item.track_platform] }}</text>
              <text v-if="item.distance_km > 0" class="h-spec-item">· {{ item.distance_km }}km</text>
              <text v-if="item.elevation_m > 0" class="h-spec-item">· ↑{{ item.elevation_m }}m</text>
            </view>

            <text class="h-sub">
              {{ formatShortDateTime(item.start_time) }} · {{ item.meeting_point_name }}
            </text>
          </view>
          <text class="h-arrow">›</text>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ActivitySummary,
  DIFFICULTY_COLORS,
  DIFFICULTY_LABELS,
  resolveCoverImage,
  TRACK_PLATFORM_LABELS,
} from '@/types/hiking'
import { formatShortDateTime } from '@/utils/format'
import { matchesActivityQuery } from '@/utils/search'

const props = defineProps<{
  visible: boolean
  activities: ActivitySummary[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', activityId: string): void
}>()

const searchOpen = ref(false)
const searchFocus = ref(false)
const query = ref('')

const filteredActivities = computed(() =>
  query.value.trim()
    ? props.activities.filter((a) => matchesActivityQuery(a, query.value))
    : props.activities,
)

watch(
  () => props.visible,
  (open) => {
    if (!open) {
      searchFocus.value = false
      searchOpen.value = false
      query.value = ''
    }
  },
)

function toggleSearch() {
  if (searchOpen.value) {
    searchFocus.value = false
    query.value = ''
    searchOpen.value = false
    return
  }
  searchOpen.value = true
  searchFocus.value = false
  nextTick(() => {
    searchFocus.value = true
  })
}

function clearQuery() {
  query.value = ''
  searchFocus.value = false
  nextTick(() => {
    searchFocus.value = true
  })
}

function onSelect(activityId: string) {
  emit('select', activityId)
  emit('close')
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
  padding: 18rpx 30rpx calc(44rpx + constant(safe-area-inset-bottom));
  padding: 18rpx 30rpx calc(44rpx + env(safe-area-inset-bottom));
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

.head-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.icon-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  background-color: $color-bg;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn.active {
  background-color: $color-accent-light;
}

.mag-icon {
  position: relative;
  width: 26rpx;
  height: 26rpx;
}

.mag-lens {
  position: absolute;
  top: 2rpx;
  left: 2rpx;
  width: 18rpx;
  height: 18rpx;
  border-radius: 50%;
  border: 3rpx solid $color-text-secondary;
  box-sizing: border-box;
}

.icon-btn.active .mag-lens {
  border-color: $color-accent;
}

.mag-handle {
  position: absolute;
  right: 2rpx;
  bottom: 2rpx;
  width: 8rpx;
  height: 3rpx;
  border-radius: 999rpx;
  background-color: $color-text-secondary;
  transform: rotate(45deg);
  transform-origin: right center;
}

.icon-btn.active .mag-handle {
  background-color: $color-accent;
}

.modal-search-row {
  margin-bottom: 18rpx;
}

.modal-search-wrap {
  height: 74rpx;
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 0 16rpx 0 24rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  border: 1.5rpx solid $color-border;
}

.modal-search-input {
  flex: 1;
  min-width: 0;
  height: 70rpx;
  font-size: 25rpx;
  color: $color-text;
  background: transparent;
}

.modal-clear-btn {
  width: 38rpx;
  height: 38rpx;
  border-radius: 50%;
  background-color: #d7e0dc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.modal-clear-txt {
  color: #ffffff;
  font-size: 24rpx;
  line-height: 1;
}

.sheet-sub {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  line-height: 1.5;
  margin-bottom: 20rpx;
}

.history-scroll {
  max-height: 62vh;
}

.empty-box {
  padding: 64rpx 24rpx;
  text-align: center;
  font-size: 25rpx;
  color: $color-text-muted;
}

.history-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 16rpx;
  border-radius: 22rpx;
  background-color: $color-bg;
  border: 1.5rpx solid $color-border;
  margin-bottom: 14rpx;
}

.h-cover {
  width: 132rpx;
  height: 108rpx;
  border-radius: 14rpx;
  background-color: $color-surface-soft;
  flex-shrink: 0;
}

.h-meta {
  flex: 1;
  min-width: 0;
}

.h-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.h-title {
  flex: 1;
  min-width: 0;
  font-size: 27rpx;
  font-weight: 700;
  color: $color-text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.h-diff {
  font-size: 19rpx;
  font-weight: 700;
  padding: 2rpx 12rpx;
  border-radius: $radius-pill;
  flex-shrink: 0;
}

.h-specs {
  display: flex;
  align-items: center;
  gap: 6rpx;
  margin-top: 8rpx;
  flex-wrap: wrap;
}

.h-spec-item {
  font-size: 21rpx;
  font-weight: 600;
  color: $color-moss;
}

.h-sub {
  display: block;
  font-size: 21rpx;
  color: $color-text-muted;
  margin-top: 6rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.h-arrow {
  font-size: 32rpx;
  color: $color-text-muted;
  flex-shrink: 0;
  padding-right: 4rpx;
}
</style>
