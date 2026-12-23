# Can page padding make Q8 larger than compact BF16?

Yes. A Q8 page stores 36 dense BF16 tokens worth of payload after affine overhead. With no prefix and a single 33-token request the quantized page is larger. Equality occurs at 36. Compact BF16 here means exactly the occupied slots in contiguous arrays. The comparison changes both format and layout.

| Tokens | Paged Q8 bytes | Compact BF16 bytes | Q8 |
|---:|---:|---:|---|
| 33 | 2359296 | 2162688 | larger |
| 36 | 2359296 | 2359296 | tie |
| 37 | 2359296 | 2424832 | smaller |
| 64 | 2359296 | 4194304 | smaller |
| 65 | 4718592 | 4259840 | larger |

Compare 2359296 × ceil(T/64) to 65536 × T. The crossover repeats just after 64 because the second fixed page was opened. See padding rows and compactBF16. An allocator that also rounds its dense cache to a page has a different baseline. These measurements do not compare latency or accuracy.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
