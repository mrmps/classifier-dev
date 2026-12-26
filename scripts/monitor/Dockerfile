FROM node:22-alpine
WORKDIR /monitor
COPY scripts/uptime.mjs scripts/
COPY scripts/monitor/server.mjs scripts/monitor/
COPY public/site/assets/ex/photos/237.webp public/site/assets/ex/photos/
COPY public/site/assets/ex/voicemails/vm-0412.m4a public/site/assets/ex/voicemails/
COPY public/site/assets/ex/recordings/export-fails.mp4 public/site/assets/ex/recordings/
USER node
CMD ["node", "scripts/monitor/server.mjs"]
