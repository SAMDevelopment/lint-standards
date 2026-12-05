function createKnipConfig(options = {}) {
  const { entry = [], ignore = [], ignoreBinaries = [], ...rest } = options;

  return {
    entry,
    ignore,
    ignoreBinaries: mergeIgnoreBinaries(ignoreBinaries),
    ...rest,
  };
}

function mergeIgnoreBinaries(ignoreBinaries) {
  return [...new Set(["knip", ...ignoreBinaries])];
}

export { createKnipConfig };
