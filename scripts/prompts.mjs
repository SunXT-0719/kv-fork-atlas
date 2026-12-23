// Primary retrieval keys differ from the Markdown headings. Secondary questions are
// a small public probe of lexical search and include ambiguous or out-of-pack cases.
export const lookup={
  capacity:'1023 1024 fork 96',
  ragged:'18 uneven continuations',
  padding:'33 36 compact BF16',
  ownership:'idle siblings private pages',
  affine:'affine bias metadata groups',
  limits:'GPU residency swap'
}

export const probes=[
  ['capacity','How many two-token children fit for 1024 vs 1023?'],
  ['capacity','prefix alignment 26 13'],
  ['ragged','One continuation grows by one token'],
  ['ragged','ragged 18 batch budget'],
  ['padding','BF16 dense slots 33-token request'],
  ['padding','quantized page larger'],
  ['ownership','Do I charge for a fork that never writes?'],
  ['ownership','idle copy private tail'],
  ['affine','scale bias overhead'],
  ['affine','Why do 8-bit pages take more than 2 MiB?'],
  ['limits','Is my GPU safe from OOM?'],
  ['limits','weights swapping throughput'],
  [null,'speculative decoding acceptance probability'],
  [null,'PyTorch checkpoint shard order']
]
