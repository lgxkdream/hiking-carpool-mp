'use strict'

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000

let cachedConfig = null
let accessTokenCache = {
  token: '',
  expiresAt: 0,
}

function loadConfig() {
  if (cachedConfig) return cachedConfig
  const localPath = path.join(__dirname, 'config.local.json')
  const defaultPath = path.join(__dirname, 'config.json')
  const target = fs.existsSync(localPath) ? localPath : defaultPath
  const raw = JSON.parse(fs.readFileSync(target, 'utf-8'))
  cachedConfig = {
    appId: process.env.WX_APPID || raw.WX_APPID || '',
    appSecret: process.env.WX_APPSECRET || raw.WX_APPSECRET || '',
    tokenSecret: process.env.TOKEN_SECRET || raw.TOKEN_SECRET || 'dev-secret-change-me',
  }
  return cachedConfig
}

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith('REPLACE_WITH_')
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function base64UrlDecode(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  return Buffer.from(padded, 'base64').toString('utf-8')
}

function signToken(openid) {
  const { tokenSecret } = loadConfig()
  const payload = base64UrlEncode(
    JSON.stringify({
      openid,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
  )
  const sig = crypto
    .createHmac('sha256', tokenSecret)
    .update(payload)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
  return `${payload}.${sig}`
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, sig] = parts
  const { tokenSecret } = loadConfig()
  const expectedSig = crypto
    .createHmac('sha256', tokenSecret)
    .update(payload)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  const sigBuf = Buffer.from(sig)
  const expectedBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null
  }

  try {
    const data = JSON.parse(base64UrlDecode(payload))
    if (!data || !data.openid || !data.exp || data.exp < Date.now()) {
      return null
    }
    return data.openid
  } catch (err) {
    return null
  }
}

function requireOpenid(token) {
  const openid = verifyToken(token)
  if (!openid) {
    const error = new Error('登录状态已过期，请重试')
    error.errCode = 'UNAUTHORIZED'
    throw error
  }
  return openid
}

async function code2Session(code) {
  if (!code) {
    throw new Error('缺少微信登录凭证 code')
  }
  const { appId, appSecret } = loadConfig()
  if (!isConfigured(appId) || !isConfigured(appSecret)) {
    throw new Error('请先在 uniCloud-alipay/cloudfunctions/common/wx-auth/config.json 填写 WX_APPID 和 WX_APPSECRET')
  }

  const res = await uniCloud.httpclient.request('https://api.weixin.qq.com/sns/jscode2session', {
    method: 'GET',
    data: {
      appid: appId,
      secret: appSecret,
      js_code: code,
      grant_type: 'authorization_code',
    },
    dataType: 'json',
    timeout: 8000,
  })

  const data = res && res.data ? res.data : {}
  if (data.errcode || !data.openid) {
    throw new Error(data.errmsg || '微信登录校验失败')
  }
  return {
    openid: data.openid,
    unionid: data.unionid || '',
  }
}

async function getAccessToken(forceRefresh = false) {
  const { appId, appSecret } = loadConfig()
  if (!isConfigured(appId) || !isConfigured(appSecret)) return ''
  if (!forceRefresh && accessTokenCache.token && accessTokenCache.expiresAt > Date.now() + 60 * 1000) {
    return accessTokenCache.token
  }

  const res = await uniCloud.httpclient.request('https://api.weixin.qq.com/cgi-bin/token', {
    method: 'GET',
    data: {
      grant_type: 'client_credential',
      appid: appId,
      secret: appSecret,
    },
    dataType: 'json',
    timeout: 8000,
  })
  const data = res && res.data ? res.data : {}
  if (!data.access_token) return ''
  accessTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 7200) * 1000,
  }
  return data.access_token
}

function isTokenExpiredErrcode(errcode) {
  return errcode === 40001 || errcode === 42001 || errcode === 40014
}

/**
 * 微信文本内容安全校验（msg_sec_check v2）
 * 若尚未配置 WX_APPID/WX_APPSECRET 或接口超时，则平稳降级放行，避免阻塞开发联调
 */
