<template>
  <view v-if="visible" class="mask">
    <view class="mask-backdrop" @click="emit('close')" />
    <view class="sheet">
      <view class="handle-bar" />
      <view class="sheet-head">
        <text class="sheet-title">同步微信头像与昵称</text>
        <view class="close-btn" @click="emit('close')">
          <text class="close-txt">×</text>
        </view>
      </view>
      <text class="sheet-tip">
        {{ reasonTip || '请先从微信同步头像与昵称，方便队友和车主快速认出你。' }}
      </text>

      <!-- 头像选择区：仅允许从微信同步 -->
      <view class="avatar-section">
        <button class="avatar-preview-wrap" open-type="chooseAvatar" @chooseavatar="onChooseAvatar">
          <image v-if="avatarUrl" class="avatar-img" :src="avatarUrl" mode="aspectFill" />
          <view v-else class="avatar-placeholder">
            <text class="avatar-initial">{{ avatarUrl ? initialChar : '+' }}</text>
          </view>
          <view class="avatar-edit-dot">
            <text class="avatar-edit-icon">✓</text>
          </view>
        </button>

        <view class="avatar-actions">
          <button
            class="avatar-action primary"
            open-type="chooseAvatar"
            @chooseavatar="onChooseAvatar"
          >
            {{ avatarUrl ? '重新同步微信头像' : '① 同步微信头像（必选）' }}
          </button>
        </view>
        <text class="avatar-status" :class="avatarUrl ? 'ok' : ''">
          {{ avatarUrl ? '已选择头像，接下来点下方输入框填入微信昵称' : '受微信限制，需分别点选头像与昵称（仅需设置一次）' }}
        </text>
      </view>

      <!-- 使用 form 包裹 type="nickname" + form-type="submit"，兼容微信一键填入昵称 -->
      <form @submit="onFormSubmit">
        <view class="field">
          <text class="field-label">② 微信昵称（必填）</text>
          <view class="input-wrap">
            <input
              name="nickname"
              class="field-input"
              :value="nickname"
              :focus="nicknameFocus"
              type="nickname"
              maxlength="20"
              placeholder="点此在键盘上方一键填入微信昵称"
              placeholder-style="color: #9AA9A3"
              @input="onNicknameInput"
              @focus="nicknameFocus = true"
              @blur="onNicknameBlur"
              @change="onNicknameBlur"
              @nicknamereview="onNicknameBlur"
            />
            <view v-if="nickname" class="clear-btn" @click="nickname = ''">
              <text class="clear-txt">×</text>
            </view>
          </view>
          <text class="field-hint">
            选完头像后会自动拉起输入框，在键盘上方点击「使用微信昵称」即可一键填入。
          </text>
        </view>

        <button
          class="btn-primary submit-btn"
          form-type="submit"
          :loading="saving"
          :disabled="saving"
        >
          保存并继续
        </button>
      </form>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { api } from '@/api'
import { UserProfile } from '@/types/hiking'
import { isDefaultNickname } from '@/utils/profile'

const props = defineProps<{
  visible: boolean
  user?: UserProfile | null
  reasonTip?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', user: UserProfile): void
}>()

const nickname = ref('')
const avatarUrl = ref('')
const saving = ref(false)
const nicknameFocus = ref(false)

watch(
  () => props.visible,
  (open) => {
    if (open) {
      const rawNick = props.user?.nickname || ''
      nickname.value = isDefaultNickname(rawNick) ? '' : rawNick
      avatarUrl.value = props.user?.avatar_url || ''
      nicknameFocus.value = false
    } else {
      nicknameFocus.value = false
    }
  },
  { immediate: true },
)

const initialChar = computed(() => {
  const s = nickname.value.trim()
  return s ? s.slice(0, 1) : '山'
})

function onChooseAvatar(e: any) {
  const url = e?.detail?.avatarUrl
  if (url) {
    avatarUrl.value = url
    if (!nickname.value.trim() || isDefaultNickname(nickname.value)) {
      nicknameFocus.value = false
      nextTick(() => {
        nicknameFocus.value = true
      })
    }
  }
}

function onNicknameInput(e: any) {
  nickname.value = String(e?.detail?.value ?? '')
}

function onNicknameBlur(e: any) {
  nicknameFocus.value = false
  const val = e?.detail?.value
  if (typeof val === 'string' && val.trim()) {
    nickname.value = val.trim()
  }
}

