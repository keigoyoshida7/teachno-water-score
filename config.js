(() => {
  'use strict';

  // Provisional installation dimensions, in metres. The site notes identify them as assumptions.
  window.TEA_CONFIG = Object.freeze({
    outerRadius: 8,
    innerRadius: 3,
    waterDepth: 0.02,
    surfaceY: 0.22,
    waterVolumeLitres: Math.PI * (8 * 8 - 3 * 3) * .02 * 1000,
  });
})();
