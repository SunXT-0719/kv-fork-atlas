# Do idle siblings allocate a private copy on write tail?

Two idle siblings consume no additional tensor pages until their first write. The parent of length 1023 retains 16 pages. Each child shares all full pages. A writer must copy the occupied partial tail into a private page. Never charge for that tail twice inside one child.

In empty-forks the additions [0, 0, 1, 2, 65, 66] required [0, 0, 1, 2, 2, 3] private pages in order. 4 partial tails copied. 24 unique pages, 54 MiB in Q8. Page IDs are in the raw evidence. The probe checks the copied packed prefix and that the next slot changes.

This policy models copy on write with a pinned parent. An engine that gives the original tail to its last writer, drops the parent, preallocates slots or deduplicates continuations needs a different ledger.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
