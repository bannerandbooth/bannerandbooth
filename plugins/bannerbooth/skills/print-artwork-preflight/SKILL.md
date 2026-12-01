---
name: print-artwork-preflight
description: Check a print file (PDF, AI, EPS, SVG, PNG, JPEG, TIFF, PSD) before it goes to a large-format or small-format printer - effective DPI at full print size, aspect ratio vs. the template, bleed, safe margins, color mode and fonts - and say exactly how to fix it. Use when someone has artwork for a banner, backdrop, retractable stand, table throw, flag, sign or sticker.
---

# Print artwork preflight

The check runs locally: the CLI reads the file's pixel size, DPI tag, color mode, PDF page boxes and fonts, and sends only those measurements to the template check. The file never leaves the machine.

## With a Banner & Booth product (exact template)

```
npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.0.tgz preflight ./artwork.pdf --sku BB-RB-33STD --json
```
Exit code 4 means FAIL. Find the sku with `bannerbooth search "33.5x80 retractable" --json`.

## Any print size (no product)

```
npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.0.tgz preflight ./poster.png --width-in 24 --height-in 36 --json
```

## Without the CLI

Measure the file yourself (pixel width/height, format, color mode) and call:
```
curl -s -X POST https://mcp.bannerandbooth.com/v1/artwork/preflight -H 'content-type: application/json' \
  -d '{"sku":"BB-TB-10ST","width_px":16875,"height_px":13950,"file_format":"png","color_mode":"rgb"}'
```
(MCP tool: `preflight_artwork`.)

## Reading the result
- `effective_resolution`: large-format (backdrops, banners, flags) needs 100 DPI minimum and 150 recommended at 100% size; small-format (posters, signs, stickers) 150 minimum, 300 recommended. The fix gives the pixel size to export.
- `aspect_ratio` / `orientation`: rebuild on the template canvas rather than stretching.
- `bleed`: extend the background past the trim by the bleed amount (2 in on tension fabric, 6 in bottom leader on retractables).
- `color_mode`: RGB is accepted but bright greens/blues/oranges shift in CMYK; give Pantone (PMS C) values for brand colors.
- `fonts`: convert text to outlines or embed fonts.

Report a short PASS/WARN/FAIL list with the exact fix for each item. A human prepress check and proof still happens before anything prints on Banner & Booth orders.
