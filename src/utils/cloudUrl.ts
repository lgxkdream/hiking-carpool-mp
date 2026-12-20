/**
 * 将支付宝云 cloud://env-xxx/path 转换为微信小程序可直接渲染的 https://env-xxx.normal.cloudstatic.cn/path
 */
export function normalizeCloudImageUrl(val?: string | null): string {
  const s = String(val || '').trim()
  if (!s) return ''
  const match = s.match(/^cloud:\/\/(env-[^/]+)\/(.+)$/)
  if (!match) return s
  const envId = match[1]
  const rawPath = match[2].replace(/^\/+/, '')
  return `https://${envId}.normal.cloudstatic.cn/${rawPath}`
}
