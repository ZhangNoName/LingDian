// Only the async chart engine uses these modules. Keep both consoles' per-file
// budgets without moving chart code into the login or navigation bundles.
export const chartChunks = {
  includeDependenciesRecursively: false,
  groups: [
    // Keep zrender's tslib helpers with the renderer to avoid a dependency back to the engine.
    { name: 'zrender', test: /[/\\]node_modules[/\\]zrender[/\\]/, includeDependenciesRecursively: true },
    { name: 'echarts-series', test: /[/\\]echarts[/\\]lib[/\\]chart[/\\](?:line|bar)[/\\]/, priority: 1 },
    { name: 'echarts-core', test: /[/\\]node_modules[/\\]echarts[/\\]/ },
  ],
}
