<template>
  <view class="page">
    <!-- 自定义沉浸导航栏（左侧品牌标识，避开右上微信胶囊） -->
    <NavBar theme="light" :show-back="false">
      <template #left>
        <view class="brand-lockup">
          <view class="sun-mark" />
          <text class="brand-name">荒野拾光同行</text>
        </view>
      </template>
    </NavBar>

    <view class="container safe-bottom">
      <!-- 轻盈杂志感欢迎头 + 个人资料入口（位于胶囊下方，永不遮挡） -->
      <view class="intro-row">
        <view class="intro-left">
          <text class="intro-kicker">WILDERNESS LIGHT</text>
          <text class="intro-headline">山野有光，同行出发</text>
        </view>
        <view class="profile-pill" @click="showProfile = true">
          <image
            v-if="user && user.avatar_url"
            class="pill-avatar"
            :src="user.avatar_url"
            mode="aspectFill"
          />
          <view v-else class="pill-avatar pill-placeholder">
            <text>{{ userInitial }}</text>
          </view>
          <view class="pill-meta">
            <text class="pill-name">{{ profileDisplayName }}</text>
            <text class="pill-sub">{{ profileComplete ? '编辑资料' : '同步微信资料' }}</text>
          </view>
        </view>
      </view>

      <!-- 曜石黑主行动区 -->
      <view class="cta-row">
        <button class="btn-primary create-cta" @click="goCreate">+ 发起同行行程</button>
        <button
          v-if="createdTotal > 0 || createdList.length > 0"
          class="btn-outline clone-cta"
          @click="onPickCloneActivity"
        >
          复用历史
        </button>
      </view>

      <!-- 杂志风下划线 Tabs + 右侧极简搜索图标 -->
      <view class="editorial-tabs">
        <view
          class="tab-btn"
          :class="activeTab === 'joined' ? 'active' : ''"
          @click="switchTab('joined')"
        >
          <text>我参与的</text>
          <text v-if="joinedTabCount > 0" class="tab-num">{{ joinedTabCount }}</text>
        </view>
        <view
          class="tab-btn"
          :class="activeTab === 'created' ? 'active' : ''"
          @click="switchTab('created')"
        >
          <text>我发起的</text>
          <text v-if="createdTabCount > 0" class="tab-num">{{ createdTabCount }}</text>
        </view>
        <view
          class="tab-search-trigger"
          :class="searchOpen || isSearching ? 'active' : ''"
          @click="toggleSearchBar"
        >
          <view class="mag-icon">
            <view class="mag-lens" />
            <view class="mag-handle" />
          </view>
        </view>
      </view>

      <!-- 展开式极简搜索栏 -->
      <view v-if="searchOpen" class="search-bar-row">
        <view class="search-input-wrap">
          <view class="mag-icon sm">
            <view class="mag-lens" />
            <view class="mag-handle" />
          </view>
          <input
            v-model="searchQuery"
            class="search-input"
            :focus="searchFocus"
            confirm-type="search"
            placeholder="搜索标题、集合点、轨迹、星期..."
            placeholder-style="color: #9AA9A3"
            @focus="searchFocus = true"
            @blur="searchFocus = false"
            @confirm="onSearchConfirm"
          />
          <view v-if="searchQuery" class="search-clear" @click="clearSearchQuery">
            <text class="search-clear-txt">×</text>
          </view>
        </view>
        <text class="search-cancel" @click="closeSearch">取消</text>
      </view>

      <!-- 两段式搜索提示条 -->
      <view
        v-if="searchOpen && isSearching && (cloudSearching || canOfferCloudSearch || isCloudResultActive)"
        class="search-scope-bar"
      >
        <text v-if="cloudSearching" class="scope-hint">正在搜索全部历史行程...</text>
        <template v-else-if="canOfferCloudSearch">
          <text class="scope-hint">当前仅筛选已加载的行程</text>
          <text class="scope-action" @click="triggerCloudSearch">搜索全部历史 ›</text>
        </template>
        <text v-else-if="isCloudResultActive" class="scope-hint">
          已搜索全部历史 · 共匹配 {{ cloudTotalMatches }} 场
        </text>
      </view>

      <!-- 行程列表（AllTrails / Airbnb 大封面卡片风格） -->
      <view v-if="loading" class="empty-card card">
        <text class="empty-sub">正在加载行程...</text>
      </view>

      <view v-else-if="currentList.length === 0 && isSearching" class="empty-card card">
        <text class="empty-title">未找到包含「{{ searchQuery.trim() }}」的行程</text>
        <text
          v-if="otherTabMatchCount > 0"
          class="empty-cross-link"
          @click="switchToOtherTab"
        >
          「{{ activeTab === 'joined' ? '我发起的' : '我参与的' }}」有 {{ otherTabMatchCount }} 条匹配 · 点击切换 ›
        </text>
        <view
          v-if="canOfferCloudSearch && !cloudSearching"
          class="empty-cloud-btn"
          @click="triggerCloudSearch"
        >
          <text>在全部历史中搜索「{{ searchQuery.trim() }}」›</text>
        </view>
        <text v-else-if="cloudSearching" class="empty-sub empty-searching">正在搜索全部历史...</text>
        <text class="empty-reset-btn" @click="clearSearchQuery">清空搜索</text>
      </view>

      <view v-else-if="currentList.length === 0" class="empty-card card">
        <view class="empty-sun" />
        <text class="empty-title">
          {{ activeTab === 'joined' ? '还没有已报名的行程' : '开启你的第一场同行' }}
        </text>
        <text class="empty-sub">
          {{
            activeTab === 'joined'
              ? '点开微信群里的行程卡片，即可查看轨迹并选座拼车'
              : '填好两步路 / 六只脚轨迹与集合地点，一键转发到群'
          }}
        </text>
      </view>

      <view
        v-for="item in currentList"
        :key="item._id"
        class="route-card"
        @click="goDetail(item._id)"
      >
        <RouteCover :activity="item" :height-rpx="272" :rounded="true">
          <template v-if="item.my_badge" #topRight>
            <view class="my-cover-badge">
              <text>{{ item.my_badge }}</text>
            </view>
          </template>
        </RouteCover>

        <view class="route-body">
          <view class="route-title-row">
            <text class="route-title">{{ item.title }}</text>
          </view>

          <view class="route-meta">
            <text class="meta-text">{{ formatShortDateTime(item.start_time) }}</text>
            <text class="meta-dot">·</text>
            <text class="meta-text truncate">{{ item.meeting_point_name }}</text>
          </view>

          <view v-if="item.max_participants > 0" class="cap-bar">
            <view class="cap-fill" :style="{ width: getProgressPercent(item) + '%' }" />
          </view>

          <view class="route-foot">
            <view class="foot-left">
              <text class="count-strong">{{ item.confirmed_count }}</text>
              <text class="count-total">
                /{{ item.max_participants > 0 ? item.max_participants : '不限' }} 人同行
              </text>
              <text v-if="item.available_seats > 0" class="amber-pill">
                余 {{ item.available_seats }} 车位
              </text>
              <text v-if="item.waitlist_count > 0" class="warn-pill">
                候补 {{ item.waitlist_count }}
              </text>
              <text v-if="item.is_creator && item.pending_count > 0" class="danger-pill">
                待审 {{ item.pending_count }}
              </text>
            </view>
            <view class="foot-right">
              <text
                v-if="item.is_creator"
                class="manage-pill"
                @click.stop="goManage(item._id)"
              >
                管理
              </text>
              <text class="enter-link">进入 ›</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 分页页脚 -->
      <view
        v-if="!loading && currentList.length > 0 && !isSearching"
        class="list-footer"
      >
        <text v-if="loadingMore" class="footer-txt">正在加载更多行程...</text>
        <text
          v-else-if="currentHasMore"
          class="footer-load-btn"
          @click="loadMoreForTab(activeTab)"
        >
          加载更多行程
        </text>
        <text
          v-else-if="currentTotal > 0 && currentList.length >= 5"
          class="footer-txt"
        >
          已显示全部 {{ currentTotal }} 场行程
        </text>
      </view>
    </view>

    <ProfileModal
      :visible="showProfile"
      :user="user"
      :reason-tip="profileReasonTip"
      @close="onCloseProfile"
      @saved="onProfileSaved"
    />

    <CloneHistoryModal
      :visible="showCloneModal"
      :activities="createdList"
      :has-more="createdHasMore"
      :loading-more="loadingMore"
      :total="createdTotal"
      @load-more="loadMoreForTab('created')"
      @close="showCloneModal = false"
      @select="onSelectCloneActivity"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onPullDownRefresh, onReachBottom, onShow } from '@dcloudio/uni-app'
