<template>
  <view
    class="cover-root"
    :class="rounded ? 'is-rounded' : ''"
    :style="{ height: heightRpx + 'rpx' }"
  >
    <!-- 荒野拾光实景封面（预设高清图 / 自定义上传 / 按难度自动匹配） -->
    <image class="cover-img" :src="coverSrc" mode="aspectFill" />

    <!-- 顶部与底部柔暗渐变遮罩，保证叠层徽章与轨迹参数清晰 -->
    <view class="cover-scrim" />

    <!-- 左上状态与难度角标 -->
    <view v-if="showBadges" class="top-badges">
      <view class="frosted-pill">
        <text class="dot" :style="{ color: statusDotColor }">●</text>
        <text>{{ statusLabel }}</text>
      </view>
      <view class="frosted-pill">
        <text>{{ difficultyLabel }}</text>
      </view>
      <view v-if="activity.need_approval" class="frosted-pill">
        <text>需审核</text>
      </view>
    </view>

    <!-- 右上个人角标 slot -->
    <view v-if="$slots.topRight" class="top-right-slot">
      <slot name="topRight" />
    </view>

    <!-- 底部 GPS 轨迹参数条 -->
    <view
      v-if="showTelemetry"
      class="bottom-telemetry"
      :style="{ bottom: bottomOffsetRpx + 'rpx' }"
    >
      <view class="tel-pill">
        <text class="tel-brand">{{ platformLabel }}</text>
        <text v-if="activity.distance_km > 0" class="tel-sep">·</text>
        <text v-if="activity.distance_km > 0" class="tel-item">{{ activity.distance_km }} km</text>
        <text v-if="activity.elevation_m > 0" class="tel-sep">·</text>
        <text v-if="activity.elevation_m > 0" class="tel-item">↑{{ activity.elevation_m }} m</text>
        <text v-if="activity.duration_h > 0" class="tel-sep">·</text>
        <text v-if="activity.duration_h > 0" class="tel-item">{{ activity.duration_h }} h</text>
      </view>
      <text class="scene-caption">{{ sceneCaption }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  Activity,
  DIFFICULTY_LABELS,
  PRESET_COVERS,
  resolveCoverImage,
  TRACK_PLATFORM_LABELS,
} from '@/types/hiking'
import { getDisplayStatus } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    activity: Activity
    heightRpx?: number
    rounded?: boolean
    showBadges?: boolean
    showTelemetry?: boolean
    bottomOffsetRpx?: number
  }>(),
  {
    heightRpx: 268,
    rounded: false,
    showBadges: true,
    showTelemetry: true,
    bottomOffsetRpx: 18,
  },
)

const coverSrc = computed(() => resolveCoverImage(props.activity))
const difficultyLabel = computed(() => DIFFICULTY_LABELS[props.activity.difficulty] || '入门')
const platformLabel = computed(() => TRACK_PLATFORM_LABELS[props.activity.track_platform] || '轨迹')
const statusInfo = computed(() => getDisplayStatus(props.activity))
const statusLabel = computed(() => statusInfo.value.label)

const statusDotColor = computed(() => {
  if (props.activity.status === 'CANCELLED') return '#CBD2CE'
  if (props.activity.status === 'CLOSED') return '#F6C26B'
  if (
    props.activity.max_participants > 0 &&
    props.activity.confirmed_count >= props.activity.max_participants
  ) {
    return '#F28B82'
  }
  return '#6CE5A8'
})

const sceneCaption = computed(() => {
  const raw = (props.activity.cover_image || '').trim()
  const matchedPreset = PRESET_COVERS.find((p) => p.key === raw)
  if (matchedPreset) return matchedPreset.subtitle
  if (!raw) {
    const byDiff = PRESET_COVERS.find((p) => p.difficulty === props.activity.difficulty)
    return byDiff ? byDiff.subtitle : 'WILDERNESS LIGHT'
  }
  return ''
})
</script>

<style lang="scss" scoped>
.cover-root {
  position: relative;
  width: 100%;
  overflow: hidden;
  background-color: #1c2823;
}

.is-rounded {
  border-radius: $radius-md $radius-md 0 0;
}

.cover-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.cover-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(12, 18, 15, 0.36) 0%,
    rgba(12, 18, 15, 0.04) 42%,
    rgba(12, 18, 15, 0.62) 100%
  );
}

.top-badges {
  position: absolute;
  top: 20rpx;
  left: 20rpx;
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-wrap: wrap;
}

.frosted-pill {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  background-color: rgba(16, 22, 19, 0.52);
  border: 1rpx solid rgba(255, 255, 255, 0.24);
  color: #ffffff;
  font-size: 20rpx;
  font-weight: 600;
  padding: 5rpx 16rpx;
  border-radius: 999rpx;
}

.dot {
  font-size: 16rpx;
}

.top-right-slot {
  position: absolute;
  top: 20rpx;
  right: 20rpx;
}

.bottom-telemetry {
  position: absolute;
  left: 20rpx;
  right: 20rpx;
  bottom: 18rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.tel-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  background-color: rgba(16, 22, 19, 0.5);
  border: 1rpx solid rgba(255, 255, 255, 0.24);
  border-radius: 999rpx;
  padding: 6rpx 18rpx;
  color: #f9f7f2;
  font-size: 21rpx;
}

.tel-brand {
  font-weight: 700;
  color: #ffd7a1;
}

.tel-sep {
  opacity: 0.6;
}

.tel-item {
  font-weight: 600;
}

.scene-caption {
  font-size: 18rpx;
  letter-spacing: 2.5rpx;
  color: rgba(255, 248, 236, 0.78);
  font-weight: 600;
  flex-shrink: 0;
}
</style>
