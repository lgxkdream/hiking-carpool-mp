<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="dialog">
      <view class="head">
        <view class="head-badge">
          <text class="badge-icon">🛡</text>
        </view>
        <text class="title">户外 AA 活动免责声明</text>
      </view>
      <scroll-view scroll-y class="content">
        <view class="content-inner">
        <view v-for="(line, idx) in standardLines" :key="idx" class="para">
          <text>{{ line }}</text>
        </view>
        <view v-if="extraDisclaimer" class="extra-box">
          <text class="extra-title">发起人补充说明</text>
          <text class="extra-text">{{ extraDisclaimer }}</text>
        </view>
        </view>
      </scroll-view>
      <view class="foot">
        <button class="btn-primary foot-btn" @click="emit('close')">我已了解</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { STANDARD_AA_DISCLAIMER } from '@/utils/disclaimer'

defineProps<{
  visible: boolean
  extraDisclaimer?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const standardLines = STANDARD_AA_DISCLAIMER
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 950;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
}

.mask-backdrop {
  position: absolute;
  inset: 0;
  background-color: rgba(12, 28, 22, 0.56);
}

.dialog {
  position: relative;
  z-index: 1;
  width: 100%;
  max-height: 78vh;
  background-color: #ffffff;
  border-radius: 32rpx;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20rpx 60rpx rgba(12, 34, 26, 0.22);
}

.head {
  padding: 32rpx 32rpx 22rpx;
  border-bottom: 1rpx solid $color-border;
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.head-badge {
  width: 48rpx;
  height: 48rpx;
  border-radius: 14rpx;
  background-color: $color-primary-light;
  display: flex;
  align-items: center;
  justify-content: center;
}

.badge-icon {
  font-size: 26rpx;
}

.title {
  font-size: 32rpx;
  font-weight: 700;
  color: $color-text;
}

.content {
  width: 100%;
  max-height: 52vh;
}

.content-inner {
  width: 100%;
  padding: 26rpx 32rpx;
  box-sizing: border-box;
}

.para {
  font-size: 26rpx;
  color: $color-text-secondary;
  line-height: 1.72;
  margin-bottom: 18rpx;
}

.extra-box {
  margin-top: 16rpx;
  background-color: $color-warning-light;
  border: 1rpx solid #f6dfb8;
  border-radius: $radius-md;
  padding: 20rpx 22rpx;
}

.extra-title {
  display: block;
  font-size: 24rpx;
  font-weight: 700;
  color: $color-warning;
  margin-bottom: 8rpx;
}

.extra-text {
  font-size: 26rpx;
  color: $color-text;
  line-height: 1.65;
}

.foot {
  padding: 20rpx 32rpx 32rpx;
  border-top: 1rpx solid $color-border;
}

.foot-btn {
  width: 100%;
}
</style>
