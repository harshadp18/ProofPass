# Authorities below CCA India 2022

Public certificates of licensed authorities, downloaded with `docs/tools/get-ca-certs.mjs` on 24 December 2026. They are the input of `scripts/build-cca-store.ts` and are not trusted by themselves: the script keeps a file only when its signature leads, link by link, to the pinned root in `../cca`. The bridge reads the generated store, not this folder.
