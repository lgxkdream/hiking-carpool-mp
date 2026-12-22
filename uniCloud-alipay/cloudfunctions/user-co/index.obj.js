'use strict'

const {
  code2Session,
  signToken,
  verifyToken,
  msgSecCheck,
  imgSecCheck,
  isCloudFileId,
  resolveTempUrlMap,
  applyTempUrl,
  preserveCloudId,
} = require('wx-auth')

const db = uniCloud.database()
const usersCol = db.collection('hiking_users')

const DEFAULT_NICKNAME_RE = /^山友_[A-Z0-9]{4}$/

async function safeDeleteCloudFiles(fileList) {
  const targets = [...new Set((fileList || []).filter(isCloudFileId))]
  if (targets.length === 0) return
  try {
    await uniCloud.deleteFile({ fileList: targets })
  } catch (err) {
    console.warn('[user-co] deleteFile ignored:', err && err.message)
  }
}

function formatUser(doc) {
  return {
    openid: doc.openid,
    nickname: doc.nickname || '',
    avatar_url: doc.avatar_url || '',
    created_at: doc.created_at || Date.now(),
    updated_at: doc.updated_at || Date.now(),
  }
}

module.exports = {
  async wxLogin(params = {}) {
    const { code } = params
    let openid
    try {
      const session = await code2Session(code)
      openid = session.openid
    } catch (err) {
      return {
        errCode: (err && err.errCode) || 'LOGIN_FAIL',
        errMsg: (err && err.message) || '微信登录校验失败',
      }
    }
    const now = Date.now()

    const queryRes = await usersCol.where({ openid }).limit(1).get()
    let userDoc = queryRes.data && queryRes.data[0]

    if (!userDoc) {
      const newDoc = {
        openid,
        nickname: '',
        avatar_url: '',
        created_at: now,
        updated_at: now,
      }
      await usersCol.add(newDoc)
      userDoc = newDoc
    }

    const token = signToken(openid)
    const urlMap = await resolveTempUrlMap([userDoc.avatar_url])
    return {
      errCode: 0,
      data: {
        token,
        user: formatUser({ ...userDoc, avatar_url: applyTempUrl(userDoc.avatar_url, urlMap) }),
      },
    }
  },

  async getProfile(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) {
      return { errCode: 'UNAUTHORIZED', errMsg: '登录状态已过期，请重试' }
    }
    const queryRes = await usersCol.where({ openid }).limit(1).get()
    const userDoc = queryRes.data && queryRes.data[0]
    if (!userDoc) {
      return {
        errCode: 0,
        data: {
          openid,
          nickname: '',
          avatar_url: '',
          created_at: Date.now(),
          updated_at: Date.now(),
        },
      }
    }
    const urlMap = await resolveTempUrlMap([userDoc.avatar_url])
    return {
      errCode: 0,
      data: formatUser({ ...userDoc, avatar_url: applyTempUrl(userDoc.avatar_url, urlMap) }),
    }
  },

  async updateProfile(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) {
      return { errCode: 'UNAUTHORIZED', errMsg: '登录状态已过期，请重试' }
    }
    const nickname = String(params.nickname || '').trim().slice(0, 20)
    const avatarUrl = String(params.avatar_url || '').trim()

    if (!avatarUrl) {
      return { errCode: 'INVALID_PARAM', errMsg: '请先同步微信头像' }
    }
    if (!nickname || DEFAULT_NICKNAME_RE.test(nickname)) {
      return { errCode: 'INVALID_PARAM', errMsg: '请先填入微信昵称' }
    }

    try {
      await msgSecCheck(openid, nickname)
    } catch (err) {
      return {
        errCode: (err && err.errCode) || 'UPDATE_FAIL',
        errMsg: (err && err.message) || '内容安全校验未通过',
      }
    }

    const now = Date.now()
    const queryRes = await usersCol.where({ openid }).limit(1).get()
    const existing = queryRes.data && queryRes.data[0]
    const storedAvatar = preserveCloudId(avatarUrl, existing ? [existing.avatar_url] : [])
    const oldAvatar = existing ? String(existing.avatar_url || '').trim() : ''

    if (!existing || storedAvatar !== oldAvatar) {
      try {
        await imgSecCheck(openid, storedAvatar, { scene: 1 })
      } catch (err) {
        if (err && err.errCode === 'CONTENT_RISKY' && isCloudFileId(storedAvatar)) {
          await safeDeleteCloudFiles([storedAvatar])
        }
        return {
          errCode: (err && err.errCode) || 'CONTENT_RISKY',
          errMsg: (err && err.message) || '头像图片可能包含违规内容，请更换后再试',
        }
      }
    }

    if (existing) {
      await usersCol.doc(existing._id).update({
        nickname,
        avatar_url: storedAvatar,
        updated_at: now,
      })
      if (oldAvatar && oldAvatar !== storedAvatar && isCloudFileId(oldAvatar)) {
        await safeDeleteCloudFiles([oldAvatar])
      }
    } else {
      await usersCol.add({
        openid,
        nickname,
        avatar_url: storedAvatar,
        created_at: now,
        updated_at: now,
      })
    }

    // 同步历史活跃记录上的冗余昵称与头像（按单条 doc 更新，兼容支付宝云限制）
    const [actRes, regRes, carRes] = await Promise.all([
      db.collection('hiking_activities').where({ creator_openid: openid }).field({ _id: true }).limit(500).get(),
      db.collection('hiking_registrations').where({ user_openid: openid }).field({ _id: true }).limit(500).get(),
      db.collection('hiking_cars').where({ driver_openid: openid }).field({ _id: true }).limit(500).get(),
    ])

    await Promise.all([
      ...(actRes.data || []).map((doc) =>
        db.collection('hiking_activities').doc(doc._id).update({
          creator_nickname: nickname,
          creator_avatar: storedAvatar,
        }),
      ),
      ...(regRes.data || []).map((doc) =>
        db.collection('hiking_registrations').doc(doc._id).update({
          user_nickname: nickname,
          user_avatar: storedAvatar,
        }),
      ),
      ...(carRes.data || []).map((doc) =>
        db.collection('hiking_cars').doc(doc._id).update({
          driver_nickname: nickname,
          driver_avatar: storedAvatar,
        }),
      ),
    ])

    const urlMap = await resolveTempUrlMap([storedAvatar])
    return {
      errCode: 0,
      data: {
        openid,
        nickname,
        avatar_url: applyTempUrl(storedAvatar, urlMap),
        updated_at: now,
      },
    }
  },

  async checkImage(params = {}) {
    const openid = verifyToken(params.token)
    if (!openid) {
      return { errCode: 'UNAUTHORIZED', errMsg: '登录状态已过期，请重试' }
    }
    const fileId = String(params.fileId || '').trim()
    if (!fileId || !isCloudFileId(fileId)) {
      return { errCode: 'INVALID_PARAM', errMsg: '图片地址无效' }
    }
    const sceneNum = Number(params.scene)
    const scene = [1, 2, 3, 4].includes(sceneNum) ? sceneNum : 2

    try {
      const res = await imgSecCheck(openid, fileId, { scene })
      return {
        errCode: 0,
        data: {
          passed: true,
          traceId: (res && res.traceId) || '',
        },
      }
    } catch (err) {
      if (err && err.errCode === 'CONTENT_RISKY') {
        await safeDeleteCloudFiles([fileId])
      }
      return {
        errCode: (err && err.errCode) || 'CONTENT_RISKY',
        errMsg: (err && err.message) || '图片可能包含违规内容，请更换后再试',
      }
    }
  },
}