async function onFormSubmit(e: any) {
  const formVal = e?.detail?.value?.nickname
  const cleanName = String(
    typeof formVal === 'string' && formVal.trim() ? formVal : nickname.value,
  ).trim()

  if (!avatarUrl.value.trim()) {
    uni.showToast({ title: '请先同步微信头像', icon: 'none' })
    return
  }
  if (!cleanName || isDefaultNickname(cleanName)) {
    uni.showToast({ title: '请先填入微信昵称', icon: 'none' })
    nicknameFocus.value = false
    nextTick(() => {
      nicknameFocus.value = true
    })
    return
  }

  nickname.value = cleanName
  saving.value = true
  try {
    const updated = await api.updateProfile(cleanName, avatarUrl.value)
    uni.showToast({ title: '已同步微信资料', icon: 'success' })
    emit('saved', updated)
  } catch (err: any) {
    uni.showToast({ title: err.message || '保存失败', icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 900;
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
  padding: 18rpx 32rpx calc(52rpx + constant(safe-area-inset-bottom));
  padding: 18rpx 32rpx calc(52rpx + env(safe-area-inset-bottom));
  box-shadow: 0 -12rpx 40rpx rgba(12, 34, 26, 0.14);
}

.handle-bar {
  width: 72rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background-color: #dce4e0;
  margin: 0 auto 24rpx;
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10rpx;
}

.sheet-title {
  font-size: 36rpx;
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

.sheet-tip {
  display: block;
  font-size: 24rpx;
  color: $color-text-secondary;
  line-height: 1.5;
  margin-bottom: 28rpx;
}

.avatar-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24rpx 0 28rpx;
  margin-bottom: 24rpx;
  background-color: #f7faf8;
  border-radius: $radius-md;
  border: 1rpx solid $color-border;
}

.avatar-preview-wrap {
  position: relative;
  width: 156rpx;
  height: 156rpx;
  padding: 0;
  margin: 0 0 22rpx;
  background: transparent;
  line-height: 1;
  overflow: visible;
}

.avatar-img,
.avatar-placeholder {
  width: 156rpx;
  height: 156rpx;
  border-radius: 50%;
  border: 6rpx solid #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(23, 89, 67, 0.16);
}

.avatar-placeholder {
  background: linear-gradient(145deg, #faefe2 0%, #e6be90 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar-initial {
  font-size: 56rpx;
  font-weight: 700;
  color: $color-primary;
}

.avatar-edit-dot {
  position: absolute;
  right: 4rpx;
  bottom: 4rpx;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background-color: $color-primary;
  border: 4rpx solid #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar-edit-icon {
  font-size: 20rpx;
  color: #ffffff;
  font-weight: 700;
}

.avatar-actions {
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.avatar-action {
  margin: 0;
  height: 64rpx;
  line-height: 64rpx;
  padding: 0 28rpx;
  border-radius: $radius-pill;
  font-size: 24rpx;
  font-weight: 600;
}

.avatar-action.primary {
  background-color: $color-primary;
  color: #f9f7f2;
}

.avatar-action.secondary {
  background-color: #ffffff;
  color: $color-text-secondary;
  border: 2rpx solid $color-border;
  line-height: 60rpx;
}

.avatar-status {
  display: block;
  margin-top: 14rpx;
  padding: 0 24rpx;
  text-align: center;
  font-size: 22rpx;
  color: $color-text-muted;
  line-height: 1.4;
}

.avatar-status.ok {
  color: $color-moss;
  font-weight: 600;
}

.field {
  margin-bottom: 30rpx;
}

.field-label {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  color: $color-text;
  margin-bottom: 12rpx;
}

.input-wrap {
  display: flex;
  align-items: center;
  background-color: $color-bg;
  border-radius: $radius-md;
  border: 2rpx solid transparent;
  padding: 0 18rpx 0 24rpx;
  height: 92rpx;
}

.field-input {
  flex: 1;
  height: 88rpx;
  font-size: 30rpx;
  color: $color-text;
  background: transparent;
}

.clear-btn {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background-color: #d7e0dc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.clear-txt {
  color: #ffffff;
  font-size: 28rpx;
  line-height: 1;
}

.field-hint {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 10rpx;
  line-height: 1.5;
}

.submit-btn {
  width: 100%;
  height: 92rpx;
  line-height: 92rpx;
  font-size: 30rpx;
}
</style>
