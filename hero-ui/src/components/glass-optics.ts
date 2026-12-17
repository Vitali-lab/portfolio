/** Stable optics objects (same identity across renders so GlassLayer never re-initialises). */
export const PANEL_OPTICS = {
  // Soft clean lens: light refraction at the rim, bright wet edge, no muddy inner band.
  dispersion: 0,
  shadow: 0,
  refraction: 0.72,
  bevel: 0.55,
  fresnel: 0.42,
  inner: 0.35,
  reflection: 0.95,
  caustic: 0.4,
  saturation: 1.25,
  clearBlur: 0.7,
  clearBlurEdge: 2.2,
  borderColor: '#ffffff',
  borderAlpha: 0.85,
  borderWidth: 1.2,
  outlineAlpha: 0,
}

export const SOFT_OPTICS = {
  dispersion: 0.05,
  refraction: 0.8,
  bevel: 0.55,
  fresnel: 0.45,
  inner: 0.4,
  reflection: 0.9,
  caustic: 0.4,
  saturation: 1.18,
  clearBlur: 0.5,
  clearBlurEdge: 1.8,
  borderColor: '#ffffff',
  borderAlpha: 0.78,
  borderWidth: 1,
  outlineAlpha: 0,
}
