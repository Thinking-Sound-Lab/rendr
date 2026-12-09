# rendr's GPU server, as packages/infra runs it on Fargate (ARM64).
# Run `pnpm server:build` first: it bundles the server, with every dependency inside, into dist/server.mjs. The image
# holds only dist/ (see .dockerignore); the whole folder, so files the bundle reads beside it come along too.
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY dist/ /app/
USER node
EXPOSE 8080
CMD ["node", "/app/server.mjs"]