import { api } from '@/api'
import CloneHistoryModal from '@/components/CloneHistoryModal.vue'
import NavBar from '@/components/NavBar.vue'
import ProfileModal from '@/components/ProfileModal.vue'
import RouteCover from '@/components/RouteCover.vue'
import { ActivitySummary, UserProfile } from '@/types/hiking'
import { formatShortDateTime } from '@/utils/format'
import { isDefaultNickname, isProfileComplete } from '@/utils/profile'
import { matchesActivityQuery } from '@/utils/search'

const HOME_PAGE_SIZE = 15

const activeTab = ref<'joined' | 'created'>('created')
const joinedList = ref<ActivitySummary[]>([])
const createdList = ref<ActivitySummary[]>([])
const joinedPage = ref(1)
const createdPage = ref(1)
const joinedHasMore = ref(false)
const createdHasMore = ref(false)
const joinedTotal = ref(0)
const createdTotal = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const showProfile = ref(false)
const showCloneModal = ref(false)
const profileReasonTip = ref('')
const user = ref<UserProfile | null>(api.getCachedUser())
const searchOpen = ref(false)
const searchFocus = ref(false)
const searchQuery = ref('')
const cloudSearchKeyword = ref('')
const cloudSearching = ref(false)
const cloudSearchJoined = ref<ActivitySummary[]>([])
const cloudSearchCreated = ref<ActivitySummary[]>([])
let loadedOnce = false
let hasUserSwitchedTab = false
let pendingAfterProfile: (() => void) | null = null

