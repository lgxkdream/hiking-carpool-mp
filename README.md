# 荒野拾光同行 · 徒步行程与顺路搭车微信小程序

基于 **uni-app (Vue 3 + TypeScript + Vite) + uniCloud（支付宝云免费空间）** 实现的纯微信群徒步组队与顺路搭车工具。**无需购买服务器、无需购买独立数据库、无需购买备案域名**。

## 目录结构

```text
hiking-carpool-mp/
├── src/
│   ├── api/
│   │   ├── index.ts                # 统一 API 层（auto 自动识别云端/本地演示模式）
│   │   └── mockEngine.ts           # 本地 Storage 持久化演示引擎（内置 1 条示例活动）
│   ├── components/
│   │   ├── CarCard.vue             # 搭车车辆卡片（座位槽位可视化、选座/锁座/移出）
│   │   ├── DisclaimerModal.vue     # 户外 AA 免责声明弹窗
│   │   ├── ProfileModal.vue        # 微信合规头像/群昵称设置弹窗
│   │   └── RegistrationSheet.vue   # 报名 / 修改出行弹窗（含同伴、4种出行方式）
│   ├── config/env.ts               # DATA_MODE: 'auto' | 'cloud' | 'mock'
│   ├── pages/
│   │   ├── index/index.vue         # 首页（我的活动工作台 + 历史活动复用）
│   │   ├── create/index.vue        # 发起 / 编辑 / 复制活动页（两步路/六只脚轻引用）
│   │   ├── detail/index.vue        # 活动详情页（搭车看板、待搭车池、转发卡片、复制接龙）
│   │   └── manage/index.vue        # 发起人管理页（审核通过/婉拒、移出成员、截止/取消）
│   ├── types/hiking.ts             # 全量 TypeScript 类型定义
│   └── utils/                      # 免责声明、日期格式化、动态分享标题、群接龙文本生成
└── uniCloud-alipay/
    ├── database/db_init.json       # 4 张云数据库集合 Schema 与索引定义
    └── cloudfunctions/
        ├── common/wx-auth/         # 微信 code2Session、HMAC Token、msgSecCheck / 图片安全校验
        ├── user-co/                # 登录、资料同步与图片安全校验云对象
        └── hiking-co/              # 活动/报名/搭车/候补事务云对象（全单条 doc 原子更新）
```

---

## 一、零配置本地预览（立刻看交互）

项目内置了 `DATA_MODE = 'auto'`：在尚未绑定 uniCloud 支付宝云空间时，会自动使用 `mockEngine.ts` + 预置示例活动（香山大环线），可直接体验发活动、报名带同伴、选座、待搭车池捞人、锁座、复制接龙清单等完整流程。

```bash
cd /Users/lgxkdream/Documents/work/code/other/hiking-carpool-mp
npm install
npm run type-check      # TypeScript 类型检查
npm run build:mp-weixin # 编译生成 dist/build/mp-weixin
```

打开 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) → 导入目录 `dist/build/mp-weixin` → 使用测试号即可预览（开发阶段也可运行 `npm run dev:mp-weixin` 实时监听编译）。

---

## 二、傻瓜式 0 元上线步骤（照着从第 1 步点到第 6 步）

### 第 1 步：准备账号与两个客户端软件

