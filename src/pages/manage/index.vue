<template>
  <view v-if="detail" class="page">
    <NavBar title="行程与成员管理" :show-back="true" />
    <view class="content safe-bottom">
      <!-- 行程控制卡 -->
    <view class="card block">
      <text class="act-title">{{ detail.activity.title }}</text>
      <text class="act-sub">
        已确认 {{ detail.activity.confirmed_count }}/{{
          detail.activity.max_participants > 0 ? detail.activity.max_participants : '不限'
        }}人 · 待审 {{ detail.pending_regs.length }} · 候补 {{ detail.waitlist_regs.length }}
      </text>

      <view class="ctrl-grid">
        <button class="ctrl-btn" @click="goEdit">编辑行程</button>
        <button class="ctrl-btn" @click="goClone">复制再发</button>
        <button
          v-if="detail.activity.status === 'OPEN'"
          class="ctrl-btn warn"
          @click="onChangeStatus('CLOSED')"
        >
          提前截止
        </button>
        <button
          v-else-if="detail.activity.status === 'CLOSED'"
          class="ctrl-btn ok"
          @click="onChangeStatus('OPEN')"
        >
          恢复报名
        </button>
        <button
          v-if="detail.activity.status !== 'CANCELLED'"
          class="ctrl-btn warn"
          @click="onChangeStatus('CANCELLED')"
        >
          取消行程
        </button>
        <button class="ctrl-btn danger" @click="onDeleteActivity">
          删除行程
        </button>
      </view>
    </view>

    <!-- 待审核列表 -->
    <view v-if="detail.pending_regs.length > 0" class="card block">
      <text class="block-title">待审核报名（{{ formatRegGroupSummary(detail.pending_regs) }}）</text>
      <view v-for="r in detail.pending_regs" :key="r._id" class="member-row">
        <view class="member-info">
          <text class="member-name">{{ formatMemberName(r) }}</text>
          <text class="member-meta">
            {{ TRAVEL_MODE_LABELS[r.travel_mode] }}
            {{ r.pickup_point ? ` · 上车点：${r.pickup_point}` : '' }}
          </text>
          <text v-if="r.remark" class="member-remark">备注：{{ r.remark }}</text>
        </view>
        <view class="action-btns">
          <button class="mini-btn reject" @click="onReview(r, 'reject')">婉拒</button>
          <button class="mini-btn approve" @click="onReview(r, 'approve')">通过</button>
        </view>
      </view>
    </view>

    <!-- 已确认成员列表 -->
    <view class="card block">
      <text class="block-title">已确认成员（{{ formatRegGroupSummary(detail.confirmed_regs) }}）</text>
      <view v-if="detail.confirmed_regs.length === 0" class="empty-txt">
        <text>暂无已确认成员</text>
      </view>
      <view v-for="r in detail.confirmed_regs" :key="r._id" class="member-row">
        <view class="member-info">
          <text class="member-name">{{ formatMemberName(r) }}</text>
          <text class="member-meta">
            {{ TRAVEL_MODE_LABELS[r.travel_mode] }}
            {{ r.pickup_point ? ` · ${r.pickup_point}` : '' }}
          </text>
          <text v-if="r.remark" class="member-remark">备注：{{ r.remark }}</text>
        </view>
        <button class="mini-btn reject" @click="onRemoveMember(r)">移出</button>
      </view>
    </view>

    <!-- 候补队列 -->
    <view v-if="detail.waitlist_regs.length > 0" class="card block">
      <text class="block-title">候补队列（{{ formatRegGroupSummary(detail.waitlist_regs) }}）</text>
      <view v-for="(w, idx) in detail.waitlist_regs" :key="w._id" class="member-row">
        <view class="member-info">
          <text class="member-name">{{ idx + 1 }}. {{ formatMemberName(w) }}</text>
          <text class="member-meta">{{ TRAVEL_MODE_LABELS[w.travel_mode] }} · {{ w.party_size }}人</text>
        </view>
        <button class="mini-btn reject" @click="onRemoveMember(w)">移出</button>
      </view>
    </view>
    </view>
  </view>

  <view v-else class="loading-page">
    <NavBar title="行程与成员管理" :show-back="true" />
    <view class="loading-inner">
      <text>正在加载管理面板...</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { api } from '@/api'
import NavBar from '@/components/NavBar.vue'
import { ActivityDetail, ActivityStatus, Registration, TRAVEL_MODE_LABELS } from '@/types/hiking'
import { formatMemberName, formatRegGroupSummary } from '@/utils/format'

const activityId = ref('')
const detail = ref<ActivityDetail | null>(null)

async function load(force = false) {
  if (!activityId.value) return
  try {
    detail.value = await api.getActivityDetail(activityId.value, { force })
  } catch (err: any) {
    uni.showToast({ title: err.message || '加载失败', icon: 'none' })
  }
}

onLoad((options) => {
  activityId.value = options?.id ? decodeURIComponent(options.id) : ''
  if (activityId.value) {
    const cached = api.getCachedActivityDetail(activityId.value)
    if (cached) detail.value = cached
  }
})

onShow(() => {
  load(false)
})

onPullDownRefresh(async () => {
  await load(true)
  uni.stopPullDownRefresh()
})

function goEdit() {
  uni.navigateTo({
    url: `/pages/create/index?mode=edit&id=${encodeURIComponent(activityId.value)}`,
  })
}

function goClone() {
  uni.navigateTo({
    url: `/pages/create/index?mode=clone&id=${encodeURIComponent(activityId.value)}`,
  })
}