// 冷启动 0ms 本地快照渲染（SWR：首次 onShow 仍在后台静默拉取最新第 1 页）
const persistedOverview = api.getPersistedOverview()
if (persistedOverview) {
  joinedList.value = persistedOverview.joined
  createdList.value = persistedOverview.created
  joinedHasMore.value = persistedOverview.joinedHasMore
  createdHasMore.value = persistedOverview.createdHasMore
  joinedTotal.value = persistedOverview.joinedTotal
  createdTotal.value = persistedOverview.createdTotal
  if (persistedOverview.joined.length > 0 && persistedOverview.created.length === 0) {
    activeTab.value = 'joined'
  }
}

const isSearching = computed(() => Boolean(searchQuery.value.trim()))

const isCloudResultActive = computed(
  () => isSearching.value && cloudSearchKeyword.value === searchQuery.value.trim(),
)

const canOfferCloudSearch = computed(
  () =>
    isSearching.value &&
    !isCloudResultActive.value &&
    (joinedHasMore.value || createdHasMore.value),
)

const filteredJoined = computed(() => {
  if (!isSearching.value) return joinedList.value
  if (isCloudResultActive.value) return cloudSearchJoined.value
  return joinedList.value.filter((a) => matchesActivityQuery(a, searchQuery.value))
})

const filteredCreated = computed(() => {
  if (!isSearching.value) return createdList.value
  if (isCloudResultActive.value) return cloudSearchCreated.value
  return createdList.value.filter((a) => matchesActivityQuery(a, searchQuery.value))
})

const joinedTabCount = computed(() =>
  isSearching.value ? filteredJoined.value.length : joinedTotal.value,
)

const createdTabCount = computed(() =>
  isSearching.value ? filteredCreated.value.length : createdTotal.value,
)

const cloudTotalMatches = computed(
  () => cloudSearchJoined.value.length + cloudSearchCreated.value.length,
)