async function msgSecCheck(openid, content) {
  const text = String(content || '').trim()
  if (!text) return true
  const { appId, appSecret } = loadConfig()
  if (!isConfigured(appId) || !isConfigured(appSecret)) return true

  try {
    let accessToken = await getAccessToken(false)
    if (!accessToken) return true
    const requestOnce = async (token) => {
      const res = await uniCloud.httpclient.request(
        `https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          contentType: 'json',
          data: {
            openid,
            scene: 2,
            version: 2,
            content: text.slice(0, 2500),
          },
          dataType: 'json',
          timeout: 5000,
        },
      )
      return res && res.data ? res.data : {}
    }

    let data = await requestOnce(accessToken)
    if (isTokenExpiredErrcode(data.errcode)) {
      accessToken = await getAccessToken(true)
      if (accessToken) data = await requestOnce(accessToken)
    }

    if (data.errcode === 87014 || (data.result && data.result.suggest === 'risky')) {
      const error = new Error('输入内容可能包含违规信息，请调整后再提交')
      error.errCode = 'CONTENT_RISKY'
      throw error
    }
    return true
  } catch (err) {
    if (err && err.errCode === 'CONTENT_RISKY') throw err
    console.warn('[wx-auth] msgSecCheck degraded:', err && err.message)
    return true
  }
}

const MAX_SYNC_IMG_BYTES = 1024 * 1024

function isCloudStorageHost(hostname) {
  const host = String(hostname || '').toLowerCase()
  return (
    host.endsWith('.normal.cloudstatic.cn') ||
    host.endsWith('.bspapp.com') ||
    host.endsWith('.tcb.qcloud.la')
  )
}

function isCloudFileId(val) {
  const s = String(val || '').trim()
  if (!s || s.startsWith('preset:') || s.startsWith('/static/')) return false
  if (s.startsWith('cloud://')) return true
  try {
    const parsed = new URL(s)
    return parsed.protocol === 'https:' && isCloudStorageHost(parsed.hostname)
  } catch (err) {
    return false
  }
}

function isTrustedImageUrl(val) {
  const s = String(val || '').trim()
  if (!s) return false
  try {
    const parsed = new URL(s)
    if (parsed.protocol !== 'https:') return false
    const host = (parsed.hostname || '').toLowerCase()
    return isCloudStorageHost(host) || host === 'thirdwx.qlogo.cn' || host === 'wx.qlogo.cn'
  } catch (err) {
    return false
  }
}

function detectImageMeta(buffer, contentTypeHeader, imageUrl) {
  if (Buffer.isBuffer(buffer) && buffer.length >= 4) {
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return { filename: 'image.png', contentType: 'image/png' }
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { filename: 'image.jpg', contentType: 'image/jpeg' }
    }
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
      return { filename: 'image.gif', contentType: 'image/gif' }
    }
    if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
      return { filename: 'image.bmp', contentType: 'image/bmp' }
    }
  }
  const ct = String(contentTypeHeader || '').toLowerCase()
  if (ct.includes('png')) return { filename: 'image.png', contentType: 'image/png' }
  if (ct.includes('gif')) return { filename: 'image.gif', contentType: 'image/gif' }
  if (ct.includes('bmp')) return { filename: 'image.bmp', contentType: 'image/bmp' }
  const lowerUrl = String(imageUrl || '').split('?')[0].toLowerCase()
  if (lowerUrl.endsWith('.png')) return { filename: 'image.png', contentType: 'image/png' }
  if (lowerUrl.endsWith('.gif')) return { filename: 'image.gif', contentType: 'image/gif' }
  if (lowerUrl.endsWith('.bmp')) return { filename: 'image.bmp', contentType: 'image/bmp' }
  return { filename: 'image.jpg', contentType: 'image/jpeg' }
}

function buildMultipartMedia(buffer, filename, contentType) {
  const boundary = `----WxImgSec${crypto.randomBytes(12).toString('hex')}`
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="media"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf-8',
  )
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8')
  return {
    boundary,
    body: Buffer.concat([head, buffer, tail]),
  }
}

async function callWxImgSecCheckSync(accessToken, buffer, filename, contentType) {
  const { boundary, body } = buildMultipartMedia(buffer, filename, contentType)
  const res = await uniCloud.httpclient.request(
    `https://api.weixin.qq.com/wxa/img_sec_check?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      content: body,
      dataType: 'json',
      timeout: 6000,
    },
  )
  return res && res.data ? res.data : {}
}

async function callWxMediaCheckAsync(accessToken, params) {
  const res = await uniCloud.httpclient.request(
    `https://api.weixin.qq.com/wxa/media_check_async?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: 'POST',
      contentType: 'json',
      data: {
        media_url: params.mediaUrl,
        media_type: 2,
        version: 2,
        scene: params.scene,
        openid: params.openid,
      },
      dataType: 'json',
      timeout: 5000,
    },
  )
  return res && res.data ? res.data : {}
}

/**
 * 微信图片内容安全校验（img_sec_check 同步拦截 + media_check_async v2 异步检测）
 * - 自动跳过空值、内置预设封面 (preset:*) 与本地静态图 (/static/*)
 * - 仅允许受信任的云存储/微信头像 HTTPS 域名，防止 SSRF
 * - 若尚未配置 WX_APPID/WX_APPSECRET 或网络异常，平稳降级放行，避免阻塞正常使用
 */
async function imgSecCheck(openid, fileIdOrUrl, options = {}) {
  const raw = String(fileIdOrUrl || '').trim()
  if (!raw || raw.startsWith('preset:') || raw.startsWith('/static/')) {
    return { passed: true, skipped: true }
  }
  const { appId, appSecret } = loadConfig()
  if (!isConfigured(appId) || !isConfigured(appSecret)) {
    return { passed: true, skipped: true }
  }

  const sceneNum = Number(options.scene)
  const scene = [1, 2, 3, 4].includes(sceneNum) ? sceneNum : 2

  try {
    const urlMap = await resolveTempUrlMap([raw])
    const httpsUrl = applyTempUrl(raw, urlMap)
    if (!isTrustedImageUrl(httpsUrl)) {
      console.warn('[wx-auth] imgSecCheck skipped untrusted url:', httpsUrl)
      return { passed: true, skipped: true }
    }

    let accessToken = await getAccessToken(false)
    if (!accessToken) return { passed: true, degraded: true }

    // 1) 同步图片安全校验（<= 1MB 时实时拦截违规图片）
    try {
      const downloadRes = await uniCloud.httpclient.request(httpsUrl, {
        method: 'GET',
        timeout: 6000,
      })
      const rawData = downloadRes && downloadRes.data
      const imgBuffer = Buffer.isBuffer(rawData)
        ? rawData
        : rawData
          ? Buffer.from(rawData)
          : Buffer.alloc(0)

      if (imgBuffer.length > 0 && imgBuffer.length <= MAX_SYNC_IMG_BYTES) {
        const contentTypeHeader =
          downloadRes && downloadRes.headers
            ? downloadRes.headers['content-type'] || downloadRes.headers['Content-Type'] || ''
            : ''
        const meta = detectImageMeta(imgBuffer, contentTypeHeader, httpsUrl)
        let syncData = await callWxImgSecCheckSync(
          accessToken,
          imgBuffer,
          meta.filename,
          meta.contentType,
        )
        if (isTokenExpiredErrcode(syncData.errcode)) {
          accessToken = await getAccessToken(true)
          if (accessToken) {
            syncData = await callWxImgSecCheckSync(
              accessToken,
              imgBuffer,
              meta.filename,
              meta.contentType,
            )
          }
        }
        if (syncData.errcode === 87014) {
          const error = new Error('图片可能包含违规内容，请更换后再试')
          error.errCode = 'CONTENT_RISKY'
          error.fileId = raw
          throw error
        }
        if (syncData.errcode && syncData.errcode !== 0) {
          console.warn('[wx-auth] img_sec_check non-zero:', syncData.errcode, syncData.errmsg)
        }
      } else if (imgBuffer.length > MAX_SYNC_IMG_BYTES) {
        console.warn('[wx-auth] img_sec_check skipped oversize image:', imgBuffer.length)
      }
    } catch (syncErr) {
      if (syncErr && syncErr.errCode === 'CONTENT_RISKY') throw syncErr
      console.warn('[wx-auth] img_sec_check sync degraded:', syncErr && syncErr.message)
    }

    // 2) 官方 v2 异步图片安全校验（media_check_async，支持最高 10MB）
    let traceId = ''
    try {
      let asyncData = await callWxMediaCheckAsync(accessToken, {
        openid,
        mediaUrl: httpsUrl,
        scene,
      })
      if (isTokenExpiredErrcode(asyncData.errcode)) {
        accessToken = await getAccessToken(true)
        if (accessToken) {
          asyncData = await callWxMediaCheckAsync(accessToken, {
            openid,
            mediaUrl: httpsUrl,
            scene,
          })
        }
      }
      if (
        asyncData.errcode === 87014 ||
        (asyncData.result && asyncData.result.suggest === 'risky')
      ) {
        const error = new Error('图片可能包含违规内容，请更换后再试')
        error.errCode = 'CONTENT_RISKY'
        error.fileId = raw
        throw error
      }
      if (asyncData.errcode && asyncData.errcode !== 0) {
        console.warn('[wx-auth] media_check_async non-zero:', asyncData.errcode, asyncData.errmsg)
      }
      traceId = asyncData.trace_id || ''
    } catch (asyncErr) {
      if (asyncErr && asyncErr.errCode === 'CONTENT_RISKY') throw asyncErr
      console.warn('[wx-auth] media_check_async degraded:', asyncErr && asyncErr.message)
    }

    return { passed: true, traceId }
  } catch (err) {
    if (err && err.errCode === 'CONTENT_RISKY') throw err
    console.warn('[wx-auth] imgSecCheck degraded:', err && err.message)
    return { passed: true, degraded: true }
  }
}

async function imgSecCheckBatch(openid, fileList, options = {}) {
  const targets = [
    ...new Set(
      (fileList || [])
        .map((item) => String(item || '').trim())
        .filter((item) => item && !item.startsWith('preset:') && !item.startsWith('/static/')),
    ),
  ]
  if (targets.length === 0) return []
  return Promise.all(targets.map((item) => imgSecCheck(openid, item, options)))
}

/**
 * 将支付宝云 cloud://env-xxx/path 转换为公有 CDN 直链 https://env-xxx.normal.cloudstatic.cn/path
 */
function alipayCloudIdToPublicUrl(val) {
  const s = String(val || '').trim()
  const match = s.match(/^cloud:\/\/(env-[^/]+)\/(.+)$/)
  if (!match) return ''
  const envId = match[1]
  const rawPath = match[2].replace(/^\/+/, '')
  return `https://${envId}.normal.cloudstatic.cn/${rawPath}`
}

/**
 * 批量将支付宝云/腾讯云 cloud:// fileID 转换为小程序可直接渲染的 https:// URL
 * - 支付宝云优先直转 normal.cloudstatic.cn 永久链接（避免 getTempFileURL 静默失败与 600s 过期）
 * - 非支付宝云（非 env- 开头）继续回退到 uniCloud.getTempFileURL
 */
async function resolveTempUrlMap(values) {
  const uniqueIds = [
    ...new Set(
      (values || [])
        .map((v) => String(v || '').trim())
        .filter((v) => v.startsWith('cloud://')),
    ),
  ]
  const map = {}
  if (uniqueIds.length === 0) return map

  const fallbackIds = []
  uniqueIds.forEach((id) => {
    const publicUrl = alipayCloudIdToPublicUrl(id)
    if (publicUrl) {
      map[id] = publicUrl
    } else {
      fallbackIds.push(id)
    }
  })

  const chunkSize = 50
  for (let i = 0; i < fallbackIds.length; i += chunkSize) {
    const chunk = fallbackIds.slice(i, i + chunkSize)
    try {
      const res = await uniCloud.getTempFileURL({ fileList: chunk })
      if (!res || !Array.isArray(res.fileList)) {
        console.warn('[wx-auth] getTempFileURL returned unexpected result:', res && (res.errMsg || res.message || res.code))
        continue
      }
      res.fileList.forEach((item) => {
        const url = item && (item.tempFileURL || item.download_url)
        if (item && item.fileID && url) {
          map[item.fileID] = url
        }
      })
    } catch (err) {
      console.warn('[wx-auth] getTempFileURL degraded:', err && err.message)
    }
  }
  return map
}

function applyTempUrl(val, urlMap) {
  const s = String(val || '').trim()
  if (!s) return ''
  return (urlMap && urlMap[s]) || s
}

/**
 * 若前端提交回的是已解析的 https 临时链接且未更换文件，还原为原 cloud:// fileID，避免 DB 存入过期链接或误删旧文件
 */
function preserveCloudId(incoming, existingCloudIds) {
  const s = String(incoming || '').trim()
  if (!s || s.startsWith('preset:') || s.startsWith('/static/') || s.startsWith('cloud://')) {
    return s
  }
  const cleanIncomingPath = s.split('?')[0]
  for (const oldId of existingCloudIds || []) {
    const oldStr = String(oldId || '').trim()
    if (!oldStr.startsWith('cloud://')) continue
    const suffix = oldStr.replace(/^cloud:\/\/[^/]+/, '')
    if (suffix && cleanIncomingPath.endsWith(suffix)) {
      return oldStr
    }
  }
  return s
}

module.exports = {
  signToken,
  verifyToken,
  requireOpenid,
  code2Session,
  msgSecCheck,
  imgSecCheck,
  imgSecCheckBatch,
  isCloudFileId,
  isTrustedImageUrl,
  alipayCloudIdToPublicUrl,
  resolveTempUrlMap,
  applyTempUrl,
  preserveCloudId,
}
