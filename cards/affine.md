# How much scale and bias metadata lives in an affine page?

A page covers every layer and both K and V. It has 2,097,152 scalar slots. Each group in a quantized page adds a two-byte scale and a two-byte bias. Both arrays count towards the allowance. Q8 uses 56.25% of a BF16 page and Q4 uses 31.25%.

| Format | Data bytes | Scale bytes | Bias bytes | Total bytes |
|---|---:|---:|---:|---:|
| q4 | 1048576 | 131072 | 131072 | 1310720 |
| q8 | 2097152 | 131072 | 131072 | 2359296 |
| bf16 | 4194304 | 0 | 0 | 4194304 |

The probe materializes MLX tensors with affine groups, records the actual shapes, types and nbytes, and keeps the unique pages alive. In a Q8 page, 65,536 groups cost 262,144 metadata bytes. A 96 MiB allowance fits 42 Q8 pages. Dividing by 2 MiB would claim 48 pages. Check componentLayout in any edge row.

Recalculate if the group size, trailing dimensions, quantization scheme or scale types differ.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