function onChangeStatus(status: ActivityStatus) {
  const titleMap: Record<ActivityStatus, string> = {
    OPEN: '确认恢复报名？',
    CLOSED: '确认提前截止报名？',
    CANCELLED: '确认取消本场行程？',
  }
  const contentMap: Record<ActivityStatus, string> = {
    OPEN: '恢复后队友可继续报名和换车。',
    CLOSED: '截止后队友无法自助报名或取消，你仍可在管理页调整。',
    CANCELLED: '取消后行程将展示为已取消状态，请同时在微信群通知队友。',
  }
  uni.showModal({
    title: titleMap[status],
    content: contentMap[status],
    confirmColor: status === 'CANCELLED' ? '#B84238' : '#5A3921',
    success: async (res) => {
      if (!res.confirm) return
      try {
        detail.value = await api.updateActivityStatus(activityId.value, status)
        uni.showToast({ title: '状态已更新', icon: 'success' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '操作失败', icon: 'none' })
      }
    },
  })
}

function onDeleteActivity() {
  uni.showModal({
    title: '确认永久删除本场行程？',
    content: '将彻底删除行程本身、所有报名名单、搭车车辆记录及相关上传图片，无法恢复。',
    confirmText: '永久删除',
    confirmColor: '#B84238',
    success: async (res) => {
      if (!res.confirm) return
      uni.showLoading({ title: '正在删除...' })
      try {
        await api.deleteActivity(activityId.value)
        uni.hideLoading()
        uni.showToast({ title: '已彻底删除', icon: 'success' })
        setTimeout(() => {
          uni.reLaunch({ url: '/pages/index/index' })
        }, 400)
      } catch (err: any) {
        uni.hideLoading()
        uni.showToast({ title: err.message || '删除失败', icon: 'none' })
      }
    },
  })
}

async function onReview(reg: Registration, decision: 'approve' | 'reject', allowOverflow = false) {
  try {
    detail.value = await api.reviewRegistration(reg._id, decision, allowOverflow)
    uni.showToast({ title: decision === 'approve' ? '已通过' : '已婉拒', icon: 'success' })
  } catch (err: any) {
    if (err.errCode === 'CAPACITY_FULL') {
      uni.showModal({
        title: '当前名额已满',
        content: '是否临时扩容并直接通过该报名申请？',
        confirmText: '扩容并通过',
        success: (res) => {
          if (res.confirm) onReview(reg, 'approve', true)
        },
      })
      return
    }
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
  }
}

function onRemoveMember(reg: Registration) {
  const isDriver = reg.travel_mode === 'DRIVE_SHARE'
  uni.showModal({
    title: `移出 ${reg.user_nickname}`,
    content: isDriver
      ? '该成员是搭车车主，移出后其车上搭车队友将自动回到待搭车池。'
      : '移出后释放的名额将自动递补给候补队友。',
    confirmColor: '#C9443D',
    success: async (res) => {
      if (!res.confirm) return
      try {
        detail.value = await api.cancelRegistration(reg._id)
        uni.showToast({ title: '已移出', icon: 'success' })
      } catch (err: any) {
        uni.showToast({ title: err.message || '操作失败', icon: 'none' })
      }
    },
  })
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background-color: $color-bg;
}

.content {
  padding: 24rpx 28rpx;
}

.loading-page {
  min-height: 100vh;
  background-color: $color-bg;
}

.loading-inner {
  padding: 160rpx 40rpx;
  text-align: center;
  color: $color-text-muted;
}

.block {
  margin-bottom: 24rpx;
  border-radius: 28rpx;
}

.act-title {
  display: block;
  font-size: 34rpx;
  font-weight: 700;
  color: $color-text;
}

.act-sub {
  display: block;
  font-size: 24rpx;
  color: $color-text-secondary;
  margin-top: 8rpx;
}

.ctrl-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  margin-top: 24rpx;
}

.ctrl-btn {
  margin: 0;
  height: 68rpx;
  line-height: 68rpx;
  padding: 0 26rpx;
  border-radius: $radius-pill;
  font-size: 25rpx;
  font-weight: 600;
  background-color: $color-surface-soft;
  color: $color-text;
}

.ctrl-btn.warn {
  background-color: $color-warning-light;
  color: $color-warning;
}

.ctrl-btn.danger {
  background-color: $color-danger-light;
  color: $color-danger;
}

.ctrl-btn.ok {
  background-color: $color-primary;
  color: #ffffff;
}

.block-title {
  display: block;
  font-size: 29rpx;
  font-weight: 700;
  color: $color-text;
  margin-bottom: 12rpx;
}

.empty-txt {
  font-size: 24rpx;
  color: $color-text-muted;
  padding: 20rpx 0;
}

.member-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 18rpx 0;
  border-top: 1rpx solid $color-border;
}

.member-info {
  flex: 1;
  min-width: 0;
}

.member-name {
  display: block;
  font-size: 27rpx;
  font-weight: 600;
  color: $color-text;
}

.member-meta {
  display: block;
  font-size: 23rpx;
  color: $color-text-secondary;
  margin-top: 4rpx;
}

.member-remark {
  display: block;
  font-size: 22rpx;
  color: $color-text-muted;
  margin-top: 4rpx;
}

.action-btns {
  display: flex;
  gap: 10rpx;
  flex-shrink: 0;
}

.mini-btn {
  margin: 0;
  height: 58rpx;
  line-height: 58rpx;
  padding: 0 22rpx;
  border-radius: $radius-pill;
  font-size: 23rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.mini-btn.approve {
  background-color: $color-primary;
  color: #f9f7f2;
}

.mini-btn.reject {
  background-color: $color-danger-light;
  color: $color-danger;
}
</style>
