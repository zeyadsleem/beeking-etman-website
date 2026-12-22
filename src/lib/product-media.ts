import { isPlaceholderImage } from "./storefront";

const catalogPhotoPrefix = "/images/Beeking Etman/";
const catalogPhotos: Record<string, string> = {
  "honey-clover-500g-plastic": "عسل برسيم 500 جرام بلاستيك.webp",
  "honey-clover-1kg-plastic-sku1001": "عسل 1 كيلو برسيم بلاستيك.webp",
};

/** Keep genuine product photos, excluding legacy cross-sells and brand artwork. */
export function productPhotos(
  product: { slug?: string; image: string; images: string[]; variants: { image: string }[] },
  selectedImage?: string,
): string[] {
  const toWebp = (src: string) =>
    src.startsWith(catalogPhotoPrefix) ? src.replace(/\.(png|jpe?g)$/i, ".webp") : src;
  const ownImages = product.variants
    .map((v) => toWebp(v.image))
    .filter((src) => !isPlaceholderImage(src));
  if (!isPlaceholderImage(product.image)) ownImages.push(toWebp(product.image));
  const fallback = product.slug && catalogPhotos[product.slug];
  if (!ownImages.length && fallback) ownImages.push(catalogPhotoPrefix + fallback);
  const candidates = [selectedImage, ...ownImages, ...product.images].map((src) =>
    src ? toWebp(src) : src,
  );
  return [
    ...new Set(
      candidates.filter((src): src is string => {
        if (!src || isPlaceholderImage(src) || /etman-wax|\/logo\./.test(src)) return false;
        // Legacy seed galleries contain other products from the same category.
        // Retain custom uploads and only the product's own library photos.
        return !src.startsWith(catalogPhotoPrefix) || ownImages.includes(src);
      }),
    ),
  ];
}
