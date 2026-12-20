<template>
  <view
    class="nav-wrap"
    :class="[
      theme === 'transparent' ? 'theme-transparent' : 'theme-light',
      fixed ? 'is-fixed' : '',
    ]"
    :style="{ paddingTop: statusBarHeight + 'px' }"
  >
    <view class="nav-inner" :style="{ height: navBarHeight + 'px' }">
      <view class="nav-left">
        <view
          v-if="showBack"
          class="back-pill"
          :class="theme === 'transparent' ? 'back-glass' : 'back-solid'"
          @click="onBack"
        >
          <text class="back-icon">‹</text>
          <text v-if="isEntryPage" class="back-label">首页</text>
        </view>
        <slot v-else name="left" />
      </view>

      <view class="nav-center">
        <text v-if="title" class="nav-title" :class="theme === 'transparent' ? 'title-light' : 'title-dark'">
          {{ title }}
        </text>
      </view>

      <!-- 为右上角微信胶囊预留安全宽度 -->
      <view class="nav-right" :style="{ paddingRight: capsuleRightPad + 'px' }">
        <slot name="right" />
      </view>
    </view>
  </view>
  <view v-if="fixed && placeholder" :style="{ height: statusBarHeight + navBarHeight + 'px' }" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

withDefaults(
  defineProps<{
    title?: string
    showBack?: boolean
    theme?: 'light' | 'transparent'
    fixed?: boolean
    placeholder?: boolean
  }>(),
  {
    title: '',
    showBack: false,
    theme: 'light',
    fixed: true,
    placeholder: true,
  },
)

const statusBarHeight = ref(20)
const navBarHeight = ref(44)
const capsuleRightPad = ref(96)
const isEntryPage = ref(false)

onMounted(() => {
  try {
    const sys = uni.getSystemInfoSync()
    statusBarHeight.value = sys.statusBarHeight || 20
    const pages = getCurrentPages()
    isEntryPage.value = pages.length <= 1
    // #ifdef MP-WEIXIN
    if (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function') {
      const rect = wx.getMenuButtonBoundingClientRect()
      if (rect && rect.top && rect.height) {
        navBarHeight.value = (rect.top - statusBarHeight.value) * 2 + rect.height
        capsuleRightPad.value = Math.max(92, sys.windowWidth - rect.left + 8)
      }
    }
    // #endif
  } catch {
    // keep safe defaults
  }
})

function onBack() {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  } else {
    uni.reLaunch({ url: '/pages/index/index' })
  }
}

const totalHeight = computed(() => statusBarHeight.value + navBarHeight.value)
defineExpose({ totalHeight })
</script>

<style lang="scss" scoped>
.nav-wrap {
  width: 100%;
  z-index: 700;
}

.is-fixed {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
}

.theme-light {
  background-color: rgba(246, 244, 239, 0.94);
  border-bottom: 1rpx solid rgba(232, 227, 217, 0.7);
}

.theme-transparent {
  background: linear-gradient(180deg, rgba(16, 22, 19, 0.42) 0%, rgba(16, 22, 19, 0) 100%);
}

.nav-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-left: 24rpx;
  position: relative;
}

.nav-left {
  display: flex;
  align-items: center;
  z-index: 2;
  min-width: 80rpx;
}

.back-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 60rpx;
  min-width: 60rpx;
  padding: 0 18rpx;
  border-radius: 999rpx;
  gap: 6rpx;
}

.back-solid {
  background-color: #ffffff;
  border: 1rpx solid $color-border;
  color: $color-text;
  box-shadow: 0 4rpx 14rpx rgba(20, 26, 23, 0.06);
}

.back-glass {
  background-color: rgba(20, 26, 23, 0.42);
  border: 1rpx solid rgba(255, 255, 255, 0.24);
  color: #ffffff;
}

.back-icon {
  font-size: 40rpx;
  line-height: 1;
  margin-top: -4rpx;
}

.back-label {
  font-size: 24rpx;
  font-weight: 600;
}

.nav-center {
  position: absolute;
  left: 160rpx;
  right: 190rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.nav-title {
  font-size: 30rpx;
  font-weight: 700;
  letter-spacing: 0.5rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title-dark {
  color: $color-text;
}

.title-light {
  color: #ffffff;
}

.nav-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  z-index: 2;
}
</style>
