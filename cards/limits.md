# Can tensor bytes guarantee avoiding out of memory or swapping?

No. This estimator counts live K/V arrays under a specified sharing rule. It cannot certify GPU free memory, process residency, swap, OOM safety, context limits, model quality, latency or throughput. A successful allocation in the synthetic probe does not establish that the real model will run.

Before using a projection, confirm the KV head count rather than the number of query heads. Ask whether the source prefix stays resident. Check page size, affine layout, child lengths and concurrent residency. Use a separate KV-only allowance. If these conditions are unknown, report insufficient evidence.

A portable Knolo receipt verifies a query against a pinned knowledge image. The benchmark file, component checks, allocation identities and arithmetic tests are separate evidence. A valid citation cannot fix an unsupported claim.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
