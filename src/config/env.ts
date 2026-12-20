/**
 * 数据源模式开关：
 * - 'auto'  ：检测到已绑定 uniCloud 支付宝云空间时自动走云端；未绑定时自动降级为本地演示数据，方便零配置预览交互
 * - 'cloud' ：强制使用 uniCloud 云端
 * - 'mock'  ：强制使用本地存储演示模式
 */
export const DATA_MODE: 'auto' | 'cloud' | 'mock' = 'cloud'

/**
 * 微信云开发/uniCloud 是否可用（未在 HBuilderX 绑定支付宝云服务空间时 importObject 不可用或抛错）
 */
export function hasUniCloudRuntime(): boolean {
  try {
    return typeof uniCloud !== 'undefined' && typeof uniCloud?.importObject === 'function'
  } catch {
    return false
  }
}

export function shouldTryCloud(): boolean {
  if (DATA_MODE === 'mock') return false
  if (DATA_MODE === 'cloud') return true
  return hasUniCloudRuntime()
}