const currentList = computed(() =>
  activeTab.value === 'joined' ? filteredJoined.value : filteredCreated.value,
)

const currentHasMore = computed(() =>
  activeTab.value === 'joined' ? joinedHasMore.value : createdHasMore.value,
)

const currentTotal = computed(() =>
  activeTab.value === 'joined' ? joinedTotal.value : createdTotal.value,
)

const otherTabMatchCount = computed(() =>
  activeTab.value === 'joined' ? filteredCreated.value.length : filteredJoined.value.length,
)

watch(searchQuery, (val) => {
  if (val.trim() !== cloudSearchKeyword.value) {
    resetCloudSearch()
  }
})

function resetCloudSearch() {
  cloudSearchKeyword.value = ''
  cloudSearchJoined.value = []
  cloudSearchCreated.value = []
}

async function triggerCloudSearch() {
  const keyword = searchQuery.value.trim()
  if (!keyword || cloudSearching.value) return
  cloudSearching.value = true
  try {
    const res = await api.searchMyActivities(keyword, 'all')
    if (searchQuery.value.trim() !== keyword) return
    cloudSearchJoined.value = res.joined
    cloudSearchCreated.value = res.created
    cloudSearchKeyword.value = keyword
  } catch (err: any) {
    uni.showToast({ title: err.message || '历史搜索失败，请稍后重试', icon: 'none' })
  } finally {
    cloudSearching.value = false
  }
}

function onSearchConfirm() {
  if (canOfferCloudSearch.value) {
    triggerCloudSearch()
  }
}

function toggleSearchBar() {
  if (searchOpen.value) {
    closeSearch()
    return
  }
  searchOpen.value = true
  searchFocus.value = false
  nextTick(() => {
    searchFocus.value = true
  })
}

function clearSearchQuery() {
  searchQuery.value = ''
  resetCloudSearch()
  searchFocus.value = false
  nextTick(() => {
    searchFocus.value = true
  })
}

function closeSearch() {
  searchFocus.value = false
  searchQuery.value = ''
  resetCloudSearch()
  searchOpen.value = false
}

function switchToOtherTab() {
  hasUserSwitchedTab = true
  activeTab.value = activeTab.value === 'joined' ? 'created' : 'joined'
}

const profileComplete = computed(() => isProfileComplete(user.value))

const profileDisplayName = computed(() => {
  const nick = user.value?.nickname?.trim() || ''
  if (!nick || isDefaultNickname(nick)) return '待同步微信'
  return nick
})

const userInitial = computed(() => {
  const name = user.value?.nickname?.trim() || ''
  if (!name || isDefaultNickname(name)) return '山'
  return name.slice(0, 1)
})

function appendUniqueById(existing: ActivitySummary[], incoming: ActivitySummary[]): ActivitySummary[] {
  const seen = new Set(existing.map((item) => item._id))
  const merged = [...existing]
  incoming.forEach((item) => {
    if (!seen.has(item._id)) {
      seen.add(item._id)
      merged.push(item)
    }
  })
  return merged
}

