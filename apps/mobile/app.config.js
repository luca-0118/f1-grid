// GitHub Pages serves the web build under /<repo>/; the workflow passes that prefix as EXPO_BASE_URL.
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL ?? '' },
});
