# 维护审计

## 已完成的工程改造

- 使用 Biome 静态检查 TypeScript 和工具脚本，`npm run lint` 同时检查 `configs/` 的格式
- 长文件门禁（`noExcessiveLinesPerFile`）暂被关闭，标记历史大文件并推动后续拆分
- 将 Vite 移入开发依赖
- 将 Wrangler 固定为开发依赖并更新锁文件
- 提取得分、波次、首领、掉落、碰撞和导弹转向规则
- 从 `main.ts` 提取游戏状态、机库、升级界面和自动测试
- 增加 Playwright Chromium 冒烟测试、失败追踪和截图
- 增加 30 秒稳定性测试入口
- 增加帧时间、对象池和编队分离统计

这些改动保持玩法数值和渲染数据结构不变。对象池、TypedArray、实例化网格、共享材质和临时向量仍按原方式运行。

## 质量门禁

`npm run check` 现在依次执行 Biome 检查、Vitest、类型检查和生产构建。`npm run check:all` 还会运行 `npm run test:e2e`，覆盖除 `@soak` 之外的浏览器测试。CI 使用 `npm run test:e2e:smoke`。稳定性测试单独执行 `npm run test:e2e:soak`。

Biome 的推荐规则作为 CI 门禁（错误级别阻断合并）。函数级复杂度检查由 oxlint 承担（`npm run lint:complexity`，圈复杂度上限 20、嵌套深度 4、单函数 120 行，错误级阻断），补足 Biome 不提供圈复杂度指标的缺口。长文件门禁（`noExcessiveLinesPerFile`）在 Biome 侧暂被关闭，用于标记历史大文件并推动后续拆分。

Wrangler 已固定在项目依赖中，团队成员不会因全局安装版本不同得到不同部署行为。

## 模块边界

`main.ts` 已缩小为组合入口和主循环。状态、机库、升级和自动测试拥有独立模块。

`EnemyManager` 已将波次、首领参数和掉落规则移入纯函数模块。普通敌机与首领的运行时行为仍集中，后续拆分需要依靠 Playwright 和稳定性测试保护。

`Projectiles` 已使用独立碰撞和导弹转向函数。运行时类继续保存高性能数组和对象池，避免为了文件整齐改变数据布局。

## 性能观测

`RuntimeMetrics` 记录：

- 平均、95 分位和最大帧时间
- 敌机、子弹、导弹和粒子峰值
- 子弹、导弹、粒子、敌机和掉落物对象池缺口
- 编队分离累计检查量与单帧峰值

Playwright 自动驾驶测试会检查对象池没有耗尽。30 秒稳定性测试额外检查编队分离单帧不超过 120 对。

当前普通敌机活跃数量受波次上限约束，`O(n²)` 分离计算仍处于可控范围。只有性能记录显示该段占用明显后，才考虑均匀网格或其他空间索引。

## 许愿池部署

许愿池把玩家反馈发往同源的 Cloudflare Pages Function（`functions/api/feedback.js`），由它写入一个 KV 命名空间。排行榜（`src/services/leaderboard.ts`）走独立的外部 Worker `guan-arcade-api`，二者互不依赖。

部署前需要一个 KV 命名空间。仓库已包含 `wrangler.toml`，用 `[[kv_namespaces]]` 把 `FEEDBACK_KV` 绑定到 neonvoid 项目，所以正常 `npm run deploy` 就会自动生效，无需再手动在仪表盘绑定：

```bash
# wrangler 是项目开发依赖，用 npx 调用（不要直接写 wrangler）
npx wrangler kv namespace create FEEDBACK_KV
```

记下返回的 `id`，填进 `wrangler.toml` 里 `[[kv_namespaces]]` 的 `id` 字段即可（已预填本次创建的命名空间 id）。如需改用仪表盘绑定，也可在 Workers & Pages → neonvoid → 设置 → 函数 → KV 命名空间绑定里手动添加 `FEEDBACK_KV`。未绑定时空端会返回 `503`，前端提示投入失败，不会静默丢弃反馈。

查看反馈有两种方式：

- 命令行：`wrangler kv key list --binding FEEDBACK_KV`
- 网页：部署后访问 `/feedback-admin.html`，输入查看口令即可看到列表（按时间倒序）。查看页由 `public/feedback-admin.html` 提供，数据来自同源 `GET /api/feedback`。

`GET /api/feedback` 需要一个口令，通过 `FEEDBACK_VIEW_TOKEN` 密钥配置到 Pages 项目：

```bash
npx wrangler pages secret put FEEDBACK_VIEW_TOKEN --project-name neonvoid
```

（也可在仪表盘 → 设置 → 函数 → 环境变量里添加）。未配置时该接口返回 `401`，不会暴露反馈。注意这只是一个轻量门槛（口令随请求明文传输），用于挡住随意浏览，不构成真正的访问控制。

反馈内容仅包含游戏标识、文本、时间戳与连接 IP，不含昵称等可识别信息。

## 剩余任务

[游戏待办清单](roadmap.zh-CN.md)统一记录玩法和工程任务。模块划分的依据见[架构说明](architecture.md)。