async function loadData(force = false) {
  const isEmpty = joinedList.value.length === 0 && createdList.value.length === 0
  if (isEmpty) loading.value = true
  try {
    user.value = await api.ensureSession()
    const overview = await api.listMyActivitiesOverview({ force, pageSize: HOME_PAGE_SIZE })
    joinedList.value = overview.joined
    createdList.value = overview.created
    joinedPage.value = 1
    createdPage.value = 1
    joinedHasMore.value = overview.joinedHasMore
    createdHasMore.value = overview.createdHasMore
    joinedTotal.value = overview.joinedTotal
    createdTotal.value = overview.createdTotal
    loadedOnce = true
    if (!hasUserSwitchedTab && overview.joined.length > 0 && overview.created.length === 0) {
      activeTab.value = 'joined'
    }
  } catch (err: any) {
    uni.showToast({ title: err.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

async function loadMoreForTab(tab: 'joined' | 'created') {
  if (loadingMore.value) return
  const hasMore = tab === 'joined' ? joinedHasMore.value : createdHasMore.value
  if (!hasMore) return
  const nextPage = (tab === 'joined' ? joinedPage.value : createdPage.value) + 1
  loadingMore.value = true
  try {
    const res = await api.listMyActivitiesPage(tab, nextPage, HOME_PAGE_SIZE)
    if (tab === 'joined') {
      joinedList.value = appendUniqueById(joinedList.value, res.items)
      joinedPage.value = res.page
      joinedHasMore.value = res.hasMore
      joinedTotal.value = res.total
    } else {
      createdList.value = appendUniqueById(createdList.value, res.items)
      createdPage.value = res.page
      createdHasMore.value = res.hasMore
      createdTotal.value = res.total
    }
  } catch (err: any) {
    uni.showToast({ title: err.message || '加载更多失败', icon: 'none' })
  } finally {
    loadingMore.value = false
  }
}

onShow(() => {
  if (loadedOnce && !api.isOverviewStale()) return
  loadData(false)
})

onPullDownRefresh(async () => {
  resetCloudSearch()
  await loadData(true)
  uni.stopPullDownRefresh()
})

onReachBottom(() => {
  if (isSearching.value || loading.value) return
  loadMoreForTab(activeTab.value)
})

function switchTab(tab: 'joined' | 'created') {
  hasUserSwitchedTab = true
  activeTab.value = tab
}

function getProgressPercent(item: ActivitySummary): number {
  if (item.max_participants <= 0) return 0
  return Math.min(100, Math.round((item.confirmed_count / item.max_participants) * 100))
}

function requireProfile(tip: string, action: () => void): boolean {
  if (isProfileComplete(user.value)) return true
  profileReasonTip.value = tip
  pendingAfterProfile = action
  showProfile.value = true
  return false
}

function goCreate() {
  if (!requireProfile('发起行程前请先同步微信头像与昵称，方便队友认出你。', () => {
    uni.navigateTo({ url: '/pages/create/index' })
  })) return
  uni.navigateTo({ url: '/pages/create/index' })
}

function goDetail(id: string) {
  uni.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(id)}` })
}

function goManage(id: string) {
  uni.navigateTo({ url: `/pages/manage/index?id=${encodeURIComponent(id)}` })
}

function onPickCloneActivity() {
  const doPick = () => {
    showCloneModal.value = true
  }
  if (!requireProfile('复用行程前请先同步微信头像与昵称，方便队友认出你。', doPick)) return
  doPick()
}

function onSelectCloneActivity(activityId: string) {
  uni.navigateTo({
    url: `/pages/create/index?mode=clone&id=${encodeURIComponent(activityId)}`,
  })
}

function onCloseProfile() {
  showProfile.value = false
  profileReasonTip.value = ''
  pendingAfterProfile = null
}

function onProfileSaved(updated: UserProfile) {
  user.value = updated
  showProfile.value = false
  profileReasonTip.value = ''
  const next = pendingAfterProfile
  pendingAfterProfile = null
  loadData(true)
  if (next) next()
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background-color: $color-bg;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.sun-mark {
  width: 24rpx;
  height: 24rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, #f3be7a 0%, #c97a2b 100%);
  box-shadow: 0 0 12rpx rgba(201, 122, 43, 0.45);
}

.brand-name {
  font-size: 30rpx;
  font-weight: 800;
  color: $color-text;
  letter-spacing: 1rpx;
}

.container {
  padding: 24rpx 28rpx 40rpx;
}

.intro-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.intro-left {
  flex: 1;
  min-width: 0;
}

.intro-kicker {
  display: block;
  font-size: 19rpx;
  font-weight: 700;
  letter-spacing: 3rpx;
  color: $color-accent;
  margin-bottom: 6rpx;
}

.intro-headline {
  display: block;
  font-size: 40rpx;
  font-weight: 800;
  color: $color-text;
  letter-spacing: -0.5rpx;
}

.profile-pill {
  display: flex;
  align-items: center;
  gap: 12rpx;
  background-color: #ffffff;
  border: 1rpx solid $color-border;
  border-radius: $radius-pill;
  padding: 8rpx 20rpx 8rpx 8rpx;
  box-shadow: 0 6rpx 18rpx rgba(20, 26, 23, 0.05);
  max-width: 250rpx;
  flex-shrink: 0;
}

.pill-avatar {
  width: 60rpx;
  height: 60rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.pill-placeholder {
  background-color: $color-primary;
  color: #fff9f0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  font-weight: 700;
}

.pill-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.pill-name {
  font-size: 23rpx;
  font-weight: 700;
  color: $color-text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.25;
}

.pill-sub {
  font-size: 19rpx;
  color: $color-text-muted;
  line-height: 1.25;
}

.cta-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 30rpx;
}

.create-cta {
  flex: 1;
  margin: 0;
  height: 92rpx;
  line-height: 92rpx;
}

.clone-cta {
  margin: 0;
  height: 92rpx;
  line-height: 89rpx;
  padding: 0 32rpx;
  flex-shrink: 0;
}

.editorial-tabs {
  display: flex;
  align-items: center;
  gap: 36rpx;
  border-bottom: 1.5rpx solid $color-border;
  margin-bottom: 22rpx;
}

.tab-search-trigger {
  margin-left: auto;
  width: 60rpx;
  height: 60rpx;
  margin-bottom: 10rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: transparent;
}

.tab-search-trigger.active {
  background-color: $color-accent-light;
}

.mag-icon {
  position: relative;
  width: 30rpx;
  height: 30rpx;
}

.mag-icon.sm {
  width: 26rpx;
  height: 26rpx;
  flex-shrink: 0;
}

.mag-lens {
  position: absolute;
  top: 2rpx;
  left: 2rpx;
  width: 20rpx;
  height: 20rpx;
  border-radius: 50%;
  border: 3.5rpx solid $color-text-secondary;
  box-sizing: border-box;
}

.mag-icon.sm .mag-lens {
  width: 18rpx;
  height: 18rpx;
  border-width: 3rpx;
  border-color: $color-text-muted;
}

.tab-search-trigger.active .mag-lens {
  border-color: $color-accent;
}

.mag-handle {
  position: absolute;
  right: 3rpx;
  bottom: 3rpx;
  width: 10rpx;
  height: 3.5rpx;
  border-radius: 999rpx;
  background-color: $color-text-secondary;
  transform: rotate(45deg);
  transform-origin: right center;
}

.mag-icon.sm .mag-handle {
  width: 8rpx;
  height: 3rpx;
  background-color: $color-text-muted;
}

.tab-search-trigger.active .mag-handle {
  background-color: $color-accent;
}

.search-bar-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 24rpx;
}

.search-input-wrap {
  flex: 1;
  min-width: 0;
  height: 76rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 0 18rpx 0 24rpx;
  background-color: #ffffff;
  border-radius: $radius-pill;
  border: 1.5rpx solid $color-border;
  box-shadow: 0 4rpx 14rpx rgba(20, 26, 23, 0.04);
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 72rpx;
  font-size: 26rpx;
  color: $color-text;
  background: transparent;
}

.search-clear {
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background-color: #d7e0dc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.search-clear-txt {
  color: #ffffff;
  font-size: 24rpx;
  line-height: 1;
}

.search-cancel {
  font-size: 26rpx;
  font-weight: 600;
  color: $color-text-secondary;
  flex-shrink: 0;
  padding: 8rpx 4rpx;
}

.empty-cross-link {
  display: block;
  margin-top: 14rpx;
  font-size: 24rpx;
  font-weight: 700;
  color: $color-accent;
}

.empty-reset-btn {
  display: inline-block;
  margin-top: 18rpx;
  padding: 10rpx 28rpx;
  border-radius: $radius-pill;
  background-color: $color-bg;
  border: 1.5rpx solid $color-border;
  font-size: 24rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.search-scope-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 0 8rpx;
  margin-top: -8rpx;
  margin-bottom: 20rpx;
}

.scope-hint {
  font-size: 22rpx;
  color: $color-text-muted;
}

.scope-action {
  font-size: 22rpx;
  font-weight: 700;
  color: $color-accent;
  flex-shrink: 0;
}

.empty-cloud-btn {
  display: inline-block;
  margin-top: 18rpx;
  margin-right: 14rpx;
  padding: 10rpx 28rpx;
  border-radius: $radius-pill;
  background-color: $color-accent-light;
  font-size: 24rpx;
  font-weight: 700;
  color: $color-accent;
}

.empty-searching {
  margin-top: 14rpx;
}

.list-footer {
  padding: 10rpx 0 18rpx;
  text-align: center;
}

.footer-txt {
  font-size: 23rpx;
  color: $color-text-muted;
}

.footer-load-btn {
  display: inline-block;
  padding: 12rpx 34rpx;
  border-radius: $radius-pill;
  background-color: #ffffff;
  border: 1.5rpx solid $color-border;
  font-size: 24rpx;
  font-weight: 600;
  color: $color-text-secondary;
}

.tab-btn {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding-bottom: 18rpx;
  font-size: 28rpx;
  font-weight: 500;
  color: $color-text-muted;
}

.tab-btn.active {
  color: $color-text;
  font-weight: 800;
}

.tab-btn.active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1.5rpx;
  height: 5rpx;
  border-radius: 3rpx;
  background-color: $color-accent;
}

.tab-num {
  font-size: 21rpx;
  font-weight: 700;
  color: $color-accent;
  background-color: $color-accent-light;
  padding: 0 12rpx;
  border-radius: 999rpx;
  line-height: 1.5;
}

.empty-card {
  padding: 80rpx 40rpx;
  text-align: center;
}

.empty-sun {
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  margin: 0 auto 24rpx;
  background: linear-gradient(145deg, #faefe2 0%, #e7b57c 100%);
}

.empty-title {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  color: $color-text;
  margin-bottom: 10rpx;
}

.empty-sub {
  display: block;
  font-size: 24rpx;
  color: $color-text-muted;
  line-height: 1.65;
}

.route-card {
  background-color: #ffffff;
  border-radius: $radius-md;
  overflow: hidden;
  border: 1rpx solid $color-border;
  box-shadow: 0 12rpx 34rpx rgba(20, 26, 23, 0.06);
  margin-bottom: 28rpx;
}

.my-cover-badge {
  background-color: rgba(201, 122, 43, 0.92);
  color: #ffffff;
  font-size: 20rpx;
  font-weight: 700;
  padding: 5rpx 16rpx;
  border-radius: 999rpx;
}

.route-body {
  padding: 24rpx 26rpx 24rpx;
}

.route-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.route-title {
  font-size: 34rpx;
  font-weight: 800;
  color: $color-text;
  line-height: 1.3;
}

.route-meta {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-top: 10rpx;
}

.meta-text {
  font-size: 24rpx;
  color: $color-text-secondary;
}

.meta-dot {
  color: $color-text-muted;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.cap-bar {
  margin-top: 20rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background-color: #efebe2;
  overflow: hidden;
}

.cap-fill {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #1c5c47 0%, #c97a2b 100%);
}

.route-foot {
  margin-top: 16rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.foot-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.count-strong {
  font-size: 30rpx;
  font-weight: 800;
  color: $color-text;
}

.count-total {
  font-size: 23rpx;
  color: $color-text-muted;
  margin-left: -4rpx;
}

.amber-pill {
  font-size: 21rpx;
  font-weight: 700;
  background-color: $color-accent-light;
  color: $color-accent;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
}

.warn-pill {
  font-size: 21rpx;
  font-weight: 700;
  background-color: $color-warning-light;
  color: $color-warning;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
}

.danger-pill {
  font-size: 21rpx;
  font-weight: 700;
  background-color: $color-danger-light;
  color: $color-danger;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
}

.foot-right {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.manage-pill {
  background-color: $color-primary;
  color: #fff9f0;
  font-size: 21rpx;
  font-weight: 700;
  padding: 6rpx 20rpx;
  border-radius: 999rpx;
}

.enter-link {
  font-size: 24rpx;
  font-weight: 700;
  color: $color-text;
  flex-shrink: 0;
}
</style>
