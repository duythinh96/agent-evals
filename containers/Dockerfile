FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c
ARG CODEX_VERSION=0.167.1
ARG CLAUDE_VERSION=2.1.322
ARG PI_VERSION=1.1.0
RUN npm install -g --ignore-scripts @openai/codex@${CODEX_VERSION} @anthropic-ai/claude-code@${CLAUDE_VERSION} @earendil-works/pi-coding-agent@${PI_VERSION} && npm cache clean --force
RUN node /usr/local/lib/node_modules/@anthropic-ai/claude-code/install.cjs
RUN useradd --create-home --uid 1000 --non-unique agent
COPY entrypoint.mjs /opt/entrypoint.mjs
COPY relay.mjs /opt/relay.mjs
ENV PATH=/usr/local/bin:/usr/bin:/bin
WORKDIR /workspace
USER 1000:1000
ENTRYPOINT ["node", "/opt/entrypoint.mjs"]
