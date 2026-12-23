# Why does prefix alignment double branch capacity at 96 MiB?

For two new tokens, 96 MiB holds 13 or 26 Q8 children. At P=1023, copy the tail with one free slot, then open a second page. P=1024 shares all 16 pages, costing one new page per fork. Never insert a token to force alignment.

Reserve ceil(P/64) parent pages. For each T>0 add ceil(((P mod 64)+T)/64). Use whole pages only. First check the parent fits.

| Format | P | Children | Pages | MiB | At 96 MiB |
|---|---:|---:|---:|---:|---|
|bf16|1023|4|24|96|fits|
|bf16|1023|5|26|104|over|
|bf16|1024|8|24|96|fits|
|bf16|1024|9|25|100|over|
|q8|1023|13|42|94.5|fits|
|q8|1023|14|44|99|over|
|q8|1024|26|42|94.5|fits|
|q8|1024|27|43|96.75|over|
|q4|1023|30|76|95|fits|
|q4|1023|31|78|97.5|over|
|q4|1024|60|76|95|fits|
|q4|1024|61|77|96.25|over|

Twelve edge rows. Over means above budget, no OOM.

Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.

Source data · bench/observed.json · SHA256 c5e240b0e7bb0d1baed1bc2eb47455c2382e129fa849a2fc961235cc7ee98d74
