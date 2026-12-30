# 构建用基础镜像：把编译工具链、canvas 运行时库、tini/curl 与 ffmpeg 预先装好。
# 主 Dockerfile 的 deps / builder / runtime 三段都 FROM 这个镜像，
# 避免每次构建重复跑三遍 apt-get（本地实测每段 5–7 分钟，占了大半构建时间）。
#
# 构建（只需在换 Bun / 换 ffmpeg 版本时重做一次）：
#   docker build -f base.Dockerfile -t media-library-base:bun1.5.0 .
ARG BUN_IMAGE=oven/bun:1.5.0-slim
FROM ${BUN_IMAGE}

RUN apt-get update && apt-get install -y --no-install-recommends \
      # 编译 canvas 原生模块
      python3 make g++ pkg-config \
      libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libffi-dev \
      # canvas 运行时要链接的共享库
      libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 libffi8 \
      # PID 1 收信号 + 健康检查
      tini curl \
      # 转码 / 探测 / WebP 背景图转换：用发行版 ffmpeg，省掉每次构建下载 80MB 的 ffmpeg-static
      ffmpeg \
      # Intel 核显硬件编码：iHD VAAPI 驱动 + oneVPL/QSV 运行时必须装在容器里
      intel-media-va-driver libvpl2 libmfx-gen1.2 vainfo \
    && rm -rf /var/lib/apt/lists/*

# 应用侧 resolveFfmpeg() 优先读 FFMPEG_PATH，命中系统二进制就不再找 ffmpeg-static
ENV FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe
