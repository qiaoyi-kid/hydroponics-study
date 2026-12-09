# Render 免费试部署

这个目录准备放入 GitHub 仓库独立的 `render-trial` 分支，路径为 `render-trial/`。服务从同一分支的 `public/` 读取前端资源，并提供同源 `/api/`。已提交答卷继续由现有 Sites 后端和 D1 保存。Render 服务没有本地答卷数据库。

Render 创建 Web Service 时使用以下配置。

| 项目 | 值 |
| --- | --- |
| Repository | `https://github.com/qiaoyi-kid/hydroponics-study` |
| Branch | `render-trial` |
| Runtime | Node |
| Root Directory | 仓库根目录 |
| Build Command | `node --test render-trial/gateway.test.mjs` |
| Start Command | `node render-trial/server.mjs` |
| Instance Type | Free |
| Region | Singapore |
| Health Check Path | `/healthz` |
| `NODE_VERSION` | `24` |
| `STUDY_UPSTREAM_SERVICE_TOKEN` | 现有站点的服务凭据，通过 Render Secret 配置 |

Render 自动提供 `PORT` 和 `RENDER_EXTERNAL_URL`。凭据不得写入源码、公开文件或提交记录。研究者仍使用原有研究者口令。

服务只转发固定后端地址和明确列出的 API，校验写入来源，传递参与会话与管理员 Cookie。前端配置为同源请求。上游凭据只在服务端使用。上游的登录跳转或 HTML 验证页会转为明确的连接错误。

免费服务空闲后会休眠，第一次访问可能等待约一分钟。服务重启不会迁移或删除现有数据库，但运行仍依赖 Render 到现有后端的连接及有效凭据。Render 的免费额度和服务限制以官方当前说明为准。

本目录测试检查同源配置、服务凭据隔离、会话 Cookie、CSV 和二进制音频转发、来源校验、请求大小及错误响应。部署后还要用普通国内网络验证完整实验流程，并核对重启后答卷仍可导出。当前准备的代码尚未证明所有国内校园网络均可访问。
