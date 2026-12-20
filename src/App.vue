<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { api } from '@/api'

onLaunch(() => {
  api.ensureSession().catch((err) => {
    console.warn('[App] ensureSession failed:', err)
  })
})
</script>

<style lang="scss">
page {
  background-color: $color-bg;
  color: $color-text;
  font-size: 28rpx;
  line-height: 1.5;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'SF Pro Display', 'Helvetica Neue', sans-serif;
}

view,
text,
button,
input,
textarea,
scroll-view,
form,
picker,
image {
  box-sizing: border-box;
}

button::after {
  border: none;
}

.card {
  background-color: $color-surface;
  border-radius: $radius-md;
  padding: 28rpx;
  border: 1rpx solid $color-border;
  box-shadow: 0 10rpx 32rpx rgba(20, 26, 23, 0.05);
}

.btn-primary {
  background-color: $color-primary;
  color: #f9f7f2;
  border-radius: $radius-pill;
  font-size: 29rpx;
  font-weight: 600;
  height: 90rpx;
  line-height: 90rpx;
  text-align: center;
  padding: 0 36rpx;
  letter-spacing: 0.5rpx;
  box-shadow: 0 10rpx 26rpx rgba(20, 26, 23, 0.16);
}

.btn-primary:active {
  opacity: 0.88;
}

.btn-primary[disabled] {
  background-color: #c2c5c2;
  color: #f6f4ef;
  box-shadow: none;
}

.btn-amber {
  background: linear-gradient(135deg, #e09142 0%, #c97a2b 100%);
  color: #ffffff;
  border-radius: $radius-pill;
  font-size: 26rpx;
  font-weight: 600;
  box-shadow: 0 8rpx 20rpx rgba(201, 122, 43, 0.25);
}

.btn-outline {
  background-color: #ffffff;
  color: $color-text;
  border: 1.5rpx solid #d7d0c3;
  border-radius: $radius-pill;
  font-size: 27rpx;
  font-weight: 600;
  height: 82rpx;
  line-height: 79rpx;
  text-align: center;
  padding: 0 32rpx;
}

.btn-ghost {
  background-color: $color-surface-soft;
  color: $color-text;
  border-radius: $radius-pill;
  font-size: 23rpx;
  font-weight: 600;
  padding: 0 22rpx;
  height: 56rpx;
  line-height: 56rpx;
}

.tag {
  display: inline-flex;
  align-items: center;
  padding: 4rpx 16rpx;
  border-radius: $radius-pill;
  font-size: 21rpx;
  font-weight: 600;
  line-height: 1.45;
}

.safe-bottom {
  padding-bottom: calc(52rpx + constant(safe-area-inset-bottom));
  padding-bottom: calc(52rpx + env(safe-area-inset-bottom));
}
</style>
