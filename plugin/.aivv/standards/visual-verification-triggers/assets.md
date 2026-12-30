# Images, Icons and Media (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-020: New or replaced image / icon / SVG

**When**: an image file or SVG icon, its `src`, `srcset` or `href`, or an `alt` is new or changed.

**Look at**:
- It has the right size and is not stretched
- An icon that does or means something has a contrast of 3:1, in light and in dark mode
- The `alt` says what this image shows, or is empty if the image only decorates
- On the first screen it is there at once, not lazy (VVT-051), and nothing jumps while it loads (layout shift, CLS)

### VVT-021: SVG structure or viewBox change

**When**: `viewBox`, `width`, `height`, a path or `<title>` in an SVG changed.

**Look at**:
- It lines up with the text beside it
- It is sharp and not cut off, on a screen with 1, 2 and 3 pixels per CSS pixel
- A screen reader says its name if the image means something

### VVT-022: Video, audio, or embedded-media addition

**When**: `<video>`, `<audio>`, `<iframe>` or `<source>` is new.

**Look at**:
- Nothing starts with sound
- Captions (subtitles) load and can be read
- Its place is kept while it loads: a poster, no layout shift (CLS)
- It fits on a phone

### VVT-051: HTML `loading="lazy"` attribute on `<img>` / `<iframe>`

**When**: `loading` is new, changed or gone on an image or iframe.

**Look at**:
- What the first screen shows on a phone and on a desktop is not lazy, above all its largest image (LCP), such as a hero image
- Scroll at normal speed on a slow network: no empty places, and nothing jumps (layout shift, CLS). For that, each one has a `width` and a `height`
- What a script does on `load`, such as measuring images, still works: lazy ones can be missing then

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#loading

### VVT-052: HTML `<img>` `decoding` + `fetchpriority` attribute additions

**When**: `decoding` or `fetchpriority` is new or changed.

**Look at**:
- In the network panel, the largest image of the first screen (LCP) starts early, and nothing less important does. With `loading="lazy"` it waits in spite of `high`
- With `decoding="async"`, a large image that a script puts in does not flash empty, also on a slow device

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#fetchpriority
