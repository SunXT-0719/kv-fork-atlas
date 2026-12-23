# Replaying the evidence

## Read the pack

After `npm ci --ignore-scripts --no-audit --no-fund`, run in a fresh checkout. The following commands create a separate local config. For an automated, disposable receiver, use `npm run verify` instead.

```sh
mkdir -p out
npx --no-install knolo mount add sha256:861733e8218f9b9fc45c1fd487571947905e66c04e1e94cfdf7f7c4e898549a4 \
  --path "$PWD/pack/files.v5" --policy "$PWD/pack/policy.json" \
  --config "$PWD/out/knolo-mcp.json" --id files --agent receiver \
  --audit-dir "$PWD/out/audit"
npx --no-install knolo-mcp --config "$PWD/out/knolo-mcp.json"
```

The second command is a stdio server. Use the same executable and an absolute config path in your MCP host. The pack was created with Box 0.1.2 and mounts with MCP 0.2.4. The lockfile pins CLI 6.2.11, Core 6.2.4 and Tools 0.2.2. Only files are in the image. Publication starts in a disposable home with empty memory, transcript and skill sources. The default-deny policy grants a reader query and read access to chunks.

Follow Knolo's [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt workflow](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md). [receiver.mjs](scripts/receiver.mjs) and [receipts.mjs](scripts/receipts.mjs) are the executable versions for this pack. Call `knolo_status` and `knolo_verify`, then `knolo_search` with `imageIds` set to `["files"]`. Use the hit's image ID, object ID and state root in `knolo_get`. Each complete card fits the default 1,600-byte excerpt with its locator and source digest.

| Intent | Tested query | Evidence |
| --- | --- | --- |
| Inverse capacity | `1023 1024 fork 96` | [Both edges](cards/capacity.md) |
| Unequal horizons | `18 uneven continuations` | [One-token flip](cards/ragged.md) |
| Rounding loss | `33 36 compact BF16` | [Padding crossover](cards/padding.md) |
| Idle children | `idle siblings private pages` | [Tail copies](cards/ownership.md) |
| Per-page cost | `affine bias metadata groups` | [Component bytes](cards/affine.md) |
| Refusing an unsupported guarantee | `GPU residency swap` | [Limits](cards/limits.md) |

Export the returned query receipt ID in place of `RECEIPT_ID`. Use only a public query. The text is retained in the bundle.

```sh
npx --no-install knolo receipt export RECEIPT_ID --config out/knolo-mcp.json \
  --pack-ref sunxt-0719/kv-fork-atlas@1.0.0 --out out/query.json
npx --no-install knolo receipt verify out/query.json --pack pack/files.v5
npx --no-install knolo receipt cite out/query.json --pack pack/files.v5
```

## What search misses

The six lookup keys are curated. Each returns one full match. On [12 in-scope prompts and 2 out-of-scope controls](proof/probes.json) the first hit matched the intended source 11 times out of 12. A question about 8-bit overhead returned capacity instead of the affine explanation. A checkpoint question produced a spurious partial hit. Restricting this sample to one hit with `match=all` kept 8 of 12 relevant results and neither control. The match flag concerns the engine's processed terms. This tiny, author-labeled set measures examples, not general accuracy.

For scoped answers, the planner selects an explicit intent, checks the corresponding saved query bundles with both official CLI commands, and links the returned object and bundle digest. Run `npm run verify` to compare each object with the actual full source through a new mount. Receipt IDs and timings can change. Query results and returned objects must match. Knolo's check cannot attest a free-form answer. The independent `--check` mode compares the complete plan to a fresh calculation for the **original external request**. Passing a different request and a matching new plan cannot authenticate the original request.

## How to count

One page spans all layers and both K and V. There are 32 × 2 × 4 × 64 × 128 scalar slots. Each quantized group of 32 adds two BF16 values, a scale and a bias. For this shape BF16, Q8 and Q4 use 4, 2.25 and 1.25 MiB per page respectively. See [MLX affine quantization](https://ml-explore.github.io/mlx/build/html/python/_autosummary/mlx.core.quantize.html). The source of the measurements is [the probe](bench/probe.py).

For a resident prefix P, first charge ceil(P / 64) pages. Add zero for each idle child and ceil(((P mod 64) + T) / 64) for each child appending T positive tokens. A child shares full pages and copies a partial tail on its first write. The parent stays live. New pages are private even if two branches happen to have identical data. This synthetic arena is inspired by the [paged attention literature](https://arxiv.org/abs/2309.06180). It does not measure a serving engine. Adding a token to a prompt to force alignment may alter the answer.

`max` distinguishes a parent over budget from a fitting parent with no room to fork. `batch` accepts 1–4,096 counts, including zeros. CLI token limits are ten million each and the KV budget is 0–1,000,000 whole MiB. The browser has smaller slider limits. A measured match means the trace contains both layouts at the inferred capacity boundary, or the exact ordered batch. The budget comparison is always arithmetic.

## Re-run the optional measurement

Use Apple Silicon with Metal, an isolated environment and MLX 0.32.4. No model or prompts are loaded.

```sh
python3 -m venv out/mlx
out/mlx/bin/python -m pip install mlx==0.32.4
out/mlx/bin/python -I bench/probe.py --out out/new.json
node --input-type=module -e "import assert from 'node:assert/strict'; import {readFileSync as read} from 'node:fs'; const [a,b]=['bench/observed.json','out/new.json'].map(f=>JSON.parse(read(f))); assert.deepEqual(a.rows,b.rows); assert.deepEqual(a.compactBF16,b.compactBF16)"
```

The probe materializes 20 layouts and five compact BF16 baselines with synthetic data. It evaluates each full backing tensor and sums per-page `nbytes` once. It checks retained packed values on each copied tail and the first changed slot. A page ID is a logical allocation in the arena. No physical RAM addresses or total device memory readings are inferred. Rows over 96 MiB represent accounting limits, not OOMs.

The independent test allocator stores one token at a time with an explicit pinned flag. It covers 17,030 mixed layouts plus 8,424 inverse-capacity checks, including one byte to either side of whole pages. It also checks corrupted traces, swapped genuine receipts and modified plans. For browser development use `node scripts/site.mjs --emit`, then `node test/site.mjs` with a local `playwright-core` and Chromium. Set `PW_MODULE` and `CHROMIUM_BIN` to override their paths.
