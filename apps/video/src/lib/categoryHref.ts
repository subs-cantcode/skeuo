/** React Router decodes this category segment when reading the route. */
export function categoryHref(category: string) {
  return `/categories/${encodeURIComponent(category)}`;
}
