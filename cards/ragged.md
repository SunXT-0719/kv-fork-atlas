# Which uneven continuation exhausts the ragged batch budget?

At prefix 1023 the retained parent costs 16 pages. The Q8 tail has one free token. An uneven batch of 18 continuations can miss a 96 MiB tensor budget when just one continuation grows by one token.

- mixed-fits has 10 one-token and 8 two-token children. 42 pages, 94.5 MiB.
- mixed-over has 9 one-token and 9 two-token children. 43 pages, 96.75 MiB.

Compute an exact sum over the actual lengths. For each positive length T add ceil((63+T)/64). For an idle child add zero. Do not round the batch mean or multiply an average per-token estimate. Ten short leaves and eight long leaves consume 16+10+16 pages. Promoting one short request to two tokens adds a full 2.25 MiB page. The spare 1.5 MiB cannot pay for it.

If the lengths are uncertain, reserve explicit upper bounds. The user must decide whether to reduce concurrency or adjust token limits.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
