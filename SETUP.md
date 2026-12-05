# 互通 · 说明与维护

两台 iPhone 之间的私密通道：文字/图片/文件（可撤回）、共享待办、共享笔记。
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

---

## 日常使用

| 想做的事 | 怎么操作 |
|---|---|
| 发文字 | 底部输入框 → 右侧粉色 ↑ |
| 发照片 | 输入框左边 **＋** → 拍照 / 照片图库（自动压缩） |
| 发文件 | **＋** → 文件 |
| 看大图 | 点聊天里的图片 |
| 撤回消息 | 长按自己刚发的那条 → 撤回（**2 分钟内**，双方同时消失） |
| 加待办 | 清单页 → 输入 → 回车；点圆圈打勾，点 ✕ 删除 |
| 写笔记 | 笔记页 → 新建；边打边自动保存 |

撤回后两边都只留一行灰字「你撤回了一条消息 / 对方撤回了一条消息」，原内容在服务器上也会被清空。
超过 2 分钟长按只提示「撤不回了」，不会动数据。

---

## 改代码后怎么更新

代码在本机 `C:\Users\Merry Christmas\Apps\links\`（就是 GitHub 仓库的克隆，`git remote` 已配好密钥）。

1. 改文件
2. `git add -A && git commit -m "说明" && git push`
3. GitHub Pages 自动构建，约 1 分钟
4. 手机杀掉 App 重开（新版 Service Worker 接管）

> 资源是「缓存优先」，所以每次改动都要把 `sw.js` 里的 `VERSION` 加一（当前 `link-v1.2.0`），否则手机可能还跑旧文件。

---

## 常见问题

**登录报「邮箱或密码不对」**
→ Supabase → Authentication → Users 看用户是否存在；忘记密码在该用户菜单里重置。

**发消息对方收不到**
→ SQL Editor 重跑 `supabase/schema.sql`（可重复执行，不丢数据），然后两台手机杀掉 App 重开。

**图片一直空白 / 上传失败**
→ `files` 存储桶或策略没建好，重跑 `schema.sql`。

**撤回没反应**
→ 只有自己发的、2 分钟内的消息能撤；超过就只提示。若提示「撤回失败」，多半是网络断了，重连后重试。

**整页白屏**
→ 多半是仓库里缺文件。根目录应有：`index.html` `app.js` `styles.css` `sw.js` `manifest.webmanifest` `supabase.js` 和 4 个 png。

**免费额度**
→ 500MB 数据库 + 1GB 文件存储。唯一注意：Supabase 免费项目**连续 7 天无人访问会暂停**，后台点 **Restore** 即可，数据不丢。

**数据在谁手里**
→ 全在你自己的 Supabase 项目里，行级安全只允许这两个账号读写，文件桶私有。`sb_publishable_...` 是前端公钥，公开无风险；`sb_secret_...` 千万别外传。

---

## 文件说明

```
links/
├── index.html           界面结构（含手绘小图案 SVG）
├── styles.css           样式（奶油底 + 粉彩主题，自动深色模式）
├── app.js               全部逻辑（含内置服务器配置 DEFAULT_CFG、撤回逻辑）
├── sw.js                Service Worker（离线外壳，当前版本 link-v1.2.0）
├── manifest.webmanifest PWA 配置
├── _headers             安全响应头（GitHub Pages 不读，留给其他托管用）
├── *.png                应用图标（4 个，同一套小图案）
├── supabase.js          supabase-js（本地打包，不依赖 CDN）
└── supabase/schema.sql  数据库初始化脚本
```

> 地图功能已移除，`leaflet.js` / `leaflet.css` 也已删除，仓库里不再有定位相关代码。
