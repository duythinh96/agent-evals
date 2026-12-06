# Sinh bởi agent-evals (packages/runner/src/image.ts). Không sửa tay: đổi runner.json trên trang Settings.
FROM {{BASE_IMAGE}}

ENV HOME=/root \
    PI_SKIP_VERSION_CHECK=1 \
    PI_TELEMETRY=0 \
    CI=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends {{APT_PACKAGES}} \
  && rm -rf /var/lib/apt/lists/*

{{INSTALL_COMMANDS}}

# Ghi lại phiên bản Pi và danh sách package đã cài để runner gộp vào settings.json của người dùng.
RUN mkdir -p /opt/agent-evals /workspace /eval \
  && (pi --version > /opt/agent-evals/pi-version 2>/dev/null || echo unknown > /opt/agent-evals/pi-version) \
  && (cp /root/.pi/agent/settings.json /opt/agent-evals/image-settings.json 2>/dev/null || echo '{}' > /opt/agent-evals/image-settings.json)

WORKDIR /workspace
CMD ["sleep", "infinity"]
