let original: { link: HTMLLinkElement; href: string | null; type: string | null; sizes: string | null } | undefined

/** Apply a runtime icon and restore the site's original icon when the override is cleared. */
export function setBrowserFavicon(url: string | null | undefined) {
  if (typeof document === 'undefined') return
  if (!url) {
    if (!original) return
    if (original.href === null) original.link.remove()
    else {
      original.link.setAttribute('href', original.href)
      if (original.type === null) original.link.removeAttribute('type')
      else original.link.setAttribute('type', original.type)
      if (original.sizes !== null) original.link.setAttribute('sizes', original.sizes)
    }
    original = undefined
    return
  }

  if (!original) {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? document.createElement('link')
    original = { link, href: link.getAttribute('href'), type: link.getAttribute('type'), sizes: link.getAttribute('sizes') }
    link.rel = 'icon'
    if (!link.isConnected) document.head.append(link)
  }
  if (original.link.getAttribute('href') !== url) {
    original.link.removeAttribute('sizes')
    original.link.type = 'image/png'
    original.link.href = url
  }
}
