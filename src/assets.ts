/** URL aset statis dengan versi konten supaya cache browser tidak menahan berkas lama. */
export function assetUrl(path: string): string {
  return `${path}?v=${__ASSET_VER__}`;
}
