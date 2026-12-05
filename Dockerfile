# syntax=docker/dockerfile:1
#
# Spot's demo as one image (unit S41; docs/guide.md, "The demo, with Docker"): the hub and two
# desks, Ash's and Bob's, filled with the examples, the Demo agent as each desk's agent and the
# made-up GitHub. It runs what `pnpm demo --fake` runs, tools/demo.mjs, started by
# tools/docker-entry.mjs. No agent, key, token or sign-in is in it.
#
#   docker build -t spot-demo .
#   docker run --rm -p 127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 spot-demo
#
# Node 24 as .nvmrc pins it, on Debian's slim image.
ARG NODE_IMAGE=node:24.21.0-bookworm-slim

# The screens, built once. They are the same on every platform, so this runs on the builder's own.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS web
RUN npm install --global pnpm@12.16.1
WORKDIR /app
COPY . .
RUN --mount=type=cache,id=spot-pnpm,target=/pnpm/store \
    pnpm --filter "@spot/web..." install --frozen-lockfile --store-dir /pnpm/store
RUN pnpm --filter @spot/web build

# What the hub and the desks need to run, for the image's own platform, without dev dependencies.
# No install scripts: the one there is, esbuild's, only puts a second copy of its binary (11 MB)
# where its command was; tsx uses esbuild's API, which runs the binary of its platform's package.
FROM ${NODE_IMAGE} AS runtime-dependencies
RUN npm install --global pnpm@12.16.1
WORKDIR /app
COPY . .
RUN --mount=type=cache,id=spot-pnpm,target=/pnpm/store \
    pnpm --filter "@spot/hub..." --filter "@spot/desk..." install --prod --frozen-lockfile \
      --ignore-scripts --store-dir /pnpm/store
# tools/demo.mjs starts the hub and the desks with `node --import tsx` from the top folder, where a
# whole install has tsx as the root's own dev dependency; here it is the desk's.
RUN ln -s ../apps/desk/node_modules/tsx node_modules/tsx

FROM ${NODE_IMAGE}
# tini passes Ctrl-C and docker stop on to the demo, and reaps what it leaves.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=runtime-dependencies /app/node_modules ./node_modules
COPY --from=runtime-dependencies /app/packages/core ./packages/core
COPY --from=runtime-dependencies /app/apps/hub ./apps/hub
COPY --from=runtime-dependencies /app/apps/desk ./apps/desk
COPY --from=web /app/apps/web/dist ./apps/web/dist
COPY extensions ./extensions
COPY tools ./tools
# The desk gives extension pages Spot's tokens from here (apps/desk/src/extensions/page.ts).
COPY design/tokens.css ./design/tokens.css
COPY package.json ./

# Not root. The demo's homes are made in this user's own folder, /home/node/demo, fresh each start.
USER node
# The two desks. The hub (4500) answers inside the container only.
EXPOSE 4510 4511
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=10s --start-period=5m --start-interval=3s --retries=3 \
    CMD ["node", "tools/docker-health.mjs"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "tools/docker-entry.mjs"]