1. **注册个人微信小程序 & 拿到 AppID / AppSecret**
   - 打开 [微信公众平台](https://mp.weixin.qq.com/) → 点击右上角「立即注册」→ 账号类型选 **小程序** → 主体类型选 **个人**（按提示扫码完成实名）。
   - 登录后台，依次点击左侧菜单：**开发管理 → 开发设置 → 开发者ID**。
   - 复制并保存好这两个值（后面第 3 步要用）：
     - `AppID(小程序ID)`
     - `AppSecret(小程序密钥)`（点击「生成/重置」后扫码查看，**只显示一次，立刻复制保存**）
2. **下载微信开发者工具**
   - 打开 [微信开发者工具下载页](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) → 下载并安装稳定版（Mac Apple 芯片选 arm64，Intel 选 x64）。
3. **注册 DCloud 开发者账号并实名**
   - 打开 [DCloud 开发者中心](https://dev.dcloud.net.cn/) → 注册账号并完成实名认证（开通免费云空间的前置要求）。
4. **下载 HBuilderX**
   - 打开 [HBuilderX 下载页](https://www.dcloud.io/hbuilderx.html) → 下载「正式版 / 标准版」并安装，打开后用上一步的 DCloud 账号登录。

---

### 第 2 步：创建免费的「支付宝云」数据库与云函数空间

1. 打开 [uniCloud Web 控制台](https://unicloud.dcloud.net.cn/)，用 DCloud 账号登录。
2. 点击 **新建服务空间** → 云服务商务必选 **支付宝云** → 套餐选 **免费版 / 开发者版** → 填写空间名称（如 `hiking-carpool`）→ 点击确定创建。
   - ⚠️ 不要选阿里云空间（官方已渐进下线）。
3. 创建完成后，点进该服务空间 → 进入 **服务空间总览**（或 **云存储 / 域名信息**），把页面上显示的 **平台自带域名** 复制记下来（一般包含接口域名与云存储/静态域名），后面第 5 步要填到微信后台。
   - 如有界面位置疑问，可对照 [uniCloud 快速上手文档](https://doc.dcloud.net.cn/uniCloud/quickstart.html) 查看「微信小程序配置域名」一节。

---

### 第 3 步：填写 2 个配置文件（把第 1 步的值填进去）

1. **修改 `src/manifest.json`**
   - 找到 `mp-weixin.appid`，把空字符串改成你的真实 `AppID`：
     ```json
     "mp-weixin": {
       "appid": "wx1234567890abcdef"
     }
     ```
2. **修改云端登录配置**
   - 打开 `uniCloud-alipay/cloudfunctions/common/wx-auth/config.json`（推荐先同目录复制一份命名为 `config.local.json`，已加入 `.gitignore`，避免密钥误提交到仓库）。
   - 顺手在终端跑下面这行命令，生成一个安全的随机 `TOKEN_SECRET`：
     ```bash
     openssl rand -hex 24
     ```
   - 填入 3 个值：
     ```json
     {
       "WX_APPID": "wx1234567890abcdef",
       "WX_APPSECRET": "这里填你刚刚复制的 AppSecret",
       "TOKEN_SECRET": "这里填 openssl 生成的那串 48 位随机字符"
     }
     ```

---

### 第 4 步：在 HBuilderX 里右键 4 次，把数据库和云函数部署上去

用 HBuilderX 打开本目录 `/Users/lgxkdream/Documents/work/code/other/hiking-carpool-mp`，在左侧项目树中**按顺序**执行下面 4 次右键操作：

1. 右键 `uniCloud-alipay` → **关联云服务空间或项目** → 选中第 2 步创建的 **支付宝云空间**。
2. 右键 `uniCloud-alipay/database/db_init.json` → **初始化云数据库**（自动创建 4 张表和索引，提示成功即可）。
3. 右键 `uniCloud-alipay/cloudfunctions/common/wx-auth` → **上传公共模块**。
4. 分别右键 `uniCloud-alipay/cloudfunctions/user-co` 和 `uniCloud-alipay/cloudfunctions/hiking-co` → **上传部署**。

---

### 第 5 步：在微信公众平台配免域名白名单（不用自己买域名）

1. 打开 [微信公众平台](https://mp.weixin.qq.com/) 登录。
2. 左侧菜单依次点击：**开发管理 → 开发设置 → 服务器域名 → 修改**（需管理员扫码确认）。
3. 把第 2 步从 [uniCloud Web 控制台](https://unicloud.dcloud.net.cn/) 复制的**支付宝云官方域名**分别填进去（注意都以 `https://` 开头，不带末尾斜杠）：
   - `request 合法域名`：填支付宝云的云函数/API 域名
   - `uploadFile 合法域名`：填支付宝云的文件上传域名
   - `downloadFile 合法域名`：填支付宝云的云存储/文件下载域名
   - （具体域名以你服务空间总览页面展示为准，详情见 [uniCloud 快速上手文档](https://doc.dcloud.net.cn/uniCloud/quickstart.html)）
4. 点击 **保存并提交**。

---

### 第 6 步：编译、真机自测、备案并提审上线

1. **在终端重新编译**（确保第 3 步填好的 `AppID` 编译进产物）：
   ```bash
   cd /Users/lgxkdream/Documents/work/code/other/hiking-carpool-mp
   npm run build:mp-weixin
   ```
2. **用微信开发者工具导入并上传**
   - 打开 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) → 导入 `dist/build/mp-weixin` → `AppID` 填你的真实 `AppID`（不要再选测试号）。
   - 先点顶部 **预览**，用手机微信扫码真机测试一次：发活动 → 报名选车 → 复制接龙 → 转发给文件传输助手测试卡片打开是否正常。
   - 确认没问题后，点开发者工具右上角 **上传**（版本号填 `1.0.0`，备注填 `首发 MVP`）。
3. **回到 [微信公众平台](https://mp.weixin.qq.com/) 完成上线前最后 4 件事**：
   - **设置类目**（`设置 → 基本设置 → 服务类目`）：优先选择 **`工具 > 效率`** 或 **`工具 > 备忘录`**（不要选社交/交友类）。
   - **填写隐私保护指引**（`设置 → 服务内容声明 → 用户隐私保护指引`）：仅勾选声明：
     - 用户主动填写的「昵称、头像」（用于活动名单展示）
     - 「位置信息」（仅用于发活动选择集合点与导航）
   - **小程序备案**（`设置 → 小程序备案`，**0 元免费**，不需要域名和服务器，按提示拍照身份证+人脸识别，审核约 3~7 个工作日）。
   - **个人微信认证 & 提交审核**：按后台提示完成个人主体认证后，进入 `管理 → 版本管理 → 开发版本`，点击刚上传的 `1.0.0` 右侧 **提交审核**；审核通过后点击 **发布** 即可正式发到微信群里用。

> 合规小贴士：全站已避开「收款、押金、退款、交友、广场」等敏感词，费用均按线下 AA 备注展示，个人主体过审更顺滑。

---

## 三、核心安全与并发保证

- **单条文档事务防超卖**：`hiking-co` 在报名占名额、搭车选座/换车、车主捞人、取消自动递补候补队列时均使用 `db.startTransaction()` + 单条 `.doc(id).get()/.update()`，严格兼容支付宝云事务约束，防止多人抢最后一个车位超载。
- **防幽灵车位**：车主减少座位数不得小于已占座人数；车主取消报名或切换为自驾不搭车时，会自动停用车辆并将车内所有搭车队友移回「待搭车池」并写入顶部提醒。
- **内容安全校验**：发活动标题、描述、补充免责、用户昵称、报名备注及车辆备注已接入 `msg_sec_check` v2 文本安全校验；用户上传的头像、行程封面、路线截图与群二维码已接入 `img_sec_check` 同步拦截 + `media_check_async` v2 异步检测（命中风险自动拦截并清理云存储文件），填入 `WX_APPID`/`WX_APPSECRET` 后自动生效。
