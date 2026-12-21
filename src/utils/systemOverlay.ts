function getCurrentPageRoute(): string {
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    const last = pages && pages.length > 0 ? pages[pages.length - 1] : null
    return String((last && last.route) || '')
  } catch {
    return ''
  }
}

const MAX_OVERLAY_SKIP_MS = 3 * 60 * 1000

let pendingOverlay: { route: string; openedAt: number } | null = null

export function markSystemOverlayOpening(): void {
  pendingOverlay = {
    route: getCurrentPageRoute(),
    openedAt: Date.now(),
  }
}

export function clearSystemOverlayOpening(): void {
  pendingOverlay = null
}

/**
 * 消费一次性的系统原生浮层（大图预览 / 地图查看）返回标记。
 * 仅在当前页面路由一致且停留不超过 3 分钟时跳过本次 onShow 自动重刷。
 */
export function consumeSystemOverlayReturn(): boolean {
  if (!pendingOverlay) return false
  const snapshot = pendingOverlay
  pendingOverlay = null
  const currentRoute = getCurrentPageRoute()
  if (snapshot.route && currentRoute && snapshot.route !== currentRoute) {
    return false
  }
  return Date.now() - snapshot.openedAt <= MAX_OVERLAY_SKIP_MS
}

export function previewImageWithGuard(options: UniApp.PreviewImageOptions): void {
  markSystemOverlayOpening()
  const userFail = options.fail
  uni.previewImage({
    ...options,
    fail: (err) => {
      clearSystemOverlayOpening()
      if (typeof userFail === 'function') userFail(err)
    },
  })
}

export function openLocationWithGuard(options: UniApp.OpenLocationOptions): void {
  markSystemOverlayOpening()
  const userFail = options.fail
  uni.openLocation({
    ...options,
    fail: (err) => {
      clearSystemOverlayOpening()
      if (typeof userFail === 'function') userFail(err)
    },
  })
}
