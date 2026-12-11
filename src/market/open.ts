// Lazy entry point for the skin marketplace (keeps it out of the main bundle).
export const openMarketplace = () => import('./marketplace').then((m) => m.openMarketplace());
