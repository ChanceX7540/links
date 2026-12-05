# 互通 · 说明与维护

两台 iPhone 之间的私密通道：文字/图片/文件、共享待办、共享笔记、互相看位置。
它是 PWA（网页应用），添加到主屏幕后全屏运行，和原生 App 几乎没区别。

**线上地址**：https://chancex7540.github.io/links/

```
  你的手机 ─┐
            ├── GitHub Pages（托管网页，免费）
  对方手机 ─┘            │
                        └── Supabase（免费后端：账号 / 数据库 / 实时推送 / 文件存储）
                    项目 ukhaccbbuftehspnvmwp（新加坡）
```

服务器地址和公钥已经写进 `app.js` 的 `DEFAULT_CFG`，手机上**不需要**再填任何配置。

---

## 两台手机第一次安装

1. **Safari** 打开 https://chancex7540.github.io/links/ （必须 Safari，微信/Chrome 内打开不行）
2. 底部 **分享** → 往下 **添加到主屏幕** → **添加**
3. 从桌面点「互通」图标打开（全屏，没有地址栏）
4. 用各自账号登录（两台手机登**不同**的账号）
5. 第一次登录会让你填名字 —— 填对方能认出来的

> iOS 的定位权限跟着「Safari 网站」走：设置 → 隐私与安全性 → 定位服务 → Safari 网站。

---

## 日常使用

| 想做的事 | 怎么操作 |
|---|---|
| 发文字 | 底部输入框 → 右侧蓝色 ↑ |
| 发照片 | 输入框左边 **＋** → 拍照 / 照片图库（自动压缩） |
| 发文件 | **＋** → 文件 |
| 看大图 | 点聊天里的图片 |
| 加待办 | 清单页 → 输入 → 回车；点圆圈打勾，点 ✕ 删除 |
| 写笔记 | 笔记页 → 新建；边打边自动保存 |
| 看位置 | 地图页 → 打开「共享我的位置」→ 允许定位 |

位置只在开关打开时上报，关掉立即从服务器删除；App 退到后台 iOS 会暂停更新，重开自动恢复。

---

## 改代码后怎么更新

1. 改 `C:\Users\Merry Christmas\Apps\link-app\` 里的 `index.html` / `app.js` / `styles.css`
2. 复制到 `dist\`（**扁平结构**：所有文件在同一层，没有子文件夹）
3. GitHub 仓库 → **Code** → **添加文件 → 上传文件** → 把改过的文件拖进去 → **提交更改**
4. 手机下拉刷新或杀掉 App 重开。Pages 缓存最长 10 分钟

> **目录必须扁平**。GitHub 网页上传不支持拖文件夹，所以 `icons/`、`vendor/` 里的文件现在都直接放在根目录，代码里的引用也去掉了前缀。

---

## 常见问题

**登录报「邮箱或密码不对」**
→ Supabase → Authentication → Users 看用户是否存在；忘记密码在该用户菜单里重置。

**发消息对方收不到**
→ SQL Editor 重跑 `supabase/schema.sql`（可重复执行，不丢数据），然后两台手机杀掉 App 重开。

**图片一直空白 / 上传失败**
→ `files` 存储桶或策略没建好，重跑 `schema.sql`。

**地图一片空白**
→ 高德瓦片偶尔抽风，会自动回退 OpenStreetMap。隔一会儿切回地图页重试，不影响位置数据。

**整页白屏**
→ 多半是上传漏了文件。仓库根目录应有：`index.html` `app.js` `styles.css` `sw.js` `manifest.webmanifest` `supabase.js` `leaflet.js` `leaflet.css` 和 4 个 png。

**免费额度**
→ 500MB 数据库 + 1GB 文件存储。唯一注意：Supabase 免费项目**连续 7 天无人访问会暂停**，后台点 **Restore** 即可，数据不丢。

**数据在谁手里**
→ 全在你自己的 Supabase 项目里，行级安全只允许这两个账号读写，文件桶私有。`sb_publishable_...` 是前端公钥，公开无风险；`sb_secret_...` 千万别外传。

---

## 文件说明

```
link-app/
├── index.html           界面结构
├── styles.css           样式（iOS 风格，自动深色模式）
├── app.js               全部逻辑（含内置服务器配置 DEFAULT_CFG）
├── sw.js                Service Worker（离线外壳，当前版本 link-v1.1.0）
├── manifest.webmanifest PWA 配置
├── _headers             安全响应头（GitHub Pages 不读，留给其他托管用）
├── *.png                应用图标（4 个）
├── supabase.js          supabase-js（本地打包，不依赖 CDN）
├── leaflet.js/.css      地图库
├── dist/                待上传副本（扁平，与根目录同构）
└── supabase/schema.sql  数据库初始化脚本
```
