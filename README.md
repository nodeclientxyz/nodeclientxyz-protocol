# Node Client

> Tooling that shows its own homework.

[![Live site](https://img.shields.io/badge/live-nodeclient.xyz-0102fc)](https://nodeclient.xyz)
![Chain](https://img.shields.io/badge/chain-Solana-0102fc)

**Contract address:** not announced yet

## Overview

Node Client is an early-stage Solana project. Five tools are planned (validator, compiler, developer kit, AMM and
build verification). None has been released. The website separates what is planned from what exists.

## Features

- Live board of boosted Solana tokens from DexScreener, refreshed every minute
- Chain readings (epoch, slot, block height, throughput) from a public Solana RPC
- Register-driven facts: anything not yet stated renders inert
- Static output with no runtime dependencies

### Build

```
npm run build    # writes dist/, runs the gates, proves both contract-address branches
npm run mutate   # confirms the gates catch deliberate breakage
npm run serve    # preview dist/ on http://localhost:4173
```

External facts live in `src/register.json`. To publish the contract address, set `ca` to
`{ "state": "stated", "value": "<mint address>" }`, update this file, and rebuild.

## Links

- Website: https://nodeclient.xyz
- X: not announced yet
- GitHub: not announced yet
- [Whitepaper](docs/whitepaper.md)

## License

MIT
