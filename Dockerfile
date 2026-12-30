# 应用侧构建：基础镜像（工具链 / canvas 运行时 / tini / curl / ffmpeg）由 base.Dockerfile 构建。
# 换 Bun 或 ffmpeg 版本时才需要重建基础镜像（只需一次）；日常改代码只构建本文件。
#
# 首次或换基础镜像：
#   docker build -f base.Dockerfile -t media-library-base:bun1.5.0 .
# 构建应用镜像：
#   docker build -t media-library:local .
ARG BASE_IMAGE=media-library-base:bun1.5.0

# ---------- deps ----------
FROM ${BASE_IMAGE} AS deps
WORKDIR /app
# .npmrc 一起带上：registry 与 onlyBuiltDependencies 都对 bun 生效
COPY package.json bun.lock .npmrc ./
# canvas 要编原生模块；ffmpeg / ffprobe 由基础镜像提供
RUN bun install --frozen-lockfile

# ---------- builder ----------
FROM ${BASE_IMAGE} AS builder
# 基础镜像自带 /usr/bin/ffmpeg，产物里不再塞 80MB 的 ffmpeg-static
ENV NUXT_BUNDLE_MEDIA_TOOLS=false
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build

# ---------- runtime ----------
FROM ${BASE_IMAGE} AS runtime
WORKDIR /app

# 运行时只需要产物：Nitro 已把服务端依赖（含 canvas）实体化到 .output/server/node_modules，
# 再拷一份完整 node_modules 只会让镜像多出 1.3GB。COPY --chown 避免再叠一层 chown -R 的全量拷贝。
# 人脸模型在 public/models，Nitro 已把它打进 .output/public，不需要单独拷。
COPY --chown=bun:bun --from=builder /app/.output ./.output

# /app/data 存放 SQLite 索引（library.db）、账号与日志，首次启动自动创建
RUN mkdir -p /app/data /app/media \
    && chown bun:bun /app/data /app/media
VOLUME ["/app/data", "/app/media"]

ENV NODE_ENV=production \
    NUXT_DATA_DIR=/app/data \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=9191
EXPOSE 9191
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:9191/api/auth/status >/dev/null || exit 1
# tini 收信号交给 bun；单进程直起，不套 pm2 / supervisor
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["bun", ".output/server/index.mjs"]
