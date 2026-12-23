# KV Fork Atlas

**Can 96 MiB of KV tensors hold 26 two-token continuations?** At a 1,024-token prefix, yes. At 1,023, only 13 fit. Both parents occupy 16 pages. Copying a partial tail with one slot left costs the shorter prefix an extra page **per writer**.

[Try the bilingual lab](https://sunxt-0719.github.io/kv-fork-atlas/) · [Open the measurements](bench/observed.json) · [Verify output](proof/capacity.verify.json) · [Cite output](proof/capacity.cite.json)

This local Knolo pack gives an agent a way to check a branch budget before recommending a batch size. It includes six short [source cards](cards), a pinned image, portable query receipts and a calculator. Open [docs/index.html](docs/index.html) offline to see what the CLI recorded. Change the answer to 26 in the receipt exercise. The citation stays valid while the budget check rejects 153 MiB.

## Reproduce in a clean checkout

Use Node 22.14 or newer and npm. No global Knolo installation, GPU, model, credentials or network service is needed after dependency installation.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
node scripts/plan.mjs max q8 1023 2 96 --check proof/plan.json
```

Verification rebuilds the exact bytes with Box, mounts the pin with a temporary reader over real MCP stdio, reads all six complete cards, exports new receipts, then verifies and cites the saved and fresh sets. It also checks 14 free-text searches, rejection of a damaged copy, and the offline lab. [How to mount it elsewhere](METHODS.md#read-the-pack).

## Use the calculator

```sh
# Mode, profile, prefix length, child growth, whole MiB reserved for KV
node scripts/plan.mjs max q8 1024 2 96
node scripts/plan.mjs batch q8 1023 0,0,1,2,65,66 96
node scripts/plan.mjs batch q8 0 33 4
```

| Q8 request | Outcome | Measured tensor payload |
| --- | --- | --- |
| Prefix 1,023, two tokens each | 13 fit, 14 exceed | 94.5 → 99 MiB |
| Prefix 1,024, two tokens each | 26 fit, 27 exceed | 94.5 → 96.75 MiB |
| Prefix 1,023, ten children of one token and eight of two | One extra token on a short child exceeds | 94.5 → 96.75 MiB |
| No prefix, 33 tokens | Paged Q8 exceeds compact BF16 | 2.25 vs 2.0625 MiB |

One synthetic profile on an Apple M2 Pro. **Only unique live tensor payload is counted.** Assume 32 layers, K and V, 4 KV heads, D128, 64 slots per page and a pinned parent. Real engine memory, latency and quality are outside scope. Unmeasured layouts are labeled `PROJECTION`. See the [method, counterexamples and limitations](METHODS.md).

## Pin and license

[files.v5](pack/files.v5) · [reader policy](pack/policy.json) · [pin.json](pack/pin.json) · [six receipt bundles and raw outputs](proof)

```text
sha256     861733e8218f9b9fc45c1fd487571947905e66c04e1e94cfdf7f7c4e898549a4
stateRoot  sha256-7866a24f40325d9007933713e4ac64bde628b2c168843a9860fe071e74d40574
```

```sh
npx --no-install knolo receipt verify proof/capacity.receipt.json --pack pack/files.v5
npx --no-install knolo receipt cite proof/capacity.receipt.json --pack pack/files.v5
```

A verified receipt covers the retrieval. The measurements, assumptions and arithmetic need separate checks. The CLI label `sunxt-0719/kv-fork-atlas@1.0.0` identifies this local release. No registry lookup is needed.

[Apache-2.0](LICENSE) for this pack, its original synthetic data and code. Codex produced and tested the submission under the human entrant's authorization for [Knolo Challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). Dependencies retain their own licenses.
